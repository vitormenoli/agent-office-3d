import { describe, expect, it } from 'vitest';
import { OfficeEngine, DEFAULT_ENGINE_OPTIONS, basename, hashString, type EngineChange } from '../shared/engine.ts';
import { AGENT_COLORS, DESK_COUNT, type NormalizedEvent } from '../shared/protocol.ts';
import { getAdapter } from '../server/adapters/index.ts';
import { sanitizePayload } from '../integrations/claude-code/hook.mjs';
import { loadHookFixture } from './helpers/fixture.ts';

const T0 = 1_700_000_000_000;
const SID = 'sess-1';
const MAIN = `claude-code:${SID}`;

function ev(kind: NormalizedEvent['kind'], ts: number, extra: Partial<NormalizedEvent> = {}): NormalizedEvent {
  return { provider: 'claude-code', kind, ts, sessionId: SID, projectPath: '/work/demo-app', ...extra };
}

function setup(opts: Partial<typeof DEFAULT_ENGINE_OPTIONS> = {}) {
  let now = T0;
  const engine = new OfficeEngine(opts, () => now);
  const changes: EngineChange[] = [];
  engine.subscribe((c) => changes.push(c));
  return {
    engine,
    changes,
    setNow: (t: number) => {
      now = t;
    },
    main: () => engine.getAgent(MAIN)!,
  };
}

describe('OfficeEngine — main agent lifecycle', () => {
  it('creates the main agent with derived metadata', () => {
    const { engine, main } = setup();
    engine.ingest(ev('session.start', T0, { reason: 'startup', model: 'claude-x' }));
    const a = main();
    expect(a.kind).toBe('main');
    expect(a.state).toBe('available');
    expect(a.stateReason).toBe('session.start');
    expect(a.projectName).toBe('demo-app');
    expect(a.projectPath).toBe('/work/demo-app');
    expect(a.shortId).toBe('cc-sess1');
    expect(a.role).toBe('Claude Code');
    expect(a.model).toBe('claude-x');
    expect(a.deskIndex).toBe(0);
    expect(AGENT_COLORS).toContain(a.color);
    expect(a.simulated).toBe(false);
  });

  it('walks session.start -> prompt.submit -> tool.start/end -> turn.stop -> available', () => {
    const { engine, main, setNow } = setup();
    engine.ingest(ev('session.start', T0));
    engine.ingest(ev('prompt.submit', T0 + 100));
    expect(main().state).toBe('working');
    engine.ingest(ev('tool.start', T0 + 200, { toolName: 'Read', toolUseId: 't1' }));
    expect(main().currentTool).toBe('Read');
    expect(main().toolCount).toBe(1);
    engine.ingest(ev('tool.end', T0 + 300, { toolName: 'Read', toolUseId: 't1' }));
    expect(main().state).toBe('working');
    engine.ingest(ev('turn.stop', T0 + 400));
    expect(main().state).toBe('done');
    expect(main().currentTool).toBeUndefined();

    setNow(T0 + 400 + DEFAULT_ENGINE_OPTIONS.doneToAvailableMs - 1);
    expect(engine.tick()).toBe(false);
    expect(main().state).toBe('done');
    expect(engine.tick(T0 + 400 + DEFAULT_ENGINE_OPTIONS.doneToAvailableMs)).toBe(true);
    expect(main().state).toBe('available');
    expect(main().stateReason).toBe('idle');
  });

  it('does not log tool.end in the activity feed', () => {
    const { engine } = setup();
    engine.ingest(ev('tool.start', T0, { toolName: 'Read' }));
    engine.ingest(ev('tool.end', T0 + 1, { toolName: 'Read' }));
    const kinds = engine.snapshot().activity.map((a) => a.kind);
    expect(kinds).toEqual(['tool.start']);
  });

  it('turn.error is the only event producing the error state', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('turn.error', T0 + 10, { errorKind: 'rate_limit' }));
    expect(main().state).toBe('error');
    expect(main().errorCount).toBe(1);
    expect(main().lastError).toEqual({ ts: T0 + 10, kind: 'rate_limit' });
    const entry = engine.snapshot().activity[0];
    expect(entry.level).toBe('error');
    expect(entry.params).toMatchObject({ reason: 'rate_limit' });
    // A new prompt recovers.
    engine.ingest(ev('prompt.submit', T0 + 20));
    expect(main().state).toBe('working');
  });

  it('session.start with source=compact does not interrupt a running turn', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('compact', T0 + 5));
    engine.ingest(ev('session.start', T0 + 10, { reason: 'compact' }));
    expect(main().state).toBe('working');
    engine.ingest(ev('turn.stop', T0 + 20));
    engine.ingest(ev('session.start', T0 + 30, { reason: 'clear' }));
    expect(main().state).toBe('available');
  });

  it('task.created sets the current task; compact/task events never change state', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('task.created', T0 + 1, { detail: 'Refactor parser' }));
    engine.ingest(ev('task.completed', T0 + 2));
    expect(main().currentTask).toBe('Refactor parser');
    expect(main().state).toBe('working');
    expect(engine.snapshot().activity[0].level).toBe('success');
  });

  it('ignores events without a session id', () => {
    const { engine, changes } = setup();
    engine.ingest(ev('prompt.submit', T0, { sessionId: '' }));
    engine.ingest(null as unknown as NormalizedEvent);
    expect(engine.size).toBe(0);
    expect(changes).toHaveLength(0);
  });

  it('falls back to the clock for non-finite timestamps', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', Number.NaN));
    expect(main().stateSince).toBe(T0);
  });
});

