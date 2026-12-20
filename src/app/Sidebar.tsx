import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type DataMode } from '../state/store.ts';
import { activityText, agentName, formatAgo, formatClock, shortSession } from './format.ts';
import { activityMatches, filterOptions, groupAgents, type ProjectGroup } from './grouping.ts';
import { trapTabKey, useNow, useRestoreFocus, useStaleLive } from './hooks.ts';
import { lookupMessage } from './messages.ts';
import { IconClose, IconList, IconUsers } from './icons.tsx';
import { Avatar, CommandLine, cx, StaleHint, StateBadge, Tag } from './ui.tsx';

type Tab = 'agents' | 'activity';

/** Drawer mode: delay before closing after a click, so a double click (follow) can still land. */
const DOUBLE_CLICK_MS = 300;

interface SidebarProps {
  mode: DataMode;
  open: boolean;
  /** Desktop: docked column. Otherwise: overlay drawer. */
  docked: boolean;
  onClose: () => void;
}

export function Sidebar({ mode, open, docked, onClose }: SidebarProps) {
  const t = useT();
  const [tab, setTab] = useState<Tab>('agents');
  const panelRef = useRef<HTMLElement>(null);
  const stale = useStaleLive();

  const modal = open && !docked;
  // Drawer: give focus back to the toggle (or whatever had it) when it closes.
  useRestoreFocus(modal);
  // Drawer: move focus inside when opened (keyboard / screen reader users).
  useEffect(() => {
    if (open && !docked) panelRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [open, docked]);

  if (!open) return null;

  const content = (
    <aside
      ref={panelRef}
      id="office-sidebar"
      aria-label={t('app.sidebar.label')}
      // Phones/tablets: a modal drawer over the office, so Tab stays inside it.
      role={docked ? undefined : 'dialog'}
      aria-modal={docked ? undefined : true}
      onKeyDown={docked ? undefined : (e) => trapTabKey(e, panelRef.current)}
      className={cx(
        'flex min-h-0 flex-col border-ink-700 bg-ink-900',
        // Drawer is positioned inside the office area (below the top bar and the DEMO banner),
        // so the banner stays visible on every viewport size.
        docked ? 'w-80 shrink-0 border-r' : 'absolute inset-y-0 left-0 z-[60] w-[min(22rem,88vw)] border-r shadow-2xl shadow-black/70',
      )}
    >
      <div className="flex items-center gap-1 border-b border-ink-700 px-2 pt-2">
        <div role="tablist" aria-label={t('app.sidebar.label')} className="flex flex-1 gap-1">
          <TabButton id="agents" current={tab} onSelect={setTab} icon={<IconUsers size={14} />} label={t('app.tabs.agents')} />
          <TabButton id="activity" current={tab} onSelect={setTab} icon={<IconList size={14} />} label={t('app.tabs.activity')} />
        </div>
        {!docked && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('app.sidebar.hide')}
            className="mb-1 rounded p-1.5 text-ink-300 hover:text-ink-100"
          >
            <IconClose size={16} />
          </button>
        )}
      </div>
      {stale && <StaleHint className="border-b border-state-error/30 px-3 py-2" />}
      <Filters />
      <div
        role="tabpanel"
        id={`office-tab-${tab}`}
        aria-labelledby={`office-tabbtn-${tab}`}
        className={cx('min-h-0 flex-1 overflow-y-auto overscroll-contain', stale && 'opacity-60 saturate-50')}
      >
        {tab === 'agents' ? <AgentsTab mode={mode} onPicked={docked ? undefined : onClose} /> : <ActivityTab mode={mode} onPicked={docked ? undefined : onClose} />}
      </div>
    </aside>
  );

  if (docked) return content;
  return (
    <>
      <div className="absolute inset-0 z-[55] bg-ink-950/70" aria-hidden="true" onClick={onClose} />
      {content}
    </>
  );
}

