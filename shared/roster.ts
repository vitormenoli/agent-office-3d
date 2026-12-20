/**
 * CrewRoster: the fixed crew of the office (crew file), always present at fixed desks.
 *
 * Each crew member is published as an AgentSnapshot of kind 'crew' whose state is derived ONLY
 * from the real subagent instances of that agent type seen by the OfficeEngine:
 *
 *   waiting > working > error > unknown > done   (most urgent instance wins)
 *   no running instance                     -> 'done' for `doneHoldMs` after a normal finish
 *                                              (SubagentStop), otherwise 'available'
 *
 * 'available' means "no instance of this agent is running": a fact, not a simulation.
 * The roster never invents events; it only observes engine changes and the clock.
 * No Node.js or DOM APIs (shared by the service and the tests).
 */
import type { CrewMember, CrewStatus } from './crew.ts';
import type { ActivityEntry, AgentSnapshot, AgentState } from './protocol.ts';

export interface RosterOptions {
  /** How long a member stays 'done' after an instance finished normally. */
  doneHoldMs: number;
  maxRecent: number;
  deskCount: number;
}

export const DEFAULT_ROSTER_OPTIONS: RosterOptions = {
  doneHoldMs: 3 * 60_000,
  maxRecent: 25,
  deskCount: 10,
};

export type RosterChange =
  | { type: 'agent.upsert'; agent: AgentSnapshot }
  | { type: 'agent.remove'; key: string }
  | { type: 'activity'; entry: ActivityEntry };

/** Most urgent first. */
const PRIORITY: readonly AgentState[] = ['waiting', 'working', 'error', 'unknown', 'done'];
const INTERRUPT_REASONS = new Set(['interrupt', 'parent.interrupt']);
/** Instance states in which a recorded end still holds (anything else means it runs again). */
const STOPPED_STATES = new Set<AgentState>(['done', 'disconnected', 'available']);

export const crewKey = (id: string): string => `crew:${id}`;

interface InstanceView {
  state: AgentState;
  stateSince: number;
  stateReason?: string;
  currentTool?: string;
  currentTask?: string;
  projectName?: string;
  lastEventAt: number;
  toolCount: number;
  errorCount: number;
  toolErrorUntil?: number;
  /** An end (finish or interruption) was already counted for this instance. */
  ended: boolean;
}

interface Member {
  agent: AgentSnapshot;
  status: CrewStatus;
  instances: Map<string, InstanceView>;
  /**
   * When an instance last finished normally. Drives the 'done' hold on its own, so a later
   * interruption (shown in status.lastEnded) never erases a finish still within the hold.
   */
  lastCompletedAt?: number;
}

export class CrewRoster {
  readonly options: RosterOptions;
  private members = new Map<string, Member>();

  constructor(
    crew: ReadonlyMap<string, CrewMember>,
    private readonly emit: (change: RosterChange) => void,
    private readonly now: () => number,
    options: Partial<RosterOptions> = {},
  ) {
    this.options = { ...DEFAULT_ROSTER_OPTIONS, ...options };
    const t = now();
    let desk = 0;
    for (const [id, m] of crew) {
      if (desk >= this.options.deskCount) break;
      const status: CrewStatus = { id, title: m.title, instances: 0, tasksCompleted: 0 };
      const agent: AgentSnapshot = {
        key: crewKey(id),
        provider: 'claude-code',
        kind: 'crew',
        sessionId: crewKey(id),
        shortId: id,
        name: m.name ?? id,
        role: m.role ?? id,
        color: m.color ?? '#77DD77',
        look: m.look,
        deskIndex: desk++,
        state: 'available',
        stateSince: t,
        stateReason: 'crew.idle',
        createdAt: t,
        lastEventAt: 0,
        toolCount: 0,
        errorCount: 0,
        recent: [],
        simulated: false,
        crew: status,
      };
      this.members.set(id, { agent, status, instances: new Map() });
    }
  }

  get size(): number {
    return this.members.size;
  }

  agents(): AgentSnapshot[] {
    return [...this.members.values()].map((m) => this.clone(m));
  }

  get(key: string): AgentSnapshot | undefined {
    for (const m of this.members.values()) if (m.agent.key === key) return this.clone(m);
    return undefined;
  }

