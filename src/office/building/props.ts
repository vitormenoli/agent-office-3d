/**
 * What stands on the grounds around the building, per theme: placement and footprint. Drawn by
 * grounds.ts and used as obstacles by plan.ts. The camera looks from +x/+z, so tall things stay
 * away from the front corner.
 */
import type { Rect } from '../layout.ts';
import type { ThemeId } from '../themes.ts';

export type PropKind =
  | 'house' | 'stall' | 'well' | 'cart' | 'hay' | 'tree' | 'pine' | 'torch'
  | 'car' | 'bench' | 'lamp' | 'fountain' | 'hedge'
  | 'dome' | 'crate' | 'ship' | 'antenna' | 'beacon';

export interface Prop {
  kind: PropKind;
  x: number;
  z: number;
  /** Quarter turns only, so the footprint stays axis-aligned. */
  turn?: 0 | 1 | 2 | 3;
  /** Color / size variant. */
  v?: number;
}

/** Footprint (w along x, d along z before turning). */
const SIZE: Record<PropKind, [number, number]> = {
  house: [4.4, 3.6],
  stall: [2.4, 1.5],
  well: [1.7, 1.7],
  cart: [1.9, 1.2],
  hay: [1.3, 1.0],
  tree: [0.6, 0.6],
  pine: [0.6, 0.6],
  torch: [0.3, 0.3],
  car: [3.6, 1.7],
  bench: [1.6, 0.6],
  lamp: [0.3, 0.3],
  fountain: [4, 4],
  hedge: [3, 0.8],
  dome: [5, 5],
  crate: [1.4, 1.4],
  ship: [5.6, 4],
  antenna: [1.2, 1.2],
  beacon: [0.4, 0.4],
};

const at = (kind: PropKind, spots: [number, number, (0 | 1 | 2 | 3)?, number?][]): Prop[] => spots.map(([x, z, turn = 0, v = 0]) => ({ kind, x, z, turn, v }));

export const PROPS: Record<ThemeId, readonly Prop[]> = {
  office: [
    ...at('fountain', [[-4, 18]]),
    ...at('tree', [[-24, 24, 0, 1], [-18, 26], [-25, 14], [-22, 6, 0, 1], [-25, -4], [-22, -13, 0, 1], [-12, -14], [-2, -15, 0, 1], [8, -14], [18, -14, 0, 1], [25, -10], [26, 0, 0, 1], [19, 8], [-12, 24], [24, 14, 0, 1]]),
    ...at('hedge', [[-10, 11.6], [-6, 11.6], [-2, 11.6], [2, 11.6], [16, -5, 1], [16, -1, 1], [16, 3, 1]]),
    ...at('bench', [[-9, 18, 1], [1, 18, 3], [-4, 13.8]]),
    ...at('lamp', [[6.6, 13], [11.4, 13], [6.6, 21], [11.4, 21], [-14, 14], [18, 14]]),
    ...at('car', [[-17, 20, 1, 0], [-20.5, 20, 1, 1], [20, 24, 0, 2], [25.5, 24, 0, 3]]),
  ],
  castle: [
    ...at('well', [[2, 19]]),
    ...at('house', [[-21, 9, 1, 0], [-22, 17, 1, 1], [-14, 25, 2, 2], [-6, 26, 2, 0], [-22.5, -10, 1, 2], [-11, -14, 0, 1], [0, -14.5, 0, 0], [11, -14, 0, 2], [23, -11, 3, 1], [25, -2, 3, 0], [20, 25.5, 2, 1]]),
    ...at('stall', [[-5, 16, 1, 0], [-5, 20, 1, 1], [3, 24, 2, 2], [15.5, 17.5, 3, 1]]),
    ...at('cart', [[14.5, 13], [-15, 14, 1]]),
    ...at('hay', [[-16.5, 6], [-17.6, 6.9], [20, 5], [21, 4.2]]),
    ...at('pine', [[-26, 26], [-25.5, 3], [-26, -4], [-17, -15], [-6, -15.5], [6, -15.5], [17, -15.5], [27.5, 9], [27, 16], [26.5, 27.5], [12, 27.5]]),
    ...at('tree', [[-10, 14], [20, 11, 0, 1], [-17, 1.5, 0, 1]]),
    ...at('torch', [[6.8, 11.2], [11.2, 11.2], [6.8, 18], [11.2, 18], [6.8, 25], [11.2, 25]]),
  ],
  space: [
    ...at('dome', [[-21, 10, 0, 0], [-8, 23, 0, 1], [-21, -11, 0, 1], [22, -11, 0, 0]]),
    ...at('ship', [[20, 21]]),
    ...at('crate', [[-14, 14], [-15.5, 14.2], [-14.6, 15.6, 0, 1], [18, 6], [18.2, 7.6, 0, 1], [2, 16], [-24, 20, 0, 1]]),
    ...at('antenna', [[25, 2], [-24, 2], [0, -14], [12, -14]]),
    ...at('beacon', [[6.8, 12], [11.2, 12], [6.8, 18], [11.2, 18], [6.8, 24], [11.2, 24], [-15, 20], [16, 13]]),
  ],
};

export function propRect(p: Prop): Rect {
  const [w, d] = SIZE[p.kind];
  const [sx, sz] = (p.turn ?? 0) % 2 === 1 ? [d, w] : [w, d];
  return { minX: p.x - sx / 2, maxX: p.x + sx / 2, minZ: p.z - sz / 2, maxZ: p.z + sz / 2, tag: p.kind };
}

const cache = new Map<ThemeId, Rect[]>();

export function solidRects(theme: ThemeId): readonly Rect[] {
  let r = cache.get(theme);
  if (!r) cache.set(theme, (r = PROPS[theme].map(propRect)));
  return r;
}
