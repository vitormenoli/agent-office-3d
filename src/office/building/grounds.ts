/**
 * The grounds around the building, a different place per theme: a city block (office), an island
 * with a moat and a village (castle), an asteroid with a colony (space). Placement comes from
 * props.ts and the outlines from plan.ts. y = 0 is the ground.
 */
import { activeTheme, BRAND, PALETTE, type Finish } from '../materials.ts';
import type { ThemeId } from '../themes.ts';
import { mulberry32 } from '../util/random.ts';
import { unitCyl, unitPyramid, type Kit } from '../furniture/kit.ts';
import { GATE, GROUNDS, MOAT, onGrounds, type Grounds } from './plan.ts';
import { PROPS, solids, type Prop, type PropKind } from './props.ts';

export function buildGrounds(kit: Kit): void {
  const theme = activeTheme();
  TERRAIN[theme](kit, GROUNDS[theme]);
  PROPS[theme].forEach((p, i) => {
    kit.push(p.x, 0, p.z, ((p.turn ?? 0) * Math.PI) / 2);
    DRAW[p.kind](kit, p, mulberry32(i * 31 + 7));
    kit.pop();
  });
}

/* --------------------------------- Terrain -------------------------------- */

const TERRAIN: Record<ThemeId, (kit: Kit, g: Grounds) => void> = {
  office(kit, g) {
    const cx = (g.minX + g.maxX) / 2;
    const cz = (g.minZ + g.maxZ) / 2;
    const w = g.maxX - g.minX;
    const d = g.maxZ - g.minZ;
    kit.box('matte', '#7d9b63', w, 0.5, d, cx, -0.27, cz, { cast: false });
    kit.box('matte', '#3a3f3a', w - 0.4, 1.4, d - 0.4, cx, -1.2, cz, { cast: false });
    const pave = '#c9c2b4';
    const tile = '#b9b1a2';
    // square in front of the building, sidewalks along the streets and in front of the shops
    slab(kit, pave, g.minX, 21.8, 9.6, 23.6, 1);
    slab(kit, pave, 19.8, 21.8, g.minZ, 23.6, 1);
    slab(kit, pave, -22.8, -19, -13, 9.6, 1);
    slab(kit, pave, g.minX, 21.8, -13, -9.6, 1);
    for (let x = -18; x <= 18; x += 4) slab(kit, tile, x, x + 0.12, 9.6, 23.6, 2);
    for (let z = 12; z <= 22; z += 3.4) slab(kit, tile, -18, 19.8, z, z + 0.12, 2);
    slab(kit, '#e4ddcf', GATE.x - 1.7, GATE.x + 1.7, 9.6, 23.6, 3);
    // streets meeting at the corner, with lane marks and crossings
    const road = '#45494b';
    const paint = '#f4f4ef';
    slab(kit, road, g.minX, g.maxX, 23.9, 31, 1);
    slab(kit, road, 22, 29.2, g.minZ, g.maxZ, 1);
    for (let x = g.minX + 1; x < 20; x += 3) if (Math.abs(x + 0.8 - GATE.x) > 3) slab(kit, paint, x, x + 1.6, 27.38, 27.52, 2);
    for (let z = g.minZ + 1; z < 21; z += 3) slab(kit, paint, 25.53, 25.67, z, z + 1.6, 2);
    for (let i = 0; i < 8; i++) slab(kit, paint, GATE.x - 1.7, GATE.x + 1.7, 24.2 + i * 0.86, 24.65 + i * 0.86, 2);
    for (let i = 0; i < 8; i++) slab(kit, paint, 22.3 + i * 0.86, 22.75 + i * 0.86, 20.4, 22.9, 2);
    // basketball court
    slab(kit, '#b8674a', -29.2, -18.8, 12, 19, 2);
    slab(kit, '#4e7f78', -28.7, -19.3, 12.5, 18.5, 3);
    slab(kit, paint, -24.05, -23.95, 12.5, 18.5, 4);
    kit.torus('matte', paint, 1.2, 0.04, -24, 0.05, 15.5, { rx: Math.PI / 2, cast: false });
    for (const x of [-28.7, -21.3]) for (const z of [13.9, 17.1]) slab(kit, paint, x, x + 2, z - 0.05, z + 0.05, 4);
    // curb around the block
    for (const z of [g.minZ + 0.15, g.maxZ - 0.15]) kit.box('matte', PALETTE.stone, w, 0.24, 0.3, cx, 0.06, z, { cast: false });
    for (const x of [g.minX + 0.15, g.maxX - 0.15]) kit.box('matte', PALETTE.stone, 0.3, 0.24, d, x, 0.06, cz, { cast: false });
  },

  castle(kit, g) {
    layer(kit, 'matte', '#5f7f45', g, 1, 0.98, 0.5, -0.27);
    layer(kit, 'matte', '#6b5138', g, 0.985, 0.8, 2.6, -1.8);
    layer(kit, 'matte', '#54412f', g, 0.79, 0.35, 5, -5.6);
    const dirt = '#9a7a52';
    const { outer, inner, bridge } = MOAT;
    // moat: stone banks, water, drawbridge
    slab(kit, PALETTE.stoneDark, outer.minX - 0.4, outer.maxX + 0.4, outer.minZ - 0.4, outer.maxZ + 0.4, 1);
    slab(kit, '#3f7f9c', outer.minX, outer.maxX, outer.minZ, outer.maxZ, 2, 'gloss');
    slab(kit, PALETTE.stoneDark, inner.minX - 0.4, inner.maxX + 0.4, inner.minZ - 0.4, inner.maxZ + 0.4, 3);
    slab(kit, '#6b8a4c', inner.minX, inner.maxX, inner.minZ, inner.maxZ, 4);
    slab(kit, dirt, GATE.x - 1.4, GATE.x + 1.4, 9.4, inner.maxZ, 5);
    const rng = mulberry32(5);
    for (let i = 0; i < 26; i++) {
      // ripples and lily pads
      const side = i % 2 === 0;
      const x = side ? (rng() < 0.5 ? -21.5 : 17.7) + (rng() - 0.5) * 1.6 : -20 + rng() * 26;
      const z = side ? -13 + rng() * 26 : (rng() < 0.5 ? -13.5 : 13.7) + (rng() - 0.5) * 1.6;
      if (i % 3 === 0) kit.cyl('foliage', PALETTE.foliage[1], 0.24, 0.24, 0.02, x, 0.05, z, { seg: 9, cast: false, detail: true });
      else kit.box('gloss', '#7fb9cf', 0.7, 0.01, 0.05, x, 0.048, z, { cast: false, detail: true });
    }
    for (let z = inner.maxZ - 0.3; z < outer.maxZ + 0.5; z += 0.4) kit.box('satin', rng() < 0.5 ? PALETTE.oak : PALETTE.walnut, bridge.maxX - bridge.minX, 0.08, 0.36, GATE.x, 0.05, z, { cast: false });
    for (const s of [-1, 1]) {
      const x = GATE.x + s * 1.45;
      kit.box('satin', PALETTE.walnutDark, 0.12, 0.1, 3.8, x, 0.7, (inner.maxZ + outer.maxZ) / 2);
      for (const z of [inner.maxZ, (inner.maxZ + outer.maxZ) / 2, outer.maxZ]) kit.box('satin', PALETTE.walnutDark, 0.14, 0.75, 0.14, x, 0.38, z);
    }
    // dirt roads: bridge to the village gate, market square, west road
    slab(kit, dirt, GATE.x - 1.7, GATE.x + 1.7, outer.maxZ + 0.4, 33.6, 1);
    slab(kit, dirt, 0, 24, 21.6, 24, 2);
    slab(kit, dirt, 21.9, 24, 4, 22, 1);
    slab(kit, dirt, -25, -23.5, -8, 21.6, 3);
    slab(kit, dirt, -25, 0, 21.4, 22.6, 2);
    disc(kit, '#a88a62', 6.4, 0, 23.4, 4);
    for (let i = 0; i < 60; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 6;
      kit.cyl('matte', PALETTE.stoneLight, 0.24 + rng() * 0.2, 0.3 + rng() * 0.2, 0.04, Math.sin(a) * r, 0.05, 23.4 + Math.cos(a) * r, { seg: 7, cast: false, detail: true });
    }
    // ploughed field with rows of cabbages and wheat
    slab(kit, '#6d4c30', 18.8, 27, 16.4, 21.2, 3);
    for (let r = 0; r < 6; r++) {
      const z = 16.9 + r * 0.76;
      kit.box('matte', '#7d5a3a', 8, 0.08, 0.34, 22.9, 0.06, z, { cast: false });
      for (let i = 0; i < 15; i++) {
        const x = 19.2 + i * 0.53;
        if (r < 3) kit.ico('foliage', PALETTE.foliage[3], 0.15, x, 0.17, z, { cast: false, detail: true });
        else kit.cyl('foliage', '#d9b45a', 0.02, 0.08, 0.5, x, 0.34, z + (rng() - 0.5) * 0.1, { seg: 5, cast: false, detail: true });
      }
    }
    for (let i = 0; i < 130; i++) {
      const x = g.minX + rng() * (g.maxX - g.minX);
      const z = g.minZ + rng() * (g.maxZ - g.minZ);
      if (!bare('castle', x, z) || (x > outer.minX - 1 && x < outer.maxX + 1 && z > outer.minZ - 1 && z < outer.maxZ + 1) || Math.hypot(x, z - 23.4) < 7 || Math.abs(x - GATE.x) < 2.4) continue;
      if (rng() < 0.6) kit.cyl('foliage', PALETTE.foliage[Math.floor(rng() * 6)], 0, 0.06, 0.24, x, 0.12, z, { seg: 4, cast: false, detail: true });
      else kit.sphere('foliage', ['#f2d15c', '#e88fa8', '#f5f0e2'][Math.floor(rng() * 3)], 0.06, 0.06, 0.06, x, 0.12, z, { seg: 6, cast: false, detail: true });
    }
    palisade(kit, g);
  },

  space(kit, g) {
    const dust = '#8d8a94';
    layer(kit, 'matte', dust, g, 1, 0.97, 0.6, -0.32, 40);
    layer(kit, 'matte', '#6c6975', g, 0.98, 0.7, 4, -2.6, 18);
    layer(kit, 'matte', '#54515f', g, 0.7, 0.18, 8, -8.4, 13);
    const rng = mulberry32(21);
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2;
      const r = 24 + rng() * 6;
      kit.ico('matte', rng() < 0.5 ? '#6c6975' : '#5f5c69', 1.4 + rng() * 1.8, Math.sin(a) * r, -2.4 - rng() * 1.6, 6 + Math.cos(a) * r, { cast: false });
    }
    // craters
    for (const [x, z, r] of [[-16, 6.5, 1.6], [-8, -12, 1.3], [19, 13.5, 1.5], [-5, 32, 2.1], [14, 34, 1.4], [27.5, -0.5, 1], [-26, 19, 1.5], [-28.5, 0, 1], [18, -13, 1.7], [3, 25, 1.2], [-9, 25.6, 1]] as const) {
      disc(kit, '#75727d', r, x, z, 1);
      kit.torus('matte', '#a5a2ad', r, 0.16, x, 0, z, { rx: Math.PI / 2, cast: false });
    }
    for (let i = 0; i < 120; i++) {
      const x = g.minX + rng() * (g.maxX - g.minX);
      const z = g.minZ + rng() * (g.maxZ - g.minZ);
      if (bare('space', x, z)) kit.ico('matte', rng() < 0.5 ? '#77747f' : '#a19eaa', 0.06 + rng() * 0.14, x, 0.03, z, { cast: false, detail: true, sy: 0.6 });
    }
    // deck around the station and lit walkways to the pads and the domes
    const deck = '#5a6678';
    const lane = '#788498';
    slab(kit, deck, -20, 15.6, -11.4, 11.6, 1);
    slab(kit, deck, GATE.x - 1.6, GATE.x + 1.6, 11, 35.6, 1);
    slab(kit, deck, -16, 15, 22, 24, 2);
    slab(kit, deck, -24, 23, -1.4, 0.6, 1);
    for (let z = 12.4; z < 35; z += 1.6) slab(kit, lane, GATE.x - 1.4, GATE.x + 1.4, z, z + 0.08, 3);
    for (const s of [-1, 1]) {
      kit.box('glow', PALETTE.torch, 0.06, 0.03, 10.6, GATE.x + s * 1.6, 0.04, 16.7, { cast: false });
      kit.box('glow', PALETTE.torch, 0.06, 0.03, 11.4, GATE.x + s * 1.6, 0.04, 29.8, { cast: false });
    }
    pad(kit, -20, 23, 4.8, '#e0a13c');
    pad(kit, 19, 23, 4.8, PALETTE.torch);
  },
};

