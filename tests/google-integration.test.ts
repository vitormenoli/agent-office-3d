import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { sanitizeGoogle } from '../integrations/google/normalize.mjs';
import { antigravityAdapter, geminiAdapter } from '../server/adapters/google.ts';
import { mergeGoogleHooks } from '../scripts/google-hooks.mjs';
import { OfficeEngine } from '../shared/engine.ts';
import { parseServerMessage } from '../src/data/validate.ts';
import { createAntigravityChat, OBSERVER } from '../server/chat/antigravity.ts';
import { readGoogleContext } from '../server/chat/google-context.ts';
import { ProviderStore, validateBaseUrl } from '../server/providers/store.ts';
import { isConfirmedQuota, requestApi } from '../server/providers/api.ts';
import type { SpawnFn } from '../server/chat/claude-code.ts';
import type { ChatRequest } from '../server/chat/types.ts';
import type { ChatStreamEvent } from '../shared/chat.ts';
import { startServer } from '../server/app.ts';

const ROOT = '11111111-1111-4111-a111-111111111111';
const CHILD = '22222222-2222-4222-a222-222222222222';
const NOW = Date.now();
const temps: string[] = [];
const tmp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-google-test-')); temps.push(dir); return dir; };
afterEach(() => { for (const d of temps.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const raw = (event: string, extras = {}) => ({ hookEventName: event, conversationId: ROOT, rootConversationId: ROOT, cwd: '/test/project', ...extras });
const envelope = (payload: unknown) => ({ v: 1, source: 'hook', ts: NOW, payload });

describe('Google lifecycle and privacy', () => {
  it('maps native camelCase events and subagent roots into the engine', () => {
    const engine = new OfficeEngine();
    for (const payload of [raw('SessionStart'), raw('PreInvocation'), raw('SessionStart', { conversationId: CHILD }), raw('PreToolUse', { conversationId: CHILD, toolCall: { id: 'tool-1', name: 'write_file', args: { Content: 'SECRET' } } })]) {
      for (const e of antigravityAdapter.normalize(envelope(payload), NOW)) engine.ingest(e);
    }
    const agents = engine.snapshot().agents;
    expect(agents).toHaveLength(2);
    const child = agents.find((a) => a.agentId === CHILD)!;
    expect(child.parentKey).toBe(`antigravity:${ROOT}`);
    expect(child.state).toBe('working');
    expect(child.currentTool).toBe('write_file');
    expect(JSON.stringify(agents)).not.toContain('SECRET');
    expect(parseServerMessage({ type: 'agent.upsert', agent: child })).toMatchObject({ agent: { provider: 'antigravity' } });
    const stop = antigravityAdapter.normalize(envelope(raw('Stop', { conversationId: CHILD, fullyIdle: true })), NOW);
    expect(stop[0]).toMatchObject({ kind: 'subagent.stop', agentId: CHILD, sessionId: ROOT });
  });
  it('does not end a turn at PostInvocation or while background tasks still run', () => {
    expect(sanitizeGoogle(raw('PostInvocation'), 'antigravity')).toBeNull();
    expect(sanitizeGoogle(raw('Stop', { fullyIdle: false }), 'antigravity')).toBeNull();
    expect(sanitizeGoogle(raw('Stop', { terminationReason: 'ERROR', error: 'private' }), 'antigravity')).toMatchObject({ hook_event_name: 'StopFailure', error_kind: 'other' });
  });
  it('drops all sensitive fields before transport and rejects malformed IDs', () => {
    const p = raw('PostToolUse', { toolCall: { name: 'read_file', id: 't', args: { Path: '/private/secret.txt', Content: 'secret' } }, error: 'secret error', result: 'secret result', lastUserInput: 'secret prompt', transcriptPath: '/private/transcript' });
    const safe = sanitizeGoogle(p, 'antigravity');
    expect(JSON.stringify(safe)).not.toContain('secret');
    expect(sanitizeGoogle(p, 'antigravity', true)?.tool_detail).toEqual({ file: 'secret.txt' });
    expect(sanitizeGoogle(raw('Stop', { conversationId: '../bad' }), 'antigravity')).toBeNull();
    expect(sanitizeGoogle(raw('Stop', { rootConversationId: {} }), 'antigravity')).toBeNull();
  });
  it('supports Gemini CLI events separately', () => {
    const events = geminiAdapter.normalize(envelope({ hook_event_name: 'BeforeTool', session_id: ROOT, tool_name: 'read_file', tool_input: { file_path: '/secret' } }), NOW);
    expect(events[0]).toMatchObject({ provider: 'gemini-cli', kind: 'tool.start', toolName: 'read_file' });
    expect(events[0].detail).toBeUndefined();
  });
  it('merges and uninstalls hooks without removing foreign handlers', () => {
    const foreign = { lint: { PostToolUse: [{ hooks: [{ command: 'lint' }] }] } };
    const installed = mergeGoogleHooks(foreign, 'antigravity', 'node hook --agent-office-3d');
    expect(mergeGoogleHooks(installed, 'antigravity', 'node hook --agent-office-3d')).toEqual(installed);
    expect(mergeGoogleHooks(installed, 'antigravity', '', true)).toEqual(foreign);
    expect(installed['agent-office-3d'].PreInvocation[0].timeout).toBe(5);
    const gemini = { hooks: { BeforeTool: [{ matcher: '.*', hooks: [{ command: 'lint' }] }] }, other: true };
    const g = mergeGoogleHooks(gemini, 'gemini-cli', 'node hook --agent-office-3d --gemini-cli');
    expect(mergeGoogleHooks(g, 'gemini-cli', '', true)).toEqual(gemini);
  });
});

const req = (): ChatRequest => {
  const engine = new OfficeEngine();
  engine.ingest(antigravityAdapter.normalize(envelope(raw('SessionStart')), NOW)[0]);
  return { agent: engine.snapshot().agents[0], message: 'What are you doing?', history: [], locale: 'en' };
};

describe('isolated Antigravity side chat', () => {
  it('reads a bounded transcript without importing private thinking or traversing paths', () => {
    const root = tmp();
    const file = path.join(root, 'antigravity-cli', 'brain', ROOT, '.system_generated/logs/transcript.jsonl');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ type: 'user_input', content: 'Task' }) + '\n' + JSON.stringify({ thinking: 'PRIVATE THINKING' }) + '\n');
    expect(readGoogleContext(req(), root)).toBe('user_input: Task');
    const r = req(); r.agent.sessionId = '../../private';
    expect(readGoogleContext(r, root)).toBe('');
  });
  it('uses a tool-free fresh session, stdin JSON, and no original session resume', async () => {
    let args: string[] = [];
    let input = '';
    const spawnFn: SpawnFn = (_bin, a, options) => {
      args = a;
      expect(options.shell).toBe(false);
      expect(options.windowsHide).toBe(true);
      expect(fs.readFileSync(path.join(options.cwd as string, 'deny-tools.mjs'), 'utf8')).toContain("decision:'deny'");
      expect(fs.readFileSync(path.join(options.cwd as string, '.agents/agents/agent-office-observer.md'), 'utf8')).toBe(OBSERVER);
      const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn() });
      child.stdin.on('data', (c) => { input += c.toString(); });
      queueMicrotask(() => {
        child.stdout.write(JSON.stringify({ event: 'init', init: { agent: 'agent-office-observer', tools: ['view_file'] } }) + '\n');
        child.stdout.write(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'Hello' } }) + '\n');
        child.emit('close', 0);
      });
      return child as unknown as ReturnType<SpawnFn>;
    };
    const output: ChatStreamEvent[] = [];
    await createAntigravityChat({ spawnFn, resolveBin: () => '/fake/agy' }).send(req(), (e) => output.push(e), new AbortController().signal);
    expect(output).toEqual([{ type: 'start' }, { type: 'done', text: 'Hello' }]);
    expect(args).not.toContain('--conversation');
    expect(args).not.toContain('--resume');
    expect(JSON.parse(input).message.content).toContain('What are you doing?');
  });
  it('aborts before spawning when the browser cancelled', async () => {
    const spawnFn = vi.fn(); const output: ChatStreamEvent[] = [];
    await createAntigravityChat({ spawnFn }).send(req(), (e) => output.push(e), AbortSignal.abort());
    expect(spawnFn).not.toHaveBeenCalled();
    expect(output).toEqual([{ type: 'error', code: 'aborted' }]);
  });
});

