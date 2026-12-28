import { useEffect, useMemo } from 'react';
import { buildCastle } from './castle.ts';
import { activeTheme } from '../materials.ts';
import { Kit } from './kit.ts';
import { buildStation } from './station.ts';
import { buildRoom } from './room.ts';
import { buildWorkspace } from './workspace.ts';
import { buildZones } from './zones.ts';

/** All static furniture, batched into a few dozen InstancedMeshes. */
export function StaticFurniture({ detail, glow, storey = false }: { detail: boolean; glow: number; storey?: boolean }) {
  const meshes = useMemo(() => {
    const kit = new Kit({ detail, glow });
    buildRoom(kit, storey);
    buildWorkspace(kit);
    buildZones(kit);
    if (activeTheme() === 'castle') buildCastle(kit, storey);
    if (activeTheme() === 'space') buildStation(kit, storey);
    return kit.build();
  }, [detail, glow, storey]);

  useEffect(() => () => meshes.forEach((m) => m.dispose()), [meshes]);

  return (
    <group name="static-furniture">
      {meshes.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </group>
  );
}