/** Elliptical layer of an island: `top` and `bottom` are fractions of the size of the grounds. */
function layer(kit: Kit, f: Finish, color: string, g: Grounds, top: number, bottom: number, h: number, y: number, seg = 64): void {
  const ratio = Math.round((top / bottom) * 100) / 100;
  kit.part(unitCyl(ratio, seg), `cyl:${ratio}:${seg}`, f, color, (g.minX + g.maxX) / 2, y, (g.minZ + g.maxZ) / 2, ((g.maxX - g.minX) / 2) * bottom, h, ((g.maxZ - g.minZ) / 2) * bottom, { cast: false });
}

/** Flat paving. `level` stacks overlapping pieces a few millimeters apart. */
function slab(kit: Kit, color: string, minX: number, maxX: number, minZ: number, maxZ: number, level: number, f: Finish = 'matte'): void {
  kit.box(f, color, maxX - minX, 0.05, maxZ - minZ, (minX + maxX) / 2, -0.02 + level * 0.008, (minZ + maxZ) / 2, { cast: false });
}

function disc(kit: Kit, color: string, r: number, x: number, z: number, level: number): void {
  kit.cyl('matte', color, r, r, 0.05, x, -0.02 + level * 0.008, z, { seg: 40, cast: false });
}

/** Launch or landing pad. */
function pad(kit: Kit, x: number, z: number, r: number, light: string): void {
  disc(kit, '#3d4757', r, x, z, 4);
  disc(kit, '#4b5668', r * 0.72, x, z, 5);
  kit.torus('glow', light, r - 0.2, 0.05, x, 0.05, z, { rx: Math.PI / 2, cast: false });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    kit.box('satin', '#e0a13c', 0.24, 0.02, 0.7, x + Math.sin(a) * r * 0.85, 0.052, z + Math.cos(a) * r * 0.85, { ry: a, cast: false });
  }
}