  /** Feed every engine change. Only subagent instances of crew members (and their activity) matter. */
  observe(change: RosterChange): void {
    if (change.type === 'activity') {
      const m = change.entry.crewId ? this.members.get(change.entry.crewId) : undefined;
      if (!m) return;
      m.agent.recent.unshift(change.entry);
      if (m.agent.recent.length > this.options.maxRecent) m.agent.recent.length = this.options.maxRecent;
      m.agent.lastEventAt = Math.max(m.agent.lastEventAt, change.entry.ts);
      this.publish(m);
      return;
    }
    if (change.type === 'agent.remove') {
      for (const m of this.members.values()) {
        const inst = m.instances.get(change.key);
        if (!inst) continue;
        const now = this.now();
        // Removed while still running (e.g. abandoned session): it ended without a finish.
        if (!inst.ended && inst.state !== 'done') this.recordEnd(m, inst, 'interrupted', now);
        m.instances.delete(change.key);
        this.recompute(m, now);
        this.publish(m);
        return;
      }
      return;
    }
    const a = change.agent;
    if (a.kind !== 'subagent' || !a.crewId) return;
    const m = this.members.get(a.crewId);
    if (!m) return;
    const prev = m.instances.get(a.key);
    const inst: InstanceView = {
      state: a.state,
      stateSince: a.stateSince,
      stateReason: a.stateReason,
      currentTool: a.currentTool,
      // The task title survives the end of the instance (shown as "last task").
      currentTask: a.currentTask ?? prev?.currentTask,
      projectName: a.projectName,
      lastEventAt: a.lastEventAt,
      toolCount: a.toolCount,
      errorCount: a.errorCount,
      toolErrorUntil: a.toolErrorUntil,
      // An end is recorded once, but a later real event can reactivate the same instance:
      // then its next finish (or interruption) is a new one.
      ended: (prev?.ended ?? false) && STOPPED_STATES.has(a.state),
    };
    // Counters keep growing after the instance is gone.
    m.agent.toolCount += Math.max(0, a.toolCount - (prev?.toolCount ?? 0));
    m.agent.errorCount += Math.max(0, a.errorCount - (prev?.errorCount ?? 0));
    if (a.lastError) m.agent.lastError = { ...a.lastError };
    m.agent.lastEventAt = Math.max(m.agent.lastEventAt, a.lastEventAt);
    m.agent.provider = a.provider;
    m.instances.set(a.key, inst);

    if (!inst.ended) {
      if (a.state === 'done') {
        this.recordEnd(m, inst, a.stateReason && INTERRUPT_REASONS.has(a.stateReason) ? 'interrupted' : 'completed', a.stateSince);
      } else if (a.state === 'disconnected') {
        // Session ended while the instance was still running.
        this.recordEnd(m, inst, 'interrupted', a.stateSince);
      }
    }
    this.recompute(m, Math.max(this.now(), a.stateSince));
    this.publish(m);
  }

  /** Time-based transitions (the 'done' hold and the tool-error badge expire). */
  tick(now: number = this.now()): boolean {
    let any = false;
    for (const m of this.members.values()) {
      if (this.recompute(m, now)) {
        this.publish(m);
        any = true;
      }
    }
    return any;
  }

  reset(): void {
    const t = this.now();
    for (const m of this.members.values()) {
      m.instances.clear();
      m.lastCompletedAt = undefined;
      Object.assign(m.status, { instances: 0, tasksCompleted: 0, lastEnded: undefined });
      Object.assign(m.agent, {
        state: 'available',
        stateSince: t,
        stateReason: 'crew.idle',
        currentTool: undefined,
        currentTask: undefined,
        projectName: undefined,
        lastEventAt: 0,
        toolCount: 0,
        errorCount: 0,
        toolErrorUntil: undefined,
        lastError: undefined,
        recent: [],
      });
      this.publish(m);
    }
  }

  /* ------------------------------------------------------------------------ */

  private recordEnd(m: Member, inst: InstanceView, outcome: 'completed' | 'interrupted', ts: number): void {
    inst.ended = true;
    if (outcome === 'completed') {
      m.status.tasksCompleted += 1;
      m.lastCompletedAt = Math.max(m.lastCompletedAt ?? ts, ts);
    }
    if (!m.status.lastEnded || ts >= m.status.lastEnded.ts) m.status.lastEnded = { ts, task: inst.currentTask, outcome };
  }

  /** Derive the member's state from its instances. Returns true when something visible changed. */
  private recompute(m: Member, now: number): boolean {
    const a = m.agent;
    const active = [...m.instances.values()].filter((i) => i.state !== 'disconnected');
    let lead: InstanceView | undefined;
    for (const i of active) {
      if (i.state === 'done') continue;
      if (!lead) {
        lead = i;
        continue;
      }
      const d = PRIORITY.indexOf(i.state) - PRIORITY.indexOf(lead.state);
      if (d < 0 || (d === 0 && i.lastEventAt > lead.lastEventAt)) lead = i;
    }
    const running = active.filter((i) => i.state !== 'done').length;

    let state: AgentState;
    let reason: string;
    let since: number;
    const completedAt = m.lastCompletedAt;
    if (lead) {
      // An active instance always wins (most urgent first).
      state = lead.state;
      reason = lead.stateReason ?? 'instance';
      since = lead.stateSince;
    } else if (completedAt !== undefined && now - completedAt < this.options.doneHoldMs) {
      // No active instance, but a normal finish within the hold (interruptions never count).
      state = 'done';
      reason = 'crew.finished';
      since = completedAt;
    } else {
      state = 'available';
      reason = 'crew.idle';
      since = now;
    }

    const toolErrorUntil = active.reduce<number | undefined>(
      (max, i) => (i.toolErrorUntil !== undefined && i.toolErrorUntil > now && (max === undefined || i.toolErrorUntil > max) ? i.toolErrorUntil : max),
      undefined,
    );
    const tool = lead?.currentTool;
    const task = lead?.currentTask;
    const project = lead?.projectName ?? a.projectName;
    const changed =
      a.state !== state ||
      a.stateReason !== reason ||
      a.currentTool !== tool ||
      a.currentTask !== task ||
      a.projectName !== project ||
      a.toolErrorUntil !== toolErrorUntil ||
      m.status.instances !== running;
    if (a.state !== state) a.stateSince = since;
    a.state = state;
    a.stateReason = reason;
    a.currentTool = tool;
    a.currentTask = task;
    a.projectName = project;
    a.toolErrorUntil = toolErrorUntil;
    m.status.instances = running;
    return changed;
  }

  private publish(m: Member): void {
    this.emit({ type: 'agent.upsert', agent: this.clone(m) });
  }

  private clone(m: Member): AgentSnapshot {
    const s = m.status;
    return {
      ...m.agent,
      recent: [...m.agent.recent],
      lastError: m.agent.lastError ? { ...m.agent.lastError } : undefined,
      crew: { ...s, lastEnded: s.lastEnded ? { ...s.lastEnded } : undefined },
    };
  }
}
