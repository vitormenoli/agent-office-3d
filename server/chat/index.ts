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
  stub('antigravity', 'Google Antigravity'),
];

/** Every working chat adapter: implemented built-ins plus `extra` replacements (tests). */
export function listChatAdapters(extra: AgentChatAdapter[] = []): AgentChatAdapter[] {
  const map = new Map<string, AgentChatAdapter>();
  for (const a of plannedChatAdapters) map.set(a.id, a);
  map.set('claude-code', createClaudeCodeChat());
  for (const a of extra) map.set(a.id, a);
  return [...map.values()].filter((a) => a.implemented);
}

/** Provider ids that can answer chat today (e.g. ['claude-code']). */
export function chatProviderIds(extra: AgentChatAdapter[] = []): string[] {
  return listChatAdapters(extra).map((a) => a.id);
}

export function createChatRegistry(extra: AgentChatAdapter[] = []): (providerId: string) => AgentChatAdapter | undefined {
  const map = new Map(listChatAdapters(extra).map((a) => [a.id, a]));
  return (id) => map.get(id);
}

export type { AgentChatAdapter, ChatRequest } from './types.ts';
