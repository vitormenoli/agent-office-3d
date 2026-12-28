import { useMemo } from 'react';
import { storeys } from './floors.ts';
import { useOfficeStore } from './store.ts';

/** Storeys of the building view, ground floor first. Same array until a storey is added or removed. */
export function useStoreys(): readonly string[] {
  const companies = useOfficeStore((s) => s.connection.floors);
  const agents = useOfficeStore((s) => s.agents);
  const key = useMemo(() => JSON.stringify(storeys(companies, Object.values(agents))), [companies, agents]);
  return useMemo(() => JSON.parse(key) as string[], [key]);
}