/** Ground with nothing on it, for grass and pebbles. */
const bare = (theme: ThemeId, x: number, z: number): boolean =>
  onGrounds(theme, x, z, 1.5) && !(x > -20 && x < 15.6 && z > -11.4 && z < 11.6) && !solids(theme).some((r) => x > r.minX - 0.3 && x < r.maxX + 0.3 && z > r.minZ - 0.3 && z < r.maxZ + 0.3);

/** Pointed logs along the edge of the island, with the village gate at the end of the road. */
function palisade(kit: Kit, g: Grounds): void {
  const rng = mulberry32(11);
  const rx = (g.maxX - g.minX) / 2 - 0.35;
  const rz = (g.maxZ - g.minZ) / 2 - 0.35;
  const cx = (g.minX + g.maxX) / 2;
  const cz = (g.minZ + g.maxZ) / 2;
  const n = 480;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = cx + Math.sin(a) * rx;
    const z = cz + Math.cos(a) * rz;
    if (z > 0 && Math.abs(x - GATE.x) < 2.4) continue;
    const h = 1.5 + rng() * 0.25;
    kit.cyl('satin', rng() < 0.5 ? PALETTE.walnut : PALETTE.floorWood, 0.17, 0.19, h, x, h / 2, z, { seg: 7 });
    kit.cyl('satin', PALETTE.oakLight, 0, 0.17, 0.22, x, h + 0.11, z, { seg: 7, cast: false });
  }
  const z = cz + rz * Math.sqrt(1 - ((GATE.x - cx) / rx) ** 2);
  for (const s of [-1, 1]) {
    kit.box('matte', PALETTE.stoneDark, 0.8, 2.6, 0.8, GATE.x + s * 2.4, 1.3, z);
    kit.cyl('satin', '#3c4668', 0, 0.75, 0.8, GATE.x + s * 2.4, 3, z, { seg: 4, ry: Math.PI / 4 });
    kit.box('satin', PALETTE.walnut, 1.95, 1.9, 0.16, GATE.x + s * 1, 0.95, z);
    for (const y of [0.5, 1.5]) kit.box('metal', PALETTE.graphite, 1.9, 0.1, 0.2, GATE.x + s * 1, y, z, { cast: false });
  }
}

