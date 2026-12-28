/**
 * Global UI store (zustand). Single contract between:
 *  - data sources (src/data/*): write agents/activity/connection
 *  - the 3D office (src/office/*): reads agents, settings, selection, camera commands
 *  - the app shell (src/app/*): reads everything, dispatches UI actions
 */
import { create } from 'zustand';
import { DEFAULT_THEME, isThemeId, type ThemeId } from '../office/themes.ts';
import { floorOf, storeyOf, storeys } from './floors.ts';
import { canChatWith } from '../../shared/chat.ts';
import type { ActivityEntry, AgentSnapshot, OfficeSnapshot, ProviderId } from '../../shared/protocol.ts';

export type DataMode = 'live' | 'demo';
export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'offline';
export type Quality = 'low' | 'medium' | 'high';
export type Locale = 'en' | 'pt-BR';

export interface ConnectionInfo {
  mode: DataMode;
  status: ConnectionStatus;
  /** Epoch ms of the last message received from the data source. */
  lastMessageAt?: number;
  /** Epoch ms of the next reconnect attempt (live mode). */
  nextRetryAt?: number;
  attempts: number;
  serverVersion?: string;
  providers: ProviderId[];
  /** Company floors from the service (config.json `companies`); empty: one office. */
  floors: string[];
}

export interface Settings {
  quality: Quality;
  animations: boolean;
  /** Global animation speed multiplier (0.5 .. 2). */
  animationSpeed: number;
  showLabels: boolean;
  autoRotate: boolean;
  locale: Locale;
  sidebarOpen: boolean;
  /** Look of the office (same layout in all of them). */
  theme: ThemeId;
  /** Closed building with every floor stacked, instead of the open diorama. */
  building: boolean;
  /** Walking around: the camera follows behind the player instead of looking through its eyes. */
  thirdPerson: boolean;
}

/** Where a first-person teleport goes: a storey (0 = ground floor) or the grounds. */
export type TeleportTarget = number | 'outside';

export interface Filters {
  project: string | null;
  session: string | null;
}

export type CameraCommandType =
  | 'reset'
  | 'zoomIn'
  | 'zoomOut'
  | 'rotateLeft'
  | 'rotateRight'
  | 'panLeft'
  | 'panRight'
  | 'panUp'
  | 'panDown'
  /** Smoothly frame one agent (requires `key`) without enabling follow mode. */
  | 'focus';

export interface CameraCommand {
  type: CameraCommandType;
  /** Target agent key (only for 'focus'). */
  key?: string;
  /** Increments on every command so identical consecutive commands still trigger. */
  nonce: number;
}

/**
 * How the office is viewed:
 *  - overview:    the isometric diorama (default)
 *  - firstPerson: walking around as "VOCÊ" (WASD + mouse)
 *  - agentView:   looking through an agent's eyes at its monitor (`viewAgentKey`)
 */
export type ViewMode = 'overview' | 'firstPerson' | 'agentView';

/** One line of an agent side chat (see src/data/chat.ts). */
export interface ChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  ts: number;
  /** Agent reply still streaming ("typing"). */
  pending?: boolean;
  /** i18n key of an error shown instead of / after the text. */
  error?: string;
  /** Reply simulated by demo mode (not a real agent). */
  demo?: boolean;
}

