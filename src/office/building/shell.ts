/**
 * Closed shell of one storey (front facade, ceiling slab, stair tower) and the roof of the whole
 * building, per theme. Every function draws in the frame of its storey: y = 0 is its floor.
 */
import * as THREE from 'three';
import { BACK_WALL, BACK_WALL_OPENINGS, LEFT_WALL, LEFT_WALL_OPENINGS, WALL, type Opening } from '../layout.ts';
import { activeTheme, BRAND, PALETTE } from '../materials.ts';
import type { ThemeId } from '../themes.ts';
import { mulberry32 } from '../util/random.ts';
import { stoneBlocks } from '../furniture/castle.ts';
import { unitPyramid, type Kit } from '../furniture/kit.ts';
import { wallPieces } from '../furniture/room.ts';
import { CASTLE_TOWERS, facadeOpenings, FRONT_WALL, RIGHT_WALL, SHELL, STAIRS, STOREY } from './plan.ts';

const H = WALL.height;
const T = 0.2;
const CX = (SHELL.minX + SHELL.maxX) / 2;
const CZ = (SHELL.minZ + SHELL.maxZ) / 2;
const W = SHELL.maxX - SHELL.minX;
const D = SHELL.maxZ - SHELL.minZ;

interface Look {
  wall: string;
  slab: string;
  ceiling: string;
  frame: string;
  tower: string;
  step: string;
}

const LOOKS: Record<ThemeId, () => Look> = {
  office: () => ({ wall: PALETTE.wall, slab: '#d9d2c6', ceiling: '#e6dfd2', frame: PALETTE.graphite, tower: PALETTE.wallSage, step: PALETTE.oak }),
  castle: () => ({ wall: '#756e63', slab: PALETTE.stoneDark, ceiling: '#6f5a44', frame: PALETTE.walnutDark, tower: PALETTE.stoneDark, step: PALETTE.stone }),
  space: () => ({ wall: PALETTE.wall, slab: PALETTE.stoneDark, ceiling: '#8f9db3', frame: PALETTE.graphite, tower: PALETTE.wallSage, step: PALETTE.metal }),
};

/** A pane of glass of the facade (drawn by Building.tsx with one transparent material). */
export interface Pane {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  ry: number;
}

/* --------------------------------- Facade --------------------------------- */

/** The two front walls, the ones the open diorama leaves out. Returns the glass panes. */
export function buildFacade(kit: Kit, level: number): Pane[] {
  const theme = activeTheme();
  const c = LOOKS[theme]();
  const panes: Pane[] = [];
  const rng = mulberry32(700 + level);
  for (const wall of ['front', 'right'] as const) {
    const front = wall === 'front';
    const run = front ? FRONT_WALL : RIGHT_WALL;
    const mid = (front ? FRONT_WALL.z : RIGHT_WALL.x) + T / 2;
    const openings = facadeOpenings(theme, wall, level);
    const pieces = wallPieces(run.from, run.to, openings, H);
    const box = (finish: 'matte' | 'satin' | 'glow', color: string, len: number, h: number, depth: number, u: number, y: number, off = 0, cast = true) =>
      front ? kit.box(finish, color, len, h, depth, u, y, mid + off, { cast }) : kit.box(finish, color, depth, h, len, mid + off, y, u, { cast });
    for (const p of pieces) box('matte', c.wall, p.u1 - p.u0, p.y1 - p.y0, T, (p.u0 + p.u1) / 2, (p.y0 + p.y1) / 2);
    if (theme === 'castle') {
      stoneBlocks(kit, rng, { axis: front ? 'x' : 'z', at: mid + T / 2, dir: 1, from: run.from, to: run.to, pieces, height: H });
      stoneBlocks(kit, rng, { axis: front ? 'x' : 'z', at: mid - T / 2, dir: -1, from: run.from, to: run.to, pieces, height: H });
    }
    for (const o of openings) {
      const len = o.to - o.from;
      const u = (o.from + o.to) / 2;
      const h = o.top - o.bottom;
      const y = (o.top + o.bottom) / 2;
      const f = theme === 'office' ? 0.05 : 0.08;
      for (const s of [-1, 1]) box('satin', c.frame, f, h, T + 0.06, u + s * (len / 2 - f / 2), y, 0, false);
      box('satin', c.frame, len, f, T + 0.06, u, o.top - f / 2, 0, false);
      if (o.kind === 'door') {
        gate(kit, o, theme);
        continue;
      }
      box('satin', c.frame, len, f, T + 0.06, u, o.bottom + f / 2, 0, false);
      if (theme !== 'office') box('satin', c.frame, 0.04, h, 0.05, u, y, 0, false);
      if (theme === 'castle') box('satin', c.frame, len, 0.04, 0.05, u, o.bottom + h * 0.62, 0, false);
      panes.push(front ? { x: u, y, z: mid, w: len, h, ry: 0 } : { x: mid, y, z: u, w: len, h, ry: Math.PI / 2 });
    }
    if (theme === 'space')
      for (const p of pieces) if (p.y0 < 0.3 && p.y1 > 0.34) box('glow', PALETTE.torch, p.u1 - p.u0, 0.05, 0.02, (p.u0 + p.u1) / 2, 0.32, T / 2 + 0.01, false);
  }
  return panes;
}

