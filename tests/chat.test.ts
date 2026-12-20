import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../server/app.ts';
import { buildPrompt, claudeArgs, createClaudeCodeChat, type SpawnFn } from '../server/chat/claude-code.ts';
import type { AgentChatAdapter } from '../server/chat/types.ts';
import { CHAT_TOKEN_HEADER, parseChatBody, type ChatInfo, type ChatStreamEvent } from '../shared/chat.ts';
import { parseCrew } from '../shared/crew.ts';
import { TOKEN_HEADER, type AgentSnapshot } from '../shared/protocol.ts';
import { rawRequest } from './helpers/http.ts';
import { isolateHome, makeTempDir } from './helpers/tmp.ts';

const TOKEN = 'b'.repeat(48);
const SESSION = 'chat-session-1';

/** Fake Claude Code chat: echoes the message back in two deltas. */
const echoAdapter: AgentChatAdapter = {
  id: 'claude-code',
  displayName: 'Echo',
  implemented: true,
  async send(req, emit) {
    emit({ type: 'start' });
    emit({ type: 'delta', text: 'echo: ' });
    emit({ type: 'delta', text: req.message });
    emit({ type: 'done', text: `echo: ${req.message}` });
  },
};

let server: RunningServer;
let port: number;
let restoreHome: () => void;
let cleanupDir: () => void;
let projectDir: string;
let chatToken: string;

async function ingest(s: RunningServer, payload: Record<string, unknown>, source: 'hook' | 'simulator' = 'hook') {
  const r = await rawRequest(s.port, {
    method: 'POST',
    path: '/api/events/claude-code',
    headers: { 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN },
    body: JSON.stringify({ v: 1, source, ts: Date.now(), payload }),
  });
  expect(r.status).toBe(202);
}

function chat(key: string, body: unknown, headers: Record<string, string> = {}) {
  return rawRequest(port, {
    method: 'POST',
    path: `/api/chat/${encodeURIComponent(key)}`,
    headers: { 'content-type': 'application/json', [CHAT_TOKEN_HEADER]: chatToken, ...headers },
    body: JSON.stringify(body),
  });
}

const events = (body: string) =>
  body
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as ChatStreamEvent);

beforeAll(async () => {
  restoreHome = isolateHome().restore;
  const tmp = makeTempDir('agent-office-chat-');
  cleanupDir = tmp.cleanup;
  projectDir = tmp.dir;
  server = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true, chat: true, chatAdapters: [echoAdapter] });
  port = server.port;
  await ingest(server, { hook_event_name: 'SessionStart', session_id: SESSION, cwd: projectDir, source: 'startup' });
  await ingest(server, { hook_event_name: 'SessionStart', session_id: 'sim-1', cwd: projectDir, source: 'startup' }, 'simulator');
  const info = await rawRequest(port, { path: '/api/chat' });
  chatToken = info.json<ChatInfo>().token ?? '';
});

afterAll(async () => {
  await server?.close();
  cleanupDir?.();
  restoreHome?.();
});

describe('agent chat endpoint', () => {
  it('is off by default and never on with --allow-remote', async () => {
    const off = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true });
    const remote = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true, chat: true, allowRemote: true });
    try {
      expect((await rawRequest(off.port, { path: '/api/chat' })).json()).toEqual({ enabled: false, reason: 'disabled' });
      expect((await rawRequest(remote.port, { path: '/api/chat' })).json()).toEqual({ enabled: false, reason: 'remote' });
      const r = await rawRequest(off.port, {
        method: 'POST',
        path: '/api/chat/x',
        headers: { 'content-type': 'application/json', [CHAT_TOKEN_HEADER]: 'whatever' },
        body: '{"message":"hi"}',
      });
      expect(r.status).toBe(403);
      expect(off.chatEnabled).toBe(false);
      expect(remote.chatEnabled).toBe(false);
    } finally {
      await off.close();
      await remote.close();
    }
  });

  it('gives the chat token to same-origin pages only', async () => {
    expect(chatToken).toMatch(/^[0-9a-f]{48}$/);
    expect(chatToken).not.toBe(TOKEN);
    const foreign = await rawRequest(port, { path: '/api/chat', headers: { origin: 'https://evil.example' } });
    expect(foreign.status).toBe(403);
    expect(foreign.body).not.toContain(chatToken);
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('requires the chat token (not the ingest token) and JSON', async () => {
    const key = `claude-code:${SESSION}`;
    expect((await chat(key, { message: 'hi' }, { [CHAT_TOKEN_HEADER]: '' })).status).toBe(401);
    expect((await chat(key, { message: 'hi' }, { [CHAT_TOKEN_HEADER]: TOKEN })).status).toBe(403);
    expect((await chat(key, { message: 'hi' }, { 'content-type': 'text/plain' })).status).toBe(415);
    const foreign = await chat(key, { message: 'hi' }, { origin: 'https://evil.example' });
    expect(foreign.status).toBe(403);
  });

  it('validates the body and the agent', async () => {
    expect((await chat(`claude-code:${SESSION}`, { message: '' })).status).toBe(400);
    expect((await chat(`claude-code:${SESSION}`, { message: 'x', history: 'nope' })).status).toBe(400);
    expect((await chat('claude-code:nobody', { message: 'hi' })).status).toBe(404);
    expect((await chat('claude-code:sim-1', { message: 'hi' })).status).toBe(409);
  });

  it('streams the reply as NDJSON', async () => {
    const r = await chat(`claude-code:${SESSION}`, { message: 'olá', history: [{ role: 'user', text: 'oi' }], locale: 'pt-BR' });
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('application/x-ndjson');
    const ev = events(r.body);
    expect(ev[0]).toEqual({ type: 'start' });
    expect(ev.filter((e) => e.type === 'delta').map((e) => (e as { text: string }).text).join('')).toBe('echo: olá');
    expect(ev.at(-1)).toEqual({ type: 'done', text: 'echo: olá' });
  });
});