export interface OfficeStore {
  connection: ConnectionInfo;
  agents: Record<string, AgentSnapshot>;
  activity: ActivityEntry[];
  selectedKey: string | null;
  followKey: string | null;
  hoveredKey: string | null;
  filters: Filters;
  /** Floor chosen in the floor bar (company name or OTHER_FLOOR); null: not chosen yet. */
  floor: string | null;
  /** Building view: the camera shows the whole building, not one floor of it. */
  wholeBuilding: boolean;
  /** Building view: the player walks outside, on the grounds. */
  playerOutside: boolean;
  /** Last teleport asked for in first person (building view). */
  teleport: { to: TeleportTarget; nonce: number } | null;
  settings: Settings;
  cameraCommand: CameraCommand | null;
  viewMode: ViewMode;
  /** Agent whose eyes the camera uses in 'agentView'. */
  viewAgentKey: string | null;
  /** Agent close enough to the player to interact with (first person), or null. */
  nearbyKey: string | null;
  /** True while the first-person view captures the mouse (pointer lock). */
  pointerLocked: boolean;
  /** Side chats per agent key (kept for the browser session only, never persisted). */
  chats: Record<string, ChatMessage[]>;
  /** Agent whose chat panel is open. */
  chatKey: string | null;
  /** Provider ids with a working chat adapter on the connected service (from GET /api/chat). */
  chatProviders: string[];

  // data source actions
  setConnection: (patch: Partial<ConnectionInfo>) => void;
  applySnapshot: (snapshot: OfficeSnapshot) => void;
  setChatProviders: (providers: string[]) => void;
  upsertAgent: (agent: AgentSnapshot) => void;
  removeAgent: (key: string) => void;
  pushActivity: (entry: ActivityEntry) => void;
  clearAll: () => void;

  // UI actions
  select: (key: string | null) => void;
  /** Show a floor (in the building view, opens the building on it). */
  setFloor: (floor: string | null) => void;
  /** The player walked onto a floor: the overview framing does not change. */
  visitFloor: (floor: string, outside: boolean) => void;
  setWholeBuilding: (whole: boolean) => void;
  teleportTo: (to: TeleportTarget) => void;
  follow: (key: string | null) => void;
  hover: (key: string | null) => void;
  setFilters: (patch: Partial<Filters>) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  camera: (type: CameraCommandType) => void;
  /** Frame an agent once with the camera (no follow). */
  focus: (key: string) => void;
  /** Switch between overview / first person / agent view. */
  setView: (mode: ViewMode, agentKey?: string | null) => void;
  setNearby: (key: string | null) => void;
  setPointerLocked: (locked: boolean) => void;
  openChat: (key: string) => void;
  closeChat: () => void;
  pushChat: (key: string, msg: ChatMessage) => void;
  patchChat: (key: string, id: string, patch: Partial<ChatMessage>) => void;
}

const MAX_ACTIVITY = 300;
const SETTINGS_KEY = 'agent-office-3d:settings:v1';

function detectLocale(): Locale {
  try {
    const lang = (navigator.languages?.[0] ?? navigator.language ?? 'en').toLowerCase();
    return lang.startsWith('pt') ? 'pt-BR' : 'en';
  } catch {
    return 'en';
  }
}

function defaultQuality(): Quality {
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    return coarse ? 'low' : 'high';
  } catch {
    return 'medium';
  }
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'high',
  animations: true,
  animationSpeed: 1,
  showLabels: true,
  autoRotate: false,
  locale: 'en',
  sidebarOpen: true,
  theme: DEFAULT_THEME,
  building: false,
  thirdPerson: false,
};

function loadSettings(): Settings {
  const base: Settings = { ...DEFAULT_SETTINGS, quality: defaultQuality(), locale: detectLocale() };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return base;
    return sanitizeSettings(JSON.parse(raw), base);
  } catch {
    return base;
  }
}

const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];
const LOCALES: readonly Locale[] = ['en', 'pt-BR'];

