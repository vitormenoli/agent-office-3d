/**
 * Medieval castle dressing: stone-block masonry on the inner wall faces, battlements on the wall
 * tops, three round corner towers, heraldic banners and iron torch sconces. All static → Kit
 * instancing (the torch flames and their flickering lights live in Torches.tsx).
 */
import { BACK_WALL, BACK_WALL_OPENINGS, LEFT_WALL, LEFT_WALL_OPENINGS, SLAB, WALL } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { mulberry32 } from '../util/random.ts';
import type { Kit } from './kit.ts';
import { wallPieces } from './room.ts';

const T = WALL.thickness;
const H = WALL.height;

export interface WallMount {
  wall: 'back' | 'left';
  /** x on the back wall, z on the left wall. */
  u: number;
}

/** Torch sconces. `light` marks the ones that get a real (flickering) point light. */
export const TORCHES: (WallMount & { y: number; light: boolean })[] = [
  { wall: 'back', u: -7.0, y: 2.05, light: false },
  { wall: 'back', u: -0.95, y: 2.15, light: false },
  { wall: 'back', u: 3.3, y: 2.05, light: true },
  { wall: 'left', u: -2.95, y: 2.05, light: true },
  { wall: 'left', u: 2.9, y: 2.05, light: true },
  { wall: 'left', u: 7.0, y: 2.05, light: false },
];

/** Hanging banners: crimson or royal blue with a gold emblem. */
export const BANNERS: (WallMount & { color: 'crimson' | 'royal' })[] = [
  { wall: 'back', u: -5.6, color: 'royal' },
  { wall: 'back', u: 7.55, color: 'crimson' },
  { wall: 'left', u: -0.15, color: 'crimson' },
  { wall: 'left', u: 8.65, color: 'royal' },
];

/** Corner towers (outside the walkable floor). */
export const TOWERS = [
  { x: SLAB.minX - 0.55, z: SLAB.minZ - 0.55, r: 0.85 },
  { x: SLAB.maxX + 0.6, z: SLAB.minZ - 0.55, r: 0.85 },
  { x: SLAB.minX - 0.55, z: SLAB.maxZ + 0.6, r: 0.85 },
] as const;

/** Wall-face coordinates → world: depth `d` measured from the inner face into the room. */
function onWall(kit: Kit, m: WallMount, y: number, d: number, f: () => void): void {
  if (m.wall === 'back') kit.push(m.u, y, BACK_WALL.z + d, 0);
  else kit.push(LEFT_WALL.x + d, y, m.u, Math.PI / 2);
  f();
  kit.pop();
}

/** `storey`: one floor of the building view, whose towers and battlements belong to the building. */
export function buildCastle(kit: Kit, storey = false): void {
  masonry(kit);
  if (!storey) {
    battlements(kit);
    for (const t of TOWERS) tower(kit, t.x, t.z, t.r);
  }
  for (const b of BANNERS) banner(kit, b);
  for (const t of TORCHES) sconce(kit, t);
}

export interface StoneRun {
  /** Direction the wall runs along. */
  axis: 'x' | 'z';
  /** Position of the wall face on the other axis. */
  at: number;
  /** Side the blocks stick out to. */
  dir: 1 | -1;
  from: number;
  to: number;
  pieces: ReturnType<typeof wallPieces>;
  height: number;
}

/** Running-bond stone blocks on the inner faces, clipped around windows and the door. */
function masonry(kit: Kit): void {
  const rng = mulberry32(42);
  stoneBlocks(kit, rng, { axis: 'x', at: BACK_WALL.z, dir: 1, from: LEFT_WALL.x, to: BACK_WALL.to, pieces: wallPieces(LEFT_WALL.x, BACK_WALL.to, BACK_WALL_OPENINGS, H), height: H });
  stoneBlocks(kit, rng, { axis: 'z', at: LEFT_WALL.x, dir: 1, from: BACK_WALL.z, to: LEFT_WALL.to, pieces: wallPieces(BACK_WALL.z, LEFT_WALL.to, LEFT_WALL_OPENINGS, H), height: H });
}

