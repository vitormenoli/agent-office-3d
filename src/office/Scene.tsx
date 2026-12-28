import { useMemo } from 'react';
import { storeyIndex } from '../state/floors.ts';
import { useOfficeStore } from '../state/store.ts';
import { useStoreys } from '../state/useStoreys.ts';
import { Building } from './building/Building.tsx';
import { CameraRig } from './camera/CameraRig.tsx';
import { PostFX } from './effects/PostFX.tsx';
import { SpaceBackdrop } from './furniture/SpaceBackdrop.tsx';
import { AgentMonitor } from './fp/AgentMonitor.tsx';
import { DragLayer } from './fp/DragLayer.tsx';
import { FirstPersonRig } from './fp/FirstPersonRig.tsx';
import { Interior } from './Interior.tsx';
import { Lights } from './Lights.tsx';
import { activeTheme, themeBackground } from './materials.ts';
import { SceneContext, useScene, type SceneCtx } from './runtime.ts';

/** The whole office. Must be rendered inside <Canvas> with a SceneContext provider. */
export function Scene() {
  const { building } = useScene();
  return (
    <>
      <color attach="background" args={[themeBackground()]} />
      {building ? <BuildingScene /> : <Diorama />}
    </>
  );
}

/** One open floor: two walls, no ceiling. */
function Diorama() {
  const { config, variant } = useScene();
  const deselect = () => useOfficeStore.getState().select(null);
  return (
    <>
      <Lights config={config} />
      <CameraRig />
      <Interior onFloorClick={deselect} />
      {activeTheme() === 'space' && <SpaceBackdrop />}
      {variant === 'app' && <FirstPersonRig />}
      {variant === 'app' && <AgentMonitor />}
      {variant === 'app' && <DragLayer />}
      {config.postFx && <PostFX vignette={variant === 'app'} />}
    </>
  );
}

/** Every floor stacked in a closed building. The cameras work on the crowd of the floor on screen. */
function BuildingScene() {
  const ctx = useScene();
  const ids = useStoreys();
  const chosen = useOfficeStore((s) => s.floor);
  const wide = useOfficeStore((s) => s.wholeBuilding || s.viewMode !== 'overview');
  const crowd = ctx.crowdFor(ids[storeyIndex(ids, chosen)]);
  const onScreen = useMemo<SceneCtx>(() => ({ ...ctx, crowd }), [ctx, crowd]);
  return (
    <SceneContext.Provider value={onScreen}>
      <Lights config={ctx.config} wide={wide} />
      <CameraRig levels={ids.length} />
      <Building />
      <FirstPersonRig />
      <AgentMonitor />
      <DragLayer />
      {ctx.config.postFx && <PostFX vignette />}
    </SceneContext.Provider>
  );
}
