import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createAgentOfficePlugin,
  resetSharedPluginState,
  SUBSCRIBED_EVENTS,
  type FetchLike,
  type PluginContextLike,
} from '../integrations/opencode/index.ts';
import { TOKEN_HEADER } from '../integrations/opencode/sanitize.ts';
import { normalizeOpencode } from '../server/adapters/opencode/index.ts';
import { makeTempDir } from './helpers/tmp.ts';

const TOKEN = 'ab'.repeat(24);
const SID = 'ses_d7a842231ffeuMaPzlaqCVFEhC';
const CHILD = 'ses_d7a840c54ffen94F3FPucF6xW3';
const FORK = 'ses_fork00000000000000000000';
const DIR = '/work/demo-app';

interface Posted {
  url: string;
  headers: Record<string, string>;
  envelope: { v: number; source: string; ts: number; payload: Record<string, unknown> };
}

type Payload = Record<string, unknown>;

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const fn of cleanups.splice(0)) {
    try {
      fn();
    } catch {
      // best effort
    }
  }
});

/* -------------------------------- fake context ------------------------------- */

class FakeCtx implements PluginContextLike {
  location = { directory: DIR };
  app = { version: '2.6.1' };
  sessions = new Map<string, Record<string, unknown>>();
  sessionGets: string[] = [];
  before?: (event: unknown) => void | Promise<void>;
  after?: (event: unknown) => void | Promise<void>;
  disposed: string[] = [];
  subscribeCalls: Array<{ types?: readonly string[] }> = [];
  private queue: unknown[] = [];
  private wake: (() => void) | null = null;
  private aborted = false;

  event: NonNullable<PluginContextLike['event']> = {
    subscribe: (options: { types?: readonly string[]; signal?: AbortSignal }) => {
      this.subscribeCalls.push({ types: options.types });
      return this.iterate(options.signal);
    },
  };

  tool: NonNullable<PluginContextLike['tool']> = {
    hook: async (name: 'execute.before' | 'execute.after', callback: (event: unknown) => void | Promise<void>) => {
      if (name === 'execute.before') this.before = callback;
      else this.after = callback;
      return {
        dispose: async () => {
          this.disposed.push(name);
        },
      };
    },
  };

  session: NonNullable<PluginContextLike['session']> = {
    get: async ({ sessionID }: { sessionID: string }) => {
      this.sessionGets.push(sessionID);
      const info = this.sessions.get(sessionID);
      if (!info) throw new Error('session not found');
      return info;
    },
  };

  push(ev: unknown): void {
    if (this.aborted) return;
    this.queue.push(ev);
    const wake = this.wake;
    this.wake = null;
    if (wake) wake();
  }

  private async *iterate(signal?: AbortSignal): AsyncGenerator<unknown> {
    const onAbort = () => {
      this.aborted = true;
      const wake = this.wake;
      this.wake = null;
      if (wake) wake();
    };
    if (signal?.aborted) onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      while (!signal?.aborted) {
        if (this.queue.length > 0) {
          yield this.queue.shift();
          continue;
        }
        await new Promise<void>((resolve) => {
          this.wake = resolve;
        });
      }
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }
}

function rootInfo(extra: Record<string, unknown> = {}) {
  return {
    id: SID,
    projectID: 'prj_1',
    model: { id: 'deepseek-v4.1-flash', providerID: 'opencode-go', variant: 'default' },
    cost: 0,
    tokens: {},
    time: { created: 1, updated: 2 },
    location: { directory: DIR },
    ...extra,
  };
}

function childInfo(extra: Record<string, unknown> = {}) {
  return {
    id: CHILD,
    parentID: SID,
    agent: 'explore',
    title: 'List files in directory',
    model: { id: 'deepseek-v4.1-flash', providerID: 'opencode-go' },
    location: { directory: DIR },
    ...extra,
  };
}

/* --------------------------------- harness --------------------------------- */

interface Harness {
  ctx: FakeCtx;
  calls: Posted[];
  payloads: () => Payload[];
  cleanup: () => void;
  home: string;
  setNow: (t: number) => void;
}

