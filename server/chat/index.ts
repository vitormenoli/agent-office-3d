import { createAntigravityChat } from './antigravity.ts';
import { googleChatPrompt } from './google-context.ts';
import { agentContext } from '../live/context.ts';
import { ProviderStore } from '../providers/store.ts';
import { requestApi } from '../providers/api.ts';
/**
 * Chat adapter registry. Claude Code is implemented; the others are listed as "coming soon"
 * (they show on the PRÓXIMAS VERSÕES board) and are never used.
 *
 * Adding one: create server/chat/<provider>.ts exporting an AgentChatAdapter with
 * implemented: true (see claude-code.ts and docs/agent-chat.md), then register it here in
 * place of its stub.
 */
import { createClaudeCodeChat } from './claude-code.ts';
import type { AgentChatAdapter } from './types.ts';

function stub(id: string, displayName: string): AgentChatAdapter {
  return {
    id,
    displayName,
    implemented: false,
    send: async (_req, emit) => emit({ type: 'error', code: 'unsupported_provider' }),
  };
}

export const plannedChatAdapters: readonly AgentChatAdapter[] = [
  stub('codex', 'OpenAI Codex CLI'),
];

export function createChatRegistry(extra: AgentChatAdapter[] = [], store = new ProviderStore()): (providerId: string) => AgentChatAdapter | undefined {
  const map = new Map<string, AgentChatAdapter>();
  for (const a of plannedChatAdapters) map.set(a.id, a);
  const claude = createClaudeCodeChat();
  map.set('claude-code', { ...claude, async send(req, emit, signal) {
    const settings = store.read();
    const profile = settings.chatMode === 'api' ? settings.profiles.find((p) => p.id === settings.activeId) : undefined;
    if (!profile) return claude.send(req, emit, signal);
    try {
      emit({ type: 'start' });
      const context = agentContext(req.agent, settings.profiles.flatMap((p) => p.keys.map((k) => k.secret)));
      const text = await requestApi(profile, googleChatPrompt(req, context.text), signal, store);
      emit({ type: 'done', text });
    } catch { emit({ type: 'error', code: signal.aborted ? 'aborted' : 'agent_failed' }); }
  } });
  const native = createAntigravityChat();
  for (const id of ['antigravity', 'gemini-cli']) map.set(id, {
    id, displayName: id === 'antigravity' ? 'Google Antigravity' : 'Gemini CLI', implemented: true,
    async send(req, emit, signal) {
      try {
        const settings = store.read();
        const profile = settings.chatMode === 'api' ? settings.profiles.find((p) => p.id === settings.activeId) : undefined;
        if (!profile) {
          if (id === 'antigravity') return await native.send(req, emit, signal);
          emit({ type: 'error', code: 'unsupported_provider' });
          return;
        }
        emit({ type: 'start' });
        const text = await requestApi(profile, googleChatPrompt(req, agentContext(req.agent, settings.profiles.flatMap((p) => p.keys.map((k) => k.secret))).text), signal, store);
        emit({ type: 'done', text });
      } catch {
        emit({ type: 'error', code: signal.aborted ? 'aborted' : 'agent_failed' });
      }
    },
  });
  for (const a of extra) map.set(a.id, a);
  return (id) => {
    const a = map.get(id);
    return a?.implemented ? a : undefined;
  };
}

export type { AgentChatAdapter, ChatRequest } from './types.ts';
