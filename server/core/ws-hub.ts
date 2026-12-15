/**
 * WebSocket fan-out of engine changes. Clients are read-only observers:
 * the only accepted message is {"type":"ping"}; everything else is ignored.
 */
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { PROTOCOL_VERSION, type ProviderId, type ServerMessage } from '../../shared/protocol.ts';
import type { OfficeEngine } from '../../shared/engine.ts';
import type { Logger } from './log.ts';

export const WS_MAX_PAYLOAD = 1024;
export const WS_HEARTBEAT_MS = 20_000;
export const WS_MAX_CLIENTS = 64;
/** A client that cannot keep up (e.g. a frozen tab) is dropped instead of buffering forever. */
const MAX_BUFFERED_BYTES = 8 * 1024 * 1024;

export interface WsHubOptions {
  engine: OfficeEngine;
  serverVersion: string;
  providers: () => ProviderId[];
  /** Company floor names for hello (config.json order); [] for one office. */
  floors: string[];
  logger: Logger;
  heartbeatMs?: number;
}

export interface WsHub {
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  readonly clientCount: number;
  close(): void;
}

export function rejectUpgrade(socket: Duplex, status: number, text: string): void {
  try {
    socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: 0\r\n\r\n`);
  } catch {
    // ignore
  }
  socket.destroy();
}

export function createWsHub(opts: WsHubOptions): WsHub {
  const { engine, logger } = opts;
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: WS_MAX_PAYLOAD,
    perMessageDeflate: false,
    clientTracking: true,
  });
  const alive = new WeakSet<WebSocket>();

  const send = (ws: WebSocket, data: string) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      ws.terminate();
      return;
    }
    ws.send(data, (err) => {
      if (err) ws.terminate();
    });
  };

  const broadcast = (msg: ServerMessage) => {
    if (wss.clients.size === 0) return;
    const data = JSON.stringify(msg);
    for (const ws of wss.clients) send(ws, data);
  };

  const unsubscribe = engine.subscribe((change) => broadcast(change));

  const onMessage = (ws: WebSocket, raw: RawData, isBinary: boolean) => {
    if (isBinary) return;
    let msg: unknown;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (msg && typeof msg === 'object' && (msg as { type?: unknown }).type === 'ping') {
      const pong: ServerMessage = { type: 'pong', serverTime: Date.now() };
      send(ws, JSON.stringify(pong));
    }
    // Anything else is ignored on purpose: the UI cannot command the service.
  };

  wss.on('connection', (ws: WebSocket) => {
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('message', (raw, isBinary) => onMessage(ws, raw, isBinary));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => logger.debug(`ws client disconnected (${wss.clients.size} connected)`));
    const hello: ServerMessage = {
      type: 'hello',
      protocol: PROTOCOL_VERSION,
      serverVersion: opts.serverVersion,
      providers: opts.providers(),
      floors: opts.floors,
      snapshot: engine.snapshot(),
    };
    send(ws, JSON.stringify(hello));
    logger.debug(`ws client connected (${wss.clients.size} connected)`);
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, opts.heartbeatMs ?? WS_HEARTBEAT_MS);
  heartbeat.unref();

  return {
    handleUpgrade(req, socket, head) {
      if (wss.clients.size >= WS_MAX_CLIENTS) {
        rejectUpgrade(socket, 503, 'Service Unavailable');
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    },
    get clientCount() {
      return wss.clients.size;
    },
    close() {
      clearInterval(heartbeat);
      unsubscribe();
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