describe('agent chat endpoint in crew mode', () => {
  const CREW = ['soluco', 'astrid', 'perna-de-peixe', 'melequento', 'stoico', 'bocao'];

  it('rejects every crew member explicitly and keeps the main session and subagents', async () => {
    const calls: string[] = [];
    const recording: AgentChatAdapter = { ...echoAdapter, send: (req, emit, signal) => (calls.push(req.agent.key), echoAdapter.send(req, emit, signal)) };
    const crew = parseCrew({ sign: 'BERK', agents: Object.fromEntries(CREW.map((id) => [id, { name: id }])) });
    const s = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true, chat: true, chatAdapters: [recording], crew });
    try {
      const sid = 'crew-chat-session';
      await ingest(s, { hook_event_name: 'SessionStart', session_id: sid, cwd: projectDir, source: 'startup' });
      await ingest(s, { hook_event_name: 'SubagentStart', session_id: sid, agent_id: 'a1b2c3d4e5f6a7b8c', agent_type: 'general-purpose' });
      const token = (await rawRequest(s.port, { path: '/api/chat' })).json<ChatInfo>().token ?? '';
      const post = (key: string) =>
        rawRequest(s.port, {
          method: 'POST',
          path: `/api/chat/${encodeURIComponent(key)}`,
          headers: { 'content-type': 'application/json', [CHAT_TOKEN_HEADER]: token },
          body: JSON.stringify({ message: 'oi' }),
        });

      const agents = s.engine.snapshot().agents;
      expect(agents.filter((a) => a.kind === 'crew').map((a) => a.key).sort()).toEqual(CREW.map((id) => `crew:${id}`).sort());
      for (const id of CREW) {
        const r = await post(`crew:${id}`);
        expect(r.status).toBe(409);
        expect(r.json()).toEqual({ error: 'crew_member' });
      }
      // Even a crew key that is not on the roster is refused as crew, not looked up as a session.
      expect((await post('crew:nobody')).json()).toEqual({ error: 'crew_member' });
      expect(calls).toEqual([]);

      const main = agents.find((a) => a.kind === 'main')!;
      const sub = agents.find((a) => a.kind === 'subagent')!;
      expect(main).toBeDefined();
      expect(sub).toBeDefined();
      for (const a of [main, sub]) {
        const r = await post(a.key);
        expect(r.status).toBe(200);
        expect(events(r.body).at(-1)).toEqual({ type: 'done', text: 'echo: oi' });
      }
      expect(calls).toEqual([main.key, sub.key]);
    } finally {
      await s.close();
    }
  });

  it('still checks the token before telling a crew key apart', async () => {
    const r = await chat('crew:stoico', { message: 'oi' }, { [CHAT_TOKEN_HEADER]: '' });
    expect(r.status).toBe(401);
  });
});

describe('parseChatBody', () => {
  it('cleans control characters, caps lengths and keeps only valid turns', () => {
    const p = parseChatBody({ message: ' hi\u0007‮ ', history: [{ role: 'agent', text: 'a' }, { role: 'user', text: 'b'.repeat(5000) }], locale: 'xx' });
    expect(p?.message).toBe('hi');
    expect(p?.history[1].text.length).toBe(2000);
    expect(p?.locale).toBe('en');
    expect(parseChatBody({ message: 'x', history: [{ role: 'system', text: 'x' }] })).toBeNull();
    expect(parseChatBody(null)).toBeNull();
  });
});

/* ------------------------- Claude Code adapter ---------------------------- */

interface FakeChild extends EventEmitter {
  stdout: PassThrough;
  stderr: PassThrough;
  stdin: PassThrough;
  killed: boolean;
  kill(): boolean;
}

function fakeSpawn(lines: unknown[], record: { cmd?: string; args?: string[]; opts?: Record<string, unknown>; stdin?: string }): SpawnFn {
  return (cmd, args, opts) => {
    record.cmd = cmd;
    record.args = args;
    record.opts = opts as Record<string, unknown>;
    const child = new EventEmitter() as FakeChild;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    child.killed = false;
    child.kill = () => {
      child.killed = true;
      setImmediate(() => child.emit('close', null));
      return true;
    };
    let input = '';
    child.stdin.on('data', (d: Buffer) => (input += d.toString('utf8')));
    child.stdin.on('finish', () => {
      record.stdin = input;
      if (!lines.length) return; // hang (timeout / abort tests)
      for (const l of lines) child.stdout.write(`${typeof l === 'string' ? l : JSON.stringify(l)}\n`);
      child.stdout.end();
      setImmediate(() => child.emit('close', 0));
    });
    return child as unknown as ChildProcessWithoutNullStreams;
  };
}

