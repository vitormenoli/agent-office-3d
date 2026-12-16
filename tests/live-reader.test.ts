import { describe, expect, it, vi } from 'vitest';
import { NativeLiveReader } from '../server/interaction/live-reader.ts';

describe('Native answer spoken through the existing Live session', () => {
  it('accepts the final transcript arriving after the audio turn completes', async () => {
    const reader = new NativeLiveReader(vi.fn());
    const pending = reader.speak({ reply: vi.fn(), responded: false }, 'Uma frase inteira.', new AbortController().signal);
    reader.audio(Buffer.from([1,0])); reader.transcript('Uma frase');
    reader.complete(); expect(reader.active).toBe(true);
    reader.transcript('inteira.'); await pending; expect(reader.active).toBe(false);
  });
  it('accepts packet boundaries without spaces and in the middle of a word', async () => {
    const reader = new NativeLiveReader(vi.fn());
    const pending = reader.speak({ reply: vi.fn(), responded: false }, 'A comunicação clara ajuda a equipe.', new AbortController().signal);
    reader.audio(Buffer.from([1,0]));
    for (const part of ['A comunica', 'ção clara', 'ajuda a', 'equipe.']) reader.transcript(part);
    reader.complete(); await pending;
  });
  it('reads only native text, buffers until transcript confirmation, and needs no TTS request', async () => {
    const output = vi.fn(); const reply = vi.fn(); const reader = new NativeLiveReader(output);
    const call = { reply, responded: false }; const pending = reader.speak(call, 'Olá. Tudo certo.', new AbortController().signal);
    expect(call.responded).toBe(true); expect(reply).toHaveBeenCalledWith(expect.objectContaining({ native_answer: 'Olá. Tudo certo.' }), 'INTERRUPT');
    const pcm = Buffer.from([1,0]); reader.audio(pcm); expect(output).not.toHaveBeenCalled();
    reader.transcript('Olá. '); expect(output).toHaveBeenCalledWith(pcm);
    reader.transcript('Tudo certo.'); reader.complete(); await pending;
    expect(reader.active).toBe(false);
  });
  it('rejects a substituted or invented answer without releasing its buffered speech', async () => {
    const output = vi.fn(); const reader = new NativeLiveReader(output);
    const pending = reader.speak({ reply: vi.fn(), responded: false }, 'Editei somente o cabeçalho.', new AbortController().signal);
    const rejected = expect(pending).rejects.toThrow('native_audio_mismatch');
    reader.audio(Buffer.from([1,0])); reader.transcript('Editei a página inteira.');
    await rejected; expect(output).not.toHaveBeenCalled();
  });
  it('cancels the old reading and can speak the next native answer', async () => {
    const reader = new NativeLiveReader(vi.fn()); const ac = new AbortController();
    const first = reader.speak({ reply: vi.fn(), responded: false }, 'Primeira.', ac.signal);
    const rejected = expect(first).rejects.toThrow(); ac.abort(); await rejected;
    const next = reader.speak({ reply: vi.fn(), responded: false }, 'Segunda.', new AbortController().signal);
    reader.audio(Buffer.from([1,0])); reader.transcript('Segunda.'); reader.complete(); await next;
  });
});
