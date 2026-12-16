import { AudioRing, Pcm16Decoder, StreamingResampler } from './dsp.ts';

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class Capture extends AudioWorkletProcessor {
  private resampler = new StreamingResampler(sampleRate, 16000);
  private chunk = new ArrayBuffer(640);
  private view = new DataView(this.chunk);
  private length = 0;
  private muted = false;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<{ muted: boolean }>) => {
      this.muted = e.data.muted; this.length = 0; this.resampler.reset();
    };
  }
  process(inputs: Float32Array[][]) {
    const input = inputs[0]?.[0];
    if (!input || this.muted) return true;
    const pcm = this.resampler.push(input);
    for (const sample of pcm) {
      const value = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
      this.view.setInt16(this.length++ * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      if (this.length === 320) {
        this.port.postMessage(this.chunk, [this.chunk]);
        this.chunk = new ArrayBuffer(640); this.view = new DataView(this.chunk); this.length = 0;
      }
    }
    return true;
  }
}

class Playback extends AudioWorkletProcessor {
  private ring = new AudioRing(sampleRate);
  private decoder = new Pcm16Decoder();
  private resampler = new StreamingResampler(24000, sampleRate);
  private notified = true;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<ArrayBuffer | string>) => {
      if (e.data === 'interrupt') { this.ring.interrupt(); this.decoder.reset(); this.resampler.reset(); this.notified = true; }
      else if (e.data === 'complete') {
        if (sampleRate !== 24000) this.ring.push(this.resampler.push(new Float32Array(32)));
        this.ring.complete(); this.decoder.reset(); this.resampler.reset();
      }
      else if (e.data instanceof ArrayBuffer) {
        try { this.ring.push(this.resampler.push(this.decoder.decode(e.data))); this.notified = false; }
        catch { this.ring.interrupt(); this.notified = true; this.port.postMessage({ type: 'error', code: 'audio_buffer_full' }); }
      }
    };
  }
  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const output = outputs[0]?.[0];
    if (output) this.ring.render(output);
    if (!this.ring.queued && !this.notified) { this.port.postMessage('drained'); this.notified = true; }
    return true;
  }
}
registerProcessor('office-capture', Capture);
registerProcessor('office-playback', Playback);