/** Ground floor entrance: open double door with a canopy that fits the theme. */
function gate(kit: Kit, o: Opening, theme: ThemeId): void {
  const u = (o.from + o.to) / 2;
  const w = o.to - o.from;
  const z = SHELL.maxZ;
  const leaf = theme === 'castle' ? PALETTE.walnut : theme === 'space' ? PALETTE.stone : PALETTE.graphiteSoft;
  for (const s of [-1, 1]) {
    // leaves swung outwards, clear of the opening
    kit.push(u + s * (w / 2 + 0.03), 0, z + 0.02, 0);
    kit.box('satin', leaf, 0.08, o.top - 0.06, w / 2, s * 0.04, o.top / 2, w / 4);
    if (theme === 'castle') for (const y of [0.5, 1.9]) kit.box('metal', PALETTE.graphite, 0.1, 0.08, w / 2 - 0.04, s * 0.04, y, w / 4, { cast: false });
    kit.pop();
  }
  if (theme === 'castle') {
    // stone arch with the royal shield, the raised portcullis peeking under it
    kit.box('matte', PALETTE.stoneLight, 0.5, o.top + 0.5, 0.5, u - w / 2 - 0.38, (o.top + 0.5) / 2, z + 0.1);
    kit.box('matte', PALETTE.stoneLight, 0.5, o.top + 0.5, 0.5, u + w / 2 + 0.38, (o.top + 0.5) / 2, z + 0.1);
    kit.box('matte', PALETTE.stoneLight, w + 1.26, 0.5, 0.56, u, o.top + 0.26, z + 0.1);
    for (let i = 0; i < 6; i++) kit.cyl('metal', PALETTE.graphite, 0.035, 0.035, 0.4, u - w / 2 + 0.2 + i * 0.36, o.top - 0.16, z - 0.1, { seg: 6, cast: false });
    kit.box('fabric', PALETTE.sage, 0.5, 0.42, 0.05, u, o.top + 0.27, z + 0.4, { cast: false });
    kit.box('satin', PALETTE.gold, 0.2, 0.2, 0.05, u, o.top + 0.27, z + 0.42, { rz: Math.PI / 4, cast: false });
  } else {
    kit.rbox('satin', theme === 'space' ? PALETTE.stoneLight : PALETTE.graphite, w + 1.2, 0.14, 1.5, 0.05, u, o.top + 0.16, z + 0.7);
    kit.box('glow', theme === 'space' ? PALETTE.torch : BRAND, w + 1.1, 0.03, 0.02, u, o.top + 0.16, z + 1.46, { cast: false });
    for (const s of [-1, 1]) kit.cyl('metal', PALETTE.metal, 0.04, 0.04, o.top + 0.1, u + s * (w / 2 + 0.45), (o.top + 0.1) / 2, z + 1.3, { seg: 8 });
  }
}

/** Outer faces of the walls that already exist in the open office (back and left). */
function buildOuterWalls(kit: Kit, level: number): void {
  if (activeTheme() !== 'castle') return;
  const rng = mulberry32(900 + level);
  stoneBlocks(kit, rng, { axis: 'x', at: SHELL.minZ, dir: -1, from: SHELL.minX, to: SHELL.maxX, pieces: wallPieces(BACK_WALL.from, BACK_WALL.to, BACK_WALL_OPENINGS, H), height: H });
  stoneBlocks(kit, rng, { axis: 'z', at: SHELL.minX, dir: -1, from: SHELL.minZ, to: SHELL.maxZ, pieces: wallPieces(BACK_WALL.z, LEFT_WALL.to, LEFT_WALL_OPENINGS, H), height: H });
}

