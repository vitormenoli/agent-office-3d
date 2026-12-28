import { describe, expect, it } from 'vitest';
import { DESKS, DOOR } from '../layout.ts';
import { getNavGrid } from '../nav/index.ts';
import { THEMES } from '../themes.ts';
import { ARRIVAL_OUTSIDE, arrivalAt, GATE, GROUNDS, isOutside, STAIRS, STOREY, surfaceAt, type BuildingWorld } from './plan.ts';

const LEVELS = 4;
const world = (theme: BuildingWorld['theme']): BuildingWorld => ({ theme, levels: LEVELS, office: getNavGrid() });

/** Walk straight between points in small steps; returns the final height, or null when blocked. */
function walk(w: BuildingWorld, from: { x: number; z: number; y: number }, ...to: [number, number][]): number | null {
  let { x, z, y } = from;
  for (const [tx, tz] of to) {
    const n = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.05));
    const [sx, sz] = [x, z];
    for (let i = 1; i <= n; i++) {
      x = sx + ((tx - sx) * i) / n;
      z = sz + ((tz - sz) * i) / n;
      const h = surfaceAt(w, x, z, y);
      if (h === null) return null;
      y = h;
    }
  }
  return y;
}

const LANDING: [number, number] = [-13.9, DOOR.z];
const UP: [number, number][] = [
  [-13.9, -2.2],
  [-17.7, -2.2],
  [-17.7, -1],
  [-13.9, -1],
];

describe.each(THEMES)('building plan (%s)', (theme) => {
  const w = world(theme);

  it('climbs the stairs from the ground floor to the last one, and no further', () => {
    let y = 0;
    for (let l = 0; l < LEVELS - 1; l++) {
      const next = walk(w, { x: LANDING[0], z: LANDING[1], y }, ...UP, LANDING);
      expect(next).toBeCloseTo((l + 1) * STOREY, 5);
      y = next!;
    }
    expect(walk(w, { x: LANDING[0], z: LANDING[1], y }, ...UP)).toBeNull();
  });

  it('walks from the stairs into the office on every floor', () => {
    for (let l = 0; l < LEVELS; l++) {
      const a = arrivalAt(l);
      expect(surfaceAt(w, a.x, a.z, a.y)).toBeCloseTo(l * STOREY);
      expect(walk(w, { x: LANDING[0], z: LANDING[1], y: l * STOREY }, [a.x, a.z])).toBeCloseTo(l * STOREY);
    }
  });

  it('arrives outside in front of the gate and walks in through it', () => {
    const a = ARRIVAL_OUTSIDE;
    expect(isOutside(a.x, a.z)).toBe(true);
    expect(walk(w, a, [GATE.x, 8.2])).toBe(0);
    expect(isOutside(GATE.x, 8.2)).toBe(false);
  });

  it('closes the walls, the edge of the grounds and the gate of the upper floors', () => {
    expect(surfaceAt(w, 0, 9.3, 0)).toBeNull();
    expect(surfaceAt(w, GROUNDS.maxX + 1, 20, 0)).toBeNull();
    expect(surfaceAt(w, GATE.x, 9.3, STOREY)).toBeNull();
    expect(surfaceAt(w, 0, 15, STOREY)).toBeNull();
    // through the wall between the two flights
    expect(surfaceAt(w, (STAIRS.landingX + STAIRS.turnX) / 2, -1.6, STOREY / 4)).toBeNull();
    const d = DESKS[0];
    expect(surfaceAt(w, d.x, d.z, 0)).toBeNull();
  });
});
