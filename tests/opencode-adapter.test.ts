import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { normalizeOpencode, OPENCODE_EVENT_MAP, OPENCODE_PERMISSION_REPLIES } from '../server/adapters/opencode/index.ts';
import { getAdapter, listAdapters, listProviders, opencodeAdapter, resetAdapters } from '../server/adapters/index.ts';
import { OfficeEngine } from '../shared/engine.ts';
import type { NormalizedEvent, NormalizedEventKind } from '../shared/protocol.ts';
import {
  classifyToolError,
  errorKindOf,
  extractToolDetail,
  permissionAction,
  sanitizeReply,
} from '../integrations/opencode/sanitize.ts';
import { parseConfig } from '../integrations/opencode/config.ts';

const NOW = 1_780_000_000_000;
const SID = 'ses_d7a842231ffeuMaPzlaqCVFEhC';
const CHILD = 'ses_d7a840c54ffen94F3FPucF6xW3';

function env(payload: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return { v: 1, source: 'hook', ts: NOW, payload, ...extra };
}

function one(payload: Record<string, unknown>, extra: Record<string, unknown> = {}): NormalizedEvent {
  const out = normalizeOpencode(env(payload, extra), NOW);
  expect(out).toHaveLength(1);
  return out[0];
}

describe('envelope validation', () => {
  const base = { event: 'turn.stop', session_id: SID };

  it('accepts a valid envelope', () => {
    expect(normalizeOpencode(env(base), NOW)).toHaveLength(1);
  });

  it.each([
    ['null', null],
    ['string', 'hello'],
    ['array', [env(base)]],
    ['wrong version', { ...env(base), v: 2 }],
    ['missing version', { source: 'hook', ts: NOW, payload: base }],
    ['bad source', { ...env(base), source: 'browser' }],
    ['payload not object', { ...env(base), payload: 'x' }],
    ['payload array', { ...env(base), payload: [base] }],
  ])('rejects %s', (_name, body) => {
    expect(normalizeOpencode(body, NOW)).toEqual([]);
  });

  it('uses the plugin timestamp when within ±1 day, else the receive time', () => {
    expect(one(base, { ts: NOW - 5_000 }).ts).toBe(NOW - 5_000);
    expect(one(base, { ts: NOW - 2 * 86_400_000 }).ts).toBe(NOW);
    expect(one(base, { ts: NOW + 2 * 86_400_000 }).ts).toBe(NOW);
    expect(one(base, { ts: Number.NaN }).ts).toBe(NOW);
    expect(one(base, { ts: '123' }).ts).toBe(NOW);
  });

  it('marks simulator envelopes as simulated and never generates simulated events for hooks', () => {
    expect(one(base).simulated).toBeUndefined();
    expect(one(base, { source: 'simulator' }).simulated).toBe(true);
  });

  it('validates session_id, agent_id, tool_name and tool_use_id', () => {
    expect(normalizeOpencode(env({ ...base, session_id: '../etc/passwd' }), NOW)).toEqual([]);
    expect(normalizeOpencode(env({ ...base, session_id: '' }), NOW)).toEqual([]);
    expect(normalizeOpencode(env({ ...base, session_id: 'x'.repeat(129) }), NOW)).toEqual([]);
    expect(normalizeOpencode(env({ ...base, session_id: 42 }), NOW)).toEqual([]);
    expect(normalizeOpencode(env({ ...base, agent_id: 'bad id!' }), NOW)).toEqual([]);
    const ev = one({ ...base, event: 'tool.start', tool_name: 'rm -rf /' });
    expect(ev.toolName).toBeUndefined();
    expect(one({ ...base, event: 'tool.start', tool_name: 'mcp__penpot__create' }).toolName).toBe('mcp__penpot__create');
  });

  it('caps and cleans strings', () => {
    const ev = one({
      ...base,
      event: 'tool.start',
      tool_name: 'subagent',
      tool_detail: { description: 'a\u0000b\u202e' + 'x'.repeat(300), subagent_type: 'Explore' },
      model: 'm'.repeat(500),
      session_title: 't'.repeat(500),
    });
    expect(ev.detail!.length).toBeLessThanOrEqual(100);
    expect(ev.detail).not.toContain(String.fromCharCode(0));
    expect(ev.detail).not.toContain(String.fromCharCode(0x202e));
    expect(ev.model!.length).toBeLessThanOrEqual(100);
    expect(ev.sessionTitle!.length).toBeLessThanOrEqual(80);
  });

  it('returns [] for unknown events and never throws', () => {
    expect(normalizeOpencode(env({ ...base, event: 'something.else' }), NOW)).toEqual([]);
    expect(normalizeOpencode(env({ ...base, event: 'constructor' }), NOW)).toEqual([]);
    expect(normalizeOpencode(undefined, NOW)).toEqual([]);
    expect(normalizeOpencode({ v: 1, source: 'hook', ts: NOW, payload: { get event() { throw new Error('boom'); } } }, NOW)).toEqual([]);
  });
});