async function start(
  opts: {
    config?: Record<string, unknown> | null;
    env?: Record<string, string>;
    ctx?: FakeCtx;
    seed?: 'root' | 'full' | 'none';
  } = {},
): Promise<Harness> {
  resetSharedPluginState();
  const home = makeTempDir('ao3d-oc-plugin-');
  cleanups.push(home.cleanup);
  const config = opts.config === undefined ? { version: 1, port: 4317, token: TOKEN, shareFileNames: false } : opts.config;
  if (config !== null) fs.writeFileSync(path.join(home.dir, 'config.json'), JSON.stringify(config));
  const ctx = opts.ctx ?? new FakeCtx();
  const seed = opts.seed ?? 'root';
  if (seed !== 'none') {
    ctx.sessions.set(SID, rootInfo());
    if (seed === 'full') ctx.sessions.set(CHILD, childInfo());
  }
  const calls: Posted[] = [];
  const fetchImpl: FetchLike = (url, init) => {
    calls.push({ url, headers: init.headers, envelope: JSON.parse(init.body) as Posted['envelope'] });
    return Promise.resolve({ status: 202, body: null });
  };
  let nowValue = Date.now();
  const env = { AGENT_OFFICE_HOME: home.dir, ...opts.env };
  const plugin = createAgentOfficePlugin({ env, fetch: fetchImpl, now: () => nowValue });
  expect(plugin.id).toBe('agent-office-3d');
  const cleanupFn = await plugin.setup(ctx);
  return {
    ctx,
    calls,
    payloads: () => calls.map((c) => c.envelope.payload),
    cleanup: () => cleanupFn(),
    home: home.dir,
    setNow: (t: number) => {
      nowValue = t;
    },
  };
}

async function waitCalls(calls: unknown[], n: number): Promise<void> {
  const deadline = Date.now() + 2000;
  while (calls.length < n && Date.now() < deadline) await new Promise((r) => setTimeout(r, 5));
  expect(calls.length).toBeGreaterThanOrEqual(n);
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 25));
}

/* ---------------------------------- tests ---------------------------------- */

describe('plugin wiring', () => {
  it('registers tool hooks, subscribes only to lifecycle events and cleans up', async () => {
    const h = await start();
    expect(typeof h.ctx.before).toBe('function');
    expect(typeof h.ctx.after).toBe('function');
    expect(h.ctx.subscribeCalls).toHaveLength(1);
    const types = h.ctx.subscribeCalls[0].types ?? [];
    expect(types).toEqual(expect.arrayContaining(['session.created', 'session.renamed', 'session.execution.succeeded', 'permission.asked', 'permission.replied', 'form.created']));
    // never the noisy/textual ones
    expect(types).not.toContain('session.reasoning.delta');
    expect(types).not.toContain('session.text.delta');
    expect(types).not.toContain('session.tool.called');
    expect(types).not.toContain('session.inbox.enqueued');
    expect(SUBSCRIBED_EVENTS).not.toContain('session.reasoning.delta');

    h.cleanup();
    await settle();
    expect(h.ctx.disposed.sort()).toEqual(['execute.after', 'execute.before']);
    h.ctx.push({ id: 'evt_after_cleanup', type: 'session.execution.started', location: { directory: DIR }, data: { sessionID: SID } });
    await settle();
    expect(h.calls).toHaveLength(0);
  });

  it('does nothing when AGENT_OFFICE_DISABLED=1', async () => {
    const ctx = new FakeCtx();
    const h = await start({ ctx, env: { AGENT_OFFICE_DISABLED: '1' } });
    expect(h.ctx.subscribeCalls).toHaveLength(0);
    expect(h.ctx.before).toBeUndefined();
    expect(h.ctx.after).toBeUndefined();
    await ctx.push({ id: 'e1', type: 'session.execution.started', data: { sessionID: SID } });
    await settle();
    expect(h.calls).toHaveLength(0);
    h.cleanup();
  });
});

