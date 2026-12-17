// Agent Office 3D — OpenCode plugin: pure sanitization helpers (no I/O, no dependencies).
//
// Everything that leaves the plugin process passes through these functions. They keep only
// whitelisted, validated, length-capped fields; prompts, tool inputs/outputs, file contents,
// commands and raw error texts never leave the OpenCode server.
import { isPlainObject } from './config.ts';

export const PROVIDER = 'opencode';
export const TOKEN_HEADER = 'x-agent-office-token';
export const POST_TIMEOUT_MS = 1500;

export const RE_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const RE_TOOL = /^[A-Za-z0-9_.:-]{1,128}$/;
/** Permission actions are category words: edit, read, shell, subagent, external_directory, … */
export const RE_ACTION = /^[a-z][a-z_]{0,39}$/;
export const RE_NOTIFICATION = /^[a-z_]{1,64}$/;
export const RE_ERROR_KIND = /^[a-z][a-z0-9._-]{0,47}$/;
// Control characters and bidi overrides are stripped from every free string.
// eslint-disable-next-line no-control-regex
export const RE_UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u202A-\u202E\u2066-\u2069]/g;

/** OpenCode tools that launch a subagent (v2 name, legacy name). */
export const SUBAGENT_TOOLS = new Set(['subagent', 'task']);
/** Tools whose file input may contribute a file *basename* when shareFileNames is on. */
export const FILE_TOOLS = new Set(['read', 'write', 'edit']);

export type ToolErrorKind = 'interrupted' | 'timeout' | 'not_found' | 'permission' | 'invalid_input' | 'other';

/** Strip unsafe characters, collapse whitespace, truncate to `max` code points. */
export function cleanString(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.slice(0, max * 4).replace(RE_UNSAFE_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s;
}

export function matching(v: unknown, re: RegExp): string | undefined {
  return typeof v === 'string' && re.test(v) ? v : undefined;
}

export function fileBasename(p: unknown): string | undefined {
  if (typeof p !== 'string') return undefined;
  const parts = p.replace(/[\\/]+$/, '').split(/[\\/]/);
  return cleanString(parts[parts.length - 1], 120);
}

export interface ToolDetail {
  description?: string;
  subagent_type?: string;
  file?: string;
}

/**
 * The only tool input fields ever read, and only for the tools where they are useful:
 *  - subagent launchers (`subagent`, legacy `task`): short task description + requested agent
 *  - file tools (`read`, `write`, `edit`), only with shareFileNames: the file *basename*
 * Everything else in `input` (code, commands, prompts, contents, URLs…) is ignored.
 */
export function extractToolDetail(toolName: unknown, input: unknown, shareFileNames: unknown): ToolDetail | undefined {
  if (typeof toolName !== 'string' || !isPlainObject(input)) return undefined;
  const detail: ToolDetail = {};
  if (SUBAGENT_TOOLS.has(toolName)) {
    const description = cleanString(input.description, 100);
    const subagentType = cleanString(input.agent ?? input.subagent_type, 64);
    if (description) detail.description = description;
    if (subagentType) detail.subagent_type = subagentType;
  } else if (shareFileNames === true && FILE_TOOLS.has(toolName)) {
    const file = fileBasename(input.path ?? input.filePath ?? input.file_path);
    if (file) detail.file = file;
  }
  return Object.keys(detail).length > 0 ? detail : undefined;
}

/**
 * Coarse, local classification of a tool failure. The raw error text is only inspected here
 * and never forwarded.
 */
export function classifyToolError(error: unknown, isInterrupt?: unknown): ToolErrorKind {
  if (isInterrupt === true) return 'interrupted';
  const text = typeof error === 'string' ? error : isPlainObject(error) && typeof error.message === 'string' ? error.message : '';
  const e = text.slice(0, 4000);
  if (!e) return 'other';
  if (/interrupt|aborted|cancell?ed by (the )?user|stopped by (the )?user/i.test(e)) return 'interrupted';
  if (/timed? ?out|timeout|ETIMEDOUT|deadline exceeded/i.test(e)) return 'timeout';
  if (/does not exist|not found|no such file|ENOENT|cannot find|could not find|unknown file/i.test(e)) return 'not_found';
  if (/permission|EACCES|EPERM|access is denied|not permitted|not allowed|forbidden|unauthori[sz]ed|denied|rejected/i.test(e)) {
    return 'permission';
  }
  if (/invalid|validation|malformed|must be|is required|required parameter|expected|unexpected|parse error|unknown tool/i.test(e)) {
    return 'invalid_input';
  }
  return 'other';
}

/** Permission action category from an OpenCode permission request (e.g. "edit", "shell"). */
export function permissionAction(v: unknown): string | undefined {
  return matching(v, RE_ACTION);
}

/**
 * Machine category of an OpenCode structured error (SessionStructuredError.type, e.g.
 * "provider.free-limit", "provider.no-route"). Only the type/category ever leaves the
 * plugin; the human-readable message and response body never do.
 */
export function errorKindOf(error: unknown): string | undefined {
  if (!isPlainObject(error)) return undefined;
  const type = typeof error.type === 'string' ? error.type.trim().toLowerCase().slice(0, 48) : '';
  return RE_ERROR_KIND.test(type) ? type : undefined;
}

export function sanitizeReply(v: unknown): 'once' | 'always' | 'reject' | undefined {
  return v === 'once' || v === 'always' || v === 'reject' ? v : undefined;
}
