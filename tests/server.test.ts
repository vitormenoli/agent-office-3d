import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handleClientError, startServer, MAX_BODY_BYTES, type RunningServer } from '../server/app.ts';
import { getAdapter } from '../server/adapters/index.ts';
import type { ProviderAdapter } from '../server/adapters/types.ts';
import { isAllowedHost, isAllowedOrigin, isLoopbackBindHost, parseHostHeader, tokensEqual } from '../server/core/security.ts';
import { resolveSafePath } from '../server/core/static.ts';
import { FixedWindowLimiter } from '../server/core/rate-limit.ts';
import { TOKEN_HEADER, type AgentSnapshot, type NormalizedEvent, type OfficeSnapshot, type ServerMessage } from '../shared/protocol.ts';
import { rawRequest } from './helpers/http.ts';
import { isolateHome, makeTempDir } from './helpers/tmp.ts';
import { connectWs } from './helpers/ws.ts';
import { loadHookFixture } from './helpers/fixture.ts';
import { sanitizePayload } from '../integrations/claude-code/hook.mjs';

const TOKEN = 'a'.repeat(48);
const SECRET = 'TOP-SECRET-OUTSIDE-ROOT';

/** Tiny inline adapter: {v:1, payload:{kind, session}} -> one NormalizedEvent. */
const testAdapter: ProviderAdapter = {
  id: 'demo',
  displayName: 'Test',
  implemented: true,
  normalize(body: unknown, receivedAt: number): NormalizedEvent[] {
    const p = (body as { payload?: { kind?: unknown; session?: unknown; tool?: unknown } } | null)?.payload;
    if (!p || typeof p.kind !== 'string' || typeof p.session !== 'string') return [];
    const ev: NormalizedEvent = { provider: 'demo', kind: p.kind as NormalizedEvent['kind'], ts: receivedAt, sessionId: p.session, simulated: true };
    if (typeof p.tool === 'string') ev.toolName = p.tool;
    return [ev];
  },
};

const throwingAdapter: ProviderAdapter = {
  id: 'gemini-cli',
  displayName: 'Throws',
  implemented: true,
  normalize() {
    throw new Error('adapter bug');
  },
};

let server: RunningServer;
let port: number;
let restoreHome: () => void;
let cleanupStatic: () => void;
let staticRoot: string;

