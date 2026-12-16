#!/usr/bin/env node
// Separate installer: Google's hooks.json is NOT Claude settings.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ensureConfig, binDir } from './lib/paths.mjs';
import { backupFile, buildHookCommand, writeSettingsAtomic } from './lib/claude-settings.mjs';
import { OBSERVER } from '../integrations/google/observer.mjs';
import { GOOGLE_EVENTS } from '../integrations/google/normalize.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function mergeGoogleHooks(settings, provider, command, remove = false) {
  const next = structuredClone(settings);
  if (provider === 'antigravity') {
    // Reserved namespace, fail closed instead of overwriting someone else's hook.
    const old = next['agent-office-3d'];
    if (old && !JSON.stringify(old).includes('--agent-office-3d')) throw new Error('Hook namespace already owned by another integration');
    delete next['agent-office-3d'];
    if (!remove) next['agent-office-3d'] = Object.fromEntries(GOOGLE_EVENTS[provider].filter((e) => e !== 'PostInvocation').map((event) => [event,
      ['PreToolUse', 'PostToolUse'].includes(event)
        ? [{ matcher: '.*', hooks: [{ type: 'command', command, timeout: 5 }] }]
        : [{ type: 'command', command, timeout: 5 }],
    ]));
  } else {
    next.hooks ??= {};
    for (const event of GOOGLE_EVENTS[provider]) {
      if (next.hooks[event] !== undefined && !Array.isArray(next.hooks[event])) throw new Error('Invalid hooks array');
      const groups = (next.hooks[event] ?? []).map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !h.command?.includes('--agent-office-3d')) })).filter((g) => g.hooks.length);
      if (!remove) groups.push({ matcher: '.*', hooks: [{ name: 'agent-office-3d', type: 'command', command, timeout: 5000 }] });
      if (groups.length) next.hooks[event] = groups;
      else delete next.hooks[event];
    }
  }
  return next;
}

export function installGoogleHooks(values, action = 'install', environment = {}) {
  const home = environment.home ?? os.homedir();
  const provider = values.provider ?? 'antigravity';
  if (!GOOGLE_EVENTS[provider]) throw new Error('Use --provider antigravity or gemini-cli');
  const scope = values.scope ?? 'project';
  if (!['user', 'project'].includes(scope)) throw new Error('Use --scope user or project');
  const project = path.resolve(values.project ?? process.cwd());
  if (scope === 'project' && !fs.statSync(project).isDirectory()) throw new Error('Project directory required');
  const file = values['settings-file'] ? path.resolve(values['settings-file']) : provider === 'antigravity'
    ? scope === 'user' ? path.join(home, '.gemini', 'config', 'hooks.json') : path.join(project, '.agents', 'hooks.json')
    : path.join(scope === 'user' ? home : project, '.gemini', 'settings.json');
  let current = {};
  if (fs.existsSync(file)) current = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!current || typeof current !== 'object' || Array.isArray(current)) throw new Error('Invalid settings object');
  if (action === 'status') { console.log(JSON.stringify({ provider, file, installed: JSON.stringify(current).includes('--agent-office-3d') })); return; }
  if (!['install', 'uninstall'].includes(action)) throw new Error('Use install, uninstall or status');
  const hook = path.join(binDir(), 'google-hook.mjs');
  const command = buildHookCommand(hook) + (provider === 'gemini-cli' ? ' --gemini-cli' : '');
  const next = mergeGoogleHooks(current, provider, command, action === 'uninstall');
  if (values['dry-run']) { console.log(JSON.stringify({ file, settings: next }, null, 2)); return; }
  if (!values.yes) throw new Error('Use --dry-run to review, then --yes to apply');
  if (action === 'install') {
    ensureConfig();
    fs.mkdirSync(binDir(), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'integrations/google/hook.mjs'), hook);
    fs.copyFileSync(path.join(ROOT, 'integrations/google/normalize.mjs'), path.join(binDir(), 'normalize.mjs'));
    if (provider === 'antigravity') {
      // The side-chat workspace is intentionally untrusted. Register only this
      // tool-free observer globally so agy can select it there.
      const observer = path.join(home, '.gemini', 'config', 'agents', 'agent-office-observer.md');
      if (fs.existsSync(observer) && !fs.readFileSync(observer, 'utf8').includes('Answers office side chats from a supplied context snapshot')) throw new Error('Observer name belongs to another integration');
      if (!fs.existsSync(observer) || fs.readFileSync(observer, 'utf8') !== OBSERVER) {
        backupFile(observer);
        fs.mkdirSync(path.dirname(observer), { recursive: true });
        fs.writeFileSync(observer, OBSERVER);
      }
    }
  }
  if (JSON.stringify(current) === JSON.stringify(next)) { console.log(`Unchanged: ${file}`); return; }
  backupFile(file);
  writeSettingsAtomic(file, next);
  console.log(`${action}: ${file}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      provider: { type: 'string' }, scope: { type: 'string' }, project: { type: 'string' },
      'settings-file': { type: 'string' }, yes: { type: 'boolean' }, 'dry-run': { type: 'boolean' },
    } });
    installGoogleHooks(values, positionals[0] ?? 'install');
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
