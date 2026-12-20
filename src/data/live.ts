/**
 * Live data source: a resilient WebSocket client for the local Agent Office service.
 *
 *  - On open: status "open", attempts reset. The server immediately sends "hello" with a full snapshot.
 *  - Heartbeat: {"type":"ping"} every 15s; if nothing at all is received for 40s the socket is
 *    considered dead, closed and re-opened.
 *  - Reconnect: exponential backoff 1s, 2s, 4s, ... capped at 15s, with ±20% jitter. The time of
 *    the next attempt is exposed as connection.nextRetryAt so the UI can show a countdown.
 *  - A socket that stays in CONNECTING for 8s is abandoned and retried.
 *  - Only {"type":"ping"} is ever sent. Incoming messages are validated; unknown ones are ignored.
 *
 * The class is framework-free (React glue lives in useDataSource.ts) so it can be unit tested
 * with a mock WebSocket and fake timers.
 */
import type { ActivityEntry, AgentSnapshot, ClientMessage, OfficeSnapshot } from '../../shared/protocol.ts';
import type { ConnectionInfo } from '../state/store.ts';
import { parseServerMessage } from './validate.ts';

/** The subset of the store a live connection writes to. */
export interface LiveSink {
  setConnection(patch: Partial<ConnectionInfo>): void;
  applySnapshot(snapshot: OfficeSnapshot): void;
  upsertAgent(agent: AgentSnapshot): void;
  removeAgent(key: string): void;
  pushActivity(entry: ActivityEntry): void;
}

/** Minimal WebSocket surface used by LiveConnection (the browser WebSocket satisfies it). */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type SocketFactory = (url: string) => SocketLike;

const WS_CONNECTING = 0;
const WS_OPEN = 1;

export interface LiveConnectionOptions {
  url: string;
  sink: LiveSink;
  createSocket?: SocketFactory;
  /** Injected for deterministic tests. */
  random?: () => number;
  now?: () => number;
  pingIntervalMs?: number;
  staleAfterMs?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** A socket stuck in CONNECTING for this long is abandoned and retried. */
  connectTimeoutMs?: number;
}

/** Consecutive failed attempts (after having been connected) shown as "reconnecting" before "offline". */
const RECONNECTING_ATTEMPTS = 3;
/** lastMessageAt is mirrored to the store at most this often (avoids a re-render per message). */
const LAST_MESSAGE_REPORT_MS = 5_000;

export function defaultSocketFactory(url: string): SocketLike {
  return new WebSocket(url) as unknown as SocketLike;
}

