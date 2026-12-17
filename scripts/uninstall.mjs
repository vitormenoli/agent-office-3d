#!/usr/bin/env node
// Agent Office 3D — remove everything it installed (npm run uninstall).
//
//   npm run uninstall -- [--yes] [--purge-data]
//
// 1. Removes every Agent Office 3D hook (recorded installations + user settings),
//    backing up each settings file first, and the copied hook script.
// 2. Removes the Agent Office 3D OpenCode plugin folder(s) (user config + current project).
// 3. Optionally deletes the data folder (~/.agent-office-3d): asks (default No),
//    or deletes it directly with --purge-data.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { dataDir } from './lib/paths.mjs';
import { readInstallations, SettingsError } from './lib/claude-settings.mjs';
import { UserAbort, installedHookPath, purgeDataReport, uninstallHooks } from './hooks.mjs';
import { uninstallPlugin } from './hooks-opencode.mjs';
import { banner, c, confirm, fail, hint, info, isInteractive, log, ok, step, warn } from './lib/ui.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function main(argv) {
  let opts;
  try {
    ({ values: opts } = parseArgs({
      args: argv,
      strict: true,
      options: {
        yes: { type: 'boolean', short: 'y', default: false },
        'purge-data': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    }));
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
    log('Usage: npm run uninstall -- [--yes] [--purge-data]');
    return 1;
  }
  if (opts.help) {
    log('Usage: npm run uninstall -- [--yes] [--purge-data]');
    log('  --yes, -y      remove the hooks and the OpenCode plugin without asking');
    log('  --purge-data   also delete the data folder (config, token, backups)');
    return 0;
  }

  banner('Uninstall', 'Removes the Claude Code hooks, the OpenCode plugin and (optionally) local data.');

  step(1, 4, 'Removing Claude Code hooks');
  let result;
  try {
    result = await uninstallHooks({ yes: opts.yes });
  } catch (err) {
    if (err instanceof UserAbort || err instanceof SettingsError) {
      fail(err.message);
      return 1;
    }
    throw err;
  }
  if (result.status === 'cancelled') return 0;
  const hooksLeft = readInstallations().length > 0 || result.errors.length > 0;

  if (!hooksLeft) {
    try {
      fs.rmSync(installedHookPath(), { force: true });
      ok('Removed the copied hook script.');
    } catch {}
  } else {
    warn('Some hooks could not be removed (see above). The hook script and data folder were kept.');
  }

  step(2, 4, 'Removing the OpenCode plugin');
  let pluginResult;
  try {
    pluginResult = await uninstallPlugin({ yes: opts.yes });
  } catch (err) {
    if (err && err.name === 'UserAbort') {
      fail(err.message);
      return 1;
    }
    fail(`Could not remove the OpenCode plugin: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
  const opencodeLeft =
    pluginResult.status === 'cancelled' ||
    pluginResult.status === 'partial' ||
    (pluginResult.errors?.length ?? 0) > 0;
  const anyLeft = hooksLeft || opencodeLeft;

  step(3, 4, 'Local data');
  const dir = dataDir();
  if (!fs.existsSync(dir)) {
    info(`${dir} does not exist.`);
  } else if (anyLeft) {
    info(`Kept ${dir}.`);
  } else {
    let purge = opts['purge-data'];
    if (!purge && isInteractive()) {
      hint(`${dir} holds the local config/token and the backups of your settings files.`);
      purge = await confirm(`Delete ${dir}?`, false);
    }
    if (purge) {
      purgeDataReport();
    } else {
      info(`Kept ${dir} (backups of your settings are in its "backups" folder).`);
      hint('Delete it later with: npm run uninstall -- --purge-data');
    }
  }

  step(4, 4, 'Remove the app itself');
  hint('Agent Office 3D installs nothing globally. To remove it completely:');
  hint('1. Stop the service if it is running (Ctrl+C in its terminal).');
  hint(`2. Delete this folder: ${ROOT}`);
  hint(process.platform === 'win32' ? `   PowerShell: Remove-Item -Recurse -Force "${ROOT}"` : `   rm -rf "${ROOT}"`);
  log();
  ok(c.bold(anyLeft ? 'Finished with warnings.' : 'Agent Office 3D was removed from Claude Code and OpenCode.'));
  log();
  return anyLeft ? 1 : 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    fail(`Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  },
);
