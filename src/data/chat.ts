/**
 * Browser side of the agent chat ("E para conversar").
 *
 * Live mode: POST /api/chat/:agentKey on the local service, which answers with a read-only
 * copy of the agent's Claude Code session (see shared/chat.ts). The reply streams as NDJSON
 * and is shown "typing" in the balloon over the agent and in the chat panel.
 * Demo mode / simulated agents: a local scripted reply, clearly marked as demo.
 */
import { CHAT_MAX_HISTORY, CHAT_TOKEN_HEADER, type ChatInfo, type ChatStreamEvent, type ChatTurn } from '../../shared/chat.ts';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { translate } from '../i18n/index.ts';
import { useOfficeStore, type ChatMessage } from '../state/store.ts';

let infoPromise: Promise<ChatInfo> | null = null;

/** Chat availability (+ token). Cached; a failure is not cached so a later try can succeed. */
export function getChatInfo(): Promise<ChatInfo> {
  if (__DEPLOY_TARGET__ === 'pages') return Promise.resolve({ enabled: false, reason: 'disabled' });
  if (!infoPromise) {
    infoPromise = fetch('/api/chat', { headers: { accept: 'application/json' }, cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<ChatInfo>) : { enabled: false as const, reason: 'disabled' as const }))
      .catch(() => {
        infoPromise = null;
        return { enabled: false, reason: 'disabled' } as ChatInfo;
      });
  }
  return infoPromise;
}

/** Test hook. */
export function resetChatInfo(): void {
  infoPromise = null;
}

/** Sanitized provider ids that can answer chat, from the GET /api/chat payload. */
export function chatProvidersFrom(info: ChatInfo | null | undefined): string[] {
  const list = info && Array.isArray(info.providers) ? info.providers : [];
  return [...new Set(list.filter((p): p is string => typeof p === 'string'))];
}

/**
 * Ask the local service which providers can answer chat and publish it to the store
 * (the "Talk" button and the E key use it to skip agents that cannot answer, e.g. OpenCode).
 * Never throws; keeps the previous list when the service is unreachable.
 */
export async function refreshChatProviders(): Promise<void> {
  try {
    const info = await getChatInfo();
    useOfficeStore.getState().setChatProviders(chatProvidersFrom(info));
  } catch {
    // keep whatever was known before
  }
}

let seq = 0;
const newId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

const ERROR_KEYS: Record<string, string> = {
  disabled: 'chat.error.disabled',
  chat_disabled: 'chat.error.disabled',
  unknown_agent: 'chat.error.unknownAgent',
  simulated_agent: 'chat.error.simulated',
  unsupported_provider: 'chat.error.provider',
  no_project: 'chat.error.noProject',
  busy: 'chat.error.busy',
  rate_limited: 'chat.error.busy',
  cli_not_found: 'chat.error.cli',
  timeout: 'chat.error.timeout',
  agent_failed: 'chat.error.failed',
  aborted: 'chat.error.failed',
  network: 'chat.error.network',
};

export function chatErrorKey(code: string): string {
  return ERROR_KEYS[code] ?? 'chat.error.failed';
}

function history(key: string): ChatTurn[] {
  const list = useOfficeStore.getState().chats[key] ?? [];
  return list
    .filter((m) => !m.pending && !m.error && m.text)
    .slice(-CHAT_MAX_HISTORY)
    .map((m) => ({ role: m.role, text: m.text }));
}

/** Send a message to an agent. Resolves when the reply is complete (or failed). */
export async function sendChatMessage(key: string, text: string): Promise<void> {
  const st = useOfficeStore.getState();
  const agent = st.agents[key];
  const message = text.trim();
  if (!agent || !message) return;
  const prior = history(key);
  const busy = (st.chats[key] ?? []).some((m) => m.pending);
  if (busy) return;

  st.pushChat(key, { id: newId(), role: 'user', text: message, ts: Date.now() });
  const reply: ChatMessage = { id: newId(), role: 'agent', text: '', ts: Date.now(), pending: true };
  st.pushChat(key, reply);
  const patch = (p: Partial<ChatMessage>) => useOfficeStore.getState().patchChat(key, reply.id, p);

  if (st.connection.mode === 'demo' || agent.simulated) {
    await demoReply(agent, message, patch);
    return;
  }

  const info = await getChatInfo();
  if (!info.enabled || !info.token) {
    patch({ pending: false, error: info.reason === 'remote' ? 'chat.error.remote' : 'chat.error.disabled' });
    return;
  }
  let res: Response;
  try {
    res = await fetch(`/api/chat/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [CHAT_TOKEN_HEADER]: info.token },
      body: JSON.stringify({ message, history: prior, locale: useOfficeStore.getState().settings.locale }),
    });
  } catch {
    patch({ pending: false, error: chatErrorKey('network') });
    return;
  }
  if (!res.ok || !res.body) {
    let code = 'agent_failed';
    try {
      code = ((await res.json()) as { error?: string }).error ?? code;
    } catch {
      // not JSON
    }
    if (res.status === 401 || res.status === 403) resetChatInfo();
    patch({ pending: false, error: chatErrorKey(code) });
    return;
  }

  let acc = '';
  let ended = false;
  const handle = (e: ChatStreamEvent) => {
    if (e.type === 'delta') {
      acc += e.text;
      patch({ text: acc });
    } else if (e.type === 'done') {
      ended = true;
      patch({ text: e.text || acc, pending: false });
    } else if (e.type === 'error') {
      ended = true;
      patch({ pending: false, error: chatErrorKey(e.code) });
    }
  };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl = buf.indexOf('\n');
      while (nl >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) {
          try {
            handle(JSON.parse(line) as ChatStreamEvent);
          } catch {
            // ignore malformed line
          }
        }
        nl = buf.indexOf('\n');
      }
    }
  } catch {
    if (!ended) patch({ pending: false, error: chatErrorKey('network') });
    return;
  }
  if (!ended) patch(acc ? { pending: false } : { pending: false, error: chatErrorKey('agent_failed') });
}

/* --------------------------------- demo ------------------------------------ */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Scripted, clearly-marked demo answer, "typed" a few characters at a time. */
async function demoReply(agent: AgentSnapshot, message: string, patch: (p: Partial<ChatMessage>) => void): Promise<void> {
  const locale = useOfficeStore.getState().settings.locale;
  const t = (k: string, p?: Record<string, string | number>) => translate(locale, k, p);
  const task = agent.currentTask ?? agent.currentTool ?? t('chat.demo.noTask');
  const asksStatus = /(o que|what|status|fazendo|doing|tarefa|task)/i.test(message);
  const text = asksStatus ? t('chat.demo.status', { name: agent.name, task }) : t('chat.demo.generic', { name: agent.name, task });
  patch({ demo: true });
  await sleep(700);
  let shown = '';
  for (const word of text.split(/(\s+)/)) {
    shown += word;
    patch({ text: shown });
    await sleep(word.trim() ? 45 : 0);
  }
  patch({ pending: false, text });
}
