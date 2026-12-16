import type { ProviderStore, ApiProfile } from '../providers/store.ts';
import { freshLiveSettings, LIVE_MODELS, type LiveSettings } from '../../shared/live.ts';

const voiceId = /^[A-Za-z0-9_-]{1,128}$/;
export function validVoice(v: unknown): v is string { return typeof v === 'string' && voiceId.test(v); }
export function readLiveSettings(store: ProviderStore): LiveSettings {
  return { ...freshLiveSettings(), conversationMode: 'agent', ...store.read().live };
}
export function googleProfile(store: ProviderStore, id: string | null): ApiProfile {
  const p = store.read().profiles.find((v) => v.id === id);
  // Live keys must never be forwarded to a configurable endpoint.
  if (!p || p.kind !== 'gemini' || p.baseUrl !== 'https://generativelanguage.googleapis.com/v1beta') throw new Error('google_profile_required');
  return p;
}
export function updateLiveSettings(store: ProviderStore, raw: unknown): LiveSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid_settings');
  const r = raw as Record<string, unknown>;
  const s = store.read();
  const next = readLiveSettings(store);
  if (r.conversationMode !== undefined) {
    if (r.conversationMode !== 'agent' && r.conversationMode !== 'observer') throw new Error('invalid_mode');
    next.conversationMode = r.conversationMode;
  }
  if (r.profileId !== undefined) {
    if (r.profileId !== null) googleProfile(store, r.profileId as string);
    next.profileId = r.profileId as string | null;
  }
  if (r.model !== undefined) {
    if (!(LIVE_MODELS as readonly unknown[]).includes(r.model)) throw new Error('invalid_model');
    next.model = r.model as LiveSettings['model'];
  }
  if (r.defaultVoice !== undefined) {
    if (!validVoice(r.defaultVoice)) throw new Error('invalid_voice');
    next.defaultVoice = r.defaultVoice;
  }
  if (r.agentKey !== undefined) {
    if (typeof r.agentKey !== 'string' || r.agentKey.length > 300 || !/^[\w:-]+$/.test(r.agentKey)) throw new Error('invalid_agent');
    next.agentVoices = { ...next.agentVoices };
    if (r.voice === null) delete next.agentVoices[r.agentKey];
    else {
      if (!validVoice(r.voice)) throw new Error('invalid_voice');
      if (!(r.agentKey in next.agentVoices) && Object.keys(next.agentVoices).length >= 500) throw new Error('too_many_preferences');
      next.agentVoices[r.agentKey] = r.voice;
    }
  }
  s.live = next;
  store.write(s);
  return next;
}