describe('session lifecycle', () => {
  it('posts a sanitized envelope to the local service and maps the turn events', async () => {
    const h = await start();
    h.ctx.push({ id: 'evt_1', type: 'session.execution.started', location: { directory: DIR }, data: { sessionID: SID } });
    await waitCalls(h.calls, 1);
    const first = h.calls[0];
    expect(first.url).toBe('http://127.0.0.1:4317/api/events/opencode');
    expect(first.headers['content-type']).toBe('application/json');
    expect(first.headers[TOKEN_HEADER]).toBe(TOKEN);
    expect(first.envelope.v).toBe(1);
    expect(first.envelope.source).toBe('hook');
    expect(Number.isFinite(first.envelope.ts)).toBe(true);
    expect(first.envelope.payload).toEqual({
      event: 'session.start',
      session_id: SID,
      cwd: DIR,
      model: 'deepseek-v4.1-flash',
    });
    // the adapter accepts it
    expect(normalizeOpencode(first.envelope, first.envelope.ts)[0]).toMatchObject({ provider: 'opencode', kind: 'session.start', sessionId: SID });

    h.ctx.push({ id: 'evt_2', type: 'session.inbox.delivered', location: { directory: DIR }, data: { sessionID: SID, inboxID: 'msg_1' } });
    h.ctx.push({ id: 'evt_3', type: 'session.renamed', location: { directory: DIR }, data: { sessionID: SID, title: 'Count files in current directory' } });
    h.ctx.push({ id: 'evt_4', type: 'session.execution.succeeded', location: { directory: DIR }, data: { sessionID: SID } });
    await waitCalls(h.calls, 3);
    const payloads = h.payloads();
    expect(payloads[1]).toMatchObject({ event: 'prompt.submit', session_id: SID });
    expect(payloads[2]).toMatchObject({ event: 'turn.stop', session_id: SID, session_title: 'Count files in current directory' });
    // session.get is cached: only one lookup for the whole session
    expect(h.ctx.sessionGets).toEqual([SID]);
  });

  it('uses session.created metadata without calling session.get and keeps renames', async () => {
    const h = await start({ seed: 'none' });
    h.ctx.push({
      id: 'evt_c1',
      type: 'session.created',
      location: { directory: DIR },
      data: {
        sessionID: SID,
        projectID: 'prj_1',
        location: { directory: DIR },
        slug: 'count-files',
        title: 'Count files',
        agent: 'build',
        model: { id: 'm1', providerID: 'p' },
        version: '1',
      },
    });
    await waitCalls(h.calls, 1);
    expect(h.payloads()[0]).toMatchObject({ event: 'session.start', session_id: SID, cwd: DIR, model: 'm1', session_title: 'Count files' });
    expect(h.ctx.sessionGets).toEqual([]);

    h.ctx.push({ id: 'evt_c2', type: 'session.step.started', data: { sessionID: SID, agent: 'build', model: { id: 'm2', providerID: 'p' } } });
    h.ctx.push({ id: 'evt_c3', type: 'session.renamed', data: { sessionID: SID, title: 'Better title' } });
    h.ctx.push({ id: 'evt_c4', type: 'session.inbox.delivered', data: { sessionID: SID, inboxID: 'msg_1' } });
    await waitCalls(h.calls, 2);
    expect(h.payloads()[1]).toMatchObject({ event: 'prompt.submit', session_id: SID, model: 'm2', session_title: 'Better title' });
    // root sessions never take agent_type from step.started
    expect(h.payloads()[1].agent_type).toBeUndefined();
  });

  it('maps execution.failed to turn.error with only the machine category', async () => {
    const h = await start();
    h.ctx.push({
      id: 'evt_f1',
      type: 'session.execution.failed',
      data: { sessionID: SID, error: { type: 'provider.free-limit', message: 'SECRET-MESSAGE', response: { body: 'SECRET-BODY' } } },
    });
    await waitCalls(h.calls, 2);
    const payload = h.payloads()[1];
    expect(payload).toMatchObject({ event: 'turn.error', session_id: SID, error_kind: 'provider.free-limit' });
    expect(JSON.stringify(payload)).not.toContain('SECRET');
    expect(normalizeOpencode(h.calls[1].envelope, h.calls[1].envelope.ts)[0]).toMatchObject({ kind: 'turn.error', errorKind: 'provider.free-limit' });
  });

  it('maps compaction, interrupts and deletes', async () => {
    const h = await start();
    h.ctx.push({ id: 'evt_k1', type: 'session.compaction.started', data: { sessionID: SID, reason: 'manual' } });
    await waitCalls(h.calls, 2);
    expect(h.payloads()[1]).toMatchObject({ event: 'compact', session_id: SID });

    // user interrupt while a tool is running -> warning, never an error
    await h.ctx.before?.({ tool: 'read', sessionID: SID, id: 'call_1', agent: 'build', input: { path: '/secret/file.ts' } });
    await waitCalls(h.calls, 3);
    h.ctx.push({ id: 'evt_k2', type: 'session.execution.interrupted', data: { sessionID: SID, reason: 'user' } });
    await waitCalls(h.calls, 4);
    expect(h.payloads()[3]).toMatchObject({ event: 'tool.error', session_id: SID, tool_name: 'read', error_kind: 'interrupted', is_interrupt: true });
    // a shutdown interrupt sends nothing
    h.ctx.push({ id: 'evt_k3', type: 'session.execution.interrupted', data: { sessionID: SID, reason: 'shutdown' } });
    await settle();
    expect(h.calls).toHaveLength(4);

    h.ctx.push({ id: 'evt_k1_dup', type: 'session.compaction.started', data: { sessionID: SID, reason: 'auto' } });
    await waitCalls(h.calls, 5);
    h.ctx.push({ id: 'evt_k4', type: 'session.archived', data: { sessionID: SID } });
    await waitCalls(h.calls, 6);
    expect(h.payloads()[5]).toMatchObject({ event: 'session.end', session_id: SID, reason: 'archived' });
  });
});

