/**
 * Agent chat ("E para conversar") — contract shared by the local service and the browser.
 *
 *   GET  /api/chat           → ChatInfo (is chat on? + the per-run chat token)
 *   POST /api/chat/:agentKey → body ChatRequestBody, header CHAT_TOKEN_HEADER;
 *                              response: NDJSON stream of ChatStreamEvent (one JSON per line)
 *
 * The reply comes from a temporary, read-only copy of the agent's session (Claude Code:
 * `claude -p --resume <session> --fork-session --no-session-persistence`): it remembers the
 * agent's work, but nothing said here reaches the agent running in the terminal.
 * Off by default; enable with `"chat": true` in ~/.agent-office-3d/config.json.
 */

export const CHAT_TOKEN_HEADER = 'x-agent-office-chat';
export const CHAT_MAX_MESSAGE = 2000;
export const CHAT_MAX_HISTORY = 8;
export const CHAT_MAX_BODY_BYTES = 40 * 1024;

export type ChatRole = 'user' | 'agent';

export interface ChatTurn {
  role: ChatRole;
  text: string;
}

export interface ChatRequestBody {
  message: string;
  /** Earlier turns of this side chat (oldest first), so the fork keeps the conversation. */
  history?: ChatTurn[];
  locale?: 'en' | 'pt-BR';
}

export interface ChatInfo {
  enabled: boolean;
  /** Present only when enabled. Random per service run; required by POST /api/chat/:key. */
  token?: string;
  /** Why chat is off: 'disabled' (config) or 'remote' (--allow-remote never allows chat). */
  reason?: 'disabled' | 'remote';
  /**
   * Provider ids that have a working chat adapter on this service (e.g. 'claude-code');
   * independent of `enabled`, so the office can hide "Talk" for agents that cannot answer.
   */
  providers?: string[];
}

/**
 * Whether the office can chat with an agent: demo mode and simulated agents answer with a
 * local script; a live agent needs a chat adapter for its provider (OpenCode has none yet).
 */
export function canChatWith(
  agent: { provider: string; simulated?: boolean },
  mode: 'live' | 'demo',
  chatProviders: readonly string[],
): boolean {
  if (mode === 'demo' || agent.simulated === true) return true;
  return chatProviders.includes(agent.provider);
}

export type ChatErrorCode =
  | 'disabled'
  | 'unknown_agent'
  | 'simulated_agent'
  | 'unsupported_provider'
  | 'no_project'
  | 'busy'
  | 'cli_not_found'
  | 'timeout'
  | 'agent_failed'
  | 'aborted';

export type ChatStreamEvent =
  | { type: 'start' }
  | { type: 'delta'; text: string }
  | { type: 'done'; text: string }
  | { type: 'error'; code: ChatErrorCode };

/** Validate and normalize a request body. Returns null when invalid. */
export function parseChatBody(raw: unknown): { message: string; history: ChatTurn[]; locale: 'en' | 'pt-BR' } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.message !== 'string') return null;
  const message = cleanText(r.message, CHAT_MAX_MESSAGE);
  if (!message) return null;
  const history: ChatTurn[] = [];
  if (r.history !== undefined) {
    if (!Array.isArray(r.history)) return null;
    for (const h of r.history.slice(-CHAT_MAX_HISTORY)) {
      if (!h || typeof h !== 'object') return null;
      const t = h as Record<string, unknown>;
      if ((t.role !== 'user' && t.role !== 'agent') || typeof t.text !== 'string') return null;
      const text = cleanText(t.text, CHAT_MAX_MESSAGE);
      if (text) history.push({ role: t.role, text });
    }
  }
  const locale = r.locale === 'pt-BR' ? 'pt-BR' : 'en';
  return { message, history, locale };
}

/** Strip control / bidi characters (keep newlines and tabs) and cap the length. */
export function cleanText(s: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  const out = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g, '').trim();
  return out.length > max ? out.slice(0, max) : out;
}
