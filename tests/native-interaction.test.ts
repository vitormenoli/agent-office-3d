import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfficeEngine } from '../shared/engine.ts';
import { NativeRuntime, createNativeInteraction } from '../server/interaction/native.ts';
import { NativeVoiceTurn, nativeUtteranceKind } from '../server/interaction/voice-turn.ts';
import { speakExact } from '../server/interaction/speech.ts';
import type { ProviderStore, ApiProfile } from '../server/providers/store.ts';
import type { ChatRequest } from '../server/chat/types.ts';
import { VoiceProviderError, googleFailureDetails } from '../server/live/errors.ts';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
function request(): ChatRequest {
  const e = new OfficeEngine();
  e.ingest({ provider: 'antigravity', surface: 'app', kind: 'session.start', sessionId: '11111111-1111-4111-a111-111111111111', ts: Date.now() });
  return { agent: e.snapshot().agents[0], message: 'Por que usou laranja?', history: [{ role: 'user', text: 'casual history' }], locale: 'pt-BR' };
}
describe('Native App connector', () => {
  it('reuses only its own voice copy and refreshes when the source advances', async () => {
    const r = new NativeRuntime(); r.register({ address: '127.0.0.1:5555', csrf: 'private' });
    const calls: { method: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const method = url.split('/').at(-1)!; calls.push({ method, body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify(method === 'GetCascadeTrajectory' ? { numTotalSteps: 7 } : method === 'GetCascadeTrajectorySteps' ? { steps: [{ status: 3, plannerResponse: { response: 'Resposta da cópia.' } }] } : {}));
    }));
    const native = createNativeInteraction(r, { persistent: true }); const req = request(); const emit = vi.fn();
    await native.ask(req, emit, new AbortController().signal);
    await native.ask(req, emit, new AbortController().signal);
    expect(calls.filter((c) => c.method === 'StartCascade')).toHaveLength(1);
    expect(calls.filter((c) => c.method === 'GetCascadeTrajectorySteps').map((c) => c.body.stepOffset)).toEqual([7, 8]);
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'timing', stage: 'ready', reused: true }));
    req.agent.lastEventAt++;
    await native.ask(req, emit, new AbortController().signal);
    expect(calls.filter((c) => c.method === 'StartCascade')).toHaveLength(2);
    native.close(); await r.close();
    const original = req.agent.sessionId;
    expect(calls.filter((c) => ['CancelCascadeInvocation', 'DeleteCascadeTrajectory'].includes(c.method)).every((c) => c.body.cascadeId !== original)).toBe(true);
  });
  it('accepts only a loopback runtime and expires its private credentials', () => {
    const r = new NativeRuntime();
    for (const address of ['https://127.0.0.1:5555', 'http://evil.example:5555', 'http://127.0.0.1:5555/other', 'http://user:secret@localhost:5555']) expect(() => r.register({ address, csrf: 'private' })).toThrow();
    r.register({ address: '127.0.0.1:5555', csrf: 'private' }); expect(r.available).toBe(true);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 36_000); expect(r.available).toBe(false);
  });
  it('asks the exact native App session without falling back to a snapshot or another agent', async () => {
    const r = new NativeRuntime(); r.register({ address: '127.0.0.1:5555', csrf: 'private' });
    const fetchFn = vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/GetCascadeTrajectory') ? { numTotalSteps: 7, trajectory: { steps: [] } } : url.endsWith('/GetCascadeTrajectorySteps') ? { steps: [{ status: 3, plannerResponse: { response: 'Escolhi laranja para combinar com a marca.' } }] } : {})));
    vi.stubGlobal('fetch', fetchFn);
    const emit = vi.fn(); const req = request();
    await createNativeInteraction(r).ask(req, emit, new AbortController().signal);
    await r.close();
    expect(fetchFn.mock.calls[0][0]).toContain('/StartCascade');
    const calls = fetchFn.mock.calls as unknown as [string, { body: string }][];
    const body = JSON.parse(calls[0][1].body);
    expect(body.baseTrajectoryIdentifier.cascadeId).toBe(req.agent.sessionId); expect(body.cascadeId).not.toBe(req.agent.sessionId); expect(body.trajectoryType).toBe(22);
    const prompt = JSON.parse(calls.find(([url]) => url.endsWith('/SendUserCascadeMessage'))![1].body);
    expect(prompt.items[0].text).toContain(req.message);
    expect(prompt.cascadeConfig.plannerConfig.toolConfig.forceDisableToolCalling).toBe(true);
    const poll = JSON.parse(calls.find(([url]) => url.endsWith('/GetCascadeTrajectorySteps'))![1].body);
    expect(poll.stepOffset).toBe(7);
    const deletion = JSON.parse(calls.find(([url]) => url.endsWith('/DeleteCascadeTrajectory'))![1].body);
    expect(deletion.cascadeId).toBe(body.cascadeId);
    expect(emit).toHaveBeenLastCalledWith({ type: 'done', text: 'Escolhi laranja para combinar com a marca.' });
    r.clear(); await expect(createNativeInteraction(r).ask(req, vi.fn(), new AbortController().signal)).rejects.toThrow('native_runtime_unavailable');
  });
  it('delivers only an explicit task, never the casual side history', async () => {
    const r = new NativeRuntime(); r.register({ address: '127.0.0.1:5555', csrf: 'private' });
    const fetchFn = vi.fn().mockResolvedValue(new Response('{}')); vi.stubGlobal('fetch', fetchFn);
    const req = { ...request(), message: 'Mude o cabeçalho para laranja.' };
    await createNativeInteraction(r).task(req, new AbortController().signal);
    const body = JSON.parse(fetchFn.mock.calls[0][1].body);
    expect(body).toMatchObject({ cascadeId: req.agent.sessionId, items: [{ text: req.message }] });
    expect(body.clientMessageId).toBeTypeOf('string');
    expect(fetchFn.mock.calls[0][1].body).not.toContain('casual history');
  });
  it('does not impersonate a Claude child by resuming its parent', async () => {
    const req = request(); req.agent.provider = 'claude-code'; req.agent.agentId = 'child';
    await expect(createNativeInteraction(new NativeRuntime()).ask(req, vi.fn(), new AbortController().signal)).rejects.toThrow('native_subagent_unavailable');
  });
});

