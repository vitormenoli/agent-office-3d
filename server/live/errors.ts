import type { VoiceFailureDetails } from '../../shared/live.ts';

/** Safe diagnostic fields only: never forward raw provider messages/project IDs. */
export class VoiceProviderError extends Error {
  constructor(code: string, readonly details: VoiceFailureDetails) { super(code); }
}

export function googleFailureDetails(status: number, raw: unknown, stage: 'live' | 'speech', model: string, retryHeader?: string | null): VoiceFailureDetails {
  const result: VoiceFailureDetails = { stage, model, httpStatus: status };
  const e = (raw && typeof raw === 'object' ? (raw as { error?: unknown }).error : undefined) as { message?: string; details?: unknown[] } | undefined;
  // Interactions may return only {code,message}, with no QuotaFailure details.
  if (/\blimit:\s*\d+\s+requests?\s+per\s+day\b/i.test(e?.message ?? '')) result.limit = 'daily';
  for (const item of Array.isArray(e?.details) ? e.details : []) {
    if (!item || typeof item !== 'object') continue;
    const detail = item as { retryDelay?: unknown; violations?: { quotaId?: string; quotaMetric?: string }[] };
    const delay = typeof detail.retryDelay === 'string' ? Number(detail.retryDelay.replace(/s$/, '')) * 1000
      : detail.retryDelay && typeof detail.retryDelay === 'object' ? Number((detail.retryDelay as { seconds?: number }).seconds ?? 0) * 1000 + Number((detail.retryDelay as { nanos?: number }).nanos ?? 0) / 1e6 : NaN;
    if (Number.isFinite(delay) && delay > 0) result.retryAfterMs = Math.min(86400000, Math.ceil(delay));
    for (const v of Array.isArray(detail.violations) ? detail.violations : []) {
      const name = `${v.quotaId ?? ''} ${v.quotaMetric ?? ''}`;
      if (/per.?day|daily/i.test(name)) result.limit = 'daily';
      else if (/concurrent|concurrency/i.test(name)) result.limit = 'concurrency';
      else if (/minute/i.test(name)) result.limit = /token/i.test(name) ? 'tokens_per_minute' : 'requests_per_minute';
    }
  }
  if (!result.retryAfterMs && retryHeader) {
    const delay = /^\d+(?:\.\d+)?$/.test(retryHeader) ? Number(retryHeader) * 1000 : Date.parse(retryHeader) - Date.now();
    if (Number.isFinite(delay) && delay > 0) result.retryAfterMs = Math.min(86400000, Math.ceil(delay));
  }
  return result;
}
