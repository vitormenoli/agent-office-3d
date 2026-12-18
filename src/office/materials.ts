/**
 * Art direction palette + shared materials.
 * Cozy stylized office: warm woods, off-white & graphite walls, muted sage/teal accents and the
 * brand green (#77DD77) used sparingly for LEDs and highlights.
 * Materials are module-level singletons (shared across meshes; three uploads them per renderer).
 */
import * as THREE from 'three';

export const BRAND = '#77DD77';
/** Night sky around the castle diorama. */
export const BACKGROUND = '#0b0d16';

/**
 * Medieval castle theme: grey stone walls and flagstones, dark oak and iron, crimson and royal
 * blue cloth with gold trim. Torch fire (`torch`) replaces the brand-green LEDs inside the scene.
 */
export const PALETTE = {
  floorWood: '#8a6a48',
  oak: '#9c7148',
  oakLight: '#b88d5e',
  walnut: '#5a3a22',
  walnutDark: '#3b2414',
  wall: '#9a948a',
  wallWarm: '#a39a8c',
  wallSage: '#8d877d',
  stone: '#8f897f',
  stoneDark: '#6a645b',
  stoneLight: '#b3ac9f',
  graphite: '#2b2520',
  graphiteSoft: '#3d342c',
  charcoal: '#1d1814',
  cream: '#e6d8b8',
  sage: '#8b2a2a',
  sageDark: '#5e1b1b',
  teal: '#2f4c86',
  tealDark: '#22386a',
  mustard: '#c9a227',
  terracotta: '#9a3b26',
  clay: '#7d3d26',
  blush: '#c4916a',
  metal: '#6f6b66',
  chrome: '#b89a52',
  plasticWhite: '#d8caa8',
  screenOff: '#0d100e',
  water: '#6fa3c8',
  torch: '#ff9a3c',
  gold: '#d4af37',
  foliage: ['#4f7a45', '#5d874c', '#43693f', '#6d9655', '#4a7550', '#77a05f'],
  books: ['#7a2420', '#5a3a22', '#2f4c86', '#3b5a2e', '#8b5a2b', '#c9a227', '#3d342c', '#e6d8b8', '#5e1b1b', '#6b4a2a', '#8a3324', '#2b2520'],
  brand: BRAND,
} as const;

export type Finish = 'matte' | 'satin' | 'gloss' | 'metal' | 'fabric' | 'foliage' | 'ceramic' | 'glow';

const cache = new Map<Finish, THREE.Material>();

/** White-based materials: per-instance color comes from InstancedMesh.instanceColor. */
export function finishMaterial(f: Finish): THREE.Material {
  let m = cache.get(f);
  if (m) return m;
  switch (f) {
    case 'matte':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0 });
      break;
    case 'satin':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.02 });
      break;
    case 'gloss':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.05 });
      break;
    case 'ceramic':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0 });
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.75 });
      break;
    case 'fabric':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.97, metalness: 0 });
      break;
    case 'foliage':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0, flatShading: true });
      break;
    case 'glow':
      m = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
      break;
  }
  cache.set(f, m);
  return m;
}

/** Emissive boost: with post-processing (HDR + bloom) glowing things are pushed above 1.0. */
export function glowBoost(postFx: boolean): number {
  return postFx ? 2.4 : 1;
}
