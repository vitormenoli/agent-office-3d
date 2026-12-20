/** Pure helpers that organise agents for the sidebar (project → session → main + subagents). */
import type { ActivityEntry, AgentSnapshot } from '../../shared/protocol.ts';
import { matchesFilters, type Filters } from '../state/store.ts';

export interface SessionGroup {
  sessionId: string;
  /** Main agent of the session (may be missing if only subagents are known). */
  main?: AgentSnapshot;
  subagents: AgentSnapshot[];
}

export interface ProjectGroup {
  /** Project display name, or null when unknown. */
  project: string | null;
  sessions: SessionGroup[];
  agentCount: number;
}

const byName = (a: AgentSnapshot, b: AgentSnapshot) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
const byCreated = (a: AgentSnapshot, b: AgentSnapshot) => a.createdAt - b.createdAt || a.key.localeCompare(b.key);

export function groupAgents(agents: AgentSnapshot[], filters: Filters): ProjectGroup[] {
  const projects = new Map<string, Map<string, SessionGroup>>();
  for (const a of agents) {
    if (!matchesFilters(a, filters)) continue;
    const pk = a.projectName ?? '';
    let sessions = projects.get(pk);
    if (!sessions) projects.set(pk, (sessions = new Map()));
    let g = sessions.get(a.sessionId);
    if (!g) sessions.set(a.sessionId, (g = { sessionId: a.sessionId, subagents: [] }));
    if (a.kind === 'main') g.main = a;
    else g.subagents.push(a);
  }
  const out: ProjectGroup[] = [];
  for (const [pk, sessions] of projects) {
    const list = [...sessions.values()];
    for (const s of list) s.subagents.sort(byCreated);
    list.sort((x, y) => {
      if (x.main && y.main) return byName(x.main, y.main);
      if (x.main) return -1;
      if (y.main) return 1;
      return x.sessionId.localeCompare(y.sessionId);
    });
    out.push({
      project: pk || null,
      sessions: list,
      agentCount: list.reduce((n, s) => n + (s.main ? 1 : 0) + s.subagents.length, 0),
    });
  }
  // Named projects alphabetically, unknown project last.
  out.sort((a, b) => (a.project === null ? 1 : b.project === null ? -1 : a.project.localeCompare(b.project)));
  return out;
}

export interface FilterOption {
  value: string;
  label: string;
}

/**
 * Options for the project/session selects, built from the agents present (plus the active filter value).
 * Crew members are not sessions (the filters never hide them) and are left out. `mainName`, when given,
 * replaces the generated name of main sessions (crew mode: "Main session").
 */
export function filterOptions(
  agents: AgentSnapshot[],
  filters: Filters,
  mainName?: string,
): { projects: FilterOption[]; sessions: FilterOption[] } {
  const projects = new Set<string>();
  const sessions = new Map<string, string>();
  for (const a of agents) {
    if (a.kind === 'crew') continue;
    if (a.projectName) projects.add(a.projectName);
    if (filters.project && a.projectName !== filters.project) continue;
    if (a.kind === 'main') sessions.set(a.sessionId, `${mainName ?? a.name} · ${a.shortId}`);
    else if (!sessions.has(a.sessionId)) sessions.set(a.sessionId, a.sessionId.slice(0, 8));
  }
  if (filters.project) projects.add(filters.project);
  if (filters.session && !sessions.has(filters.session)) sessions.set(filters.session, filters.session.slice(0, 8));
  return {
    projects: [...projects].sort((a, b) => a.localeCompare(b)).map((p) => ({ value: p, label: p })),
    sessions: [...sessions.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label })),
  };
}

export function activityMatches(entry: ActivityEntry, filters: Filters): boolean {
  if (filters.project && entry.projectName !== filters.project) return false;
  if (filters.session && entry.sessionId !== filters.session) return false;
  return true;
}