/** Accept only well-typed values from storage; anything else falls back to the defaults. */
export function sanitizeSettings(raw: unknown, base: Settings): Settings {
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const speed = typeof r.animationSpeed === 'number' && Number.isFinite(r.animationSpeed) ? Math.min(2, Math.max(0.5, r.animationSpeed)) : base.animationSpeed;
  return {
    quality: QUALITIES.includes(r.quality as Quality) ? (r.quality as Quality) : base.quality,
    animations: bool(r.animations, base.animations),
    animationSpeed: speed,
    showLabels: bool(r.showLabels, base.showLabels),
    autoRotate: bool(r.autoRotate, base.autoRotate),
    locale: LOCALES.includes(r.locale as Locale) ? (r.locale as Locale) : base.locale,
    sidebarOpen: bool(r.sidebarOpen, base.sidebarOpen),
    theme: isThemeId(r.theme) ? r.theme : base.theme,
    building: bool(r.building, base.building),
    thirdPerson: bool(r.thirdPerson, base.thirdPerson),
  };
}

function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // storage unavailable (private mode) — ignore
  }
}

export const useOfficeStore = create<OfficeStore>()((set, get) => ({
  connection: { mode: 'demo', status: 'idle', attempts: 0, providers: [], floors: [] },
  floor: null,
  wholeBuilding: true,
  playerOutside: false,
  teleport: null,
  agents: {},
  activity: [],
  selectedKey: null,
  followKey: null,
  hoveredKey: null,
  filters: { project: null, session: null },
  settings: typeof window === 'undefined' ? DEFAULT_SETTINGS : loadSettings(),
  cameraCommand: null,
  viewMode: 'overview',
  viewAgentKey: null,
  nearbyKey: null,
  pointerLocked: false,
  chats: {},
  chatKey: null,
  chatProviders: [],

  setConnection: (patch) => set((s) => ({ connection: { ...s.connection, ...patch } })),

  setChatProviders: (providers) =>
    set(() => {
      const next = [...new Set(providers.filter((p) => typeof p === 'string'))];
      const prev = get().chatProviders;
      if (next.length === prev.length && next.every((p, i) => p === prev[i])) return {};
      return { chatProviders: next };
    }),

  applySnapshot: (snapshot) =>
    set(() => {
      const agents: Record<string, AgentSnapshot> = {};
      for (const a of snapshot.agents) agents[a.key] = a;
      const { selectedKey, followKey, viewAgentKey, viewMode, nearbyKey } = get();
      const viewGone = !!viewAgentKey && !agents[viewAgentKey];
      return {
        agents,
        activity: snapshot.activity.slice(0, MAX_ACTIVITY),
        selectedKey: selectedKey && agents[selectedKey] ? selectedKey : null,
        followKey: followKey && agents[followKey] ? followKey : null,
        nearbyKey: nearbyKey && agents[nearbyKey] ? nearbyKey : null,
        chatKey: get().chatKey && agents[get().chatKey as string] ? get().chatKey : null,
        ...(viewGone ? { viewAgentKey: null, viewMode: viewMode === 'agentView' ? ('firstPerson' as const) : viewMode } : {}),
      };
    }),

  upsertAgent: (agent) => set((s) => ({ agents: { ...s.agents, [agent.key]: agent } })),

  removeAgent: (key) =>
    set((s) => {
      if (!s.agents[key]) return {};
      const agents = { ...s.agents };
      delete agents[key];
      return {
        agents,
        selectedKey: s.selectedKey === key ? null : s.selectedKey,
        followKey: s.followKey === key ? null : s.followKey,
        hoveredKey: s.hoveredKey === key ? null : s.hoveredKey,
        nearbyKey: s.nearbyKey === key ? null : s.nearbyKey,
        chatKey: s.chatKey === key ? null : s.chatKey,
        ...(s.viewAgentKey === key ? { viewAgentKey: null, viewMode: s.viewMode === 'agentView' ? ('firstPerson' as const) : s.viewMode } : {}),
      };
    }),

  pushActivity: (entry) =>
    set((s) => {
      if (s.activity.length && s.activity[0].id === entry.id) return {};
      const activity = [entry, ...s.activity];
      if (activity.length > MAX_ACTIVITY) activity.length = MAX_ACTIVITY;
      return { activity };
    }),

  // Filters refer to projects/sessions of the previous source, so they are reset too.
  clearAll: () =>
    set((s) => ({
      agents: {},
      activity: [],
      selectedKey: null,
      followKey: null,
      hoveredKey: null,
      nearbyKey: null,
      viewAgentKey: null,
      chatKey: null,
      chats: {},
      chatProviders: [],
      viewMode: s.viewMode === 'agentView' ? 'firstPerson' : s.viewMode,
      filters: { project: null, session: null },
      connection: { ...s.connection, floors: [] },
    })),

  // Picking an agent on another floor (e.g. in the sidebar) goes to its floor.
  select: (key) =>
    set((s) => {
      const a = key ? s.agents[key] : undefined;
      if (!a) return { selectedKey: key };
      const companies = s.connection.floors;
      if (s.settings.building) return { selectedKey: key, floor: storeyOf(a, companies, storeys(companies, Object.values(s.agents))), wholeBuilding: false };
      return { selectedKey: key, ...(companies.length > 0 ? { floor: floorOf(a) } : {}) };
    }),
  setFloor: (floor) => set({ floor, wholeBuilding: false }),
  visitFloor: (floor, outside) => set((s) => (s.floor === floor && s.playerOutside === outside ? s : { floor, playerOutside: outside })),
  setWholeBuilding: (whole) => set((s) => (s.wholeBuilding === whole ? s : { wholeBuilding: whole })),
  teleportTo: (to) => set((s) => ({ teleport: { to, nonce: (s.teleport?.nonce ?? 0) + 1 } })),
  follow: (key) => set({ followKey: key }),
  hover: (key) => set({ hoveredKey: key }),
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  updateSettings: (patch) =>
    set((s) => {
      const settings = { ...s.settings, ...patch };
      saveSettings(settings);
      // the building opens on its outside
      return { settings, ...(settings.building && !s.settings.building ? { wholeBuilding: true } : {}) };
    }),
  camera: (type) => set((s) => ({ cameraCommand: { type, nonce: (s.cameraCommand?.nonce ?? 0) + 1 } })),
  focus: (key) => set((s) => ({ cameraCommand: { type: 'focus', key, nonce: (s.cameraCommand?.nonce ?? 0) + 1 } })),
  setView: (mode, agentKey = null) =>
    set((s) => {
      if (mode === 'agentView' && (!agentKey || !s.agents[agentKey])) return {};
      return {
        viewMode: mode,
        viewAgentKey: mode === 'agentView' ? agentKey : null,
        nearbyKey: mode === 'overview' ? null : s.nearbyKey,
        // Following / selection belong to the overview camera.
        followKey: mode === 'overview' ? s.followKey : null,
      };
    }),
  setNearby: (key) => set((s) => (s.nearbyKey === key ? {} : { nearbyKey: key })),
  setPointerLocked: (locked) => set((s) => (s.pointerLocked === locked ? {} : { pointerLocked: locked })),
  openChat: (key) =>
    set((s) => {
      const agent = s.agents[key];
      if (!agent || !canChatWith(agent, s.connection.mode, s.chatProviders)) return {};
      return { chatKey: key };
    }),
  closeChat: () => set({ chatKey: null }),
  pushChat: (key, msg) =>
    set((s) => {
      const list = [...(s.chats[key] ?? []), msg];
      if (list.length > 60) list.splice(0, list.length - 60);
      return { chats: { ...s.chats, [key]: list } };
    }),
  patchChat: (key, id, patch) =>
    set((s) => {
      const list = s.chats[key];
      if (!list) return {};
      return { chats: { ...s.chats, [key]: list.map((m) => (m.id === id ? { ...m, ...patch } : m)) } };
    }),
}));

/** True when an agent passes the current project/session filters. */
export function matchesFilters(agent: AgentSnapshot, filters: Filters): boolean {
  if (filters.project && agent.projectName !== filters.project) return false;
  if (filters.session && agent.sessionId !== filters.session) return false;
  return true;
}
