/**
 * Space station dressing: wall ribs and panel seams, light tubes, a radar dish and an antenna on
 * the wall tops, and engine pods under the slab. All static → Kit instancing. The stars and the
 * planet around the diorama live in SpaceBackdrop.tsx.
 */
import { BACK_WALL, BACK_WALL_OPENINGS, LEFT_WALL, LEFT_WALL_OPENINGS, SLAB, WALL, type Opening } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import type { Kit } from './kit.ts';

const T = WALL.thickness;
const H = WALL.height;

/** True when a vertical rib of half-width `r` at `u` would cross a window or the door. */
function hitsOpening(u: number, openings: readonly Opening[], r = 0.12): boolean {
  return openings.some((o) => u + r > o.from && u - r < o.to);
}

/** `storey`: one floor of the building view, whose roof and base belong to the building. */
export function buildStation(kit: Kit, storey = false): void {
  ribs(kit);
  if (storey) return;
  roofLine(kit);
  engines(kit);
}

function ribs(kit: Kit): void {
  const step = 1.3;
  for (let x = LEFT_WALL.x + 0.65; x < BACK_WALL.to; x += step) {
    if (hitsOpening(x, BACK_WALL_OPENINGS)) continue;
    kit.rbox('satin', PALETTE.stone, 0.14, H, 0.07, 0.02, x, H / 2, BACK_WALL.z + 0.035, { cast: false });
    kit.box('glow', PALETTE.torch, 0.018, H * 0.42, 0.006, x, H * 0.72, BACK_WALL.z + 0.073, { cast: false, detail: true });
  }
  for (let z = BACK_WALL.z + 0.65; z < LEFT_WALL.to; z += step) {
    if (hitsOpening(z, LEFT_WALL_OPENINGS)) continue;
    kit.rbox('satin', PALETTE.stone, 0.07, H, 0.14, 0.02, LEFT_WALL.x + 0.035, H / 2, z, { cast: false });
    kit.box('glow', PALETTE.torch, 0.006, H * 0.42, 0.018, LEFT_WALL.x + 0.073, H * 0.72, z, { cast: false, detail: true });
  }
}

/** Rounded pipes along the wall tops, with a radar dish and an antenna in the corner. */
function roofLine(kit: Kit): void {
  const bz = BACK_WALL.z - T / 2;
  const lx = LEFT_WALL.x - T / 2;
  const w = BACK_WALL.to - BACK_WALL.from;
  const d = LEFT_WALL.to - BACK_WALL.z;
  kit.cyl('metal', PALETTE.chrome, 0.15, 0.15, w, (BACK_WALL.from + BACK_WALL.to) / 2, H + 0.16, bz, { rz: Math.PI / 2, seg: 14 });
  kit.cyl('metal', PALETTE.chrome, 0.15, 0.15, d, lx, H + 0.16, (BACK_WALL.z + LEFT_WALL.to) / 2, { rx: Math.PI / 2, seg: 14 });
  for (let x = BACK_WALL.from + 1; x < BACK_WALL.to; x += 2) kit.cyl('satin', PALETTE.graphiteSoft, 0.18, 0.18, 0.14, x, H + 0.16, bz, { rz: Math.PI / 2, seg: 14, cast: false });
  for (let z = BACK_WALL.z + 2; z < LEFT_WALL.to; z += 2) kit.cyl('satin', PALETTE.graphiteSoft, 0.18, 0.18, 0.14, lx, H + 0.16, z, { rx: Math.PI / 2, seg: 14, cast: false });

  // radar dish, turned sideways so the isometric camera sees its bowl in profile
  kit.push(BACK_WALL.to - 2.2, H + 0.3, bz, -0.55);
  kit.cyl('metal', PALETTE.metal, 0.07, 0.1, 0.7, 0, 0.35, 0);
  kit.cyl('satin', PALETTE.stone, 0.85, 0.22, 0.34, 0.12, 0.95, 0, { rz: -1.05, seg: 24 });
  kit.cyl('satin', PALETTE.graphiteSoft, 0.7, 0.7, 0.02, 0.27, 1.03, 0, { rz: -1.05, seg: 24, cast: false });
  kit.cyl('metal', PALETTE.metal, 0.02, 0.02, 0.6, 0.5, 1.17, 0, { rz: -1.05, cast: false });
  kit.sphere('glow', PALETTE.terracotta, 0.08, 0.08, 0.08, 0.78, 1.33, 0, { cast: false });
  kit.pop();

  // antenna mast on the far corner
  kit.cyl('metal', PALETTE.metal, 0.03, 0.06, 2.1, lx, H + 1.2, bz);
  for (const y of [0.9, 1.4, 1.8]) kit.box('metal', PALETTE.metal, 0.7 - y * 0.25, 0.025, 0.025, lx, H + y, bz, { ry: Math.PI / 4, cast: false });
  kit.sphere('glow', PALETTE.terracotta, 0.08, 0.08, 0.08, lx, H + 2.3, bz, { cast: false });
}

/** Engine pods hanging from the front edges, so the slab reads as a floating station. */
function engines(kit: Kit): void {
  const y = -SLAB.thickness - 0.62;
  const spots: [number, number][] = [
    [SLAB.minX + 3, SLAB.maxZ - 1.2],
    [0, SLAB.maxZ - 1.2],
    [SLAB.maxX - 3, SLAB.maxZ - 1.2],
    [SLAB.maxX - 1.2, 0],
    [SLAB.maxX - 1.2, SLAB.minZ + 3],
  ];
  for (const [x, z] of spots) {
    kit.cyl('metal', PALETTE.metal, 0.62, 0.46, 0.7, x, y, z, { seg: 20, cast: false });
    kit.torus('satin', PALETTE.graphiteSoft, 0.56, 0.06, x, y + 0.1, z, { rx: Math.PI / 2, cast: false });
    kit.cyl('glow', PALETTE.torch, 0.4, 0.3, 0.12, x, y - 0.38, z, { seg: 20, cast: false });
  }
}
