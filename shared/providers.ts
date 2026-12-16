import type { LiveSettings } from './live.ts';
export type ApiProtocol = 'openai' | 'gemini' | 'anthropic';
export interface ApiKey { id: string; name: string; secret: string; exhausted: boolean }
export interface ApiProfile { id: string; name: string; kind: ApiProtocol; baseUrl: string; model: string; keys: ApiKey[] }
export interface ProviderSettings { activeId: string | null; profiles: ApiProfile[]; live?: LiveSettings; chatMode?: 'native' | 'api' }
