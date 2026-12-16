import type { ApiProfile } from './store.ts';
import { ProviderStore } from './store.ts';

/** Rate limiting alone is never evidence that a key is exhausted. */
export function isConfirmedQuota(status: number, body: unknown): boolean {
  if (status !== 402 && status !== 429 && status !== 403) return false;
  if (!body || typeof body !== 'object') return false;
  const e = (body as { error?: { code?: unknown; type?: unknown; details?: unknown[] } }).error;
  if (!e || typeof e !== 'object') return false;
  const exhausted = ['insufficient_quota', 'billing_hard_limit_reached', 'credit_balance_exhausted'];
  if (exhausted.includes(String(e.code)) || exhausted.includes(String(e.type))) return true;
  return (Array.isArray(e.details) ? e.details : []).some((d) => {
    if (!d || typeof d !== 'object') return false;
    const info = d as { '@type'?: string; reason?: string; metadata?: { quota_limit?: string }; violations?: { quotaId?: string }[] };
    if (info.reason === 'QUOTA_EXCEEDED' && /per.?day|daily/i.test(info.metadata?.quota_limit ?? '')) return true;
    return info['@type'] === 'type.googleapis.com/google.rpc.QuotaFailure' && Array.isArray(info.violations)
      && info.violations.some((v) => typeof v?.quotaId === 'string' && /per.?day|daily/i.test(v.quotaId));
  });
}

async function boundedJson(res: Response): Promise<unknown> {
  if (!res.body) throw new Error('empty_response');
  const reader = res.body.getReader();
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 1024 * 1024) throw new Error('response_too_large');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel(); }
}

export async function requestApi(profile: ApiProfile, prompt: string, signal: AbortSignal, store: ProviderStore, fetchFn: typeof fetch = fetch): Promise<string> {
  for (const key of profile.keys) {
    if (key.exhausted) continue;
    const gemini = profile.kind === 'gemini';
    const anthropic = profile.kind === 'anthropic';
    const endpoint = gemini ? `${profile.baseUrl}/models/${encodeURIComponent(profile.model)}:generateContent` : anthropic ? `${profile.baseUrl}/messages` : `${profile.baseUrl}/chat/completions`;
    const res = await fetchFn(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(150_000)]),
      headers: { 'content-type': 'application/json', ...(gemini ? { 'x-goog-api-key': key.secret } : anthropic ? { 'x-api-key': key.secret, 'anthropic-version': '2026-10-21' } : { authorization: `Bearer ${key.secret}` }) },
      body: JSON.stringify(gemini ? { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 2048 } } : { model: profile.model, messages: [{ role: 'user', content: prompt }], max_tokens: 2048, stream: false }),
    });
    const body = await boundedJson(res);
    if (!res.ok) {
      if (isConfirmedQuota(res.status, body)) { store.exhaust(profile.id, key.id, key.secret); continue; }
      throw new Error(`provider_http_${res.status}`);
    }
    const b = body as { content?: { type?: string; text?: string }[]; candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]; choices?: { message?: { content?: string } }[] };
    const text = gemini ? b.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') : anthropic ? b.content?.filter((p) => p.type === 'text').map((p) => p.text ?? '').join('') : b.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new Error('invalid_response');
    return text.slice(0, 8000);
  }
  throw new Error('all_keys_exhausted');
}