/* ---------------------------------- Props --------------------------------- */

type Draw = (kit: Kit, p: Prop, rng: () => number) => void;

const CAR_COLORS = ['#c7714d', '#4e7f78', '#e6e2d8', '#3b5f9a'];
const HOUSES = [
  { wall: '#e2d2ae', roof: '#8a4a32' },
  { wall: '#d6c4a0', roof: '#6b4a2e' },
  { wall: '#e8dcc0', roof: '#4b5674' },
];

const TOWERS = [
  { wall: '#c9bba6', trim: PALETTE.teal },
  { wall: '#a9654a', trim: PALETTE.cream },
  { wall: '#8fa3a8', trim: PALETTE.graphite },
  { wall: '#d8c39a', trim: PALETTE.terracotta },
];

/** Gable roof with the ridge along z, over walls `w` wide and `len` long that end at height `y`. */
function gable(kit: Kit, w: number, len: number, y: number, roof: string, wall: string, z: number): void {
  const slope = 0.85;
  const half = w / 2 + 0.3;
  const rise = half * Math.tan(slope);
  for (const s of [-1, 1]) kit.box('satin', roof, half / Math.cos(slope), 0.14, len + 0.5, (s * half) / 2, y - 0.1 + rise / 2, z, { rz: -s * slope });
  for (let i = 0; i < 6; i++) kit.box('matte', wall, w * (1 - (i + 0.5) / 6.4), (rise * 0.8) / 6 + 0.01, len - 0.05, 0, y + (i + 0.5) * ((rise * 0.8) / 6), z, { cast: false });
}

