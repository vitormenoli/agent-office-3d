/**
 * OpenCode adapter: IngestEnvelope (POSTed by integrations/opencode, the Agent Office plugin
 * running inside the OpenCode server) -> NormalizedEvent[].
 *
 * The plugin already whitelists fields, but this module re-validates everything (defense in
 * depth): even if a raw, unsanitized payload is posted here, only the whitelisted, validated
 * fields below can reach the engine. Prompts, tool inputs/outputs, file contents, commands,
 * assistant messages and raw error texts are never read.
 */
import { basename } from '../../../shared/engine.ts';
import type { NormalizedEvent, NormalizedEventKind } from '../../../shared/protocol.ts';

/** Accepted clock skew between the plugin timestamp and the time of receipt. */
export const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

/** Events the plugin emits that map 1:1 to a NormalizedEventKind. */
export const OPENCODE_EVENT_MAP: Readonly<Record<string, NormalizedEventKind>> = Object.freeze({
  'session.start': 'session.start',
  'session.end': 'session.end',
  'prompt.submit': 'prompt.submit',
  'tool.start': 'tool.start',
  'tool.end': 'tool.end',
  'tool.error': 'tool.error',
  'permission.request': 'permission.request',
  notification: 'notification',
  'turn.stop': 'turn.stop',
  'turn.error': 'turn.error',
  'subagent.start': 'subagent.start',
  'subagent.stop': 'subagent.stop',
  compact: 'compact',
});

/** `permission.replied` becomes a release (granted) or a denial depending on the user's reply. */
export const OPENCODE_PERMISSION_REPLIES: Readonly<Record<string, NormalizedEventKind>> = Object.freeze({
  once: 'permission.granted',
  always: 'permission.granted',
  reject: 'permission.denied',
});

const SUBAGENT_TOOLS = new Set(['subagent', 'task']);

const RE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const RE_TOOL = /^[A-Za-z0-9_.:-]{1,128}$/;
const RE_CATEGORY = /^[a-z_]{1,40}$/;
const RE_NOTIFICATION = /^[a-z_]{1,64}$/;
const RE_ERROR_KIND = /^[a-z][a-z0-9._-]{0,47}$/;
// eslint-disable-next-line no-control-regex
const RE_UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u202A-\u202E\u2066-\u2069]/g;

type Obj = Record<string, unknown>;

function isPlainObject(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Strip control/bidi characters, collapse whitespace, truncate to `max` code points. */
export function cleanString(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.slice(0, max * 4).replace(RE_UNSAFE_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s;
}

function matching(v: unknown, re: RegExp): string | undefined {
  return typeof v === 'string' && re.test(v) ? v : undefined;
}

/** Validates the envelope and returns the timestamp to use, or null when invalid. */
function validateEnvelope(body: unknown, receivedAt: number): { ts: number; payload: Obj; simulated: boolean } | null {
  if (!isPlainObject(body)) return null;
  if (body.v !== 1) return null;
  if (body.source !== 'hook' && body.source !== 'simulator') return null;
  if (!isPlainObject(body.payload)) return null;
  const now = Number.isFinite(receivedAt) ? receivedAt : Date.now();
  const raw = body.ts;
  const ts = typeof raw === 'number' && Number.isFinite(raw) && Math.abs(raw - now) <= MAX_CLOCK_SKEW_MS ? raw : now;
  return { ts, payload: body.payload, simulated: body.source === 'simulator' };
}

/**
 * Convert one envelope into zero or one NormalizedEvent.
 * Never throws; returns [] for anything it cannot understand.
 */
export function normalizeOpencode(body: unknown, receivedAt: number): NormalizedEvent[] {
  try {
    const env = validateEnvelope(body, receivedAt);
    if (!env) return [];
    const p = env.payload;

    const eventName = typeof p.event === 'string' ? p.event : '';
    let kind: NormalizedEventKind | undefined;
    if (eventName === 'permission.replied') {
      const reply = typeof p.reply === 'string' ? p.reply : '';
      kind = Object.prototype.hasOwnProperty.call(OPENCODE_PERMISSION_REPLIES, reply)
        ? OPENCODE_PERMISSION_REPLIES[reply]
        : undefined;
    } else if (Object.prototype.hasOwnProperty.call(OPENCODE_EVENT_MAP, eventName)) {
      kind = OPENCODE_EVENT_MAP[eventName];
    }
    if (!kind) return [];

    const sessionId = matching(p.session_id, RE_ID);
    if (!sessionId) return [];

    // An event from inside a subagent with an unusable id cannot be attributed safely.
    let agentId: string | undefined;
    if (p.agent_id !== undefined && p.agent_id !== null) {
      agentId = matching(p.agent_id, RE_ID);
      if (!agentId) return [];
    }

    const ev: NormalizedEvent = { provider: 'opencode', kind, ts: env.ts, sessionId };
    if (agentId) ev.agentId = agentId;

    const agentType = cleanString(p.agent_type, 64);
    if (agentType && agentId) ev.agentType = agentType;

    const cwd = cleanString(p.cwd, 1024);
    if (cwd) {
      ev.projectPath = cwd;
      const name = cleanString(basename(cwd), 80);
      if (name) ev.projectName = name;
    }

    const toolName = matching(p.tool_name, RE_TOOL);
    if (toolName) ev.toolName = toolName;
    const toolUseId = matching(p.tool_use_id, RE_ID);
    if (toolUseId) ev.toolUseId = toolUseId;

    if (kind === 'session.end') {
      const reason = matching(p.reason, RE_CATEGORY);
      if (reason) ev.reason = reason;
    }

    if (kind === 'notification') {
      const nt = matching(p.notification_type, RE_NOTIFICATION);
      if (nt) ev.notificationType = nt;
    }

    if (kind === 'tool.error' || kind === 'turn.error') {
      const errorKind = matching(p.error_kind, RE_ERROR_KIND);
      if (errorKind) ev.errorKind = errorKind;
    }
    if (kind === 'tool.error' && typeof p.is_interrupt === 'boolean') ev.isInterrupt = p.is_interrupt;

    const model = cleanString(p.model, 100);
    if (model) ev.model = model;
    const title = cleanString(p.session_title, 80);
    if (title) ev.sessionTitle = title;

    if (isPlainObject(p.tool_detail)) {
      const d = p.tool_detail;
      const launcher = toolName !== undefined && SUBAGENT_TOOLS.has(toolName);
      if (launcher || kind === 'subagent.start') {
        const description = cleanString(d.description, 100);
        if (description) ev.detail = description;
      }
      if (launcher) {
        const subagentType = cleanString(d.subagent_type, 64);
        if (subagentType) ev.subagentType = subagentType;
      }
      if (!ev.detail && typeof d.file === 'string') {
        const file = cleanString(basename(d.file), 120);
        if (file) ev.detail = file;
      }
    }

    if (env.simulated) ev.simulated = true;
    return [ev];
  } catch {
    return [];
  }
}
