/** Formatting helpers for the app shell (pure, locale-aware through the provided `t`). */
import type { ActivityEntry, AgentSnapshot, AgentState } from '../../shared/protocol.ts';

export type TFn = (key: string, params?: Record<string, string | number>) => string;
/** Returns the raw (English) template of a message key, or undefined if the key does not exist. */
export type Lookup = (key: string) => string | undefined;

const pad = (n: number) => String(n).padStart(2, '0');

/** Local wall-clock time as HH:MM:SS. */
export function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Compact elapsed time: 5s, 3m, 2h, 4d. */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** "just now" / "5s ago" / "há 5s". */
export function formatAgo(t: TFn, ts: number, now: number): string {
  const ms = now - ts;
  if (ms < 2000) return t('time.justNow');
  return t('time.ago', { time: formatElapsed(ms) });
}

/** Seconds until `ts`, never negative. */
export function secondsUntil(ts: number | undefined, now: number): number {
  if (!ts) return 0;
  return Math.max(0, Math.ceil((ts - now) / 1000));
}

export function shortSession(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

/**
 * Name shown for an agent. In crew mode a main session is not a character in the room,
 * only the coordinator in the command panel: it gets a plain label instead of a generated
 * friendly name (sessions stay distinguishable by their short id).
 */
export function agentName(t: TFn, agent: Pick<AgentSnapshot, 'kind' | 'name'>, crewMode: boolean): string {
  return crewMode && agent.kind === 'main' ? t('app.command.mainSession') : agent.name;
}

export function isActive(state: AgentState): boolean {
  return state === 'working' || state === 'waiting';
}

/** Human label for an engine stateReason ("tool.start", "notification.permission_prompt", ...). */
export function reasonLabel(t: TFn, lookup: Lookup, reason: string | undefined): string | null {
  if (!reason) return null;
  const key = `reason.${reason}`;
  return lookup(key) !== undefined ? t(key) : reason;
}

/** Translate a short machine label (error kind, session reason, notification type) with a raw fallback. */
export function labelFor(t: TFn, lookup: Lookup, prefix: string, value: string | number | undefined): string | undefined {
  if (value === undefined || value === '') return undefined;
  const key = `${prefix}.${value}`;
  return lookup(key) !== undefined ? t(key) : String(value);
}

/**
 * Render an ActivityEntry into a localized sentence.
 * Templates (src/i18n/app.ts) only reference parameters that are always present for that kind;
 * optional parameters (detail / type / reason) are appended here so missing ones never leak
 * a raw "{placeholder}" into the UI.
 */
export function activityText(t: TFn, lookup: Lookup, entry: Pick<ActivityEntry, 'kind' | 'messageKey' | 'params'>): string {
  const p = entry.params ?? {};
  let key = entry.messageKey;
  if (entry.kind === 'tool.error' && p.reason === 'interrupt') key = 'activity.tool.interrupt';
  if (entry.kind === 'notification' && p.type !== undefined && lookup(`activity.notification.${p.type}`) !== undefined) {
    key = `activity.notification.${p.type}`;
  }
  if ((entry.kind === 'permission.request' || entry.kind === 'permission.denied') && p.tool === undefined) {
    key = `${key}.generic`;
  }
  const params: Record<string, string | number> = { tool: t('activity.someTool'), ...p };
  if (entry.kind === 'notification') params.type = labelFor(t, lookup, 'notificationType', p.type) ?? t('activity.unknownType');

  const template = lookup(key);
  let text = template !== undefined ? t(key, params) : t('activity.generic', { kind: entry.kind });

  const used = (name: string) => template !== undefined && template.includes(`{${name}}`);
  const extras: string[] = [];
  if (p.type !== undefined && !used('type') && entry.kind !== 'notification') extras.push(String(p.type));
  if (p.reason !== undefined && !used('reason') && p.reason !== 'interrupt') {
    const prefix = entry.kind === 'turn.error' ? 'errorKind' : 'sessionReason';
    extras.push(labelFor(t, lookup, prefix, p.reason) ?? String(p.reason));
  }
  if (extras.length) text += ` (${extras.join(' · ')})`;
  if (p.detail !== undefined && !used('detail')) text += ` — ${p.detail}`;
  return text;
}
