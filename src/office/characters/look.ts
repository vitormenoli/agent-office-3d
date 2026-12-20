/**
 * Deterministic visual identity for a character, derived from its agent key:
 * skin tone, hair style & color, pants, accessory. The shirt uses the agent color.
 */
import type { CrewLook } from '../../../shared/crew.ts';
import { hashString, mulberry32 } from '../util/random.ts';

export type HairStyle = 'short' | 'bun' | 'beanie' | 'cap' | 'curly' | 'long' | 'bald';
export type Accessory = 'none' | 'headset' | 'glasses';

export interface CrewDesign {
  id: CrewLook;
  cloth: string;
  leather: string;
  metal: string;
  /** Tunic brightness relative to the label color (darker cloth, same hue). */
  tunicShade: number;
  body: { width: number; depth: number; belly: number; arms: number };
  face: {
    head: [number, number, number];
    /** Jaw width, 0 for a narrow chin. */
    jaw: number;
    eyes: number;
    nose: number;
    /** Brow thickness and tilt (positive = stern, negative = gentle). */
    brow: number;
    browTilt: number;
    mouth: 'smile' | 'firm' | 'smirk';
  };
  /** Standing posture: chest lean back, arms held away from the body, chin up (radians). */
  stance?: { chest: number; arms: number; chin: number };
}

export interface Look {
  skin: string;
  hair: HairStyle;
  hairColor: string;
  /** Hat color for beanie/cap. */
  hatColor: string;
  pants: string;
  shoes: string;
  accessory: Accessory;
  /** Slight per-character height variation. */
  height: number;
  /** Crew design: face, build and outfit (drawn by CrewGear). */
  gear?: CrewDesign;
}

const SKINS = ['#f6d3b3', '#eab894', '#d39a6f', '#b07650', '#8a5a3b', '#f3c9a5', '#c58a63'];
const HAIR_COLORS = ['#2b2220', '#4a2f20', '#7a4a2a', '#b06a3b', '#d9b26a', '#1f1f2e', '#9ea3a8', '#c2563f'];
const HAIRS: HairStyle[] = ['short', 'bun', 'beanie', 'cap', 'curly', 'long', 'short', 'bald'];
const HATS = ['#3b403c', '#c7714d', '#4e7f78', '#dba744', '#5f7d64'];
const PANTS = ['#2f3a4a', '#3a3f3b', '#4a3f35', '#283238', '#5a4b3c', '#3d4a5c'];
const SHOES = ['#1d201e', '#f2f1ec', '#5f3f2b', '#2b2f2c'];
const ACCESSORIES: Accessory[] = ['headset', 'none', 'glasses', 'headset', 'none', 'glasses', 'none'];

export function lookFor(key: string): Look {
  const rng = mulberry32(hashString(key) ^ 0x9e3779b9);
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rng() * arr.length)];
  const hair = pick(HAIRS);
  let accessory = pick(ACCESSORIES);
  // caps/beanies + headsets clash visually; glasses are fine.
  if ((hair === 'beanie' || hair === 'cap') && accessory === 'headset') accessory = 'glasses';
  return {
    skin: pick(SKINS),
    hair,
    hairColor: pick(HAIR_COLORS),
    hatColor: pick(HATS),
    pants: pick(PANTS),
    shoes: pick(SHOES),
    accessory,
    height: 0.96 + rng() * 0.08,
  };
}

/**
 * Original crew designs. Hair color, hair/beard shape and build carry the identity, so each one
 * reads from the default (far) camera: slim brown-haired inventor, athletic blonde with braids,
 * round fair-haired scholar, short stocky redhead, towering red-bearded chief, blond-bearded smith.
 */
