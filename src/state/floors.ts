/** Floors by folder (config.json `companies`): pure helpers for the floor bar and the scene. */
import type { AgentSnapshot } from '../../shared/protocol.ts';

/** The floor of sessions whose folder belongs to no company. Never a company name (those are not empty). */
export const OTHER_FLOOR = '';

/** Floor on screen: the chosen one while it exists, else the first; null when there are no floors. */
export function currentFloor(floors: readonly string[], chosen: string | null): string | null {
  if (floors.length === 0) return null;
  return chosen !== null && (chosen === OTHER_FLOOR || floors.includes(chosen)) ? chosen : floors[0];
}

export function floorOf(agent: Pick<AgentSnapshot, 'company'>): string {
  return agent.company ?? OTHER_FLOOR;
}

/** True when the agent is on the floor on screen (always, with no floors). */
export function onFloor(agent: Pick<AgentSnapshot, 'company'>, floor: string | null): boolean {
  return floor === null || floorOf(agent) === floor;
}

/** Connected agents on a floor, and how many of them wait for the user. */
export function floorTally(
  agents: readonly AgentSnapshot[],
  floor: string,
  of: (agent: AgentSnapshot) => string = floorOf,
): { agents: number; waiting: number } {
  let n = 0;
  let waiting = 0;
  for (const a of agents) {
    if (a.state === 'disconnected' || of(a) !== floor) continue;
    n += 1;
    if (a.state === 'waiting') waiting += 1;
  }
  return { agents: n, waiting };
}

/* --------------------------- building view (storeys) --------------------------- */

/** The building always has a few storeys, so there is something to climb with a single project. */
export const MIN_STOREYS = 3;
/** Projects that get their own storey when there are no `companies`; the rest share "Other". */
export const MAX_PROJECT_STOREYS = 5;

const FREE = '\u0000free:';

/** Empty storey added to reach MIN_STOREYS. `n` counts from 1. */
export const freeStorey = (n: number): string => `${FREE}${n}`;
export const isFreeStorey = (id: string): boolean => id.startsWith(FREE);
/** Number of an empty storey, from 1. */
export const freeStoreyNumber = (id: string): number => Number(id.slice(FREE.length));

type StoreyAgent = Pick<AgentSnapshot, 'company' | 'projectName' | 'createdAt'>;

/**
 * Storeys of the building view, ground floor first: one per company, or one per project when no
 * companies are configured (oldest project first, so a new one never moves the others down).
 */
export function storeys(companies: readonly string[], agents: readonly StoreyAgent[]): string[] {
  const out: string[] = [...companies];
  if (companies.length > 0) out.push(OTHER_FLOOR);
  else {
    const since = new Map<string, number>();
    for (const a of agents) if (a.projectName) since.set(a.projectName, Math.min(since.get(a.projectName) ?? Infinity, a.createdAt));
    const names = [...since].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(([name]) => name);
    out.push(...names.slice(0, MAX_PROJECT_STOREYS));
    if (names.length > MAX_PROJECT_STOREYS || agents.some((a) => !a.projectName)) out.push(OTHER_FLOOR);
  }
  for (let n = 1; out.length < MIN_STOREYS; n++) out.push(freeStorey(n));
  return out;
}

/** Storey an agent works on (see storeys()). */
export function storeyOf(agent: StoreyAgent, companies: readonly string[], list: readonly string[]): string {
  if (companies.length > 0) return floorOf(agent);
  return agent.projectName && list.includes(agent.projectName) ? agent.projectName : OTHER_FLOOR;
}

/** Index of the storey on screen: the chosen one while it exists, else the ground floor. */
export function storeyIndex(list: readonly string[], chosen: string | null): number {
  return chosen === null ? 0 : Math.max(0, list.indexOf(chosen));
}