describe('subagents', () => {
  it('attributes a child session to its parent root with agent id and type', async () => {
    const h = await start({ seed: 'full' });
    h.ctx.push({ id: 'evt_s0', type: 'session.created', data: { sessionID: SID, title: 'Main task', location: { directory: DIR } } });
    await waitCalls(h.calls, 1);

    await h.ctx.before?.({ tool: 'read', sessionID: CHILD, id: 'call_12', agent: 'explore', input: { path: '/secret/folder/app.ts' } });
    await waitCalls(h.calls, 3);
    const subStart = h.payloads()[1];
    expect(subStart).toEqual({
      event: 'subagent.start',
      session_id: SID,
      agent_id: CHILD,
      agent_type: 'explore',
      cwd: DIR,
      session_title: 'List files in directory',
      model: 'deepseek-v4.1-flash',
      tool_detail: { description: 'List files in directory' },
    });
    const toolStart = h.payloads()[2];
    expect(toolStart).toMatchObject({
      event: 'tool.start',
      session_id: SID,
      agent_id: CHILD,
      agent_type: 'explore',
      tool_name: 'read',
      tool_use_id: 'call_12',
    });
    expect(JSON.stringify(toolStart)).not.toContain('secret');
    const adapted = normalizeOpencode(h.calls[1].envelope, h.calls[1].envelope.ts)[0];
    expect(adapted).toMatchObject({ kind: 'subagent.start', sessionId: SID, agentId: CHILD, agentType: 'explore', detail: 'List files in directory' });

    await h.ctx.after?.({ tool: 'read', sessionID: CHILD, id: 'call_12', status: 'completed' });
    await waitCalls(h.calls, 4);
    expect(h.payloads()[3]).toMatchObject({ event: 'tool.end', session_id: SID, agent_id: CHILD, tool_name: 'read' });

    h.ctx.push({ id: 'evt_s1', type: 'session.execution.succeeded', data: { sessionID: CHILD } });
    await waitCalls(h.calls, 5);
    expect(h.payloads()[4]).toMatchObject({ event: 'subagent.stop', session_id: SID, agent_id: CHILD, agent_type: 'explore' });
    // only one session.get for the child and one for its parent root
    expect(h.ctx.sessionGets.filter((id) => id === CHILD)).toHaveLength(1);
  });

  it('emits session.start for the parent before subagent.start even when the child is seen first', async () => {
    const ctx = new FakeCtx();
    const h = await start({ ctx, seed: 'full' });
    // The root was never seen before; a tool hook fires inside the child session.
    await h.ctx.before?.({ tool: 'read', sessionID: CHILD, id: 'call_1', agent: 'explore', input: {} });
    await waitCalls(h.calls, 3);
    expect(h.payloads().map((p) => p.event)).toEqual(['session.start', 'subagent.start', 'tool.start']);
    expect(h.payloads()[0]).toMatchObject({ session_id: SID, cwd: DIR });
    expect(h.payloads()[0].agent_id).toBeUndefined();
    expect(h.ctx.sessionGets).toEqual([CHILD, SID]);
  });

  it('treats user forks as top-level sessions, not subagents', async () => {
    const ctx = new FakeCtx();
    const h = await start({ ctx, seed: 'full' });
    ctx.sessions.set(FORK, {
      id: FORK,
      parentID: SID,
      fork: { sessionID: SID, boundary: {} },
      title: 'Forked session',
      location: { directory: DIR },
    });
    h.ctx.push({ id: 'evt_fork1', type: 'session.created', data: { sessionID: FORK, parentID: SID } });
    await waitCalls(h.calls, 1);
    expect(h.payloads()[0]).toMatchObject({ event: 'session.start', session_id: FORK, session_title: 'Forked session' });
    expect(h.payloads()[0].agent_id).toBeUndefined();
  });

  it('stops a child when its session is deleted without touching the parent', async () => {
    const h = await start({ seed: 'full' });
    h.ctx.push({ id: 'evt_d0', type: 'session.created', data: { sessionID: SID, title: 'Main' } });
    await waitCalls(h.calls, 1);
    h.ctx.push({ id: 'evt_d1', type: 'session.created', data: { sessionID: CHILD, parentID: SID, title: 'Child' } });
    await waitCalls(h.calls, 2);
    h.ctx.push({ id: 'evt_d2', type: 'session.deleted', data: { sessionID: CHILD } });
    await waitCalls(h.calls, 3);
    expect(h.payloads()[2]).toMatchObject({ event: 'subagent.stop', session_id: SID, agent_id: CHILD });
  });
});

