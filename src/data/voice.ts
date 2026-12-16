import type { LiveInfo, LiveServerMessage, LiveState, LiveVoice } from '../../shared/live.ts';
import workletUrl from '../audio/live-worklet.ts?worker&url';

export async function liveRequest<T>(path = '', body?: unknown, method?: string): Promise<T> {
  if (__DEPLOY_TARGET__ === 'pages') throw new Error('live_disabled');
  const infoRes = await fetch('/api/live', { cache: 'no-store' });
  if (!infoRes.ok) throw new Error('live_disabled');
  const info = await infoRes.json() as LiveInfo;
  if (!path && body === undefined) return info as T;
  if (!info.enabled || !info.token) throw new Error('live_disabled');
  const res = await fetch(`/api/live${path}`, { method: method ?? (body === undefined ? 'GET' : 'PUT'), headers: { 'content-type': 'application/json', 'x-agent-office-management': info.token }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await res.json() as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? 'connection_failed');
  return data;
}
export const loadVoices = () => liveRequest<{ voices: LiveVoice[] }>('/voices');

const active: { current?: LiveConversation } = {};
export class LiveConversation {
  private socket?: WebSocket;
  private stream?: MediaStream;
  private captureContext?: AudioContext;
  private playbackContext?: AudioContext;
  private capture?: AudioWorkletNode;
  private playback?: AudioWorkletNode;
  private heartbeat?: ReturnType<typeof setInterval>;
  private stopped = false;
  private muted = false;
  private ready = false;
  private socketReady = false;
  private pendingState?: LiveState;
  private playbackPending = false;
  constructor(private emit: (message: LiveServerMessage) => void) {}
  async start(agentKey: string, locale: string) {
    active.current?.stop(); active.current = this;
    this.emit({ type: 'state', state: 'connecting' });
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new Error('microphone_unavailable');
      // Both contexts are created/resumed in the user's click gesture.
      try { this.captureContext = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' }); }
      catch { this.captureContext = new AudioContext({ latencyHint: 'interactive' }); }
      try { this.playbackContext = new AudioContext({ sampleRate: 24000, latencyHint: 'interactive' }); }
      catch { this.playbackContext = new AudioContext({ latencyHint: 'interactive' }); }
      await Promise.all([this.captureContext.resume(), this.playbackContext.resume()]);
      if (this.stopped) return;
      const info = await liveRequest<LiveInfo>();
      if (this.stopped) return;
      if (!info.enabled) throw new Error('live_disabled');
      if (!info.profiles.some((p) => p.id === info.settings.profileId && p.available)) throw new Error(info.settings.profileId ? 'all_keys_exhausted' : 'google_profile_required');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      if (this.stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
      this.stream = stream;
      stream.getAudioTracks().forEach((track) => { track.onended = () => { if (!this.stopped) { this.emit({ type: 'error', code: 'microphone_unavailable' }); this.stop(); } }; });
      await Promise.all([this.captureContext.audioWorklet.addModule(workletUrl), this.playbackContext.audioWorklet.addModule(workletUrl)]);
      if (this.stopped) return;
      this.capture = new AudioWorkletNode(this.captureContext, 'office-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      this.playback = new AudioWorkletNode(this.playbackContext, 'office-playback', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
      const silent = this.captureContext.createGain(); silent.gain.value = 0;
      this.captureContext.createMediaStreamSource(stream).connect(this.capture).connect(silent).connect(this.captureContext.destination);
      const highpass = this.playbackContext.createBiquadFilter(); highpass.type = 'highpass'; highpass.frequency.value = 40;
      const compressor = this.playbackContext.createDynamicsCompressor(); compressor.threshold.value = -3; compressor.knee.value = 3; compressor.ratio.value = 12; compressor.attack.value = 0.003; compressor.release.value = 0.1;
      this.playback.connect(highpass).connect(compressor).connect(this.playbackContext.destination);
      this.capture.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        if (!this.ready || this.muted || this.socket?.readyState !== WebSocket.OPEN) return;
        if (this.socket.bufferedAmount > 16 * 1024) return; // never queue offline microphone audio
        this.socket.send(e.data);
      };
      this.playback.port.onmessage = (event: MessageEvent) => {
        if (event.data?.type === 'error') { this.emit({ type: 'error', code: 'audio_buffer_full' }); this.stop(); return; }
        this.playbackPending = false;
        if (this.pendingState === 'listening' && !this.muted) this.emit({ type: 'state', state: 'listening' });
      };
      const { ticket } = await liveRequest<{ ticket: string }>('/sessions', { agentKey, locale }, 'POST');
      if (this.stopped) return;
      const url = new URL('/ws/live', window.location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'; url.searchParams.set('ticket', ticket);
      const socket = new WebSocket(url); this.socket = socket; socket.binaryType = 'arraybuffer';
      socket.onopen = () => { this.socketReady = true; };
      socket.onmessage = (e: MessageEvent<ArrayBuffer | string>) => {
        if (this.stopped) return;
        if (e.data instanceof ArrayBuffer) { this.playbackPending = true; this.playback?.port.postMessage(e.data, [e.data]); return; }
        let message: LiveServerMessage;
        try { message = JSON.parse(e.data) as LiveServerMessage; } catch { return; }
        if (message.type === 'interrupted') { this.playbackPending = false; this.playback?.port.postMessage('interrupt'); }
        if (message.type === 'turnComplete' || message.type === 'audioComplete') this.playback?.port.postMessage('complete');
        if (message.type === 'state') { this.pendingState = message.state; this.ready = ['listening', 'thinking', 'speaking'].includes(message.state); }
        if (!(message.type === 'state' && message.state === 'listening' && this.playbackPending)) this.emit(message);
        if (message.type === 'error' && !message.recoverable) this.stop();
      };
      socket.onerror = () => { if (!this.stopped) this.emit({ type: 'error', code: 'connection_failed' }); };
      socket.onclose = () => { if (!this.stopped) { this.emit({ type: 'error', code: 'connection_closed' }); this.stop(); } };
      this.heartbeat = setInterval(() => this.control({ type: 'ping' }), 10_000);
      window.addEventListener('pagehide', this.stop);
    } catch (e) {
      if (!this.stopped) this.emit({ type: 'error', code: e instanceof DOMException && e.name === 'NotAllowedError' ? 'microphone_permission' : e instanceof Error ? e.message : 'connection_failed' });
      this.stop();
    }
  }
  private control(message: unknown) { if (this.socketReady && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }
  setMuted(value: boolean) {
    this.muted = value;
    this.stream?.getAudioTracks().forEach((track) => { track.enabled = !value; });
    this.capture?.port.postMessage({ muted: value });
    this.playback?.port.postMessage('interrupt');
    this.control({ type: 'mute', muted: value });
  }
  changeVoice(voice: string) { this.playback?.port.postMessage('interrupt'); this.control({ type: 'voice', voice }); }
  stop = () => {
    if (this.stopped) return;
    this.stopped = true; this.ready = false;
    clearInterval(this.heartbeat); window.removeEventListener('pagehide', this.stop);
    this.control({ type: 'end' });
    this.socket?.close(); this.socket = undefined;
    this.stream?.getTracks().forEach((track) => { track.onended = null; track.stop(); }); this.stream = undefined;
    this.capture?.disconnect(); this.playback?.disconnect();
    if (this.capture) this.capture.port.onmessage = null;
    if (this.playback) this.playback.port.onmessage = null;
    if (this.captureContext?.state !== 'closed') void this.captureContext?.close().catch(() => {});
    if (this.playbackContext?.state !== 'closed') void this.playbackContext?.close().catch(() => {});
    this.capture = undefined; this.playback = undefined;
    if (active.current === this) active.current = undefined;
  };
}
