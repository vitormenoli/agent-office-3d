/**
 * Where the player stands: keeps the position valid when the world around it changes (open office
 * ⇄ building, another theme, floors added or removed), and moves it for teleports and for the
 * mouse. No React and no camera here.
 */
import type { Vec2 } from '../layout.ts';
import { ARRIVAL_OUTSIDE, arrivalAt, isOutside, isOutsideFree, nearestOutside, STOREY, surfaceAt, type BuildingWorld } from '../building/plan.ts';
import { building, setBase } from '../building/runtime.ts';
import { activeTheme } from '../materials.ts';
import { getNavGrid } from '../nav/index.ts';
import { storeyIndex } from '../../state/floors.ts';
import { useOfficeStore, type TeleportTarget } from '../../state/store.ts';
import { createPlayer, followGround, type Walkable } from './player.ts';
import { fp } from './runtime.ts';

const clampLevel = (l: number) => Math.min(Math.max(0, building.ids.length - 1), Math.max(0, l));

export const buildingWorld = (): BuildingWorld => ({ theme: activeTheme(), levels: building.ids.length, office: getNavGrid() });

/** The building as the player walks it: offices, stairs and grounds. */
const buildingWalk: Walkable = {
  isWalkable: (x, z) => surfaceAt(buildingWorld(), x, z, fp.player.y, fp.player.y + fp.player.air) !== null,
  moved: (x, z) => followGround(fp.player, surfaceAt(buildingWorld(), x, z, fp.player.y, fp.player.y + fp.player.air) ?? fp.player.y),
};

export const walkable = (): Walkable => (building.on ? buildingWalk : getNavGrid());

/** Storey the player is on (the nearest one while on the stairs). */
export const playerLevel = (): number => clampLevel(Math.round(fp.player.y / STOREY));

/** The player's storey becomes the one drawn at world y = 0; the eyes move with it, so nothing jumps. */
export function syncStorey(): void {
  building.outside = isOutside(fp.player.x, fp.player.z);
  const level = playerLevel();
  setBase(level * STOREY);
  if (building.ids[level] !== undefined) useOfficeStore.getState().visitFloor(building.ids[level], building.outside);
}

function put(to: TeleportTarget): void {
  const at = to === 'outside' ? ARRIVAL_OUTSIDE : arrivalAt(clampLevel(to));
  Object.assign(fp.player, { ...at, heading: at.yaw, pitch: to === 'outside' ? 0.12 : -0.08, speed: 0, air: 0, vy: 0 });
  building.outside = to === 'outside';
}

export function teleportPlayer(to: TeleportTarget): void {
  put(to);
  syncStorey();
}

/** Entering first person: where the player stands on screen, else at the gate or inside the door of the floor shown. */
export function enterPlayer(): void {
  if (!building.on) return settlePlayer(false);
  const st = useOfficeStore.getState();
  const level = storeyIndex(building.ids, st.floor);
  const outside = isOutside(fp.player.x, fp.player.z);
  const free = buildingWalk.isWalkable(fp.player.x, fp.player.z);
  const seen = st.wholeBuilding ? outside : outside ? level === 0 : playerLevel() === level;
  if (!free || !seen) put(st.wholeBuilding ? 'outside' : level);
  syncStorey();
}

/**
 * A scene was just built (building switched on or off, another theme or quality): put the player on
 * solid ground in it, as close as possible to where it was.
 * @param walking the player is walking right now, so it must not end up somewhere else
 */
export function settlePlayer(walking: boolean): void {
  const p = fp.player;
  const was = fp.world;
  fp.world = building.on ? 'building' : 'open';
  p.air = 0;
  p.vy = 0;
  p.speed = 0;
  if (!building.on) {
    p.y = 0;
    if (!getNavGrid().isWalkable(p.x, p.z)) Object.assign(p, createPlayer());
    return;
  }
  const outside = isOutside(p.x, p.z);
  if (was === 'building') {
    if (outside) {
      p.y = 0;
      const at = nearestOutside(activeTheme(), p.x, p.z);
      if (at) Object.assign(p, at);
      else put('outside');
    } else if (!buildingWalk.isWalkable(p.x, p.z)) put(playerLevel());
  } else if (walking) {
    const level = storeyIndex(building.ids, useOfficeStore.getState().floor);
    p.y = level * STOREY;
    if (!buildingWalk.isWalkable(p.x, p.z)) put(level);
  } else put('outside');
  building.outside = isOutside(p.x, p.z);
}

/** Storeys were added or removed: the player stays on the same one. */
export function followStoreys(before: readonly string[]): void {
  const p = fp.player;
  if (before.length === 0 || isOutside(p.x, p.z)) return;
  const old = Math.min(before.length - 1, Math.max(0, Math.round(p.y / STOREY)));
  const now = building.ids.indexOf(before[old]);
  const level = now >= 0 ? now : clampLevel(old);
  p.y += (level - old) * STOREY;
  if (!buildingWalk.isWalkable(p.x, p.z)) put(level);
  if (fp.phase !== 'off') syncStorey();
}

/** Nearest place to (x, z) where the player can be set down in the overview, with its floor height. */
export function dropSpot(x: number, z: number): (Vec2 & { y: number }) | null {
  const grid = getNavGrid();
  const inside = () => (grid.isWalkable(x, z) ? { x, z } : grid.nearestFree(x, z, 12));
  if (!building.on) {
    const at = inside();
    return at && { ...at, y: 0 };
  }
  const st = useOfficeStore.getState();
  const level = storeyIndex(building.ids, st.floor);
  const out = st.wholeBuilding || (level === 0 && isOutside(x, z));
  const at = out ? (isOutsideFree(activeTheme(), x, z) ? { x, z } : nearestOutside(activeTheme(), x, z)) : inside();
  return at && { ...at, y: out ? 0 : level * STOREY };
}
