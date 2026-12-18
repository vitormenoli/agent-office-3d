/**
 * Torch flames on the castle wall sconces: two stacked glowing cones per torch that flicker,
 * plus a warm point light on a few of them (only when the quality preset allows point lights).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PALETTE } from '../materials.ts';
import { TORCHES, torchFlamePosition } from './castle.ts';

export function Torches({ glow, lights }: { glow: number; lights: boolean }) {
  const mats = useMemo(() => {
    const outer = new THREE.MeshBasicMaterial({ color: PALETTE.torch, toneMapped: false, transparent: true, opacity: 0.85, depthWrite: false });
    outer.color.multiplyScalar(glow);
    const inner = new THREE.MeshBasicMaterial({ color: '#ffe08a', toneMapped: false });
    inner.color.multiplyScalar(glow);
    return { outer, inner, geo: new THREE.ConeGeometry(1, 1, 8) };
  }, [glow]);
  useEffect(
    () => () => {
      mats.outer.dispose();
      mats.inner.dispose();
      mats.geo.dispose();
    },
    [mats],
  );

  const flames = useRef<(THREE.Group | null)[]>([]);
  const pointLights = useRef<(THREE.PointLight | null)[]>([]);
  const seeds = useMemo(() => TORCHES.map((_, i) => i * 1.7 + 0.3), []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    TORCHES.forEach((_, i) => {
      const s = seeds[i];
      const f = 1 + Math.sin(t * 11 + s) * 0.08 + Math.sin(t * 23 + s * 2) * 0.05 + Math.sin(t * 4.3 + s) * 0.06;
      const g = flames.current[i];
      if (g) {
        g.scale.set(1 / Math.sqrt(f), f, 1 / Math.sqrt(f));
        g.rotation.z = Math.sin(t * 3.1 + s) * 0.08;
      }
      const l = pointLights.current[i];
      if (l) l.intensity = 2.3 * f;
    });
  });

  return (
    <group name="torches">
      {TORCHES.map((t, i) => {
        const p = torchFlamePosition(t);
        return (
          <group key={i} position={p}>
            <group
              ref={(el) => {
                flames.current[i] = el;
              }}
            >
              <mesh geometry={mats.geo} material={mats.outer} position={[0, 0.09, 0]} scale={[0.06, 0.2, 0.06]} />
              <mesh geometry={mats.geo} material={mats.inner} position={[0, 0.06, 0]} scale={[0.032, 0.11, 0.032]} />
            </group>
            {lights && t.light && (
              <pointLight
                ref={(el) => {
                  pointLights.current[i] = el;
                }}
                position={[t.wall === 'left' ? 0.25 : 0, 0.15, t.wall === 'back' ? 0.25 : 0]}
                intensity={2.3}
                distance={6.5}
                decay={2}
                color="#ffa552"
              />
            )}
          </group>
        );
      })}
    </group>
  );
}
