#!/usr/bin/env node
// npm start: build if needed, start the local service, open the office in the browser.
//
// Own flags:   --no-open           don't open the browser (also: CI or AGENT_OFFICE_NO_OPEN env)
//              --rebuild           force "npm run build" first
// Every other argument (e.g. --port 4318, --verbose) is forwarded to the service.
//
// Keep this file dependency-free and syntax-conservative: it must print a clear
// message on old Node versions instead of crashing.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_NODE = [20, 19, 0];

function nodeTooOld() {
  const cur = process.versions.node.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (cur[i] > MIN_NODE[i]) return false;
    if (cur[i] < MIN_NODE[i]) return true;
  }
  return false;
}

if (nodeTooOld()) {
  console.error(
    `\n  Agent Office 3D needs Node.js ${MIN_NODE.join('.')} or newer (you have ${process.versions.node}).\n` +
      '  Install the current LTS from https://nodejs.org/ and run "npm start" again.\n',
  );
  process.exit(1);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_BUNDLE = path.join(ROOT, 'dist-server', 'server.mjs');
const UI_INDEX = path.join(ROOT, 'dist', 'index.html');

const { configPath, ensureConfig, effectivePort } = await import('./lib/paths.mjs');
const { checkPort, missingDependencies, portBusyMessage, probeAgentOffice } = await import('./lib/preflight.mjs');

const rawArgs = process.argv.slice(2);
const noOpen = rawArgs.includes('--no-open') || Boolean(process.env.CI) || Boolean(process.env.AGENT_OFFICE_NO_OPEN);
const forceBuild = rawArgs.includes('--rebuild');
const forwarded = rawArgs.filter((a) => a !== '--no-open' && a !== '--rebuild');

function flagValue(name) {
  for (let i = 0; i < forwarded.length; i++) {
    if (forwarded[i] === name) return forwarded[i + 1];
    if (forwarded[i].startsWith(`${name}=`)) return forwarded[i].slice(name.length + 1);
  }
  return undefined;
}

let cfg;
try {
  cfg = ensureConfig();
} catch (err) {
  console.error(`\n  Could not read or create ${configPath()}: ${err instanceof Error ? err.message : String(err)}`);
  console.error('  Check that the folder is writable, or set AGENT_OFFICE_HOME to another folder.\n');
  process.exit(1);
}
const portArg = Number(flagValue('--port'));
const port = Number.isInteger(portArg) && portArg > 0 && portArg < 65536 ? portArg : effectivePort(cfg);
const hostArg = flagValue('--host');
const bindHost = hostArg || cfg.host || '127.0.0.1';
// Health checks and the browser always go through loopback unless a specific interface was requested.
const probeHost = !hostArg || hostArg === '0.0.0.0' || hostArg === '::' ? '127.0.0.1' : hostArg.includes(':') ? `[${hostArg}]` : hostArg;
const baseUrl = `http://${probeHost}:${port}`;
const officeUrl = `${baseUrl}/#/office`;

async function health(timeoutMs = 1000) {
  const probe = await probeAgentOffice(baseUrl, timeoutMs);
  return probe.kind === 'agent-office' ? probe.body : null;
}

function indent(text) {
  return text
    .split('\n')
    .map((l) => `  ${l}`)
    .join('\n');
}

/** Run a fixed shell command line (shell:true so npm.cmd resolves on Windows). */
function run(commandLine) {
  return new Promise((resolve) => {
    const child = spawn(commandLine, { cwd: ROOT, stdio: 'inherit', shell: true });
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

function openBrowser(url) {
  if (noOpen) return;
  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd', ['/c', 'start', '""', `"${url}"`], {
        stdio: 'ignore',
        detached: true,
        windowsVerbatimArguments: true,
      });
    } else if (process.platform === 'darwin') {
      child = spawn('open', [url], { stdio: 'ignore', detached: true });
    } else {
      child = spawn('xdg-open', [url], { stdio: 'ignore', detached: true });
    }
    child.on('error', () => {});
    child.unref();
  } catch {
    // Opening the browser is a convenience; the URL is printed anyway.
  }
}

// Everything below runs inside main() so the early exits can set
// process.exitCode and return, letting the event loop drain, instead of
// calling process.exit(): on Windows with Node 24, exiting while the
// port-probe handle is still closing crashes in libuv instead of exiting
// with the intended code (#22).
async function main() {
  // Already running? Just open it.
  const existing = await health();
  if (existing) {
    console.log(`\n  Agent Office 3D v${existing.version} is already running at ${baseUrl}`);
    console.log(`  Office: ${officeUrl}\n`);
    openBrowser(officeUrl);
    return;
  }

  // Something else on our port? Say so clearly instead of building and failing later.
  const portState = await checkPort(port, bindHost);
  if (portState === 'in-use') {
    // Re-check once: an Agent Office service may have just finished starting.
    if (await health(1500)) {
      console.log(`\n  Agent Office 3D is already running at ${baseUrl}\n  Office: ${officeUrl}\n`);
      openBrowser(officeUrl);
      return;
    }
    console.error(`\n${indent(portBusyMessage(port, { configFile: configPath() }))}\n`);
    process.exitCode = 1;
    return;
  }
  if (portState === 'denied') {
    console.error(`\n  Permission denied while binding to ${bindHost}:${port}. Choose another port (see "port" in ${configPath()}).\n`);
    process.exitCode = 1;
    return;
  }

  const needsBuild = forceBuild || !fs.existsSync(UI_INDEX) || !fs.existsSync(SERVER_BUNDLE);
  // The built service only needs "ws" at runtime; building needs the full toolchain.
  const missing = needsBuild ? missingDependencies(ROOT) : missingDependencies(ROOT, ['ws']);
  if (missing.length > 0) {
    console.error(
      `\n  Dependencies are not installed (missing: ${missing.join(', ')}).\n` +
        `  Run "npm install" in ${ROOT}, then "npm start" again (or "npm run setup" for the guided setup).\n`,
    );
    process.exitCode = 1;
    return;
  }

  if (needsBuild) {
    console.log('\n  First run (or missing build): building Agent Office 3D. This takes a moment...\n');
    const code = await run('npm run build');
    if (code !== 0) {
      console.error('\n  Build failed. Fix the errors above, then run "npm start" again.\n');
      process.exitCode = code;
      return;
    }
  }

  const child = spawn(process.execPath, [SERVER_BUNDLE, ...forwarded], { cwd: ROOT, stdio: 'inherit' });
  let exiting = false;
  child.on('error', (err) => {
    console.error(`  Could not start the service: ${err.message}`);
    exiting = true;
    process.exitCode = 1;
  });
  child.on('exit', (code, signal) => {
    exiting = true;
    process.exitCode = code ?? (signal ? 0 : 1);
  });

  const forward = (signal) => {
    // On Windows, Ctrl+C already reaches the child through the shared console;
    // only force-kill if it does not exit on its own.
    if (process.platform !== 'win32') child.kill(signal);
    setTimeout(() => {
      if (!exiting) child.kill('SIGKILL');
    }, 5000).unref();
  };
  process.on('SIGINT', () => forward('SIGINT'));
  process.on('SIGTERM', () => forward('SIGTERM'));

  // Wait for the service, then open the browser.
  const deadline = Date.now() + 20_000;
  let ready = false;
  while (!exiting && Date.now() < deadline) {
    if (await health(800)) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (ready) {
    openBrowser(officeUrl);
  } else if (!exiting) {
    console.error(`  The service did not answer at ${baseUrl}/api/health yet. Open ${officeUrl} manually once it is up.`);
  }
}

await main();