describe('OfficeEngine — waiting & notifications', () => {
  it('permission.request -> waiting, tool.end resumes working', () => {
    const { engine, main } = setup();
    engine.ingest(ev('tool.start', T0, { toolName: 'Bash' }));
    engine.ingest(ev('permission.request', T0 + 1, { toolName: 'Bash' }));
    expect(main().state).toBe('waiting');
    expect(engine.snapshot().activity[0].level).toBe('warning');
    engine.ingest(ev('tool.end', T0 + 2, { toolName: 'Bash' }));
    expect(main().state).toBe('working');
    expect(main().stateReason).toBe('tool.end');
  });

  it('permission.denied releases a waiting agent', () => {
    const { engine, main } = setup();
    engine.ingest(ev('permission.request', T0));
    engine.ingest(ev('permission.denied', T0 + 1));
    expect(main().state).toBe('working');
    expect(main().stateReason).toBe('permission.denied');
  });

  it('permission.granted releases a waiting agent (without touching a non-waiting one)', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('permission.request', T0 + 1, { toolName: 'edit' }));
    expect(main().state).toBe('waiting');
    engine.ingest(ev('permission.granted', T0 + 2, { toolName: 'edit' }));
    expect(main().state).toBe('working');
    expect(main().stateReason).toBe('permission.granted');
    expect(main().errorCount).toBe(0);
    expect(engine.snapshot().activity[0]).toMatchObject({ kind: 'permission.granted', level: 'info', params: { tool: 'edit' } });
    // a granted reply for a subagent that is not waiting changes nothing
    engine.ingest(ev('permission.granted', T0 + 3, { toolName: 'edit' }));
    expect(main().state).toBe('working');
  });

  it('subagent.start adopts the task title from detail when no tool call queued it', () => {
    const { engine } = setup();
    engine.ingest(ev('session.start', T0));
    engine.ingest(ev('subagent.start', T0 + 10, { agentId: 'child-1', agentType: 'explore', detail: 'List files in directory' }));
    const child = engine.getAgent(`${MAIN}:child-1`)!;
    expect(child.currentTask).toBe('List files in directory');
    expect(child.role).toBe('explore');
    expect(child.state).toBe('working');
  });

  it('links lowercase subagent/task launcher calls (OpenCode) to the child by type, keeping the description', () => {
    const { engine } = setup();
    engine.ingest(ev('session.start', T0));
    engine.ingest(ev('prompt.submit', T0 + 1));
    engine.ingest(ev('tool.start', T0 + 2, { toolName: 'subagent', toolUseId: 'call_1', detail: 'List files in directory', subagentType: 'explore' }));
    expect(engine.getAgent(MAIN)!.currentTool).toBe('subagent');
    engine.ingest(ev('tool.end', T0 + 3, { toolName: 'subagent', toolUseId: 'call_1' }));
    engine.ingest(ev('subagent.start', T0 + 4, { agentId: 'child-2', agentType: 'explore', detail: 'ignored when a launch matched' }));
    const child = engine.getAgent(`${MAIN}:child-2`)!;
    expect(child.currentTask).toBe('List files in directory');
    expect(child.role).toBe('explore');
    expect(engine.getAgent(MAIN)!.state).toBe('working');
  });

  it('uses provider-specific role and short id for OpenCode agents', () => {
    const { engine } = setup();
    engine.ingest({ provider: 'opencode', kind: 'session.start', ts: T0, sessionId: 'ses_abc12345', projectPath: '/work/oc-app' });
    const a = engine.getAgent('opencode:ses_abc12345')!;
    expect(a.role).toBe('OpenCode');
    expect(a.shortId).toBe('oc-sesabc12');
    expect(a.projectName).toBe('oc-app');
  });

  it.each(['permission_prompt', 'elicitation_dialog', 'elicitation_url_dialog', 'agent_needs_input'])(
    'notification %s -> waiting',
    (nt) => {
      const { engine, main } = setup();
      engine.ingest(ev('prompt.submit', T0));
      engine.ingest(ev('notification', T0 + 1, { notificationType: nt }));
      expect(main().state).toBe('waiting');
      expect(main().stateReason).toBe(`notification.${nt}`);
      expect(engine.snapshot().activity[0].params).toMatchObject({ type: nt });
    },
  );

  it('idle_prompt makes a done agent available but never overrides working', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('notification', T0 + 1, { notificationType: 'idle_prompt' }));
    expect(main().state).toBe('working');
    engine.ingest(ev('turn.stop', T0 + 2));
    engine.ingest(ev('notification', T0 + 3, { notificationType: 'idle_prompt' }));
    expect(main().state).toBe('available');
    expect(main().stateReason).toBe('notification.idle_prompt');
  });

  it('unknown notification types do not change state', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('notification', T0 + 1, { notificationType: 'auth_success' }));
    engine.ingest(ev('notification', T0 + 2));
    expect(main().state).toBe('working');
    expect(engine.snapshot().activity[0].params).toMatchObject({ type: 'unknown' });
  });

  it('waiting is never turned into unknown by inactivity', () => {
    const { engine, main } = setup();
    engine.ingest(ev('permission.request', T0));
    engine.tick(T0 + DEFAULT_ENGINE_OPTIONS.staleWorkingMs * 3);
    expect(main().state).toBe('waiting');
  });
});

describe('OfficeEngine — out-of-order protection', () => {
  it('an event older than the current state is logged but does not change state', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0 + 100));
    engine.ingest(ev('turn.stop', T0 + 500));
    // Late PreToolUse delivered after Stop.
    engine.ingest(ev('tool.start', T0 + 300, { toolName: 'Grep' }));
    expect(main().state).toBe('done');
    expect(main().currentTool).toBeUndefined();
    expect(main().toolCount).toBe(1);
    expect(main().lastEventAt).toBe(T0 + 500);
    expect(engine.snapshot().activity.some((a) => a.kind === 'tool.start')).toBe(true);
  });

  it('a late permission request does not re-block a finished agent', () => {
    const { engine, main } = setup();
    engine.ingest(ev('turn.stop', T0 + 50));
    engine.ingest(ev('permission.request', T0 + 10));
    expect(main().state).toBe('done');
  });
});

