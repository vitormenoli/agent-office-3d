/**
 * Picks up a character with the mouse in the overview and sets it down somewhere else: the player,
 * or an agent (which then walks back to what it was doing). Character.tsx starts the drag; this
 * component follows the pointer until it is released.
 */
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useOfficeStore } from '../../state/store.ts';
import { HOLD_HEIGHT } from '../characters/crowd.ts';
import { getNavGrid } from '../nav/index.ts';
import { useScene } from '../runtime.ts';
import { grab } from './grab.ts';
import { dropSpot } from './place.ts';
import { PLAYER_KEY } from './player.ts';
import { fp } from './runtime.ts';

/** Pixels the pointer moves before a press becomes a drag. */
const THRESHOLD = 6;
/** The pointer holds the character by the chest. */
const GRIP = HOLD_HEIGHT + 0.9;

export function DragLayer() {
  const { crowd } = useScene();
  const get = useThree((s) => s.get);
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    const canvas = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GRIP);
    const hit = new THREE.Vector3();
    let start: { id: number; x: number; y: number } | null = null;

    const orbit = (on: boolean) => {
      const c = get().controls as unknown as { enabled: boolean } | null;
      if (c) c.enabled = on && useOfficeStore.getState().viewMode === 'overview';
    };
    const release = () => {
      if (grab.key === null) return;
      if (grab.moved) {
        grab.droppedAt = performance.now();
        if (grab.key !== PLAYER_KEY) crowd.letGo(grab.key);
      }
      grab.key = null;
      grab.moved = false;
      start = null;
      canvas.style.cursor = '';
      orbit(true);
    };
    const onDown = (e: PointerEvent) => {
      if (start && e.pointerId !== start.id) release(); // second finger: pinch
    };
    // Runs after the character's own handler: the camera must not take the first pixels of the drag.
    const onGrab = () => {
      if (grab.key !== null) orbit(false);
    };
    const onMove = (e: PointerEvent) => {
      if (grab.key === null) return;
      start ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
      if (e.pointerId !== start.id) return;
      if (e.buttons === 0) return release();
      if (!grab.moved) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < THRESHOLD) return;
        if (grab.key !== PLAYER_KEY && !crowd.hold(grab.key)) return release();
        grab.moved = true;
        useOfficeStore.getState().follow(null);
        canvas.style.cursor = 'grabbing';
      }
      const box = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
      ray.setFromCamera(ndc, get().camera);
      if (!ray.ray.intersectPlane(plane, hit)) return;
      if (grab.key === PLAYER_KEY) {
        const at = dropSpot(hit.x, hit.z);
        if (at) Object.assign(fp.player, at);
      } else {
        const grid = getNavGrid();
        const at = grid.isWalkable(hit.x, hit.z) ? { x: hit.x, z: hit.z } : grid.nearestFree(hit.x, hit.z, 12);
        if (at) crowd.carry(grab.key, at.x, at.z);
      }
    };
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerdown', onGrab);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    return () => {
      release();
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerdown', onGrab);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
    };
  }, [crowd, get, gl]);

  return null;
}