/* --------------------------------- Ceiling -------------------------------- */

/** Unlit color for a 'glow' box without the bloom boost. */
const unlit = (kit: Kit, color: string): string => `#${new THREE.Color(color).multiplyScalar(1 / kit.glow).getHexString()}`;

/** Ceiling of a storey: also the floor slab of the next one and a band on the facade. */
export function buildCeiling(kit: Kit): void {
  const theme = activeTheme();
  const c = LOOKS[theme]();
  const h = STOREY - H;
  // No shadow: the sun keeps lighting every storey, like the open office.
  kit.box('matte', c.slab, W + 0.1, h - 0.004, D + 0.1, CX, H + h / 2 - 0.002, CZ, { cast: false });
  // Seen from below no light of the scene reaches it, so the ceiling is unlit.
  kit.box('glow', unlit(kit, c.ceiling), W - 0.6, 0.008, D - 0.6, CX, H - 0.006, CZ, { cast: false });
  kit.box('matte', c.tower, STAIRS.maxX - STAIRS.minX + 0.4, h - 0.004, 0.2, (STAIRS.minX + STAIRS.maxX) / 2 - 0.1, H + h / 2, STAIRS.minZ - 0.1, { cast: false });
  kit.box('matte', c.tower, STAIRS.maxX - STAIRS.minX + 0.4, h - 0.004, 0.2, (STAIRS.minX + STAIRS.maxX) / 2 - 0.1, H + h / 2, STAIRS.maxZ + 0.1, { cast: false });
  kit.box('matte', c.tower, 0.2, h - 0.004, STAIRS.maxZ - STAIRS.minZ, STAIRS.minX - 0.1, H + h / 2, (STAIRS.minZ + STAIRS.maxZ) / 2, { cast: false });
  if (theme === 'castle') {
    for (let x = -11; x <= 12; x += 3.8) kit.box('satin', PALETTE.walnutDark, 0.24, 0.2, D - 0.5, x, H - 0.1, CZ, { cast: false });
    kit.box('matte', PALETTE.stoneLight, W + 0.3, 0.1, D + 0.3, CX, STOREY - 0.06, CZ, { cast: false });
  } else {
    const light = theme === 'space' ? '#dff2ff' : '#fff3df';
    for (const x of [-9.6, -3.4, 2.0, 8.4]) for (const z of [-6, 2.6]) kit.box('glow', light, 1.8, 0.03, 0.5, x, H - 0.02, z, { cast: false });
    if (theme === 'space') kit.box('glow', PALETTE.torch, W + 0.14, 0.05, D + 0.14, CX, H + h / 2, CZ, { cast: false });
  }
}

/* ------------------------------- Stair tower ------------------------------ */

const STEPS = 10;