const DRAW: Record<PropKind, Draw> = {
  chapel(kit) {
    // nave along z with the bell tower over the door (+z)
    kit.box('matte', PALETTE.stoneDark, 4.4, 0.5, 6.2, 0, 0.25, -0.8);
    kit.box('matte', PALETTE.stoneLight, 4.2, 3, 6, 0, 1.5, -0.8);
    gable(kit, 4.2, 6, 3, '#4b5674', PALETTE.stoneLight, -0.8);
    kit.box('matte', PALETTE.stone, 2.4, 5.2, 2.2, 0, 2.6, 2.8);
    kit.box('matte', PALETTE.stoneDark, 2.6, 0.2, 2.4, 0, 5.2, 2.8, { cast: false });
    kit.part(unitPyramid(), 'pyramid', 'satin', '#4b5674', 0, 6.7, 2.8, 2.7, 2.8, 2.5);
    kit.box('metal', PALETTE.gold, 0.07, 0.8, 0.07, 0, 8.4, 2.8, { cast: false });
    kit.box('metal', PALETTE.gold, 0.45, 0.07, 0.07, 0, 8.5, 2.8, { cast: false });
    kit.box('satin', PALETTE.charcoal, 1, 1.1, 0.06, 0, 4.2, 3.89, { cast: false });
    kit.cyl('metal', PALETTE.gold, 0.14, 0.32, 0.5, 0, 4.2, 3.8, { seg: 12, cast: false });
    kit.box('satin', PALETTE.walnut, 1.1, 1.9, 0.1, 0, 0.95, 3.92, { cast: false });
    kit.cyl('glow', '#ffcf7a', 0.4, 0.4, 0.05, 0, 2.9, 3.91, { rx: Math.PI / 2, seg: 16, cast: false });
    for (const s of [-1, 1]) for (const z of [-2.8, -0.9, 1]) kit.box('glow', '#ffcf7a', 0.05, 1.3, 0.45, s * 2.11, 1.8, z, { cast: false });
  },
  windmill(kit) {
    kit.cyl('matte', PALETTE.stoneDark, 1.95, 2, 0.7, 0, 0.35, 0, { seg: 10 });
    kit.cyl('matte', '#e2d2ae', 1.25, 1.85, 4.8, 0, 3.1, 0, { seg: 10 });
    kit.cyl('satin', '#8a4a32', 0.1, 1.5, 1.5, 0, 6.2, 0, { seg: 10 });
    kit.box('satin', PALETTE.walnut, 0.9, 1.7, 0.1, 0, 1, 1.82, { rx: -0.12, cast: false });
    for (const y of [2.8, 4.3]) kit.box('glow', '#ffcf7a', 0.4, 0.5, 0.06, 0, y, 1.62 - (y - 2.8) * 0.13, { rx: -0.12, cast: false });
    kit.cyl('satin', PALETTE.walnutDark, 0.12, 0.12, 1, 0, 5.3, 1.7, { rx: Math.PI / 2, seg: 8 });
    // sails
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const c = Math.cos(a);
      const s = Math.sin(a);
      kit.box('satin', PALETTE.walnutDark, 0.1, 3.2, 0.08, -s * 1.6, 5.3 + c * 1.6, 2.15, { rz: a });
      kit.box('fabric', PALETTE.cream, 0.75, 2.2, 0.03, -s * 1.95 + c * 0.38, 5.3 + c * 1.95 + s * 0.38, 2.15, { rz: a });
    }
  },
  forge(kit) {
    kit.box('matte', PALETTE.stoneDark, 5, 0.12, 4, 0, 0.06, 0, { cast: false });
    kit.box('matte', PALETTE.stone, 5, 2.4, 0.3, 0, 1.2, -1.85);
    kit.box('matte', PALETTE.stone, 0.3, 2.4, 2.4, -2.35, 1.2, -0.7);
    for (const x of [-2.3, 0, 2.3]) kit.box('satin', PALETTE.walnutDark, 0.18, 2.4, 0.18, x, 1.2, 1.8);
    kit.box('satin', '#6b4a2e', 5.6, 0.14, 4.7, 0, 2.7, 0, { rx: 0.14 });
    // furnace with its chimney, anvil, water barrel
    kit.box('matte', PALETTE.stoneDark, 1.7, 1.3, 1.2, -1.2, 0.7, -1.1);
    kit.box('glow', '#ff7a2a', 0.8, 0.5, 0.06, -1.2, 0.8, -0.48, { cast: false });
    kit.box('matte', PALETTE.stoneDark, 0.9, 2.6, 0.8, -1.2, 2.5, -1.3);
    kit.box('satin', PALETTE.walnut, 0.4, 0.5, 0.4, 0.7, 0.35, 0.3);
    kit.box('metal', PALETTE.graphite, 0.8, 0.22, 0.32, 0.7, 0.7, 0.3);
    kit.box('glow', '#ff9a3c', 0.4, 0.04, 0.08, 0.75, 0.83, 0.3, { cast: false });
    kit.cyl('satin', PALETTE.walnut, 0.32, 0.28, 0.75, 1.9, 0.45, -1.1, { seg: 12 });
    kit.cyl('gloss', PALETTE.water, 0.27, 0.27, 0.02, 1.9, 0.82, -1.1, { seg: 12, cast: false });
    for (const x of [0.4, 0.8, 1.2]) kit.box('metal', PALETTE.metal, 0.07, 0.9, 0.04, x, 1.5, -1.67, { cast: false });
  },
  sheep(kit, _p, rng) {
    kit.ico('fabric', '#f1ece0', 0.34, 0, 0.5, 0, { detail1: true, sy: 0.85 });
    kit.ico('fabric', '#f1ece0', 0.26, -0.22, 0.52, 0, { detail1: true });
    const down = rng() < 0.5 ? 0.22 : 0;
    kit.sphere('satin', PALETTE.charcoal, 0.15, 0.13, 0.12, 0.4, 0.56 - down, 0, { seg: 10 });
    for (const x of [-0.18, 0.16]) for (const z of [-0.12, 0.12]) kit.cyl('satin', PALETTE.charcoal, 0.035, 0.035, 0.3, x, 0.15, z, { seg: 6, cast: false });
  },
  fence(kit) {
    for (const x of [-1.45, 0, 1.45]) kit.box('satin', PALETTE.walnut, 0.12, 0.9, 0.12, x, 0.45, 0);
    for (const y of [0.35, 0.7]) kit.box('satin', PALETTE.oak, 3, 0.09, 0.06, 0, y, 0);
  },
  tower(kit, p, rng) {
    const v = p.v ?? 0;
    const c = TOWERS[v % TOWERS.length];
    const h = 7 + v * 1.7;
    kit.box('matte', c.wall, 9, h, 6, 0, h / 2, 0);
    kit.box('matte', c.trim, 9.3, 0.3, 6.3, 0, h + 0.1, 0);
    kit.rbox('satin', PALETTE.graphiteSoft, 1.8, 0.9, 1.4, 0.06, -1.8 + v, h + 0.6, -0.6);
    for (let y = 2.9; y < h - 0.8; y += 1.7)
      for (let i = 0; i < 5; i++) kit.box(rng() < 0.45 ? 'glow' : 'gloss', rng() < 0.5 ? '#ffdf9e' : '#7f9fb0', 1.25, 1.05, 0.06, -3.5 + i * 1.75, y, 3.01, { cast: false });
    for (let y = 2.9; y < h - 0.8; y += 1.7) for (const z of [-1.6, 1.4]) kit.box('gloss', '#7f9fb0', 0.06, 1.05, 1.6, 4.51, y, z, { cast: false });
    kit.box('gloss', '#56707c', 7.6, 1.6, 0.08, 0, 1, 3.02, { cast: false });
    kit.box('fabric', c.trim, 8, 0.1, 1, 0, 2, 3.4, { rx: 0.25 });
  },
  shop(kit, p) {
    const c = p.v ? { wall: '#e8dccb', sign: PALETTE.teal, stripe: PALETTE.teal } : { wall: '#d9b99a', sign: PALETTE.terracotta, stripe: PALETTE.terracotta };
    kit.box('matte', c.wall, 8, 3.8, 5.6, 0, 1.9, -0.2);
    kit.box('matte', PALETTE.stoneLight, 8.2, 0.5, 5.8, 0, 3.95, -0.2);
    kit.box('gloss', '#56707c', 5, 1.7, 0.08, -1.1, 1.3, 2.63, { cast: false });
    kit.box('glow', '#ffdf9e', 4.6, 0.08, 0.04, -1.1, 2.05, 2.69, { cast: false });
    kit.box('satin', PALETTE.walnut, 1.1, 2.1, 0.08, 2.6, 1.05, 2.64, { cast: false });
    for (let i = 0; i < 12; i++) kit.box('fabric', i % 2 ? PALETTE.cream : c.stripe, 0.62, 0.06, 1, -3.4 + i * 0.62, 2.5, 3, { rx: 0.3 });
    kit.box('satin', c.sign, 4.6, 0.7, 0.12, 0, 3.25, 2.68);
    // what it sells: a cup or a slice of pizza
    if (p.v) {
      kit.cyl('satin', PALETTE.cream, 0.42, 0.32, 0.7, 0, 4.7, 1.8, { seg: 16 });
      kit.torus('satin', PALETTE.cream, 0.2, 0.06, 0.46, 4.7, 1.8);
      kit.cyl('satin', PALETTE.walnutDark, 0.38, 0.38, 0.02, 0, 5.04, 1.8, { seg: 16, cast: false });
    } else {
      kit.cyl('satin', '#e8b04a', 0.62, 0.62, 0.12, 0, 4.9, 1.8, { seg: 3, rx: Math.PI / 2, ry: Math.PI / 3 });
      for (const [x, y] of [[-0.15, 5], [0.17, 4.98], [0, 4.72]]) kit.cyl('satin', '#c8402f', 0.1, 0.1, 0.16, x, y, 1.8, { rx: Math.PI / 2, seg: 10, cast: false });
    }
  },
  cafe(kit, _p, rng) {
    const color = [PALETTE.mustard, PALETTE.teal, PALETTE.terracotta][Math.floor(rng() * 3)];
    kit.cyl('satin', PALETTE.oakLight, 0.45, 0.45, 0.05, 0, 0.76, 0, { seg: 18 });
    kit.cyl('metal', PALETTE.graphite, 0.035, 0.035, 2.5, 0, 1.25, 0, { seg: 8 });
    kit.cyl('metal', PALETTE.graphite, 0.24, 0.28, 0.05, 0, 0.05, 0, { seg: 12, cast: false });
    kit.cyl('fabric', color, 0.05, 1.35, 0.5, 0, 2.4, 0, { seg: 8 });
    for (const s of [-1, 1]) {
      kit.box('satin', PALETTE.oak, 0.38, 0.05, 0.38, s * 0.62, 0.45, 0);
      kit.box('satin', PALETTE.oak, 0.05, 0.42, 0.38, s * 0.8, 0.68, 0);
      kit.cyl('metal', PALETTE.graphite, 0.03, 0.03, 0.44, s * 0.62, 0.22, 0, { seg: 6, cast: false });
    }
    kit.cyl('satin', PALETTE.plasticWhite, 0.06, 0.05, 0.09, 0.16, 0.83, 0.1, { seg: 10, cast: false });
  },
  truck(kit) {
    kit.rbox('gloss', PALETTE.mustard, 3.3, 1.9, 1.9, 0.12, -0.6, 1.45, 0);
    kit.rbox('gloss', PALETTE.cream, 1.2, 1.4, 1.8, 0.16, 1.65, 1.15, 0);
    kit.box('gloss', '#1c2426', 0.06, 0.6, 1.4, 2.23, 1.4, 0, { cast: false });
    kit.box('glow', '#fff0c8', 2, 0.8, 0.05, -0.6, 1.6, 0.94, { cast: false });
    kit.box('satin', PALETTE.oakLight, 2.2, 0.06, 0.4, -0.6, 1.16, 1.1);
    for (let i = 0; i < 6; i++) kit.box('fabric', i % 2 ? PALETTE.cream : PALETTE.terracotta, 0.4, 0.05, 0.9, -1.6 + i * 0.4, 2.2, 1.3, { rx: 0.3 });
    for (const x of [-1.6, 1.4]) for (const z of [-0.85, 0.85]) kit.cyl('satin', PALETTE.charcoal, 0.4, 0.4, 0.22, x, 0.4, z, { rx: Math.PI / 2, seg: 14 });
  },
  hoop(kit) {
    kit.cyl('metal', PALETTE.graphite, 0.08, 0.1, 2.8, 0, 1.4, 0, { seg: 8 });
    kit.box('satin', PALETTE.plasticWhite, 1.7, 1, 0.08, 0, 2.95, 0.3);
    kit.box('satin', PALETTE.terracotta, 0.6, 0.42, 0.02, 0, 2.8, 0.35, { cast: false });
    kit.torus('metal', '#e0662e', 0.24, 0.025, 0, 2.6, 0.6, { rx: Math.PI / 2 });
    kit.cyl('fabric', PALETTE.cream, 0.23, 0.14, 0.3, 0, 2.44, 0.6, { seg: 10, cast: false, detail: true });
  },
  busstop(kit) {
    for (const x of [-1.8, 1.8]) for (const z of [-0.6, 0.6]) kit.box('metal', PALETTE.graphite, 0.08, 2.4, 0.08, x, 1.2, z);
    kit.box('satin', PALETTE.graphite, 4, 0.1, 1.5, 0, 2.45, 0);
    kit.box('gloss', '#8fb0bd', 3.5, 1.4, 0.05, 0, 1.4, -0.62);
    kit.box('satin', PALETTE.oak, 2.6, 0.08, 0.45, -0.3, 0.5, -0.3);
    kit.box('glow', BRAND, 0.05, 1.3, 0.9, 1.84, 1.35, 0, { cast: false });
  },
  rocket(kit) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      kit.box('satin', PALETTE.terracotta, 0.14, 1.9, 1.1, Math.sin(a) * 1.25, 1.25, Math.cos(a) * 1.25, { ry: a });
    }
    kit.cyl('metal', PALETTE.graphite, 0.5, 0.85, 0.7, 0, 0.5, 0, { seg: 18 });
    kit.cyl('gloss', PALETTE.plasticWhite, 1.05, 1.05, 5.4, 0, 3.5, 0, { seg: 26 });
    kit.cyl('gloss', PALETTE.terracotta, 1.06, 1.06, 0.4, 0, 1.6, 0, { seg: 26 });
    kit.cyl('gloss', PALETTE.terracotta, 0.7, 1.05, 1.3, 0, 6.85, 0, { seg: 26 });
    kit.cyl('gloss', PALETTE.terracotta, 0.04, 0.7, 1.7, 0, 8.35, 0, { seg: 26 });
    for (const y of [4.9, 3.6]) {
      kit.torus('metal', PALETTE.chrome, 0.36, 0.07, 0, y, 1.04);
      kit.cyl('glow', PALETTE.torch, 0.32, 0.32, 0.06, 0, y, 1.04, { rx: Math.PI / 2, seg: 18, cast: false });
    }
    // service tower
    for (const z of [-0.3, 0.3]) kit.box('metal', PALETTE.metal, 0.1, 6.6, 0.1, -1.6, 3.3, z);
    for (let y = 0.6; y < 6.6; y += 0.8) kit.box('metal', PALETTE.metal, 0.08, 0.07, 0.6, -1.6, y, 0, { cast: false });
    for (const y of [2.6, 5.4]) kit.box('metal', PALETTE.metal, 0.6, 0.08, 0.3, -1.3, y, 0);
  },
  tube(kit) {
    kit.cyl('gloss', PALETTE.stoneLight, 0.75, 0.75, 6, 0, 0.9, 0, { rz: Math.PI / 2, seg: 20 });
    for (const x of [-2, 0, 2]) {
      kit.torus('metal', PALETTE.metal, 0.77, 0.07, x, 0.9, 0, { ry: Math.PI / 2 });
      for (const s of [-1, 1]) kit.box('glow', PALETTE.torch, 0.9, 0.24, 0.05, x + 1, 1.1, s * 0.73, { cast: false });
    }
  },
  solar(kit) {
    kit.box('gloss', '#1c2f66', 5, 0.07, 2.5, 0, 1.1, 0, { rx: 0.42 });
    for (let i = -2; i <= 2; i++) kit.box('metal', PALETTE.chrome, 0.04, 0.03, 2.5, i * 1.2, 1.14, 0, { rx: 0.42, cast: false });
    kit.box('metal', PALETTE.chrome, 5, 0.03, 0.04, 0, 1.145, 0, { rx: 0.42, cast: false });
    for (const x of [-1.6, 1.6]) kit.cyl('metal', PALETTE.metal, 0.07, 0.1, 1.05, x, 0.52, 0, { seg: 8 });
  },
  rover(kit) {
    kit.rbox('gloss', PALETTE.plasticWhite, 2.3, 0.5, 1.2, 0.12, 0, 0.75, 0);
    kit.sphere('gloss', PALETTE.teal, 0.62, 0.55, 0.52, 0.45, 1, 0, { seg: 20 });
    kit.box('satin', PALETTE.mustard, 0.8, 0.35, 0.9, -0.7, 1.15, 0);
    kit.cyl('metal', PALETTE.metal, 0.03, 0.03, 0.9, -1, 1.6, 0.4, { seg: 6 });
    kit.sphere('glow', PALETTE.terracotta, 0.07, 0.07, 0.07, -1, 2.05, 0.4, { cast: false });
    for (const x of [-1, 0, 1]) for (const z of [-0.8, 0.8]) kit.cyl('satin', PALETTE.charcoal, 0.36, 0.36, 0.28, x, 0.36, z, { rx: Math.PI / 2, seg: 14 });
    for (const z of [-0.35, 0.35]) kit.box('glow', '#fff3cf', 0.04, 0.14, 0.22, 1.16, 0.78, z, { cast: false });
  },
  crystal(kit, p, rng) {
    const color = (Math.abs(p.x) | 0) % 2 ? '#8f6bff' : '#46c8f0';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const h = i === 0 ? 2.1 : 0.7 + rng() * 0.9;
      const r = i === 0 ? 0 : 0.42;
      const o = { rx: Math.cos(a) * (i ? 0.35 : 0.06), rz: -Math.sin(a) * (i ? 0.35 : 0.06) };
      kit.cyl('gloss', color, 0.04, 0.24, h, Math.sin(a) * r, h / 2 - 0.05, Math.cos(a) * r, { seg: 6, ...o });
    }
    kit.cyl('glow', color, 0.62, 0.62, 0.02, 0, 0.02, 0, { seg: 18, cast: false });
  },
  rock(kit, _p, rng) {
    kit.ico('matte', '#77747f', 0.85, 0, 0.25, 0, { sy: 0.65 });
    kit.ico('matte', '#8d8a94', 0.5, 0.35 - rng() * 0.7, 0.3, 0.35, { sy: 0.8 });
  },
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
