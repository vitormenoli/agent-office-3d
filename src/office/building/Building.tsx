/**
 * Building view: every storey stacked in one closed building with its grounds around it.
 *
 *  - whole building (overview): facade, roof and grounds, agents seen through the windows;
 *  - one storey (overview): the storeys above and the front walls come off, like a doll's house;
 *  - inside (first person): four walls and a ceiling around you, stairs behind the door.
 *
 * The storey on screen always sits at world y = 0 (see building/runtime.ts).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { storeyIndex } from '../../state/floors.ts';
import { useOfficeStore } from '../../state/store.ts';
import { useStoreys } from '../../state/useStoreys.ts';
import { LabelLayout, LabelLayoutContext } from '../characters/labelLayout.ts';
import { followStoreys } from '../fp/place.ts';
import { fp, TRANSITION_S } from '../fp/runtime.ts';
import { PlayerAvatar } from '../fp/PlayerAvatar.tsx';
import { SpaceBackdrop } from '../furniture/SpaceBackdrop.tsx';
import { Kit } from '../furniture/kit.ts';
import { Interior } from '../Interior.tsx';
import { activeTheme } from '../materials.ts';
import { SceneContext, useReducedMotion, useScene, type SceneCtx } from '../runtime.ts';
import { skyDomeTexture } from '../textures.ts';
import { damp } from '../util/random.ts';
import { buildGrounds } from './grounds.ts';
import { STOREY } from './plan.ts';
import { building, setBase } from './runtime.ts';
import { buildCeiling, buildFacade, buildRoof, buildStairs, buildTowers, type Pane } from './shell.ts';

/** Static parts batched by a Kit, disposed on unmount. */
function KitMeshes({ build }: { build: (kit: Kit) => void }) {
  const { config } = useScene();
  const meshes = useMemo(() => {
    const kit = new Kit({ detail: config.detail, glow: config.glow });
    build(kit);
    return kit.build();
  }, [build, config.detail, config.glow]);
  useEffect(() => () => meshes.forEach((m) => m.dispose()), [meshes]);
  return (
    <>
      {meshes.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </>
  );
}

/** Which parts of a storey are drawn. */
export interface StoreyParts {
  /** Walls, stairs and back towers. */
  body: boolean;
  interior: boolean;
  /** Front walls and ceiling. */
  lid: boolean;
}

/**
 * @param d storey minus the storey on screen (0: that one, > 0: above it)
 * @param mode whole: all of it from outside · cut: one storey open · inside: closed around the player
 */
export function storeyParts(d: number, mode: 'whole' | 'cut' | 'inside'): StoreyParts {
  if (mode === 'whole') return { body: true, interior: true, lid: true };
  if (mode === 'inside') return { body: true, interior: d === 0, lid: true };
  return { body: d <= 0, interior: d <= 0, lid: d < 0 };
}

/** View mode of this frame. The camera blends in and out of first person half open, half closed. */
function buildingMode(): 'whole' | 'cut' | 'inside' {
  const late = fp.t > TRANSITION_S * 0.6;
  const closed = fp.phase !== 'off' && !(fp.phase === 'enter' && !late) && !(fp.phase === 'exit' && late);
  if (closed) return building.outside ? 'whole' : 'inside';
  return useOfficeStore.getState().wholeBuilding ? 'whole' : 'cut';
}

function Glass({ panes, material }: { panes: Pane[]; material: THREE.Material }) {
  return (
    <>
      {panes.map((p, i) => (
        <mesh key={i} position={[p.x, p.y, p.z]} rotation={[0, p.ry, 0]} material={material} renderOrder={3}>
          <planeGeometry args={[p.w, p.h]} />
        </mesh>
      ))}
    </>
  );
}

interface StoreyProps {
  id: string;
  level: number;
  top: boolean;
  active: boolean;
  whole: boolean;
  glass: THREE.Material;
  register: (level: number, parts: Record<keyof StoreyParts, THREE.Group | null>) => void;
}

function Storey({ id, level, top, active, whole, glass, register }: StoreyProps) {
  const ctx = useScene();
  const { config } = ctx;
  const crowd = ctx.crowdFor(id);
  const own = useMemo<SceneCtx>(() => ({ ...ctx, crowd }), [ctx, crowd]);
  const body = useRef<THREE.Group>(null);
  const interior = useRef<THREE.Group>(null);
  const lid = useRef<THREE.Group>(null);
  useEffect(() => {
    register(level, { body: body.current, interior: interior.current, lid: lid.current });
    return () => register(level, { body: null, interior: null, lid: null });
  }, [level, register]);

  const facade = useMemo(() => {
    const kit = new Kit({ detail: config.detail, glow: config.glow });
    const panes = buildFacade(kit, level);
    buildCeiling(kit);
    buildTowers(kit, true);
    return { panes, meshes: kit.build() };
  }, [config.detail, config.glow, level]);
  useEffect(() => () => facade.meshes.forEach((m) => m.dispose()), [facade]);
  const buildBody = useMemo(
    () => (kit: Kit) => {
      buildStairs(kit, level, top);
      buildTowers(kit, false);
    },
    [level, top],
  );

  const onFloorClick = (e: ThreeEvent<MouseEvent>) => {
    const st = useOfficeStore.getState();
    if (st.wholeBuilding) {
      // the first floor the click reaches is the one behind the window under the pointer
      e.stopPropagation();
      st.setFloor(id);
    } else if (active) st.select(null);
  };

  return (
    <group position={[0, level * STOREY, 0]} name={`storey:${level}`}>
      <group ref={body}>
        <KitMeshes build={buildBody} />
      </group>
      <group ref={interior}>
        <SceneContext.Provider value={own}>
          <Interior onFloorClick={onFloorClick} storey={id} live={whole || active} lights={active} />
        </SceneContext.Provider>
      </group>
      <group ref={lid}>
        {facade.meshes.map((m) => (
          <primitive key={m.uuid} object={m} />
        ))}
        <Glass panes={facade.panes} material={glass} />
      </group>
    </group>
  );
}

export function Building() {
  const { config } = useScene();
  const ids = useStoreys();
  const chosen = useOfficeStore((s) => s.floor);
  const whole = useOfficeStore((s) => s.wholeBuilding && s.viewMode === 'overview');
  const reduced = useReducedMotion();
  const active = storeyIndex(ids, chosen);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const [labels] = useState(() => new LabelLayout());
  const parts = useRef<Record<number, Record<keyof StoreyParts, THREE.Group | null>>>({});
  const register = useMemo(
    () => (level: number, p: Record<keyof StoreyParts, THREE.Group | null>) => {
      parts.current[level] = p;
    },
    [],
  );
  const root = useRef<THREE.Group>(null);
  const roof = useRef<THREE.Group>(null);
  const sky = useRef<THREE.Mesh>(null);
  const avatar = useRef<THREE.Group>(null);

  // `building.on` and the player's place belong to the first-person rig, mounted after this.
  useEffect(() => {
    const before = building.ids;
    building.ids = ids;
    if (building.on && fp.world === 'building') followStoreys(before);
  }, [ids]);
  useEffect(() => {
    const group = root.current;
    building.group = group;
    return () => {
      if (building.group === group) building.group = null;
    };
  }, []);

  const mats = useMemo(() => {
    const theme = activeTheme();
    const glass = new THREE.MeshStandardMaterial({
      color: theme === 'castle' ? '#ffe2a8' : theme === 'space' ? '#bfeaff' : '#cfe8f2',
      transparent: true,
      opacity: theme === 'castle' ? 0.14 : 0.12,
      roughness: 0.05,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const dome = theme === 'space' ? null : new THREE.MeshBasicMaterial({ map: skyDomeTexture(), side: THREE.BackSide, depthWrite: false, toneMapped: false });
    return { glass, dome };
  }, []);
  useEffect(
    () => () => {
      mats.glass.dispose();
      mats.dome?.dispose();
    },
    [mats],
  );

  const buildTop = useMemo(() => (kit: Kit) => buildRoof(kit, ids.length * STOREY), [ids.length]);

  useFrame((_, delta) => {
    // In first person the rig moves the base together with the camera.
    if (fp.phase === 'off') {
      const target = whole ? 0 : active * STOREY;
      setBase(reduced || Math.abs(building.base - target) < 0.004 ? target : damp(building.base, target, 7, Math.min(delta, 0.1)));
    }
    const mode = buildingMode();
    const level = fp.phase === 'off' ? active : Math.round(building.base / STOREY);
    for (let i = 0; i < building.ids.length; i++) {
      const p = parts.current[i];
      if (!p) continue;
      const show = storeyParts(i - level, mode);
      if (p.body) p.body.visible = show.body;
      if (p.interior) p.interior.visible = show.interior;
      if (p.lid) p.lid.visible = show.lid;
    }
    if (roof.current) roof.current.visible = mode !== 'cut';
    if (sky.current) sky.current.visible = mode !== 'cut' && fp.phase !== 'off' && fp.phase !== 'exit' && !(fp.phase === 'enter' && fp.t < TRANSITION_S * 0.6);
    if (avatar.current) {
      avatar.current.position.y = fp.player.y;
      avatar.current.visible = mode !== 'cut' || fp.player.y <= building.base + STOREY / 2;
    }
    const zoom = (camera as { zoom?: number }).zoom ?? 1;
    labels.update(camera, size.width, size.height, zoom, (camera.userData.baseZoom as number | undefined) ?? zoom, Math.min(delta, 0.1));
  });

  return (
    <LabelLayoutContext.Provider value={labels}>
      {activeTheme() === 'space' && (
        <group scale={1.9}>
          <SpaceBackdrop />
        </group>
      )}
      {mats.dome && (
        <mesh ref={sky} material={mats.dome} visible={false} renderOrder={-10} raycast={() => null}>
          <sphereGeometry args={[150, 32, 20]} />
        </mesh>
      )}
      <group ref={root} name="building">
        <KitMeshes build={buildGrounds} />
        {ids.map((id, level) => (
          <Storey key={id} id={id} level={level} top={level === ids.length - 1} active={level === active} whole={whole} glass={mats.glass} register={register} />
        ))}
        <group ref={roof} position={[0, ids.length * STOREY, 0]}>
          <KitMeshes build={buildTop} />
        </group>
        <group ref={avatar}>
          <PlayerAvatar shadows={config.shadows} />
        </group>
      </group>
    </LabelLayoutContext.Provider>
  );
}
