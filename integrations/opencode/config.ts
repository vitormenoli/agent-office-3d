// Agent Office 3D — OpenCode plugin configuration lookup (zero dependencies, Node builtins only).
//
// Reads the same ~/.agent-office-3d/config.json used by the local service and the Claude Code
// hook ({ "port": 4317, "token": "<hex>", "shareFileNames": false }). Nothing here ever logs or
// returns the token to a caller other than the local POST.
//
// Env:
//   AGENT_OFFICE_HOME   use another data folder instead of ~/.agent-office-3d
//   AGENT_OFFICE_PORT   override the port (must also be set where the OpenCode server runs)
//   AGENT_OFFICE_DISABLED=1  the plugin does nothing (temporary off switch)
//   AGENT_OFFICE_DEBUG=1     short diagnostics on stderr (never payload contents)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface AgentOfficeConfig {
  port: number;
  token: string;
  shareFileNames: boolean;
}

const RE_TOKEN = /^[a-f0-9]{32,128}$/;

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function safeHomedir(): string | undefined {
  try {
    return os.homedir();
  } catch {
    return undefined;
  }
}

export function configCandidates(env: NodeJS.ProcessEnv = process.env, home: string | undefined = safeHomedir()): string[] {
  const override = env.AGENT_OFFICE_HOME;
  if (override && override.trim()) return [path.join(path.resolve(override), 'config.json')];
  if (!home) return [];
  return [path.join(home, '.agent-office-3d', 'config.json')];
}

/** Validate one parsed config.json object (same rules as the hook script). */
export function parseConfig(raw: unknown, env: NodeJS.ProcessEnv = process.env): AgentOfficeConfig | null {
  if (!isPlainObject(raw) || typeof raw.token !== 'string' || !RE_TOKEN.test(raw.token)) return null;
  let port = Number.isInteger(raw.port) && (raw.port as number) > 0 && (raw.port as number) < 65536 ? (raw.port as number) : 4317;
  const envPort = Number(env.AGENT_OFFICE_PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) port = envPort;
  return { port, token: raw.token, shareFileNames: raw.shareFileNames === true };
}

/** Read the first valid config.json candidate; returns null when missing/invalid. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env, home: string | undefined = safeHomedir()): AgentOfficeConfig | null {
  for (const file of configCandidates(env, home)) {
    try {
      const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
      const cfg = parseConfig(JSON.parse(text), env);
      if (cfg) return cfg;
    } catch {
      // missing or unreadable: try the next candidate
    }
  }
  return null;
}
