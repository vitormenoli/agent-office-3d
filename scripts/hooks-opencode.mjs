#!/usr/bin/env node
// Agent Office 3D — install / uninstall / inspect the OpenCode plugin.
//
//   node scripts/hooks-opencode.mjs install   [--scope user|project] [--project <dir>]
//                                             [--plugin-dir <dir>] [--yes] [--dry-run]
//   node scripts/hooks-opencode.mjs uninstall [--scope user|project] [--project <dir>]
//                                             [--plugin-dir <dir>] [--yes] [--dry-run]
//   node scripts/hooks-opencode.mjs status
//
// How OpenCode plugins load: every plugin directory under <config dir>/plugins/ (global,
// default ~/.config/opencode/plugins, respects OPENCODE_CONFIG_DIR / XDG_CONFIG_HOME) or
// <project>/.opencode/plugins/ (project only) is discovered automatically and its index.ts is
// loaded into the OpenCode server. No opencode.json(c) is edited — the installer only copies
// the three files of integrations/opencode/ into a dedicated "agent-office-3d" directory.
//
// Safety: explains exactly where the files go, asks for consent (or --yes), backs up an
// existing copy before replacing it, only ever deletes a directory that is recognizably ours
// (marker in index.ts), and never touches other plugins or configuration files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { backupsDir, configPath, dataDir, effectivePort, ensureConfig, readConfig } from './lib/paths.mjs';
import { banner, c, cmd, confirm, fail, hint, info, isInteractive, log, ok, warn } from './lib/ui.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE_DIR = path.resolve(HERE, '..', 'integrations', 'opencode');
export const PLUGIN_DIR_NAME = 'agent-office-3d';
/** Files copied from integrations/opencode (the plugin entry and its two helper modules). */
export const RUNTIME_FILES = ['index.ts', 'config.ts', 'sanitize.ts'];
/** Minimum OpenCode version with the V2 plugin API this plugin uses (verified against 2.6.1). */
export const MIN_OPENCODE_VERSION = '2.6.0';
const MARKER_PLUGIN_ID = "PLUGIN_ID = 'agent-office-3d'";

export class PluginError extends Error {
  constructor(message, { code = 'PLUGIN', dir, cause } = {}) {
    super(message);
    this.name = 'PluginError';
    this.code = code;
    this.dir = dir;
    this.cause = cause;
  }
}

export class UserAbort extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'UserAbort';
    this.exitCode = exitCode;
  }
}

/* --------------------------------- locations -------------------------------- */

/** OpenCode global config dir: $OPENCODE_CONFIG_DIR, else $XDG_CONFIG_HOME/opencode or ~/.config/opencode. */
export function opencodeConfigDir(env = process.env) {
  const override = env.OPENCODE_CONFIG_DIR;
  if (override && override.trim()) return path.resolve(override);
  const xdg = env.XDG_CONFIG_HOME;
  const base = xdg && xdg.trim() ? path.resolve(xdg) : path.join(os.homedir(), '.config');
  return path.join(base, 'opencode');
}

export function userPluginsDir(env = process.env) {
  return path.join(opencodeConfigDir(env), 'plugins');
}

export function projectPluginsDir(project) {
  return path.join(path.resolve(project), '.opencode', 'plugins');
}

function assertProjectDir(project) {
  const dir = path.resolve(project || process.cwd());
  let st;
  try {
    st = fs.statSync(dir);
  } catch {
    throw new PluginError(`Project folder not found: ${dir}`, { code: 'NO_PROJECT' });
  }
  if (!st.isDirectory()) throw new PluginError(`Not a folder: ${dir}`, { code: 'NO_PROJECT' });
  return dir;
}

/** Resolve the plugin directory to write/remove. */
export function pluginTargetDir({ scope, project, pluginDir } = {}) {
  if (pluginDir) return path.resolve(pluginDir);
  if (scope === 'user') return path.join(userPluginsDir(), PLUGIN_DIR_NAME);
  if (scope === 'project') return path.join(projectPluginsDir(assertProjectDir(project)), PLUGIN_DIR_NAME);
  throw new PluginError('Choose where to install: --scope user, --scope project or --plugin-dir <path>.', {
    code: 'BAD_SCOPE',
  });
}

