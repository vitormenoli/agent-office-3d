import type { ProviderAdapter } from './types.ts';
import { normalizeClaudeCode } from './claude-code/normalize.ts';
import { sanitizeGoogle } from '../../integrations/google/normalize.mjs';

// The transport sends sanitized canonical fields. Raw Google fields are also
// accepted for connector authors, through the same privacy boundary.
export function googleAdapter(id: 'antigravity' | 'gemini-cli', displayName: string): ProviderAdapter {
  return {
    id, displayName, implemented: true,
    normalize(body, receivedAt) {
      if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
      const b = body as Record<string, unknown>;
      if (!b.payload || typeof b.payload !== 'object' || Array.isArray(b.payload)) return [];
      const p = b.payload as Record<string, unknown>;
      const payload = p.office_google_v === 1 ? p : sanitizeGoogle(p, id);
      if (!payload) return [];
      return normalizeClaudeCode({ ...b, payload }, receivedAt).map((e) => {
        const surface = ['app', 'cli', 'ide'].includes(String(payload.surface)) ? payload.surface as 'app' | 'cli' | 'ide' : undefined;
        return { ...e, provider: id, ...(surface ? { surface, ...(!e.agentId ? { agentRole: `Antigravity ${surface === 'app' ? 'App' : surface.toUpperCase()}` } : {}) } : {}) };
      });
    },
  };
}
export const antigravityAdapter = googleAdapter('antigravity', 'Google Antigravity');
export const geminiAdapter = googleAdapter('gemini-cli', 'Gemini CLI');