/** Cover one face of a wall with stone blocks (decorative: skipped on low quality). */
export function stoneBlocks(kit: Kit, rng: () => number, run: StoneRun): void {
  const course = 0.3;
  const tones = [PALETTE.stone, PALETTE.stoneDark, PALETTE.stoneLight, PALETTE.wall, PALETTE.wallWarm];
  for (let row = 0; row * course < run.height - 0.01; row++) {
    const y0 = row * course;
    const y1 = Math.min(run.height, y0 + course);
    let u = run.from - (row % 2 === 0 ? 0 : 0.3);
    while (u < run.to) {
      const len = 0.5 + rng() * 0.25;
      const tone = tones[Math.floor(rng() * tones.length)];
      const depth = 0.02 + rng() * 0.02;
      const face = run.at + (run.dir * depth) / 2;
      for (const p of run.pieces) {
        // clip the block to every solid piece it overlaps (handles openings)
        const a = Math.max(u, p.u0);
        const b = Math.min(u + len, p.u1);
        const ya = Math.max(y0, p.y0);
        const yb = Math.min(y1, p.y1);
        if (b - a < 0.08 || yb - ya < 0.08) continue;
        const bw = b - a - 0.035;
        const bh = yb - ya - 0.035;
        const cu = (a + b) / 2;
        const cy = (ya + yb) / 2;
        if (run.axis === 'x') kit.box('matte', tone, bw, bh, depth, cu, cy, face, { cast: false, detail: true });
        else kit.box('matte', tone, depth, bh, bw, face, cy, cu, { cast: false, detail: true });
      }
      u += len;
    }
  }
}

/** Crenellations: a walkway cap plus merlons along both wall tops. */
function battlements(kit: Kit): void {
  const capH = 0.08;
  const merlonW = 0.42;
  const merlonH = 0.36;
  const step = 0.84;
  const bz = BACK_WALL.z - T / 2;
  const lx = LEFT_WALL.x - T / 2;
  const depth = T + 0.12;
  // walkway caps
  kit.box('matte', PALETTE.stoneDark, BACK_WALL.to - BACK_WALL.from + 0.12, capH, depth, (BACK_WALL.from + BACK_WALL.to) / 2, H + capH / 2, bz, { cast: false });
  kit.box('matte', PALETTE.stoneDark, depth, capH, LEFT_WALL.to - BACK_WALL.z + 0.2, lx, H + capH / 2, (BACK_WALL.z - 0.2 + LEFT_WALL.to) / 2, { cast: false });
  const top = H + capH + merlonH / 2;
  for (let x = BACK_WALL.from + merlonW / 2; x <= BACK_WALL.to - merlonW / 2 + 1e-3; x += step) {
    kit.box('matte', PALETTE.stone, merlonW, merlonH, depth, x, top, bz);
  }
  for (let z = BACK_WALL.z + step; z <= LEFT_WALL.to - merlonW / 2 + 1e-3; z += step) {
    kit.box('matte', PALETTE.stone, depth, merlonH, merlonW, lx, top, z);
  }
}

/** Round tower: stone drum from below the slab, corbel ring, merlons and a slate cone roof. */
function tower(kit: Kit, x: number, z: number, r: number): void {
  const base = -SLAB.thickness - 0.25;
  const top = H + 1.1;
  const h = top - base;
  kit.cyl('matte', PALETTE.stone, r, r * 1.06, h, x, base + h / 2, z, { seg: 20 });
  // stone courses (thin darker rings)
  for (let y = 0.6; y < top - 0.2; y += 0.6) kit.cyl('matte', PALETTE.stoneDark, r + 0.012, r + 0.012, 0.04, x, y, z, { seg: 20, cast: false, detail: true });
  // arrow slits
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    kit.box('matte', PALETTE.charcoal, 0.08, 0.55, 0.06, x + Math.sin(a) * r, H * 0.62, z + Math.cos(a) * r, { ry: a, cast: false });
  }
  // corbel ring + crenellations
  kit.cyl('matte', PALETTE.stoneDark, r + 0.14, r, 0.22, x, top + 0.11, z, { seg: 20 });
  const n = 10;
  for (let i = 0; i < n; i++) {
    if (i % 2) continue;
    const a = (i / n) * Math.PI * 2;
    kit.box('matte', PALETTE.stone, 0.36, 0.34, 0.2, x + Math.sin(a) * (r + 0.04), top + 0.39, z + Math.cos(a) * (r + 0.04), { ry: a });
  }
  // conical slate roof + gold finial + pennant
  kit.cyl('satin', '#3c4668', 0, r * 0.95, 1.3, x, top + 0.87, z, { seg: 20 });
  kit.sphere('metal', PALETTE.gold, 0.07, 0.07, 0.07, x, top + 1.56, z);
  kit.cyl('metal', PALETTE.metal, 0.015, 0.015, 0.7, x, top + 1.9, z, { cast: false });
  kit.box('fabric', PALETTE.sage, 0.42, 0.2, 0.02, x + 0.22, top + 2.12, z, { cast: false });
}

