// Pre-flight checks shared by setup/start/dev and the service CLI (zero dependencies).
//
// Everything here is read-only and safe on a fresh clone (no node_modules, no config).
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

/** Packages whose absence means "npm install" was not run (or failed). */
export const REQUIRED_DEPENDENCIES = Object.freeze(['vite', 'three', 'ws', 'esbuild']);

/** Names of required packages missing from <root>/node_modules. */
export function missingDependencies(root, deps = REQUIRED_DEPENDENCIES) {
  return deps.filter((d) => !fs.existsSync(path.join(root, 'node_modules', d, 'package.json')));
}

/** Everything the UI and service bundles are made from, relative to the project root. */
const BUILD_INPUTS = ['src', 'shared', 'server', 'public', 'scripts/lib', 'index.html', 'package.json', 'vite.config.ts'];

function newestMtime(file) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat) return 0;
  if (!stat.isDirectory()) return stat.mtimeMs;
  return Math.max(0, ...fs.readdirSync(file).map((name) => newestMtime(path.join(file, name))));
}

/** True when a source file is newer than one of the built `outputs` (or an output is missing). */
export function isBuildStale(root, outputs) {
  const built = Math.min(...outputs.map((f) => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0));
  return BUILD_INPUTS.some((input) => newestMtime(path.join(root, input)) > built);
}

/**
 * Can we bind `port` on `host` right now? Mirrors what the service will do, so a
 * port taken by any program (on that interface or the wildcard) is detected.
 * @returns {Promise<'free' | 'in-use' | 'denied' | 'error'>}
 */
export function checkPort(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', (err) => {
      const code = err && /** @type {NodeJS.ErrnoException} */ (err).code;
      resolve(code === 'EADDRINUSE' ? 'in-use' : code === 'EACCES' ? 'denied' : 'error');
    });
    try {
      // exclusive: do not share the handle with cluster workers; the probe must really bind.
      srv.listen({ port, host, exclusive: true }, () => srv.close(() => resolve('free')));
    } catch {
      resolve('error');
    }
  });
}

/**
 * Ask whatever listens at `baseUrl` whether it is Agent Office 3D.
 * @returns {Promise<{ kind: 'agent-office', body: Record<string, unknown> } | { kind: 'other', status?: number } | { kind: 'none' }>}
 *   'none' = nothing answered (connection refused / timeout);
 *   'other' = something answered, but not our /api/health.
 */
export async function probeAgentOffice(baseUrl, timeoutMs = 1000) {
  let res;
  try {
    res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    // A timeout means something accepted the connection but did not answer like us.
    const name = err && /** @type {Error} */ (err).name;
    return name === 'TimeoutError' || name === 'AbortError' ? { kind: 'other' } : { kind: 'none' };
  }
  try {
    const body = res.ok ? await res.json() : null;
    if (body && typeof body === 'object' && body.name === 'agent-office-3d') return { kind: 'agent-office', body };
  } catch {
    // not JSON -> not us
  }
  return { kind: 'other', status: res.status };
}

/** Friendly multi-line explanation for a port taken by another program. */
export function portBusyMessage(port, { configFile } = {}) {
  return [
    `Port ${port} is already in use by another program (it is not Agent Office 3D).`,
    'Close that program, or move Agent Office 3D to a free port:',
    configFile
      ? `  - permanently: edit "port" in ${configFile} (the service, the hooks and "npm run dev" all read it)`
      : '  - permanently: edit "port" in ~/.agent-office-3d/config.json',
    '  - once: set AGENT_OFFICE_PORT=<n> (also in the environment that launches Claude Code)',
    process.platform === 'win32'
      ? `Find the program: netstat -ano | findstr :${port}   then   tasklist /FI "PID eq <pid>"`
      : `Find the program: lsof -i :${port}`,
  ].join('\n');
}
