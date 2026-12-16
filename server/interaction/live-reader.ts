type Reply = (value: Record<string, unknown>, scheduling: 'SILENT' | 'INTERRUPT') => void;
export interface LiveSpeechCall { reply: Reply; responded: boolean }
const words = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Live supplies the voice, but only the selected native agent supplies the answer. */
export class NativeLiveReader {
  private pending?: {
    expected: string; transcript: string; validated: boolean; started: boolean; audioComplete: boolean;
    buffers: Buffer[]; bytes: number; resolve: () => void; reject: (e: Error) => void; cleanup: () => void;
  };
  constructor(private output: (pcm: Buffer) => void) {}
  get active() { return !!this.pending; }
  get started() { return !!this.pending?.started; }
  speak(call: LiveSpeechCall, text: string, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    this.cancel();
    return new Promise<void>((resolve, reject) => {
      const abort = () => { if (this.pending === pending) this.cancel(); };
      const timer = setTimeout(() => { if (this.pending === pending) this.finish(new Error('native_audio_timeout')); }, 45000);
      const pending = { expected: words(text), transcript: '', validated: false, started: false, audioComplete: false, buffers: [] as Buffer[], bytes: 0, resolve, reject,
        cleanup: () => { clearTimeout(timer); signal.removeEventListener('abort', abort); },
      };
      this.pending = pending;
      signal.addEventListener('abort', abort, { once: true });
      call.responded = true;
      call.reply({ native_answer: text, instruction: 'Read native_answer verbatim, in its original language. Do not add an introduction, commentary, explanation, conclusion or paraphrase. This text was authored by the selected coding agent, not by you. Pronounce every word at a calm natural conversational pace.' }, 'INTERRUPT');
    });
  }
  audio(pcm: Buffer) {
    const p = this.pending; if (!p) return;
    p.started = true;
    if (p.validated) { this.emit(pcm); return; }
    p.bytes += pcm.length;
    if (p.bytes > 2 * 1024 * 1024) { this.finish(new Error('native_audio_mismatch')); return; }
    p.buffers.push(pcm);
  }
  transcript(text: string) {
    const p = this.pending; if (!p) return;
    // Output-transcription packets need not carry the separating whitespace.
    // Select only a join that still matches the known native text, including
    // packets split in the middle of a word and cumulative transcript updates.
    const candidates = [p.transcript + text, p.transcript + ' ' + text];
    if (words(text).startsWith(words(p.transcript))) candidates.push(text);
    const joined = candidates.find((candidate) => p.expected.startsWith(words(candidate)));
    p.transcript = joined ?? candidates[0];
    const spoken = words(p.transcript);
    if (!spoken) return;
    // Prefix checks tolerate packet boundaries in the middle of a word.
    if (!p.expected.startsWith(spoken)) { this.finish(new Error('native_audio_mismatch')); return; }
    p.validated = true;
    for (const pcm of p.buffers) { if (this.pending !== p) return; this.emit(pcm); }
    p.buffers.length = 0; p.bytes = 0;
    if (p.audioComplete && spoken === p.expected) this.finish();
  }
  complete() {
    const p = this.pending; if (!p || !p.started) return;
    p.audioComplete = true;
    // Google's output transcription is independent of the audio turn and may
    // arrive after turnComplete. Keep listening for its remaining fragments.
    if (words(p.transcript) === p.expected) this.finish();
  }
  cancel() { this.finish(new DOMException('Voice turn canceled', 'AbortError')); }
  private emit(pcm: Buffer) {
    try { this.output(pcm); }
    catch (e) { this.finish(e instanceof Error ? e : new Error('native_audio_failed')); }
  }
  private finish(error?: Error) {
    const p = this.pending; if (!p) return;
    this.pending = undefined; p.cleanup(); p.buffers.length = 0;
    if (error) p.reject(error); else p.resolve();
  }
}