function createProfile() {
  const dir = tmp(); const store = new ProviderStore(dir);
  store.update({ action: 'save', profile: { name: 'Test', kind: 'openai', model: 'model-x', baseUrl: 'https://example.com/v1', keys: [{ name: 'Main', secret: 'SECRET-ONE' }, { name: 'Spare', secret: 'SECRET-TWO' }] } });
  return { store, dir, profile: store.read().profiles[0] };
}
describe('API profiles and confirmed quota rotation', () => {
  it('encrypts the file, redacts secrets in responses and preserves blank edit fields', () => {
    const { store, dir, profile } = createProfile();
    expect(fs.readFileSync(path.join(dir, 'providers.enc.json'), 'utf8')).not.toContain('SECRET');
    expect(JSON.stringify(store.publicSettings())).not.toContain('SECRET');
    store.update({ action: 'save', profile: { ...profile, keys: profile.keys.map(({ id, name }) => ({ id, name, secret: '' })) } });
    expect(store.read().profiles[0].keys[0].secret).toBe('SECRET-ONE');
    expect(() => validateBaseUrl('http://example.com/v1')).toThrow();
    expect(() => validateBaseUrl('https://user:password@example.com/v1')).toThrow();
    expect(validateBaseUrl('http://127.0.0.1:8000/v1/')).toBe('http://127.0.0.1:8000/v1');
  });
  it('rotates only on confirmed quota, with the same endpoint and model', async () => {
    const { store, profile } = createProfile();
    const fetchFn = vi.fn().mockResolvedValueOnce(Response.json({ error: { code: 'insufficient_quota' } }, { status: 429 })).mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'OK' } }] }));
    await expect(requestApi(profile, 'Hi', new AbortController().signal, store, fetchFn)).resolves.toBe('OK');
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn.mock.calls.map((c) => c[0])).toEqual(['https://example.com/v1/chat/completions', 'https://example.com/v1/chat/completions']);
    expect(fetchFn.mock.calls[0][1].body).toBe(fetchFn.mock.calls[1][1].body);
    expect(store.read().profiles[0].keys.map((k) => k.exhausted)).toEqual([true, false]);
    store.update({ action: 'reset', id: profile.id });
    expect(store.read().profiles[0].keys[0].exhausted).toBe(false);
  });
  it.each([401, 429, 500, 503])('never exhausts or rotates keys on ordinary HTTP %s errors', async (status) => {
    const { store, profile } = createProfile();
    const fetchFn = vi.fn().mockResolvedValue(Response.json({ error: { code: 'rate_limit_exceeded', message: 'quota' } }, { status }));
    await expect(requestApi(profile, 'Hi', new AbortController().signal, store, fetchFn)).rejects.toThrow();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(store.read().profiles[0].keys.some((k) => k.exhausted)).toBe(false);
  });
  it('does not infer exhaustion from free text', () => {
    expect(isConfirmedQuota(429, { error: { message: 'Quota exhausted. Try later.' } })).toBe(false);
    expect(isConfirmedQuota(200, { error: { code: 'insufficient_quota' } })).toBe(false);
  });
});

describe('HTTP integration', () => {
  it('ingests authenticated Google hooks and gates provider updates with a separate token', async () => {
    const server = await startServer({ token: '1'.repeat(48), port: 0, staticDir: null, quiet: true });
    try {
      const res = await fetch(`${server.url}/api/events/antigravity`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-office-token': '1'.repeat(48) }, body: JSON.stringify(envelope(raw('PreInvocation'))) });
      expect(await res.json()).toEqual({ accepted: 1 });
      expect(server.engine.snapshot().agents[0].provider).toBe('antigravity');
      const blocked = await fetch(`${server.url}/api/providers`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' });
      expect(blocked.status).toBe(403);
      const foreign = await fetch(`${server.url}/api/providers`, { headers: { Origin: 'https://evil.example' } });
      expect(foreign.status).toBe(403);
    } finally { await server.close(); }
  });
});