/** One storey of the stair tower; `top` leaves out the flights that would go through the roof. */
export function buildStairs(kit: Kit, level: number, top: boolean): void {
  const s = STAIRS;
  const c = LOOKS[activeTheme()]();
  const castle = activeTheme() === 'castle';
  buildOuterWalls(kit, level);
  const cz = (s.minZ + s.maxZ) / 2;
  const len = s.maxX - s.minX;
  const walls: [number, number, number, number, number, number][] = [
    [len + 0.2, H, 0.2, (s.minX + s.maxX) / 2 - 0.1, H / 2, s.minZ - 0.1],
    [len + 0.2, H, 0.2, (s.minX + s.maxX) / 2 - 0.1, H / 2, s.maxZ + 0.1],
  ];
  for (const [w, h, d, x, y, z] of walls) kit.box('matte', c.tower, w, h, d, x, y, z);
  // end wall with a tall slit window
  kit.box('matte', c.tower, 0.2, H, 0.95, s.minX - 0.1, H / 2, s.minZ + 0.475);
  kit.box('matte', c.tower, 0.2, H, 0.95, s.minX - 0.1, H / 2, s.maxZ - 0.475);
  kit.box('matte', c.tower, 0.2, 0.9, 0.7, s.minX - 0.1, 0.45, cz);
  kit.box('matte', c.tower, 0.2, 0.4, 0.7, s.minX - 0.1, H - 0.2, cz);
  if (castle) {
    const rng = mulberry32(1100 + level);
    const solid = [{ u0: s.minX - 0.2, u1: s.maxX, y0: 0, y1: H }];
    for (const [at, dir] of [[s.minZ - 0.2, -1], [s.maxZ + 0.2, 1]] as const) stoneBlocks(kit, rng, { axis: 'x', at, dir, from: s.minX - 0.2, to: s.maxX, pieces: solid, height: H });
  }

  // landings
  const run = s.landingX - s.turnX;
  const lane = s.railMinZ - s.minZ;
  kit.box('satin', c.step, s.maxX - s.landingX, 0.12, s.maxZ - s.minZ, (s.maxX + s.landingX) / 2, -0.062, cz, { cast: false });
  // light over the door side
  kit.box('glow', castle ? PALETTE.torch : '#fff0d6', 0.05, 0.3, 0.12, s.landingX + 0.7, 2.3, s.maxZ - 0.03, { cast: false });
  const zA = s.minZ + lane / 2;
  const zB = s.maxZ - lane / 2;
  const railH = 0.9;
  if (top) {
    kit.box('satin', c.frame, 0.05, 0.06, lane, s.landingX, railH, zA, { cast: false });
    for (const z of [s.minZ + 0.1, zA, s.railMinZ]) kit.cyl('metal', PALETTE.metal, 0.02, 0.02, railH, s.landingX, railH / 2, z, { seg: 6, cast: false });
    return;
  }
  const rise = STOREY / 2 / STEPS;
  const tread = run / STEPS;
  for (let i = 0; i < STEPS; i++) {
    kit.box('satin', c.step, tread + 0.02, rise + 0.06, lane, s.landingX - (i + 0.5) * tread, (i + 1) * rise - (rise + 0.06) / 2, zA, { cast: false });
    kit.box('satin', c.step, tread + 0.02, rise + 0.06, lane, s.turnX + (i + 0.5) * tread, STOREY / 2 + (i + 1) * rise - (rise + 0.06) / 2, zB, { cast: false });
  }
  kit.box('satin', c.step, s.turnX - s.minX, 0.12, s.maxZ - s.minZ, (s.turnX + s.minX) / 2, STOREY / 2 - 0.062, cz, { cast: false });
  // handrails on both sides of the well
  const slope = Math.atan2(STOREY / 2, run);
  const long = Math.hypot(run, STOREY / 2);
  const mx = (s.landingX + s.turnX) / 2;
  kit.box('satin', c.frame, long, 0.06, 0.05, mx, STOREY / 4 + railH, s.railMinZ, { rz: -slope, cast: false });
  kit.box('satin', c.frame, long, 0.06, 0.05, mx, STOREY * 0.75 + railH, s.railMaxZ, { rz: slope, cast: false });
  for (let i = 0; i <= 5; i++) {
    const x = s.landingX - (i / 5) * run;
    kit.cyl('metal', PALETTE.metal, 0.018, 0.018, railH, x, (i / 5) * (STOREY / 2) + railH / 2, s.railMinZ, { seg: 6, cast: false });
    kit.cyl('metal', PALETTE.metal, 0.018, 0.018, railH, x, STOREY - (i / 5) * (STOREY / 2) + railH / 2, s.railMaxZ, { seg: 6, cast: false });
  }
}

/* ---------------------------------- Roof ---------------------------------- */

/** Everything above the last ceiling. y = 0 is the top of the roof slab. */
export function buildRoof(kit: Kit, height: number): void {
  const theme = activeTheme();
  if (theme === 'castle') castleRoof(kit, height);
  else if (theme === 'space') spaceRoof(kit);
  else officeRoof(kit);
  // lid of the stair tower
  const s = STAIRS;
  const c = LOOKS[theme]();
  kit.box('matte', c.slab, s.maxX - s.minX + 0.5, 0.16, s.maxZ - s.minZ + 0.7, (s.minX + s.maxX) / 2 - 0.05, 0.06, (s.minZ + s.maxZ) / 2);
}

function parapet(kit: Kit, color: string, h: number, t = 0.24): void {
  kit.box('matte', color, W, h, t, CX, h / 2, SHELL.minZ + t / 2);
  kit.box('matte', color, W, h, t, CX, h / 2, SHELL.maxZ - t / 2);
  kit.box('matte', color, t, h, D, SHELL.minX + t / 2, h / 2, CZ);
  kit.box('matte', color, t, h, D, SHELL.maxX - t / 2, h / 2, CZ);
}

