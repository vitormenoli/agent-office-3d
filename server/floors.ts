/**
 * Floors by folder: the optional `companies` list in config.json. Each company is a floor of
 * the office; a session lands on the floor whose folder holds its working directory. Only the
 * company name reaches the browser; folders stay in the service.
 */
import path from 'node:path';
import { MAX_FLOORS, MAX_FLOOR_NAME, isFloorName } from '../shared/protocol.ts';

export interface Company {
  name: string;
  /** Absolute folders as written in config.json (`~/` expanded). */
  paths: string[];
}

/**
 * Reads config.json `companies`: `[{ "name": "Acme", "path": "/work/acme" }]`, or `paths` for
 * several folders. Entries it cannot use are dropped and listed in `problems`, never guessed.
 */
export function parseCompanies(raw: unknown, home: string): { companies: Company[]; problems: string[] } {
  const problems: string[] = [];
  if (raw === undefined) return { companies: [], problems };
  if (!Array.isArray(raw)) return { companies: [], problems: ['"companies" must be a list; floors are off'] };

  const companies: Company[] = [];
  let overflow = false;
  raw.forEach((entry: unknown, i) => {
    const at = `companies[${i}]`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return problems.push(`${at} is not an object`);
    const { name: rawName, path: one, paths: many } = entry as { name?: unknown; path?: unknown; paths?: unknown };
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (!name) return problems.push(`${at} has no "name"`);
    if (!isFloorName(name)) return problems.push(`${at} "name" is longer than ${MAX_FLOOR_NAME} characters`);
    if (companies.some((c) => c.name === name)) return problems.push(`${at} repeats the name "${name}"`);

    const paths: string[] = [];
    const given = [...(one === undefined ? [] : [one]), ...(Array.isArray(many) ? many : many === undefined ? [] : [many])];
    for (const p of given) {
      const full = typeof p === 'string' && /^~[\\/]/.test(p) ? `${home.replace(/[\\/]+$/, '')}/${p.slice(2)}` : p;
      if (typeof full !== 'string' || !(path.posix.isAbsolute(full) || path.win32.isAbsolute(full))) {
        problems.push(`${at} ("${name}"): ${JSON.stringify(p)} is not an absolute folder`);
        continue;
      }
      paths.push(full);
    }
    if (paths.length === 0) return problems.push(`${at} ("${name}") has no usable folder; it was left out`);
    if (companies.length === MAX_FLOORS) return (overflow = true);
    companies.push({ name, paths });
  });
  if (overflow) problems.push(`more than ${MAX_FLOORS} companies; the rest were left out`);
  return { companies, problems };
}

/**
 * Floor of a working directory: the company with the most specific folder that holds it, or
 * undefined. Accents are compared in NFC (macOS may report NFD) and `\` as `/`; Windows paths
 * ignore case.
 */
export function companyMatcher(companies: Company[], ignoreCase = process.platform === 'win32'): (dir: string) => string | undefined {
  const norm = (p: string) => {
    const s = path.posix.normalize(p.normalize('NFC').replace(/\\/g, '/')).replace(/\/+$/, '');
    return ignoreCase ? s.toLowerCase() : s;
  };
  const roots = companies
    .flatMap((c) => c.paths.map((p) => ({ name: c.name, root: norm(p) })))
    .sort((a, b) => b.root.length - a.root.length);
  return (dir) => {
    const d = norm(dir);
    return roots.find(({ root }) => d === root || d.startsWith(`${root}/`))?.name;
  };
}