function post(pathname: string, body: unknown, headers: Record<string, string> = {}) {
  return rawRequest(port, {
    method: 'POST',
    path: pathname,
    headers: { 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeAll(async () => {
  restoreHome = isolateHome().restore;
  const tmp = makeTempDir('agent-office-static-');
  cleanupStatic = tmp.cleanup;
  staticRoot = path.join(tmp.dir, 'dist');
  fs.mkdirSync(path.join(staticRoot, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(staticRoot, 'index.html'), '<!DOCTYPE html><title>office-index</title>');
  fs.writeFileSync(path.join(staticRoot, 'assets', 'app-abc123.js'), 'console.log("app")');
  fs.writeFileSync(path.join(staticRoot, 'assets', 'style.css'), 'body{}');
  fs.writeFileSync(path.join(staticRoot, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  fs.writeFileSync(path.join(staticRoot, 'mod.wasm'), Buffer.from([0, 97, 115, 109]));
  fs.writeFileSync(path.join(tmp.dir, 'secret.txt'), SECRET);

  server = await startServer({
    port: 0,
    token: TOKEN,
    staticDir: staticRoot,
    quiet: true,
    adapters: [testAdapter, throwingAdapter],
  });
  port = server.port;
});

afterAll(async () => {
  await server?.close();
  cleanupStatic?.();
  restoreHome?.();
});

describe('startServer', () => {
  it('listens on loopback with an ephemeral port', () => {
    expect(port).toBeGreaterThan(0);
    expect(server.host).toBe('127.0.0.1');
    expect(server.url).toBe(`http://127.0.0.1:${port}`);
  });

  it('refuses non-loopback hosts without allowRemote', async () => {
    await expect(startServer({ port: 0, host: '0.0.0.0', token: TOKEN, staticDir: null, quiet: true })).rejects.toThrow(/allow-remote/);
  });

  it('requires a token', async () => {
    await expect(startServer({ port: 0, token: '', staticDir: null, quiet: true })).rejects.toThrow(/token/);
  });

  it('rejects with EADDRINUSE when the port is taken', async () => {
    await expect(startServer({ port, token: TOKEN, staticDir: null, quiet: true })).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });

  it('keeps the Host check with allowRemote: rebinding names are rejected on HTTP and WS', async () => {
    const s = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true, allowRemote: true, allowedHosts: ['office.lan'] });
    try {
      const rebound = await rawRequest(s.port, {
        path: '/api/state',
        headers: { host: `evil.example:${s.port}`, origin: `http://evil.example:${s.port}` },
      });
      expect(rebound.status).toBe(403);
      await expect(
        connectWs(`ws://127.0.0.1:${s.port}/ws`, { origin: `http://evil.example:${s.port}`, headers: { host: `evil.example:${s.port}` } }),
      ).rejects.toThrow(/403/);
      const lan = await rawRequest(s.port, {
        path: '/api/state',
        headers: { host: `192.168.1.2:${s.port}`, origin: `http://192.168.1.2:${s.port}` },
      });
      expect(lan.status).toBe(200);
      const named = await rawRequest(s.port, { path: '/api/state', headers: { host: `office.lan:${s.port}` } });
      expect(named.status).toBe(200);
    } finally {
      await s.close();
    }
  });

  it('trusts the Vite dev origin only in dev mode', async () => {
    const s = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true, devMode: true });
    try {
      const res = await rawRequest(s.port, { path: '/api/state', headers: { host: '127.0.0.1:5173', origin: 'http://localhost:5173' } });
      expect(res.status).toBe(200);
    } finally {
      await s.close();
    }
  });
});

describe('GET /api/health and /api/state', () => {
  it('reports health with security headers and no-store', async () => {
    const res = await rawRequest(port, { path: '/api/health' });
    expect(res.status).toBe(200);
    const body = res.json<Record<string, unknown>>();
    expect(body).toMatchObject({ ok: true, name: 'agent-office-3d', protocol: 1 });
    expect(typeof body.version).toBe('string');
    expect(typeof body.uptimeMs).toBe('number');
    expect(typeof body.agents).toBe('number');
    expect(body.providers).toEqual(expect.arrayContaining(['demo']));
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns an OfficeSnapshot', async () => {
    const res = await rawRequest(port, { path: '/api/state' });
    expect(res.status).toBe(200);
    const snap = res.json<OfficeSnapshot>();
    expect(Array.isArray(snap.agents)).toBe(true);
    expect(Array.isArray(snap.activity)).toBe(true);
    expect(typeof snap.serverTime).toBe('number');
  });

  it('accepts same-origin loopback origins', async () => {
    for (const origin of [`http://127.0.0.1:${port}`, `http://localhost:${port}`]) {
      const res = await rawRequest(port, { path: '/api/state', headers: { origin } });
      expect(res.status, origin).toBe(200);
    }
  });

  it('does not trust the Vite dev origin (port 5173) outside dev mode', async () => {
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
      const res = await rawRequest(port, { path: '/api/state', headers: { origin } });
      expect(res.status, origin).toBe(403);
    }
    const res = await rawRequest(port, { path: '/api/state', headers: { host: '127.0.0.1:5173' } });
    expect(res.status).toBe(403);
  });

  it('rejects foreign origins with 403 and no CORS headers', async () => {
    for (const origin of ['https://evil.example', 'null', `http://127.0.0.1:${port + 1}`, 'http://localhost:5174']) {
      const res = await rawRequest(port, { path: '/api/state', headers: { origin } });
      expect(res.status, origin).toBe(403);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('does not answer CORS preflights positively', async () => {
    const res = await rawRequest(port, {
      method: 'OPTIONS',
      path: '/api/events/demo',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    const same = await rawRequest(port, { method: 'OPTIONS', path: '/api/events/demo' });
    expect(same.status).toBe(405);
    expect(same.headers['access-control-allow-methods']).toBeUndefined();
  });

  it('rejects bad Host headers (DNS rebinding)', async () => {
    for (const host of ['evil.example', `evil.example:${port}`, `127.0.0.1:${port + 1}`, '127.0.0.1', `192.168.0.10:${port}`]) {
      const res = await rawRequest(port, { path: '/api/health', headers: { host } });
      expect(res.status, host).toBe(403);
    }
    const page = await rawRequest(port, { path: '/', headers: { host: `attacker.test:${port}` } });
    expect(page.status).toBe(403);
    expect(page.body).not.toContain('office-index');
  });

  it('accepts localhost and [::1] Host headers', async () => {
    for (const host of [`localhost:${port}`, `[::1]:${port}`, `LOCALHOST:${port}`]) {
      const res = await rawRequest(port, { path: '/api/health', headers: { host } });
      expect(res.status, host).toBe(200);
    }
  });

  it('405 for wrong methods and 404 for unknown API routes', async () => {
    expect((await rawRequest(port, { method: 'POST', path: '/api/health', body: '' })).status).toBe(405);
    expect((await rawRequest(port, { method: 'DELETE', path: '/api/state' })).status).toBe(405);
    expect((await rawRequest(port, { path: '/api/events/demo' })).status).toBe(405);
    const nf = await rawRequest(port, { path: '/api/nope' });
    expect(nf.status).toBe(404);
    expect(nf.headers['content-type']).toContain('application/json');
  });
});

describe('POST /api/events/:provider', () => {
  const envelope = (kind: string, session = 'srv-1', extra: Record<string, unknown> = {}) => ({
    v: 1,
    source: 'simulator',
    ts: Date.now(),
    payload: { kind, session, ...extra },
  });

  it('accepts a valid event (202) and updates the state', async () => {
    const res = await post('/api/events/demo', envelope('prompt.submit', 'srv-accept'));
    expect(res.status).toBe(202);
    expect(res.json()).toEqual({ accepted: 1 });
    const agent = server.engine.getAgent('demo:srv-accept');
    expect(agent?.state).toBe('working');
    const health = (await rawRequest(port, { path: '/api/health' })).json<{ agents: number }>();
    expect(health.agents).toBeGreaterThanOrEqual(1);
  });

  it('202 with accepted:0 when the adapter ignores the payload', async () => {
    const res = await post('/api/events/demo', { v: 1, payload: { nothing: true } });
    expect(res.status).toBe(202);
    expect(res.json()).toEqual({ accepted: 0 });
  });

  it('401 without a token, 403 with a wrong token', async () => {
    const body = JSON.stringify(envelope('prompt.submit', 'srv-auth'));
    const none = await rawRequest(port, { method: 'POST', path: '/api/events/demo', headers: { 'content-type': 'application/json' }, body });
    expect(none.status).toBe(401);
    const wrong = await post('/api/events/demo', body, { [TOKEN_HEADER]: 'b'.repeat(48) });
    expect(wrong.status).toBe(403);
    const short = await post('/api/events/demo', body, { [TOKEN_HEADER]: 'a' });
    expect(short.status).toBe(403);
    expect(server.engine.getAgent('demo:srv-auth')).toBeUndefined();
  });

  it('415 for a wrong content type', async () => {
    const res = await post('/api/events/demo', JSON.stringify(envelope('prompt.submit')), { 'content-type': 'text/plain' });
    expect(res.status).toBe(415);
    const missing = await rawRequest(port, {
      method: 'POST',
      path: '/api/events/demo',
      headers: { [TOKEN_HEADER]: TOKEN },
      body: '{}',
    });
    expect(missing.status).toBe(415);
    const withCharset = await post('/api/events/demo', envelope('prompt.submit', 'srv-charset'), {
      'content-type': 'application/json; charset=utf-8',
    });
    expect(withCharset.status).toBe(202);
  });

  it('413 for oversized bodies (declared length)', async () => {
    const big = JSON.stringify({ v: 1, payload: { pad: 'x'.repeat(MAX_BODY_BYTES + 10) } });
    const res = await post('/api/events/demo', big);
    expect(res.status).toBe(413);
    expect(res.body).not.toContain('xxxx');
  });

  it('413 for oversized chunked bodies (no Content-Length)', async () => {
    const http = await import('node:http');
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          method: 'POST',
          path: '/api/events/demo',
          agent: false,
          headers: { host: `127.0.0.1:${port}`, 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN, 'transfer-encoding': 'chunked' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on('error', reject);
      const chunk = 'x'.repeat(16 * 1024);
      for (let i = 0; i < 6; i++) req.write(chunk);
      req.end();
    });
    expect(status).toBe(413);
  });

  it('400 for invalid JSON, never echoing the body', async () => {
    const res = await post('/api/events/demo', '{"v":1, SECRET-PROMPT');
    expect(res.status).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_json' });
    expect(res.body).not.toContain('SECRET-PROMPT');
  });

  it('404 for unknown or unimplemented providers', async () => {
    expect((await post('/api/events/nope', envelope('prompt.submit'))).status).toBe(404);
    expect((await post('/api/events/..%2f..%2fetc', envelope('prompt.submit'))).status).toBe(404);
    expect((await post('/api/events/demo/extra', envelope('prompt.submit'))).status).toBe(404);
  });

  it('a throwing adapter yields 400 and the server keeps running', async () => {
    const res = await post('/api/events/gemini-cli', envelope('prompt.submit'));
    expect(res.status).toBe(400);
    expect((await rawRequest(port, { path: '/api/health' })).status).toBe(200);
  });

  it('403 for a browser origin even with a valid token', async () => {
    const res = await post('/api/events/demo', envelope('prompt.submit', 'srv-origin'), { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(server.engine.getAgent('demo:srv-origin')).toBeUndefined();
  });

  it('survives garbage requests', async () => {
    for (const body of ['', 'null', '[]', '"str"', '{"v":1,"payload":null}', '{"__proto__":{"x":1}}']) {
      const res = await post('/api/events/demo', body);
      expect([202, 400]).toContain(res.status);
    }
    expect((await rawRequest(port, { path: '/api/health' })).status).toBe(200);
  });
});

describe('static files', () => {
  it('serves index.html at / with no-cache', async () => {
    const res = await rawRequest(port, { path: '/' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.body).toContain('office-index');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
  });

  it('serves hashed assets with long cache and correct MIME types', async () => {
    const js = await rawRequest(port, { path: '/assets/app-abc123.js' });
    expect(js.status).toBe(200);
    expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(js.headers['cache-control']).toContain('immutable');
    expect((await rawRequest(port, { path: '/assets/style.css' })).headers['content-type']).toBe('text/css; charset=utf-8');
    expect((await rawRequest(port, { path: '/icon.svg' })).headers['content-type']).toBe('image/svg+xml');
    expect((await rawRequest(port, { path: '/mod.wasm' })).headers['content-type']).toBe('application/wasm');
  });

  it('SPA fallback for non-file GETs, 404 for missing files with an extension', async () => {
    const spa = await rawRequest(port, { path: '/office/some/route?x=1' });
    expect(spa.status).toBe(200);
    expect(spa.body).toContain('office-index');
    const missing = await rawRequest(port, { path: '/assets/missing.js' });
    expect(missing.status).toBe(404);
    expect(missing.body).not.toContain('office-index');
  });

  it('HEAD returns headers only', async () => {
    const res = await rawRequest(port, { method: 'HEAD', path: '/assets/app-abc123.js' });
    expect(res.status).toBe(200);
    expect(res.body).toBe('');
    expect(res.headers['content-length']).toBe(String('console.log("app")'.length));
  });

  it('blocks path traversal', async () => {
    const attempts = [
      '/../secret.txt',
      '/..%2fsecret.txt',
      '/%2e%2e/secret.txt',
      '/%2e%2e%2fsecret.txt',
      '/..%5csecret.txt',
      '/assets/..%2f..%2fsecret.txt',
      '/assets/%2e%2e%5c%2e%2e%5csecret.txt',
      '/%00/secret.txt',
      '//../secret.txt',
    ];
    for (const p of attempts) {
      const res = await rawRequest(port, { path: p });
      expect(res.body, p).not.toContain(SECRET);
    }
  });

  it('405 for non-GET methods on static paths', async () => {
    const res = await rawRequest(port, { method: 'POST', path: '/index.html', body: 'x' });
    expect(res.status).toBe(405);
  });

  it('serves a self-contained "run npm run build" page when the UI is not built', async () => {
    const emptyDir = makeTempDir('agent-office-empty-');
    const s = await startServer({ port: 0, token: TOKEN, staticDir: emptyDir.dir, quiet: true });
    try {
      const res = await rawRequest(s.port, { path: '/' });
      expect(res.status).toBe(200);
      expect(res.body).toContain('npm run build');
      expect(res.body).not.toMatch(/https?:\/\//);
      expect(res.body).not.toContain('<script');
      const deep = await rawRequest(s.port, { path: '/office' });
      expect(deep.body).toContain('npm run build');
    } finally {
      await s.close();
      emptyDir.cleanup();
    }
  });
});

describe('WebSocket /ws', () => {
  it('sends hello with a snapshot, then agent.upsert after a POST', async () => {
    const client = await connectWs(`ws://127.0.0.1:${port}/ws`, { origin: `http://127.0.0.1:${port}` });
    try {
      const hello = await client.waitFor<Extract<ServerMessage, { type: 'hello' }>>((m) => m.type === 'hello');
      expect(hello.protocol).toBe(1);
      expect(typeof hello.serverVersion).toBe('string');
      expect(hello.providers).toContain('demo');
      expect(Array.isArray(hello.snapshot.agents)).toBe(true);

      const res = await post('/api/events/demo', { v: 1, payload: { kind: 'tool.start', session: 'ws-live', tool: 'Read' } });
      expect(res.status).toBe(202);
      const upsert = await client.waitFor<Extract<ServerMessage, { type: 'agent.upsert' }>>(
        (m) => m.type === 'agent.upsert' && m.agent.key === 'demo:ws-live',
      );
      const agent: AgentSnapshot = upsert.agent;
      expect(agent.state).toBe('working');
      expect(agent.currentTool).toBe('Read');
      await client.waitFor((m) => m.type === 'activity' && m.entry.agentKey === 'demo:ws-live');
    } finally {
      client.close();
    }
  });

  it('allows clients without an Origin (local tools)', async () => {
    const client = await connectWs(`ws://127.0.0.1:${port}/ws`);
    try {
      await client.waitFor((m) => m.type === 'hello');
    } finally {
      client.close();
    }
  });

  it('answers ping with pong and ignores everything else', async () => {
    const client = await connectWs(`ws://127.0.0.1:${port}/ws`, { origin: `http://127.0.0.1:${port}` });
    try {
      await client.waitFor((m) => m.type === 'hello');
      const before = server.engine.size;
      client.ws.send(JSON.stringify({ type: 'agent.upsert', agent: { key: 'x' } }));
      client.ws.send(JSON.stringify({ type: 'exec', cmd: 'rm -rf /' }));
      client.ws.send('not json');
      client.ws.send(Buffer.from([1, 2, 3]), { binary: true });
      client.ws.send(JSON.stringify({ type: 'ping' }));
      const pong = await client.waitFor<Extract<ServerMessage, { type: 'pong' }>>((m) => m.type === 'pong');
      expect(typeof pong.serverTime).toBe('number');
      expect(client.messages.filter((m) => m.type === 'pong')).toHaveLength(1);
      expect(server.engine.size).toBe(before);
      expect(client.ws.readyState).toBe(client.ws.OPEN);
    } finally {
      client.close();
    }
  });

  it('closes the connection on oversized messages', async () => {
    const client = await connectWs(`ws://127.0.0.1:${port}/ws`);
    try {
      const closed = new Promise<number>((r) => client.ws.once('close', (code) => r(code)));
      client.ws.send('x'.repeat(4096));
      expect(await closed).toBe(1009);
      expect((await rawRequest(port, { path: '/api/health' })).status).toBe(200);
    } finally {
      client.close();
    }
  });

  it('rejects forbidden origins', async () => {
    await expect(connectWs(`ws://127.0.0.1:${port}/ws`, { origin: 'https://evil.example' })).rejects.toMatchObject({ status: 403 });
  });

  it('rejects bad Host headers and other upgrade paths', async () => {
    await expect(connectWs(`ws://127.0.0.1:${port}/not-ws`)).rejects.toMatchObject({ status: 404 });
    const WebSocket = (await import('ws')).default;
    const status = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { host: `rebind.example:${port}` } });
      ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
      ws.on('open', () => resolve(101));
      ws.on('error', () => resolve(-1));
    });
    expect(status).toBe(403);
  });

  it('plain GET /ws asks for an upgrade', async () => {
    const res = await rawRequest(port, { path: '/ws' });
    expect(res.status).toBe(426);
  });
});

describe.runIf(Boolean(getAdapter('claude-code')))('end-to-end with the claude-code adapter', () => {
  it('replays the real 3-subagent capture over HTTP and streams it over WS', async () => {
    const client = await connectWs(`ws://127.0.0.1:${port}/ws`, { origin: `http://localhost:${port}` });
    try {
      await client.waitFor((m) => m.type === 'hello');
      const base = Date.now();
      for (const line of loadHookFixture()) {
        const payload = sanitizePayload(line.payload);
        if (!payload) continue;
        const res = await post('/api/events/claude-code', { v: 1, source: 'hook', ts: base + line.offsetMs, payload });
        expect(res.status).toBe(202);
      }
      const key = 'claude-code:29cd8c38-26aa-4aaf-921a-80f9a9d36971';
      await client.waitFor((m) => m.type === 'agent.upsert' && m.agent.key === key && m.agent.state === 'disconnected');
      const snap = (await rawRequest(port, { path: '/api/state' })).json<OfficeSnapshot>();
      const mine = snap.agents.filter((a) => a.sessionId === '29cd8c38-26aa-4aaf-921a-80f9a9d36971');
      expect(mine).toHaveLength(4);
      expect(mine.filter((a) => a.kind === 'subagent')).toHaveLength(3);
      expect(mine.every((a) => a.simulated === false)).toBe(true);
      expect(JSON.stringify(snap)).not.toContain('hello alpha');
    } finally {
      client.close();
    }
  });
});

describe('security helpers', () => {
  it('parses and validates Host headers', () => {
    expect(parseHostHeader('127.0.0.1:4317')).toEqual({ hostname: '127.0.0.1', port: 4317 });
    expect(parseHostHeader('[::1]:4317')).toEqual({ hostname: '[::1]', port: 4317 });
    expect(parseHostHeader('a b')).toBeNull();
    expect(parseHostHeader(undefined)).toBeNull();
    expect(isAllowedHost('localhost:4317', 4317)).toBe(true);
    expect(isAllowedHost('127.0.0.1:5173', 4317)).toBe(false);
    expect(isAllowedHost('127.0.0.1:5173', 4317, { devMode: true })).toBe(true);
    expect(isAllowedHost('127.0.0.1:4318', 4317)).toBe(false);
    expect(isAllowedHost('localhost.evil.com:4317', 4317)).toBe(false);
    expect(isAllowedHost('user@localhost:4317', 4317)).toBe(false);
  });

  it('checks origins', () => {
    expect(isAllowedOrigin(undefined, 4317)).toBe(true);
    expect(isAllowedOrigin('http://[::1]:4317', 4317)).toBe(true);
    expect(isAllowedOrigin('https://127.0.0.1:4317', 4317)).toBe(false);
    expect(isAllowedOrigin('http://192.168.1.2:4317', 4317)).toBe(false);
    expect(isAllowedOrigin('http://192.168.1.2:4317', 4317, { allowRemote: true, hostHeader: '192.168.1.2:4317' })).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173', 4317)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', 4317, { devMode: true })).toBe(true);
    expect(isAllowedOrigin('http://127.0.0.1:5173', 4317, { devMode: true })).toBe(true);
  });

  it('keeps the Host check with allowRemote (DNS rebinding)', () => {
    const remote = { allowRemote: true };
    expect(isAllowedHost('evil.example:4317', 4317, remote)).toBe(false);
    expect(isAllowedHost('localhost.evil.com:4317', 4317, remote)).toBe(false);
    expect(isAllowedHost('192.168.1.2:4317', 4317, remote)).toBe(true);
    expect(isAllowedHost('[fe80::1]:4317', 4317, remote)).toBe(true);
    expect(isAllowedHost('127.0.0.1:4317', 4317, remote)).toBe(true);
    expect(isAllowedHost('999.1.1.1:4317', 4317, remote)).toBe(false);
    expect(isAllowedHost('office.lan:4317', 4317, remote)).toBe(false);
    expect(isAllowedHost('office.lan:4317', 4317, { allowRemote: true, allowedHosts: ['office.lan'] })).toBe(true);
    expect(isAllowedHost('office.lan.:4317', 4317, { allowRemote: true, allowedHosts: ['office.lan'] })).toBe(true);
    // allowedHosts only applies with allowRemote
    expect(isAllowedHost('office.lan:4317', 4317, { allowedHosts: ['office.lan'] })).toBe(false);
    expect(isAllowedHost('192.168.1.2:4317', 4317)).toBe(false);
  });

  it('recognizes loopback bind hosts', () => {
    for (const h of ['127.0.0.1', 'localhost', '::1', '[::1]', '127.1.2.3']) expect(isLoopbackBindHost(h), h).toBe(true);
    for (const h of ['0.0.0.0', '::', '192.168.1.2', 'example.com']) expect(isLoopbackBindHost(h), h).toBe(false);
  });

  it('compares tokens safely', () => {
    expect(tokensEqual('abc', 'abc')).toBe(true);
    expect(tokensEqual('abd', 'abc')).toBe(false);
    expect(tokensEqual('ab', 'abc')).toBe(false);
    expect(tokensEqual(undefined, 'abc')).toBe(false);
    expect(tokensEqual('', '')).toBe(false);
  });

  it('resolves static paths inside the root only', () => {
    const root = path.resolve('/srv/root');
    expect(resolveSafePath(root, '/a/b.js')).toBe(path.join(root, 'a', 'b.js'));
    expect(resolveSafePath(root, '/../x')).toBeNull();
    expect(resolveSafePath(root, '/..%5cx')).toBeNull();
    expect(resolveSafePath(root, '/%E0%A4%A')).toBeNull();
    expect(resolveSafePath(root, '/a%00b')).toBeNull();
  });

  it('rate limiter allows `limit` requests per window', () => {
    let t = 0;
    const l = new FixedWindowLimiter(3, 1000, () => t);
    expect([l.take(), l.take(), l.take(), l.take()]).toEqual([true, true, true, false]);
    expect(l.retryAfterSeconds()).toBe(1);
    t = 1000;
    expect(l.take()).toBe(true);
  });
});

describe('rate limiting', () => {
  it('returns 429 once the ingest budget is exhausted', async () => {
    const s = await startServer({
      port: 0,
      token: TOKEN,
      staticDir: null,
      quiet: true,
      adapters: [testAdapter],
      rateLimit: { limit: 20, windowMs: 60_000 },
    });
    try {
      const body = JSON.stringify({ v: 1, payload: {} });
      const send = () =>
        rawRequest(s.port, {
          method: 'POST',
          path: '/api/events/demo',
          headers: { 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN },
          body,
        });
      const statuses: number[] = [];
      for (let i = 0; i < 25; i++) statuses.push((await send()).status);
      expect(statuses.filter((st) => st === 202)).toHaveLength(20);
      expect(statuses.slice(20)).toEqual([429, 429, 429, 429, 429]);
      const limited = await send();
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      // Read-only endpoints are not affected.
      expect((await rawRequest(s.port, { path: '/api/health' })).status).toBe(200);
    } finally {
      await s.close();
    }
  });
});

describe('clientError handling', () => {
  const fakeSocket = () => {
    const calls: string[] = [];
    return { calls, writable: true, end: (d: string) => calls.push(`end:${d.split('\r\n')[0]}`), destroy: () => calls.push('destroy') };
  };
  it('answers a malformed request with 400', () => {
    const s = fakeSocket();
    handleClientError(Object.assign(new Error('bad'), { code: 'HPE_INVALID_METHOD' }), s);
    expect(s.calls).toEqual(['end:HTTP/1.1 400 Bad Request']);
  });
  it('closes an idle (preconnect) socket that timed out without writing a stale 400', () => {
    for (const code of ['ERR_HTTP_REQUEST_TIMEOUT', 'ECONNRESET']) {
      const s = fakeSocket();
      handleClientError(Object.assign(new Error('x'), { code }), s);
      expect(s.calls).toEqual(['destroy']);
    }
  });
});

describe.runIf(Boolean(getAdapter('claude-code')))('floors by folder (config.json companies)', () => {
  it('sends the floor names in hello and puts a session on the floor of its folder', async () => {
    const s = await startServer({
      port: 0,
      token: TOKEN,
      staticDir: null,
      quiet: true,
      companies: [
        { name: 'Acme', paths: ['/work/acme'] },
        { name: 'Beta', paths: ['/work/beta'] },
      ],
    });
    const client = await connectWs(`ws://127.0.0.1:${s.port}/ws`, { origin: `http://127.0.0.1:${s.port}` });
    try {
      const hello = await client.waitFor<Extract<ServerMessage, { type: 'hello' }>>((m) => m.type === 'hello');
      expect(hello.floors).toEqual(['Acme', 'Beta']);
      expect(JSON.stringify(hello)).not.toContain('/work/acme');

      const send = (session_id: string, cwd: string) =>
        rawRequest(s.port, {
          method: 'POST',
          path: '/api/events/claude-code',
          headers: { 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN },
          body: JSON.stringify({ v: 1, source: 'hook', ts: Date.now(), payload: { hook_event_name: 'SessionStart', session_id, cwd } }),
        });
      expect((await send('floor-a', '/work/acme/api')).status).toBe(202);
      expect((await send('floor-x', '/somewhere/else')).status).toBe(202);
      const a = await client.waitFor<Extract<ServerMessage, { type: 'agent.upsert' }>>(
        (m) => m.type === 'agent.upsert' && m.agent.key === 'claude-code:floor-a',
      );
      expect(a.agent.company).toBe('Acme');
      expect(s.engine.getAgent('claude-code:floor-x')!.company).toBeUndefined();
    } finally {
      client.close();
      await s.close();
    }
  });

  it('sends no floors when none are configured', async () => {
    const client = await connectWs(`ws://127.0.0.1:${port}/ws`, { origin: `http://127.0.0.1:${port}` });
    try {
      const hello = await client.waitFor<Extract<ServerMessage, { type: 'hello' }>>((m) => m.type === 'hello');
      expect(hello.floors).toEqual([]);
    } finally {
      client.close();
    }
  });
});
