import { describe, expect, it } from 'vitest';
import { getNavGrid } from '../nav/index.ts';
import { DESKS, FLOOR } from '../layout.ts';
import { applyLook, BODY_GAP, createPlayer, forwardOf, PITCH_LIMIT, pickNearby, rightOf, stepPlayer, talkTarget } from './player.ts';

const grid = getNavGrid();
const walk = { forward: 1, strafe: 0, run: false };

describe('first-person player', () => {
  it('spawns on a walkable cell inside the office', () => {
    const p = createPlayer();
    expect(grid.isWalkable(p.x, p.z)).toBe(true);
  });

  it('right is perpendicular to forward', () => {
    for (const yaw of [0, 0.7, Math.PI / 2, 2.5]) {
      const f = forwardOf(yaw);
      const r = rightOf(yaw);
      expect(f.x * r.x + f.z * r.z).toBeCloseTo(0, 6);
    }
  });

  it('walks forward and runs faster', () => {
    const a = createPlayer();
    const b = createPlayer();
    stepPlayer(a, walk, 0.25, grid);
    stepPlayer(b, { ...walk, run: true }, 0.25, grid);
    expect(a.x).toBeGreaterThan(createPlayer().x);
    expect(b.x - createPlayer().x).toBeGreaterThan(a.x - createPlayer().x);
  });

  it('never walks through walls or furniture, even with huge frames', () => {
    const p = createPlayer();
    p.yaw = -Math.PI / 2; // facing the left wall (−x)
    for (let i = 0; i < 200; i++) stepPlayer(p, { ...walk, run: true }, 0.1, grid);
    expect(p.x).toBeGreaterThan(FLOOR.minX);
    expect(grid.isWalkable(p.x, p.z)).toBe(true);

    // Walk straight at every desk from its seat side: the player stops before the desk top.
    for (const d of DESKS) {
      const q = createPlayer();
      q.x = d.seat.x;
      q.z = d.seat.z;
      q.yaw = d.yaw;
      for (let i = 0; i < 60; i++) stepPlayer(q, walk, 0.1, grid);
      expect(grid.isWalkable(q.x, q.z)).toBe(true);
      const dist = Math.hypot(q.x - d.x, q.z - d.z);
      expect(dist).toBeGreaterThan(0.3);
    }
  });

  it('slides along a wall instead of stopping dead', () => {
    const p = createPlayer();
    p.x = FLOOR.minX + 0.3;
    p.z = 2;
    p.yaw = -Math.PI / 4; // diagonal into the left wall
    const z0 = p.z;
    for (let i = 0; i < 10; i++) stepPlayer(p, walk, 0.1, grid);
    expect(Math.abs(p.z - z0)).toBeGreaterThan(0.5);
  });

  it('does not walk into other characters', () => {
    const p = createPlayer();
    const body = { x: p.x + 1.2, z: p.z };
    for (let i = 0; i < 40; i++) stepPlayer(p, walk, 0.05, grid, [body]);
    expect(Math.hypot(p.x - body.x, p.z - body.z)).toBeGreaterThanOrEqual(BODY_GAP - 1e-6);
  });

  it('clamps the look pitch', () => {
    const p = createPlayer();
    applyLook(p, 0, -100000);
    expect(p.pitch).toBe(PITCH_LIMIT);
    applyLook(p, 0, 100000);
    expect(p.pitch).toBe(-PITCH_LIMIT);
  });

  it('picks the agent in front within range', () => {
    const p = createPlayer();
    const f = forwardOf(p.yaw);
    const front = { key: 'front', x: p.x + f.x * 1.5, z: p.z + f.z * 1.5 };
    const behind = { key: 'behind', x: p.x - f.x * 1.2, z: p.z - f.z * 1.2 };
    const far = { key: 'far', x: p.x + f.x * 6, z: p.z + f.z * 6 };
    expect(pickNearby(p, [behind, front, far])?.key).toBe('front');
    expect(pickNearby(p, [far])).toBeNull();
  });
});

describe('E (talk) target', () => {
  const agents = {
    'crew:stoico': { kind: 'crew' },
    'claude-code:s1': { kind: 'main' },
    'claude-code:s1:a1': { kind: 'subagent' },
  };
  const at = (viewMode: string, key: string | null) =>
    talkTarget({ viewMode, viewAgentKey: viewMode === 'agentView' ? key : null, nearbyKey: viewMode === 'agentView' ? null : key, agents });

  it('ignores crew members, near them or looking through them', () => {
    expect(at('firstPerson', 'crew:stoico')).toBeNull();
    expect(at('agentView', 'crew:stoico')).toBeNull();
  });

  it('keeps talking to main sessions and subagents', () => {
    expect(at('firstPerson', 'claude-code:s1')).toBe('claude-code:s1');
    expect(at('agentView', 'claude-code:s1:a1')).toBe('claude-code:s1:a1');
    expect(at('firstPerson', null)).toBeNull();
  });

  it('agent view targets the viewed agent, not the one nearby', () => {
    expect(talkTarget({ viewMode: 'agentView', viewAgentKey: 'claude-code:s1', nearbyKey: 'crew:stoico', agents })).toBe('claude-code:s1');
    expect(talkTarget({ viewMode: 'agentView', viewAgentKey: 'crew:stoico', nearbyKey: 'claude-code:s1', agents })).toBeNull();
  });
});
