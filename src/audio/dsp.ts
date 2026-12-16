/** Stateful, band-limited resampling: chunk boundaries never reset phase/history. */
export class StreamingResampler {
  private data: number[] = [];
  private position = 16;
  constructor(private inputRate: number, private outputRate: number) { this.reset(); }
  reset() { this.data = Array(16).fill(0); this.position = 16; }
  push(input: Float32Array): Float32Array {
    if (this.inputRate === this.outputRate) return input;
    for (const sample of input) this.data.push(Number.isFinite(sample) ? sample : 0);
    const output: number[] = [];
    const step = this.inputRate / this.outputRate;
    const cutoff = Math.min(1, this.outputRate / this.inputRate) * 0.9;
    while (this.position + 16 < this.data.length) {
      let sum = 0, weights = 0;
      const center = Math.floor(this.position);
      for (let i = center - 15; i <= center + 16; i++) {
        const delta = i - this.position;
        const x = Math.PI * delta * cutoff;
        const sinc = Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x;
        const weight = cutoff * sinc * (0.5 + 0.5 * Math.cos(Math.PI * delta / 16));
        sum += this.data[i] * weight; weights += weight;
      }
      output.push(weights ? sum / weights : 0);
      this.position += step;
    }
    const consumed = Math.max(0, Math.floor(this.position) - 16);
    if (consumed) { this.data.splice(0, consumed); this.position -= consumed; }
    return Float32Array.from(output);
  }
}

export class Pcm16Decoder {
  private carry: number | undefined;
  reset() { this.carry = undefined; }
  decode(buffer: ArrayBuffer): Float32Array {
    const bytes = new Uint8Array(buffer);
    const joined = this.carry === undefined ? bytes : Uint8Array.from([this.carry, ...bytes]);
    const length = joined.length - joined.length % 2;
    this.carry = length < joined.length ? joined[length] : undefined;
    const view = new DataView(joined.buffer, joined.byteOffset, length);
    const samples = new Float32Array(length / 2);
    for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
    return samples;
  }
}

/** Lossless burst queue, short-turn drain and 8ms fades on interruption/underrun. */
export class AudioRing {
  private buffer: Float32Array;
  private read = 0;
  private count = 0;
  private playing = false;
  private force = false;
  private gain = 0;
  private last = 0;
  private fade = 0;
  readonly ramp: number;
  constructor(readonly rate: number) {
    this.buffer = new Float32Array(Math.ceil(rate * 5));
    this.ramp = Math.max(1, Math.round(rate * 0.008));
  }
  get queued() { return this.count; }
  interrupt() {
    this.read = 0; this.count = 0; this.playing = false; this.force = false;
    this.fade = this.ramp; this.gain = 0;
  }
  complete() { this.force = true; }
  push(samples: Float32Array) {
    const needed = this.count + samples.length;
    if (needed > this.rate * 120) throw new Error('audio_buffer_full');
    if (needed > this.buffer.length) {
      const grown = new Float32Array(Math.min(this.rate * 120, Math.max(needed, this.buffer.length * 2)));
      for (let i = 0; i < this.count; i++) grown[i] = this.buffer[(this.read + i) % this.buffer.length];
      this.buffer = grown; this.read = 0;
    }
    for (let i = 0; i < samples.length; i++) {
      this.buffer[(this.read + this.count) % this.buffer.length] = Number.isFinite(samples[i]) ? Math.max(-1, Math.min(1, samples[i])) : 0;
      this.count++;
    }
  }
  render(output: Float32Array) {
    if (!this.playing && this.count && (this.count >= this.rate * 0.15 || this.force)) { this.playing = true; this.gain = 0; }
    for (let i = 0; i < output.length; i++) {
      if (this.fade) { output[i] = this.last * (--this.fade / this.ramp); continue; }
      if (this.playing && this.count) {
        this.gain = Math.min(1, this.gain + 1 / this.ramp);
        const endGain = this.force ? Math.min(1, this.count / this.ramp) : 1;
        this.last = this.buffer[this.read] * this.gain * endGain;
        output[i] = this.last;
        this.read = (this.read + 1) % this.buffer.length; this.count--;
      } else {
        if (this.playing) { this.playing = false; this.gain = 0; this.fade = this.ramp; this.force = false; }
        output[i] = this.fade ? this.last * (--this.fade / this.ramp) : 0;
      }
    }
  }
}
