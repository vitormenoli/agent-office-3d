import { beforeEach, describe, expect, it } from 'vitest';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { useOfficeStore } from './store.ts';
import { currentFloor, floorTally, onFloor, OTHER_FLOOR } from './floors.ts';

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
