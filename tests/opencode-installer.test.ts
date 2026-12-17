import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { opencodeConfigDir, pluginTargetDir, RUNTIME_FILES } from '../scripts/hooks-opencode.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'scripts', 'hooks-opencode.mjs');
const SOURCE = path.join(ROOT, 'integrations', 'opencode');

let tmp: string;
let home: string;
let cfgDir: string;
let projectDir: string;
let claudeDir: string;

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    AGENT_OFFICE_HOME: home,
    OPENCODE_CONFIG_DIR: cfgDir,
    AGENT_OFFICE_SKIP_OPENCODE_CHECK: '1',
    AGENT_OFFICE_SKIP_CLAUDE_CHECK: '1',
    NO_COLOR: '1',
  };
  delete env.FORCE_COLOR;
  delete env.XDG_CONFIG_HOME;
  delete env.AGENT_OFFICE_PORT;
  // Explicit test overrides win (e.g. AGENT_OFFICE_PORT for the status probe: never the real 4317).
  return { ...env, ...extra };
}

function run(args: string[], extraEnv: Record<string, string> = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: projectDir,
    env: cleanEnv(extraEnv),
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    input: '',
    timeout: 30000,
    windowsHide: true,
  });
}

/** Spawn another repo script (e.g. scripts/uninstall.mjs) in the same temp environment. */
function runScript(script: string, args: string[], extraEnv: Record<string, string> = {}) {
  return spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...args], {
    cwd: projectDir,
    env: cleanEnv({ CLAUDE_CONFIG_DIR: claudeDir, ...extraEnv }),
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    input: '',
    timeout: 30000,
    windowsHide: true,
  });
}

function userTarget() {
  return path.join(cfgDir, 'plugins', 'agent-office-3d');
}

function projectTarget(project = projectDir) {
  return path.join(project, '.opencode', 'plugins', 'agent-office-3d');
}

function read(file: string) {
  return fs.readFileSync(file, 'utf8');
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ao3d-opencode-installer-'));
  home = path.join(tmp, 'agent-home');
  cfgDir = path.join(tmp, 'opencode-config');
  projectDir = path.join(tmp, 'project');
  claudeDir = path.join(tmp, 'claude-config');
  fs.mkdirSync(cfgDir, { recursive: true });
  fs.mkdirSync(projectDir, { recursive: true });
  fs.mkdirSync(claudeDir, { recursive: true });
});

afterEach(() => {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    // best effort (Windows may hold a handle briefly)
  }
});

describe('location helpers', () => {
  it('resolves the OpenCode config dir from env like OpenCode does', () => {
    expect(opencodeConfigDir({ OPENCODE_CONFIG_DIR: '/custom/oc' })).toBe(path.resolve('/custom/oc'));
    expect(opencodeConfigDir({ XDG_CONFIG_HOME: '/xdg' })).toBe(path.resolve('/xdg/opencode'));
    expect(opencodeConfigDir({})).toBe(path.join(os.homedir(), '.config', 'opencode'));
  });

  it('resolves user and project plugin targets', () => {
    const prevCfg = process.env.OPENCODE_CONFIG_DIR;
    const prevXdg = process.env.XDG_CONFIG_HOME;
    process.env.OPENCODE_CONFIG_DIR = cfgDir;
    delete process.env.XDG_CONFIG_HOME;
    try {
      expect(pluginTargetDir({ scope: 'user' })).toBe(userTarget());
      expect(pluginTargetDir({ scope: 'project', project: projectDir })).toBe(projectTarget());
      expect(pluginTargetDir({ pluginDir: path.join(tmp, 'custom-dir') })).toBe(path.resolve(tmp, 'custom-dir'));
      expect(() => pluginTargetDir({})).toThrow(/Choose where to install/);
    } finally {
      if (prevCfg === undefined) delete process.env.OPENCODE_CONFIG_DIR;
      else process.env.OPENCODE_CONFIG_DIR = prevCfg;
      if (prevXdg !== undefined) process.env.XDG_CONFIG_HOME = prevXdg;
    }
  });
});

