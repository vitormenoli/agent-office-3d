import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { WebSocket, WebSocketServer } from 'ws';
import type { AddressInfo } from 'node:net';
import { startServer, type RunningServer } from '../server/app.ts';
import { ProviderStore } from '../server/providers/store.ts';
import { isConfirmedQuota } from '../server/providers/api.ts';
import { readLiveSettings, updateLiveSettings } from '../server/live/settings.ts';
import { readClaudeContext, redactContext } from '../server/live/context.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { AudioRing, Pcm16Decoder, StreamingResampler } from '../src/audio/dsp.ts';

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); for (const fn of cleanup.splice(0).reverse()) await fn(); });
function temp() { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-live-')); cleanup.push(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
function store() {
  const s = new ProviderStore(temp());
  s.update({ action: 'save', profile: { name: 'Google free project', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-4-live', keys: [{ name: 'one', secret: 'secret-primary-value' }, { name: 'two', secret: 'secret-extra-value' }] } });
  updateLiveSettings(s, { profileId: s.read().profiles[0].id, conversationMode: 'observer' });
  return s;
}
function agent(engine = new OfficeEngine()) {
  engine.ingest({ provider: 'claude-code', sessionId: 'office-live-test-session', kind: 'session.start', ts: Date.now(), projectPath: '/test/live-project' });
  return engine.snapshot().agents[0];
}
async function until<T>(get: () => T | undefined): Promise<T> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) { const value = get(); if (value !== undefined && value !== false) return value; await new Promise((r) => setTimeout(r, 10)); }
  throw new Error('Timed out waiting for event');
}
async function fixture(fetchFn?: typeof fetch) {
  const s = store();
  const upstream = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await once(upstream, 'listening');
  const connections: WebSocket[] = [];
  const secrets: string[] = [];
  const requests: Record<string, unknown>[] = [];
  upstream.on('connection', (ws) => {
    connections.push(ws);
    ws.on('message', (data) => {
      const m = JSON.parse(data.toString()) as Record<string, unknown>; requests.push(m);
      if (m.setup) ws.send(JSON.stringify({ setupComplete: {} }));
    });
  });
  const service = await startServer({ port: 0, token: 'test-live-ingest-token-1234', quiet: true, staticDir: null, providerStore: s, liveOptions: { fetchFn, connect: (secret) => { secrets.push(secret); return new WebSocket(`ws://127.0.0.1:${(upstream.address() as AddressInfo).port}`); } } });
  cleanup.push(async () => { for (const ws of connections) ws.terminate(); await service.close(); await new Promise<void>((resolve) => upstream.close(() => resolve())); });
  const a = agent(service.engine);
  const info = await fetch(`${service.url}/api/live`).then((r) => r.json()) as { token: string };
  const request = (endpoint: string, body?: unknown, method?: string) => fetch(`${service.url}/api/live${endpoint}`, { method: method ?? (body ? 'PUT' : 'GET'), headers: { 'content-type': 'application/json', 'x-agent-office-management': info.token }, ...(body ? { body: JSON.stringify(body) } : {}) });
  async function ticket() { const r = await request('/sessions', { agentKey: a.key, locale: 'pt-BR' }, 'POST'); expect(r.status).toBe(201); return (await r.json() as { ticket: string }).ticket; }
  async function open(t = '') {
    const value = t || await ticket();
    const ws = new WebSocket(`${service.url.replace('http:', 'ws:')}/ws/live?ticket=${value}`);
    const events: (Record<string, unknown> | Buffer)[] = [];
    ws.on('message', (data, binary) => events.push(binary ? Buffer.from(data as Buffer) : JSON.parse(data.toString()) as Record<string, unknown>));
    cleanup.push(() => ws.terminate());
    await once(ws, 'open');
    await until(() => events.find((e) => !Buffer.isBuffer(e) && e.state === 'listening'));
    return { ws, events, ticket: value };
  }
  return { s, service, connections, requests, secrets, request, ticket, open };
}

describe('Live settings and read-only context', () => {
  it('keeps voice settings independent from text API selection and encrypts secrets', () => {
    const s = store(); const id = s.read().profiles[0].id;
    s.update({ action: 'select', id });
    updateLiveSettings(s, { model: 'gemini-3.8-live', agentKey: 'claude-code:session:child', voice: 'Puck' });
    expect(s.read().activeId).toBe(id);
    expect(readLiveSettings(s).agentVoices['claude-code:session:child']).toBe('Puck');
    expect(JSON.stringify(s.publicSettings())).not.toContain('secret-primary-value');
    expect(() => updateLiveSettings(s, { defaultVoice: '../secret' })).toThrow();
    expect(() => updateLiveSettings(s, { model: 'paid-unrequested-model' })).toThrow();
  });
  it('reads only text from the selected Claude parent or child and never writes the transcript', () => {
    const root = temp(); const a = agent(); const p = path.join(root, 'project'); fs.mkdirSync(p);
    const main = path.join(p, `${a.sessionId}.jsonl`);
    fs.writeFileSync(main, [JSON.stringify({ type: 'user', sessionId: a.sessionId, message: { content: 'main-marker' } }), JSON.stringify({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'private-thinking' }, { type: 'tool_use', input: 'private-tool' }, { type: 'text', text: 'public-reply' }] } })].join('\n'));
    const before = fs.readFileSync(main);
    const sub = path.join(p, a.sessionId, 'subagents'); fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, 'agent-child.jsonl'), JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'child-marker' }] } }));
    expect(readClaudeContext(a, root)).toBe('user: main-marker\nassistant: public-reply');
    expect(readClaudeContext({ ...a, agentId: 'child' }, root)).toBe('assistant: child-marker');
    expect(readClaudeContext({ ...a, agentId: 'missing' }, root)).toBe('');
    expect(readClaudeContext({ ...a, sessionId: '../escape' }, root)).toBe('');
    expect(fs.readFileSync(main)).toEqual(before);
  });
  it('redacts known keys and credential patterns', () => {
    const result = redactContext('hello my-private-key api_key=exposed password:abc AIza' + 'x'.repeat(35), ['my-private-key']);
    expect(result).not.toMatch(/my-private-key|exposed|:abc|AIza/);
  });
  it('recognizes structured Google daily quota failures, never generic minute limits', () => {
    const quota = (quotaId: string) => ({ error: { details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId }] }] } });
    expect(isConfirmedQuota(429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier'))).toBe(true);
    expect(isConfirmedQuota(429, quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'))).toBe(false);
    expect(isConfirmedQuota(429, { error: { details: 'malformed' } })).toBe(false);
  });
});

