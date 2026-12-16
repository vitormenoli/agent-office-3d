import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { claudeConfigDir } from './paths.mjs';
import { backupFile } from './claude-settings.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = '.agent-office-owned.json';
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
function filesUnder(root, prefix = '') {
  const result = [];
  for (const entry of fs.readdirSync(path.join(root, prefix), { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('Skill bundle contains a symbolic link.');
    const name = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...filesUnder(root, name));
    else if (entry.isFile()) result.push(name);
  }
  return result.sort();
}
function noLinks(target) {
  let current = path.resolve(target);
  for (;;) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error(`Refusing to modify skills through a symbolic link: ${current}`);
    const parent = path.dirname(current); if (parent === current) break; current = parent;
  }
}
function inside(root, relative) {
  const result = path.resolve(root, relative);
  const rel = path.relative(root, result);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Invalid bundled skill path.');
  return result;
}
function atomicText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  try { fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); }
  finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}

/** Local, pinned sources only. Setup never downloads or executes third-party skill code. */
export function readBundledSkills(repo = ROOT) {
  const root = path.join(repo, 'skills');
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'bundled.json'), 'utf8'));
  if (catalog.version !== 1 || !Array.isArray(catalog.packages)) throw new Error('Invalid bundled skills catalog.');
  const skills = [{ name: 'agent-office-orchestration', directory: path.join(root, 'agent-office-orchestration'), package: 'agent-office', revision: '1', license: path.join(repo, 'LICENSE') }];
  for (const pkg of catalog.packages) {
    if (!/^[a-f0-9]{40}$/.test(pkg.revision) || pkg.license !== 'MIT') throw new Error('Invalid skill source revision or license.');
    for (const [relative, digest] of Object.entries(pkg.files)) {
      const file = inside(root, relative); noLinks(file);
      if (sha(fs.readFileSync(file)) !== digest) throw new Error(`Bundled skill integrity check failed: ${relative}`);
    }
    for (const name of pkg.skills) {
      if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Invalid bundled skill name.');
      skills.push({ name, directory: inside(root, `${pkg.directory}/skills/${name}`), package: pkg.id, revision: pkg.revision, license: inside(root, `${pkg.directory}/LICENSE`) });
    }
  }
  const names = new Set();
  for (const skill of skills) {
    if (names.has(skill.name)) throw new Error(`Duplicate bundled skill: ${skill.name}`); names.add(skill.name);
    if (!fs.existsSync(path.join(skill.directory, 'SKILL.md'))) throw new Error(`Missing SKILL.md: ${skill.name}`);
  }
  return { catalog, skills };
}

export function skillLocations({ provider, scope, project, home = os.homedir() }) {
  if (!['claude-code', 'antigravity', 'custom'].includes(provider) || !['user', 'project'].includes(scope)) throw new Error('Invalid skills provider or scope.');
  if (scope === 'project' && (!project || !fs.statSync(project).isDirectory())) throw new Error('Choose an existing project folder for skills.');
  const base = scope === 'project' ? path.resolve(project) : path.resolve(home);
  const claudeBase = scope === 'user' && process.env.CLAUDE_CONFIG_DIR?.trim() ? claudeConfigDir() : path.join(base, '.claude');
  const locations = provider === 'claude-code'
    ? [{ skills: path.join(claudeBase, 'skills'), rule: path.join(claudeBase, 'rules', 'agent-office.md'), antigravity: false }]
    : scope === 'project'
      ? [{ skills: path.join(base, '.agents', 'skills'), rule: path.join(base, '.agents', 'rules', 'agent-office.md'), antigravity: true }]
      : [{ skills: path.join(base, '.gemini', 'config', 'skills'), rule: path.join(base, '.gemini', 'config', 'rules', 'agent-office.md'), antigravity: true }];
  return locations;
}

/** Preflight every managed target before writing; preserve foreign or user-modified skills. */
export function installBundledSkills(options, repo = ROOT) {
  const { skills } = readBundledSkills(repo);
  const locations = skillLocations(options);
  const writes = []; let unchanged = 0;
  for (const location of locations) {
    noLinks(location.skills); noLinks(location.rule);
    for (const skill of skills) {
      const target = inside(location.skills, skill.name); noLinks(target);
      const marker = path.join(target, OWNER);
      let previous;
      if (fs.existsSync(target)) {
        if (!fs.existsSync(marker)) throw new Error(`Skill already exists and is not managed by Agent Office: ${target}`);
        previous = JSON.parse(fs.readFileSync(marker, 'utf8'));
        if (previous.owner !== 'agent-office-3d' || previous.package !== skill.package) throw new Error(`Foreign skill ownership: ${target}`);
        for (const [relative, digest] of Object.entries(previous.files)) {
          const file = inside(target, relative); noLinks(file);
          if (!fs.existsSync(file) || sha(fs.readFileSync(file)) !== digest) throw new Error(`Skill was modified locally; preserved without overwriting: ${file}`);
        }
      }
      const source = filesUnder(skill.directory);
      const contents = Object.fromEntries(source.map((relative) => [relative, fs.readFileSync(path.join(skill.directory, relative))]));
      contents['AGENT-OFFICE-LICENSE'] = fs.readFileSync(skill.license);
      const hashes = Object.fromEntries(Object.entries(contents).map(([name, value]) => [name, sha(value)]));
      for (const [relative, data] of Object.entries(contents)) {
        const file = inside(target, relative); noLinks(file);
        if (fs.existsSync(file) && sha(fs.readFileSync(file)) === hashes[relative]) { unchanged++; continue; }
        if (fs.existsSync(file) && !previous?.files[relative]) throw new Error(`Unmanaged file would be overwritten: ${file}`);
        writes.push({ file, data });
      }
      const metadata = JSON.stringify({ owner: 'agent-office-3d', package: skill.package, revision: skill.revision, files: hashes }, null, 2) + '\n';
      if (!fs.existsSync(marker) || fs.readFileSync(marker, 'utf8') !== metadata) writes.push({ file: marker, data: metadata });
    }
    const header = location.antigravity ? '---\ntrigger: always_on\n---\n\n' : '';
    const rule = `${header}<!-- agent-office-managed-rule:v1 -->\n# Agent Office skill defaults\n\nWhen coordinating a project or agent team, use the installed agent-office-orchestration skill and the bundled Superpowers workflow automatically. For front-end/design work use emil-design-eng; for visual QA use the relevant Emil review skills. Back-end, copywriting and monitoring tasks do not load visual skill bodies unless relevant. Read the Markdown skills for the current phase rather than copying all their bodies into every prompt. Existing user decisions and authorization take precedence.\n`;
    const marker = `${location.rule}.agent-office.json`; noLinks(marker);
    if (fs.existsSync(location.rule)) {
      if (!fs.existsSync(marker) || JSON.parse(fs.readFileSync(marker, 'utf8')).sha256 !== sha(fs.readFileSync(location.rule))) throw new Error(`Rule exists or was edited locally; preserved: ${location.rule}`);
    }
    if (!fs.existsSync(location.rule) || fs.readFileSync(location.rule, 'utf8') !== rule) {
      writes.push({ file: location.rule, data: rule }, { file: marker, data: JSON.stringify({ owner: 'agent-office-3d', sha256: sha(rule) }) + '\n' });
    }
  }
  if (!options.dryRun) for (const { file, data } of writes) {
    if (fs.existsSync(file)) backupFile(file);
    atomicText(file, data);
  }
  return { skills: skills.length, filesWritten: options.dryRun ? 0 : writes.length, plannedWrites: writes.length, unchanged, locations: locations.map((l) => l.skills) };
}
