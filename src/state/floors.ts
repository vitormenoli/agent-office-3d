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
export function floorTally(agents: readonly AgentSnapshot[], floor: string): { agents: number; waiting: number } {
  let n = 0;
  let waiting = 0;
  for (const a of agents) {
    if (a.state === 'disconnected' || floorOf(a) !== floor) continue;
    n += 1;
    if (a.state === 'waiting') waiting += 1;
  }
  return { agents: n, waiting };
}
