#!/usr/bin/env node
// Agent Office 3D — guided setup (npm run setup).
//
//   npm run setup -- [--yes] [--scope user|project] [--project <dir>] [--skip-hooks] [--rebuild]
//
// Steps: check Node/npm -> dependencies ("npm install" if missing) -> build -> local config -> detect
// connection selection -> hooks -> bundled skills -> Live credentials -> next steps.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { configPath, effectivePort, ensureConfig } from './lib/paths.mjs';
import { missingDependencies } from './lib/preflight.mjs';
import { SettingsError, writeSettingsAtomic } from './lib/claude-settings.mjs';
import { UserAbort } from './hooks.mjs';
import { configureConnection, configureVoice } from './lib/setup-connections.mjs';
import { installBundledSkills, readBundledSkills } from './lib/bundled-skills.mjs';
import { banner, c, cmd, fail, hint, info, log, ok, step } from './lib/ui.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOTAL = 8;
const MIN_NODE = [20, 19, 0];

function nodeIsSupported(version = process.versions.node) {
  const v = version.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((v[i] || 0) !== MIN_NODE[i]) return (v[i] || 0) > MIN_NODE[i];
  }
  return true;
}

export function parseSetupArgs(argv) {
  if (argv.some((arg) => /^--(?:api-key|secret|key)(?:=|$)/.test(arg))) throw new Error('Use --api-key-env NAME. Never pass a key as a command argument.');
  const { values } = parseArgs({
    args: argv,
    strict: true,
    options: {
      yes: { type: 'boolean', short: 'y', default: false },
      provider: { type: 'string' }, connection: { type: 'string' }, protocol: { type: 'string' },
      'api-name': { type: 'string' }, 'api-base-url': { type: 'string' }, model: { type: 'string' },
      'api-key-env': { type: 'string' }, 'voice-key-env': { type: 'string' }, profile: { type: 'string' },
      'no-app-bridge': { type: 'boolean', default: false },
      scope: { type: 'string' },
      project: { type: 'string' },
      shared: { type: 'boolean', default: false },
      'skip-hooks': { type: 'boolean', default: false },
      rebuild: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.scope !== undefined && values.scope !== 'user' && values.scope !== 'project') {
    throw new Error('Invalid --scope. Use "user" or "project".');
  }
  if (values.project !== undefined && values.scope === undefined) values.scope = 'project';
  if (values.provider && !['claude-code', 'antigravity', 'custom'].includes(values.provider)) throw new Error('Invalid --provider.');
  if (values.connection && !['native', 'api'].includes(values.connection)) throw new Error('Invalid --connection.');
  if (values.protocol && !['anthropic', 'gemini', 'openai'].includes(values.protocol)) throw new Error('Invalid --protocol.');
  return values;
}

const USAGE = `Usage: npm run setup -- [options]
  --provider claude-code|antigravity|custom   agent connection (interactive: arrow menu)
  --connection native|api                  existing harness login or context-chat API
  --scope user|project                     hooks and skills scope; project recommended
  --project <existing-directory>           project folder; may contain spaces
  --protocol anthropic|gemini|openai        protocol for a new API profile
  --api-name <name>                        saved provider name
  --api-base-url <https-url>               API base URL (default for Anthropic/Gemini)
  --model <exact-model-id>                 API model; never guessed
  --api-key-env <VARIABLE_NAME>            read key securely from environment, not arguments
  --profile <saved-profile-id>             reuse a saved encrypted API profile
  --voice-key-env <VARIABLE_NAME>          Google Live key; independent from text provider
  --no-app-bridge                         skip the Antigravity App sidecar (CLI only)
  --yes, -y                               apply explicitly selected connection without prompts
  --shared                                shared Claude project hook settings
  --skip-hooks                            keep selected harness hooks unchanged
  --rebuild                               rebuild even when a build is present
  --help, -h                              show this help

Google Live, Superpowers and Emil are included in the distribution.
API profiles do not log into or launch a coding harness. Native Codex/OpenCode are planned.`;

/**
 * Run a fixed npm command line in the repository. shell:true lets npm.cmd resolve on
 * Windows; the command never contains paths (cwd carries the repo folder, which may
 * contain spaces), so no quoting is involved.
 */
function runNpm(commandLine) {
  return new Promise((resolve) => {
    const child = spawn(commandLine, { cwd: ROOT, stdio: 'inherit', shell: true, windowsHide: true });
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

function runBuild() {
  return runNpm('npm run build');
}

export async function main(argv) {
  let opts;
  try {
    opts = parseSetupArgs(argv);
  } catch {
    fail('Invalid setup arguments. Use --help. API keys must be supplied through a hidden prompt or --api-key-env NAME.');
    log(USAGE);
    return 1;
  }
  if (opts.help) {
    log(USAGE);
    return 0;
  }

  banner('Setup', 'Your AI agents. Your virtual office. Everything stays on this computer.');

  // [1] Node + npm
  step(1, TOTAL, 'Checking Node.js and npm');
  if (!nodeIsSupported()) {
    fail(`Node.js ${process.versions.node} is too old. Agent Office 3D needs Node.js 20.19 or newer.`);
    hint('Download the LTS version from https://nodejs.org and run "npm run setup" again.');
    return 1;
  }
  ok(`Node.js ${process.versions.node}`);
  const npm = spawnSync('npm --version', { shell: true, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (npm.status !== 0) {
    fail('npm was not found on PATH. It ships with Node.js — reinstall Node.js from https://nodejs.org.');
    return 1;
  }
  ok(`npm ${npm.stdout.trim()}`);

  // [2] dependencies
  step(2, TOTAL, 'Checking dependencies');
  const missing = missingDependencies(ROOT);
  if (missing.length === 0) {
    ok('node_modules present.');
  } else {
    info(`Dependencies are not installed yet (missing: ${missing.join(', ')}).`);
    info('Running "npm install" (this can take a few minutes)...');
    const code = await runNpm('npm install');
    const still = missingDependencies(ROOT);
    if (code !== 0 || still.length > 0) {
      fail('"npm install" did not complete (see the output above).');
      hint(`Run ${cmd('npm install')} in ${ROOT} yourself, then ${cmd('npm run setup')} again.`);
      return 1;
    }
    ok('Dependencies installed.');
  }

  // [3] build
  step(3, TOTAL, 'Building the app');
  const built = fs.existsSync(path.join(ROOT, 'dist', 'index.html')) && fs.existsSync(path.join(ROOT, 'dist-server', 'server.mjs'));
  if (built && !opts.rebuild) {
    ok('Build found (use --rebuild to rebuild).');
  } else {
    info('Running "npm run build" (this can take a minute)...');
    const code = await runBuild();
    if (code !== 0) {
      fail('The build failed (see the output above).');
      hint(`Retry with ${cmd('npm run build')}, then ${cmd('npm run setup')}.`);
      hint('If it keeps failing, reinstall dependencies: delete node_modules and run "npm install".');
      return 1;
    }
    ok('Build complete.');
  }

  // [4] config
  step(4, TOTAL, 'Local configuration');
  let cfg;
  try {
    cfg = ensureConfig();
  } catch (err) {
    fail(`Could not create ${configPath()}: ${err instanceof Error ? err.message : String(err)}`);
    hint('Check that your home folder is writable, or set AGENT_OFFICE_HOME to another folder.');
    return 1;
  }
  ok(`Config: ${configPath()}`);
  hint(`Port ${effectivePort(cfg)} on 127.0.0.1. A private random token protects it (never printed).`);

  // [5] Built-in and saved connections
  step(5, TOTAL, 'Agent connections');
  let connection;
  try { connection = await configureConnection(opts); }
  catch (err) {
    if (err instanceof UserAbort || err instanceof SettingsError) fail(err.message);
    else fail(err instanceof Error ? err.message : 'Connection setup failed.');
    hint('Existing credentials were not printed. Fix the reported input or conflict and run setup again.');
    return 1;
  }

  // [6] Skills ship with the repository; install discovery and role routing locally.
  step(6, TOTAL, 'Bundled Superpowers and Emil skills');
  try {
    const bundle = readBundledSkills();
    ok(`${bundle.skills.length} Markdown skills included, with pinned sources and licenses.`);
    if (connection && !connection.cancelled) {
      const result = installBundledSkills(connection);
      ok(`Skills ready: ${result.skills}; files written: ${result.filesWritten}.`);
      writeSettingsAtomic(configPath(), { ...cfg, connection });
    } else info('No project connection selected; bundled skill sources remain available in the clone.');
  } catch (err) { fail(err instanceof Error ? err.message : 'Skill installation failed.'); return 1; }

  // [7] The Live engine is built in; only its credential may be configured later.
  step(7, TOTAL, 'Google Live voice engine');
  try { await configureVoice(opts); }
  catch (err) { fail(err instanceof Error ? err.message : 'Voice credential setup failed.'); return 1; }

  // [8] Next steps
  step(8, TOTAL, 'Next steps');
  log(`  ${c.bold('1.')} Start the office: ${cmd('npm start')}`);
  log(`     Open ${c.brand(`http://127.0.0.1:${effectivePort(cfg)}/#/office`)}`);
  if (connection?.mode === 'native' && !connection.cancelled) {
    log(`  ${c.bold('2.')} Open a NEW ${connection.provider === 'claude-code' ? 'Claude Code' : 'Antigravity App/CLI'} session in the selected project.`);
    hint('Authenticate in the official client if needed. Setup does not replace or copy a login.');
  } else if (connection?.mode === 'api') log(`  ${c.bold('2.')} API profile saved for context-based text questions. Connect a working harness session to monitor agents.`);
  else log(`  ${c.bold('2.')} Run setup again to connect an agent, or explore Demo in the office.`);
  log(`  ${c.bold('3.')} Voice: Settings → Google Live. Skill routing is available to the selected harness.`);
  log();
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  () => { fail('Setup failed unexpectedly. No credentials were printed. Run again after checking file permissions.'); process.exitCode = 1; },
);
