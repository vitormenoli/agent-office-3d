import { describe, expect, it } from 'vitest';
import { sanitizeAgent, parseServerMessage } from '../src/data/validate.ts';
import { startServer } from '../server/app.ts';
import { parseCrew } from '../shared/crew.ts';
import { OfficeEngine, type EngineChange, type EngineOptions } from '../shared/engine.ts';
import type { AgentSnapshot, NormalizedEvent, ServerMessage } from '../shared/protocol.ts';
import { crewKey } from '../shared/roster.ts';
import { connectWs } from './helpers/ws.ts';

const T0 = 1_700_000_000_000;
const SIX = ['soluco', 'astrid', 'perna-de-peixe', 'melequento', 'stoico', 'bocao'];
const crew = parseCrew({
  sign: 'CAVALEIROS DE BERK',
  agents: Object.fromEntries(SIX.map((id, i) => [id, { name: id.toUpperCase(), look: 'chief', role: `role ${i}`, title: `title ${i}` }])),
})!;

function setup(extra: Partial<EngineOptions> = {}) {
  let now = T0;
  const engine = new OfficeEngine({ crew: crew.agents, crewDoneHoldMs: 60_000, ...extra }, () => now);
  const changes: EngineChange[] = [];
  engine.subscribe((c) => changes.push(c));
  const ev = (kind: NormalizedEvent['kind'], over: Partial<NormalizedEvent> = {}): void => {
    engine.ingest({ provider: 'claude-code', kind, ts: now, sessionId: 's1', projectPath: 'C:/dev/brazzi', ...over });
  };
  const knight = (id: string): AgentSnapshot => engine.getAgent(crewKey(id))!;
  const advance = (ms: number) => {
    now += ms;
    engine.tick(now);
  };
  return { engine, changes, ev, knight, advance };
}

/** Launch one instance of `type` from the main session (PreToolUse Agent + SubagentStart). */
function launch(t: ReturnType<typeof setup>, type: string, agentId: string, detail = `task of ${type}`) {
  t.ev('tool.start', { toolName: 'Agent', toolUseId: `tu-${agentId}`, subagentType: type, detail });
  t.ev('subagent.start', { agentId, agentType: type });
}

describe('crew mode: fixed crew', () => {
  it('shows every member as available at its own desk before any event', () => {
    const { engine } = setup();
    const agents = engine.snapshot().agents;
    expect(agents.map((a) => a.key)).toEqual(SIX.map(crewKey));
    for (const [i, a] of agents.entries()) {
      expect(a).toMatchObject({ kind: 'crew', state: 'available', deskIndex: i, role: `role ${i}`, lastEventAt: 0 });
      expect(a.crew).toMatchObject({ id: SIX[i], title: `title ${i}`, instances: 0, tasksCompleted: 0 });
    }
    expect(engine.crewMode).toBe(true);
  });

  it('keeps the main session away from the crew desks', () => {
    const t = setup();
    t.ev('session.start', { reason: 'startup' });
    expect(t.engine.getAgent('claude-code:s1')!.deskIndex).toBe(SIX.length);
  });

  it('is off without a crew file: the demo and plain installs are unchanged', () => {
    const e = new OfficeEngine({}, () => T0);
    expect(e.crewMode).toBe(false);
    expect(e.snapshot().agents).toEqual([]);
  });
});