describe('OfficeEngine — tool errors vs interrupts', () => {
  it('a real tool failure sets a transient badge but never the error state', () => {
    const { engine, main, changes } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.error', T0 + 10, { toolName: 'Read', errorKind: 'not_found' }));
    const a = main();
    expect(a.state).toBe('working');
    expect(a.errorCount).toBe(1);
    expect(a.lastError).toEqual({ ts: T0 + 10, tool: 'Read', kind: 'not_found' });
    expect(a.toolErrorUntil).toBe(T0 + 10 + DEFAULT_ENGINE_OPTIONS.toolErrorBadgeMs);
    expect(engine.snapshot().activity[0].level).toBe('error');

    changes.length = 0;
    expect(engine.tick(T0 + 10 + DEFAULT_ENGINE_OPTIONS.toolErrorBadgeMs)).toBe(true);
    expect(main().toolErrorUntil).toBeUndefined();
    expect(main().state).toBe('working');
    expect(changes.some((c) => c.type === 'agent.upsert')).toBe(true);
  });

  it('a tool failure while waiting brings the agent back to working', () => {
    const { engine, main } = setup();
    engine.ingest(ev('permission.request', T0));
    engine.ingest(ev('tool.error', T0 + 1, { toolName: 'Bash', errorKind: 'other' }));
    expect(main().state).toBe('working');
  });

  it('a user interrupt is not a failure and ends the turn', () => {
    const { engine, main } = setup();
    engine.ingest(ev('tool.start', T0, { toolName: 'Bash' }));
    engine.ingest(ev('tool.error', T0 + 5, { toolName: 'Bash', isInterrupt: true, errorKind: 'interrupted' }));
    const a = main();
    expect(a.errorCount).toBe(0);
    expect(a.toolErrorUntil).toBeUndefined();
    expect(a.lastError).toBeUndefined();
    expect(a.state).toBe('available');
    expect(a.stateReason).toBe('interrupt');
    expect(a.currentTool).toBeUndefined();
    const entry = engine.snapshot().activity[0];
    expect(entry.level).toBe('warning');
    expect(entry.params).toMatchObject({ reason: 'interrupt' });
  });
});

describe('OfficeEngine — inactivity', () => {
  it('stale working becomes unknown (never error) and recovers on the next event', () => {
    const { engine, main } = setup();
    engine.ingest(ev('tool.start', T0, { toolName: 'Bash' }));
    engine.tick(T0 + DEFAULT_ENGINE_OPTIONS.staleWorkingMs - 1);
    expect(main().state).toBe('working');
    engine.tick(T0 + DEFAULT_ENGINE_OPTIONS.staleWorkingMs);
    expect(main().state).toBe('unknown');
    expect(main().stateReason).toBe('inactivity');
    expect(main().errorCount).toBe(0);
    const later = T0 + DEFAULT_ENGINE_OPTIONS.staleWorkingMs + 1000;
    engine.ingest(ev('tool.end', later, { toolName: 'Bash' }));
    expect(main().state).toBe('working');
  });

  it('respects custom timing options', () => {
    const { engine, main } = setup({ staleWorkingMs: 1000 });
    engine.ingest(ev('prompt.submit', T0));
    engine.tick(T0 + 1000);
    expect(main().state).toBe('unknown');
  });
});

describe('OfficeEngine — abandoned sessions (no SessionEnd)', () => {
  const o = DEFAULT_ENGINE_OPTIONS;
  const sub = (id: string) => `${MAIN}:${id}`;

  it('defaults to 3 hours, well after staleWorkingMs', () => {
    expect(o.inactiveRemoveMs).toBe(3 * 60 * 60_000);
    expect(o.inactiveRemoveMs).toBeGreaterThan(o.staleWorkingMs);
    expect(o.inactiveRemoveMs).toBeGreaterThan(o.sessionRemoveMs);
  });

  it('a killed working session goes unknown first, then is removed with its subagents', () => {
    const { engine, main, changes } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.start', T0 + 1, { toolName: 'Agent', toolUseId: 'u1', detail: 'explore' }));
    engine.ingest(ev('subagent.start', T0 + 2, { agentId: 'a1' }));
    engine.ingest(ev('tool.start', T0 + 3, { agentId: 'a1', toolName: 'Grep' }));
    const last = T0 + 3;

    // Silence: working -> unknown (never error, never disconnected).
    engine.tick(last + o.staleWorkingMs);
    expect(main().state).toBe('unknown');
    expect(engine.getAgent(sub('a1'))!.state).toBe('unknown');

    // Still there just before the limit, in any state.
    engine.tick(last + o.inactiveRemoveMs - 1);
    expect(main()).toBeDefined();
    expect(main().state).toBe('unknown');
    expect(main().errorCount).toBe(0);

    changes.length = 0;
    expect(engine.tick(last + o.inactiveRemoveMs)).toBe(true);
    expect(engine.getAgent(MAIN)).toBeUndefined();
    expect(engine.getAgent(sub('a1'))).toBeUndefined();
    expect(engine.size).toBe(0);
    expect(changes).toContainEqual({ type: 'agent.remove', key: MAIN });
    expect(changes).toContainEqual({ type: 'agent.remove', key: sub('a1') });
    // Removed, not marked: no upsert to error/disconnected on the way out.
    expect(changes.filter((c) => c.type === 'agent.upsert')).toHaveLength(0);
  });

  it('removes idle (available) and waiting sessions too, but not active ones', () => {
    const { engine } = setup();
    engine.ingest(ev('session.start', T0, { sessionId: 'idle' }));
    engine.ingest(ev('permission.request', T0, { sessionId: 'waiting' }));
    engine.ingest(ev('session.start', T0, { sessionId: 'active' }));
    // "active" keeps producing events.
    for (let t = T0; t <= T0 + o.inactiveRemoveMs; t += 30 * 60_000) {
      engine.ingest(ev('notification', t, { sessionId: 'active', notificationType: 'idle_prompt' }));
      engine.tick(t);
    }
    engine.tick(T0 + o.inactiveRemoveMs);
    expect(engine.getAgent('claude-code:idle')).toBeUndefined();
    expect(engine.getAgent('claude-code:waiting')).toBeUndefined();
    expect(engine.getAgent('claude-code:active')).toBeDefined();
  });

  it('subagent activity keeps the parent session alive', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('subagent.start', T0 + 1, { agentId: 'bg' }));
    const late = T0 + o.inactiveRemoveMs - 1000;
    engine.ingest(ev('tool.start', late, { agentId: 'bg', toolName: 'Read' }));
    engine.tick(T0 + o.inactiveRemoveMs + 1);
    expect(main()).toBeDefined();
    expect(engine.getAgent(sub('bg'))).toBeDefined();
  });

  it('a silent orphan subagent is removed while its parent session keeps working', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('subagent.start', T0 + 1, { agentId: 'lost' })); // its SubagentStop never arrives
    engine.ingest(ev('prompt.submit', T0 + o.inactiveRemoveMs - 10));
    engine.tick(T0 + o.inactiveRemoveMs + 1);
    expect(engine.getAgent(sub('lost'))).toBeUndefined();
    expect(main()).toBeDefined();
  });

  it('a new event after removal brings the session back as a fresh agent', () => {
    const { engine, main } = setup();
    engine.ingest(ev('session.start', T0));
    engine.tick(T0 + o.inactiveRemoveMs);
    expect(engine.size).toBe(0);
    engine.ingest(ev('prompt.submit', T0 + o.inactiveRemoveMs + 5));
    expect(main().state).toBe('working');
    expect(main().deskIndex).toBe(0);
  });

  it('can be tuned or disabled with inactiveRemoveMs', () => {
    const short = setup({ inactiveRemoveMs: 1000 });
    short.engine.ingest(ev('session.start', T0));
    short.engine.tick(T0 + 999);
    expect(short.engine.size).toBe(1);
    short.engine.tick(T0 + 1000);
    expect(short.engine.size).toBe(0);

    const off = setup({ inactiveRemoveMs: 0 });
    off.engine.ingest(ev('prompt.submit', T0));
    off.engine.tick(T0 + 30 * 24 * 60 * 60_000);
    expect(off.main().state).toBe('unknown');
  });
});

