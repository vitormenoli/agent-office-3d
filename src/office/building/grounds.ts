/**
 * The grounds around the building: a village inside a palisade (castle), a street with a small
 * park (office) or a landing deck (space). Placement comes from props.ts. y = 0 is the ground.
 */
import { activeTheme, BRAND, PALETTE } from '../materials.ts';
import type { ThemeId } from '../themes.ts';
import { mulberry32 } from '../util/random.ts';
import { unitPyramid, type Kit } from '../furniture/kit.ts';
import { GATE, GROUNDS as G } from './plan.ts';
import { PROPS, type Prop, type PropKind } from './props.ts';

const CX = (G.minX + G.maxX) / 2;
const CZ = (G.minZ + G.maxZ) / 2;
const W = G.maxX - G.minX;
const D = G.maxZ - G.minZ;

export function buildGrounds(kit: Kit): void {
  const theme = activeTheme();
  TERRAIN[theme](kit);
  PROPS[theme].forEach((p, i) => {
    kit.push(p.x, 0, p.z, ((p.turn ?? 0) * Math.PI) / 2);
    DRAW[p.kind](kit, p, mulberry32(i * 31 + 7));
    kit.pop();
  });
}

/* --------------------------------- Terrain -------------------------------- */

const TERRAIN: Record<ThemeId, (kit: Kit) => void> = {
  castle(kit) {
    island(kit, '#5f7f45', '#54412f');
    const dirt = '#9a7a52';
    patch(kit, dirt, 3.4, G.maxZ - 9, GATE.x, (G.maxZ + 9) / 2);
    patch(kit, dirt, 14, 3, 2, 20.5);
    patch(kit, dirt, 3, 20, -17.5, 13);
    patch(kit, dirt, 9, 2.6, -13, 18.6);
    const rng = mulberry32(5);
    for (let i = 0; i < 46; i++) kit.cyl('matte', PALETTE.stoneLight, 0.24 + rng() * 0.2, 0.3 + rng() * 0.2, 0.04, GATE.x - 1.4 + rng() * 2.8, 0.035, 10 + rng() * 19, { seg: 7, cast: false, detail: true });
    for (let i = 0; i < 90; i++) {
      const x = G.minX + 1.5 + rng() * (W - 3);
      const z = G.minZ + 1.5 + rng() * (D - 3);
      if (x > -20 && x < 15 && z > -11 && z < 11) continue;
      if (rng() < 0.6) kit.cyl('foliage', PALETTE.foliage[Math.floor(rng() * 6)], 0, 0.06, 0.24, x, 0.12, z, { seg: 4, cast: false, detail: true });
      else kit.sphere('foliage', ['#f2d15c', '#e88fa8', '#f5f0e2'][Math.floor(rng() * 3)], 0.06, 0.06, 0.06, x, 0.12, z, { seg: 6, cast: false, detail: true });
    }
    palisade(kit);
  },
  office(kit) {
    island(kit, '#6d8f58', '#3a3f3a');
    const pave = '#c9c2b4';
    patch(kit, pave, 36, 5, -1.5, 12);
    patch(kit, pave, 13, 11, -4, 18.5);
    patch(kit, pave, 5, 20, GATE.x, 19.5);
    patch(kit, '#4a4e4c', 13, 14, -19, 20);
    patch(kit, '#4a4e4c', 12, 5, 22.5, 24);
    for (let i = 0; i < 5; i++) kit.box('matte', '#f4f4ef', 0.1, 0.01, 4, -24.3 + i * 3.4, 0.06, 20, { cast: false });
    edgeWall(kit, 0.5, PALETTE.wall, PALETTE.foliage[2]);
  },
  space(kit) {
    island(kit, '#5a6678', '#232a3a');
    const line = '#788498';
    for (let x = G.minX + 3; x < G.maxX; x += 3) kit.box('satin', line, 0.05, 0.02, D - 1, x, 0.02, CZ, { cast: false });
    for (let z = G.minZ + 3; z < G.maxZ; z += 3) kit.box('satin', line, W - 1, 0.02, 0.05, CX, 0.02, z, { cast: false });
    patch(kit, '#8a96a8', 4, 20, GATE.x, 19.5);
    kit.torus('glow', PALETTE.torch, 5, 0.06, 20, 0.05, 21, { rx: Math.PI / 2, cast: false });
    railing(kit);
  },
};