const agentFor = (cwd: string, over: Partial<AgentSnapshot> = {}): AgentSnapshot => ({
  key: `claude-code:${SESSION}`,
  provider: 'claude-code',
  kind: 'main',
  sessionId: SESSION,
  shortId: 'cc-1',
  name: 'Ada',
  color: '#77DD77',
  deskIndex: 0,
  state: 'working',
  stateSince: 0,
  createdAt: 0,
  lastEventAt: 0,
  toolCount: 0,
  errorCount: 0,
  recent: [],
  simulated: false,
  projectPath: cwd,
  ...over,
});

async function run(adapter: AgentChatAdapter, agent: AgentSnapshot, signal = new AbortController().signal) {
  const out: ChatStreamEvent[] = [];
  await adapter.send({ agent, message: 'what are you doing?', history: [{ role: 'agent', text: 'hello' }], locale: 'pt-BR' }, (e) => out.push(e), signal);
  return out;
}

describe('Claude Code chat adapter', () => {
  it('runs a read-only, non-persistent fork of the session, without a shell', async () => {
    const rec: { cmd?: string; args?: string[]; opts?: Record<string, unknown>; stdin?: string } = {};
    const adapter = createClaudeCodeChat({
      resolveBin: () => '/usr/bin/claude',
      spawnFn: fakeSpawn(
        [
          { type: 'system', subtype: 'init' },
          'not json',
          { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Estou ' } } },
          { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'testando.' } } },
          { type: 'result', is_error: false, result: 'Estou testando.' },
        ],
        rec,
      ),
    });
    const out = await run(adapter, agentFor(projectDir));
    expect(rec.cmd).toBe('/usr/bin/claude');
    expect(rec.args).toEqual(claudeArgs(SESSION, 'pt-BR'));
    for (const flag of ['--fork-session', '--no-session-persistence', '--strict-mcp-config']) expect(rec.args).toContain(flag);
    expect(rec.args?.[rec.args.indexOf('--tools') + 1]).toBe('Read,Grep,Glob');
    expect(rec.args?.[rec.args.indexOf('--resume') + 1]).toBe(SESSION);
    expect(rec.opts?.shell).toBe(false);
    expect(rec.opts?.cwd).toBe(projectDir);
    expect((rec.opts?.env as Record<string, string>).AGENT_OFFICE_DISABLED).toBe('1');
    // The message goes through stdin, never through the argument list.
    expect(rec.stdin).toBe(buildPrompt({ message: 'what are you doing?', history: [{ role: 'agent', text: 'hello' }] }));
    expect(rec.args?.join(' ')).not.toContain('what are you doing');
    expect(out).toEqual([
      { type: 'start' },
      { type: 'delta', text: 'Estou ' },
      { type: 'delta', text: 'testando.' },
      { type: 'done', text: 'Estou testando.' },
    ]);
  });

  it('refuses agents without a project folder or a valid session id', async () => {
    const adapter = createClaudeCodeChat({ resolveBin: () => '/usr/bin/claude', spawnFn: fakeSpawn([], {}) });
    expect(await run(adapter, agentFor(projectDir, { projectPath: undefined }))).toEqual([{ type: 'error', code: 'no_project' }]);
    expect(await run(adapter, agentFor(`${projectDir}/missing`))).toEqual([{ type: 'error', code: 'no_project' }]);
    expect(await run(adapter, agentFor(projectDir, { sessionId: '--help' }))).toEqual([{ type: 'error', code: 'unknown_agent' }]);
  });

  it('reports a missing CLI, failures, timeouts and aborts', async () => {
    const none = createClaudeCodeChat({ resolveBin: () => null });
    expect(await run(none, agentFor(projectDir))).toEqual([{ type: 'error', code: 'cli_not_found' }]);

    const failing = createClaudeCodeChat({ resolveBin: () => '/c', spawnFn: fakeSpawn([{ type: 'result', is_error: true, result: 'x' }], {}) });
    expect((await run(failing, agentFor(projectDir))).at(-1)).toEqual({ type: 'error', code: 'agent_failed' });

    const slow = createClaudeCodeChat({ resolveBin: () => '/c', spawnFn: fakeSpawn([], {}), timeoutMs: 30 });
    expect((await run(slow, agentFor(projectDir))).at(-1)).toEqual({ type: 'error', code: 'timeout' });

    const ac = new AbortController();
    const hanging = createClaudeCodeChat({ resolveBin: () => '/c', spawnFn: fakeSpawn([], {}) });
    setTimeout(() => ac.abort(), 20);
    expect((await run(hanging, agentFor(projectDir), ac.signal)).at(-1)).toEqual({ type: 'error', code: 'aborted' });
  });
});
