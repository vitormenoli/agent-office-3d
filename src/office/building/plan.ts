/**
 * Building plan: the office floor of layout.ts stacked into storeys, closed by a front facade,
 * with a stair tower behind the door and walkable grounds around the ground floor. Pure numbers
 * and collision (no three.js), so what is drawn and where the player can walk never drift apart.
 *
 * Heights are measured from the ground floor (y = 0). Storey `l` has its floor at l × STOREY.
 *
 *   stair tower (top view)          x=-18.4   -17.2            -14.6    -13.2
 *                             z=-2.9  ┌─────────┬───── up ──────┬─────────┐
 *                                     │  half   │ flight A      │ landing │
 *                                     │ landing ├───────────────┤  (door) → office
 *                                     │         │ flight B  up→ │         │
 *                             z=-0.3  └─────────┴───────────────┴─────────┘
 */
import { DOOR, FLOOR, type Opening, type Rect, type Vec2 } from '../layout.ts';
import type { ThemeId } from '../themes.ts';
import { solids } from './props.ts';

/** Floor-to-floor height: 3 m walls + 0.5 m slab. */
export const STOREY = 3.5;

/** Outer faces of the closed building (back and left walls come from layout.ts). */
export const SHELL = { minX: -13.2, maxX: 13.45, minZ: -9.2, maxZ: 9.45 } as const;
export const FRONT_WALL = { z: 9.25, from: -13.2, to: 13.45 } as const;
export const RIGHT_WALL = { x: 13.25, from: -9.2, to: 9.25 } as const;

/** Main entrance on the front wall of the ground floor. */
export const GATE = { x: 9, width: 2.2, height: 2.4 } as const;

export const STAIRS = { minX: -18.4, maxX: -13.2, minZ: -2.9, maxZ: -0.3, landingX: -14.6, turnX: -17.2, railMinZ: -1.7, railMaxZ: -1.5, wall: 0.2 } as const;

export interface Grounds extends Omit<Rect, 'tag'> {
  /** An ellipse inside the bounds instead of the whole rectangle. */
  round: boolean;
}

/** Where the player can walk outside: a city block, an island and an asteroid. */
export const GROUNDS: Record<ThemeId, Grounds> = {
  office: { minX: -30, maxX: 32, minZ: -20, maxZ: 33, round: false },
  castle: { minX: -36, maxX: 36, minZ: -25, maxZ: 35, round: true },
  space: { minX: -32, maxX: 32, minZ: -26, maxZ: 38, round: true },
};

/** Water around the castle, crossed by the drawbridge in front of the gate. */
export const MOAT = {
  outer: { minX: -23, maxX: 19.2, minZ: -15, maxZ: 15.2 },
  inner: { minX: -20, maxX: 16.2, minZ: -12, maxZ: 12.2 },
  bridge: { minX: GATE.x - 1.5, maxX: GATE.x + 1.5 },
} as const;

/** Round corner towers of the castle. */
export const CASTLE_TOWERS: readonly { x: number; z: number; r: number }[] = [
  { x: SHELL.minX - 0.3, z: SHELL.minZ - 0.3, r: 1.2 },
  { x: SHELL.maxX + 0.3, z: SHELL.minZ - 0.3, r: 1.2 },
  { x: SHELL.minX - 0.3, z: SHELL.maxZ + 0.3, r: 1.2 },
  { x: SHELL.maxX + 0.3, z: SHELL.maxZ + 0.3, r: 1.2 },
];

/* -------------------------------- Windows --------------------------------- */

const WINDOWS: Record<ThemeId, { width: number; gap: number; bottom: number; top: number }> = {
  office: { width: 2.3, gap: 0.14, bottom: 0.3, top: 2.75 },
  castle: { width: 1.5, gap: 1.3, bottom: 0.85, top: 2.4 },
  space: { width: 2.6, gap: 0.6, bottom: 0.65, top: 2.45 },
};

