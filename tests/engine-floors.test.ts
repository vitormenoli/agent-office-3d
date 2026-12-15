import { describe, expect, it } from 'vitest';
import { OfficeEngine, type EngineChange, type EngineOptions } from '../shared/engine.ts';
import type { NormalizedEvent } from '../shared/protocol.ts';

const T0 = 1_700_000_000_000;

/** /work/acme/** is Acme, /work/beta/** is Beta, anything else has no floor. */
const companyOf = (p: string) => (p.startsWith('/work/acme') ? 'Acme' : p.startsWith('/work/beta') ? 'Beta' : undefined);

function ev(sessionId: string, kind: NormalizedEvent['kind'], ts: number, extra: Partial<NormalizedEvent> = {}): NormalizedEvent {
  return { provider: 'claude-code', kind, ts, sessionId, ...extra };
}

function setup(opts: Partial<EngineOptions> = {}) {
  const engine = new OfficeEngine({ companyOf, ...opts }, () => T0);
  const changes: EngineChange[] = [];
  engine.subscribe((c) => changes.push(c));
  const agent = (key: string) => engine.getAgent(key)!;
  return { engine, changes, agent };
}

describe('OfficeEngine — floors', () => {
  it('puts a session on the floor of the company that holds its folder', () => {
    const { engine, agent } = setup();
    engine.ingest(ev('a', 'session.start', T0, { projectPath: '/work/acme/api' }));
    engine.ingest(ev('b', 'session.start', T0, { projectPath: '/work/elsewhere' }));
    expect(agent('claude-code:a').company).toBe('Acme');
    expect(agent('claude-code:b').company).toBeUndefined();
  });

  it('gives every floor its own desks', () => {
    const { engine, agent } = setup();
    engine.ingest(ev('a1', 'session.start', T0, { projectPath: '/work/acme/api' }));
    engine.ingest(ev('b1', 'session.start', T0, { projectPath: '/work/beta' }));
    engine.ingest(ev('a2', 'session.start', T0, { projectPath: '/work/acme/web' }));
    engine.ingest(ev('o1', 'session.start', T0, { projectPath: '/tmp/x' }));
    expect(agent('claude-code:a1').deskIndex).toBe(0);
    expect(agent('claude-code:a2').deskIndex).toBe(1);
    expect(agent('claude-code:b1').deskIndex).toBe(0);
    expect(agent('claude-code:o1').deskIndex).toBe(0);
  });

  it('keeps one office (no company) when companyOf is not set', () => {
    const engine = new OfficeEngine({}, () => T0);
    engine.ingest(ev('a1', 'session.start', T0, { projectPath: '/work/acme/api' }));
    engine.ingest(ev('b1', 'session.start', T0, { projectPath: '/work/beta' }));
    expect(engine.getAgent('claude-code:a1')!.company).toBeUndefined();
    expect(engine.getAgent('claude-code:b1')!.deskIndex).toBe(1);
  });

  it("seats a subagent on its parent's floor", () => {
    const { engine, agent } = setup();
    engine.ingest(ev('a', 'session.start', T0, { projectPath: '/work/acme' }));
    engine.ingest(ev('b', 'session.start', T0, { projectPath: '/work/beta' }));
    engine.ingest(ev('b', 'subagent.start', T0 + 1, { agentId: 's1', agentType: 'Explore' }));
    const sub = agent('claude-code:b:s1');
    expect(sub.company).toBe('Beta');
    expect(sub.deskIndex).toBe(1);
  });

  it('moves a session and its subagents when its folder is first known after it appeared', () => {
    const { engine, changes, agent } = setup();
    engine.ingest(ev('x', 'session.start', T0, { projectPath: '/work/acme' }));
    // Seen without a folder first: no floor yet, desk 0 of the "other" floor.
    engine.ingest(ev('a', 'prompt.submit', T0));
    engine.ingest(ev('a', 'subagent.start', T0 + 1, { agentId: 's1' }));
    expect(agent('claude-code:a').company).toBeUndefined();
    expect(agent('claude-code:a').deskIndex).toBe(0);
    changes.length = 0;

    engine.ingest(ev('a', 'tool.start', T0 + 2, { projectPath: '/work/acme/api', toolName: 'Read', toolUseId: 't1' }));
    expect(agent('claude-code:a').company).toBe('Acme');
    expect(agent('claude-code:a').deskIndex).toBe(1);
    const sub = agent('claude-code:a:s1');
    expect(sub.company).toBe('Acme');
    expect(sub.deskIndex).toBe(2);
    const upserted = changes.flatMap((c) => (c.type === 'agent.upsert' ? [c.agent.key] : []));
    expect(upserted).toContain('claude-code:a:s1');
  });

  it('never moves a session again once its folder is known', () => {
    const { engine, agent } = setup();
    engine.ingest(ev('a', 'session.start', T0, { projectPath: '/work/acme' }));
    engine.ingest(ev('a', 'prompt.submit', T0 + 1, { projectPath: '/work/beta' }));
    expect(agent('claude-code:a').company).toBe('Acme');
  });

  it('frees desks per floor: a lounge agent only takes a desk on its own floor', () => {
    const { engine, agent } = setup({ deskCount: 1, sessionRemoveMs: 0 });
    engine.ingest(ev('a1', 'session.start', T0, { projectPath: '/work/acme' }));
    engine.ingest(ev('a2', 'session.start', T0, { projectPath: '/work/acme' }));
    engine.ingest(ev('b1', 'session.start', T0, { projectPath: '/work/beta' }));
    expect(agent('claude-code:a2').deskIndex).toBe(-1);
    expect(agent('claude-code:b1').deskIndex).toBe(0);

    engine.ingest(ev('b1', 'session.end', T0 + 1, { reason: 'logout' }));
    engine.tick(T0 + 1);
    expect(engine.getAgent('claude-code:b1')).toBeUndefined();
    expect(agent('claude-code:a2').deskIndex).toBe(-1);

    engine.ingest(ev('a1', 'session.end', T0 + 2, { reason: 'logout' }));
    engine.tick(T0 + 2);
    expect(agent('claude-code:a2').deskIndex).toBe(0);
  });
});