describe('tool hooks', () => {
  it('sends sanitized tool start/end and whitelisted subagent detail only', async () => {
    const h = await start();
    await h.ctx.before?.({
      tool: 'subagent',
      sessionID: SID,
      id: 'call_e0246a35efda4851b4cc2553',
      agent: 'build',
      messageID: 'msg_1',
      input: { agent: 'explore', description: 'List files in directory', prompt: 'SUPER-SECRET-PROMPT', sessionID: 'ses_1' },
    });
    await waitCalls(h.calls, 2);
    const startPayload = h.payloads()[1];
    expect(startPayload).toMatchObject({
      event: 'tool.start',
      session_id: SID,
      tool_name: 'subagent',
      tool_use_id: 'call_e0246a35efda4851b4cc2553',
      tool_detail: { description: 'List files in directory', subagent_type: 'explore' },
    });
    expect(JSON.stringify(startPayload)).not.toContain('SECRET');

    await h.ctx.after?.({ tool: 'subagent', sessionID: SID, id: 'call_e0246a35efda4851b4cc2553', status: 'completed' });
    await waitCalls(h.calls, 3);
    expect(h.payloads()[2]).toMatchObject({ event: 'tool.end', session_id: SID, tool_name: 'subagent', tool_use_id: 'call_e0246a35efda4851b4cc2553' });
  });

  it('classifies failed tools locally and never forwards the error message', async () => {
    const h = await start();
    await h.ctx.before?.({ tool: 'read', sessionID: SID, id: 'call_f1', input: { path: '/definitely/not/here.txt' } });
    await waitCalls(h.calls, 2);
    await h.ctx.after?.({
      tool: 'read',
      sessionID: SID,
      id: 'call_f1',
      status: 'error',
      error: { _tag: 'Tool.Error', message: 'File not found: /definitely/not/here.txt' },
    });
    await waitCalls(h.calls, 3);
    const failed = h.payloads()[2];
    expect(failed).toMatchObject({ event: 'tool.error', session_id: SID, tool_name: 'read', error_kind: 'not_found', is_interrupt: false });
    expect(JSON.stringify(failed)).not.toContain('not/here');

    await h.ctx.before?.({ tool: 'write', sessionID: SID, id: 'call_f2', input: {} });
    await waitCalls(h.calls, 4);
    await h.ctx.after?.({
      tool: 'write',
      sessionID: SID,
      id: 'call_f2',
      status: 'error',
      error: { _tag: 'Tool.Error', message: 'This non-interactive run cannot ask the user for permission, so the request was rejected.' },
    });
    await waitCalls(h.calls, 5);
    expect(h.payloads()[4]).toMatchObject({ event: 'tool.error', error_kind: 'permission', is_interrupt: false });

    await h.ctx.before?.({ tool: 'shell', sessionID: SID, id: 'call_f3', input: {} });
    await waitCalls(h.calls, 6);
    await h.ctx.after?.({ tool: 'shell', sessionID: SID, id: 'call_f3', status: 'error', error: { message: 'Tool execution was aborted by the user' } });
    await waitCalls(h.calls, 7);
    expect(h.payloads()[6]).toMatchObject({ event: 'tool.error', error_kind: 'interrupted', is_interrupt: true });
  });

  it('shares file basenames only with shareFileNames and only for read/write/edit', async () => {
    const off = await start();
    await off.ctx.before?.({ tool: 'read', sessionID: SID, id: 'call_1', input: { path: '/Users/me/private/app.ts' } });
    await waitCalls(off.calls, 2);
    expect(off.payloads()[1].tool_detail).toBeUndefined();
    off.cleanup();

    const on = await start({ config: { version: 1, port: 4317, token: TOKEN, shareFileNames: true } });
    await on.ctx.before?.({ tool: 'read', sessionID: SID, id: 'call_2', input: { path: '/Users/me/private/app.ts', offset: 10 } });
    await waitCalls(on.calls, 2);
    expect(on.payloads()[1].tool_detail).toEqual({ file: 'app.ts' });
    expect(JSON.stringify(on.payloads()[1])).not.toContain('private');

    await on.ctx.before?.({ tool: 'execute', sessionID: SID, id: 'call_3', input: { code: 'SUPER-SECRET-CODE', path: '/Users/me/private/app.ts' } });
    await waitCalls(on.calls, 3);
    expect(on.payloads()[2].tool_detail).toBeUndefined();
    expect(JSON.stringify(on.payloads()[2])).not.toContain('SECRET');
  });

  it('drops unusable ids and survives session lookup failures', async () => {
    const h = await start({ seed: 'none' });
    await h.ctx.before?.({ tool: 'read', sessionID: '../etc/passwd', id: 'call_1', input: {} });
    await h.ctx.before?.({ tool: 'read', sessionID: 'ses_unknown', id: 'call_2', input: {} });
    await settle();
    expect(h.calls).toHaveLength(0);
    // the hooks still work for a session that can be resolved
    h.ctx.sessions.set(SID, rootInfo());
    await h.ctx.before?.({ tool: 'bad tool!', sessionID: SID, id: 'not a call id!', input: { path: '/secret/x' } });
    await waitCalls(h.calls, 2);
    expect(h.payloads()[1]).toMatchObject({ event: 'tool.start', session_id: SID });
    expect(h.payloads()[1].tool_name).toBeUndefined();
    expect(h.payloads()[1].tool_use_id).toBeUndefined();
  });
});

