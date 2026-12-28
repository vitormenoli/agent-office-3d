import { beforeEach, describe, expect, it } from 'vitest';
import { useOfficeStore } from '../../state/store.ts';
import { ARRIVAL_OUTSIDE, isOutside, STOREY } from '../building/plan.ts';
import { building } from '../building/runtime.ts';
import { DESKS, DOOR } from '../layout.ts';
import { applyTheme } from '../materials.ts';
import { getNavGrid } from '../nav/index.ts';
import { THEMES } from '../themes.ts';
import { dropSpot, enterPlayer, followStoreys, settlePlayer, walkable } from './place.ts';
import { createPlayer, followGround, jump, stepAir, stepPlayer } from './player.ts';
import { fp } from './runtime.ts';

const p = fp.player;
const at = (x: number, z: number, y = 0) => Object.assign(p, { x, y, z, air: 0, vy: 0 });
const open = (walking = false) => {
  building.on = false;
  settlePlayer(walking);
};
const close = (walking = false) => {
  building.on = true;
  settlePlayer(walking);
};

beforeEach(() => {
  applyTheme('office');
  building.ids = ['a', 'b', 'c'];
  building.on = false;
  fp.world = null;
  fp.phase = 'off';
  Object.assign(p, createPlayer());
  useOfficeStore.setState({ floor: null, wholeBuilding: true });
});

describe('player between modes', () => {
  it('comes back to the open office on solid ground from anywhere in the building', () => {
    for (const [x, z, y] of [[-17.7, -2.2, 1.75], [9, 17, 0], [-13.9, DOOR.z, STOREY], [30, 28, 0]]) {
      close();
      at(x, z, y);
      open();
      expect(p.y).toBe(0);
      expect(getNavGrid().isWalkable(p.x, p.z)).toBe(true);
    }
  });

  it('keeps the spot when it exists in both modes', () => {
    open();
    at(0, 2);
    const ok = getNavGrid().isWalkable(0, 2);
    useOfficeStore.setState({ floor: 'b' });
    close(true);
    if (ok) expect([p.x, p.z]).toEqual([0, 2]);
    expect(p.y).toBe(STOREY);
    open(true);
    if (ok) expect([p.x, p.z]).toEqual([0, 2]);
    expect(p.y).toBe(0);
  });

  it('waits at the gate when the building is switched on, and enters from there', () => {
    open();
    close();
    expect([p.x, p.z]).toEqual([ARRIVAL_OUTSIDE.x, ARRIVAL_OUTSIDE.z]);
    at(ARRIVAL_OUTSIDE.x + 0.5, 19);
    enterPlayer();
    expect(p.z).toBe(19);
  });

  it('is never inside something after a change of theme', () => {
    for (const from of THEMES)
      for (const to of THEMES) {
        for (let x = -28; x <= 28; x += 3.5)
          for (let z = -18; z <= 30; z += 4) {
            if (!isOutside(x, z)) continue;
            applyTheme(from);
            fp.world = 'building';
            building.on = true;
            at(x, z);
            applyTheme(to);
            settlePlayer(false);
            expect(walkable().isWalkable(p.x, p.z), `${from} → ${to} at ${x}, ${z}`).toBe(true);
          }
      }
  });

  it('stays on its floor when floors come and go', () => {
    close();
    at(DOOR.spawn.x + 0.9, DOOR.spawn.z, 2 * STOREY);
    building.ids = ['a', 'c'];
    followStoreys(['a', 'b', 'c']);
    expect(p.y).toBe(STOREY);
    building.ids = ['a'];
    followStoreys(['a', 'c']);
    expect(p.y).toBe(0);
    expect(walkable().isWalkable(p.x, p.z)).toBe(true);
  });
});

describe('dragging the player', () => {
  it('always sets it down on free ground', () => {
    const d = DESKS[0];
    open();
    let s = dropSpot(d.x, d.z)!;
    expect(getNavGrid().isWalkable(s.x, s.z)).toBe(true);
    close();
    s = dropSpot(0, 0)!; // over the roof of the whole building
    expect(isOutside(s.x, s.z)).toBe(true);
    useOfficeStore.setState({ floor: 'c', wholeBuilding: false });
    s = dropSpot(d.x, d.z)!;
    expect(s.y).toBe(2 * STOREY);
  });
});

describe('jumping', () => {
  const fly = (dt = 1 / 60) => {
    let top = 0;
    for (let i = 0; i < 200 && (p.air > 0 || p.vy > 0); i++) {
      stepAir(p, dt);
      top = Math.max(top, p.air);
    }
    return top;
  };

  it('goes up about a meter and lands, at any frame rate', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
      jump(p);
      expect(fly(dt)).toBeGreaterThan(1);
      expect(p.air).toBe(0);
      expect(p.vy).toBe(0);
    }
  });

  it('does not jump again in the air', () => {
    jump(p);
    stepAir(p, 0.1);
    const { vy } = p;
    jump(p);
    expect(p.vy).toBe(vy);
  });

  it('follows steps, and falls from a ledge', () => {
    at(0, 0, 1);
    followGround(p, 0.8);
    expect(p.air).toBe(0);
    followGround(p, 0);
    expect(p.air).toBeCloseTo(0.8);
    fly();
    expect(p.air).toBe(0);
  });

  it('climbs a hedge and gets down on the other side', () => {
    close();
    at(-6, 12); // hedge at (-6, 11)
    p.yaw = Math.PI;
    const step = () => stepPlayer(p, { forward: 1, strafe: 0, run: false }, 1 / 60, walkable());
    for (let i = 0; i < 30; i++) step();
    expect(p.z).toBeGreaterThan(11.5);
    jump(p);
    for (let i = 0; i < 45; i++) {
      step();
      stepAir(p, 1 / 60);
    }
    expect(p.y).toBeCloseTo(0.95);
    for (let i = 0; i < 60; i++) {
      step();
      stepAir(p, 1 / 60);
    }
    expect(p.y + p.air).toBe(0);
    expect(p.z).toBeLessThan(10.5);
  });
});