/* --------------------------------- ownership -------------------------------- */

function readIfFile(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** A directory is ours only when its index.ts carries our plugin id (never delete anything else). */
export function isOurPluginDir(dir) {
  const text = readIfFile(path.join(dir, 'index.ts'));
  return typeof text === 'string' && text.includes('Agent Office 3D — OpenCode plugin') && text.includes(MARKER_PLUGIN_ID);
}

export function pluginDirExists(dir) {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function pluginContentsEqual(dir, source = SOURCE_DIR) {
  let entries;
  try {
    entries = fs.readdirSync(dir).sort();
  } catch {
    return false;
  }
  if (entries.join('\n') !== [...RUNTIME_FILES].sort().join('\n')) return false;
  for (const name of RUNTIME_FILES) {
    if (readIfFile(path.join(dir, name)) !== readIfFile(path.join(source, name))) return false;
  }
  return true;
}

/* --------------------------------- detection -------------------------------- */

function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Detect OpenCode via "opencode --version". */
export function detectOpenCode() {
  if (process.env.AGENT_OFFICE_SKIP_OPENCODE_CHECK === '1') return { found: false, skipped: true };
  try {
    const r = spawnSync('opencode --version', { shell: true, encoding: 'utf8', timeout: 20000, windowsHide: true });
    const out = `${r.stdout || ''}${r.stderr || ''}`;
    if (r.status !== 0 || !out) return { found: false };
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(out);
    if (!m) return { found: true };
    const version = `${m[1]}.${m[2]}.${m[3]}`;
    return { found: true, version, supported: compareVersions(version, MIN_OPENCODE_VERSION) >= 0 };
  } catch {
    return { found: false };
  }
}

export function reportOpenCode(result = detectOpenCode()) {
  if (result.skipped) return result;
  if (!result.found) {
    warn('OpenCode was not found on PATH ("opencode --version" failed).');
    hint('Install it from https://opencode.ai — the plugin will start working once it runs.');
  } else if (!result.version) {
    warn('OpenCode is installed but its version could not be read.');
  } else if (!result.supported) {
    warn(`OpenCode ${result.version} detected. The plugin needs OpenCode >= ${MIN_OPENCODE_VERSION} (V2 plugin API).`);
    hint('Update it with "opencode upgrade".');
  } else {
    ok(`OpenCode ${result.version} detected.`);
  }
  return result;
}

/* --------------------------------- install --------------------------------- */

async function getConsent({ yes, question, defaultYes = false }) {
  if (yes) return true;
  if (!isInteractive()) {
    throw new UserAbort(
      'No changes were made: this terminal is not interactive, so consent cannot be asked. ' +
        'Re-run with --yes to confirm (e.g. "npm run opencode:install -- --scope user --yes").',
    );
  }
  return confirm(question, defaultYes);
}

function uniqueSorted(list) {
  const out = [];
  for (const p of list) if (!out.some((q) => q.toLowerCase() === p.toLowerCase())) out.push(p);
  return out;
}

/** All plugin directories that could hold an installation we should inspect. */
export function knownTargets({ scope, project, pluginDir } = {}) {
  if (pluginDir) return [path.resolve(pluginDir)];
  if (scope === 'user') return [pluginTargetDir({ scope: 'user' })];
  if (scope === 'project') return [pluginTargetDir({ scope: 'project', project })];
  return uniqueSorted([
    pluginTargetDir({ scope: 'user' }),
    pluginTargetDir({ scope: 'project', project: project ?? process.cwd() }),
  ]);
}

function backupPluginDir(dir) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = path.join(backupsDir(), `${stamp}-opencode-plugin`);
  let dest = base;
  for (let i = 2; fs.existsSync(dest); i++) dest = `${base}-${i}`;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(dir, dest, { recursive: true });
  return dest;
}

function copyPluginFiles(target) {
  const tmp = `${target}.tmp-${process.pid}-${Date.now().toString(36)}`;
  fs.mkdirSync(tmp, { recursive: true });
  try {
    for (const name of RUNTIME_FILES) {
      const from = path.join(SOURCE_DIR, name);
      if (!fs.existsSync(from)) {
        throw new PluginError(`Plugin file missing in this repository: ${from}`, { code: 'NO_PLUGIN' });
      }
      fs.copyFileSync(from, path.join(tmp, name));
    }
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(tmp, target);
  } catch (err) {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {}
    throw err;
  }
}

/**
 * Install the OpenCode plugin into a dedicated "agent-office-3d" directory.
 * @returns {Promise<{ status: 'installed'|'unchanged'|'dry-run'|'cancelled', targetDir: string, backup?: string }>}
 */
export async function installPlugin(opts = {}) {
  const { yes = false, dryRun = false, checkOpenCode = true } = opts;
  const target = pluginTargetDir(opts);
  const exists = pluginDirExists(target);
  if (exists && !isOurPluginDir(target)) {
    throw new PluginError(
      `Target folder ${target} already exists and is not an Agent Office 3D plugin. Nothing was changed. ` +
        'Remove it or choose another location with --scope / --plugin-dir.',
      { code: 'FOREIGN_DIR', dir: target },
    );
  }
  for (const name of RUNTIME_FILES) {
    if (!fs.existsSync(path.join(SOURCE_DIR, name))) {
      throw new PluginError(`Plugin file missing in this repository: ${path.join(SOURCE_DIR, name)}`, { code: 'NO_PLUGIN' });
    }
  }
  const unchanged = exists && pluginContentsEqual(target);

  log();
  log(c.bold('OpenCode plugin installation'));
  info(`Target:  ${c.bold(target)}`);
  info(`Files:   ${RUNTIME_FILES.join(', ')}`);
  hint('OpenCode discovers plugins in its "plugins" folder automatically: nothing else is edited');
  hint('(your opencode.json / opencode.jsonc stays exactly as it is).');
  hint('The plugin only reads OpenCode session events and sends sanitized metadata (never prompts,');
  hint('code, tool inputs/outputs or error messages) to the local service on 127.0.0.1. It silently');
  hint('does nothing when the service or the config is off.');
  if (exists) info(`Backup:  the current folder is copied to ${backupsDir()} first.`);
  if (unchanged) info('The plugin is already installed and up to date in this folder.');
  if (path.resolve(target) === path.join(userPluginsDir(), PLUGIN_DIR_NAME)) {
    warn('User scope: the plugin will run for ALL projects where you use OpenCode.');
  }
  log();

  if (dryRun) {
    info('Dry run — nothing will be written.');
    return { status: 'dry-run', targetDir: target };
  }

  const accepted = await getConsent({
    yes,
    question: unchanged ? 'Refresh the plugin files anyway?' : `Install the plugin into ${target}?`,
  });
  if (!accepted) {
    info('Cancelled. Nothing was changed.');
    return { status: 'cancelled', targetDir: target };
  }

  // Re-check right before writing: the consent prompt may have waited a long time.
  const freshExists = pluginDirExists(target);
  if (freshExists && !isOurPluginDir(target)) {
    throw new PluginError(`Target folder ${target} is not an Agent Office 3D plugin. Nothing was changed.`, {
      code: 'FOREIGN_DIR',
      dir: target,
    });
  }

  ensureConfig();
  let backup;
  if (freshExists) {
    backup = backupPluginDir(target);
    ok(`Backup saved: ${backup}`);
  }
  try {
    copyPluginFiles(target);
  } catch (err) {
    if (err && (err.code === 'EACCES' || err.code === 'EPERM')) {
      throw new PluginError(`Permission denied writing ${target}. Nothing was changed.`, { code: 'PERMISSION', dir: target, cause: err });
    }
    throw err;
  }
  ok(`Plugin installed: ${target}`);
  if (checkOpenCode) reportOpenCode();
  return { status: unchanged ? 'unchanged' : 'installed', targetDir: target, backup };
}

/* -------------------------------- uninstall -------------------------------- */

/**
 * Remove Agent Office 3D plugin folders. Only directories whose index.ts carries our marker
 * are touched; anything else in a plugins folder is left alone.
 */
export async function uninstallPlugin(opts = {}) {
  const { yes = false, dryRun = false } = opts;
  const targets = knownTargets(opts);
  const ours = [];
  const foreign = [];
  for (const dir of targets) {
    if (!pluginDirExists(dir)) continue;
    if (isOurPluginDir(dir)) ours.push(dir);
    else foreign.push(dir);
  }

  log();
  log(c.bold('Removing the Agent Office 3D OpenCode plugin'));
  for (const dir of ours) info(`Will remove: ${c.bold(dir)}`);
  for (const dir of foreign) warn(`Left untouched (not an Agent Office 3D plugin): ${dir}`);
  if (ours.length === 0) {
    info('No Agent Office 3D OpenCode plugin found in:');
    for (const dir of targets) hint(dir);
  } else {
    hint('Only the "agent-office-3d" plugin folder is removed; other plugins and your config stay.');
  }
  log();

  if (dryRun) return { removed: [], foreign, status: 'dry-run' };
  if (ours.length === 0) return { removed: [], foreign, status: 'ok' };

  const accepted = await getConsent({ yes, question: 'Remove these plugin folders?' });
  if (!accepted) {
    info('Cancelled. Nothing was changed.');
    return { removed: [], foreign, status: 'cancelled' };
  }

  const removed = [];
  const errors = [];
  for (const dir of ours) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      removed.push(dir);
      ok(`Removed ${dir}`);
    } catch (err) {
      errors.push(`${dir}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  for (const e of errors) fail(e);
  return { removed, foreign, errors, status: errors.length ? 'partial' : 'ok' };
}

/* ---------------------------------- status --------------------------------- */

async function probeService(port) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: controller.signal });
    let body = null;
    try {
      body = await res.json();
    } catch {}
    return { up: res.ok, status: res.status, body };
  } catch {
    return { up: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function showStatus({ checkOpenCode = true } = {}) {
  const cfg = readConfig();
  const port = effectivePort(cfg);
  log();
  log(c.bold('Agent Office 3D — OpenCode status'));
  info(`Data folder: ${dataDir()}`);
  if (cfg) ok(`Config: ${configPath()} ${c.dim(`(port ${port}; token present, not shown)`)}`);
  else warn(`Config: ${configPath()} not found — run ${cmd('npm run setup')}`);

  log();
  log(c.bold('OpenCode plugin'));
  let installedCount = 0;
  for (const dir of knownTargets()) {
    if (!pluginDirExists(dir)) {
      hint(`${dir} — not installed`);
    } else if (!isOurPluginDir(dir)) {
      warn(`${dir} — exists but is not an Agent Office 3D plugin`);
    } else {
      installedCount++;
      const current = pluginContentsEqual(dir) ? 'up to date' : 'installed (differs from this repository copy)';
      ok(`${dir} ${c.dim(`— ${current}`)}`);
    }
  }
  if (installedCount === 0) hint(`Install with ${cmd('npm run opencode:install -- --scope user')} (all projects)`);

  log();
  log(c.bold('Local service'));
  const probe = await probeService(port);
  if (probe.up) {
    const version = probe.body && typeof probe.body.version === 'string' ? ` v${probe.body.version}` : '';
    const providers = probe.body && Array.isArray(probe.body.providers) ? probe.body.providers : null;
    ok(`Running${version} at http://127.0.0.1:${port}`);
    if (providers && !providers.includes('opencode')) {
      warn('This service does not report the "opencode" adapter yet — restart it with the updated code.');
    }
  } else if (probe.status) {
    warn(`Something answered on port ${port} with HTTP ${probe.status} — is it Agent Office 3D?`);
  } else {
    info(`Not running on port ${port}. Start it with ${cmd('npm start')}`);
  }

  if (checkOpenCode) {
    log();
    log(c.bold('OpenCode'));
    reportOpenCode();
  }
  return { installedCount, serviceUp: probe.up };
}

/* ----------------------------------- CLI ----------------------------------- */

const USAGE = `Usage:
  npm run opencode:install   -- [options]     (node scripts/hooks-opencode.mjs install)
  npm run opencode:uninstall -- [options]     (node scripts/hooks-opencode.mjs uninstall)
  npm run opencode:status                     (node scripts/hooks-opencode.mjs status)

Options:
  --scope user|project    user = ALL projects (<config dir>/plugins/agent-office-3d);
                          project = one project (<project>/.opencode/plugins/agent-office-3d)
  --project <dir>         project folder for --scope project (default: current folder)
  --plugin-dir <path>     explicit plugin folder (advanced)
  --yes, -y               do not ask for confirmation
  --dry-run               show what would be done, write nothing
  --help, -h              show this help`;

export function parseCli(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      scope: { type: 'string' },
      project: { type: 'string' },
      'plugin-dir': { type: 'string' },
      yes: { type: 'boolean', short: 'y', default: false },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.scope !== undefined && values.scope !== 'user' && values.scope !== 'project') {
    throw new PluginError(`Invalid --scope "${values.scope}". Use "user" or "project".`, { code: 'BAD_SCOPE' });
  }
  if (values.project !== undefined && values.scope === undefined) values.scope = 'project';
  return {
    command: positionals[0],
    scope: values.scope,
    project: values.project,
    pluginDir: values['plugin-dir'],
    yes: values.yes,
    dryRun: values['dry-run'],
    help: values.help,
  };
}

