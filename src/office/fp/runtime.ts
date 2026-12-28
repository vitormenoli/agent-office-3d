/**
 * Per-frame first-person state shared by the rig, the player avatar and the agent monitor
 * (mutable on purpose: read and written every frame without React re-renders).
 */
import type { AgentLook } from './agentAnchor.ts';
import { createPlayer, type PlayerState } from './player.ts';

/**
 * Camera phase. `enter`/`exit` blend between the isometric view and the player's eyes,
 * `toAgent`/`fromAgent` between the player's eyes and an agent's eyes. All take TRANSITION_S.
 */
export type FpPhase = 'off' | 'enter' | 'fp' | 'toAgent' | 'agent' | 'fromAgent' | 'exit';

export const TRANSITION_S = 0.5;

export interface FpRuntime {
  player: PlayerState;
  phase: FpPhase;
  /** Seconds into the current transition. */
  t: number;
  /** Agent whose eyes the camera uses (agent / toAgent / fromAgent). */
  agentKey: string | null;
  /** Mouse-look offset while looking through an agent (radians). */
  lookYaw: number;
  lookPitch: number;
  /** Where the viewed agent looks (its monitors or floating panel), updated by the rig each frame. */
  look: AgentLook | null;
  /** Distance of the third-person camera behind the head right now (0: first person). */
  boom: number;
  /** Distance the third-person camera goes for (mouse wheel). */
  zoom: number;
  /** World the player's position belongs to (null: none yet). */
  world: 'open' | 'building' | null;
}

/** Below this distance the camera is inside the player's head. */
export const BODY_VISIBLE = 0.75;
export const BOOM = { min: 1.6, max: 7, start: 3.4 } as const;

export const fp: FpRuntime = {
  player: createPlayer(),
  phase: 'off',
  t: 0,
  agentKey: null,
  lookYaw: 0,
  lookPitch: 0,
  look: null,
  boom: 0,
  zoom: BOOM.start,
  world: null,
};

/** True when the player's own body should be hidden (camera inside the head). */
export function playerHidden(): boolean {
  return fp.phase === 'fp' && fp.boom < BODY_VISIBLE;
}

/** Smooth in-out curve for camera blends. */
export function easeInOut(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}
