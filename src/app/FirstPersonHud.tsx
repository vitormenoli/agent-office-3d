/**
 * First-person overlay: the "Entrar no escritório" button (overview), and while walking the
 * crosshair, control hints, the "near an agent" prompt and the agent-view banner.
 * Pure DOM on top of the canvas; the 3D side lives in src/office/fp/*.
 */
import { useState } from 'react';
import { canChatWith } from '../../shared/chat.ts';
import { useT } from '../i18n/index.ts';
import { storeyIndex } from '../state/floors.ts';
import { useOfficeStore, type TeleportTarget } from '../state/store.ts';
import { useStoreys } from '../state/useStoreys.ts';
import { useFloorName } from './FloorBar.tsx';
import { cx } from './ui.tsx';

function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded border border-white/25 bg-white/10 px-1.5 py-0.5 font-mono text-[11px] leading-none text-ink-100">
      {children}
    </kbd>
  );
}

export function EnterOfficeButton({ className }: { className?: string }) {
  const t = useT();
  const setView = useOfficeStore((s) => s.setView);
  return (
    <button
      type="button"
      onClick={() => setView('firstPerson')}
      className={cx(
        'pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-brand/50 bg-ink-900/85 px-3.5 py-2 font-sans text-sm font-semibold text-ink-100 shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:border-brand hover:bg-brand/15',
        className,
      )}
      title={t('fp.enter.title')}
    >
      <span aria-hidden="true" className="grid size-5 place-items-center rounded-md bg-brand/20 text-brand">
        <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor">
          <circle cx="8" cy="4" r="2.6" />
          <path d="M3.5 15v-3.2C3.5 9.7 5.5 8 8 8s4.5 1.7 4.5 3.8V15z" />
        </svg>
      </span>
      {t('fp.enter')}
      <Key>F</Key>
    </button>
  );
}

/** Closed building on / off (same setting as in Settings). */
export function BuildingButton() {
  const t = useT();
  const on = useOfficeStore((s) => s.settings.building);
  const update = useOfficeStore((s) => s.updateSettings);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => update({ building: !on })}
      className={cx(
        'pointer-events-auto inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-sans text-sm font-semibold shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:border-brand hover:bg-ink-800',
        on ? 'border-brand bg-ink-900/85 text-brand' : 'border-ink-700 bg-ink-900/85 text-ink-100',
      )}
      title={t(on ? 'app.building.off' : 'app.building.on')}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
        <path fillRule="evenodd" d="M3 1h10v14h-3.5v-3h-3v3H3zm2 2v2h2V3zm4 0v2h2V3zM5 7v2h2V7zm4 0v2h2V7z" />
      </svg>
      {t('app.building')}
      <Key>B</Key>
    </button>
  );
}

