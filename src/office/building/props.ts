/**
 * What stands on the grounds around the building, per theme: placement, footprint and height.
 * Drawn by grounds.ts and used as obstacles by plan.ts. The camera looks from +x/+z, so tall
 * things stay away from the front corner.
 */
import type { Rect } from '../layout.ts';
import type { ThemeId } from '../themes.ts';

export type PropKind =
  // castle
  | 'house' | 'chapel' | 'windmill' | 'forge' | 'stall' | 'well' | 'cart' | 'hay' | 'sheep' | 'fence' | 'pine' | 'torch'
  // office
  | 'tower' | 'shop' | 'cafe' | 'truck' | 'hoop' | 'busstop' | 'car' | 'bench' | 'lamp' | 'fountain' | 'hedge' | 'tree'
  // space
  | 'rocket' | 'dome' | 'tube' | 'solar' | 'rover' | 'crystal' | 'rock' | 'crate' | 'ship' | 'antenna' | 'beacon';

export interface Prop {
  kind: PropKind;
  x: number;
  z: number;
  /** Quarter turns only, so the footprint stays axis-aligned. */
  turn?: 0 | 1 | 2 | 3;
  /** Color / size variant. */
  v?: number;
}

/** Width (along x) and depth (along z) before turning, height. `top`: the player can jump on it. */
interface Size {
  w: number;
  d: number;
  h: number;
  top?: true;
}

const SIZE: Record<PropKind, Size> = {
  house: { w: 4.4, d: 3.6, h: 4.4 },
  chapel: { w: 5, d: 8, h: 7 },
  windmill: { w: 4, d: 4, h: 8 },
  forge: { w: 5, d: 4, h: 3.4 },
  stall: { w: 2.4, d: 1.5, h: 2.3 },
  well: { w: 1.7, d: 1.7, h: 2.9 },
  cart: { w: 1.9, d: 1.2, h: 1.1 },
  hay: { w: 1.3, d: 1, h: 0.7, top: true },
  sheep: { w: 0.9, d: 0.6, h: 0.8 },
  fence: { w: 3, d: 0.2, h: 0.9 },
  pine: { w: 0.6, d: 0.6, h: 3.4 },
  torch: { w: 0.3, d: 0.3, h: 2 },
  tower: { w: 9, d: 6, h: 9 },
  shop: { w: 8, d: 6, h: 4.4 },
  cafe: { w: 1.5, d: 1.5, h: 2.6 },
  truck: { w: 4.6, d: 2, h: 2.7 },
  hoop: { w: 0.4, d: 0.4, h: 3.2 },
  busstop: { w: 4, d: 1.5, h: 2.6 },
  car: { w: 3.6, d: 1.7, h: 1.4 },
  bench: { w: 1.6, d: 0.6, h: 0.48, top: true },
  lamp: { w: 0.3, d: 0.3, h: 3.2 },
  fountain: { w: 4, d: 4, h: 1.9 },
  hedge: { w: 3, d: 0.8, h: 0.95, top: true },
  tree: { w: 0.6, d: 0.6, h: 3 },
  rocket: { w: 3.4, d: 3.4, h: 10 },
  dome: { w: 5, d: 5, h: 2.9 },
  tube: { w: 6, d: 1.6, h: 1.8 },
  solar: { w: 5, d: 2.6, h: 1.7 },
  rover: { w: 3, d: 2, h: 1.7 },
  crystal: { w: 1.5, d: 1.5, h: 2.2 },
  rock: { w: 1.7, d: 1.4, h: 0.8, top: true },
  crate: { w: 1.4, d: 1.4, h: 1.1, top: true },
  ship: { w: 5.6, d: 4, h: 2.6 },
  antenna: { w: 1.2, d: 1.2, h: 3.2 },
  beacon: { w: 0.4, d: 0.4, h: 1 },
};

const at = (kind: PropKind, spots: [number, number, (0 | 1 | 2 | 3)?, number?][]): Prop[] => spots.map(([x, z, turn = 0, v = 0]) => ({ kind, x, z, turn, v }));