function TabButton({ id, current, onSelect, icon, label }: { id: Tab; current: Tab; onSelect: (t: Tab) => void; icon: ReactNode; label: string }) {
  const on = id === current;
  return (
    <button
      type="button"
      role="tab"
      id={`office-tabbtn-${id}`}
      aria-selected={on}
      aria-controls={`office-tab-${id}`}
      tabIndex={on ? 0 : -1}
      onClick={() => onSelect(id)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          const next: Tab = id === 'agents' ? 'activity' : 'agents';
          onSelect(next);
          document.getElementById(`office-tabbtn-${next}`)?.focus();
        }
      }}
      className={cx(
        '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors',
        on ? 'border-brand text-ink-100' : 'border-transparent text-ink-400 hover:text-ink-200',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function Filters() {
  const t = useT();
  const agentsMap = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const setFilters = useOfficeStore((s) => s.setFilters);
  const { projects, sessions } = useMemo(() => {
    const list = Object.values(agentsMap);
    const crewMode = list.some((a) => a.kind === 'crew');
    return filterOptions(list, filters, crewMode ? t('app.command.mainSession') : undefined);
  }, [agentsMap, filters, t]);
  const active = !!(filters.project || filters.session);
  const select =
    'w-full min-w-0 truncate rounded-md border border-ink-700 bg-ink-850 px-2 py-1.5 font-mono text-xs text-ink-100 hover:border-ink-500';

  return (
    <div className="grid grid-cols-2 gap-2 border-b border-ink-700 px-3 py-2.5">
      <label className="min-w-0">
        <span className="mb-1 block font-mono text-[10px] tracking-wide text-ink-400 uppercase">{t('app.filters.project')}</span>
        <select
          className={select}
          value={filters.project ?? ''}
          onChange={(e) => setFilters({ project: e.target.value || null, session: null })}
        >
          <option value="">{t('app.filters.all')}</option>
          {projects.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label className="min-w-0">
        <span className="mb-1 block font-mono text-[10px] tracking-wide text-ink-400 uppercase">{t('app.filters.session')}</span>
        <select className={select} value={filters.session ?? ''} onChange={(e) => setFilters({ session: e.target.value || null })}>
          <option value="">{t('app.filters.all')}</option>
          {sessions.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      {active && (
        <button
          type="button"
          onClick={() => setFilters({ project: null, session: null })}
          className="col-span-2 justify-self-start font-mono text-[11px] text-brand hover:underline"
        >
          {t('app.filters.clear')}
        </button>
      )}
    </div>
  );
}

/* --------------------------------- Agents --------------------------------- */

function AgentsTab({ mode, onPicked }: { mode: DataMode; onPicked?: () => void }) {
  const t = useT();
  const agentsMap = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const setFilters = useOfficeStore((s) => s.setFilters);
  const now = useNow(1000);
  const branding = useOfficeStore((s) => s.connection.branding);
  const agents = useMemo(() => Object.values(agentsMap), [agentsMap]);
  // Crew mode: the fixed crew first; sessions (and agents outside the crew) in the command panel.
  const crew = useMemo(() => agents.filter((a) => a.kind === 'crew').sort((a, b) => a.deskIndex - b.deskIndex), [agents]);
  const others = useMemo(() => (crew.length > 0 ? agents.filter((a) => a.kind !== 'crew' && !a.crewId) : agents), [agents, crew.length]);
  const groups = useMemo(() => groupAgents(others, filters), [others, filters]);

  if (crew.length > 0) {
    return (
      <div className="py-2">
        <section className="mb-3" aria-label={branding?.sign ?? t('app.crew.title')}>
          <h3 className="px-3 py-1.5 font-mono text-[11px] text-ink-200">{branding?.sign ?? t('app.crew.title')}</h3>
          <p className="px-3 pb-1.5 text-[11px] text-ink-400">{t('app.crew.hint')}</p>
          <ul className="space-y-1 px-2">
            {crew.map((a) => (
              <li key={a.key} className="rounded-md border border-ink-800 bg-ink-850/60">
                <AgentRow agent={a} now={now} onPicked={onPicked} />
              </li>
            ))}
          </ul>
        </section>
        <section aria-label={t('app.command.title')}>
          <h3 className="px-3 py-1.5 font-mono text-[11px] text-ink-200">{t('app.command.title')}</h3>
          <p className="px-3 pb-1.5 text-[11px] text-ink-400">{t('app.command.hint')}</p>
          {groups.length === 0 ? (
            <p className="px-3 font-mono text-[11px] text-ink-400">{t('app.command.empty')}</p>
          ) : (
            <SessionGroups groups={groups} now={now} onPicked={onPicked} />
          )}
        </section>
      </div>
    );
  }

  if (agents.length === 0) return mode === 'demo' ? <DemoLoading /> : <LiveEmpty />;
  if (groups.length === 0) {
    return (
      <div className="p-4 text-sm text-ink-300">
        <p>{t('app.agents.noMatch')}</p>
        <button
          type="button"
          onClick={() => setFilters({ project: null, session: null })}
          className="mt-2 font-mono text-xs text-brand hover:underline"
        >
          {t('app.filters.clear')}
        </button>
      </div>
    );
  }

  return (
    <div className="py-2">
      <SessionGroups groups={groups} now={now} onPicked={onPicked} />
    </div>
  );
}

function SessionGroups({ groups, now, onPicked }: { groups: ProjectGroup[]; now: number; onPicked?: () => void }) {
  const t = useT();
  return (
    <>
      {groups.map((g) => (
        <section key={g.project ?? '__none'} className="mb-2" aria-label={g.project ?? t('app.agents.unknownProject')}>
          <h3 className="flex items-center gap-2 px-3 py-1.5 font-mono text-[11px] text-ink-400">
            <span className="text-brand" aria-hidden="true">
              ~/
            </span>
            <span className="truncate text-ink-200">{g.project ?? t('app.agents.unknownProject')}</span>
            <span className="ml-auto">{g.agentCount}</span>
          </h3>
          <ul className="space-y-1 px-2">
            {g.sessions.map((s) => (
              <li key={s.sessionId} className="rounded-md border border-ink-800 bg-ink-850/60">
                {s.main ? (
                  <AgentRow agent={s.main} now={now} onPicked={onPicked} />
                ) : (
                  <p className="px-2.5 py-2 font-mono text-[11px] text-ink-400">
                    {t('app.agents.session')} {shortSession(s.sessionId)}
                  </p>
                )}
                {s.subagents.length > 0 && (
                  <ul className="ml-4 border-l border-ink-700 pb-1" aria-label={t('app.detail.subagents')}>
                    {s.subagents.map((sa) => (
                      <li key={sa.key}>
                        <AgentRow agent={sa} now={now} nested onPicked={onPicked} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function AgentRow({ agent, now, nested = false, onPicked }: { agent: AgentSnapshot; now: number; nested?: boolean; onPicked?: () => void }) {
  const t = useT();
  const selected = useOfficeStore((s) => s.selectedKey === agent.key);
  const following = useOfficeStore((s) => s.followKey === agent.key);
  const select = useOfficeStore((s) => s.select);
  const follow = useOfficeStore((s) => s.follow);
  const hover = useOfficeStore((s) => s.hover);
  const crewMode = useOfficeStore((s) => Object.values(s.agents).some((a) => a.kind === 'crew'));
  const name = agentName(t, agent, crewMode);
  const gone = agent.state === 'disconnected';
  const lastTask = agent.kind === 'crew' && agent.state !== 'working' && agent.state !== 'waiting' ? agent.crew?.lastEnded?.task : undefined;
  const activityLine = agent.currentTool ?? agent.currentTask ?? lastTask;
  const instances = agent.crew?.instances ?? 0;
  const pickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (pickTimer.current) clearTimeout(pickTimer.current);
    },
    [],
  );

  /** Drawer mode: close it (and drop the hover highlight, the row unmounts without mouseleave). */
  const picked = () => {
    if (pickTimer.current) clearTimeout(pickTimer.current);
    pickTimer.current = null;
    hover(null);
    onPicked?.();
  };

  return (
    <button
      type="button"
      // Single click selects; double click selects AND follows with the camera.
      onClick={(e) => {
        select(agent.key);
        if (!onPicked) return;
        // Keyboard activation (detail 0): close the drawer right away.
        if (e.detail === 0) return picked();
        // Mouse/touch: wait a moment so a double click can still land before the drawer closes.
        if (pickTimer.current) clearTimeout(pickTimer.current);
        if (e.detail === 1) pickTimer.current = setTimeout(picked, DOUBLE_CLICK_MS);
      }}
      onDoubleClick={() => {
        select(agent.key);
        follow(agent.key);
        if (onPicked) picked();
      }}
      onMouseEnter={() => hover(agent.key)}
      onMouseLeave={() => hover(null)}
      onFocus={() => hover(agent.key)}
      onBlur={() => hover(null)}
      aria-current={selected ? 'true' : undefined}
      title={t('app.agents.rowHint')}
      className={cx(
        'flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors',
        selected ? 'bg-brand/10 ring-1 ring-brand/50' : 'hover:bg-ink-800',
        nested && 'py-1.5',
      )}
    >
      <Avatar name={name} color={agent.color} size={nested ? 'sm' : 'md'} dim={gone} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cx('truncate text-sm font-medium', gone ? 'text-ink-400' : 'text-ink-100')}>{name}</span>
          {following && <Tag tone="brand">{t('app.agents.following')}</Tag>}
          {instances > 1 && <Tag>×{instances}</Tag>}
          <span className="ml-auto shrink-0">
            <StateBadge state={agent.state} />
          </span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-400">
          <span className="truncate" title={agent.kind === 'crew' ? agent.role : undefined}>
            {agent.crew?.title ?? agent.role ?? (agent.kind === 'subagent' ? t('app.detail.subagent') : t('app.detail.mainAgent'))}
          </span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0 font-mono">{agent.shortId}</span>
        </span>
        <span className="mt-1 flex items-center gap-2 font-mono text-[11px]">
          <span className={cx('min-w-0 flex-1 truncate', activityLine ? 'text-ink-200' : 'text-ink-400')}>
            <span className="text-brand" aria-hidden="true">
              &gt;{' '}
            </span>
            {agent.currentTool
              ? t('app.agents.usingTool', { tool: agent.currentTool })
              : (agent.currentTask ?? (lastTask ? t('app.crew.lastLine', { task: lastTask }) : t('app.agents.noTask')))}
          </span>
          {agent.lastEventAt > 0 && (
            <span className="shrink-0 text-ink-400" title={formatClock(agent.lastEventAt)}>
              {formatAgo(t, agent.lastEventAt, now)}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

function DemoLoading() {
  const t = useT();
  return (
    <div className="p-4 font-mono text-xs text-ink-300" role="status">
      <span className="text-brand">&gt;</span> {t('app.agents.demoLoading')}
      <span className="animate-pulse">_</span>
    </div>
  );
}

function LiveEmpty() {
  const t = useT();
  return (
    <div className="m-3 rounded-lg border border-ink-700 bg-ink-850 p-4">
      <p className="font-mono text-xs text-brand">&gt; {t('app.empty.tag')}</p>
      <h3 className="mt-2 text-sm font-semibold text-ink-100">{t('app.empty.title')}</h3>
      <p className="mt-1 text-sm text-ink-300">{t('app.empty.body')}</p>
      <div className="mt-3 space-y-1.5">
        <p className="text-[11px] text-ink-400">{t('app.empty.checkHooks')}</p>
        <CommandLine command="npm run hooks:status" />
        <p className="pt-1 text-[11px] text-ink-400">{t('app.empty.installHooks')}</p>
        <CommandLine command="npm run hooks:install" />
        <p className="pt-1 text-[11px] text-ink-400">{t('app.empty.simulate')}</p>
        <CommandLine command="npm run simulate" />
      </div>
    </div>
  );
}

/* -------------------------------- Activity -------------------------------- */

function ActivityTab({ mode, onPicked }: { mode: DataMode; onPicked?: () => void }) {
  const t = useT();
  const activity = useOfficeStore((s) => s.activity);
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const select = useOfficeStore((s) => s.select);
  const entries = useMemo(() => activity.filter((e) => activityMatches(e, filters)), [activity, filters]);

  if (entries.length === 0) {
    return (
      <p className="p-4 font-mono text-xs text-ink-400">
        <span className="text-brand">&gt;</span> {mode === 'demo' && activity.length === 0 ? t('app.agents.demoLoading') : t('app.activity.empty')}
        <span className="animate-pulse">_</span>
      </p>
    );
  }

  return (
    <ol className="divide-y divide-ink-800" aria-label={t('app.tabs.activity')}>
      {entries.map((e) => {
        // Crew mode: an instance's activity belongs to its crew member (instances are not in the room).
        const agent = (e.crewId ? agents[`crew:${e.crewId}`] : undefined) ?? agents[e.agentKey];
        const levelColor = {
          info: 'border-l-ink-600',
          success: 'border-l-state-available',
          warning: 'border-l-state-waiting',
          error: 'border-l-state-error',
        }[e.level];
        const textColor = { info: 'text-ink-200', success: 'text-state-done', warning: 'text-state-waiting', error: 'text-state-error' }[e.level];
        const body = (
          <>
            <span className="flex items-center gap-2 font-mono text-[11px]">
              <time className="text-ink-400" dateTime={new Date(e.ts).toISOString()}>
                {formatClock(e.ts)}
              </time>
              <span className="truncate font-medium" style={{ color: agent?.color ?? undefined }}>
                {e.agentName}
              </span>
              {e.simulated && (
                <Tag tone="demo" className="ml-auto shrink-0">
                  {t('app.activity.simulated')}
                </Tag>
              )}
            </span>
            <span className={cx('mt-0.5 block text-xs leading-snug break-words', textColor)}>{activityText(t, lookupMessage, e)}</span>
          </>
        );
        return (
          <li key={e.id} className={cx('border-l-2', levelColor)}>
            {agent ? (
              <button
                type="button"
                onClick={() => {
                  select(agent.key);
                  onPicked?.();
                }}
                className="block w-full px-3 py-2 text-left hover:bg-ink-850">
                {body}
              </button>
            ) : (
              <div className="px-3 py-2 opacity-70">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