describe('Live authenticated WebSocket proxy', () => {
  it('routes native voice to the selected session, reads its answer with Live and never calls TTS', async () => {
    const pcm = Buffer.alloc(48000, 1);
    const tts = vi.fn().mockImplementation(async () => new Response(`data: ${JSON.stringify({ event_type: 'step.delta', delta: { type: 'audio', data: pcm.toString('base64') } })}\n\n`));
    const f = await fixture(tts as typeof fetch);
    f.service.engine.ingest({ provider: 'antigravity', surface: 'app', sessionId: f.service.engine.snapshot().agents[0].sessionId, kind: 'session.start', ts: Date.now() });
    const appAgent = f.service.engine.snapshot().agents.find((a) => a.provider === 'antigravity')!;
    updateLiveSettings(f.s, { conversationMode: 'agent' });
    await fetch(`${f.service.url}/api/native/runtime`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-office-token': 'test-live-ingest-token-1234' }, body: JSON.stringify({ address: '127.0.0.1:5555', csrf: 'private' }) });
    const originalFetch = fetch; const rpc: { method: string; body: Record<string, unknown> }[] = [];
    let blockPoll = false; let blocked = false;
    vi.stubGlobal('fetch', vi.fn(async (url: Parameters<typeof fetch>[0], options?: Parameters<typeof fetch>[1]) => {
      if (String(url).startsWith('http://127.0.0.1:5555/')) {
        const method = String(url).split('/').at(-1)!; rpc.push({ method, body: JSON.parse(String(options?.body)) });
        if (method === 'GetCascadeTrajectorySteps' && blockPoll) {
          blocked = true;
          return new Promise<Response>((_resolve, reject) => options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true }));
        }
        return new Response(JSON.stringify(method === 'GetCascadeTrajectory' ? { numTotalSteps: 5, trajectory: { steps: [] } } : method === 'GetCascadeTrajectorySteps' ? { steps: [{ status: 3, plannerResponse: { response: 'Resposta nativa exata.' } }] } : {}));
      }
      return originalFetch(url, options);
    }));
    const ticketResponse = await f.request('/sessions', { agentKey: appAgent.key, locale: 'pt-BR' }, 'POST');
    const { ticket } = await ticketResponse.json() as { ticket: string };
    const { events, ws: browser } = await f.open(ticket);
    f.connections[0].send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: Buffer.from('observer-audio-must-not-play').toString('base64') } }] } } }));
    f.connections[0].send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'native-question', name: 'process_utterance', args: { kind: 'question', message: 'O que fez?' } }] } }));
    await until(() => f.requests.some((r) => !!r.toolResponse && JSON.stringify(r).includes('native_answer')));
    f.connections[0].send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm.toString('base64') } }] }, outputTranscription: { text: 'Resposta nativa exata.' }, turnComplete: true } }));
    await until(() => events.filter((e) => Buffer.isBuffer(e)).length === 1 || undefined);
    expect(events.filter((e) => Buffer.isBuffer(e))).toEqual([pcm]);
    expect(tts).not.toHaveBeenCalled();
    expect(rpc.find((r) => r.method === 'StartCascade')?.body.baseTrajectoryIdentifier).toEqual({ cascadeId: appAgent.sessionId });
    expect(rpc.find((r) => r.method === 'SendUserCascadeMessage')?.body.cascadeId).not.toBe(appAgent.sessionId);
    await until(() => events.some((e) => !Buffer.isBuffer(e) && e.type === 'turnComplete'));
    await until(() => f.requests.some((r) => !!r.toolResponse));
    const beforePlaybackBarge = events.filter((e) => !Buffer.isBuffer(e) && e.type === 'interrupted').length;
    const onset = Buffer.alloc(640); for (let n = 0; n < onset.length; n += 2) onset.writeInt16LE(8000, n);
    browser.send(onset); browser.send(onset); browser.send(onset);
    await until(() => events.filter((e) => !Buffer.isBuffer(e) && e.type === 'interrupted').length > beforePlaybackBarge);
    const pcmBeforeLateAudio = events.filter((e) => Buffer.isBuffer(e)).length;
    f.connections[0].send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: Buffer.from('late-canceled-audio').toString('base64') } }] } } }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(events.filter((e) => Buffer.isBuffer(e))).toHaveLength(pcmBeforeLateAudio);
    for (let n = 0; n < 15; n++) browser.send(Buffer.alloc(640));
    blockPoll = true;
    f.connections[0].send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'cancel-me', name: 'process_utterance', args: { kind: 'question', message: 'Pergunta lenta.' } }] } }));
    await until(() => blocked);
    const beforeOnset = events.filter((e) => !Buffer.isBuffer(e) && e.type === 'interrupted').length;
    const loud = Buffer.alloc(640); for (let n = 0; n < loud.length; n += 2) loud.writeInt16LE(8000, n);
    browser.send(loud); browser.send(loud); browser.send(loud);
    await until(() => events.filter((e) => !Buffer.isBuffer(e) && e.type === 'interrupted').length > beforeOnset);
    f.connections[0].send(JSON.stringify({ serverContent: { inputTranscription: { text: 'Interrompa.' } } }));
    f.connections[0].send(JSON.stringify({ serverContent: { inputTranscription: { text: 'Outra pergunta.' } } }));
    blockPoll = false;
    f.connections[0].send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'replacement', name: 'process_utterance', args: { kind: 'question', message: 'E agora?' } }] } }));
    await until(() => f.requests.some((r) => JSON.stringify(r).includes('"id":"replacement"') && !!r.toolResponse));
    expect(events.filter((e) => !Buffer.isBuffer(e) && e.type === 'error')).toEqual([]);
    f.connections[0].send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm.toString('base64') } }] }, outputTranscription: { text: 'Resposta nativa exata.' }, turnComplete: true } }));
    await until(() => events.filter((e) => !Buffer.isBuffer(e) && e.type === 'turnComplete').length === 2);
    expect(tts).not.toHaveBeenCalled();
    // The provider acknowledged an interruption but omitted process_utterance.
    // Only an undelivered new utterance may trigger transport recovery.
    for (let n = 0; n < 15; n++) browser.send(Buffer.alloc(640));
    browser.send(loud); browser.send(loud); browser.send(loud);
    for (let n = 0; n < 15; n++) browser.send(Buffer.alloc(640));
    f.connections[0].send(JSON.stringify({ serverContent: { inputTranscription: { text: 'Pare, explique somente o objetivo.' }, turnComplete: true } }));
    for (let n = 0; n < 50; n++) browser.send(Buffer.alloc(640));
    await until(() => events.find((e) => !Buffer.isBuffer(e) && e.type === 'routing' && e.event === 'recovery'));
    expect(f.requests.filter((r) => !!r.clientContent && JSON.stringify(r).includes('Transport recovery'))).toHaveLength(1);
    f.connections[0].send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'recovered-question', name: 'process_utterance', args: { kind: 'question', message: 'Explique somente o objetivo.' } }] } }));
    await until(() => f.requests.find((r) => !!r.toolResponse && JSON.stringify(r).includes('recovered-question')));
    f.connections[0].send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm.toString('base64') } }] }, outputTranscription: { text: 'Resposta nativa exata.' }, turnComplete: true } }));
    await until(() => events.filter((e) => !Buffer.isBuffer(e) && e.type === 'turnComplete').length === 3);
    const deliveries = rpc.filter((r) => r.method === 'SendUserCascadeMessage').length;
    f.connections[0].send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'recovered-question', name: 'process_utterance', args: { kind: 'question', message: 'Explique somente o objetivo.' } }] } }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(rpc.filter((r) => r.method === 'SendUserCascadeMessage')).toHaveLength(deliveries);
    f.connections[0].send(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }] } }));
    await until(() => events.find((e) => !Buffer.isBuffer(e) && e.type === 'error' && e.code === 'temporary_limit'));
    expect(events.find((e) => !Buffer.isBuffer(e) && e.type === 'error')).toMatchObject({ recoverable: true, details: { stage: 'live', model: 'gemini-4-live', limit: 'requests_per_minute' } });
    expect(f.s.read().profiles[0].keys[0].exhausted).toBe(false);
  });
  it('configures Gemini 3.8 history explicitly when selected, with its documented voices', async () => {
    const f = await fixture();
    await f.request('', { model: 'gemini-3.8-live' });
    const catalog = await f.request('/voices').then((r) => r.json()) as { voices: unknown[] };
    expect(catalog.voices).toHaveLength(30);
    await f.open();
    const setup = f.requests.find((r) => r.setup)?.setup as Record<string, unknown>;
    expect(setup.model).toBe('models/gemini-3.8-live');
    expect(setup.historyConfig).toEqual({ initialHistoryInClientContent: true });
  });
  it('resumes planned disconnects with the same key and does not expose the handle to the browser', async () => {
    const f = await fixture(); const { events } = await f.open();
    f.connections[0].send(JSON.stringify({ sessionResumptionUpdate: { resumable: true, newHandle: 'private-resume-handle' } }));
    f.connections[0].send(JSON.stringify({ goAway: { timeLeft: '30s' } }));
    await until(() => f.requests.filter((r) => r.setup).length === 2 || undefined);
    const setup = f.requests.filter((r) => r.setup)[1].setup as Record<string, unknown>;
    expect(setup.sessionResumption).toEqual({ handle: 'private-resume-handle' });
    expect(f.secrets).toEqual(['secret-primary-value', 'secret-primary-value']);
    expect(JSON.stringify(events)).not.toContain('private-resume-handle');
  });
  it('streams real PCM in both directions with native audio setup and read-only context tool', async () => {
    const f = await fixture(); const { ws, events } = await f.open();
    const setup = f.requests.find((r) => r.setup)?.setup as Record<string, unknown>;
    expect(setup.model).toBe('models/gemini-4-live');
    expect(JSON.stringify(setup)).toContain('get_agent_context');
    expect(JSON.stringify(setup)).not.toContain('thinkingBudget');
    expect(f.secrets).toEqual(['secret-primary-value']);
    const pcm = Buffer.alloc(640, 2); ws.send(pcm);
    await until(() => f.requests.find((r) => r.realtimeInput));
    expect(f.requests.find((r) => r.realtimeInput)?.realtimeInput).toEqual({ audio: { mimeType: 'audio/pcm;rate=16000', data: pcm.toString('base64') } });
    const output = Buffer.from([0, 0, 1, 0]);
    f.connections[0].send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: output.toString('base64') } }, { inlineData: { mimeType: 'audio/pcm;rate=24000', data: output.toString('base64') } }] }, turnComplete: true } }));
    await until(() => events.filter((e) => e instanceof Buffer).length === 2 || undefined);
    expect(events.filter((e) => e instanceof Buffer)).toEqual([output, output]);
    f.connections[0].send(JSON.stringify({ toolCall: { functionCalls: [{ id: 'context-1', name: 'get_agent_context' }, { id: 'bad', name: 'run_shell' }] } }));
    const tool = await until(() => f.requests.find((r) => r.toolResponse));
    expect(JSON.stringify(tool)).toContain('Tool not available');
    expect(JSON.stringify(events)).not.toContain('secret-primary-value');
  });
  it('protects configuration, rejects foreign origins, and consumes single-use tickets', async () => {
    const f = await fixture();
    const denied = await fetch(`${f.service.url}/api/live`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' }); expect(denied.status).toBe(403);
    const foreign = await fetch(`${f.service.url}/api/live`, { headers: { origin: 'https://evil.example' } }); expect(foreign.status).toBe(403);
    const { ws, ticket } = await f.open(); ws.close(); await once(ws, 'close');
    const replay = new WebSocket(`${f.service.url.replace('http:', 'ws:')}/ws/live?ticket=${ticket}`); replay.on('error', () => {});
    const [response] = await once(replay, 'unexpected-response');
    expect((response as { abort: () => void }).abort).toBeTypeOf('function'); replay.terminate();
  });
  it('rotates only after confirmed daily exhaustion, keeping the same model', async () => {
    const f = await fixture(); await f.open();
    f.connections[0].send(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ reason: 'QUOTA_EXCEEDED', metadata: { quota_limit: 'TokensPerDay' } }] } }));
    await until(() => f.connections.length === 2 || undefined);
    expect(f.secrets).toEqual(['secret-primary-value', 'secret-extra-value']);
    expect(f.s.read().profiles[0].keys[0].exhausted).toBe(true);
    expect(f.s.read().profiles[0].keys[1].exhausted).toBe(false);
    await until(() => f.requests.filter((r) => r.setup).length === 2 || undefined);
    expect(f.requests.filter((r) => r.setup).map((r) => (r.setup as { model: string }).model)).toEqual(['models/gemini-4-live', 'models/gemini-4-live']);
  });
  it('retries a temporary 429 using the same key', async () => {
    const f = await fixture(); await f.open();
    f.connections[0].send(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'rate limited' } }));
    await until(() => f.connections.length === 2 || undefined);
    expect(f.secrets).toEqual(['secret-primary-value', 'secret-primary-value']);
    expect(f.s.read().profiles[0].keys.every((k) => !k.exhausted)).toBe(true);
  });
  it('reports unavailable models without silent fallback or key exhaustion', async () => {
    const f = await fixture(); const { events } = await f.open();
    f.connections[0].send(JSON.stringify({ error: { code: 404, status: 'NOT_FOUND' } }));
    await until(() => events.find((e) => !Buffer.isBuffer(e) && e.type === 'error'));
    expect(events).toContainEqual(expect.objectContaining({ type: 'error', code: 'model_unavailable', details: { stage: 'live', model: 'gemini-4-live', httpStatus: 404 } }));
    expect(f.connections).toHaveLength(1);
    expect(f.s.read().profiles[0].keys.every((k) => !k.exhausted)).toBe(true);
  });
  it('releases upstream on mute and reconnects on unmute without billed silence', async () => {
    const f = await fixture(); const { ws, events } = await f.open();
    ws.send(JSON.stringify({ type: 'mute', muted: true }));
    await until(() => events.find((e) => !Buffer.isBuffer(e) && e.state === 'muted'));
    await until(() => f.connections[0].readyState === WebSocket.CLOSED || undefined);
    ws.send(JSON.stringify({ type: 'mute', muted: false }));
    await until(() => f.connections.length === 2 || undefined);
    expect(f.secrets).toEqual(['secret-primary-value', 'secret-primary-value']);
  });
  it('loads paginated prebuilt voices through Google only and caches catalog requests', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ voices: [{ id: 'Kore', display_name: 'Kore' }], next_page_token: 'next' }))).mockResolvedValueOnce(new Response(JSON.stringify({ voices: [{ id: 'VoiceTwo', display_name: 'Voice Two' }] })));
    const f = await fixture(fetchFn as typeof fetch);
    const r = await f.request('/voices'); expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ voices: [{ id: 'Kore' }, { id: 'VoiceTwo' }] });
    await f.request('/voices'); expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(String(fetchFn.mock.calls[1][0])).toContain('page_token=next');
  });
  it('disables voice when exposed remotely', async () => {
    const service: RunningServer = await startServer({ port: 0, token: 'test-live-ingest-token-1234', allowRemote: true, quiet: true, staticDir: null, providerStore: store() });
    cleanup.push(() => service.close());
    const r = await fetch(`${service.url}/api/live`).then((r) => r.json()) as { enabled: boolean; token?: string }; expect(r.enabled).toBe(false); expect(r.token).toBeUndefined();
  });
});

