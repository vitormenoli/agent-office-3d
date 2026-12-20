/**
 * Crew: optional fixed identities for known subagent types.
 *
 * Maps a provider's real agent type (Claude Code: `agent_type`, the `name` in
 * .claude/agents/*.md) to a display name, a color and a character design, plus the text of
 * the office sign. Types that are not listed keep the default generated identity.
 * No Node.js or DOM APIs here: used by the service, the browser and the tests.
 */

/** Character designs available in the 3D office (see src/office/characters/look.ts). */
export const CREW_LOOKS = ['strategist', 'warrior', 'scholar', 'brawler', 'chief', 'smith'] as const;
export type CrewLook = (typeof CREW_LOOKS)[number];

/** Shirt/label color of each design unless the crew file overrides it. */
export const CREW_LOOK_COLORS: Record<CrewLook, string> = {
  strategist: '#B39DFF',
  warrior: '#FF8A8A',
  scholar: '#6EE7D8',
  brawler: '#FFB36B',
  chief: '#7FB8FF',
  smith: '#FFE07A',
};

export interface CrewMember {
  name?: string;
  look?: CrewLook;
  color?: string;
  /** Technical role, copied from the agent definition's description (never edited here). */
  role?: string;
  /** Optional friendly description shown in the UI; does not change the technical role. */
  title?: string;
}

/** Aggregate of a crew member's real instances (AgentSnapshot.crew, kind 'crew'). */
export interface CrewStatus {
  /** Real agent type (key in the crew file). */
  id: string;
  title?: string;
  /** Instances running now (not done or gone). */
  instances: number;
  /** Instances that finished with SubagentStop since the service started. */
  tasksCompleted: number;
  /** Last instance that ended: finished normally (SubagentStop) or stopped early (interrupt, session end). */
  lastEnded?: { ts: number; task?: string; outcome: 'completed' | 'interrupted' };
}

export interface Crew {
  sign?: string;
  agents: Map<string, CrewMember>;
}

/** What the UI needs to draw the sign. */
export interface OfficeBranding {
  sign?: string;
  /** One emblem per crew member. */
  colors: string[];
}

export const MAX_SIGN_LENGTH = 40;
const MAX_NAME_LENGTH = 40;
const MAX_ROLE_LENGTH = 200;
const MAX_TITLE_LENGTH = 60;
const MAX_MEMBERS = 50;
const HEX = /^#[0-9a-fA-F]{6}$/;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function text(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return s ? [...s].slice(0, max).join('') : undefined;
}

export function isCrewLook(v: unknown): v is CrewLook {
  return CREW_LOOKS.includes(v as CrewLook);
}

/** Validate untrusted crew JSON. Invalid fields are dropped; a non-object yields null. */
export function parseCrew(raw: unknown): Crew | null {
  if (!isObj(raw)) return null;
  const agents = new Map<string, CrewMember>();
  if (isObj(raw.agents)) {
    for (const [rawType, m] of Object.entries(raw.agents).slice(0, MAX_MEMBERS)) {
      const type = text(rawType, 64);
      if (!type || !isObj(m)) continue;
      const look = isCrewLook(m.look) ? m.look : undefined;
      const color = typeof m.color === 'string' && HEX.test(m.color) ? m.color : look && CREW_LOOK_COLORS[look];
      agents.set(type, { name: text(m.name, MAX_NAME_LENGTH), look, color, role: text(m.role, MAX_ROLE_LENGTH), title: text(m.title, MAX_TITLE_LENGTH) });
    }
  }
  return { sign: text(raw.sign, MAX_SIGN_LENGTH), agents };
}

export function brandingOf(crew: Crew | null | undefined): OfficeBranding | undefined {
  if (!crew) return undefined;
  return { sign: crew.sign, colors: [...crew.agents.values()].flatMap((m) => (m.color ? [m.color] : [])) };
}

/** Validate branding received by the browser. */
export function parseBranding(raw: unknown): OfficeBranding | undefined {
  if (!isObj(raw)) return undefined;
  const colors = Array.isArray(raw.colors) ? raw.colors.filter((c): c is string => typeof c === 'string' && HEX.test(c)) : [];
  return { sign: text(raw.sign, MAX_SIGN_LENGTH), colors: colors.slice(0, MAX_MEMBERS) };
}

/** Validate a crew status received by the browser. */
export function parseCrewStatus(raw: unknown): CrewStatus | undefined {
  if (!isObj(raw)) return undefined;
  const id = text(raw.id, 64);
  if (!id) return undefined;
  const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
  const ended = isObj(raw.lastEnded) && typeof raw.lastEnded.ts === 'number' && Number.isFinite(raw.lastEnded.ts)
    ? {
        ts: raw.lastEnded.ts,
        task: text(raw.lastEnded.task, 120),
        outcome: raw.lastEnded.outcome === 'completed' ? ('completed' as const) : ('interrupted' as const),
      }
    : undefined;
  return { id, title: text(raw.title, MAX_TITLE_LENGTH), instances: count(raw.instances), tasksCompleted: count(raw.tasksCompleted), lastEnded: ended };
}
