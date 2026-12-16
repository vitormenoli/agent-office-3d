/** Live voice is independent of text chat and never writes to a harness session. */
export const LIVE_MODELS = ['gemini-4-live', 'gemini-3.8-live'] as const;
export type LiveModel = typeof LIVE_MODELS[number];
export interface LiveSettings {
  conversationMode?: 'agent' | 'observer';
  profileId: string | null;
  model: LiveModel;
  defaultVoice: string;
  agentVoices: Record<string, string>;
}
export interface LiveVoice { id: string; name: string; description?: string }
export interface LiveInfo {
  enabled: boolean;
  token?: string;
  settings: LiveSettings;
  profiles: { id: string; name: string; available: boolean }[];
}
export type LiveState = 'connecting' | 'listening' | 'thinking' | 'speaking' | 'reconnecting' | 'muted';
export interface VoiceFailureDetails {
  stage: 'live' | 'speech';
  model: string;
  httpStatus: number;
  limit?: 'requests_per_minute' | 'tokens_per_minute' | 'daily' | 'concurrency';
  retryAfterMs?: number;
}
export type LiveServerMessage =
  | { type: 'routing'; event: 'input' | 'call' | 'canceled' | 'output_end' | 'recovery'; characters?: number; finished?: boolean }
  | { type: 'timing'; stage: 'ready' | 'submitted' | 'first_text' | 'completed'; elapsedMs: number; reused?: boolean }
  | { type: 'state'; state: LiveState }
  | { type: 'context'; available: boolean; updatedAt: number }
  | { type: 'interrupted' }
  | { type: 'turnComplete' }
  | { type: 'audioComplete' }
  | { type: 'answer'; text: string }
  | { type: 'error'; code: string; recoverable?: boolean; details?: VoiceFailureDetails };
export const freshLiveSettings = (): LiveSettings => ({ profileId: null, model: 'gemini-4-live', defaultVoice: 'Kore', agentVoices: {} });