/** WebSocket URL of the local service for the current page (the Vite dev server proxies /ws). */
export function liveSocketUrl(loc: Pick<Location, 'protocol' | 'host'> = window.location): string {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/ws`;
}

export class LiveConnection {
  private readonly url: string;
  private readonly sink: LiveSink;
  private readonly createSocket: SocketFactory;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly pingIntervalMs: number;
  private readonly staleAfterMs: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly connectTimeoutMs: number;

  private socket: SocketLike | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private attempts = 0;
  private everOpened = false;
  private running = false;
  private lastMessageAt = 0;
  private lastReportedAt = 0;

  constructor(opts: LiveConnectionOptions) {
    this.url = opts.url;
    this.sink = opts.sink;
    this.createSocket = opts.createSocket ?? defaultSocketFactory;
    this.random = opts.random ?? Math.random;
    this.now = opts.now ?? Date.now;
    this.pingIntervalMs = opts.pingIntervalMs ?? 15_000;
    this.staleAfterMs = opts.staleAfterMs ?? 40_000;
    this.baseDelayMs = opts.baseDelayMs ?? 1_000;
    this.maxDelayMs = opts.maxDelayMs ?? 15_000;
    this.connectTimeoutMs = opts.connectTimeoutMs ?? 8_000;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** True while a socket is open or being opened. */
  get isActive(): boolean {
    const s = this.socket;
    return !!s && (s.readyState === WS_OPEN || s.readyState === WS_CONNECTING);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.attempts = 0;
    this.sink.setConnection({ status: 'connecting', attempts: 0, nextRetryAt: undefined });
    this.connect();
  }

  stop(): void {
    this.running = false;
    this.clearRetry();
    this.dropSocket(1000, 'client stopped');
  }

  /** Skip the backoff wait and try again right now (no-op if already connected/connecting). */
  retryNow(): void {
    if (!this.running || this.isActive) return;
    this.connect();
  }

  /** Backoff delay for the n-th consecutive failure (1-based): 1s, 2s, 4s, ... max 15s, ±20% jitter. */
  backoffDelay(attempt: number): number {
    const base = Math.min(this.maxDelayMs, this.baseDelayMs * 2 ** Math.max(0, attempt - 1));
    const jittered = base * (0.8 + 0.4 * this.random());
    return Math.round(Math.min(this.maxDelayMs, Math.max(this.baseDelayMs / 2, jittered)));
  }

  /* ------------------------------------------------------------------------ */

  private connect(): void {
    this.clearRetry();
    this.dropSocket(1000, 'reconnect');
    this.sink.setConnection({ nextRetryAt: undefined });

    let ws: SocketLike;
    try {
      ws = this.createSocket(this.url);
    } catch {
      this.handleClose();
      return;
    }
    this.socket = ws;
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null;
      // Half-open TCP / misbehaving proxy: never stay "connecting" forever.
      if (this.socket === ws && ws.readyState !== WS_OPEN) this.handleClose();
    }, this.connectTimeoutMs);

    ws.onopen = () => {
      if (this.socket !== ws) return;
      this.clearConnectTimer();
      this.attempts = 0;
      this.everOpened = true;
      this.lastMessageAt = this.now();
      this.lastReportedAt = this.lastMessageAt;
      this.sink.setConnection({ status: 'open', attempts: 0, nextRetryAt: undefined, lastMessageAt: this.lastMessageAt });
      this.startHeartbeat();
    };
    ws.onmessage = (ev) => {
      if (this.socket !== ws) return;
      this.handleMessage(ev?.data);
    };
    ws.onerror = () => {
      // A close event always follows an error; reconnect logic lives in onclose.
    };
    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.handleClose();
    };
  }

  private handleMessage(data: unknown): void {
    const ts = this.now();
    this.lastMessageAt = ts;
    const msg = parseServerMessage(data);
    if (!msg) return;

    switch (msg.type) {
      case 'hello':
        this.sink.applySnapshot(msg.snapshot);
        this.lastReportedAt = ts;
        this.sink.setConnection({ providers: msg.providers, branding: msg.branding, serverVersion: msg.serverVersion || undefined, lastMessageAt: ts });
        return;
      case 'agent.upsert':
        this.sink.upsertAgent(msg.agent);
        break;
      case 'agent.remove':
        this.sink.removeAgent(msg.key);
        break;
      case 'activity':
        this.sink.pushActivity(msg.entry);
        break;
      case 'pong':
        break;
    }
    if (ts - this.lastReportedAt >= LAST_MESSAGE_REPORT_MS) {
      this.lastReportedAt = ts;
      this.sink.setConnection({ lastMessageAt: ts });
    }
  }

  private handleClose(): void {
    this.dropSocket();
    if (!this.running) return;
    this.attempts += 1;
    const delay = this.backoffDelay(this.attempts);
    const status = this.everOpened && this.attempts <= RECONNECTING_ATTEMPTS ? 'reconnecting' : 'offline';
    this.sink.setConnection({ status, attempts: this.attempts, nextRetryAt: this.now() + delay });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.running) this.connect();
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    const ping: ClientMessage = { type: 'ping' };
    const payload = JSON.stringify(ping);
    this.pingTimer = setInterval(() => {
      const s = this.socket;
      if (s && s.readyState === WS_OPEN) {
        try {
          s.send(payload);
        } catch {
          // send failures surface as a close event
        }
      }
    }, this.pingIntervalMs);
    const checkEvery = Math.max(250, Math.min(5_000, Math.floor(this.staleAfterMs / 4)));
    this.watchdogTimer = setInterval(() => {
      if (this.socket && this.now() - this.lastMessageAt >= this.staleAfterMs) {
        // Silent connection (sleeping laptop, dead proxy...): force a fresh one.
        this.handleClose();
      }
    }, checkEvery);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.pingTimer = null;
    this.watchdogTimer = null;
  }

  private clearConnectTimer(): void {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
  }

  private clearRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  /** Detach and close the current socket without triggering reconnect logic. */
  private dropSocket(code = 4000, reason = 'stale'): void {
    this.stopHeartbeat();
    this.clearConnectTimer();
    const s = this.socket;
    this.socket = null;
    if (!s) return;
    s.onopen = null;
    s.onmessage = null;
    s.onerror = null;
    s.onclose = null;
    try {
      if (s.readyState === WS_OPEN || s.readyState === WS_CONNECTING) s.close(code, reason);
    } catch {
      // ignore
    }
  }
}

/* ----------------------- imperative controls for the UI ---------------------- */

let activeConnection: LiveConnection | null = null;

export function setActiveConnection(conn: LiveConnection | null): void {
  activeConnection = conn;
}

/** Used by the offline overlay ("Retry now"). Safe to call when no live connection exists. */
export const liveControls = {
  retryNow(): void {
    activeConnection?.retryNow();
  },
};