describe('Native voice conversation', () => {
  it('keeps requests to speak out of the work session even when the router labels them as tasks', () => {
    expect(nativeUtteranceKind('task', 'Responda apenas: teste concluído.')).toBe('question');
    expect(nativeUtteranceKind('task', 'Por favor, explique as cores.')).toBe('question');
    expect(nativeUtteranceKind('task', 'Mude as cores do cabeçalho.')).toBe('task');
  });
  it('accepts another utterance after cancellation without speaking the canceled reply', async () => {
    const req = request(); const spoken: string[] = []; let started = false;
    const turn = new NativeVoiceTurn({ agent: () => req.agent, locale: 'pt-BR', task: vi.fn(), status: vi.fn(), speak: async (s) => { spoken.push(s); },
      ask: async (r, emit, signal) => {
        if (r.message === 'primeira') { started = true; await new Promise<void>((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })); }
        else emit({ type: 'done', text: 'Segunda resposta.' });
      },
    });
    const first = turn.run('question', 'primeira'); const rejected = expect(first).rejects.toThrow();
    expect(started).toBe(true); turn.cancel();
    expect(await turn.run('question', 'segunda')).toBe('Segunda resposta.'); await rejected;
    expect(spoken).toContain('Segunda resposta.'); turn.close();
  });
  it('provides at most one extra spoken status while waiting for a slow native answer', async () => {
    vi.useFakeTimers(); const req = request(); let release: (() => void) | undefined;
    const speak = vi.fn().mockResolvedValue(undefined);
    const turn = new NativeVoiceTurn({ agent: () => req.agent, locale: 'pt-BR', task: vi.fn(), speak, status: vi.fn(), ask: async (_r, emit) => { await new Promise<void>((r) => { release = r; }); emit({ type: 'done', text: 'Resposta real.' }); } });
    const pending = turn.run('question', 'Como está?');
    await vi.advanceTimersByTimeAsync(6500); expect(speak).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(12000); expect(speak).toHaveBeenCalledTimes(2);
    release!(); await pending;
    expect(speak).toHaveBeenLastCalledWith('Resposta real.', expect.any(AbortSignal)); turn.close();
  });
  it('speaks the complete native answer in one synthesis rather than splitting it into multiple requests', async () => {
    const spoken: string[] = []; const req = request(); let release: (() => void) | undefined;
    const task = vi.fn();
    const turn = new NativeVoiceTurn({ agent: () => req.agent, locale: 'pt-BR', task,
      speak: async (text) => { spoken.push(text); }, status: vi.fn(),
      ask: async (_req, emit) => { emit({ type: 'delta', text: 'Esta é a decisão original do agente. ' }); await new Promise<void>((r) => { release = r; }); emit({ type: 'done', text: 'Esta é a decisão original do agente. Continuo aqui.' }); },
    });
    const done = turn.run('question', req.message);
    await vi.waitFor(() => expect(release).toBeDefined());
    expect(spoken).toEqual(['Certo, só um instante.']); release!();
    expect(await done).toBe('Esta é a decisão original do agente. Continuo aqui.');
    expect(spoken).toEqual(['Certo, só um instante.', 'Esta é a decisão original do agente. Continuo aqui.']); expect(task).not.toHaveBeenCalled(); turn.close();
  });
  it('keeps side history in questions and passes an empty history when dispatching a task', async () => {
    const req = request(); const task = vi.fn().mockResolvedValue({ submitted: true }); const ask = vi.fn(async (_req, emit) => { emit({ type: 'done', text: 'Uma resposta nativa.' }); });
    const turn = new NativeVoiceTurn({ agent: () => req.agent, locale: 'pt-BR', task, ask, speak: vi.fn().mockResolvedValue(undefined), status: vi.fn() });
    await turn.run('question', 'Tudo bem?'); await turn.run('question', 'Por que essas cores?');
    expect(ask.mock.calls[1][0].history).toHaveLength(2);
    await turn.run('task', 'Aplique laranja no cabeçalho.'); expect(task.mock.calls[0][0].history).toEqual([]);
    expect(task.mock.calls[0][0].message).toBe('Aplique laranja no cabeçalho.'); turn.close();
  });
  it('aborts speech after cancel and never claims that a task completed', async () => {
    const req = request(); const spoken: string[] = [];
    const turn = new NativeVoiceTurn({ agent: () => req.agent, locale: 'pt-BR', ask: vi.fn(), task: vi.fn().mockRejectedValue(new Error('delivery_uncertain')), speak: async (s) => { spoken.push(s); }, status: vi.fn() });
    await expect(turn.run('task', 'Edite as cores.')).rejects.toThrow('delivery_uncertain');
    expect(spoken).toEqual(['Certo, só um instante.']); turn.close();
  });
  it('never repeats an identical task after uncertain delivery', async () => {
    const req = request(); const task = vi.fn().mockRejectedValue(new Error('delivery_uncertain'));
    const turn = new NativeVoiceTurn({ agent: () => req.agent, locale: 'pt-BR', ask: vi.fn(), task, speak: vi.fn().mockResolvedValue(undefined), status: vi.fn() });
    await expect(turn.run('task', 'Mude a cor.')).rejects.toThrow('delivery_uncertain');
    await expect(turn.run('task', 'Mude a cor.')).rejects.toThrow('native_task_already_submitted');
    expect(task).toHaveBeenCalledOnce(); turn.close();
  });
});