function banner(kit: Kit, b: (typeof BANNERS)[number]): void {
  const cloth = b.color === 'crimson' ? PALETTE.sage : PALETTE.teal;
  const dark = b.color === 'crimson' ? PALETTE.sageDark : PALETTE.tealDark;
  const w = 0.62;
  const h = 1.05;
  const yTop = H - 0.1;
  onWall(kit, b, 0, 0, () => {
    // iron rod with gold end caps
    kit.cyl('metal', PALETTE.metal, 0.018, 0.018, w + 0.16, 0, yTop, 0.06, { rz: Math.PI / 2, cast: false });
    kit.sphere('metal', PALETTE.gold, 0.03, 0.03, 0.03, -(w + 0.16) / 2, yTop, 0.06, { cast: false });
    kit.sphere('metal', PALETTE.gold, 0.03, 0.03, 0.03, (w + 0.16) / 2, yTop, 0.06, { cast: false });
    // cloth with gold borders and a swallow-tail bottom
    kit.box('fabric', cloth, w, h, 0.02, 0, yTop - h / 2, 0.05, { cast: false });
    kit.box('fabric', dark, w - 0.12, h - 0.2, 0.004, 0, yTop - h / 2 + 0.02, 0.062, { cast: false });
    kit.box('satin', PALETTE.gold, w, 0.035, 0.024, 0, yTop - 0.06, 0.05, { cast: false });
    kit.box('satin', PALETTE.gold, w, 0.035, 0.024, 0, yTop - h + 0.02, 0.05, { cast: false });
    const tail = 0.22;
    kit.box('fabric', cloth, w / 2 * 0.72, tail, 0.02, -w / 4, yTop - h - tail / 2 + 0.02, 0.05, { rz: -0.18, cast: false });
    kit.box('fabric', cloth, w / 2 * 0.72, tail, 0.02, w / 4, yTop - h - tail / 2 + 0.02, 0.05, { rz: 0.18, cast: false });
    // emblem: gold lozenge with a smaller cloth lozenge inside and a crown-ish bar on top
    const ey = yTop - h * 0.48;
    kit.box('satin', PALETTE.gold, 0.26, 0.26, 0.01, 0, ey, 0.068, { rz: Math.PI / 4, cast: false });
    kit.box('fabric', cloth, 0.13, 0.13, 0.01, 0, ey, 0.074, { rz: Math.PI / 4, cast: false });
    kit.box('satin', PALETTE.gold, 0.2, 0.045, 0.01, 0, ey + 0.26, 0.068, { cast: false });
    for (const dx of [-0.08, 0, 0.08]) kit.box('satin', PALETTE.gold, 0.035, 0.06, 0.01, dx, ey + 0.3, 0.068, { cast: false });
  });
}

function sconce(kit: Kit, t: (typeof TORCHES)[number]): void {
  onWall(kit, t, t.y, 0, () => {
    // wall plate + bracket arm
    kit.box('metal', PALETTE.graphite, 0.16, 0.26, 0.03, 0, -0.12, 0.015, { cast: false });
    kit.box('metal', PALETTE.graphite, 0.04, 0.04, 0.2, 0, -0.18, 0.11, { rx: -0.5, cast: false });
    // cup + wooden torch handle (flame is animated in Torches.tsx)
    kit.cyl('metal', PALETTE.graphite, 0.06, 0.035, 0.08, 0, -0.02, 0.18, { cast: false });
    kit.cyl('satin', PALETTE.walnut, 0.03, 0.022, 0.26, 0, -0.1, 0.18, { cast: false });
    kit.cyl('matte', PALETTE.charcoal, 0.045, 0.04, 0.05, 0, 0.045, 0.18, { cast: false });
  });
}

/** World position of a torch flame (used by Torches.tsx). */
export function torchFlamePosition(t: (typeof TORCHES)[number]): [number, number, number] {
  const d = 0.18;
  const y = t.y + 0.13;
  return t.wall === 'back' ? [t.u, y, BACK_WALL.z + d] : [LEFT_WALL.x + d, y, t.u];
}