describe('permissions and forms', () => {
  it('remembers the asked action and reports the reply', async () => {
    const h = await start();
    h.ctx.push({
      id: 'evt_p1',
      type: 'permission.asked',
      data: { id: 'per_1', sessionID: SID, action: 'edit', resources: ['/Users/me/secret/perm-test.txt'], save: ['*'] },
    });
    await waitCalls(h.calls, 2);
    expect(h.payloads()[1]).toMatchObject({ event: 'permission.request', session_id: SID, tool_name: 'edit' });
    expect(JSON.stringify(h.payloads()[1])).not.toContain('secret');

    h.ctx.push({ id: 'evt_p2', type: 'permission.replied', data: { sessionID: SID, requestID: 'per_1', reply: 'once' } });
    await waitCalls(h.calls, 3);
    expect(h.payloads()[2]).toMatchObject({ event: 'permission.replied', session_id: SID, reply: 'once', tool_name: 'edit' });
    const adapted = normalizeOpencode(h.calls[2].envelope, h.calls[2].envelope.ts)[0];
    expect(adapted).toMatchObject({ kind: 'permission.granted', toolName: 'edit' });

    h.ctx.push({ id: 'evt_p3', type: 'permission.asked', data: { id: 'per_2', sessionID: SID, action: 'shell', resources: ['echo hi'] } });
    h.ctx.push({ id: 'evt_p4', type: 'permission.replied', data: { sessionID: SID, requestID: 'per_2', reply: 'reject' } });
    await waitCalls(h.calls, 5);
    expect(h.payloads()[4]).toMatchObject({ event: 'permission.replied', reply: 'reject', tool_name: 'shell' });
    expect(normalizeOpencode(h.calls[4].envelope, h.calls[4].envelope.ts)[0].kind).toBe('permission.denied');

    // invalid action and unknown request id are dropped, the reply still goes through
    h.ctx.push({ id: 'evt_p5', type: 'permission.asked', data: { id: 'per_3', sessionID: SID, action: 'Do EVIL!' } });
    h.ctx.push({ id: 'evt_p6', type: 'permission.replied', data: { sessionID: SID, requestID: 'per_3', reply: 'always' } });
    await waitCalls(h.calls, 7);
    expect(h.payloads()[5]).toMatchObject({ event: 'permission.request', session_id: SID });
    expect(h.payloads()[5].tool_name).toBeUndefined();
    expect(h.payloads()[6]).toMatchObject({ event: 'permission.replied', reply: 'always' });
    // invalid replies are ignored entirely
    h.ctx.push({ id: 'evt_p7', type: 'permission.replied', data: { sessionID: SID, requestID: 'per_3', reply: 'maybe' } });
    await settle();
    expect(h.calls).toHaveLength(7);
  });

  it('maps form.created to a waiting notification without leaking its title', async () => {
    const h = await start();
    h.ctx.push({
      id: 'evt_q1',
      type: 'form.created',
      data: { form: { id: 'frm_1', sessionID: SID, title: 'SUPER-SECRET-TITLE', metadata: {}, fields: {} } },
    });
    await waitCalls(h.calls, 2);
    expect(h.payloads()[1]).toMatchObject({ event: 'notification', session_id: SID, notification_type: 'agent_needs_input' });
    expect(JSON.stringify(h.payloads()[1])).not.toContain('SECRET');
  });
});

