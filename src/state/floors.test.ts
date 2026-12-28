import { beforeEach, describe, expect, it } from 'vitest';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { useOfficeStore } from './store.ts';
import {
  currentFloor,
  floorTally,
  freeStorey,
  freeStoreyNumber,
  isFreeStorey,
  MAX_PROJECT_STOREYS,
  onFloor,
  OTHER_FLOOR,
  storeyIndex,
  storeyOf,
  storeys,
} from './floors.ts';

function agent(key: string, over: Partial<AgentSnapshot> = {}): AgentSnapshot {
  return {
    key,
    provider: 'claude-code',
    kind: 'main',
    sessionId: key,
    shortId: key,
    name: key,
    color: '#4f9dff',
    deskIndex: 0,
    state: 'working',
    stateSince: 0,
    createdAt: 0,
    lastEventAt: 0,
    toolCount: 0,
    errorCount: 0,
    recent: [],
    simulated: false,
    ...over,
  };
}

describe('floors', () => {
  it('shows no floor at all when the service sends none (one office)', () => {
    expect(currentFloor([], 'Acme')).toBeNull();
    expect(onFloor(agent('a', { company: 'Acme' }), null)).toBe(true);
  });

  it('opens on the first floor and keeps a valid choice, the "other" floor included', () => {
    expect(currentFloor(['Acme', 'Beta'], null)).toBe('Acme');
    expect(currentFloor(['Acme', 'Beta'], 'Beta')).toBe('Beta');
    expect(currentFloor(['Acme', 'Beta'], OTHER_FLOOR)).toBe(OTHER_FLOOR);
    expect(currentFloor(['Acme', 'Beta'], 'Gone')).toBe('Acme');
  });

  it('puts agents without a company on the "other" floor', () => {
    expect(onFloor(agent('a', { company: 'Acme' }), 'Acme')).toBe(true);
    expect(onFloor(agent('a', { company: 'Acme' }), OTHER_FLOOR)).toBe(false);
    expect(onFloor(agent('b'), OTHER_FLOOR)).toBe(true);
    expect(onFloor(agent('b'), 'Acme')).toBe(false);
  });

  it('counts connected agents per floor and those waiting for the user', () => {
    const agents = [
      agent('a', { company: 'Acme' }),
      agent('b', { company: 'Acme', state: 'waiting' }),
      agent('c', { company: 'Acme', state: 'disconnected' }),
      agent('d', { state: 'waiting' }),
    ];
    expect(floorTally(agents, 'Acme')).toEqual({ agents: 2, waiting: 1 });
    expect(floorTally(agents, OTHER_FLOOR)).toEqual({ agents: 1, waiting: 1 });
    expect(floorTally(agents, 'Beta')).toEqual({ agents: 0, waiting: 0 });
  });
});

describe('store: floor', () => {
  beforeEach(() => {
    const s = useOfficeStore.getState();
    s.clearAll();
    s.setConnection({ floors: ['Acme', 'Beta'] });
    s.upsertAgent(agent('a', { company: 'Acme' }));
    s.upsertAgent(agent('b', { company: 'Beta' }));
    s.upsertAgent(agent('o'));
    s.setFloor('Acme');
  });

  it('goes to the floor of an agent picked elsewhere (sidebar), so the camera can find it', () => {
    useOfficeStore.getState().select('b');
    expect(useOfficeStore.getState().floor).toBe('Beta');
    useOfficeStore.getState().select('o');
    expect(useOfficeStore.getState().floor).toBe(OTHER_FLOOR);
    useOfficeStore.getState().select(null);
    expect(useOfficeStore.getState().floor).toBe(OTHER_FLOOR);
  });

  it('leaves the floor alone when there are no floors', () => {
    useOfficeStore.getState().setConnection({ floors: [] });
    useOfficeStore.getState().select('b');
    expect(useOfficeStore.getState().floor).toBe('Acme');
  });

  it('forgets the floors of the previous data source', () => {
    useOfficeStore.getState().clearAll();
    expect(useOfficeStore.getState().connection.floors).toEqual([]);
  });
});

describe('storeys of the building view', () => {
  it('has one storey per company plus Other, and always a few to climb', () => {
    expect(storeys(['Acme', 'Beta'], [])).toEqual(['Acme', 'Beta', OTHER_FLOOR]);
    expect(storeys(['Acme'], [])).toEqual(['Acme', OTHER_FLOOR, freeStorey(1)]);
    expect(storeys([], [])).toEqual([freeStorey(1), freeStorey(2), freeStorey(3)]);
    expect(isFreeStorey(freeStorey(2))).toBe(true);
    expect(freeStoreyNumber(freeStorey(2))).toBe(2);
    expect(isFreeStorey(OTHER_FLOOR)).toBe(false);
  });

  it('gives each project a storey without companies, oldest at the bottom, the extra ones in Other', () => {
    const agents = Array.from({ length: MAX_PROJECT_STOREYS + 2 }, (_, i) => agent(`a${i}`, { projectName: `p${i}`, createdAt: 100 - i }));
    const list = storeys([], agents);
    expect(list).toEqual(['p6', 'p5', 'p4', 'p3', 'p2', OTHER_FLOOR]);
    expect(storeyOf(agents[6], [], list)).toBe('p6');
    expect(storeyOf(agents[0], [], list)).toBe(OTHER_FLOOR);
    // a project that shows up later goes on top of the ones already there
    expect(storeys([], [agent('a', { projectName: 'z', createdAt: 1 }), agent('b', { projectName: 'a', createdAt: 2 })]).slice(0, 2)).toEqual(['z', 'a']);
  });

  it('opens the building on the floor of the agent picked in the sidebar', () => {
    const s = useOfficeStore.getState();
    s.setConnection({ floors: [] });
    s.updateSettings({ building: true });
    s.upsertAgent(agent('one', { projectName: 'web', createdAt: 1 }));
    s.upsertAgent(agent('two', { projectName: 'api', createdAt: 2 }));
    expect(useOfficeStore.getState().wholeBuilding).toBe(true);
    s.select('two');
    expect(useOfficeStore.getState()).toMatchObject({ floor: 'api', wholeBuilding: false });
    expect(storeyIndex(['web', 'api'], 'api')).toBe(1);
    expect(storeyIndex(['web', 'api'], 'gone')).toBe(0);
    s.updateSettings({ building: false });
  });
});
