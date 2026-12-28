import { useEffect, useRef } from 'react';
import { useT } from '../i18n/index.ts';
import { THEMES, type ThemeId } from '../office/themes.ts';
import { DEFAULT_SETTINGS, useOfficeStore, type Locale, type Quality } from '../state/store.ts';
import { useRestoreFocus } from './hooks.ts';
import { IconClose } from './icons.tsx';
import { Kbd, Segmented, Switch } from './ui.tsx';

const SHORTCUTS: [string, string][] = [
  ['[', 'app.shortcuts.sidebar'],
  ['R', 'app.shortcuts.reset'],
  ['+ / −', 'app.shortcuts.zoom'],
  ['Q / E', 'app.shortcuts.rotate'],
  ['← ↑ → ↓', 'app.shortcuts.pan'],
  ['F', 'app.shortcuts.firstPerson'],
  ['B', 'app.shortcuts.building'],
  ['PgUp / PgDn', 'app.shortcuts.floors'],
  ['0 – 9', 'app.shortcuts.teleport'],
  ['C', 'app.shortcuts.camera'],
  ['Space', 'app.shortcuts.jump'],
  ['V / E', 'app.shortcuts.agent'],
  ['Shift F', 'app.shortcuts.fullscreen'],
  ['Esc', 'app.shortcuts.escape'],
];

export function SettingsPopover({ onClose }: { onClose: () => void }) {
  const t = useT();
  const settings = useOfficeStore((s) => s.settings);
  const update = useOfficeStore((s) => s.updateSettings);
  const root = useRef<HTMLDivElement>(null);

  // Esc, outside click and Close give focus back to the settings button.
  useRestoreFocus(true);
  useEffect(() => {
    // Move focus into the dialog for keyboard users.
    root.current?.querySelector<HTMLElement>('button, input')?.focus();
  }, []);

  const row = 'flex items-center justify-between gap-3 py-2';
  const label = 'text-sm text-ink-200';

  return (
    <div
      ref={root}
      id="office-settings"
      role="dialog"
      aria-label={t('app.settings.title')}
      className="max-h-[calc(100dvh-5rem)] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-lg border border-ink-700 bg-ink-900 p-4 shadow-2xl shadow-black/60"
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-mono text-xs tracking-wide text-brand">&gt; {t('app.settings.title').toLowerCase()}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('app.close')}
          className="rounded p-1 text-ink-300 hover:text-ink-100"
        >
          <IconClose size={14} />
        </button>
      </div>

      <div className="divide-y divide-ink-800">
        <div className={row}>
          <span className={label}>{t('app.settings.theme')}</span>
          <Segmented<ThemeId>
            size="sm"
            label={t('app.settings.theme')}
            value={settings.theme}
            onChange={(theme) => update({ theme })}
            options={THEMES.map((id) => ({ value: id, label: t(`app.settings.theme.${id}`) }))}
          />
        </div>

        <div className={row}>
          <label htmlFor="set-building" className={label}>
            {t('app.settings.building')}
          </label>
          <Switch id="set-building" label={t('app.settings.building')} checked={settings.building} onChange={(building) => update({ building })} />
        </div>

        <div className={row}>
          <span className={label}>{t('app.settings.quality')}</span>
          <Segmented<Quality>
            size="sm"
            label={t('app.settings.quality')}
            value={settings.quality}
            onChange={(quality) => update({ quality })}
            options={[
              { value: 'low', label: t('app.settings.quality.low') },
              { value: 'medium', label: t('app.settings.quality.medium') },
              { value: 'high', label: t('app.settings.quality.high') },
            ]}
          />
        </div>

        <div className={row}>
          <label htmlFor="set-animations" className={label}>
            {t('app.settings.animations')}
          </label>
          <Switch id="set-animations" label={t('app.settings.animations')} checked={settings.animations} onChange={(animations) => update({ animations })} />
        </div>

        <div className="py-2">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="set-speed" className={label}>
              {t('app.settings.speed')}
            </label>
            <span className="font-mono text-xs text-ink-300">{Number(settings.animationSpeed.toFixed(2))}x</span>
          </div>
          <input
            id="set-speed"
            type="range"
            min={0.5}
            max={2}
            step={0.25}
            value={settings.animationSpeed}
            disabled={!settings.animations}
            onChange={(e) => update({ animationSpeed: Number(e.target.value) })}
            className="mt-2 w-full accent-brand disabled:opacity-40"
          />
          <div className="flex justify-between font-mono text-[10px] text-ink-400" aria-hidden="true">
            <span>0.5x</span>
            <span>1x</span>
            <span>2x</span>
          </div>
        </div>

        <div className={row}>
          <label htmlFor="set-labels" className={label}>
            {t('app.settings.labels')}
          </label>
          <Switch id="set-labels" label={t('app.settings.labels')} checked={settings.showLabels} onChange={(showLabels) => update({ showLabels })} />
        </div>

        <div className={row}>
          <label htmlFor="set-rotate" className={label}>
            {t('app.settings.autoRotate')}
          </label>
          <Switch id="set-rotate" label={t('app.settings.autoRotate')} checked={settings.autoRotate} onChange={(autoRotate) => update({ autoRotate })} />
        </div>

        <div className={row}>
          <span className={label}>{t('app.language')}</span>
          <Segmented<Locale>
            size="sm"
            label={t('app.language')}
            value={settings.locale}
            onChange={(locale) => update({ locale })}
            options={[
              { value: 'en', label: 'EN', title: 'English' },
              { value: 'pt-BR', label: 'PT-BR', title: 'Português (BR)' },
            ]}
          />
        </div>

        <div className="py-2">
          <p className="mb-2 font-mono text-[10px] tracking-wide text-ink-400 uppercase">{t('app.shortcuts.title')}</p>
          <ul className="grid gap-1.5">
            {SHORTCUTS.map(([keys, key]) => (
              <li key={key} className="flex items-center justify-between gap-2 text-xs text-ink-300">
                <span>{t(key)}</span>
                <Kbd>{keys}</Kbd>
              </li>
            ))}
          </ul>
        </div>

        <div className="pt-3">
          <button
            type="button"
            onClick={() =>
              update({
                theme: DEFAULT_SETTINGS.theme,
                building: DEFAULT_SETTINGS.building,
                quality: DEFAULT_SETTINGS.quality,
                animations: DEFAULT_SETTINGS.animations,
                animationSpeed: DEFAULT_SETTINGS.animationSpeed,
                showLabels: DEFAULT_SETTINGS.showLabels,
                autoRotate: DEFAULT_SETTINGS.autoRotate,
              })
            }
            className="w-full rounded-md border border-ink-700 px-2 py-1.5 text-xs text-ink-300 hover:border-ink-500 hover:text-ink-100"
          >
            {t('app.settings.reset')}
          </button>
        </div>
      </div>
    </div>
  );
}