describe('OfficeEngine — subagents', () => {
  function launch(engine: OfficeEngine, t: number, id: string, type: string, detail: string, toolUseId = `tu-${id}`) {
    engine.ingest(ev('tool.start', t, { toolName: 'Agent', toolUseId, subagentType: type, detail }));
    engine.ingest(ev('subagent.start', t + 1, { agentId: id, agentType: type }));
  }

  it('creates subagents linked to the Agent tool call that launched them', () => {
    const { engine } = setup();
    engine.ingest(ev('prompt.submit', T0));
    launch(engine, T0 + 10, 'agentA', 'Explore', 'Explore the auth module');
    const sub = engine.getAgent(`${MAIN}:agentA`)!;
    expect(sub.kind).toBe('subagent');
    expect(sub.parentKey).toBe(MAIN);
    expect(sub.agentId).toBe('agentA');
    expect(sub.shortId).toBe('sa-agentA');
    expect(sub.role).toBe('Explore');
    expect(sub.currentTask).toBe('Explore the auth module');
    expect(sub.state).toBe('working');
    expect(sub.projectName).toBe('demo-app');
    expect(sub.deskIndex).toBe(1);
  });

  it('matches pending launches by subagent type first, then FIFO', () => {
    const { engine } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.start', T0 + 1, { toolName: 'Agent', toolUseId: 'u1', subagentType: 'general-purpose', detail: 'first' }));
    engine.ingest(ev('tool.start', T0 + 2, { toolName: 'Agent', toolUseId: 'u2', subagentType: 'Explore', detail: 'explore' }));
    engine.ingest(ev('tool.start', T0 + 3, { toolName: 'Task', toolUseId: 'u3', subagentType: 'general-purpose', detail: 'third' }));
    engine.ingest(ev('subagent.start', T0 + 4, { agentId: 'x', agentType: 'Explore' }));
    engine.ingest(ev('subagent.start', T0 + 5, { agentId: 'y', agentType: 'general-purpose' }));
    engine.ingest(ev('subagent.start', T0 + 6, { agentId: 'z' }));
    expect(engine.getAgent(`${MAIN}:x`)!.currentTask).toBe('explore');
    expect(engine.getAgent(`${MAIN}:y`)!.currentTask).toBe('first');
    expect(engine.getAgent(`${MAIN}:z`)!.currentTask).toBe('third');
    expect(engine.getAgent(`${MAIN}:z`)!.role).toBe('general-purpose');
  });

  it('a failed/denied Agent launch does not leak its task to the next subagent', () => {
    const { engine } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.start', T0 + 1, { toolName: 'Agent', toolUseId: 'denied', detail: 'never ran' }));
    engine.ingest(ev('tool.error', T0 + 2, { toolName: 'Agent', toolUseId: 'denied', errorKind: 'permission' }));
    engine.ingest(ev('tool.start', T0 + 3, { toolName: 'Agent', toolUseId: 'ok', detail: 'real task' }));
    engine.ingest(ev('subagent.start', T0 + 4, { agentId: 'sub' }));
    expect(engine.getAgent(`${MAIN}:sub`)!.currentTask).toBe('real task');
  });

  it('subagent activity marks an idle parent as working, but SubagentStop does not', () => {
    const { engine, main } = setup();
    engine.ingest(ev('session.start', T0));
    engine.ingest(ev('tool.start', T0 + 10, { agentId: 'bg', toolName: 'Read' }));
    expect(main().state).toBe('working');
    expect(main().stateReason).toBe('subagent.activity');

    engine.ingest(ev('turn.stop', T0 + 20));
    engine.tick(T0 + 20 + DEFAULT_ENGINE_OPTIONS.doneToAvailableMs);
    expect(main().state).toBe('available');
    // A background subagent finishing after the main turn must not wake the parent.
    engine.ingest(ev('subagent.stop', T0 + 20_000, { agentId: 'bg' }));
    expect(main().state).toBe('available');
  });

  it('subagent tool events are attributed to the subagent', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    launch(engine, T0 + 1, 'a1', 'general-purpose', 'task');
    engine.ingest(ev('tool.start', T0 + 5, { agentId: 'a1', agentType: 'general-purpose', toolName: 'Grep' }));
    engine.ingest(ev('tool.error', T0 + 6, { agentId: 'a1', toolName: 'Grep', errorKind: 'other' }));
    const sub = engine.getAgent(`${MAIN}:a1`)!;
    expect(sub.toolCount).toBe(1);
    expect(sub.currentTool).toBe('Grep');
    expect(sub.errorCount).toBe(1);
    expect(main().toolCount).toBe(1); // only the Agent launch
    expect(main().errorCount).toBe(0);
    expect(main().lastEventAt).toBe(T0 + 6);
  });

  it('subagent.stop -> done -> disconnected (linger) -> removed, freeing its desk', () => {
    const o = DEFAULT_ENGINE_OPTIONS;
    const { engine, changes } = setup();
    engine.ingest(ev('prompt.submit', T0));
    launch(engine, T0 + 1, 'a1', 'Explore', 'task');
    const key = `${MAIN}:a1`;
    const desk = engine.getAgent(key)!.deskIndex;
    engine.ingest(ev('subagent.stop', T0 + 100, { agentId: 'a1' }));
    expect(engine.getAgent(key)!.state).toBe('done');

    engine.tick(T0 + 100 + o.subagentDoneLingerMs - 1);
    expect(engine.getAgent(key)!.state).toBe('done');
    const leftAt = T0 + 100 + o.subagentDoneLingerMs;
    engine.tick(leftAt);
    expect(engine.getAgent(key)!.state).toBe('disconnected');
    expect(engine.getAgent(key)!.stateReason).toBe('subagent.left');

    changes.length = 0;
    engine.tick(leftAt + o.subagentRemoveMs);
    expect(engine.getAgent(key)).toBeUndefined();
    expect(changes).toContainEqual({ type: 'agent.remove', key });

    // The desk is reused by the next agent.
    engine.ingest(ev('subagent.start', leftAt + o.subagentRemoveMs + 1, { agentId: 'a2' }));
    expect(engine.getAgent(`${MAIN}:a2`)!.deskIndex).toBe(desk);
  });

  it('session.end disconnects the main agent and all its subagents, then removes them', () => {
    const o = DEFAULT_ENGINE_OPTIONS;
    const { engine, main, changes } = setup();
    engine.ingest(ev('prompt.submit', T0));
    launch(engine, T0 + 1, 'a1', 'Explore', 'one');
    launch(engine, T0 + 2, 'a2', 'Explore', 'two');
    engine.ingest(ev('session.end', T0 + 50, { reason: 'other' }));
    expect(main().state).toBe('disconnected');
    expect(engine.getAgent(`${MAIN}:a1`)!.state).toBe('disconnected');
    expect(engine.getAgent(`${MAIN}:a2`)!.state).toBe('disconnected');
    expect(engine.snapshot().activity[0].params).toMatchObject({ reason: 'other' });

    // Subagents leave first (short removal), the session stays visible longer.
    engine.tick(T0 + 50 + o.subagentRemoveMs);
    expect(engine.getAgent(`${MAIN}:a1`)).toBeUndefined();
    expect(main()).toBeDefined();
    changes.length = 0;
    engine.tick(T0 + 50 + o.sessionRemoveMs);
    expect(engine.getAgent(MAIN)).toBeUndefined();
    expect(engine.size).toBe(0);
    expect(changes).toContainEqual({ type: 'agent.remove', key: MAIN });
  });

  it('session.end disconnects subagents that are still working or already unknown', () => {
    const o = DEFAULT_ENGINE_OPTIONS;
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    launch(engine, T0 + 1, 'stale', 'Explore', 'one');
    engine.tick(T0 + 2 + o.staleWorkingMs);
    expect(engine.getAgent(`${MAIN}:stale`)!.state).toBe('unknown');
    const end = T0 + 3 + o.staleWorkingMs;
    launch(engine, end - 1, 'busy', 'Explore', 'two');
    expect(engine.getAgent(`${MAIN}:busy`)!.state).toBe('working');
    engine.ingest(ev('session.end', end, { reason: 'prompt_input_exit' }));
    expect(main().state).toBe('disconnected');
    for (const id of ['stale', 'busy']) {
      const a = engine.getAgent(`${MAIN}:${id}`)!;
      expect(a.state).toBe('disconnected');
      expect(a.stateReason).toBe('session.end');
    }
  });

  it('session.end wins over a tick-made state change stamped slightly after it', () => {
    const o = DEFAULT_ENGINE_OPTIONS;
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('turn.stop', T0 + 10));
    // The service ticks "done -> available" at its own clock...
    engine.tick(T0 + 10 + o.doneToAvailableMs + 500);
    expect(main().state).toBe('available');
    // ...while the SessionEnd hook (stamped before that tick) is delivered late.
    engine.ingest(ev('session.end', T0 + 10 + o.doneToAvailableMs + 100, { reason: 'other' }));
    expect(main().state).toBe('disconnected');
  });

  it('a stale session.end does not disconnect a session with newer real events', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0 + 100));
    launch(engine, T0 + 101, 'a1', 'Explore', 'one');
    engine.ingest(ev('session.end', T0 + 50));
    expect(main().state).toBe('working');
    expect(engine.getAgent(`${MAIN}:a1`)!.state).toBe('working');
  });

  it('removing a main agent also removes subagents that are still around', () => {
    const { engine } = setup({ sessionRemoveMs: 10, subagentRemoveMs: 1_000_000 });
    launch(engine, T0, 'a1', 'Explore', 'one');
    engine.ingest(ev('session.end', T0 + 1));
    engine.tick(T0 + 20);
    expect(engine.size).toBe(0);
  });
});