describe('event mapping', () => {
  it('maps every documented plugin event to a NormalizedEventKind', () => {
    const expected: Record<string, NormalizedEventKind> = {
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
    };
    expect(OPENCODE_EVENT_MAP).toEqual(expected);
    for (const [event, kind] of Object.entries(expected)) {
      const ev = one({ event, session_id: SID });
      expect(ev.kind).toBe(kind);
      expect(ev.provider).toBe('opencode');
      expect(ev.sessionId).toBe(SID);
    }
  });

  it('permission.replied becomes permission.granted or permission.denied', () => {
    expect(OPENCODE_PERMISSION_REPLIES).toEqual({ once: 'permission.granted', always: 'permission.granted', reject: 'permission.denied' });
    for (const reply of ['once', 'always']) {
      const ev = one({ event: 'permission.replied', session_id: SID, reply, tool_name: 'edit' });
      expect(ev.kind).toBe('permission.granted');
      expect(ev.toolName).toBe('edit');
    }
    const denied = one({ event: 'permission.replied', session_id: SID, reply: 'reject', tool_name: 'edit' });
    expect(denied.kind).toBe('permission.denied');
    expect(denied.toolName).toBe('edit');
    expect(normalizeOpencode(env({ event: 'permission.replied', session_id: SID, reply: 'maybe' }), NOW)).toEqual([]);
    expect(normalizeOpencode(env({ event: 'permission.replied', session_id: SID }), NOW)).toEqual([]);
  });

  it('only sets provider-specific fields on the kinds that use them', () => {
    const start = one({ event: 'session.start', session_id: SID, reason: 'startup', is_interrupt: true, error_kind: 'rate_limit' });
    expect(start.reason).toBeUndefined();
    expect(start.isInterrupt).toBeUndefined();
    expect(start.errorKind).toBeUndefined();

    const end = one({ event: 'session.end', session_id: SID, reason: 'deleted' });
    expect(end.reason).toBe('deleted');
    expect(one({ event: 'session.end', session_id: SID, reason: 'not a category!' }).reason).toBeUndefined();

    const note = one({ event: 'notification', session_id: SID, notification_type: 'agent_needs_input' });
    expect(note.notificationType).toBe('agent_needs_input');
    expect(one({ event: 'notification', session_id: SID, notification_type: 'Bad Type!' }).notificationType).toBeUndefined();
  });

  it('accepts machine error categories but drops raw error text', () => {
    const failed = one({
      event: 'turn.error',
      session_id: SID,
      error_kind: 'provider.free-limit',
      message: 'SECRET raw error message',
      error: { message: 'SECRET', response: { body: 'SECRET' } },
    });
    expect(failed.errorKind).toBe('provider.free-limit');
    expect(JSON.stringify(failed)).not.toContain('SECRET');
    expect(one({ event: 'turn.error', session_id: SID, error_kind: 'Free Limit!' }).errorKind).toBeUndefined();
    const toolErr = one({ event: 'tool.error', session_id: SID, error_kind: 'permission', is_interrupt: true });
    expect(toolErr.isInterrupt).toBe(true);
    expect(one({ event: 'tool.error', session_id: SID, is_interrupt: 'yes' }).isInterrupt).toBeUndefined();
  });

  it('maps agent_id / agent_type only for subagent events', () => {
    const child = one({ event: 'tool.start', session_id: SID, agent_id: CHILD, agent_type: 'explore', tool_name: 'read' });
    expect(child.sessionId).toBe(SID);
    expect(child.agentId).toBe(CHILD);
    expect(child.agentType).toBe('explore');
    // agent_type without agent_id is meaningless and dropped
    expect(one({ event: 'tool.start', session_id: SID, agent_type: 'explore' }).agentType).toBeUndefined();
  });

  it('derives project name from cwd and keeps the path local', () => {
    const ev = one({ event: 'session.start', session_id: SID, cwd: '/Users/me/Projects/demo-app' });
    expect(ev.projectPath).toBe('/Users/me/Projects/demo-app');
    expect(ev.projectName).toBe('demo-app');
  });

  it('reads tool_detail only for subagent launchers and subagent.start', () => {
    const launch = one({
      event: 'tool.start',
      session_id: SID,
      tool_name: 'subagent',
      tool_detail: { description: 'List files in directory', subagent_type: 'explore', file: 'secret.ts' },
    });
    expect(launch.detail).toBe('List files in directory');
    expect(launch.subagentType).toBe('explore');

    const legacy = one({
      event: 'tool.start',
      session_id: SID,
      tool_name: 'task',
      tool_detail: { description: 'Legacy task', subagent_type: 'general' },
    });
    expect(legacy.detail).toBe('Legacy task');
    expect(legacy.subagentType).toBe('general');

    const child = one({
      event: 'subagent.start',
      session_id: SID,
      agent_id: CHILD,
      agent_type: 'explore',
      tool_detail: { description: 'List files in directory', subagent_type: 'ignored' },
    });
    expect(child.kind).toBe('subagent.start');
    expect(child.detail).toBe('List files in directory');
    expect(child.subagentType).toBeUndefined();

    // a regular tool cannot inject a description / subagent type
    const read = one({ event: 'tool.start', session_id: SID, tool_name: 'read', tool_detail: { description: 'nope', subagent_type: 'nope' } });
    expect(read.detail).toBeUndefined();
    expect(read.subagentType).toBeUndefined();

    // file detail is reduced to a basename
    const fileEv = one({
      event: 'tool.start',
      session_id: SID,
      tool_name: 'read',
      tool_detail: { file: '/Users/me/secret-folder/app.ts', description: 'ignored' },
    });
    expect(fileEv.detail).toBe('app.ts');
    expect(JSON.stringify(fileEv)).not.toContain('secret-folder');
  });

  it('privacy: a raw payload full of secrets yields an event without any of them', () => {
    const secrets = {
      prompt: 'SUPER-SECRET-PROMPT',
      code: 'SUPER-SECRET-CODE',
      command: 'SUPER-SECRET-COMMAND',
      content: 'SUPER-SECRET-FILE-CONTENT',
      output: 'SUPER-SECRET-OUTPUT',
      message: 'SUPER-SECRET-MESSAGE',
      transcript_path: '/home/me/.secret/transcript.jsonl',
      error: 'SUPER-SECRET-ERROR',
      response: 'SUPER-SECRET-RESPONSE',
    };
    const payload = {
      event: 'tool.start',
      session_id: SID,
      tool_name: 'read',
      cwd: '/work/demo',
      ...secrets,
      tool_detail: { ...secrets, description: 'ok' },
      raw: secrets,
    };
    const out = normalizeOpencode(env(payload), NOW);
    expect(out).toHaveLength(1);
    const text = JSON.stringify(out);
    for (const value of Object.values(secrets)) expect(text).not.toContain(value);
    expect(out[0].detail).toBeUndefined();
  });
});