function officeRoof(kit: Kit): void {
  parapet(kit, PALETTE.wall, 0.7);
  kit.box('matte', '#8b8f8a', W - 0.5, 0.02, D - 0.5, CX, 0.012, CZ, { cast: false });
  // cooling units
  for (const [x, z] of [[-8, -5], [-5, -5], [-8, -2]]) {
    kit.rbox('satin', PALETTE.plasticWhite, 2, 1.1, 1.6, 0.06, x, 0.62, z);
    kit.cyl('satin', PALETTE.graphite, 0.55, 0.55, 0.06, x, 1.2, z, { seg: 20, cast: false });
  }
  // terrace: planters, table and string of lights
  for (const x of [1, 4.5, 8, 11.5]) {
    kit.rbox('satin', PALETTE.walnut, 1.8, 0.5, 0.6, 0.04, x, 0.27, 7.9);
    kit.ico('foliage', PALETTE.foliage[1], 0.42, x - 0.4, 0.75, 7.9, { detail1: true });
    kit.ico('foliage', PALETTE.foliage[3], 0.36, x + 0.4, 0.7, 7.9, { detail1: true });
  }
  kit.box('satin', PALETTE.oak, 8, 0.05, 5.5, 7.5, 0.04, 3.6, { cast: false });
  for (const [x, color] of [[5.5, PALETTE.mustard], [9.5, PALETTE.teal]] as const) {
    kit.cyl('satin', PALETTE.oakLight, 0.55, 0.55, 0.05, x, 0.78, 3.6, { seg: 20 });
    kit.cyl('metal', PALETTE.graphite, 0.04, 0.04, 2.3, x, 1.2, 3.6, { seg: 8 });
    kit.cyl('fabric', color, 0.05, 1.5, 0.5, x, 2.45, 3.6, { seg: 8 });
  }
  // helipad
  kit.cyl('matte', '#3f4643', 3.2, 3.2, 0.05, 6.5, 0.05, -4.4, { seg: 36, cast: false });
  kit.torus('matte', '#f4f4ef', 2.7, 0.06, 6.5, 0.08, -4.4, { rx: Math.PI / 2, cast: false });
  for (const s of [-1, 1]) kit.box('matte', '#f4f4ef', 0.35, 0.02, 2, 6.5 + s * 0.65, 0.09, -4.4, { cast: false });
  kit.box('matte', '#f4f4ef', 1.1, 0.02, 0.35, 6.5, 0.09, -4.4, { cast: false });
}

function castleRoof(kit: Kit, height: number): void {
  const merlon = (x: number, z: number, along: boolean) => kit.box('matte', PALETTE.stone, along ? 0.6 : 0.4, 0.6, along ? 0.4 : 0.6, x, 0.8, z);
  parapet(kit, PALETTE.stoneDark, 0.5, 0.4);
  for (let x = SHELL.minX + 0.8; x < SHELL.maxX; x += 1.2) for (const z of [SHELL.minZ + 0.2, SHELL.maxZ - 0.2]) merlon(x, z, true);
  for (let z = SHELL.minZ + 0.8; z < SHELL.maxZ; z += 1.2) for (const x of [SHELL.minX + 0.2, SHELL.maxX - 0.2]) merlon(x, z, false);
  kit.box('matte', PALETTE.stone, W - 0.8, 0.02, D - 0.8, CX, 0.012, CZ, { cast: false });
  // the keep: a smaller block with a steep slate roof in the middle of the battlements
  const kx = -1.5;
  const kz = -2;
  kit.box('matte', PALETTE.stoneDark, 9, 3, 7, kx, 1.5, kz);
  stoneBlocks(kit, mulberry32(77), { axis: 'x', at: kz + 3.5, dir: 1, from: kx - 4.5, to: kx + 4.5, pieces: [{ u0: kx - 4.5, u1: kx + 4.5, y0: 0, y1: 3 }], height: 3 });
  stoneBlocks(kit, mulberry32(78), { axis: 'z', at: kx + 4.5, dir: 1, from: kz - 3.5, to: kz + 3.5, pieces: [{ u0: kz - 3.5, u1: kz + 3.5, y0: 0, y1: 3 }], height: 3 });
  for (const x of [-3, 0, 3]) kit.box('glow', '#ffcf7a', 0.6, 1, 0.06, kx + x, 1.6, kz + 3.54, { cast: false });
  for (const z of [-1.8, 1.8]) kit.box('glow', '#ffcf7a', 0.06, 1, 0.6, kx + 4.54, 1.6, kz + z, { cast: false });
  kit.push(kx, 3, kz, 0);
  kit.part(unitPyramid(), 'pyramid', 'satin', '#3c4668', 0, 1.7, 0, 10, 3.4, 8);
  kit.cyl('metal', PALETTE.metal, 0.04, 0.04, 2, 0, 4.2, 0, { seg: 6 });
  kit.box('fabric', PALETTE.sage, 1.3, 0.6, 0.04, 0.68, 4.8, 0);
  kit.sphere('metal', PALETTE.gold, 0.12, 0.12, 0.12, 0, 5.25, 0);
  kit.pop();
  for (const t of CASTLE_TOWERS) towerCrown(kit, t.x, t.z, t.r, height);
}

