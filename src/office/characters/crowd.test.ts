import { describe, expect, it } from 'vitest';
import type { AgentState } from '../../../shared/protocol.ts';
import { DESKS, EXIT_SPOTS } from '../layout.ts';
import { NavGrid } from '../nav/grid.ts';
import { Crowd, type CrowdAgent } from './crowd.ts';

const grid = new NavGrid();
const ANIM = { animate: true, speed: 1 };

function agent(key: string, state: AgentState, deskIndex: number): CrowdAgent {
  return { key, state, deskIndex };
}

/** Advance the crowd; asserts walking characters always stay on walkable cells. */
function run(crowd: Crowd, seconds: number, opts = ANIM) {
  const dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) {
    crowd.update(dt, opts);
    for (const s of crowd.list()) {
      if (s.phase === 'walking') {
        expect(grid.isWalkable(s.x, s.z), `${s.key} walked into a blocked cell at (${s.x.toFixed(2)}, ${s.z.toFixed(2)})`).toBe(true);
      }
    }
  }
}

function freshCrowd(): Crowd {
  const crowd = new Crowd(grid);
  run(crowd, 2); // leave the "initial snapshot" window so new agents walk in from the door
  return crowd;
}

describe('Crowd simulation', () => {
  it('snaps agents present at start directly to their spots', () => {
    const crowd = new Crowd(grid);
    crowd.sync([agent('a', 'working', 3)]);
    const s = crowd.get('a')!;
    expect(s.phase).toBe('idle');
    expect(s.sit).toBe(1);
    expect(Math.hypot(s.x - DESKS[3].seat.x, s.z - DESKS[3].seat.z)).toBeLessThan(0.1);
  });

  it('keeps an available crew member seated at its own desk (no wandering)', () => {
    const crowd = new Crowd(grid);
    crowd.sync([{ key: 'crew:a', state: 'available', deskIndex: 2, kind: 'crew' }]);
    const s = crowd.get('crew:a')!;
    run(crowd, 60);
    // Resting at the desk (hands on the lap), not the hands-behind-the-head break pose.
    expect(s.activity).toBe('rest');
    expect(s.sit).toBe(1);
    expect(Math.hypot(s.x - DESKS[2].seat.x, s.z - DESKS[2].seat.z)).toBeLessThan(0.1);
  });

  it('crew member: resting -> working -> celebrating -> resting, always at its own desk', () => {
    const crowd = new Crowd(grid);
    const m = (state: AgentState) => [{ key: 'crew:a', state, deskIndex: 2, kind: 'crew' as const }];
    crowd.sync(m('available'));
    const s = crowd.get('crew:a')!;
    run(crowd, 40);
    expect(s.activity).toBe('rest');
    crowd.sync(m('working'));
    run(crowd, 5);
    expect(s.activity).toBe('type');
    crowd.sync(m('done'));
    run(crowd, 25);
    expect(s.celebrateCount).toBe(1);
    expect(s.activity).toBe('rest');
    expect(s.sit).toBeCloseTo(1, 3);
    crowd.sync(m('available'));
    run(crowd, 5);
    expect(s.activity).toBe('rest');
    expect(s.sit).toBeCloseTo(1, 3);
  });

  it('walks a new working agent from the door to its desk and sits down to type', () => {
    const crowd = freshCrowd();
    crowd.sync([agent('a', 'working', 7)]);
    const s = crowd.get('a')!;
    expect(s.phase).toBe('entering');
    run(crowd, 40);
    expect(s.phase).toBe('idle');
    expect(s.activity).toBe('type');
    expect(s.sit).toBeCloseTo(1, 3);
    expect(s.seatedDesk).toBe(7);
    expect(s.fade).toBeCloseTo(1, 3);
  });

  it('handles every state transition for ten agents without leaving the walkable area', () => {
    const crowd = freshCrowd();
    const states: AgentState[] = ['working', 'available', 'waiting', 'done', 'error', 'unknown', 'available', 'working', 'available', 'working'];
    const list = states.map((st, i) => agent(`k${i}`, st, i));
    crowd.sync(list);
    run(crowd, 45);
    for (const s of crowd.list()) expect(['idle', 'walking', 'settling', 'rising']).toContain(s.phase);
    // rotate states a few times
    for (let round = 1; round < 4; round++) {
      crowd.sync(list.map((a, i) => ({ ...a, state: states[(i + round * 3) % states.length] })));
      run(crowd, 30);
    }
  });

  it('available agents reserve distinct points of interest', () => {
    const crowd = freshCrowd();
    const list = Array.from({ length: 8 }, (_, i) => agent(`w${i}`, 'available', i));
    crowd.sync(list);
    run(crowd, 40);
    const spots = crowd.list().map((s) => s.spot?.id);
    const poiSpots = spots.filter((id) => id?.startsWith('poi:'));
    expect(new Set(poiSpots).size).toBe(poiSpots.length);
  });

  it('celebrates when done, then relaxes in the chair', () => {
    const crowd = freshCrowd();
    crowd.sync([agent('a', 'working', 0)]);
    run(crowd, 40);
    crowd.sync([agent('a', 'done', 0)]);
    run(crowd, 4);
    const s = crowd.get('a')!;
    expect(s.celebrateCount).toBe(1);
    run(crowd, 15);
    expect(s.activity).toBe('relax');
    expect(s.sit).toBeCloseTo(1, 3);
  });

  it('sends disconnected agents to the exit area as grey ghosts, and removed agents out of the door', () => {
    const crowd = freshCrowd();
    crowd.sync([agent('a', 'working', 2)]);
    run(crowd, 40);
    crowd.sync([agent('a', 'disconnected', 2)]);
    run(crowd, 40);
    const s = crowd.get('a')!;
    expect(s.phase).toBe('idle');
    expect(EXIT_SPOTS.some((e) => Math.hypot(e.x - s.x, e.z - s.z) < 0.1)).toBe(true);
    expect(s.grey).toBeCloseTo(1, 3);
    expect(s.fade).toBeLessThan(0.5);
    crowd.sync([]);
    expect(crowd.get('a')!.leaving).toBe(true);
    run(crowd, 30);
    expect(crowd.get('a')).toBeUndefined();
  });

  it('gives agents without a desk an overflow seat', () => {
    const crowd = freshCrowd();
    crowd.sync([agent('x', 'working', -1)]);
    run(crowd, 45);
    const s = crowd.get('x')!;
    expect(s.activity).toBe('laptop');
    expect(s.sit).toBeCloseTo(1, 3);
    expect(s.spot?.id.startsWith('poi:meeting-')).toBe(true);
  });

  it('snaps instead of walking when animations are disabled', () => {
    const crowd = freshCrowd();
    crowd.sync([agent('a', 'working', 5)]);
    run(crowd, 0.1, { animate: false, speed: 1 });
    const s = crowd.get('a')!;
    expect(s.phase).toBe('idle');
    expect(s.seatedDesk).toBe(5);
    crowd.sync([]);
    run(crowd, 0.1, { animate: false, speed: 1 });
    expect(crowd.get('a')).toBeUndefined();
  });
});
