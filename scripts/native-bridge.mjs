// Install the App-managed local connector, preserving existing settings and backup.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupFile, writeSettingsAtomic } from './lib/claude-settings.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function installNativeBridge({ home = os.homedir(), repo = ROOT } = {}) {
  const dir = path.join(home, '.gemini', 'config');
  const target = path.join(dir, 'sidecars', 'agent-office-native');
  const settingsFile = path.join(dir, 'config.json');
  const settings = fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8').replace(/^\uFEFF/, '')) : {};
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) || settings.sidecars && (typeof settings.sidecars !== 'object' || Array.isArray(settings.sidecars))) throw new Error('Invalid Antigravity sidecar settings.');
  const marker = path.join(target, 'agent-office-owned');
  if ((settings.sidecars?.['agent-office-native'] || fs.existsSync(target)) && !fs.existsSync(marker)) throw new Error('The sidecar name is already in use by another integration.');
  if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) throw new Error('Refusing to overwrite a linked sidecar.');
  const source = fs.readFileSync(path.join(repo, 'integrations/google/native-bridge.mjs'));
  const spec = JSON.stringify({ command: process.execPath, args: [path.join(target, 'bridge.mjs')], restart_policy: 'always', display_name: 'Agent Office · native conversations', description: 'Connect native isolated side questions and explicit task delivery to the local office.' }, null, 2);
  fs.mkdirSync(target, { recursive: true });
  for (const [file, data] of [[path.join(target, 'bridge.mjs'), source], [path.join(target, 'sidecar.json'), spec], [marker, 'Agent Office 3D native conversation connector\n']]) {
    if (fs.existsSync(file) && fs.readFileSync(file).equals(Buffer.from(data))) continue;
    if (fs.existsSync(file)) backupFile(file);
    const temp = `${file}.${process.pid}.tmp`; fs.writeFileSync(temp, data); fs.renameSync(temp, file);
  }
  const next = structuredClone(settings); next.sidecars ??= {};
  next.sidecars['agent-office-native'] = { ...next.sidecars['agent-office-native'], enabled: true };
  if (JSON.stringify(next) !== JSON.stringify(settings)) { backupFile(settingsFile); writeSettingsAtomic(settingsFile, next); }
  return { installed: true, settingsFile };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { installNativeBridge(); console.log('Native App connector installed. Antigravity manages its start and restart.'); }
  catch (e) { console.error(e instanceof Error ? e.message : 'Native connector installation failed.'); process.exitCode = 1; }
}