describe('OfficeEngine — desks, names and colors', () => {
  it('assigns unique desks, sends overflow to the lounge (-1) and reuses freed desks', () => {
    const { engine } = setup({ sessionRemoveMs: 0 });
    for (let i = 0; i < DESK_COUNT + 2; i++) engine.ingest(ev('session.start', T0 + i, { sessionId: `s${i}` }));
    const agents = engine.snapshot().agents;
    const desks = agents.map((a) => a.deskIndex);
    expect(new Set(desks.filter((d) => d >= 0)).size).toBe(DESK_COUNT);
    expect(desks.filter((d) => d === -1)).toHaveLength(2);

    const s3Desk = engine.getAgent('claude-code:s3')!.deskIndex;
    engine.ingest(ev('session.end', T0 + 100, { sessionId: 's3' }));
    engine.tick(T0 + 100);
    expect(engine.getAgent('claude-code:s3')).toBeUndefined();
    // The oldest agent waiting in the lounge takes the freed desk.
    expect(engine.getAgent(`claude-code:s${DESK_COUNT}`)!.deskIndex).toBe(s3Desk);
    expect(engine.getAgent(`claude-code:s${DESK_COUNT + 1}`)!.deskIndex).toBe(-1);

    const s4Desk = engine.getAgent('claude-code:s4')!.deskIndex;
    engine.ingest(ev('session.end', T0 + 150, { sessionId: 's4' }));
    engine.tick(T0 + 150);
    expect(engine.getAgent(`claude-code:s${DESK_COUNT + 1}`)!.deskIndex).toBe(s4Desk);
    const s5Desk = engine.getAgent('claude-code:s5')!.deskIndex;
    engine.ingest(ev('session.end', T0 + 180, { sessionId: 's5' }));
    engine.tick(T0 + 180);
    engine.ingest(ev('session.start', T0 + 200, { sessionId: 'new' }));
    expect(engine.getAgent('claude-code:new')!.deskIndex).toBe(s5Desk);
  });

  it('gives every agent a unique name and (up to the palette size) a unique color', () => {
    const { engine } = setup();
    for (let i = 0; i < AGENT_COLORS.length; i++) engine.ingest(ev('session.start', T0, { sessionId: `s${i}` }));
    const agents = engine.snapshot().agents;
    expect(new Set(agents.map((a) => a.name)).size).toBe(agents.length);
    expect(new Set(agents.map((a) => a.color)).size).toBe(AGENT_COLORS.length);
  });

  it('names stay unique beyond the friendly name list', () => {
    const { engine } = setup();
    for (let i = 0; i < 40; i++) engine.ingest(ev('session.start', T0, { sessionId: `many-${i}` }));
    const names = engine.snapshot().agents.map((a) => a.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('is deterministic per key', () => {
    const a = setup();
    const b = setup();
    a.engine.ingest(ev('session.start', T0));
    b.engine.ingest(ev('session.start', T0 + 999));
    expect(a.main().name).toBe(b.main().name);
    expect(a.main().color).toBe(b.main().color);
  });

  it('honors agentName/agentRole overrides (demo mode)', () => {
    const { engine, main } = setup();
    engine.ingest(ev('session.start', T0, { provider: 'demo', agentName: 'Nova', agentRole: 'Reviewer', simulated: true }));
    expect(engine.getAgent(MAIN)).toBeUndefined();
    const demo = engine.getAgent(`demo:${SID}`)!;
    expect(demo.name).toBe('Nova');
    expect(demo.role).toBe('Reviewer');
    expect(demo.shortId).toBe('demo-sess1');
    expect(demo.simulated).toBe(true);
    expect(engine.snapshot().activity[0].simulated).toBe(true);
    expect(main).toBeTypeOf('function');
  });
});

describe('OfficeEngine — activity, snapshots and listeners', () => {
  it('caps the global feed and per-agent recent list (newest first)', () => {
    const { engine, main } = setup({ maxActivity: 5, maxRecentPerAgent: 3 });
    for (let i = 0; i < 10; i++) engine.ingest(ev('tool.start', T0 + i, { toolName: `T${i}` }));
    const snap = engine.snapshot();
    expect(snap.activity).toHaveLength(5);
    expect(snap.activity[0].params).toMatchObject({ tool: 'T9' });
    expect(main().recent).toHaveLength(3);
    expect(main().recent[0].params).toMatchObject({ tool: 'T9' });
    expect(new Set(snap.activity.map((a) => a.id)).size).toBe(5);
  });

  it('activity entries carry i18n keys and context', () => {
    const { engine, main } = setup();
    engine.ingest(ev('tool.start', T0, { toolName: 'Edit' }));
    const entry = engine.snapshot().activity[0];
    expect(entry).toMatchObject({
      agentKey: MAIN,
      agentName: main().name,
      sessionId: SID,
      projectName: 'demo-app',
      kind: 'tool.start',
      level: 'info',
      messageKey: 'activity.tool.start',
      params: { tool: 'Edit' },
    });
    expect(entry.simulated).toBeUndefined();
  });

  it('emits upserts and activity, survives throwing listeners and supports unsubscribe', () => {
    const { engine, changes } = setup();
    const off = engine.subscribe(() => {
      throw new Error('boom');
    });
    engine.ingest(ev('prompt.submit', T0));
    expect(changes.map((c) => c.type)).toEqual(['activity', 'agent.upsert']);
    off();
    const seen: EngineChange[] = [];
    const off2 = engine.subscribe((c) => seen.push(c));
    off2();
    engine.ingest(ev('turn.stop', T0 + 1));
    expect(seen).toHaveLength(0);
  });

  it('snapshots and emitted agents are copies', () => {
    const { engine, changes } = setup();
    engine.ingest(ev('prompt.submit', T0));
    const snap = engine.snapshot();
    snap.agents[0].state = 'error';
    snap.agents[0].recent.length = 0;
    const emitted = changes.find((c) => c.type === 'agent.upsert');
    if (emitted?.type === 'agent.upsert') emitted.agent.name = 'Mallory';
    expect(engine.getAgent(MAIN)!.state).toBe('working');
    expect(engine.getAgent(MAIN)!.recent).toHaveLength(1);
    expect(engine.getAgent(MAIN)!.name).not.toBe('Mallory');
    expect(snap.serverTime).toBe(T0);
  });

  it('reset() removes every agent and clears the feed', () => {
    const { engine, changes } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('subagent.start', T0 + 1, { agentId: 'a' }));
    changes.length = 0;
    engine.reset();
    expect(engine.size).toBe(0);
    expect(engine.snapshot().activity).toHaveLength(0);
    expect(changes.filter((c) => c.type === 'agent.remove')).toHaveLength(2);
  });
});

describe('engine helpers', () => {
  it('basename handles both separators and trailing slashes', () => {
    expect(basename('C:\\Users\\dev\\projects\\demo-app')).toBe('demo-app');
    expect(basename('/home/dev/app/')).toBe('app');
    expect(basename(undefined)).toBeUndefined();
    expect(basename('')).toBeUndefined();
  });

  it('hashString is a stable FNV-1a', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).not.toBe(hashString('abd'));
  });
});