function island(kit: Kit, top: string, side: string): void {
  kit.box('matte', top, W, 0.5, D, CX, -0.27, CZ, { cast: false });
  kit.box('matte', side, W - 0.4, 1.4, D - 0.4, CX, -1.2, CZ, { cast: false });
}

function patch(kit: Kit, color: string, w: number, d: number, x: number, z: number): void {
  kit.box('matte', color, w, 0.05, d, x, 0, z, { cast: false });
}

/** Runs `f(x, z, alongX)` every `step` meters around the edge of the grounds. */
function around(step: number, f: (x: number, z: number, alongX: boolean) => void): void {
  for (let x = G.minX + step / 2; x < G.maxX; x += step) for (const z of [G.minZ + 0.25, G.maxZ - 0.25]) f(x, z, true);
  for (let z = G.minZ + step / 2; z < G.maxZ; z += step) for (const x of [G.minX + 0.25, G.maxX - 0.25]) f(x, z, false);
}

function palisade(kit: Kit): void {
  const rng = mulberry32(11);
  around(0.42, (x, z, alongX) => {
    if (alongX && z > 0 && Math.abs(x - GATE.x) < 2.2) return;
    const h = 1.5 + rng() * 0.25;
    kit.cyl('satin', rng() < 0.5 ? PALETTE.walnut : PALETTE.floorWood, 0.17, 0.19, h, x, h / 2, z, { seg: 7 });
    kit.cyl('satin', PALETTE.oakLight, 0, 0.17, 0.22, x, h + 0.11, z, { seg: 7, cast: false });
  });
  // closed village gate at the end of the path
  const z = G.maxZ - 0.25;
  for (const s of [-1, 1]) {
    kit.box('matte', PALETTE.stoneDark, 0.8, 2.6, 0.8, GATE.x + s * 2.4, 1.3, z);
    kit.cyl('satin', '#3c4668', 0, 0.75, 0.8, GATE.x + s * 2.4, 3, z, { seg: 4, ry: Math.PI / 4 });
    kit.box('satin', PALETTE.walnut, 1.95, 1.9, 0.16, GATE.x + s * 1, 0.95, z);
    kit.box('metal', PALETTE.graphite, 1.9, 0.1, 0.2, GATE.x + s * 1, 0.5, z, { cast: false });
    kit.box('metal', PALETTE.graphite, 1.9, 0.1, 0.2, GATE.x + s * 1, 1.5, z, { cast: false });
  }
}

function edgeWall(kit: Kit, h: number, wall: string, bush: string): void {
  kit.box('matte', wall, W, h, 0.3, CX, h / 2, G.minZ + 0.2);
  kit.box('matte', wall, W, h, 0.3, CX, h / 2, G.maxZ - 0.2);
  kit.box('matte', wall, 0.3, h, D, G.minX + 0.2, h / 2, CZ);
  kit.box('matte', wall, 0.3, h, D, G.maxX - 0.2, h / 2, CZ);
  around(1.3, (x, z) => kit.ico('foliage', bush, 0.5, x, h + 0.1, z, { detail1: true, cast: false }));
}

function railing(kit: Kit): void {
  around(2, (x, z) => kit.cyl('metal', PALETTE.chrome, 0.05, 0.05, 1, x, 0.5, z, { seg: 8 }));
  for (const y of [0.55, 1]) {
    for (const z of [G.minZ + 0.25, G.maxZ - 0.25]) kit.box('metal', PALETTE.chrome, W - 0.5, 0.05, 0.05, CX, y, z, { cast: false });
    for (const x of [G.minX + 0.25, G.maxX - 0.25]) kit.box('metal', PALETTE.chrome, 0.05, 0.05, D - 0.5, x, y, CZ, { cast: false });
  }
  kit.box('glow', PALETTE.torch, W, 0.06, 0.06, CX, -0.3, G.maxZ + 0.02, { cast: false });
  kit.box('glow', PALETTE.torch, 0.06, 0.06, D, G.maxX + 0.02, -0.3, CZ, { cast: false });
}

