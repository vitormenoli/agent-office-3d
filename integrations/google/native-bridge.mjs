// Runs as an Antigravity App sidecar. Auth remains in memory and never enters logs or UI.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

async function announce() {
  const address = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!address || !csrf) return;
  try {
    const dir = process.env.AGENT_OFFICE_HOME || path.join(os.homedir(), '.agent-office-3d');
    const config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    const port = Number(process.env.AGENT_OFFICE_PORT || config.port || 4317);
    if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof config.token !== 'string') return;
    await fetch(`http://127.0.0.1:${port}/api/native/runtime`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2000), headers: { 'content-type': 'application/json', 'x-agent-office-token': config.token }, body: JSON.stringify({ address, csrf }) });
  } catch { /* local office may not be running; never log credentials */ }
}
await announce();
setInterval(() => { void announce(); }, 10_000);