describe.runIf(Boolean(getAdapter('claude-code')))('OfficeEngine — real Claude Code capture (3 parallel subagents)', () => {
  it('replays the fixture through the hook sanitizer + claude-code adapter into the expected office state', () => {
    const adapter = getAdapter('claude-code')!;
    const lines = loadHookFixture();
    const { engine } = setup();
    const states: Record<string, string[]> = {};
    engine.subscribe((c) => {
      if (c.type === 'agent.upsert') (states[c.agent.key] ??= []).push(c.agent.state);
    });
    for (const line of lines) {
      const ts = T0 + line.offsetMs;
      const payload = sanitizePayload(line.payload);
      if (!payload) continue;
      for (const e of adapter.normalize({ v: 1, source: 'hook', ts, payload }, ts)) engine.ingest(e);
    }
    const agents = engine.snapshot().agents;
    const main = agents.find((a) => a.kind === 'main')!;
    const subs = agents.filter((a) => a.kind === 'subagent');
    expect(main.key).toBe('claude-code:29cd8c38-26aa-4aaf-921a-80f9a9d36971');
    expect(main.projectName).toBe('demo-app');
    expect(subs).toHaveLength(3);
    expect(subs.map((s) => s.currentTask)).toEqual(['Read a.txt content', expect.any(String), expect.any(String)]);
    expect(new Set(subs.map((s) => s.deskIndex)).size).toBe(3);
    for (const s of subs) {
      expect(s.parentKey).toBe(main.key);
      expect(s.role).toBe('general-purpose');
      expect(s.toolCount).toBe(1);
      expect(states[s.key]).toContain('done');
      expect(s.state).toBe('disconnected');
    }
    // The missing-file Read failed in the main agent: badge + count, never the error state.
    expect(main.errorCount).toBe(1);
    expect(main.lastError).toMatchObject({ tool: 'Read' });
    expect(states[main.key]).not.toContain('error');
    expect(states[main.key]).toContain('done');
    expect(main.state).toBe('disconnected');
    expect(main.toolCount).toBe(4); // 3x Agent + 1x Read
    // Nothing from prompts or tool inputs leaks into the activity feed.
    const json = JSON.stringify(engine.snapshot());
    expect(json).not.toContain('Launch exactly three');
    expect(json).not.toContain('hello alpha');
  });
});