describe('Audio continuity and device rates', () => {
  it('decodes little-endian PCM across odd-byte chunks', () => {
    const decoder = new Pcm16Decoder();
    expect([...decoder.decode(Uint8Array.from([0, 128, 255]).buffer)]).toEqual([-1]);
    expect([...decoder.decode(Uint8Array.from([127, 0, 0]).buffer)]).toEqual([32767 / 32768, 0]);
    decoder.reset(); expect(decoder.decode(Uint8Array.from([0]).buffer)).toHaveLength(0);
  });
  it('keeps resampler output invariant to audio packet boundaries', () => {
    const input = Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i * 0.05));
    const all = new StreamingResampler(48000, 16000).push(input);
    const chunked = new StreamingResampler(48000, 16000); const result: number[] = [];
    for (let i = 0; i < input.length; i += 128) result.push(...chunked.push(input.slice(i, i + 128)));
    expect(result.length).toBe(all.length);
    expect(result.every((v, i) => Math.abs(v - all[i]) < 1e-6)).toBe(true);
  });
  it('drains short turns, preserves bursts over five seconds and discards interrupted audio', () => {
    const ring = new AudioRing(24000); ring.push(new Float32Array(1000).fill(0.5));
    const output = new Float32Array(128); ring.render(output); expect(output.every((v) => v === 0)).toBe(true);
    ring.complete(); for (let i = 0; i < 10; i++) ring.render(output); expect(ring.queued).toBe(0);
    ring.push(new Float32Array(200000).fill(0.5)); expect(ring.queued).toBe(200000);
    expect(() => ring.push(new Float32Array(24000 * 121))).toThrow('audio_buffer_full');
    ring.interrupt(); for (let i = 0; i < 4; i++) ring.render(output);
    expect(ring.queued).toBe(0); expect(output.every((v) => v === 0)).toBe(true);
  });
  it('renders every sample in order after a twenty-second TTS burst at the device rate', () => {
    for (const rate of [24000, 48000]) {
      const ring = new AudioRing(rate); const duration = 20;
      const input = Float32Array.from({ length: rate * duration }, (_, i) => 0.4 * Math.sin(i * 0.017));
      // The API can generate multiple seconds faster than the output clock consumes them.
      for (let n = 0; n < input.length; n += 4800) ring.push(input.subarray(n, n + 4800));
      expect(ring.queued).toBe(input.length); ring.complete();
      const result = new Float32Array(input.length);
      for (let n = 0; n < input.length; n += 128) ring.render(result.subarray(n, Math.min(n + 128, input.length)));
      expect(ring.queued).toBe(0);
      for (let n = ring.ramp; n < input.length - ring.ramp; n += 47) expect(result[n]).toBe(input[n]);
    }
  });
});