describe('OpenCode sanitize helpers (plugin side)', () => {
  it('classifies tool failures coarsely without keeping the message', () => {
    expect(classifyToolError('File not found: /definitely/not/here.txt', false)).toBe('not_found');
    expect(classifyToolError({ message: 'This non-interactive run cannot ask the user for permission, so the request was rejected.' }, false)).toBe('permission');
    expect(classifyToolError('EACCES: permission denied', false)).toBe('permission');
    expect(classifyToolError('request timed out after 30s', false)).toBe('timeout');
    expect(classifyToolError('Unknown tool \'shell\'', false)).toBe('invalid_input');
    expect(classifyToolError('Operation aborted by the user', false)).toBe('interrupted');
    expect(classifyToolError('anything', true)).toBe('interrupted');
    expect(classifyToolError('something odd happened', false)).toBe('other');
    expect(classifyToolError(undefined, false)).toBe('other');
  });

  it('extracts tool detail only for whitelisted tools and only whitelisted fields', () => {
    const input = { agent: 'explore', description: 'List files in directory', prompt: 'SECRET PROMPT', sessionID: 'ses_x' };
    expect(extractToolDetail('subagent', input, false)).toEqual({ description: 'List files in directory', subagent_type: 'explore' });
    expect(JSON.stringify(extractToolDetail('subagent', input, false))).not.toContain('SECRET');
    expect(extractToolDetail('task', { subagent_type: 'general', description: 'Legacy' }, false)).toEqual({
      description: 'Legacy',
      subagent_type: 'general',
    });
    // shareFileNames off: file tools never contribute anything
    expect(extractToolDetail('read', { path: '/Users/me/private/app.ts' }, false)).toBeUndefined();
    // shareFileNames on: only the basename
    expect(extractToolDetail('read', { path: '/Users/me/private/app.ts' }, true)).toEqual({ file: 'app.ts' });
    expect(extractToolDetail('write', { filePath: '/tmp/out.txt' }, true)).toEqual({ file: 'out.txt' });
    expect(extractToolDetail('edit', { file_path: 'C:\\work\\index.ts' }, true)).toEqual({ file: 'index.ts' });
    // other tools never contribute a file
    expect(extractToolDetail('execute', { code: 'return await tools.read({ path: "/etc/passwd" })' }, true)).toBeUndefined();
    expect(extractToolDetail('subagent', null, true)).toBeUndefined();
  });

  it('normalizes permission actions, replies and structured error categories', () => {
    expect(permissionAction('external_directory')).toBe('external_directory');
    expect(permissionAction('shell')).toBe('shell');
    expect(permissionAction('Edit Something!')).toBeUndefined();
    expect(sanitizeReply('once')).toBe('once');
    expect(sanitizeReply('always')).toBe('always');
    expect(sanitizeReply('reject')).toBe('reject');
    expect(sanitizeReply('maybe')).toBeUndefined();
    expect(errorKindOf({ type: 'provider.free-limit', message: 'SECRET' })).toBe('provider.free-limit');
    expect(errorKindOf({ type: 'provider.no-route' })).toBe('provider.no-route');
    expect(errorKindOf({ type: 'Weird Type!' })).toBeUndefined();
    expect(errorKindOf('provider.free-limit')).toBeUndefined();
  });

  it('parses config.json with the same rules as the hook script', () => {
    const token = 'ab'.repeat(24);
    expect(parseConfig({ port: 4317, token }, {})).toEqual({ port: 4317, token, shareFileNames: false });
    expect(parseConfig({ port: 99999, token, shareFileNames: true }, { AGENT_OFFICE_PORT: '5000' })).toEqual({
      port: 5000,
      token,
      shareFileNames: true,
    });
    expect(parseConfig({ port: 0, token }, {})?.port).toBe(4317);
    expect(parseConfig({ port: 4317, token: 'not-hex' }, {})).toBeNull();
    expect(parseConfig({ port: 4317, token: 'AB'.repeat(24) }, {})).toBeNull();
    expect(parseConfig(null, {})).toBeNull();
  });
});