describe('OfficeEngine — review regressions', () => {
  const sub = (engine: OfficeEngine, id: string) => engine.getAgent(`${MAIN}:${id}`)!;

  it('Esc on the main Agent call ends the subagent it launched (no ghost at the desk)', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.start', T0 + 1, { toolName: 'Agent', toolUseId: 'L1', subagentType: 'Explore', detail: 'look' }));
    engine.ingest(ev('subagent.start', T0 + 2, { agentId: 'a1', agentType: 'Explore' }));
    engine.ingest(ev('tool.start', T0 + 3, { agentId: 'a1', toolName: 'Read' }));
    engine.ingest(ev('tool.start', T0 + 4, { toolName: 'Agent', toolUseId: 'L2', subagentType: 'Explore', detail: 'other' }));
    engine.ingest(ev('subagent.start', T0 + 5, { agentId: 'a2', agentType: 'Explore' }));
    engine.ingest(ev('tool.error', T0 + 10, { toolName: 'Agent', toolUseId: 'L1', isInterrupt: true }));
    expect(main().state).toBe('available');
    expect(sub(engine, 'a1').state).toBe('done');
    expect(sub(engine, 'a1').stateReason).toBe('parent.interrupt');
    expect(sub(engine, 'a1').currentTool).toBeUndefined();
    expect(sub(engine, 'a2').state).toBe('working'); // launched by another call
  });

  it('a SubagentStart processed before its PreToolUse(Agent) does not shift tasks to later subagents', () => {
    const { engine } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('subagent.start', T0 + 10, { agentId: 'a1', agentType: 'Explore' }));
    engine.ingest(ev('tool.start', T0 + 11, { toolName: 'Agent', toolUseId: 'L1', subagentType: 'Explore', detail: 'Task ONE' }));
    engine.ingest(ev('tool.end', T0 + 5_000, { toolName: 'Agent', toolUseId: 'L1' }));
    engine.ingest(ev('tool.start', T0 + 6_000, { toolName: 'Agent', toolUseId: 'L2', subagentType: 'Explore', detail: 'Task TWO' }));
    engine.ingest(ev('subagent.start', T0 + 6_001, { agentId: 'a2', agentType: 'Explore' }));
    expect(sub(engine, 'a1').currentTask).toBe('Task ONE');
    expect(sub(engine, 'a2').currentTask).toBe('Task TWO');
  });

  it('an orphaned pending launch is dropped once its Agent call has ended', () => {
    const { engine } = setup();
    engine.ingest(ev('prompt.submit', T0));
    // Subagent seen long before the launch it belongs to (no late attach possible).
    engine.ingest(ev('subagent.start', T0 + 10, { agentId: 'a1', agentType: 'Explore' }));
    engine.ingest(ev('tool.start', T0 + 10_000, { toolName: 'Agent', toolUseId: 'L1', subagentType: 'Explore', detail: 'Task ONE' }));
    engine.ingest(ev('tool.end', T0 + 20_000, { toolName: 'Agent', toolUseId: 'L1' }));
    engine.ingest(ev('tool.start', T0 + 30_000, { toolName: 'Agent', toolUseId: 'L2', subagentType: 'Explore', detail: 'Task TWO' }));
    engine.ingest(ev('subagent.start', T0 + 30_001, { agentId: 'a2', agentType: 'Explore' }));
    expect(sub(engine, 'a2').currentTask).toBe('Task TWO');
  });

  it('a background launch whose SubagentStart follows its PostToolUse still gets its task', () => {
    const { engine } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.start', T0 + 1, { toolName: 'Agent', toolUseId: 'B1', subagentType: 'Explore', detail: 'bg task' }));
    engine.ingest(ev('tool.end', T0 + 2, { toolName: 'Agent', toolUseId: 'B1' }));
    engine.ingest(ev('subagent.start', T0 + 300, { agentId: 'bg', agentType: 'Explore' }));
    expect(sub(engine, 'bg').currentTask).toBe('bg task');
  });

  it('an Agent call without subagent_type is matched to the general-purpose subagent', () => {
    const { engine } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.start', T0 + 1, { toolName: 'Agent', toolUseId: 'E', subagentType: 'Explore', detail: 'Explore task' }));
    engine.ingest(ev('tool.start', T0 + 2, { toolName: 'Agent', toolUseId: 'G', detail: 'GP task' }));
    engine.ingest(ev('subagent.start', T0 + 3, { agentId: 'gp', agentType: 'general-purpose' }));
    engine.ingest(ev('subagent.start', T0 + 4, { agentId: 'ex', agentType: 'Explore' }));
    expect(sub(engine, 'gp').currentTask).toBe('GP task');
    expect(sub(engine, 'ex').currentTask).toBe('Explore task');
  });

  it('idle_prompt after a silent "working" period (Esc while streaming) makes the main available', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('notification', T0 + 60_000, { notificationType: 'idle_prompt' }));
    expect(main().state).toBe('available');
    expect(main().stateReason).toBe('notification.idle_prompt');
  });

  it('idle_prompt does not override a recent own event (long tool still running)', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.start', T0 + 50_000, { toolName: 'Bash' }));
    engine.ingest(ev('notification', T0 + 60_000, { notificationType: 'idle_prompt' }));
    expect(main().state).toBe('working');
  });

  it('idle_prompt overrides "working" that only came from background subagent activity', () => {
    const { engine, main } = setup();
    engine.ingest(ev('session.start', T0));
    engine.ingest(ev('tool.start', T0 + 10, { agentId: 'bg', toolName: 'Read' }));
    expect(main().stateReason).toBe('subagent.activity');
    engine.ingest(ev('notification', T0 + 20, { notificationType: 'idle_prompt' }));
    expect(main().state).toBe('available');
  });

  it('the main returns to available when the last background subagent stops', () => {
    const { engine, main } = setup();
    engine.ingest(ev('session.start', T0));
    engine.ingest(ev('turn.stop', T0 + 5));
    engine.tick(T0 + 5 + DEFAULT_ENGINE_OPTIONS.doneToAvailableMs);
    engine.ingest(ev('tool.start', T0 + 20_000, { agentId: 'b1', toolName: 'Read' }));
    engine.ingest(ev('tool.start', T0 + 20_001, { agentId: 'b2', toolName: 'Read' }));
    expect(main().state).toBe('working');
    engine.ingest(ev('subagent.stop', T0 + 30_000, { agentId: 'b1' }));
    expect(main().state).toBe('working'); // b2 still busy
    engine.ingest(ev('subagent.stop', T0 + 31_000, { agentId: 'b2' }));
    expect(main().state).toBe('available');
    expect(main().stateReason).toBe('subagent.idle');
  });

  it("the main resumes working once a subagent's permission prompt is answered", () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('tool.start', T0 + 1, { toolName: 'Agent', toolUseId: 'L', detail: 'x' }));
    engine.ingest(ev('subagent.start', T0 + 2, { agentId: 'a1' }));
    engine.ingest(ev('permission.request', T0 + 10, { agentId: 'a1', toolName: 'Bash' }));
    engine.ingest(ev('notification', T0 + 11, { notificationType: 'permission_prompt' }));
    expect(main().state).toBe('waiting');
    engine.ingest(ev('tool.end', T0 + 5_000, { agentId: 'a1', toolName: 'Bash' }));
    expect(sub(engine, 'a1').state).toBe('working');
    expect(main().state).toBe('working');
    expect(main().stateReason).toBe('subagent.activity');
  });

  it('…also when the Notification is processed before the subagent PermissionRequest', () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('subagent.start', T0 + 2, { agentId: 'a1' }));
    engine.ingest(ev('notification', T0 + 10, { notificationType: 'permission_prompt' }));
    engine.ingest(ev('permission.request', T0 + 11, { agentId: 'a1', toolName: 'Bash' }));
    expect(main().state).toBe('waiting');
    engine.ingest(ev('tool.end', T0 + 5_000, { agentId: 'a1', toolName: 'Bash' }));
    expect(main().state).toBe('working');
  });

  it("subagent activity does not end the main's own permission wait", () => {
    const { engine, main } = setup();
    engine.ingest(ev('prompt.submit', T0));
    engine.ingest(ev('subagent.start', T0 + 2, { agentId: 'bg' }));
    engine.ingest(ev('permission.request', T0 + 10, { toolName: 'Bash' }));
    engine.ingest(ev('notification', T0 + 11, { notificationType: 'permission_prompt' }));
    engine.ingest(ev('tool.start', T0 + 20, { agentId: 'bg', toolName: 'Read' }));
    expect(main().state).toBe('waiting');
  });

  it('SessionEnd of a session never seen creates no agent', () => {
    const { engine, changes } = setup();
    engine.ingest(ev('session.end', T0, { sessionId: 'old-session', reason: 'other' }));
    expect(engine.getAgent('claude-code:old-session')).toBeUndefined();
    expect(engine.size).toBe(0);
    expect(changes).toHaveLength(0);
  });

  it('lounge agents get a desk when one frees up, mains before subagents', () => {
    const { engine } = setup({ subagentDoneLingerMs: 0, subagentRemoveMs: 0 });
    engine.ingest(ev('prompt.submit', T0));
    for (let i = 0; i < DESK_COUNT; i++) engine.ingest(ev('subagent.start', T0 + 1 + i, { agentId: `s${i}` }));
    engine.ingest(ev('session.start', T0 + 100, { sessionId: 'late-main' }));
    expect(engine.getAgent('claude-code:late-main')!.deskIndex).toBe(-1);
    expect(sub(engine, `s${DESK_COUNT - 1}`).deskIndex).toBe(-1);
    engine.ingest(ev('subagent.stop', T0 + 200, { agentId: 's0' }));
    const freed = sub(engine, 's0').deskIndex;
    engine.tick(T0 + 200); // done -> disconnected
    engine.tick(T0 + 200); // removed
    expect(engine.getAgent(`${MAIN}:s0`)).toBeUndefined();
    expect(engine.getAgent('claude-code:late-main')!.deskIndex).toBe(freed);
    expect(sub(engine, `s${DESK_COUNT - 1}`).deskIndex).toBe(-1);
  });
});
