/**
 * Lighting: the theme's sun through the left-wall windows (soft PCF shadows),
 * hemisphere + ambient fill, a cool front fill light, a couple of warm practical lights and a
 * Lightformer-based environment (no presets / no network).
 */
import { useEffect, useRef } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { activeTheme, BRAND } from './materials.ts';
import type { ThemeId } from './themes.ts';
import { PLACES } from './layout.ts';
import type { QualityConfig } from './runtime.ts';

interface ThemeLights {
  ambient: [number, string];
  hemi: [string, string, number];
  sun: [number, string];
  fill: [number, string];
  env: string;
  ring: string;
}

const LIGHTS: Record<ThemeId, ThemeLights> = {
  // warm late-afternoon sun
  office: { ambient: [0.32, '#fff4e6'], hemi: ['#eef3ff', '#7a6450', 1.05], sun: [3.3, '#ffe2c2'], fill: [0.55, '#d6e4ff'], env: '#2a2723', ring: BRAND },
  // low golden dusk
  castle: { ambient: [0.22, '#ffe6c8'], hemi: ['#b9c4e8', '#5a4636', 0.8], sun: [2.9, '#ffc890'], fill: [0.45, '#aebde8'], env: '#221d1a', ring: '#ff9a3c' },
  // hard white star light, cool bounce
  space: { ambient: [0.3, '#dfe9ff'], hemi: ['#cfe0ff', '#38406a', 0.95], sun: [2.9, '#f4f7ff'], fill: [0.6, '#8fb6ff'], env: '#1a2036', ring: '#59d8ff' },
};

/** `wide`: the sun's shadows cover the whole building and its grounds. */
export function Lights({ config, wide = false }: { config: QualityConfig; wide?: boolean }) {
  const sun = useRef<THREE.DirectionalLight>(null);

  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    const w = wide ? 42 : 22;
    const h = wide ? 38 : 18;
    cam.left = -w;
    cam.right = w;
    cam.top = h;
    cam.bottom = -h;
    cam.near = 1;
    cam.far = wide ? 150 : 70;
    cam.updateProjectionMatrix();
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = wide ? 0.06 : 0.03;
    l.shadow.radius = config.quality === 'high' ? 5 : 3;
    l.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
    l.shadow.map?.dispose();
    l.shadow.map = null;
    l.shadow.needsUpdate = true;
  }, [config, wide]);

  const L = LIGHTS[activeTheme()];
  const lamp = PLACES.floorLamp;
  const island = PLACES.island;

  return (
    <>
      <ambientLight intensity={L.ambient[0]} color={L.ambient[1]} />
      <hemisphereLight args={L.hemi} />
      <directionalLight ref={sun} position={wide ? [-48, 41.6, 19.2] : [-15, 13, 6]} intensity={L.sun[0]} color={L.sun[1]} castShadow={config.shadows} />
      <directionalLight position={[14, 10, 16]} intensity={L.fill[0]} color={L.fill[1]} />
      {config.pointLights && (
        <>
          <pointLight position={[lamp.x, 1.5, lamp.z]} intensity={2.6} distance={5.5} decay={2} color="#ffc98a" />
          <pointLight position={[island.x, 2.0, island.z]} intensity={2.2} distance={5} decay={2} color="#ffd9a0" />
        </>
      )}
      <Environment resolution={64} frames={1} environmentIntensity={0.55}>
        <color attach="background" args={[L.env]} />
        <Lightformer form="rect" intensity={2.2} color="#fff1dc" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[20, 14, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#ffd9b0" position={[-10, 3, 0]} rotation-y={Math.PI / 2} scale={[14, 4, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#cfe0ff" position={[10, 4, 6]} rotation-y={-Math.PI / 2} scale={[12, 5, 1]} />
        <Lightformer form="ring" intensity={1.2} color={L.ring} position={[0, 4, -10]} scale={3} />
      </Environment>
    </>
  );
}
