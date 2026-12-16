import type { ApiProfile, ProviderStore } from '../providers/store.ts';
import { isConfirmedQuota } from '../providers/api.ts';
import { setTimeout as pause } from 'node:timers/promises';
import { VoiceProviderError, googleFailureDetails } from '../live/errors.ts';

/** The TTS API receives only words to pronounce, never a prompt to answer the user. */
export async function speakExact(profile: ApiProfile, voice: string, text: string, emit: (pcm: Buffer) => void, signal: AbortSignal, store: ProviderStore, fetchFn: typeof fetch = fetch) {
  for (const key of profile.keys) {
    if (key.exhausted) continue;
    let res: Response;
    for (let attempt = 0;; attempt++) {
      res = await fetchFn('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key.secret },
        body: JSON.stringify({ model: 'gemini-3.8-flash-lite-tts', store: false, input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: 'Speak exactly the supplied words at a relaxed, normal conversational pace. Complete every word, use natural pauses between sentences, and do not rush.' }] }] }], response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: 24000 }, generation_config: { speech_config: [{ voice }] }, stream: true }),
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        if (isConfirmedQuota(res.status, error)) { store.exhaust(profile.id, key.id, key.secret); key.exhausted = true; break; }
        const details = googleFailureDetails(res.status, error, 'speech', 'gemini-3.8-flash-lite-tts', res.headers.get('retry-after'));
        const delay = details.retryAfterMs ?? 500 * 2 ** attempt;
        if ((res.status === 429 || res.status >= 500) && attempt < 2 && delay <= 2000) { await pause(delay, undefined, { signal }); continue; }
        throw new VoiceProviderError(res.status === 429 ? 'temporary_limit' : 'speech_failed', details);
      }
      break;
    }
    if (key.exhausted) continue;
    if (!res.body) throw new Error('speech_failed');
    const reader = res.body.getReader(); const decoder = new TextDecoder(); let pending = ''; let bytes = 0; let spoken = false;
    function frame(value: string) {
      const data = value.split('\n').filter((s) => s.startsWith('data:')).map((s) => s.slice(5).trimStart()).join('\n');
      if (!data || data === '[DONE]') return;
      const event = JSON.parse(data) as { event_type?: string; delta?: { type?: string; data?: string }; error?: unknown };
      if (event.error || event.event_type === 'error') throw new Error('speech_failed');
      if (event.event_type === 'step.delta' && event.delta?.type === 'audio' && event.delta.data) {
        const pcm = Buffer.from(event.delta.data, 'base64');
        if (pcm.length > 512 * 1024) throw new Error('speech_failed');
        if (!signal.aborted) { emit(pcm); spoken = true; }
      }
    }
    try {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        bytes += value.length; if (bytes > 8 * 1024 * 1024) throw new Error('speech_failed');
        pending += decoder.decode(value, { stream: true }).replace(/\r/g, '');
        let end: number;
        while ((end = pending.indexOf('\n\n')) >= 0) { frame(pending.slice(0, end)); pending = pending.slice(end + 2); }
        if (pending.length > 1024 * 1024) throw new Error('speech_failed');
      }
      pending += decoder.decode(); if (pending.trim()) frame(pending);
    } finally { await reader.cancel(); }
    if (!spoken && !signal.aborted) throw new Error('speech_failed');
    return;
  }
  throw new Error('all_keys_exhausted');
}
