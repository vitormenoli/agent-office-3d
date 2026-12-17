#!/usr/bin/env node
// Agent Office 3D — link a project's real Claude Code subagents to fixed office characters.
//
//   npm run crew:import -- --project <dir> [--looks a,b,c] [--sign "TEXT"] [--dry-run]
//   npm run crew:import -- --sign "TEXT"
//
// Only READS <project>/.claude/agents/*.md. Writes ~/.agent-office-3d/crew.json
// (or $AGENT_OFFICE_HOME/crew.json), keeping entries imported from other projects.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { crewPath } from './lib/paths.mjs';

/** Same list as CREW_LOOKS in shared/crew.ts (checked by tests/crew.test.ts). */
export const LOOKS = ['strategist', 'warrior', 'scholar', 'brawler', 'chief', 'smith'];

const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** First two sentences of the definition's description: the technical role, shown as written. */
function roleOf(frontmatter) {
  const desc = /^description:\s*["']?(.+?)["']?\s*$/m.exec(frontmatter)?.[1]?.trim();
  if (!desc) return undefined;
  const lead = /^(.+?[.!?](?:\s+.+?[.!?])?)(?:\s|$)/u.exec(desc)?.[1] ?? desc;
  return [...lead].slice(0, 200).join('');
}

/** Agent type, display name and technical role from one agent definition. Null without a frontmatter name. */
export function readAgent(markdown) {
  const fm = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(markdown);
  const type = fm && /^name:\s*["']?([^"'\r\n]+?)["']?\s*$/m.exec(fm[1])?.[1];
  if (!type) return null;
  // "You are X, ..." gives the properly spelled name, trusted only if it matches the type.
  const intro = /(?:You are|Você é)\s+([^,.\r\n]{1,40})/u.exec(fm[2])?.[1]?.trim();
  const name = intro && slug(intro) === slug(type) ? intro : type.split(/[-_]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return { type, name, role: roleOf(fm[1]) };
}

export function readProjectAgents(projectDir) {
  const dir = path.join(projectDir, '.claude', 'agents');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => readAgent(fs.readFileSync(path.join(dir, f), 'utf8')))
    .filter(Boolean);
}

/**
 * Merge agents into a crew file object. Existing choices (name, look, color, title) win unless
 * `looks` is given; the technical role always follows the agent definition.
 */
export function mergeCrew(current, found, { looks, sign } = {}) {
  const agents = { ...current?.agents };
  found.forEach(({ type, name, role }, i) => {
    const old = Object.hasOwn(agents, type) ? agents[type] : undefined;
    const used = new Set(Object.values(agents).map((m) => m.look));
    const look = looks?.[i] ?? old?.look ?? LOOKS.find((l) => !used.has(l)) ?? LOOKS[i % LOOKS.length];
    agents[type] = { name, ...old, look, ...(role ? { role } : {}) };
  });
  return { version: 1, ...current, ...(sign ? { sign } : {}), agents };
}

function main() {
  const { values } = parseArgs({
    options: {
      project: { type: 'string' },
      looks: { type: 'string' },
      sign: { type: 'string' },
      only: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help || (!values.project && !values.sign)) {
    console.log(`Usage: npm run crew:import -- --project <dir> [--only a,b] [--looks a,b,c] [--sign "TEXT"] [--dry-run]

  --project   Project whose .claude/agents/*.md are read (never modified)
  --only      Import only these agent types (e.g. leave out a main-session identity)
  --looks     Designs in alphabetical order of the imported agent files: ${LOOKS.join(', ')}
  --sign      Text of the office sign (max 40 characters)
  --dry-run   Print the result without writing it`);
    return;
  }
  const looks = values.looks?.split(',').map((s) => s.trim());
  const bad = looks?.find((l) => !LOOKS.includes(l));
  if (bad !== undefined) throw new Error(`Unknown look "${bad}". Available: ${LOOKS.join(', ')}`);

  const file = crewPath();
  let current;
  if (fs.existsSync(file)) {
    try {
      current = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Error(`${file} is not valid JSON. Fix or delete it first.`);
    }
  }
  const only = values.only?.split(',').map((s) => s.trim()).filter(Boolean);
  const all = values.project ? readProjectAgents(path.resolve(values.project)) : [];
  const found = only ? all.filter((a) => only.includes(a.type)) : all;
  const missing = only?.filter((type) => !all.some((a) => a.type === type)) ?? [];
  if (missing.length > 0) throw new Error(`No agent definition for: ${missing.join(', ')}`);
  if (values.project && found.length === 0) throw new Error('No agent definitions found in .claude/agents.');
  const crew = mergeCrew(current, found, { looks, sign: values.sign?.trim() });
  for (const [type, m] of Object.entries(crew.agents)) console.log(`  ${type} -> ${m.name} (${m.look})`);
  console.log(`  sign: ${crew.sign ?? '(default)'}`);
  if (values['dry-run']) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(crew, null, 2) + '\n');
  fs.renameSync(tmp, file);
  console.log(`Saved ${file}. Restart Agent Office 3D to apply.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(`crew:import failed: ${err.message}`);
    process.exit(1);
  }
}
