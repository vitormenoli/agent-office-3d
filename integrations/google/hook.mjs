#!/usr/bin/env node
// Agent Office 3D — Google harness hook (standalone, zero dependencies).
//
// Google harness runs this script for each configured hook event and pipes the
// event JSON to stdin. The script builds a WHITELISTED, privacy-safe payload
// and POSTs it to the local Agent Office service on 127.0.0.1.
//
// Guarantees (this script must never interfere with Google harness):
//   - always exits with code 0; stdout is empty except the explicit read-only chat gate
//   - writes to stderr only when AGENT_OFFICE_DEBUG=1
//   - stdin is capped at 1 MiB / 3 s, the HTTP request at 1.5 s
//   - every error is swallowed; if the service is not running nothing happens
//   - prompts, tool inputs/outputs, messages, transcript paths and raw error
//     texts NEVER leave this process
//
// Config: $AGENT_OFFICE_HOME/config.json, else <this script dir>/../config.json
// when installed in <data dir>/bin, else ~/.agent-office-3d/config.json.
// Env: AGENT_OFFICE_DISABLED=1 (no-op), AGENT_OFFICE_PORT (port override),
//      AGENT_OFFICE_DEBUG=1 (diagnostics to stderr, never payload contents).
//
// The trailing "--agent-office-3d" argument in the installed command is only an
// ownership marker for the uninstaller; argv is ignored here.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAX_STDIN_BYTES = 1024 * 1024;
const STDIN_TIMEOUT_MS = 3000;
const POST_TIMEOUT_MS = 1500;
const HARD_EXIT_MS = 5000;
const TOKEN_HEADER = 'x-agent-office-token';
const PROVIDER = process.argv.includes('--gemini-cli') ? 'gemini-cli' : 'antigravity';

import { sanitizeGoogle } from './normalize.mjs';
const isPlainObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
/* --------------------------------- runtime --------------------------------- */

function debug(message) {
  if (process.env.AGENT_OFFICE_DEBUG === '1') {
    try {
      process.stderr.write(`[agent-office-3d hook] ${message}\n`);
    } catch {}
  }
}

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function loadConfig() {
  const candidates = [];
  const home = process.env.AGENT_OFFICE_HOME;
  if (home && home.trim()) {
    candidates.push(path.join(path.resolve(home), 'config.json'));
  } else {
    const scriptDir = path.dirname(fileURLToPath(import.meta.url));
    if (path.basename(scriptDir) === 'bin') candidates.push(path.join(scriptDir, '..', 'config.json'));
    candidates.push(path.join(os.homedir(), '.agent-office-3d', 'config.json'));
  }
  for (const file of candidates) {
    const cfg = readJsonFile(file);
    if (!isPlainObject(cfg) || typeof cfg.token !== 'string' || !/^[a-f0-9]{32,128}$/.test(cfg.token)) continue;
    let port = Number.isInteger(cfg.port) && cfg.port > 0 && cfg.port < 65536 ? cfg.port : 4317;
    const envPort = Number(process.env.AGENT_OFFICE_PORT);
    if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) port = envPort;
    return { port, token: cfg.token, shareFileNames: cfg.shareFileNames === true };
  }
  return null;
}

function readStdin() {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        process.stdin.removeAllListeners('data');
        process.stdin.pause();
        process.stdin.destroy();
      } catch {}
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), STDIN_TIMEOUT_MS);
    try {
      process.stdin.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_STDIN_BYTES) return finish(null);
        chunks.push(chunk);
      });
      process.stdin.on('end', () => finish(Buffer.concat(chunks).toString('utf8')));
      process.stdin.on('error', () => finish(null));
    } catch {
      finish(null);
    }
  });
}

// node:http instead of global fetch: same semantics (AbortController timeout),
// but avoids loading undici, which costs ~30-40 ms per hook call on Windows.
function post(port, token, envelope) {
  return new Promise((resolve) => {
    const body = Buffer.from(JSON.stringify(envelope), 'utf8');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);
    const done = (msg) => {
      clearTimeout(timer);
      debug(msg);
      resolve();
    };
    try {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: `/api/events/${PROVIDER}`,
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'content-length': body.length,
            [TOKEN_HEADER]: token,
          },
          signal: controller.signal,
          agent: false,
        },
        (res) => {
          res.resume();
          res.on('end', () => done(`POST -> HTTP ${res.statusCode}`));
          res.on('error', () => done('response error'));
        },
      );
      req.on('error', (err) => done(`service unreachable (${err && (err.code || err.name)})`));
      req.end(body);
    } catch (err) {
      done(`request failed (${err && err.name})`);
    }
  });
}

async function main() {
  const readOnly = process.env.AGENT_OFFICE_READ_ONLY === '1';
  // agent-office-read-only-gate-v1: deny before parsing any untrusted payload.
  // Drain without retaining input, so oversized tool arguments cannot make the
  // monitoring input cap accidentally turn this gate into a fail-open result.
  // Other lifecycle hooks ignore this decision (only PreToolUse gates tools).
  if (readOnly) {
    process.stdout.write(JSON.stringify({ decision: 'deny', reason: 'Agent Office side chat has no tools.' }));
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, STDIN_TIMEOUT_MS);
      const done = () => { clearTimeout(timer); resolve(); };
      process.stdin.on('data', () => {});
      process.stdin.once('end', done);
      process.stdin.once('error', done);
      process.stdin.resume();
    });
    return;
  }
  if (process.env.AGENT_OFFICE_DISABLED === '1') return debug('disabled via AGENT_OFFICE_DISABLED=1');
  const text = await readStdin();
  if (!text || !text.trim()) return debug('empty or oversized stdin');
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return debug('stdin is not valid JSON');
  }
  const cfg = loadConfig();
  if (!cfg) return debug('no valid config.json found (run "npm run setup")');
  const payload = sanitizeGoogle(raw, PROVIDER, cfg.shareFileNames);
  if (!payload) return debug('not a recognizable hook event');
  await post(cfg.port, cfg.token, { v: 1, source: 'hook', ts: Date.now(), payload: { ...payload, office_google_v: 1 } });
}

function isMainModule() {
  try {
    if (!process.argv[1]) return false;
    const self = fs.realpathSync(fileURLToPath(import.meta.url));
    const entry = fs.realpathSync(path.resolve(process.argv[1]));
    if (self === entry) return true;
    if (process.platform === 'win32' && self.toLowerCase() === entry.toLowerCase()) return true;
    return pathToFileURL(entry).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  // Safety net: never keep Google harness waiting, whatever happens.
  setTimeout(() => process.exit(0), HARD_EXIT_MS).unref();
  process.on('uncaughtException', (err) => {
    debug(`uncaught: ${err && err.name}`);
    process.exit(0);
  });
  process.on('unhandledRejection', () => process.exit(0));
  main()
    .catch((err) => debug(`failed: ${err && err.name}`))
    .finally(() => process.exit(0));
}