describe('crew mode: states come from real instances', () => {
  it('working -> waiting -> working -> done -> available', () => {
    const t = setup();
    t.ev('prompt.submit');
    launch(t, 'stoico', 'a1', 'Revisar o diff');
    expect(t.knight('stoico')).toMatchObject({ state: 'working', currentTask: 'Revisar o diff' });
    expect(t.knight('stoico').crew!.instances).toBe(1);

    t.advance(1000);
    t.ev('tool.start', { agentId: 'a1', agentType: 'stoico', toolName: 'Bash' });
    expect(t.knight('stoico').currentTool).toBe('Bash');

    t.advance(1000);
    t.ev('permission.request', { agentId: 'a1', agentType: 'stoico', toolName: 'Bash' });
    expect(t.knight('stoico').state).toBe('waiting');

    t.advance(1000);
    t.ev('tool.end', { agentId: 'a1', agentType: 'stoico', toolName: 'Bash' });
    expect(t.knight('stoico').state).toBe('working');

    t.advance(1000);
    t.ev('subagent.stop', { agentId: 'a1', agentType: 'stoico' });
    const done = t.knight('stoico');
    expect(done).toMatchObject({ state: 'done', stateReason: 'crew.finished', currentTool: undefined, currentTask: undefined, toolCount: 1 });
    expect(done.crew).toMatchObject({ instances: 0, tasksCompleted: 1, lastEnded: { outcome: 'completed', task: 'Revisar o diff' } });

    // The instance leaves the engine (~20 s) but the member stays "done" for the hold time.
    t.advance(15_000); // instance: done -> disconnected
    t.advance(10_000); // instance removed
    expect(t.engine.getAgent('claude-code:s1:a1')).toBeUndefined();
    expect(t.knight('stoico').state).toBe('done');
    t.advance(36_000);
    const idle = t.knight('stoico');
    expect(idle).toMatchObject({ state: 'available', stateReason: 'crew.idle', toolCount: 1 });
    expect(idle.crew).toMatchObject({ tasksCompleted: 1, lastEnded: { task: 'Revisar o diff' } });
    // Nobody else moved.
    for (const id of SIX.filter((x) => x !== 'stoico')) expect(t.knight(id).state).toBe('available');
  });

  it('aggregates several instances: the most urgent one wins', () => {
    const t = setup();
    launch(t, 'astrid', 'x1', 'tela A');
    launch(t, 'astrid', 'x2', 'tela B');
    expect(t.knight('astrid').crew!.instances).toBe(2);
    t.ev('permission.request', { agentId: 'x2', agentType: 'astrid' });
    expect(t.knight('astrid')).toMatchObject({ state: 'waiting', currentTask: 'tela B' });
    t.ev('subagent.stop', { agentId: 'x2', agentType: 'astrid' });
    // One still running: working, not done.
    expect(t.knight('astrid')).toMatchObject({ state: 'working', currentTask: 'tela A' });
    expect(t.knight('astrid').crew).toMatchObject({ instances: 1, tasksCompleted: 1 });
  });

  it('an instance that finishes, works again and finishes again counts twice', () => {
    const t = setup();
    launch(t, 'bocao', 'b1', 'ajustar CI');
    t.advance(1000);
    t.ev('subagent.stop', { agentId: 'b1', agentType: 'bocao' });
    expect(t.knight('bocao').crew).toMatchObject({ tasksCompleted: 1 });
    // A later real event reactivates the same instance...
    t.advance(1000);
    t.ev('tool.start', { agentId: 'b1', agentType: 'bocao', toolName: 'Bash' });
    expect(t.knight('bocao').state).toBe('working');
    // ...and its second finish is a new finished task.
    t.advance(1000);
    t.ev('subagent.stop', { agentId: 'b1', agentType: 'bocao' });
    const k = t.knight('bocao');
    expect(k.state).toBe('done');
    expect(k.crew).toMatchObject({ tasksCompleted: 2, lastEnded: { outcome: 'completed', ts: T0 + 3000 } });
  });

  it('a later interruption of another instance does not erase a recent finish', () => {
    const t = setup(); // done hold: 60 s
    launch(t, 'astrid', 'x1', 'tela A');
    launch(t, 'astrid', 'x2', 'tela B');
    t.advance(1000);
    t.ev('subagent.stop', { agentId: 'x1', agentType: 'astrid' });
    expect(t.knight('astrid').state).toBe('working'); // x2 still runs
    t.advance(1000);
    t.ev('tool.error', { toolName: 'Agent', toolUseId: 'tu-x2', isInterrupt: true });
    const k = t.knight('astrid');
    expect(k).toMatchObject({ state: 'done', stateReason: 'crew.finished', stateSince: T0 + 1000 });
    // The interruption is still the last end shown, and it created no finish.
    expect(k.crew).toMatchObject({ instances: 0, tasksCompleted: 1, lastEnded: { outcome: 'interrupted', task: 'tela B' } });
  });

  it('the finish expires after the hold time: then available', () => {
    const t = setup();
    launch(t, 'astrid', 'x1');
    launch(t, 'astrid', 'x2');
    t.ev('subagent.stop', { agentId: 'x1', agentType: 'astrid' });
    t.advance(1000);
    t.ev('tool.error', { toolName: 'Agent', toolUseId: 'tu-x2', isInterrupt: true });
    t.advance(58_000); // 59 s after the finish
    expect(t.knight('astrid').state).toBe('done');
    t.advance(1_000); // 60 s
    expect(t.knight('astrid')).toMatchObject({ state: 'available', stateReason: 'crew.idle' });
    expect(t.knight('astrid').crew!.tasksCompleted).toBe(1);
  });

  it('a new active instance during the hold wins; once it is interrupted the finish shows again', () => {
    const t = setup();
    launch(t, 'soluco', 'p1', 'plano');
    t.ev('subagent.stop', { agentId: 'p1', agentType: 'soluco' });
    expect(t.knight('soluco').state).toBe('done');
    t.advance(5000);
    launch(t, 'soluco', 'p2', 'plano 2');
    expect(t.knight('soluco')).toMatchObject({ state: 'working', currentTask: 'plano 2' });
    t.ev('permission.request', { agentId: 'p2', agentType: 'soluco' });
    expect(t.knight('soluco').state).toBe('waiting');
    t.advance(5000);
    t.ev('tool.error', { toolName: 'Agent', toolUseId: 'tu-p2', isInterrupt: true });
    expect(t.knight('soluco')).toMatchObject({ state: 'done', stateSince: T0 });
    expect(t.knight('soluco').crew!.tasksCompleted).toBe(1);
    t.advance(50_000); // 60 s after the first finish
    expect(t.knight('soluco').state).toBe('available');
  });

  it('an interruption alone never shows as done, not even later', () => {
    const t = setup();
    launch(t, 'perna-de-peixe', 'r1', 'pesquisa');
    t.advance(1000);
    t.ev('tool.error', { toolName: 'Agent', toolUseId: 'tu-r1', isInterrupt: true });
    for (const step of [0, 15_000, 10_000, 40_000]) {
      t.advance(step);
      expect(t.knight('perna-de-peixe').state).toBe('available');
    }
    expect(t.knight('perna-de-peixe').crew).toMatchObject({ tasksCompleted: 0, lastEnded: { outcome: 'interrupted' } });
  });

  it('an interrupted instance is not counted as finished', () => {
    const t = setup();
    launch(t, 'melequento', 'm1', 'corrigir cálculo');
    t.ev('tool.error', { toolName: 'Agent', toolUseId: 'tu-m1', isInterrupt: true });
    const k = t.knight('melequento');
    expect(k.state).toBe('available');
    expect(k.crew).toMatchObject({ tasksCompleted: 0, lastEnded: { outcome: 'interrupted', task: 'corrigir cálculo' } });
  });

  it('a session that ends mid-task leaves the member available, marked as interrupted', () => {
    const t = setup();
    t.ev('session.start', { reason: 'startup' });
    launch(t, 'bocao', 'b1');
    t.advance(1000);
    t.ev('session.end', { reason: 'prompt_input_exit' });
    expect(t.knight('bocao')).toMatchObject({ state: 'available' });
    expect(t.knight('bocao').crew!.lastEnded!.outcome).toBe('interrupted');
  });

  it('silence never becomes an error: a stale instance shows "unknown"', () => {
    const t = setup();
    launch(t, 'soluco', 'p1');
    t.advance(5 * 60_000 + 1);
    expect(t.knight('soluco').state).toBe('unknown');
  });

  it('agents outside the crew do not touch it', () => {
    const t = setup();
    launch(t, 'general-purpose', 'g1');
    for (const id of SIX) expect(t.knight(id).state).toBe('available');
    expect(t.engine.getAgent('claude-code:s1:g1')!.crewId).toBeUndefined();
  });

  it('keeps the activity of the member, tagged with its id', () => {
    const t = setup();
    launch(t, 'perna-de-peixe', 'r1');
    t.ev('tool.start', { agentId: 'r1', agentType: 'perna-de-peixe', toolName: 'WebSearch' });
    const recent = t.knight('perna-de-peixe').recent;
    expect(recent.map((e) => e.kind)).toEqual(['tool.start', 'subagent.start']);
    expect(recent.every((e) => e.crewId === 'perna-de-peixe')).toBe(true);
  });

  it('tick publishes nothing while nothing changes', () => {
    const t = setup();
    t.changes.length = 0;
    t.advance(1000);
    t.advance(1000);
    expect(t.changes).toEqual([]);
  });

  it('reset brings everyone back to available', () => {
    const t = setup();
    launch(t, 'stoico', 'a1');
    t.engine.reset();
    expect(t.knight('stoico')).toMatchObject({ state: 'available', toolCount: 0, recent: [] });
  });
});

describe('crew mode over the wire', () => {
  it('the browser accepts crew members and rejects a crew entry without status', () => {
    const { knight } = setup();
    const raw = JSON.parse(JSON.stringify(knight('astrid')));
    expect(sanitizeAgent(raw)).toMatchObject({ kind: 'crew', crew: { id: 'astrid', instances: 0 } });
    expect(sanitizeAgent({ ...raw, crew: undefined })).toBeNull();
  });

  it('hello carries the six members', async () => {
    const server = await startServer({ port: 0, token: 'a'.repeat(48), staticDir: null, quiet: true, crew });
    try {
      const client = await connectWs(`ws://127.0.0.1:${server.port}/ws`);
      const raw = await client.waitFor((m) => m.type === 'hello');
      client.close();
      const hello = parseServerMessage(raw) as Extract<ServerMessage, { type: 'hello' }>;
      expect(hello.snapshot.agents.filter((a) => a.kind === 'crew').map((a) => a.crew!.id)).toEqual(SIX);
    } finally {
      await server.close();
    }
  });
});