describe('Exact Google speech', () => {
  it('reports the real service and RPM retry delay without project IDs or raw errors', async () => {
    const raw = { error: { message: 'private-project-secret', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaMetric: 'generate_requests', quotaDimensions: { project: 'private-project' } }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '28.5s' }] } };
    const details = googleFailureDetails(429, raw, 'speech', 'gemini-3.8-flash-lite-tts');
    expect(details).toEqual({ stage: 'speech', model: 'gemini-3.8-flash-lite-tts', httpStatus: 429, limit: 'requests_per_minute', retryAfterMs: 28500 });
    expect(JSON.stringify(details)).not.toContain('private');
    const exhaust = vi.fn(); const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify(raw), { status: 429 }));
    const error = await speakExact(profile, 'Kore', 'Resposta.', vi.fn(), new AbortController().signal, { exhaust } as unknown as ProviderStore, fetchFn).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(VoiceProviderError); expect(fetchFn).toHaveBeenCalledOnce(); expect(exhaust).not.toHaveBeenCalled();
  });
  const profile: ApiProfile = { id: 'profile', name: 'Google', kind: 'gemini', model: 'gemini-4-live', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', keys: [{ id: 'key', name: 'one', secret: 'private', exhausted: false }] };
  it('retries a temporary speech limit on the same key without exhausting it', async () => {
    vi.useFakeTimers(); const exhaust = vi.fn();
    const fetchFn = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED' } }), { status: 429 }))
      .mockResolvedValueOnce(new Response(`data: ${JSON.stringify({ event_type: 'step.delta', delta: { type: 'audio', data: Buffer.from([1, 0]).toString('base64') } })}\n\n`));
    const pending = speakExact(profile, 'Kore', 'Resposta.', vi.fn(), new AbortController().signal, { exhaust } as unknown as ProviderStore, fetchFn);
    await vi.advanceTimersByTimeAsync(500); await pending;
    expect(fetchFn).toHaveBeenCalledTimes(2); expect(exhaust).not.toHaveBeenCalled();
    expect(fetchFn.mock.calls.map((c) => c[1].headers['x-goog-api-key'])).toEqual(['private', 'private']);
  });
  it('uses TTS with verbatim words and forwards streaming PCM, not Live-generated answers', async () => {
    const audio = Buffer.from([1, 0, 2, 0]);
    const fetchFn = vi.fn().mockResolvedValue(new Response(`data: ${JSON.stringify({ event_type: 'step.delta', delta: { type: 'audio', data: audio.toString('base64') } })}\n\n`));
    const emit = vi.fn(); await speakExact(profile, 'Kore', 'Resposta exata.', emit, new AbortController().signal, { exhaust: vi.fn() } as unknown as ProviderStore, fetchFn);
    const body = JSON.parse(fetchFn.mock.calls[0][1].body);
    expect(body.model).toBe('gemini-3.8-flash-lite-tts'); expect(body.input[0].content[0].text).toBe('Resposta exata.'); expect(body.store).toBe(false);
    expect(emit).toHaveBeenCalledWith(audio);
  });
});
