import { Characters } from './characters/Characters.tsx';
import { Door, PingPongBall, ServerLeds, Steam } from './furniture/Animated.tsx';
import { Floor } from './furniture/Floor.tsx';
import { Screens } from './furniture/Screens.tsx';
import { StaticFurniture } from './furniture/StaticFurniture.tsx';
import { Torches } from './furniture/Torches.tsx';
import { RoadmapBoard } from './furniture/RoadmapBoard.tsx';
import { WallDecor } from './furniture/WallDecor.tsx';
import { Windows } from './furniture/Windows.tsx';
import { activeTheme } from './materials.ts';
import { useScene } from './runtime.ts';
import type { ThreeEvent } from '@react-three/fiber';

interface InteriorProps {
  onFloorClick: (e: ThreeEvent<MouseEvent>) => void;
  /** This office is one storey of the building view (its id); undefined: the open diorama. */
  storey?: string;
  /** The storey can be clicked and shows name tags. */
  live?: boolean;
  /** Real point lights (one storey at a time). */
  lights?: boolean;
}

/** One office floor: furniture, screens and the people of the current crowd. */
export function Interior({ onFloorClick, storey, live = true, lights = true }: InteriorProps) {
  const { config } = useScene();
  const stacked = storey !== undefined;
  return (
    <>
      <StaticFurniture detail={config.detail} glow={config.glow} storey={stacked} />
      <Floor onEmptyClick={onFloorClick} />
      <Windows glow={config.glow} panorama={!stacked} />
      <WallDecor glow={config.glow} />
      {activeTheme() === 'castle' && <Torches glow={config.glow} lights={config.pointLights && lights} />}
      <RoadmapBoard />
      <Screens glow={config.glow} />
      <ServerLeds glow={config.glow} />
      <Steam />
      <Door />
      <PingPongBall />
      <Characters storey={storey} live={live} />
    </>
  );
}