/** Openings of a front wall, evenly spaced. On the ground floor the front one also has the gate. */
export function facadeOpenings(theme: ThemeId, wall: 'front' | 'right', level: number): Opening[] {
  const run = wall === 'front' ? FRONT_WALL : RIGHT_WALL;
  const w = WINDOWS[theme];
  const pad = 0.5;
  const len = run.to - run.from - pad * 2;
  const n = Math.floor((len + w.gap) / (w.width + w.gap));
  const step = (len + w.gap) / n;
  const width = theme === 'office' ? step - w.gap : w.width;
  const gate = wall === 'front' && level === 0 ? { from: GATE.x - GATE.width / 2, to: GATE.x + GATE.width / 2 } : null;
  const out: Opening[] = [];
  for (let i = 0; i < n; i++) {
    const mid = run.from + pad + (step - w.gap) / 2 + i * step;
    const o = { from: mid - width / 2, to: mid + width / 2 };
    if (gate && o.to > gate.from - 0.3 && o.from < gate.to + 0.3) continue;
    out.push({ ...o, bottom: w.bottom, top: w.top, kind: 'window' });
  }
  if (gate) out.push({ ...gate, bottom: 0, top: GATE.height, kind: 'door' });
  return out.sort((a, b) => a.from - b.from);
}

/* ------------------------------- Collision -------------------------------- */

const BODY = 0.25;
/** Highest step the player climbs without a stair. */
const MAX_STEP = 0.45;

const inRect = (r: Omit<Rect, 'tag'>, x: number, z: number, grow = 0): boolean =>
  x >= r.minX - grow && x <= r.maxX + grow && z >= r.minZ - grow && z <= r.maxZ + grow;

const DOORWAY = { minX: STAIRS.maxX - 0.3, maxX: FLOOR.minX + 0.35, minZ: DOOR.z - DOOR.width / 2 + BODY, maxZ: DOOR.z + DOOR.width / 2 - BODY };
const GATEWAY = { minX: GATE.x - GATE.width / 2 + BODY, maxX: GATE.x + GATE.width / 2 - BODY, minZ: 8.4, maxZ: SHELL.maxZ + 0.35 };

/** Footprints closed to someone walking on the grounds. */
const BUILDING_FOOTPRINT: Omit<Rect, 'tag'>[] = [SHELL, { minX: STAIRS.minX - STAIRS.wall, maxX: SHELL.minX, minZ: STAIRS.minZ - STAIRS.wall, maxZ: STAIRS.maxZ + STAIRS.wall }];

export interface BuildingWorld {
  theme: ThemeId;
  levels: number;
  /** The office floor (same nav grid on every storey). */
  office: { isWalkable(x: number, z: number): boolean };
}

/** Height of the stairs at a point for the flight that starts on storey `l`, or null. */
function stairHeight(x: number, z: number, l: number, levels: number): number | null {
  const s = STAIRS;
  const zA = z >= s.minZ + 0.2 && z <= s.railMinZ - 0.15;
  const zB = z >= s.railMaxZ + 0.15 && z <= s.maxZ - 0.2;
  const between = z >= s.minZ + 0.2 && z <= s.maxZ - 0.2;
  const run = s.landingX - s.turnX;
  const base = l * STOREY;
  if (x > s.landingX && x <= s.maxX - 0.2) return between && l < levels ? base : null;
  if (l >= levels - 1) return null;
  if (x >= s.turnX && x <= s.landingX) {
    if (zA) return base + ((s.landingX - x) / run) * (STOREY / 2);
    if (zB) return base + STOREY / 2 + ((x - s.turnX) / run) * (STOREY / 2);
    return null;
  }
  return between && x >= s.minX + 0.25 && x < s.turnX ? base + STOREY / 2 : null;
}

/**
 * Ground height under (x, z) for a body standing on height y, or null when it can't stand there.
 * @param feet height of the feet, above y in the middle of a jump: low props can be jumped on
 */
export function surfaceAt(w: BuildingWorld, x: number, z: number, y: number, feet = y): number | null {
  const reach = (h: number) => Math.abs(h - y) <= MAX_STEP;
  const l = Math.min(w.levels - 1, Math.max(0, Math.round(y / STOREY)));
  const floor = l * STOREY;
  if (reach(floor)) {
    if (w.office.isWalkable(x, z) || inRect(DOORWAY, x, z)) return floor;
    if (l === 0 && inRect(GATEWAY, x, z)) return 0;
  }
  if (inRect(STAIRS, x, z)) {
    for (let k = Math.max(0, Math.floor(y / STOREY) - 1); k < w.levels; k++) {
      const h = stairHeight(x, z, k, w.levels);
      if (h !== null && reach(h)) return h;
    }
    return null;
  }
  return y <= MAX_TOP ? outsideHeight(w.theme, x, z, feet) : null;
}