describe('scripts/hooks-opencode.mjs install (spawned, temp dirs)', () => {
  it('copies the plugin into the user config dir, creates the local config and leaves opencode.jsonc alone', () => {
    const configFile = path.join(cfgDir, 'opencode.jsonc');
    const original = '{\n  // my settings\n  "model": "opencode-go/deepseek-v4.1-flash",\n}\n';
    fs.writeFileSync(configFile, original);
    const r = run(['install', '--scope', 'user', '--yes']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Done.');
    for (const name of RUNTIME_FILES) {
      expect(read(path.join(userTarget(), name))).toBe(read(path.join(SOURCE, name)));
    }
    expect(fs.readdirSync(userTarget()).sort()).toEqual([...RUNTIME_FILES].sort());
    expect(fs.existsSync(path.join(home, 'config.json'))).toBe(true);
    const cfg = JSON.parse(read(path.join(home, 'config.json')));
    expect(cfg.token).toMatch(/^[a-f0-9]{48}$/);
    // OpenCode's own config is never edited
    expect(read(configFile)).toBe(original);
  });

  it('is idempotent and reports unchanged on the second run', () => {
    expect(run(['install', '--scope', 'user', '--yes']).status).toBe(0);
    const second = run(['install', '--scope', 'user', '--yes']);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('already installed and up to date');
    expect(fs.readdirSync(userTarget()).sort()).toEqual([...RUNTIME_FILES].sort());
  });

  it('--dry-run writes nothing', () => {
    const r = run(['install', '--scope', 'user', '--dry-run']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Dry run');
    expect(fs.existsSync(userTarget())).toBe(false);
    expect(fs.existsSync(path.join(home, 'config.json'))).toBe(false);
  });

  it('never changes anything without consent', () => {
    const noYes = run(['install', '--scope', 'user']);
    expect(noYes.status).toBe(1);
    expect(`${noYes.stdout}${noYes.stderr}`).toMatch(/not interactive|consent/i);
    expect(fs.existsSync(userTarget())).toBe(false);

    const noScope = run(['install', '--yes']);
    expect(noScope.status).toBe(1);
    expect(`${noScope.stdout}${noScope.stderr}`).toContain('Choose a scope explicitly');
    expect(fs.existsSync(userTarget())).toBe(false);
  });

  it('refuses to overwrite a folder that is not ours', () => {
    const target = userTarget();
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'index.ts'), 'export default { id: "someone-else" };\n');
    const r = run(['install', '--scope', 'user', '--yes']);
    expect(r.status).toBe(1);
    expect(`${r.stdout}${r.stderr}`).toContain('not an Agent Office 3D plugin');
    expect(read(path.join(target, 'index.ts'))).toBe('export default { id: "someone-else" };\n');
  });

  it('backs up a previous copy before refreshing it', () => {
    expect(run(['install', '--scope', 'user', '--yes']).status).toBe(0);
    fs.appendFileSync(path.join(userTarget(), 'sanitize.ts'), '\n// stale local edit\n');
    const r = run(['install', '--scope', 'user', '--yes']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Backup saved');
    const backupsRoot = path.join(home, 'backups');
    const backups = fs.readdirSync(backupsRoot).filter((n) => n.includes('opencode-plugin'));
    expect(backups).toHaveLength(1);
    expect(read(path.join(backupsRoot, backups[0], 'sanitize.ts'))).toContain('stale local edit');
    expect(read(path.join(userTarget(), 'sanitize.ts'))).toBe(read(path.join(SOURCE, 'sanitize.ts')));
  });

  it('installs for one project only with --scope project', () => {
    const r = run(['install', '--scope', 'project', '--project', projectDir, '--yes']);
    expect(r.status).toBe(0);
    expect(fs.existsSync(path.join(projectTarget(), 'index.ts'))).toBe(true);
    expect(fs.existsSync(userTarget())).toBe(false);
    const cfg = fs.readdirSync(cfgDir);
    expect(cfg).toEqual([]);
  });

  it('supports an explicit --plugin-dir', () => {
    const custom = path.join(tmp, 'my-plugins', 'agent-office-3d');
    const r = run(['install', '--plugin-dir', custom, '--yes']);
    expect(r.status).toBe(0);
    expect(fs.existsSync(path.join(custom, 'index.ts'))).toBe(true);
  });
});

describe('scripts/hooks-opencode.mjs uninstall and status', () => {
  it('removes only our plugin folder and keeps other plugins', () => {
    expect(run(['install', '--scope', 'user', '--yes']).status).toBe(0);
    const other = path.join(cfgDir, 'plugins', 'other-plugin');
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, 'index.ts'), 'export default { id: "other" };\n');
    const r = run(['uninstall', '--scope', 'user', '--yes']);
    expect(r.status).toBe(0);
    expect(fs.existsSync(userTarget())).toBe(false);
    expect(read(path.join(other, 'index.ts'))).toBe('export default { id: "other" };\n');
  });

  it('leaves a foreign folder with the same name untouched', () => {
    const target = userTarget();
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'index.ts'), 'export default { id: "someone-else" };\n');
    const r = run(['uninstall', '--scope', 'user', '--yes']);
    expect(r.status).toBe(0);
    expect(`${r.stdout}${r.stderr}`).toContain('Left untouched');
    expect(fs.existsSync(path.join(target, 'index.ts'))).toBe(true);
  });

  it('says so when nothing is installed', () => {
    const r = run(['uninstall', '--scope', 'user', '--yes']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('No Agent Office 3D OpenCode plugin found');
  });

  it('without --scope checks the user folder and the current project', () => {
    expect(run(['install', '--scope', 'user', '--yes']).status).toBe(0);
    expect(run(['install', '--scope', 'project', '--project', projectDir, '--yes']).status).toBe(0);
    const r = run(['uninstall', '--yes']);
    expect(r.status).toBe(0);
    expect(fs.existsSync(userTarget())).toBe(false);
    expect(fs.existsSync(projectTarget())).toBe(false);
  });

  it('status reports the plugin state and the local service', async () => {
    const port = await freePort();
    expect(run(['install', '--scope', 'user', '--yes']).status).toBe(0);
    const r = run(['status'], { AGENT_OFFICE_PORT: String(port) });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('OpenCode plugin');
    expect(r.stdout).toContain('up to date');
    expect(r.stdout).toMatch(/Not running on port/);
  });

  it('npm run uninstall also removes the OpenCode plugin (user folder and current project)', () => {
    expect(run(['install', '--scope', 'user', '--yes']).status).toBe(0);
    expect(run(['install', '--scope', 'project', '--project', projectDir, '--yes']).status).toBe(0);
    const r = runScript('uninstall.mjs', ['--yes']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Removing the OpenCode plugin');
    expect(r.stdout).toContain('Agent Office 3D was removed from Claude Code and OpenCode.');
    expect(fs.existsSync(userTarget())).toBe(false);
    expect(fs.existsSync(projectTarget())).toBe(false);
    // without --purge-data the data folder is kept
    expect(fs.existsSync(home)).toBe(true);
  });

  it('npm run uninstall does not remove an installed OpenCode plugin without consent', () => {
    expect(run(['install', '--scope', 'user', '--yes']).status).toBe(0);
    const r = runScript('uninstall.mjs', []);
    expect(r.status).toBe(1);
    expect(`${r.stdout}${r.stderr}`).toMatch(/not interactive|consent/i);
    expect(fs.existsSync(path.join(userTarget(), 'index.ts'))).toBe(true);
  });

  it('status warns when the folder is not ours and when nothing is installed', async () => {
    const port = await freePort();
    const target = userTarget();
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'index.ts'), 'export default { id: "someone-else" };\n');
    let r = run(['status'], { AGENT_OFFICE_PORT: String(port) });
    expect(r.stdout).toContain('not an Agent Office 3D plugin');
    fs.rmSync(target, { recursive: true, force: true });
    r = run(['status'], { AGENT_OFFICE_PORT: String(port) });
    expect(r.stdout).toContain('not installed');
  });
});