describe('routing, dedupe and configuration', () => {
  it('ignores events from another project location but accepts matching or unlabelled ones', async () => {
    const h = await start();
    h.ctx.push({ id: 'evt_l1', type: 'session.execution.started', location: { directory: '/work/other-app' }, data: { sessionID: SID } });
    await settle();
    expect(h.calls).toHaveLength(0);
    h.ctx.push({ id: 'evt_l2', type: 'session.execution.started', location: { directory: `${DIR}/` }, data: { sessionID: SID } });
    await waitCalls(h.calls, 1);
    expect(h.payloads()[0]).toMatchObject({ event: 'session.start', session_id: SID });
    h.ctx.push({ id: 'evt_l3', type: 'session.inbox.delivered', data: { sessionID: SID } });
    await waitCalls(h.calls, 2);
    expect(h.payloads()[1]).toMatchObject({ event: 'prompt.submit' });
  });

  it('deduplicates the same stream event id delivered by another plugin instance', async () => {
    const h = await start();
    const ev = { id: 'evt_dup1', type: 'session.inbox.delivered', location: { directory: DIR }, data: { sessionID: SID } };
    h.ctx.push(ev);
    await waitCalls(h.calls, 2);
    h.ctx.push({ ...ev });
    await settle();
    expect(h.calls).toHaveLength(2);
    h.ctx.push({ ...ev, id: 'evt_dup2' });
    await waitCalls(h.calls, 3);
    expect(h.payloads()[2]).toMatchObject({ event: 'prompt.submit' });
  });

  it('shares dedupe and session state across plugin instances in one server process', async () => {
    resetSharedPluginState();
    const home = makeTempDir('ao3d-oc-plugin-shared-');
    cleanups.push(home.cleanup);
    fs.writeFileSync(path.join(home.dir, 'config.json'), JSON.stringify({ version: 1, port: 4317, token: TOKEN }));
    const calls: Posted[] = [];
    const fetchImpl: FetchLike = (url, init) => {
      calls.push({ url, headers: init.headers, envelope: JSON.parse(init.body) as Posted['envelope'] });
      return Promise.resolve({ status: 202, body: null });
    };
    const instance = async () => {
      const ctx = new FakeCtx();
      ctx.sessions.set(SID, rootInfo());
      const plugin = createAgentOfficePlugin({ env: { AGENT_OFFICE_HOME: home.dir }, fetch: fetchImpl });
      const cleanupFn = await plugin.setup(ctx);
      return { ctx, cleanupFn };
    };
    // OpenCode loads the plugin once per project location; both see the same server stream.
    const a = await instance();
    const b = await instance();
    const ev = { id: 'evt_shared_1', type: 'session.inbox.delivered', location: { directory: DIR }, data: { sessionID: SID } };
    a.ctx.push(ev);
    b.ctx.push(ev);
    await waitCalls(calls, 2); // session.start + prompt.submit, once each
    await settle();
    expect(calls).toHaveLength(2);
    expect(calls.map((c) => c.envelope.payload.event)).toEqual(['session.start', 'prompt.submit']);

    // A tool hook that runs on both instances for the same call is reported once.
    const hook = { tool: 'read', sessionID: SID, id: 'call_shared_1', input: { path: '/secret/app.ts' } };
    await a.ctx.before?.(hook);
    await b.ctx.before?.(hook);
    await waitCalls(calls, 3);
    await settle();
    expect(calls).toHaveLength(3);
    expect(calls[2].envelope.payload).toMatchObject({ event: 'tool.start', session_id: SID, tool_use_id: 'call_shared_1' });

    const done = { tool: 'read', sessionID: SID, id: 'call_shared_1', status: 'completed' };
    await b.ctx.after?.(done);
    await a.ctx.after?.(done);
    await waitCalls(calls, 4);
    await settle();
    expect(calls).toHaveLength(4);
    expect(calls[3].envelope.payload).toMatchObject({ event: 'tool.end', session_id: SID, tool_use_id: 'call_shared_1' });

    a.cleanupFn();
    b.cleanupFn();
  });

  it('silently does nothing without a valid config and picks one up later', async () => {
    const h = await start({ config: null });
    h.ctx.push({ id: 'evt_n1', type: 'session.execution.started', data: { sessionID: SID } });
    await h.ctx.before?.({ tool: 'read', sessionID: SID, id: 'call_1', input: {} });
    await settle();
    expect(h.calls).toHaveLength(0);

    // config appears later; cache expires after CONFIG_TTL_MS
    fs.writeFileSync(path.join(h.home, 'config.json'), JSON.stringify({ version: 1, port: 4317, token: TOKEN }));
    h.setNow(Date.now() + 6000);
    h.ctx.push({ id: 'evt_n2', type: 'session.inbox.delivered', data: { sessionID: SID } });
    await waitCalls(h.calls, 1);
    expect(h.payloads()[0]).toMatchObject({ event: 'prompt.submit', session_id: SID });
  });

  it('rejects configs with an invalid token', async () => {
    const h = await start({ config: { version: 1, port: 4317, token: 'not-a-token' } });
    h.ctx.push({ id: 'evt_b1', type: 'session.execution.started', data: { sessionID: SID } });
    await settle();
    expect(h.calls).toHaveLength(0);
  });

  it('never throws when the fetch implementation rejects', async () => {
    resetSharedPluginState();
    const home = makeTempDir('ao3d-oc-plugin-');
    cleanups.push(home.cleanup);
    fs.writeFileSync(path.join(home.dir, 'config.json'), JSON.stringify({ version: 1, port: 4317, token: TOKEN }));
    const ctx = new FakeCtx();
    ctx.sessions.set(SID, rootInfo());
    const plugin = createAgentOfficePlugin({
      env: { AGENT_OFFICE_HOME: home.dir },
      fetch: () => Promise.reject(new Error('connect ECONNREFUSED')),
    });
    const cleanupFn = await plugin.setup(ctx);
    ctx.push({ id: 'evt_x1', type: 'session.execution.started', data: { sessionID: SID } });
    await settle();
    cleanupFn();
  });
});

