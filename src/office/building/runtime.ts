/**
 * Per-frame building state shared by the scene, the camera and the first-person rig (mutable on
 * purpose, like fp/runtime.ts). The storey on screen always sits at world y = 0: the whole
 * building moves down by `base`, so cameras, labels and screens don't care which floor it is.
 */
import type * as THREE from 'three';

export const building = {
  /** The scene is a building right now. */
  on: false,
  /** Storey ids, ground floor first. */
  ids: [] as readonly string[],
  /** Height of the storey shown at world y = 0. */
  base: 0,
  group: null as THREE.Object3D | null,
  /** The player is on the grounds. */
  outside: false,
};

export function setBase(y: number): void {
  building.base = y;
  if (building.group) building.group.position.y = -y;
}