function towerCrown(kit: Kit, x: number, z: number, r: number, height: number): void {
  const top = 1.6;
  kit.cyl('matte', PALETTE.stone, r, r, top, x, top / 2, z, { seg: 20 });
  kit.cyl('matte', PALETTE.stoneDark, r + 0.2, r, 0.3, x, top + 0.15, z, { seg: 20 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    kit.box('matte', PALETTE.stone, 0.5, 0.45, 0.26, x + Math.sin(a) * (r + 0.05), top + 0.52, z + Math.cos(a) * (r + 0.05), { ry: a });
  }
  const cone = 2 + (height > STOREY * 3 ? 0.6 : 0);
  kit.cyl('satin', '#3c4668', 0, r * 1.02, cone, x, top + 0.3 + cone / 2, z, { seg: 20 });
  kit.sphere('metal', PALETTE.gold, 0.09, 0.09, 0.09, x, top + 0.34 + cone, z);
  kit.cyl('metal', PALETTE.metal, 0.02, 0.02, 1, x, top + 0.8 + cone, z, { cast: false });
  kit.box('fabric', PALETTE.sage, 0.7, 0.32, 0.03, x + 0.36, top + 1.12 + cone, z, { cast: false });
}

/** One storey of the round towers. `front` picks the one next to the camera, which the facade owns. */
export function buildTowers(kit: Kit, front: boolean): void {
  if (activeTheme() !== 'castle') return;
  CASTLE_TOWERS.forEach((t, i) => {
    if ((i === 3) !== front) return;
    kit.cyl('matte', PALETTE.stone, t.r, t.r, STOREY, t.x, STOREY / 2, t.z, { seg: 20 });
    for (let y = 0.5; y < STOREY; y += 0.7) kit.cyl('matte', PALETTE.stoneDark, t.r + 0.014, t.r + 0.014, 0.05, t.x, y, t.z, { seg: 20, cast: false, detail: true });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      kit.box('matte', PALETTE.charcoal, 0.12, 0.8, 0.06, t.x + Math.sin(a) * t.r, 1.8, t.z + Math.cos(a) * t.r, { ry: a, cast: false });
    }
  });
}

function spaceRoof(kit: Kit): void {
  parapet(kit, PALETTE.stoneLight, 0.4);
  kit.box('satin', PALETTE.stoneDark, W - 0.5, 0.02, D - 0.5, CX, 0.012, CZ, { cast: false });
  // command dome
  kit.cyl('satin', PALETTE.stone, 3.6, 3.8, 0.9, -5, 0.45, -1, { seg: 32 });
  kit.sphere('gloss', PALETTE.teal, 3.4, 2.4, 3.4, -5, 0.9, -1, { seg: 32 });
  kit.torus('glow', PALETTE.torch, 3.62, 0.05, -5, 0.9, -1, { rx: Math.PI / 2, cast: false });
  // solar panels
  for (const z of [-5.5, -1.5, 2.5]) {
    kit.box('gloss', '#1c2f66', 5, 0.06, 2.6, 7, 1.1, z, { rx: 0.35 });
    for (let i = -2; i <= 2; i++) kit.box('metal', PALETTE.chrome, 0.04, 0.02, 2.6, 7 + i, 1.14, z, { rx: 0.35, cast: false });
    kit.cyl('metal', PALETTE.metal, 0.08, 0.1, 1.1, 7, 0.55, z, { seg: 10 });
  }
  // dish and mast
  kit.cyl('metal', PALETTE.metal, 0.1, 0.16, 1.4, 1.5, 0.7, 5.5);
  kit.cyl('satin', PALETTE.stoneLight, 1.4, 0.3, 0.5, 1.7, 1.7, 5.5, { rz: -0.8, seg: 24 });
  kit.cyl('metal', PALETTE.metal, 0.05, 0.1, 4, -11, 2, 6.5);
  kit.sphere('glow', PALETTE.terracotta, 0.16, 0.16, 0.16, -11, 4.1, 6.5, { cast: false });
}
