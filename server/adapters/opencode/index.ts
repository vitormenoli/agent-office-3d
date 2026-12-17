import type { ProviderAdapter } from '../types.ts';
import { normalizeOpencode } from './normalize.ts';

export { OPENCODE_EVENT_MAP, OPENCODE_PERMISSION_REPLIES, normalizeOpencode } from './normalize.ts';

/** OpenCode adapter: events posted by the Agent Office plugin in integrations/opencode. */
export const opencodeAdapter: ProviderAdapter = {
  id: 'opencode',
  displayName: 'OpenCode',
  implemented: true,
  normalize: normalizeOpencode,
};