describe('real HTTP: plugin -> local service endpoint', () => {
  it('POSTs the envelope with the local token and the adapter accepts it', async () => {
    const received: Array<{ method?: string; url?: string; headers: http.IncomingHttpHeaders; body: string }> = [];
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        received.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
        res.writeHead(202, { 'content-type': 'application/json' });
        res.end('{"accepted":1}');
      });
    });
    const port = await new Promise<number>((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));
    resetSharedPluginState();
    const home = makeTempDir('ao3d-oc-plugin-http-');
    cleanups.push(home.cleanup);
    cleanups.push(() => server.close());
    fs.writeFileSync(path.join(home.dir, 'config.json'), JSON.stringify({ version: 1, port, token: TOKEN }));
    const ctx = new FakeCtx();
    ctx.sessions.set(SID, rootInfo());
    const plugin = createAgentOfficePlugin({ env: { AGENT_OFFICE_HOME: home.dir } });

    const cleanupFn = await plugin.setup(ctx);
    ctx.push({ id: 'evt_h1', type: 'session.inbox.delivered', location: { directory: DIR }, data: { sessionID: SID, inboxID: 'msg_1' } });

    const deadline = Date.now() + 2000;
    while (received.length < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 10));
    expect(received).toHaveLength(2);
    expect(received[1].method).toBe('POST');
    expect(received[1].url).toBe('/api/events/opencode');
    expect(received[1].headers[TOKEN_HEADER]).toBe(TOKEN);
    expect(received[1].headers['content-type']).toContain('application/json');
    const env = JSON.parse(received[1].body) as { v: number; source: string; ts: number; payload: Record<string, unknown> };
    expect(env).toMatchObject({ v: 1, source: 'hook', payload: { event: 'prompt.submit', session_id: SID } });
    const events = normalizeOpencode(env, Date.now());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ provider: 'opencode', kind: 'prompt.submit', sessionId: SID, projectName: 'demo-app' });
    cleanupFn();
  });
});
