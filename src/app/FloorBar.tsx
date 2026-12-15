/**
 * Floor selector over the office (config.json `companies`): one tab per company plus "Other",
 * each with its agent count and a pulsing badge while someone there waits for the user.
 * Renders nothing when the service sends no floors (demo mode, or no companies configured).
 */
import { useMemo } from 'react';
import { useT } from '../i18n/index.ts';
import { currentFloor, floorTally, OTHER_FLOOR } from '../state/floors.ts';
import { useOfficeStore } from '../state/store.ts';
import { cx } from './ui.tsx';

export function FloorBar() {
  const t = useT();
  const floors = useOfficeStore((s) => s.connection.floors);
  const chosen = useOfficeStore((s) => s.floor);
  const agentsMap = useOfficeStore((s) => s.agents);
  const agents = useMemo(() => Object.values(agentsMap), [agentsMap]);

  if (floors.length === 0) return null;
  const floor = currentFloor(floors, chosen);

  const go = (name: string) => {
    const s = useOfficeStore.getState();
    s.follow(null);
    s.select(null);
    s.setFloor(name);
  };

  return (
    <nav
      aria-label={t('app.floors.label')}
      className="pointer-events-none absolute inset-x-3 top-3 z-20 flex justify-center [&>*]:pointer-events-auto"
    >
      <div className="flex flex-wrap justify-center gap-1 rounded-lg border border-ink-700 bg-ink-950/85 p-1 backdrop-blur">
        {[...floors, OTHER_FLOOR].map((name) => {
          const n = floorTally(agents, name);
          const active = name === floor;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              onClick={() => go(name)}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs whitespace-nowrap transition-colors',
                active ? 'bg-ink-700 text-ink-50' : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100',
              )}
            >
              {name === OTHER_FLOOR ? t('app.floors.other') : name}
              <span className="font-mono text-[10px] text-ink-400">{n.agents}</span>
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
