import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOKS, mergeCrew, readAgent, readProjectAgents } from '../scripts/crew.mjs';
import { parseServerMessage } from '../src/data/validate.ts';
import { startServer } from '../server/app.ts';
import { brandingOf, CREW_LOOKS, parseBranding, parseCrew } from '../shared/crew.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { AGENT_COLORS, type NormalizedEvent, type ServerMessage } from '../shared/protocol.ts';
import { makeTempDir } from './helpers/tmp.ts';
import { connectWs } from './helpers/ws.ts';

const T0 = 1_700_000_000_000;
const start = (agentId: string, agentType: string | undefined, sessionId = 's1'): NormalizedEvent => ({
  provider: 'claude-code', kind: 'subagent.start', ts: T0, sessionId, agentId, agentType,
});

describe('crew identities in the engine', () => {
  const crew = parseCrew({ sign: 'TEST CREW', agents: { 'map-maker': { name: 'Mapper', look: 'strategist' }, forge: { look: 'smith', color: '#123456' } } })!;

  it('binds name, color and design to the real agent type, in any session', () => {
    const e = new OfficeEngine({ crew: crew.agents }, () => T0);
    e.ingest(start('a1', 'map-maker'));
    e.ingest(start('a2', 'map-maker', 's2'));
    for (const key of ['claude-code:s1:a1', 'claude-code:s2:a2']) {
      expect(e.getAgent(key)).toMatchObject({ name: 'Mapper', look: 'strategist', color: '#B39DFF', role: 'map-maker' });
    }
  });

  it('keeps generated identities for unknown types, odd names and main agents', () => {
    const e = new OfficeEngine({ crew: crew.agents }, () => T0);
    for (const [i, type] of ['Explore', 'constructor', undefined].entries()) {
      e.ingest(start(`b${i}`, type));
      const a = e.getAgent(`claude-code:s1:b${i}`)!;
      expect(a.look).toBeUndefined();
      expect(AGENT_COLORS).toContain(a.color);
    }
    expect(e.getAgent('claude-code:s1')!.look).toBeUndefined();
  });
});

describe('crew file validation', () => {
  it('drops invalid fields and rejects non-objects', () => {
    expect(parseCrew([])).toBeNull();
    const c = parseCrew({ sign: ` A\n${'x'.repeat(100)}`, agents: { a: { look: 'nope', color: 'red', name: 3 }, b: null } })!;
    expect(c.sign).toHaveLength(40);
    expect([...c.agents]).toEqual([['a', { name: undefined, look: undefined, color: undefined }]]);
    expect(parseBranding({ sign: 'X', colors: ['#112233', 'bad'] })).toEqual({ sign: 'X', colors: ['#112233'] });
  });
});

describe('crew importer', () => {
  it('offers the same designs as the app', () => expect(LOOKS).toEqual([...CREW_LOOKS]));

  it('uses the spelled name only when it matches the type', () => {
    expect(readAgent('---\nname: joao-silva\n---\nVocê é João Silva, pesquisador.')).toEqual({ type: 'joao-silva', name: 'João Silva' });
    expect(readAgent('---\r\nname: code-reviewer\r\n---\r\nYou are a senior reviewer.')).toEqual({ type: 'code-reviewer', name: 'Code Reviewer' });
    expect(readAgent('no frontmatter')).toBeNull();
  });

  it('takes the technical role from the definition and keeps it in sync', () => {
    const md = '---\nname: stoico\ndescription: Guardião de qualidade. Use para revisar todo diff. Não escreve em arquivo algum.\n---\n';
    const found = [readAgent(md)!];
    expect(found[0].role).toBe('Guardião de qualidade. Use para revisar todo diff.');
    const merged = mergeCrew({ agents: { stoico: { name: 'Stoico', look: 'chief', title: 'Revisão', role: 'antigo' } } }, found);
    expect(merged.agents.stoico).toEqual({ name: 'Stoico', look: 'chief', title: 'Revisão', role: 'Guardião de qualidade. Use para revisar todo diff.' });
  });

  it('only reads the project and keeps previous choices', () => {
    const { dir, cleanup } = makeTempDir();
    const agents = path.join(dir, '.claude', 'agents');
    fs.mkdirSync(agents, { recursive: true });
    const file = path.join(agents, 'one.md');
    fs.writeFileSync(file, '---\nname: one\n---\n');
    const before = fs.statSync(file).mtimeMs;
    const found = readProjectAgents(dir);
    const crew = mergeCrew({ agents: { other: { name: 'Other', look: 'strategist' }, one: { name: 'Custom', look: 'chief' } } }, found, { sign: 'S' });
    expect(crew).toMatchObject({ sign: 'S', agents: { other: { look: 'strategist' }, one: { name: 'Custom', look: 'chief' } } });
    expect(mergeCrew(undefined, found, { looks: ['smith'] }).agents.one).toEqual({ name: 'One', look: 'smith' });
    expect(fs.readdirSync(agents)).toEqual(['one.md']);
    expect(fs.statSync(file).mtimeMs).toBe(before);
    cleanup();
  });
});

describe('crew over the wire', () => {
  it('sends the sign in hello and the browser accepts it', async () => {
    const crew = parseCrew({ sign: 'TEST CREW', agents: { forge: { look: 'smith' } } });
    const server = await startServer({ port: 0, token: 'a'.repeat(48), staticDir: null, quiet: true, crew });
    try {
      const client = await connectWs(`ws://127.0.0.1:${server.port}/ws`);
      const raw = await client.waitFor((m) => m.type === 'hello');
      client.close();
      const hello = parseServerMessage(raw) as Extract<ServerMessage, { type: 'hello' }>;
      expect(hello.branding).toEqual(brandingOf(crew));
      expect(hello.branding?.sign).toBe('TEST CREW');
    } finally {
      await server.close();
    }
  });
});
