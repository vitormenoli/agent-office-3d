import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentSnapshot, ServerMessage } from '../../shared/protocol.ts';
import { useOfficeStore } from '../state/store.ts';
import { LiveConnection, liveControls, liveSocketUrl, setActiveConnection, type SocketLike } from './live.ts';
import { parseServerMessage } from './validate.ts';

class MockSocket implements SocketLike {
  static instances: MockSocket[] = [];
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  sent: string[] = [];
  closedWith: number | undefined;

  constructor(public url: string) {
    MockSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(code?: number): void {
    this.closedWith = code;
    this.readyState = 3;
  }
  // test helpers
  serverOpen(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
  serverSend(msg: ServerMessage | string): void {
    this.onmessage?.({ data: typeof msg === 'string' ? msg : JSON.stringify(msg) });
  }
  serverClose(): void {
    this.readyState = 3;
    this.onclose?.({});
  }
  static last(): MockSocket {
    return MockSocket.instances[MockSocket.instances.length - 1];
  }
}

function agent(key: string, over: Partial<AgentSnapshot> = {}): AgentSnapshot {
  return {
    key,
    provider: 'claude-code',
    kind: 'main',
    sessionId: key.split(':')[1] ?? key,
    shortId: 'cc-' + key.slice(-8),
    name: 'Ada',
    role: 'Claude Code',
    color: '#7FB8FF',
    deskIndex: 0,
    state: 'working',
    stateSince: 1,
    createdAt: 1,
    lastEventAt: 1,
    toolCount: 2,
    errorCount: 0,
    recent: [],
    simulated: false,
    ...over,
  };
}

function hello(agents: AgentSnapshot[], floors: string[] = []): ServerMessage {
  return {
    type: 'hello',
    protocol: 1,
    serverVersion: '0.1.0',
    providers: ['claude-code'],
    floors,
    snapshot: { agents, activity: [], serverTime: Date.now() },
  };
}

function makeConn() {
  const store = useOfficeStore.getState();
  return new LiveConnection({
    url: 'ws://127.0.0.1:4317/ws',
    sink: store,
    createSocket: (url) => new MockSocket(url),
    random: () => 0.5, // no jitter
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 0, 1));
  MockSocket.instances = [];
  useOfficeStore.getState().clearAll();
  useOfficeStore.getState().setConnection({ mode: 'live', status: 'idle', attempts: 0, nextRetryAt: undefined, providers: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('LiveConnection', () => {
  it('builds the socket URL from the page location', () => {
    expect(liveSocketUrl({ protocol: 'http:', host: '127.0.0.1:4317' })).toBe('ws://127.0.0.1:4317/ws');
    expect(liveSocketUrl({ protocol: 'https:', host: 'example.test' })).toBe('wss://example.test/ws');
  });

  it('applies the hello snapshot and incremental updates', () => {
    const conn = makeConn();
    conn.start();
    expect(useOfficeStore.getState().connection.status).toBe('connecting');
    const ws = MockSocket.last();
    ws.serverOpen();
    expect(useOfficeStore.getState().connection.status).toBe('open');

    ws.serverSend(hello([agent('claude-code:s1'), agent('claude-code:s2', { state: 'waiting' })]));
    let s = useOfficeStore.getState();
    expect(Object.keys(s.agents).sort()).toEqual(['claude-code:s1', 'claude-code:s2']);
    expect(s.connection.providers).toEqual(['claude-code']);
    expect(s.connection.serverVersion).toBe('0.1.0');

    ws.serverSend({ type: 'agent.upsert', agent: agent('claude-code:s1', { state: 'done' }) });
    ws.serverSend({ type: 'agent.remove', key: 'claude-code:s2' });
    ws.serverSend({
      type: 'activity',
      entry: { id: 'a1', ts: 5, agentKey: 'claude-code:s1', agentName: 'Ada', sessionId: 's1', kind: 'turn.stop', level: 'success', messageKey: 'activity.turn.stop' },
    });
    s = useOfficeStore.getState();
    expect(s.agents['claude-code:s1'].state).toBe('done');
    expect(s.agents['claude-code:s2']).toBeUndefined();
    expect(s.activity[0].id).toBe('a1');
    conn.stop();
  });

  it('ignores unknown and malformed messages', () => {
    const conn = makeConn();
    conn.start();
    const ws = MockSocket.last();
    ws.serverOpen();
    ws.serverSend(hello([agent('claude-code:s1')]));
    ws.serverSend('not json');
    ws.serverSend(JSON.stringify({ type: 'exec', cmd: 'rm -rf /' }));
    ws.serverSend(JSON.stringify({ type: 'agent.upsert', agent: { key: 'x', state: 'dancing', sessionId: 's' } }));
    ws.serverSend(JSON.stringify({ type: 'agent.remove' }));
    expect(Object.keys(useOfficeStore.getState().agents)).toEqual(['claude-code:s1']);
    conn.stop();
  });

  it('keeps the floors from hello and the floor of each agent', () => {
    const conn = makeConn();
    conn.start();
    const ws = MockSocket.last();
    ws.serverOpen();
    ws.serverSend(hello([agent('claude-code:s1', { company: 'Acme' })], ['Acme', 'Beta']));
    const s = useOfficeStore.getState();
    expect(s.connection.floors).toEqual(['Acme', 'Beta']);
    expect(s.agents['claude-code:s1'].company).toBe('Acme');
    conn.stop();
  });

  it('drops floor names it would not accept from config.json, and reads old servers as no floors', () => {
    const long = 'x'.repeat(81);
    const msg = parseServerMessage({
      ...hello([agent('claude-code:s1', { company: long }), agent('claude-code:s2', { company: ' ' })]),
      floors: ['Acme', '', ' Beta', long, 7, 'Acme', ...Array.from({ length: 60 }, (_, i) => `F${i}`)],
    });
    expect(msg?.type).toBe('hello');
    if (msg?.type !== 'hello') return;
    expect(msg.floors.slice(0, 2)).toEqual(['Acme', 'F0']);
    expect(msg.floors).toHaveLength(50);
    expect(msg.snapshot.agents.map((a) => a.company)).toEqual([undefined, undefined]);

    const { floors: _, ...old } = hello([]) as Extract<ServerMessage, { type: 'hello' }>;
    const parsed = parseServerMessage(old);
    expect(parsed?.type === 'hello' && parsed.floors).toEqual([]);
  });

  it('sends only pings and reconnects when the server goes silent', () => {
    const conn = makeConn();
    conn.start();
    const ws = MockSocket.last();
    ws.serverOpen();
    vi.advanceTimersByTime(15_000);
    expect(ws.sent).toEqual(['{"type":"ping"}']);
    ws.serverSend({ type: 'pong', serverTime: Date.now() });
    vi.advanceTimersByTime(39_000);
    expect(MockSocket.instances).toHaveLength(1);
    // 40s+ without any message: socket is dropped and a reconnect is scheduled.
    vi.advanceTimersByTime(6_000);
    expect(ws.closedWith).toBe(4000);
    expect(useOfficeStore.getState().connection.status).toBe('reconnecting');
    vi.advanceTimersByTime(1_000);
    expect(MockSocket.instances).toHaveLength(2);
    expect(ws.sent.every((m) => m === '{"type":"ping"}')).toBe(true);
    conn.stop();
  });

  it('backs off exponentially (1s, 2s, 4s, 8s, 15s cap) and exposes nextRetryAt', () => {
    const conn = makeConn();
    conn.start();
    const delays: number[] = [];
    for (let i = 0; i < 6; i++) {
      MockSocket.last().serverClose();
      const c = useOfficeStore.getState().connection;
      expect(c.attempts).toBe(i + 1);
      expect(c.status).toBe('offline'); // never connected yet
      const delay = c.nextRetryAt! - Date.now();
      delays.push(delay);
      const count = MockSocket.instances.length;
      vi.advanceTimersByTime(delay - 1);
      expect(MockSocket.instances).toHaveLength(count);
      vi.advanceTimersByTime(1);
      expect(MockSocket.instances).toHaveLength(count + 1);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 15000, 15000]);

    // A successful open resets the attempts.
    MockSocket.last().serverOpen();
    expect(useOfficeStore.getState().connection).toMatchObject({ status: 'open', attempts: 0 });
    MockSocket.last().serverClose();
    expect(useOfficeStore.getState().connection).toMatchObject({ status: 'reconnecting', attempts: 1 });
    conn.stop();
  });

  it('abandons a socket stuck in CONNECTING', () => {
    const conn = makeConn();
    conn.start();
    expect(MockSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(8_000);
    expect(MockSocket.last().closedWith).toBe(4000);
    expect(useOfficeStore.getState().connection).toMatchObject({ status: 'offline', attempts: 1 });
    vi.advanceTimersByTime(1_000);
    expect(MockSocket.instances).toHaveLength(2);
    MockSocket.last().serverOpen();
    vi.advanceTimersByTime(20_000);
    expect(MockSocket.instances).toHaveLength(2);
    conn.stop();
  });

  it('applies jitter within ±20% and never exceeds the cap', () => {
    const lo = new LiveConnection({ url: 'ws://x/ws', sink: useOfficeStore.getState(), random: () => 0 });
    const hi = new LiveConnection({ url: 'ws://x/ws', sink: useOfficeStore.getState(), random: () => 0.999999 });
    expect(lo.backoffDelay(1)).toBe(800);
    expect(hi.backoffDelay(1)).toBe(1200);
    expect(lo.backoffDelay(10)).toBe(12000);
    expect(hi.backoffDelay(10)).toBe(15000);
  });

  it('retryNow skips the backoff wait; stop() cancels everything', () => {
    const conn = makeConn();
    setActiveConnection(conn);
    conn.start();
    MockSocket.last().serverClose();
    expect(MockSocket.instances).toHaveLength(1);
    liveControls.retryNow();
    expect(MockSocket.instances).toHaveLength(2);
    // Already connecting: no duplicate sockets.
    liveControls.retryNow();
    expect(MockSocket.instances).toHaveLength(2);

    MockSocket.last().serverOpen();
    conn.stop();
    setActiveConnection(null);
    expect(MockSocket.last().closedWith).toBe(1000);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(MockSocket.instances).toHaveLength(2);
  });

  it('replaces state with a fresh snapshot after reconnecting', () => {
    const conn = makeConn();
    conn.start();
    MockSocket.last().serverOpen();
    MockSocket.last().serverSend(hello([agent('claude-code:s1'), agent('claude-code:s2')]));
    MockSocket.last().serverClose();
    vi.advanceTimersByTime(1000);
    MockSocket.last().serverOpen();
    MockSocket.last().serverSend(hello([agent('claude-code:s3')]));
    expect(Object.keys(useOfficeStore.getState().agents)).toEqual(['claude-code:s3']);
    conn.stop();
  });

  it('clearAll (mode switch) also resets project/session filters', () => {
    const s = useOfficeStore.getState();
    s.setFilters({ project: 'demo-shop', session: 'demo-frontend' });
    s.clearAll();
    expect(useOfficeStore.getState().filters).toEqual({ project: null, session: null });
  });
});

describe('parseServerMessage', () => {
  it('normalises agents and drops invalid entries', () => {
    const msg = parseServerMessage({
      type: 'hello',
      protocol: 1,
      serverVersion: '1',
      providers: ['claude-code', 'evil'],
      snapshot: {
        agents: [{ key: 'k', sessionId: 's', state: 'working', color: 'red' }, { key: 'bad' }],
        activity: [{ id: 'x' }],
        serverTime: 1,
      },
    });
    expect(msg?.type).toBe('hello');
    if (msg?.type !== 'hello') return;
    expect(msg.providers).toEqual(['claude-code']);
    expect(msg.snapshot.agents).toHaveLength(1);
    expect(msg.snapshot.agents[0]).toMatchObject({ key: 'k', color: '#77DD77', deskIndex: -1, recent: [], simulated: false });
    expect(msg.snapshot.activity).toHaveLength(0);
  });
});
