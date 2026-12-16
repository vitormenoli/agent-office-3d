// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveConversation } from './voice.ts';

const contexts: Context[] = [];
const nodes: Worklet[] = [];
const sockets: Socket[] = [];
const track = { enabled: true, stop: vi.fn(), onended: null as (() => void) | null };
const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
const conversations: LiveConversation[] = [];
function connectNode() { return { connect: (next: unknown) => next }; }
class Context {
  state = 'running';
  audioWorklet = { addModule: vi.fn().mockResolvedValue(undefined) };
  destination = {};
  constructor() { contexts.push(this); }
  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn(async () => { this.state = 'closed'; });
  createMediaStreamSource = () => connectNode();
  createGain = () => ({ ...connectNode(), gain: { value: 1 } });
  createBiquadFilter = () => ({ ...connectNode(), type: '', frequency: { value: 0 } });
  createDynamicsCompressor = () => ({ ...connectNode(), threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 } });
}
class Worklet {
  port = { onmessage: null as ((e: { data: unknown }) => void) | null, postMessage: vi.fn() };
  disconnect = vi.fn();
  constructor(_ctx: unknown, readonly name: string) { nodes.push(this); }
  connect(next: unknown) { return next; }
}
class Socket {
  static OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  binaryType = '';
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => { this.readyState = 3; });
  constructor(readonly url: string) { sockets.push(this); queueMicrotask(() => this.onopen?.()); }
  message(data: unknown) { this.onmessage?.({ data: typeof data === 'object' && !(data instanceof ArrayBuffer) ? JSON.stringify(data) : data }); }
}
const info = { enabled: true, token: 'management-token', settings: { profileId: 'profile', model: 'gemini-4-live', defaultVoice: 'Kore', agentVoices: {} }, profiles: [{ id: 'profile', name: 'Google', available: true }] };
beforeEach(() => {
  contexts.length = nodes.length = sockets.length = 0; track.enabled = true; track.onended = null; track.stop.mockReset();
  vi.stubGlobal('AudioContext', Context); vi.stubGlobal('AudioWorkletNode', Worklet); vi.stubGlobal('WebSocket', Socket);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/sessions') ? { ticket: 'single-use-ticket' } : info), { status: url.endsWith('/sessions') ? 201 : 200 })));
});
afterEach(() => { conversations.splice(0).forEach((c) => c.stop()); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function conversation() { const emit = vi.fn(); const c = new LiveConversation(emit); conversations.push(c); return { c, emit }; }

describe('Voice browser resource lifecycle', () => {
  it('shows speaking until audio drains while continuing to capture interruptions', async () => {
    const { c, emit } = conversation(); await c.start('antigravity:session', 'pt-BR');
    sockets[0].message({ type: 'state', state: 'speaking' });
    sockets[0].message(new ArrayBuffer(640));
    emit.mockClear(); sockets[0].message({ type: 'state', state: 'listening' });
    expect(emit).not.toHaveBeenCalledWith({ type: 'state', state: 'listening' });
    const input = new ArrayBuffer(640); nodes.find((n) => n.name === 'office-capture')!.port.onmessage?.({ data: input });
    expect(sockets[0].send).toHaveBeenCalledWith(input);
    nodes.find((n) => n.name === 'office-playback')!.port.onmessage?.({ data: 'drained' });
    expect(emit).toHaveBeenCalledWith({ type: 'state', state: 'listening' });
  });
  it('keeps the microphone and socket alive after a recoverable speech limit', async () => {
    const { c } = conversation(); await c.start('antigravity:session', 'pt-BR');
    sockets[0].message({ type: 'error', code: 'temporary_limit', recoverable: true });
    sockets[0].message({ type: 'state', state: 'listening' });
    expect(sockets[0].close).not.toHaveBeenCalled(); expect(track.stop).not.toHaveBeenCalled();
    const pcm = new ArrayBuffer(640); nodes.find((n) => n.name === 'office-capture')!.port.onmessage?.({ data: pcm });
    expect(sockets[0].send).toHaveBeenCalledWith(pcm);
  });
  it('streams PCM only after setup and forwards interruption to playback', async () => {
    const { c } = conversation(); await c.start('claude-code:session', 'pt-BR');
    const capture = nodes.find((n) => n.name === 'office-capture')!;
    const playback = nodes.find((n) => n.name === 'office-playback')!;
    const pcm = new ArrayBuffer(640);
    capture.port.onmessage?.({ data: pcm }); expect(sockets[0].send).not.toHaveBeenCalled();
    sockets[0].message({ type: 'state', state: 'listening' }); capture.port.onmessage?.({ data: pcm }); expect(sockets[0].send).toHaveBeenCalledWith(pcm);
    sockets[0].message({ type: 'interrupted' }); expect(playback.port.postMessage).toHaveBeenCalledWith('interrupt');
    c.stop(); expect(track.stop).toHaveBeenCalledOnce(); expect(contexts.every((ctx) => ctx.close.mock.calls.length === 1)).toBe(true);
    expect(nodes.every((node) => node.disconnect.mock.calls.length === 1)).toBe(true);
  });
  it('releases late microphone permission results after a canceled start', async () => {
    let grant: ((value: unknown) => void) | undefined;
    vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementation(() => new Promise((resolve) => { grant = resolve as (value: unknown) => void; }));
    const { c } = conversation(); const started = c.start('antigravity:session', 'pt-BR');
    await vi.waitFor(() => expect(grant).toBeDefined()); c.stop(); grant!(stream); await started;
    expect(track.stop).toHaveBeenCalledOnce(); expect(sockets).toHaveLength(0);
  });
  it('closes the prior agent before starting another and clears pending audio when muted', async () => {
    const first = conversation(); await first.c.start('claude-code:one', 'en');
    const second = conversation(); await second.c.start('gemini-cli:two', 'en');
    expect(sockets[0].close).toHaveBeenCalledOnce();
    second.c.setMuted(true); expect(track.enabled).toBe(false); expect(sockets[1].send).toHaveBeenCalledWith(JSON.stringify({ type: 'mute', muted: true }));
    expect(nodes.filter((n) => n.name === 'office-playback')[1].port.postMessage).toHaveBeenCalledWith('interrupt');
  });
  it('shows missing-key errors before requesting the microphone and closes audio contexts', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ...info, settings: { ...info.settings, profileId: null } }))));
    const { c, emit } = conversation(); await c.start('claude-code:session', 'pt-BR');
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith({ type: 'error', code: 'google_profile_required' });
    expect(contexts.every((ctx) => ctx.state === 'closed')).toBe(true);
  });
});
