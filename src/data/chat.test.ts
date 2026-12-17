import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_TOKEN_HEADER } from '../../shared/chat.ts';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { useOfficeStore } from '../state/store.ts';
import { canChatWith } from '../../shared/chat.ts';
import { chatErrorKey, chatProvidersFrom, refreshChatProviders, resetChatInfo, sendChatMessage } from './chat.ts';

const KEY = 'claude-code:abc123';

function agent(over: Partial<AgentSnapshot> = {}): AgentSnapshot {
  return {
    key: KEY,
    provider: 'claude-code',
    kind: 'main',
    sessionId: 'abc123',
    shortId: 'cc-abc123',
    name: 'Ada',
    color: '#4f9dff',
    deskIndex: 0,
    state: 'working',
    stateSince: 0,
    currentTool: 'Edit',
    createdAt: 0,
    lastEventAt: 0,
    toolCount: 1,
    errorCount: 0,
    recent: [],
    simulated: false,
    ...over,
  };
}

function ndjsonResponse(chunks: string[]): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
}

const messages = () => useOfficeStore.getState().chats[KEY] ?? [];

beforeEach(() => {
  resetChatInfo();
  useOfficeStore.getState().clearAll();
  useOfficeStore.setState({ chats: {}, chatKey: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('agent chat (client)', () => {
  it('demo mode answers locally, typed and marked as demo, without any request', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    useOfficeStore.getState().setConnection({ mode: 'demo' });
    useOfficeStore.getState().upsertAgent(agent({ simulated: true }));

    const done = sendChatMessage(KEY, '  o que você está fazendo?  ');
    await vi.runAllTimersAsync();
    await done;

    const [user, reply] = messages();
    expect(user).toMatchObject({ role: 'user', text: 'o que você está fazendo?' });
    expect(reply).toMatchObject({ role: 'agent', pending: false, demo: true });
    expect(reply.text).toContain('Ada');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('live mode streams the NDJSON reply into the pending message', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url === '/api/chat') return new Response(JSON.stringify({ enabled: true, token: 'tok-1' }), { status: 200 });
        // Lines split across chunks on purpose.
        return ndjsonResponse(['{"type":"start"}\n{"type":"del', 'ta","text":"Estou "}\n', '{"type":"delta","text":"editando."}\n{"type":"done","text":"Estou editando."}\n']);
      }),
    );
    useOfficeStore.getState().setConnection({ mode: 'live' });
    useOfficeStore.getState().upsertAgent(agent());

    await sendChatMessage(KEY, 'status?');

    const post = calls.find((c) => c.url === `/api/chat/${encodeURIComponent(KEY)}`);
    expect(post?.init?.method).toBe('POST');
    expect((post?.init?.headers as Record<string, string>)[CHAT_TOKEN_HEADER]).toBe('tok-1');
    expect(JSON.parse(String(post?.init?.body))).toMatchObject({ message: 'status?', history: [] });
    expect(messages()[1]).toMatchObject({ role: 'agent', text: 'Estou editando.', pending: false });
    expect(messages()[1].error).toBeUndefined();
  });

  it('shows how to turn chat on when the service has it off', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ enabled: false, reason: 'disabled' }), { status: 200 })),
    );
    useOfficeStore.getState().setConnection({ mode: 'live' });
    useOfficeStore.getState().upsertAgent(agent());
    await sendChatMessage(KEY, 'oi');
    expect(messages()[1]).toMatchObject({ pending: false, error: 'chat.error.disabled' });
  });

  it('publishes chat-capable providers and only opens chat for agents that can answer', async () => {
    expect(chatProvidersFrom({ enabled: true, providers: ['claude-code', 42 as unknown as string, 'claude-code'] })).toEqual([
      'claude-code',
    ]);
    expect(chatProvidersFrom({ enabled: false, reason: 'disabled' })).toEqual([]);
    expect(chatProvidersFrom(null)).toEqual([]);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ enabled: true, token: 't', providers: ['claude-code'] }), { status: 200 })),
    );
    useOfficeStore.getState().setConnection({ mode: 'live' });
    await refreshChatProviders();
    expect(useOfficeStore.getState().chatProviders).toEqual(['claude-code']);

    const claudeKey = 'claude-code:s1';
    const ocKey = 'opencode:ses_1';
    useOfficeStore.getState().upsertAgent(agent({ key: claudeKey, sessionId: 's1' }));
    useOfficeStore.getState().upsertAgent(agent({ key: ocKey, provider: 'opencode', sessionId: 'ses_1', name: 'Aldo' }));

    // OpenCode has no chat adapter yet: Talk stays closed even with chat enabled for Claude Code.
    useOfficeStore.getState().openChat(ocKey);
    expect(useOfficeStore.getState().chatKey).toBeNull();
    useOfficeStore.getState().openChat(claudeKey);
    expect(useOfficeStore.getState().chatKey).toBe(claudeKey);
    useOfficeStore.getState().closeChat();

    // Demo mode and simulated agents answer with a local script, so they can chat.
    useOfficeStore.getState().upsertAgent(agent({ key: ocKey, provider: 'opencode', sessionId: 'ses_1', simulated: true }));
    useOfficeStore.getState().openChat(ocKey);
    expect(useOfficeStore.getState().chatKey).toBe(ocKey);
    useOfficeStore.getState().clearAll();
    useOfficeStore.getState().setConnection({ mode: 'demo' });
    useOfficeStore.getState().upsertAgent(agent({ key: ocKey, provider: 'opencode', sessionId: 'ses_1' }));
    useOfficeStore.getState().openChat(ocKey);
    expect(useOfficeStore.getState().chatKey).toBe(ocKey);
    expect(canChatWith({ provider: 'opencode' }, 'demo', [])).toBe(true);
  });

  it('maps server error codes and ignores a second message while one is pending', async () => {
    expect(chatErrorKey('cli_not_found')).toBe('chat.error.cli');
    expect(chatErrorKey('whatever')).toBe('chat.error.failed');

    let release: ((r: Response) => void) | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url === '/api/chat'
          ? Promise.resolve(new Response(JSON.stringify({ enabled: true, token: 't' }), { status: 200 }))
          : new Promise<Response>((r) => (release = r)),
      ),
    );
    useOfficeStore.getState().setConnection({ mode: 'live' });
    useOfficeStore.getState().upsertAgent(agent());
    const first = sendChatMessage(KEY, 'um');
    await vi.waitFor(() => expect(messages()).toHaveLength(2));
    await sendChatMessage(KEY, 'dois'); // ignored: a reply is pending
    expect(messages()).toHaveLength(2);
    await vi.waitFor(() => expect(release).not.toBeNull());
    release!(new Response(JSON.stringify({ error: 'busy' }), { status: 429 }));
    await first;
    expect(messages()[1]).toMatchObject({ pending: false, error: 'chat.error.busy' });
  });
});