const CREW_DESIGNS: Record<CrewLook, Look> = {
  strategist: {
    skin: '#f0c19a', hair: 'short', hairColor: '#50301c', hatColor: '#3d3566', pants: '#3b332c', shoes: '#3b2c24',
    accessory: 'none', height: 1,
    gear: {
      id: 'strategist', cloth: '#4a3f78', leather: '#7a5030', metal: '#c08a4a', tunicShade: 0.4,
      body: { width: 0.82, depth: 0.86, belly: 0, arms: 0.84 },
      face: { head: [0.95, 1.02, 0.96], jaw: 0, eyes: 1.18, nose: 0.85, brow: 0.9, browTilt: -0.1, mouth: 'smile' },
    },
  },
  warrior: {
    skin: '#f3c9a5', hair: 'short', hairColor: '#eeb233', hatColor: '#7d2430', pants: '#3a2a30', shoes: '#2b2f2c',
    accessory: 'none', height: 1.04,
    gear: {
      id: 'warrior', cloth: '#a82a3c', leather: '#5f3f2b', metal: '#aab2ba', tunicShade: 0.5,
      body: { width: 0.97, depth: 0.94, belly: 0, arms: 1.06 },
      face: { head: [0.95, 1, 0.96], jaw: 0, eyes: 1.08, nose: 0.8, brow: 1, browTilt: 0.3, mouth: 'firm' },
      stance: { chest: -0.07, arms: 0.3, chin: -0.05 },
    },
  },
  scholar: {
    skin: '#f6d3b3', hair: 'short', hairColor: '#f0cd7a', hatColor: '#2f6b62', pants: '#28403f', shoes: '#5f3f2b',
    accessory: 'glasses', height: 1.02,
    gear: {
      id: 'scholar', cloth: '#1f5f58', leather: '#7a5636', metal: '#8a6a3a', tunicShade: 0.45,
      body: { width: 1.36, depth: 1.34, belly: 1, arms: 1.22 },
      face: { head: [1.1, 0.98, 1.04], jaw: 1.06, eyes: 1.14, nose: 1.15, brow: 0.9, browTilt: -0.28, mouth: 'smile' },
    },
  },
  brawler: {
    skin: '#eab894', hair: 'short', hairColor: '#d9531e', hatColor: '#4a2f20', pants: '#3f342b', shoes: '#1d201e',
    accessory: 'none', height: 0.84,
    gear: {
      id: 'brawler', cloth: '#4b2f1e', leather: '#2f211a', metal: '#8f979e', tunicShade: 0.42,
      body: { width: 1.4, depth: 1.16, belly: 0, arms: 1.55 },
      face: { head: [1.02, 0.95, 0.98], jaw: 1.06, eyes: 0.9, nose: 1.35, brow: 1.4, browTilt: 0.32, mouth: 'smirk' },
      stance: { chest: -0.1, arms: 0.38, chin: -0.1 },
    },
  },
  chief: {
    skin: '#eab894', hair: 'long', hairColor: '#a03210', hatColor: '#1f3358', pants: '#232f45', shoes: '#1d201e',
    accessory: 'none', height: 1.2,
    gear: {
      id: 'chief', cloth: '#1f3a6b', leather: '#d8cdb8', metal: '#d9ab3f', tunicShade: 0.42,
      body: { width: 1.42, depth: 1.26, belly: 0.5, arms: 1.4 },
      face: { head: [1.04, 1.02, 1.02], jaw: 1.04, eyes: 0.92, nose: 1.4, brow: 1.7, browTilt: 0.18, mouth: 'firm' },
      stance: { chest: -0.06, arms: 0.26, chin: 0 },
    },
  },
  smith: {
    skin: '#e3a983', hair: 'bald', hairColor: '#dda343', hatColor: '#1f7a74', pants: '#37474a', shoes: '#2b2f2c',
    accessory: 'none', height: 0.98,
    gear: {
      id: 'smith', cloth: '#1f7a74', leather: '#573724', metal: '#9aa3ab', tunicShade: 0.14,
      body: { width: 1.28, depth: 1.22, belly: 0.9, arms: 1.4 },
      face: { head: [1.04, 0.97, 1.02], jaw: 1.06, eyes: 0.94, nose: 1.6, brow: 1.4, browTilt: -0.14, mouth: 'smile' },
    },
  },
};

export function crewLookFor(id: CrewLook): Look {
  return CREW_DESIGNS[id];
}