async function main(argv) {
  let args;
  try {
    args = parseCli(argv);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
    log(USAGE);
    return 1;
  }
  if (args.help || !args.command) {
    log(USAGE);
    return args.help ? 0 : 1;
  }
  try {
    switch (args.command) {
      case 'install': {
        banner('OpenCode plugin', 'Connects OpenCode to your local Agent Office.');
        if (!args.pluginDir && !args.scope) {
          if (!isInteractive()) {
            throw new UserAbort(
              'No changes were made. Choose a scope explicitly: --scope project (this project only) ' +
                'or --scope user (ALL projects), plus --yes in non-interactive terminals.',
            );
          }
          const picked = await confirm('Install the plugin for ALL your OpenCode projects (user scope)?', false);
          args.scope = picked ? 'user' : 'project';
        }
        const r = await installPlugin(args);
        if (r.status === 'installed' || r.status === 'unchanged') {
          const cfg = readConfig();
          log();
          ok(c.bold('Done.'));
          hint(`1. Start the office:  ${cmd('npm start')}  ->  http://127.0.0.1:${effectivePort(cfg)}`);
          hint('2. Restart the OpenCode server (or open a new session) so it loads the plugin.');
          hint('3. Start a session in any project — your agent walks into the office.');
          hint(`Check anytime with:  ${cmd('npm run opencode:status')}`);
        }
        return 0;
      }
      case 'uninstall': {
        banner('Remove OpenCode plugin');
        const r = await uninstallPlugin(args);
        return r.errors && r.errors.length > 0 ? 1 : 0;
      }
      case 'status':
        await showStatus();
        return 0;
      default:
        fail(`Unknown command "${args.command}".`);
        log(USAGE);
        return 1;
    }
  } catch (err) {
    if (err instanceof UserAbort) {
      fail(err.message);
      return err.exitCode;
    }
    if (err instanceof PluginError) {
      fail(err.message);
      return 1;
    }
    fail(`Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

function isMainModule() {
  try {
    if (!process.argv[1]) return false;
    const self = fs.realpathSync(fileURLToPath(import.meta.url));
    const entry = fs.realpathSync(path.resolve(process.argv[1]));
    return process.platform === 'win32' ? self.toLowerCase() === entry.toLowerCase() : self === entry;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
