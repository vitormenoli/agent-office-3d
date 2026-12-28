import { useContext, useEffect, useMemo, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { currentFloor, onFloor, storeyOf } from '../../state/floors.ts';
import type { AgentSnapshot } from '../../../shared/protocol.ts';
import { matchesFilters, useOfficeStore } from '../../state/store.ts';
import { useStoreys } from '../../state/useStoreys.ts';
import { animationsOn, animSpeed, useScene } from '../runtime.ts';
import { Character } from './Character.tsx';
import { PlayerAvatar } from '../fp/PlayerAvatar.tsx';
import { LabelLayout, LabelLayoutContext } from './labelLayout.ts';

/**
 * Keeps the crowd simulation in sync with the store and renders one <Character> per sim.
 * Characters stay mounted while they walk out of the door after being removed from the store.
 *
 * @param storey in the building view, the storey whose agents are drawn (the building then lays
 *   out the labels of all storeys together and draws the player)
 * @param live false: no name tags, clicks or hover (a storey that is only scenery now)
 */
export function Characters({ storey, live = true }: { storey?: string; live?: boolean }) {
  const { crowd, variant, config } = useScene();
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const showLabels = useOfficeStore((s) => s.settings.showLabels) && live;
  const [, setVersion] = useState(0);
  const shared = useContext(LabelLayoutContext);
  const [own] = useState(() => new LabelLayout());
  const labels = shared ?? own;
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  useEffect(() => {
    crowd.onListChange = () => setVersion((v) => v + 1);
    return () => {
      crowd.onListChange = null;
    };
  }, [crowd]);

  const floors = useOfficeStore((s) => s.connection.floors);
  const chosenFloor = useOfficeStore((s) => s.floor);
  const floor = currentFloor(floors, chosenFloor);
  const storeyList = useStoreys();
  const visible = useMemo(() => {
    const here = (a: AgentSnapshot) => (storey === undefined ? onFloor(a, floor) : storeyOf(a, floors, storeyList) === storey);
    return Object.values(agents).filter((a) => variant === 'preview' || (here(a) && matchesFilters(a, filters)));
  }, [agents, filters, floor, floors, storey, storeyList, variant]);

  useEffect(() => {
    const keys = new Set(visible.map((a) => a.key));
    // Filtered out (still in the store): hide instantly. Removed from the store: walk out.
    for (const s of crowd.list()) if (!keys.has(s.key) && agents[s.key]) crowd.drop(s.key);
    crowd.sync(visible);
  }, [visible, agents, crowd]);

  // Simulation step runs before the characters read their poses (negative priority).
  useFrame((_, delta) => {
    crowd.update(delta, { animate: animationsOn(), speed: animSpeed() });
  }, -1);

  // Label layout after characters moved (default priority, after the simulation step).
  useFrame((_, delta) => {
    if (shared) return;
    const zoom = (camera as { zoom?: number }).zoom ?? 1;
    const base = (camera.userData.baseZoom as number | undefined) ?? zoom;
    labels.update(camera, size.width, size.height, zoom, base, Math.min(delta, 0.1));
  });

  return (
    <LabelLayoutContext.Provider value={labels}>
      <group name="characters">
        {crowd.list().map((sim) => (
          <Character key={sim.key} sim={sim} agent={agents[sim.key] ?? sim.data} showLabels={showLabels} shadows={config.shadows} interactive={live} />
        ))}
        {variant === 'app' && storey === undefined && <PlayerAvatar shadows={config.shadows} />}
      </group>
    </LabelLayoutContext.Provider>
  );
}