export const PROPS: Record<ThemeId, readonly Prop[]> = {
  // a city block: towers behind, shops on the left, a square in front, streets on two sides
  office: [
    ...at('tower', [[-24, -16, 0, 1], [-13.5, -16, 0, 3], [-3, -16, 0, 0], [7.5, -16, 0, 2], [17, -16, 0, 1]]),
    ...at('shop', [[-26, -6, 1, 0], [-26, 4, 1, 1]]),
    ...at('fountain', [[-4, 17.5]]),
    ...at('cafe', [[-13, 13.6], [-10.4, 16], [-13.4, 18.4], [-16, 16]]),
    ...at('truck', [[16, 15]]),
    ...at('hoop', [[-28.6, 15.5, 1], [-19.4, 15.5, 3]]),
    ...at('busstop', [[-13, 22.2]]),
    ...at('bench', [[-4, 13.6], [0.8, 17.5, 3], [-4, 21.4, 2]]),
    ...at('hedge', [[-10, 11], [-6, 11], [-2, 11], [2, 11], [16, -5, 1], [16, -1, 1], [16, 3, 1]]),
    ...at('lamp', [[6.6, 13], [11.4, 13], [6.6, 22], [11.4, 22], [-17.6, 22], [-8, 22.4], [21, 11], [21, -4]]),
    ...at('car', [[-20, 26, 0, 0], [-6, 29, 2, 1], [17, 26, 0, 2], [24, 12, 1, 3], [27, -8, 3, 0], [24, -14, 1, 1]]),
    ...at('tree', [[-20.5, 9.5], [-16.5, 5.5, 0, 1], [-16.5, -7, 0, 1], [19, 8], [19, 0.5, 0, 1], [19, -8], [-26, 32], [-16, 32, 0, 1], [-4, 32], [15, 32, 0, 1], [30.6, 18], [30.6, 5, 0, 1], [30.6, -9]]),
  ],
  // a village across the moat: market square, chapel, forge, mill, a field and a sheep pen
  castle: [
    ...at('well', [[0, 23]]),
    ...at('stall', [[-4.6, 20.6, 1, 0], [-4.6, 25.4, 1, 1], [0, 28.4, 2, 2], [4.9, 27, 3, 1]]),
    ...at('chapel', [[-18, 25, 1]]),
    ...at('house', [[-27, 9, 1, 0], [-27.5, 2, 1, 1], [-28, -6, 1, 0], [-26, 16, 1, 2], [-17, 19.2, 0, 0], [-11, 19.2, 0, 1], [-9, 28.5, 2, 2], [24, 3, 3, 1]]),
    ...at('forge', [[25, 11, 3]]),
    ...at('windmill', [[27, -7]]),
    ...at('fence', [[16, 24.5], [19, 24.5], [16, 27.7], [19, 27.7], [14.4, 26.1, 1], [20.6, 26.1, 1]]),
    ...at('sheep', [[16, 26], [18, 25.6, 1], [19.4, 26.7, 2]]),
    ...at('cart', [[14, 18.2], [21.5, 14.2, 1]]),
    ...at('hay', [[16.6, 20.6], [16.6, 22, 1]]),
    ...at('pine', [[-12, -19], [-6, -20.5], [0, -19], [6, -21], [12, -19], [18, -17.5], [-18, -17.5], [-25, -13], [-32, -1], [31.5, 1], [31.5, 13], [22, -13.5]]),
    ...at('tree', [[-22, 21], [4, 31.5, 0, 1], [-32, 6, 0, 1]]),
    ...at('torch', [[6.8, 11.3], [11.2, 11.3], [6.8, 17], [11.2, 17], [6.8, 22], [11.2, 22], [6.8, 28], [11.2, 28]]),
  ],
  // a colony on an asteroid: launch pad, landing pad, linked domes, solar field, craters
  space: [
    ...at('rocket', [[-20, 23]]),
    ...at('ship', [[19, 23]]),
    ...at('dome', [[-24, 6, 1, 0], [-24, -5, 1, 1], [23, 5, 3, 1], [23, -6, 3, 0]]),
    ...at('tube', [[-24, 0.5, 1], [23, -0.5, 1]]),
    ...at('solar', [[-11, -15.5], [-3, -15.5], [5, -15.5], [-7, -20], [1, -20]]),
    ...at('antenna', [[13, -15], [-18, -12]]),
    ...at('rover', [[2, 18.5]]),
    ...at('crystal', [[-11, 15], [-12.5, 29.5], [28, 14], [-28, 14.5], [10, -20], [3, 32]]),
    ...at('rock', [[-8.5, 22], [-17.5, 13], [13.6, 30], [-2, 27], [24, 12], [-16, -17]]),
    ...at('crate', [[13.4, 18.6], [14.9, 17.4, 0, 1], [-13.6, 19.4], [-13.4, 21.2, 0, 1]]),
    ...at('beacon', [[6.8, 12], [11.2, 12], [6.8, 18], [11.2, 18], [6.8, 24], [11.2, 24], [6.8, 30], [11.2, 30]]),
  ],
};

export function propRect(p: Prop): Rect {
  const { w, d } = SIZE[p.kind];
  const [sx, sz] = (p.turn ?? 0) % 2 === 1 ? [d, w] : [w, d];
  return { minX: p.x - sx / 2, maxX: p.x + sx / 2, minZ: p.z - sz / 2, maxZ: p.z + sz / 2, tag: p.kind };
}

/** Footprint of a prop. `stand`: flat top low enough to jump on. */
export interface Solid extends Rect {
  h: number;
  stand: boolean;
}

const cache = new Map<ThemeId, Solid[]>();

export function solids(theme: ThemeId): readonly Solid[] {
  let r = cache.get(theme);
  if (!r) cache.set(theme, (r = PROPS[theme].map((p) => ({ ...propRect(p), h: SIZE[p.kind].h, stand: SIZE[p.kind].top === true }))));
  return r;
}
