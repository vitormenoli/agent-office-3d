/**
 * Floor selector over the office (config.json `companies`): one tab per company plus "Other",
 * each with its agent count and a pulsing badge while someone there waits for the user.
 * Renders nothing when the service sends no floors (demo mode, or no companies configured),
 * except in the building view, where it lists every storey, ground floor first.
 */
import { useMemo } from 'react';
import { useT } from '../i18n/index.ts';
import { currentFloor, floorOf, floorTally, freeStoreyNumber, isFreeStorey, OTHER_FLOOR, storeyIndex, storeyOf } from '../state/floors.ts';
import { useOfficeStore } from '../state/store.ts';
import { useStoreys } from '../state/useStoreys.ts';
import { cx } from './ui.tsx';

/** Name of a floor or storey for the user. */
export function useFloorName(): (id: string) => string {
  const t = useT();
  return (id) => (id === OTHER_FLOOR ? t('app.floors.other') : isFreeStorey(id) ? t('app.floors.free', { n: freeStoreyNumber(id) }) : id);
}

export function FloorBar() {
  const t = useT();
  const nameOf = useFloorName();
  const building = useOfficeStore((s) => s.settings.building);
  const whole = useOfficeStore((s) => s.wholeBuilding) && building;
  const companies = useOfficeStore((s) => s.connection.floors);
  const chosen = useOfficeStore((s) => s.floor);
  const agentsMap = useOfficeStore((s) => s.agents);
  const storeys = useStoreys();
  const agents = useMemo(() => Object.values(agentsMap), [agentsMap]);

  if (!building && companies.length === 0) return null;
  const list = building ? storeys : [...companies, OTHER_FLOOR];
  const floor = building ? storeys[storeyIndex(storeys, chosen)] : currentFloor(companies, chosen);

  const go = (id: string | null) => {
    const s = useOfficeStore.getState();
    s.follow(null);
    s.select(null);
    if (id === null) s.setWholeBuilding(true);
    else s.setFloor(id);
  };

  const tab = (active: boolean) =>
    cx(
      'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs whitespace-nowrap transition-colors',
      active ? 'bg-ink-700 text-ink-50' : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100',
    );

  return (
    <nav
      aria-label={t('app.floors.label')}
      className="pointer-events-none absolute inset-x-3 top-3 z-20 flex justify-center [&>*]:pointer-events-auto"
    >
      <div className="flex flex-wrap justify-center gap-1 rounded-lg border border-ink-700 bg-ink-950/85 p-1 backdrop-blur">
        {building && (
          <button type="button" aria-pressed={whole} onClick={() => go(null)} className={tab(whole)}>
            {t('app.floors.whole')}
          </button>
        )}
        {list.map((id, i) => {
          const n = floorTally(agents, id, building ? (a) => storeyOf(a, companies, storeys) : floorOf);
          const active = !whole && id === floor;
          return (
            <button key={id} type="button" aria-pressed={active} onClick={() => go(id)} className={tab(active)}>
              {building && <span className="font-mono text-[10px] text-ink-400">{i + 1}</span>}
              {nameOf(id)}
              {!isFreeStorey(id) && <span className="font-mono text-[10px] text-ink-400">{n.agents}</span>}
              {n.waiting > 0 && (
                <span
                  className="inline-flex min-w-4 items-center justify-center rounded-full bg-state-waiting px-1 font-mono text-[10px] font-semibold text-ink-950 motion-safe:animate-pulse"
                  title={t('app.floors.waiting', { count: n.waiting })}
                >
                  {n.waiting}
                  <span className="sr-only">{t('app.floors.waiting', { count: n.waiting })}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