/** Floors to teleport to, top floor first like an elevator panel. The keys work with the mouse captured. */
function TeleportPanel() {
  const t = useT();
  const nameOf = useFloorName();
  const storeys = useStoreys();
  const floor = useOfficeStore((s) => s.floor);
  const outside = useOfficeStore((s) => s.playerOutside);
  const teleportTo = useOfficeStore((s) => s.teleportTo);
  const here = outside ? -1 : storeyIndex(storeys, floor);
  const stops: { to: TeleportTarget; key: string; label: string; here: boolean }[] = storeys
    .map((id, i) => ({ to: i as TeleportTarget, key: i < 9 ? String(i + 1) : '·', label: nameOf(id), here: i === here }))
    .reverse();
  stops.push({ to: 'outside', key: '0', label: t('fp.teleport.outside'), here: outside });

  return (
    <nav aria-label={t('fp.teleport')} className="pointer-events-auto absolute top-3 left-3 rounded-lg border border-white/10 bg-ink-950/85 p-1.5 font-sans">
      <p className="px-1.5 pb-1 text-[11px] font-semibold text-ink-300">{t('fp.teleport')}</p>
      <ul className="grid gap-0.5">
        {stops.map((s) => (
          <li key={s.key + s.label}>
            <button
              type="button"
              aria-current={s.here ? 'location' : undefined}
              title={s.here ? t('fp.teleport.here') : undefined}
              onClick={(e) => {
                // the keys that walk must not press this button again
                e.currentTarget.blur();
                teleportTo(s.to);
              }}
              className={cx(
                'flex w-full max-w-48 items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs',
                s.here ? 'bg-brand/25 text-ink-50' : 'text-ink-300 hover:bg-white/10 hover:text-ink-100',
              )}
            >
              <Key>{s.key}</Key>
              <span className="truncate">{s.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Short flash on each teleport, so the cut to another floor reads as a jump. */
function TeleportFlash() {
  const nonce = useOfficeStore((s) => s.teleport?.nonce ?? 0);
  const [before] = useState(nonce);
  return nonce === before ? null : <div key={nonce} aria-hidden="true" className="fp-teleport absolute inset-0" />;
}

export function FirstPersonHud() {
  const t = useT();
  const viewMode = useOfficeStore((s) => s.viewMode);
  const locked = useOfficeStore((s) => s.pointerLocked);
  const nearby = useOfficeStore((s) => (s.nearbyKey ? s.agents[s.nearbyKey] : undefined));
  const viewed = useOfficeStore((s) => (s.viewAgentKey ? s.agents[s.viewAgentKey] : undefined));
  const connectionMode = useOfficeStore((s) => s.connection.mode);
  const chatProviders = useOfficeStore((s) => s.chatProviders);
  const building = useOfficeStore((s) => s.settings.building);
  const third = useOfficeStore((s) => s.settings.thirdPerson);
  const update = useOfficeStore((s) => s.updateSettings);
  const canChat = nearby ? canChatWith(nearby, connectionMode, chatProviders) : false;

  if (viewMode === 'overview') return null;

  if (viewMode === 'agentView') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center gap-2" role="status">
        <div className="flex items-center gap-2 rounded-full border border-white/15 bg-ink-950/80 px-3.5 py-1.5 font-sans text-sm text-ink-100 shadow-lg backdrop-blur-sm">
          <span className="size-2.5 rounded-full" style={{ backgroundColor: viewed?.color, boxShadow: `0 0 8px ${viewed?.color ?? '#fff'}` }} />
          {t('fp.agentView.banner', { name: viewed?.name ?? '' })}
        </div>
        <div className="flex items-center gap-3 rounded-lg bg-ink-950/70 px-3 py-1.5 font-mono text-[11px] text-ink-300">
          <span className="flex items-center gap-1.5">
            <Key>V</Key> {t('fp.hint.back')}
          </span>
          <span className="flex items-center gap-1.5">
            <Key>Esc</Key> {t('fp.hint.exit')}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {building && <TeleportFlash />}
      {building && <TeleportPanel />}

      {/* crosshair */}
      {!third && <div aria-hidden="true" className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 shadow-[0_0_0_2px_rgba(0,0,0,0.35)]" />}

      {nearby && (
        <div className="absolute top-[58%] left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5" role="status">
          <span className="rounded-full border border-white/15 bg-ink-950/80 px-3 py-1 font-sans text-sm font-semibold text-ink-100 shadow-lg backdrop-blur-sm">
            <span className="mr-1.5 inline-block size-2 rounded-full align-middle" style={{ backgroundColor: nearby.color }} />
            {nearby.name}
          </span>
          <span className="flex items-center gap-3 rounded-lg bg-ink-950/75 px-3 py-1.5 font-mono text-xs text-ink-100">
            {canChat && (
              <span className="flex items-center gap-1.5">
                <Key>E</Key> {t('fp.hint.talk')}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Key>V</Key> {t('fp.hint.view')}
            </span>
          </span>
        </div>
      )}

      {!locked && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-lg border border-white/10 bg-ink-950/80 px-3 py-1.5 font-sans text-xs text-ink-200">
          {t('fp.hint.clickToLook')}
        </div>
      )}

      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-lg bg-ink-950/70 px-3 py-1.5 font-mono text-[11px] text-ink-300">
        <span className="flex items-center gap-1.5">
          <Key>WASD</Key> {t('fp.hint.walk')}
        </span>
        <span className="flex items-center gap-1.5">
          <Key>Shift</Key> {t('fp.hint.run')}
        </span>
        <span className="flex items-center gap-1.5">
          <Key>{t('fp.key.space')}</Key> {t('fp.hint.jump')}
        </span>
        <button
          type="button"
          className="pointer-events-auto flex items-center gap-1.5 hover:text-ink-100"
          onClick={(e) => {
            e.currentTarget.blur();
            update({ thirdPerson: !third });
          }}
        >
          <Key>C</Key> {t(third ? 'fp.hint.first' : 'fp.hint.third')}
        </button>
        <span className="flex items-center gap-1.5">
          <Key>{t('fp.key.mouse')}</Key> {t('fp.hint.look')}
        </span>
        <span className="flex items-center gap-1.5">
          <Key>Esc</Key> {t('fp.hint.exit')}
        </span>
      </div>
    </div>
  );
}
