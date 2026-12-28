/**
 * First-person player ("VOCÊ"): mutable pose + pure movement/collision helpers.
 *
 * Conventions match the characters: yaw 0 faces +z, forward = (sin yaw, cos yaw).
 * Collision uses the shared NavGrid, whose cells are already inflated by AGENT_RADIUS, so a
 * point test keeps the whole body clear of walls, glass and furniture. Other characters are
 * circles the player is pushed out of. Movement slides along obstacles (x and z resolved
 * separately) instead of stopping dead.
 */
import { DOOR, type Vec2 } from '../layout.ts';

/** Eye height of the player camera (meters). Characters' head centers are ≈1.55 m. */
export const EYE_HEIGHT = 1.58;
export const WALK_SPEED = 2.4;
export const RUN_SPEED = 4.6;
/** Distance kept between the player and another character's center. */
export const BODY_GAP = 0.55;
/** How close (meters) the player must be to talk to / look through an agent. */
export const INTERACT_RANGE = 2.5;
/** Take-off speed and gravity of a jump: about 1.15 m high, enough for a crate. */
export const JUMP_SPEED = 5;
export const GRAVITY = 11;
export const PITCH_LIMIT = 1.35;
export const PLAYER_KEY = '__player__';
export const PLAYER_COLOR = '#FF8A3D';

/** Where the player can stand: the nav grid of one office, or a whole building. */
export interface Walkable {
  isWalkable(x: number, z: number): boolean;
  /** Called after every small step, e.g. to follow the height of the stairs. */
  moved?(x: number, z: number): void;
}

export interface PlayerState {
  x: number;
  /** Height of the feet from the ground floor (building view; 0 in the open office). */
  y: number;
  z: number;
  /** Facing (yaw 0 = +z). */
  yaw: number;
  /** Look up (+) / down (−), radians. */
  pitch: number;
  /** Current horizontal speed (m/s), used for the walk cycle. */
  speed: number;
  walkPhase: number;
  /** Direction of the last step (same convention as `yaw`): the body turns to it in third person. */
  heading: number;
  /** Height of the feet above the ground under them (jumping, falling or held by the mouse). */
  air: number;
  /** Vertical speed (m/s). */
  vy: number;
}

export interface MoveInput {
  forward: number; // -1..1 (W = +1)
  strafe: number; // -1..1 (D = +1)
  run: boolean;
}

export function createPlayer(): PlayerState {
  // Just inside the door, facing into the office (+x).
  return { x: DOOR.spawn.x + 0.9, y: 0, z: DOOR.spawn.z, yaw: Math.PI / 2, pitch: -0.08, speed: 0, walkPhase: 0, heading: Math.PI / 2, air: 0, vy: 0 };
}

export function forwardOf(yaw: number): Vec2 {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

/** Right-hand vector for a yaw (screen right while looking along `forwardOf(yaw)`). */
export function rightOf(yaw: number): Vec2 {
  return { x: -Math.cos(yaw), z: Math.sin(yaw) };
}

export function applyLook(p: PlayerState, dx: number, dy: number, sensitivity = 0.0022): void {
  p.yaw -= dx * sensitivity;
  p.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, p.pitch - dy * sensitivity));
}

/** Jump, only from the ground. */
export function jump(p: PlayerState): void {
  if (p.air === 0) p.vy = JUMP_SPEED;
}

/** Anything that can be in the air: the player and the agents. */
export interface Airborne {
  air: number;
  vy: number;
}

/** Vertical motion. Returns true on the step that lands. */
export function stepAir(p: Airborne, dt: number): boolean {
  if (p.air === 0 && p.vy <= 0) return false;
  p.air += p.vy * dt - (GRAVITY * dt * dt) / 2;
  p.vy -= GRAVITY * dt;
  if (p.air > 0) return false;
  p.air = 0;
  p.vy = 0;
  return true;
}

/** The ground under the feet is now at height `y`: steps are followed, a ledge starts a fall. */
export function followGround(p: PlayerState, y: number): void {
  const drop = p.y - y;
  p.air = p.air === 0 && p.vy <= 0 && drop < 0.3 ? 0 : Math.max(0, p.air + drop);
  p.y = y;
}

function blockedByBody(x: number, z: number, bodies: readonly Vec2[]): boolean {
  for (const b of bodies) {
    const dx = x - b.x;
    const dz = z - b.z;
    if (dx * dx + dz * dz < BODY_GAP * BODY_GAP) return true;
  }
  return false;
}

function free(grid: Walkable, x: number, z: number, bodies: readonly Vec2[]): boolean {
  return grid.isWalkable(x, z) && !blockedByBody(x, z, bodies);
}

/**
 * Advance the player by `dt` seconds. Never moves into a blocked cell or into another body;
 * slides along the free axis when the diagonal move is blocked. Returns the distance moved.
 */
export function stepPlayer(p: PlayerState, input: MoveInput, dt: number, grid: Walkable, bodies: readonly Vec2[] = []): number {
  const f = forwardOf(p.yaw);
  const r = rightOf(p.yaw);
  let mx = f.x * input.forward + r.x * input.strafe;
  let mz = f.z * input.forward + r.z * input.strafe;
  const len = Math.hypot(mx, mz);
  if (len < 1e-6 || dt <= 0) {
    p.speed = 0;
    return 0;
  }
  const speed = input.run ? RUN_SPEED : WALK_SPEED;
  mx = (mx / len) * speed * dt;
  mz = (mz / len) * speed * dt;

  // Sub-steps so a fast frame can never tunnel through a thin obstacle (cell = 0.2 m).
  const steps = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.08));
  const sx = mx / steps;
  const sz = mz / steps;
  const startX = p.x;
  const startZ = p.z;
  // If the player is somehow inside a body (an agent walked into them), let them walk out.
  const inside = blockedByBody(p.x, p.z, bodies);
  const others = inside ? [] : bodies;
  for (let i = 0; i < steps; i++) {
    if (free(grid, p.x + sx, p.z + sz, others)) {
      p.x += sx;
      p.z += sz;
    } else if (free(grid, p.x + sx, p.z, others)) {
      p.x += sx;
    } else if (free(grid, p.x, p.z + sz, others)) {
      p.z += sz;
    } else break;
    grid.moved?.(p.x, p.z);
  }
  const moved = Math.hypot(p.x - startX, p.z - startZ);
  p.speed = moved / dt;
  p.walkPhase += moved * 4.2;
  if (moved > 0) p.heading = Math.atan2(p.x - startX, p.z - startZ);
  return moved;
}

/** Nearest body within `range` that the player is roughly facing (±70°), else the nearest one in range. */
export function pickNearby<T extends Vec2>(p: PlayerState, bodies: readonly T[], range = INTERACT_RANGE): T | null {
  const f = forwardOf(p.yaw);
  let best: T | null = null;
  let bestScore = Infinity;
  for (const b of bodies) {
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > range) continue;
    const facing = d < 1e-3 ? 1 : (dx * f.x + dz * f.z) / d;
    // Prefer what is in front of the player; something behind still counts, but scores worse.
    const score = d * (facing > 0.34 ? 1 : 3);
    if (score < bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best;
}