/* ---------------------------------- Props --------------------------------- */

type Draw = (kit: Kit, p: Prop, rng: () => number) => void;

const CAR_COLORS = ['#c7714d', '#4e7f78', '#e6e2d8', '#3b5f9a'];
const HOUSES = [
  { wall: '#e2d2ae', roof: '#8a4a32' },
  { wall: '#d6c4a0', roof: '#6b4a2e' },
  { wall: '#e8dcc0', roof: '#4b5674' },
];

const DRAW: Record<PropKind, Draw> = {
  house(kit, p) {
    const c = HOUSES[(p.v ?? 0) % HOUSES.length];
    const w = 4.2;
    const d = 3.4;
    kit.box('matte', PALETTE.stoneDark, w + 0.1, 0.5, d + 0.1, 0, 0.25, 0);
    kit.box('matte', c.wall, w, 2, d, 0, 1.5, 0);
    // timber frame
    for (const x of [-w / 2, 0.75, w / 2]) for (const z of [-d / 2, d / 2]) kit.box('satin', PALETTE.walnutDark, 0.16, 2, 0.1, x * 0.985, 1.5, z, { cast: false });
    for (const y of [0.55, 2.45]) for (const z of [-d / 2, d / 2]) kit.box('satin', PALETTE.walnutDark, w + 0.05, 0.14, 0.1, 0, y, z, { cast: false });
    for (const s of [-1, 1]) kit.box('satin', PALETTE.walnutDark, 0.12, 2.1, 0.08, 1.4, 1.5, d / 2, { rz: s * 0.62, cast: false });
    // door, windows with warm light
    kit.box('satin', PALETTE.walnut, 0.8, 1.6, 0.08, -0.7, 0.85, d / 2 + 0.03, { cast: false });
    kit.sphere('metal', PALETTE.gold, 0.045, 0.045, 0.045, -0.42, 0.85, d / 2 + 0.09, { seg: 8, cast: false });
    kit.box('glow', '#ffcf7a', 0.5, 0.55, 0.05, -1.6, 1.55, d / 2 + 0.02, { cast: false });
    for (const s of [-1, 1]) kit.box('glow', '#ffcf7a', 0.05, 0.55, 0.6, s * (w / 2 + 0.01), 1.6, 0.2, { cast: false });
    kit.box('satin', PALETTE.walnut, 0.66, 0.16, 0.22, -1.6, 1.18, d / 2 + 0.1, { cast: false });
    kit.ico('foliage', '#d9688a', 0.14, -1.72, 1.32, d / 2 + 0.12, { cast: false, detail: true });
    kit.ico('foliage', PALETTE.foliage[3], 0.14, -1.48, 1.32, d / 2 + 0.12, { cast: false, detail: true });
    // gable roof: two slopes plus the triangular ends
    const slope = 0.78;
    const half = d / 2 + 0.35;
    const len = half / Math.cos(slope);
    const rise = half * Math.tan(slope);
    for (const s of [-1, 1]) kit.box('satin', c.roof, w + 0.7, 0.14, len, 0, 2.45 + rise / 2, (s * half) / 2, { rx: s * slope });
    for (let i = 0; i < 6; i++) {
      const y = 2.5 + (i + 0.5) * ((rise * 0.8) / 6);
      const span = d * (1 - (i + 0.5) / 6.4);
      kit.box('matte', c.wall, w - 0.05, (rise * 0.8) / 6 + 0.01, span, 0, y, 0, { cast: false });
    }
    kit.box('satin', PALETTE.walnutDark, w + 0.75, 0.16, 0.2, 0, 2.48 + rise, 0, { cast: false });
    kit.box('matte', PALETTE.stone, 0.55, 1.7, 0.55, 1.2, 3.4, -0.7);
    kit.box('matte', PALETTE.stoneDark, 0.68, 0.14, 0.68, 1.2, 4.28, -0.7, { cast: false });
  },
  stall(kit, p, rng) {
    const color = [PALETTE.sage, PALETTE.teal, PALETTE.mustard][(p.v ?? 0) % 3];
    kit.box('satin', PALETTE.walnut, 2.2, 0.85, 0.8, 0, 0.42, 0.2);
    kit.box('satin', PALETTE.oakLight, 2.4, 0.08, 1, 0, 0.88, 0.2);
    for (const x of [-1.1, 1.1]) for (const z of [-0.6, 0.65]) kit.cyl('satin', PALETTE.walnutDark, 0.05, 0.05, 2.2, x, 1.1, z, { seg: 6 });
    for (let i = 0; i < 6; i++) kit.box('fabric', i % 2 ? PALETTE.cream : color, 0.42, 0.05, 1.7, -1.05 + i * 0.42, 2.2, 0.05, { rx: 0.22 });
    for (let i = 0; i < 12; i++) kit.sphere('satin', ['#c8402f', '#e8a23a', '#7da34a', '#efe2b8'][Math.floor(i / 3)], 0.09, 0.09, 0.09, -0.95 + Math.floor(i / 3) * 0.62 + rng() * 0.25, 0.99, 0.05 + (i % 3) * 0.17, { seg: 8, cast: false, detail: true });
  },
  well(kit) {
    kit.cyl('matte', PALETTE.stone, 0.8, 0.85, 0.75, 0, 0.37, 0, { seg: 14 });
    kit.cyl('gloss', PALETTE.water, 0.62, 0.62, 0.03, 0, 0.75, 0, { seg: 14, cast: false });
    for (const s of [-1, 1]) kit.box('satin', PALETTE.walnutDark, 0.12, 1.7, 0.12, s * 0.72, 1.4, 0);
    kit.cyl('satin', PALETTE.walnut, 0.07, 0.07, 1.5, 0, 1.9, 0, { rz: Math.PI / 2, seg: 8 });
    kit.part(unitPyramid(), 'pyramid', 'satin', '#8a4a32', 0, 2.55, 0, 2.1, 0.8, 1.7);
    kit.cyl('satin', PALETTE.oak, 0.16, 0.13, 0.26, 0.1, 1.35, 0, { seg: 10 });
  },
  cart(kit) {
    kit.box('satin', PALETTE.walnut, 1.5, 0.12, 0.9, 0, 0.55, 0);
    for (const z of [-0.45, 0.45]) {
      kit.box('satin', PALETTE.oak, 1.5, 0.3, 0.06, 0, 0.74, z);
      kit.torus('satin', PALETTE.walnutDark, 0.36, 0.05, -0.1, 0.4, z * 1.2);
      kit.box('satin', PALETTE.walnutDark, 0.68, 0.05, 0.04, -0.1, 0.4, z * 1.2, { cast: false });
      kit.box('satin', PALETTE.walnutDark, 0.05, 0.68, 0.04, -0.1, 0.4, z * 1.2, { cast: false });
    }
    for (const x of [-0.4, 0.05, 0.45]) kit.sphere('fabric', PALETTE.oakLight, 0.27, 0.3, 0.27, x, 0.85, 0, { seg: 10 });
  },
  hay(kit) {
    kit.rbox('fabric', '#d9b45a', 1.2, 0.7, 0.8, 0.12, 0, 0.35, 0);
    for (const x of [-0.3, 0.3]) kit.box('fabric', '#a9823a', 0.05, 0.72, 0.82, x, 0.36, 0, { cast: false });
  },
  tree(kit, p) {
    const k = p.v ? 1.25 : 1;
    kit.cyl('satin', PALETTE.walnut, 0.13 * k, 0.2 * k, 1.5 * k, 0, 0.75 * k, 0, { seg: 7 });
    kit.ico('foliage', PALETTE.foliage[0], 1.05 * k, 0, 2.1 * k, 0, { detail1: true });
    kit.ico('foliage', PALETTE.foliage[3], 0.75 * k, 0.5 * k, 2.6 * k, 0.25 * k, { detail1: true });
    kit.ico('foliage', PALETTE.foliage[1], 0.7 * k, -0.5 * k, 2.5 * k, -0.2 * k, { detail1: true });
  },
  pine(kit, _p, rng) {
    const k = 0.9 + rng() * 0.4;
    kit.cyl('satin', PALETTE.walnutDark, 0.12, 0.17, 0.8, 0, 0.4, 0, { seg: 6 });
    for (let i = 0; i < 3; i++) kit.cyl('foliage', PALETTE.foliage[i === 1 ? 4 : 2], 0, (1.15 - i * 0.27) * k, 1.3 * k, 0, 1.1 * k + i * 0.75 * k, 0, { seg: 8 });
  },
  torch(kit) {
    kit.cyl('satin', PALETTE.walnutDark, 0.06, 0.08, 1.6, 0, 0.8, 0, { seg: 7 });
    kit.cyl('metal', PALETTE.graphite, 0.14, 0.08, 0.18, 0, 1.65, 0, { seg: 8 });
    kit.cyl('glow', PALETTE.torch, 0, 0.11, 0.36, 0, 1.9, 0, { seg: 8 });
    kit.cyl('glow', '#ffe08a', 0, 0.06, 0.24, 0, 1.88, 0.05, { seg: 8 });
  },
  car(kit, p) {
    const color = CAR_COLORS[(p.v ?? 0) % CAR_COLORS.length];
    kit.rbox('gloss', color, 3.5, 0.6, 1.6, 0.16, 0, 0.6, 0);
    kit.rbox('gloss', color, 1.9, 0.55, 1.4, 0.18, -0.15, 1.1, 0);
    kit.box('gloss', '#1c2426', 1.94, 0.34, 1.2, -0.15, 1.12, 0, { cast: false });
    kit.box('gloss', '#1c2426', 1.5, 0.34, 1.44, -0.15, 1.12, 0, { cast: false });
    for (const x of [-1.1, 1.1]) for (const z of [-0.75, 0.75]) kit.cyl('satin', PALETTE.charcoal, 0.33, 0.33, 0.2, x, 0.33, z, { rx: Math.PI / 2, seg: 14 });
    for (const z of [-0.5, 0.5]) {
      kit.box('glow', '#fff3cf', 0.03, 0.14, 0.3, 1.76, 0.66, z, { cast: false });
      kit.box('glow', '#ff5b4d', 0.03, 0.12, 0.3, -1.76, 0.66, z, { cast: false });
    }
  },
  bench(kit) {
    for (const z of [-0.12, 0.08, 0.26]) kit.box('satin', PALETTE.oak, 1.6, 0.05, 0.15, 0, 0.46, z);
    for (const y of [0.65, 0.84]) kit.box('satin', PALETTE.oak, 1.6, 0.14, 0.04, 0, y, -0.24);
    for (const x of [-0.65, 0.65]) kit.box('metal', PALETTE.graphite, 0.06, 0.46, 0.5, x, 0.23, 0.02);
  },
  lamp(kit) {
    kit.cyl('metal', PALETTE.graphite, 0.05, 0.08, 3, 0, 1.5, 0, { seg: 8 });
    kit.cyl('satin', PALETTE.graphite, 0.05, 0.26, 0.16, 0, 3.16, 0, { seg: 12 });
    kit.sphere('glow', '#ffe2b0', 0.16, 0.14, 0.16, 0, 3.02, 0, { seg: 12 });
  },
  fountain(kit) {
    kit.cyl('matte', PALETTE.stoneLight, 1.95, 2, 0.45, 0, 0.22, 0, { seg: 28 });
    kit.cyl('gloss', PALETTE.water, 1.75, 1.75, 0.04, 0, 0.45, 0, { seg: 28, cast: false });
    kit.cyl('matte', PALETTE.stone, 0.18, 0.28, 1.1, 0, 0.7, 0, { seg: 12 });
    kit.cyl('matte', PALETTE.stoneLight, 0.85, 0.3, 0.2, 0, 1.3, 0, { seg: 20 });
    kit.cyl('gloss', PALETTE.water, 0.75, 0.75, 0.03, 0, 1.41, 0, { seg: 20, cast: false });
    kit.sphere('gloss', BRAND, 0.24, 0.24, 0.24, 0, 1.65, 0);
  },
  hedge(kit) {
    kit.rbox('foliage', PALETTE.foliage[2], 2.9, 0.9, 0.7, 0.14, 0, 0.45, 0);
    for (const x of [-1, 0, 1]) kit.ico('foliage', PALETTE.foliage[1], 0.42, x, 0.8, 0, { detail1: true, sy: 0.6, cast: false });
  },
  dome(kit, p) {
    kit.cyl('satin', PALETTE.stoneLight, 2.4, 2.5, 0.8, 0, 0.4, 0, { seg: 28 });
    kit.sphere('gloss', p.v ? '#9fd8c0' : PALETTE.plasticWhite, 2.3, 2.1, 2.3, 0, 0.8, 0, { seg: 28 });
    kit.torus('glow', PALETTE.torch, 2.42, 0.05, 0, 0.82, 0, { rx: Math.PI / 2, cast: false });
    kit.rbox('satin', PALETTE.graphite, 1.1, 1.7, 0.6, 0.1, 0, 0.85, 2.15);
    kit.box('glow', PALETTE.torch, 0.7, 0.06, 0.03, 0, 1.5, 2.47, { cast: false });
  },
  crate(kit, p) {
    kit.rbox('satin', p.v ? PALETTE.mustard : PALETTE.stoneLight, 1.3, 1.1, 1.3, 0.08, 0, 0.55, 0);
    kit.box('satin', PALETTE.graphiteSoft, 1.34, 0.12, 1.34, 0, 0.55, 0, { cast: false });
    kit.box('glow', PALETTE.torch, 0.3, 0.06, 0.02, 0, 0.85, 0.66, { cast: false });
  },
  ship(kit) {
    kit.sphere('gloss', PALETTE.plasticWhite, 2.7, 0.75, 1.1, 0, 1.35, 0, { seg: 28 });
    kit.sphere('gloss', PALETTE.teal, 0.9, 0.55, 0.65, 1.2, 1.75, 0, { seg: 20 });
    for (const s of [-1, 1]) {
      kit.box('satin', PALETTE.sage, 1.7, 0.1, 1.2, -0.9, 1.3, s * 1.35, { ry: s * 0.35 });
      kit.cyl('metal', PALETTE.metal, 0.32, 0.28, 1.4, -1.5, 1.25, s * 1.6, { rz: Math.PI / 2, seg: 16 });
      kit.cyl('glow', PALETTE.torch, 0.22, 0.22, 0.05, -2.22, 1.25, s * 1.6, { rz: Math.PI / 2, seg: 16, cast: false });
      kit.cyl('metal', PALETTE.metal, 0.05, 0.05, 0.9, 0.9, 0.45, s * 0.6, { seg: 8 });
    }
    kit.cyl('metal', PALETTE.metal, 0.05, 0.05, 0.9, -1.5, 0.45, 0, { seg: 8 });
    kit.box('satin', PALETTE.sage, 0.9, 1, 0.08, -2, 2.1, 0, { rz: 0.4 });
  },
  antenna(kit) {
    kit.cyl('satin', PALETTE.stone, 0.5, 0.6, 0.4, 0, 0.2, 0, { seg: 14 });
    kit.cyl('metal', PALETTE.metal, 0.06, 0.1, 2.4, 0, 1.5, 0, { seg: 8 });
    kit.cyl('satin', PALETTE.stoneLight, 0.95, 0.2, 0.35, 0.15, 2.7, 0, { rz: -0.9, seg: 20 });
    kit.sphere('glow', PALETTE.terracotta, 0.1, 0.1, 0.1, 0.75, 3.15, 0, { cast: false });
  },
  beacon(kit) {
    kit.cyl('satin', PALETTE.graphite, 0.1, 0.16, 0.8, 0, 0.4, 0, { seg: 10 });
    kit.cyl('glow', PALETTE.torch, 0.1, 0.1, 0.2, 0, 0.9, 0, { seg: 10, cast: false });
    kit.cyl('satin', PALETTE.stoneLight, 0.14, 0.14, 0.05, 0, 1.02, 0, { seg: 10, cast: false });
  },
};
