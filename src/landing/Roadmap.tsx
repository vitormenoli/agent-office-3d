import { useT } from '../i18n/index.ts';
import { IconArrowUpRight } from './icons.tsx';
import { ADAPTER_REQUEST_URL, ISSUES_URL } from './links.ts';
import { buttonClass, cx, ExternalLink, Reveal, Section, Tag } from './ui.tsx';

const COLUMNS = [
  { id: 'now', tone: 'brand' as const, items: ['claude', 'opencode', 'office', 'states', 'demo', 'privacy', 'i18n'] },
  { id: 'next', tone: 'muted' as const, items: ['codex', 'gemini', 'openclaw'] },
  { id: 'later', tone: 'muted' as const, items: ['layouts', 'characters', 'replay', 'notifications', 'stats'] },
];

export function Roadmap() {
  const t = useT();
  return (
    <Section id="roadmap" index="06" kicker={t('landing.roadmap.kicker')} title={t('landing.roadmap.title')} lead={t('landing.roadmap.lead')}>
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((col, i) => (
          <Reveal key={col.id} delay={i * 80} className="h-full">
            <div className={cx('h-full rounded-lg border p-6', col.id === 'now' ? 'border-brand/40 bg-ink-900' : 'border-ink-700')}>
              <Tag tone={col.tone}>{t(`landing.roadmap.${col.id}.tag`)}</Tag>
              <h3 className="mt-3 text-lg font-semibold tracking-tight text-ink-100">{t(`landing.roadmap.${col.id}.title`)}</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-ink-300">
                {col.items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span className={cx('font-mono', col.id === 'now' ? 'text-brand' : 'text-ink-500')} aria-hidden="true">
                      {col.id === 'now' ? '✓' : '○'}
                    </span>
                    <span>{t(`landing.roadmap.item.${item}`)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        ))}
      </div>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <ExternalLink href={ADAPTER_REQUEST_URL} className={buttonClass('secondary')}>
          {t('landing.roadmap.requestAdapter')}
          <IconArrowUpRight size={15} />
        </ExternalLink>
        <ExternalLink href={ISSUES_URL} className={buttonClass('ghost')}>
          {t('landing.roadmap.suggest')}
          <IconArrowUpRight size={15} />
        </ExternalLink>
      </div>
    </Section>
  );
}