/** Highest prop the player can stand on. */
const MAX_TOP = 1.3;
/** Feet this far below the top of a prop still land on it. */
const LEDGE = 0.12;

function outsideHeight(theme: ThemeId, x: number, z: number, feet: number): number | null {
  if (!onGrounds(theme, x, z, 0.8)) return null;
  if (BUILDING_FOOTPRINT.some((r) => inRect(r, x, z, BODY))) return null;
  if (theme === 'castle' && (inMoat(x, z, BODY) || CASTLE_TOWERS.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + BODY))) return null;
  let h = 0;
  for (const s of solids(theme)) {
    if (!inRect(s, x, z, BODY)) continue;
    if (!s.stand || feet < s.h - LEDGE) return null;
    h = Math.max(h, s.h);
  }
  return h;
}

/** Inside the edge of the grounds, `margin` meters away from it. */
export function onGrounds(theme: ThemeId, x: number, z: number, margin = 0): boolean {
  const g = GROUNDS[theme];
  if (!g.round) return inRect(g, x, z, -margin);
  const rx = (g.maxX - g.minX) / 2 - margin;
  const rz = (g.maxZ - g.minZ) / 2 - margin;
  return ((x - (g.minX + g.maxX) / 2) / rx) ** 2 + ((z - (g.minZ + g.maxZ) / 2) / rz) ** 2 <= 1;
}

function inMoat(x: number, z: number, body: number): boolean {
  if (!inRect(MOAT.outer, x, z, body) || inRect(MOAT.inner, x, z, -body)) return false;
  return z < 0 || x < MOAT.bridge.minX + body || x > MOAT.bridge.maxX - body;
}

/** Free ground outside, not counting what can only be reached with a jump. */
export const isOutsideFree = (theme: ThemeId, x: number, z: number): boolean => outsideHeight(theme, x, z, 0) !== null;

/** Closest free ground outside to a point, or null when there is none within reach. */
export function nearestOutside(theme: ThemeId, x: number, z: number, maxRadius = 16): Vec2 | null {
  if (isOutsideFree(theme, x, z)) return { x, z };
  for (let r = 0.25; r <= maxRadius; r += 0.25)
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const at = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
      if (isOutsideFree(theme, at.x, at.z)) return at;
    }
  return null;
}

/** True when the point is on the grounds, not in the offices or the stair tower. */
export function isOutside(x: number, z: number): boolean {
  return !BUILDING_FOOTPRINT.some((r) => inRect(r, x, z));
}

/* ----------------------------- Third person ------------------------------- */

/**
 * Whether the third-person camera can be at a point while the player is at `from`: it never
 * leaves the room the player is in, and outside it stays out of the building and the tall props.
 */
export function cameraFree(w: BuildingWorld, from: { x: number; y: number; z: number }, x: number, y: number, z: number): boolean {
  if (isOutside(from.x, from.z)) {
    if (y < 0.2) return false;
    if (BUILDING_FOOTPRINT.some((r) => inRect(r, x, z, 0.2))) return y > w.levels * STOREY + 1;
    if (w.theme === 'castle' && CASTLE_TOWERS.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.2)) return false;
    return !solids(w.theme).some((s) => y < s.h && inRect(s, x, z, 0.15));
  }
  if (inRect(STAIRS, from.x, from.z)) return inRect(STAIRS, x, z, -0.15) && y > from.y + 0.6;
  const floor = Math.round(from.y / STOREY) * STOREY;
  return inRect(SHELL, x, z, -0.4) && y > floor + 0.2 && y < floor + CEILING - 0.15;
}

/** Height of the ceiling over the floor. */
const CEILING = 3;

/* -------------------------------- Teleport -------------------------------- */

export interface Arrival extends Vec2 {
  y: number;
  yaw: number;
}

/** Just inside the door of a storey, facing the office. */
export const arrivalAt = (level: number): Arrival => ({ x: DOOR.spawn.x + 0.9, z: DOOR.spawn.z, y: level * STOREY, yaw: Math.PI / 2 });
/** On the path in front of the gate, facing the building. */
export const ARRIVAL_OUTSIDE: Arrival = { x: GATE.x, z: 17, y: 0, yaw: Math.PI };