describe('registry', () => {
  it('exposes claude-code and opencode as implemented adapters', () => {
    resetAdapters();
    expect(getAdapter('claude-code')?.id).toBe('claude-code');
    expect(getAdapter('opencode')).toBe(opencodeAdapter);
    expect(opencodeAdapter.implemented).toBe(true);
    expect(listProviders()).toEqual(['claude-code', 'opencode']);
    const ids = listAdapters().map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['claude-code', 'opencode', 'codex', 'gemini-cli', 'openclaw']));
    const stub = listAdapters().find((a) => a.id === 'opencode')!;
    expect(stub.implemented).toBe(true);
    expect(listAdapters().find((a) => a.id === 'codex')!.implemented).toBe(false);
    expect(getAdapter('codex')).toBeUndefined();
    expect(getAdapter('nope')).toBeUndefined();
  });
});

describe('fixture replay: OpenCode 2.6.1 session with a background explore subagent', () => {
  const lines = fs
    .readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'opencode-session.jsonl'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as { offsetMs: number; payload: Record<string, unknown> });

  function replay() {
    let clock = NOW;
    const engine = new OfficeEngine({}, () => clock);
    const all: NormalizedEvent[] = [];
    const events = lines.map((line) => {
      clock = NOW + line.offsetMs;
      const out = normalizeOpencode({ v: 1, source: 'hook', ts: clock, payload: line.payload }, clock);
      expect(out).toHaveLength(1);
      all.push(out[0]);
      engine.ingest(out[0]);
      return { line, engine };
    });
    return { engine, all, events, mainKey: `opencode:${SID}`, childKey: `opencode:${SID}:${CHILD}` };
  }

  it('replays the whole session through the engine', () => {
    const { engine, all, mainKey, childKey } = replay();
    expect(all.every((e) => e.provider === 'opencode')).toBe(true);

    // start: main agent exists with OpenCode role/metadata
    const first = lines[0];
    const clock = NOW + first.offsetMs;
    const fresh = new OfficeEngine({}, () => clock);
    for (const e of all.slice(0, 1)) fresh.ingest(e);
    const created = fresh.getAgent(mainKey)!;
    expect(created.kind).toBe('main');
    expect(created.provider).toBe('opencode');
    expect(created.role).toBe('OpenCode');
    expect(created.shortId).toBe('oc-sesd7a84');
    expect(created.projectName).toBe('demo-app');
    expect(created.model).toBe('deepseek-v4.1-flash');
    expect(created.state).toBe('available');

    // final state after session.end: main disconnected, subagent left
    const main = engine.getAgent(mainKey)!;
    const child = engine.getAgent(childKey)!;
    expect(main.state).toBe('disconnected');
    expect(main.stateReason).toBe('session.end');
    expect(child.kind).toBe('subagent');
    expect(child.state).toBe('disconnected');
    expect(child.role).toBe('explore');
    expect(child.currentTask).toBe('List files in directory');
    expect(child.projectName).toBe('demo-app');
  });

  it('shows the subagent linked to its parent with the task title while the turn is running', () => {
    let clock = NOW;
    const engine = new OfficeEngine({}, () => clock);
    const mainKey = `opencode:${SID}`;
    const childKey = `opencode:${SID}:${CHILD}`;
    const seen: { state?: string; mainState?: string; childState?: string; currentTool?: string; currentTask?: string; toolCount?: number }[] = [];
    for (const line of lines) {
      clock = NOW + line.offsetMs;
      const ev = normalizeOpencode({ v: 1, source: 'hook', ts: clock, payload: line.payload }, clock)[0];
      engine.ingest(ev);
      const main = engine.getAgent(mainKey);
      const child = engine.getAgent(childKey);
      seen.push({
        state: ev.kind,
        mainState: main?.state,
        childState: child?.state,
        currentTool: (child ?? main)?.currentTool,
        currentTask: child?.currentTask,
        toolCount: main?.toolCount,
      });
    }
    // main prompt -> working
    const prompt = seen.findIndex((s) => s.state === 'prompt.submit');
    expect(seen[prompt].mainState).toBe('working');
    // subagent tool call is queued for the task title
    const launch = lines.findIndex((l) => l.payload.event === 'tool.start' && l.payload.tool_name === 'subagent');
    expect(launch).toBeGreaterThanOrEqual(0);
    expect(seen[launch].currentTool).toBe('subagent');
    expect(seen[launch].toolCount).toBe(1);
    // subagent appears when subagent.start arrives, linked and with the title
    const subStart = lines.findIndex((l) => l.payload.event === 'subagent.start');
    expect(seen[subStart].childState).toBe('working');
    expect(seen[subStart].currentTask).toBe('List files in directory');
    // and the child's own tool call is attributed to the child
    const childTool = lines.findIndex((l) => l.payload.event === 'tool.start' && l.payload.agent_id === CHILD);
    expect(seen[childTool].childState).toBe('working');
    expect(seen[childTool].currentTool).toBe('read');
    // child finishes -> subagent.stop -> done
    const subStop = lines.findIndex((l) => l.payload.event === 'subagent.stop');
    expect(seen[subStop].childState).toBe('done');
    // main resumes after the background job and finishes the turn
    const lastStop = seen.map((s) => s.state).lastIndexOf('turn.stop');
    expect(seen[lastStop].mainState).toBe('done');
    expect(seen[lastStop].mainState).toBeDefined();
  });

  it('removes the finished subagent and the disconnected session after the engine timers', () => {
    const { engine, mainKey, childKey } = replay();
    const lastTs = NOW + lines[lines.length - 1].offsetMs;
    engine.tick(lastTs + 30_000);
    expect(engine.getAgent(childKey)).toBeUndefined();
    expect(engine.getAgent(mainKey)?.state).toBe('disconnected');
    engine.tick(lastTs + 11 * 60_000);
    expect(engine.getAgent(mainKey)).toBeUndefined();
  });
});
