import { describe, expect, it } from 'vitest';
import { DESKS, DOOR } from '../layout.ts';
import { getNavGrid } from '../nav/index.ts';
import { THEMES } from '../themes.ts';
import { PROPS, propRect, solids } from './props.ts';
import { ARRIVAL_OUTSIDE, arrivalAt, cameraFree, GATE, GROUNDS, isOutside, isOutsideFree, MOAT, nearestOutside, onGrounds, STAIRS, STOREY, surfaceAt, type BuildingWorld } from './plan.ts';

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
    expect(surfaceAt(w, GROUNDS[theme].maxX + 1, 20, 0)).toBeNull();
    expect(surfaceAt(w, GATE.x, 9.3, STOREY)).toBeNull();
    expect(surfaceAt(w, 0, 15, STOREY)).toBeNull();
    // through the wall between the two flights
    expect(surfaceAt(w, (STAIRS.landingX + STAIRS.turnX) / 2, -1.6, STOREY / 4)).toBeNull();
    const d = DESKS[0];
    expect(surfaceAt(w, d.x, d.z, 0)).toBeNull();
  });

  it('keeps everything on the grounds, clear of the building, the path and each other', () => {
    const rects = PROPS[theme].map(propRect);
    rects.forEach((r, i) => {
      for (const x of [r.minX, r.maxX])
        for (const z of [r.minZ, r.maxZ]) {
          expect(onGrounds(theme, x, z), `${r.tag} ${i} at the edge`).toBe(true);
          expect(isOutside(x, z), `${r.tag} ${i} in the building`).toBe(true);
        }
      expect(r.minX < GATE.x + 1 && r.maxX > GATE.x - 1 && r.minZ > 9, `${r.tag} ${i} on the path`).toBe(false);
      rects.slice(i + 1).forEach((o, j) => {
        const linked = r.tag === 'dome' || o.tag === 'dome' || (r.tag === 'fence' && o.tag === 'fence');
        const over = r.minX < o.maxX && r.maxX > o.minX && r.minZ < o.maxZ && r.maxZ > o.minZ;
        expect(over && !linked, `${r.tag} ${i} over ${o.tag} ${i + 1 + j}`).toBe(false);
      });
    });
  });

  it('jumps on low props, not on the others', () => {
    for (const s of solids(theme)) {
      const x = (s.minX + s.maxX) / 2;
      const z = (s.minZ + s.maxZ) / 2;
      expect(surfaceAt(w, x, z, 0)).toBeNull();
      expect(surfaceAt(w, x, z, 0, 1.14)).toBe(s.stand ? s.h : null);
    }
  });

  it('finds free ground next to an obstacle', () => {
    const s = solids(theme)[0];
    const at = nearestOutside(theme, (s.minX + s.maxX) / 2, (s.minZ + s.maxZ) / 2)!;
    expect(isOutsideFree(theme, at.x, at.z)).toBe(true);
  });

  it('keeps the third-person camera in the room of the player', () => {
    const inside = { x: 0, y: STOREY, z: 0 };
    expect(cameraFree(w, inside, 2, STOREY + 1.6, 0)).toBe(true);
    expect(cameraFree(w, inside, 0, STOREY + 1.6, 9.4)).toBe(false);
    expect(cameraFree(w, inside, 0, STOREY + 3.2, 0)).toBe(false);
    expect(cameraFree(w, ARRIVAL_OUTSIDE, GATE.x, 1.6, 9)).toBe(false);
    expect(cameraFree(w, ARRIVAL_OUTSIDE, GATE.x, 1.6, 20)).toBe(true);
  });
});

it('crosses the moat of the castle only on the drawbridge', () => {
  const w = world('castle');
  expect(walk(w, { x: GATE.x, z: 11, y: 0 }, [GATE.x, 17])).toBe(0);
  expect(walk(w, { x: 4, z: 11.5, y: 0 }, [4, 17])).toBeNull();
  expect(isOutsideFree('castle', 0, (MOAT.outer.minZ + MOAT.inner.minZ) / 2)).toBe(false);
});
