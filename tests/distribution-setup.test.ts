import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProviderStore } from '../server/providers/store.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { createChatRegistry } from '../server/chat/index.ts';
import { requestApi } from '../server/providers/api.ts';
import { installBundledSkills, readBundledSkills } from '../scripts/lib/bundled-skills.mjs';
import { configureConnection, configureVoice, secretFromEnv } from '../scripts/lib/setup-connections.mjs';
import { installNativeBridge } from '../scripts/native-bridge.mjs';
import * as terminalUi from '../scripts/lib/ui.mjs';
import { installGoogleHooks } from '../scripts/google-hooks.mjs';
import { hasReadOnlyGate } from '../server/chat/antigravity-acp.ts';

const roots: string[] = [];
function temp() { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'office distribution (')); roots.push(root); return root; }
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
function ui() { return { ...terminalUi, isInteractive: () => false, info: vi.fn(), hint: vi.fn(), ok: vi.fn(), confirm: vi.fn(), choose: vi.fn(), ask: vi.fn(), askSecret: vi.fn() }; }

describe('Distribution API protocols', () => {
  it('saves Anthropic encrypted and uses the Messages API without exporting private reasoning', async () => {
    const root = temp(); const store = new ProviderStore(root);
    store.update({ action: 'save', profile: { name: 'Claude API', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'test-model', keys: [{ name: 'Main', secret: 'PRIVATE-ANTHROPIC-TEST-KEY' }] } });
    const profile = store.read().profiles[0];
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ content: [{ type: 'thinking', thinking: 'private reasoning' }, { type: 'text', text: 'Resposta ' }, { type: 'text', text: 'correta.' }] })));
    const result = await requestApi(profile, 'Pergunta.', new AbortController().signal, store, fetchFn);
    expect(result).toBe('Resposta correta.');
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe('PRIVATE-ANTHROPIC-TEST-KEY');
    expect(init.headers.authorization).toBeUndefined(); expect(init.headers['anthropic-version']).toBeTruthy();
    expect(JSON.parse(init.body)).toMatchObject({ model: 'test-model', messages: [{ role: 'user', content: 'Pergunta.' }] });
    expect(JSON.stringify(store.publicSettings())).not.toContain('PRIVATE-ANTHROPIC');
    expect(fs.readFileSync(path.join(root, 'providers.enc.json'), 'utf8')).not.toContain('PRIVATE-ANTHROPIC');
  });
  it('does not exhaust or rotate an Anthropic key after rate limiting', async () => {
    const store = new ProviderStore(temp());
    store.update({ action: 'save', profile: { name: 'Claude', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'model', keys: [{ name: 'one', secret: 'first' }, { name: 'two', secret: 'second' }] } });
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { type: 'rate_limit_error' } }), { status: 429 }));
    await expect(requestApi(store.read().profiles[0], 'Hi', new AbortController().signal, store, fetchFn)).rejects.toThrow('provider_http_429');
    expect(fetchFn).toHaveBeenCalledOnce(); expect(store.read().profiles[0].keys.every((k) => !k.exhausted)).toBe(true);
  });
});

describe('Bundled Markdown skills', () => {
  it('includes pinned Superpowers and Emil and installs discoverable skills idempotently', () => {
    const project = temp(); const bundle = readBundledSkills();
    expect(bundle.catalog.packages.map((p: { id: string }) => p.id)).toEqual(['superpowers', 'emil']);
    const first = installBundledSkills({ provider: 'antigravity', scope: 'project', project });
    expect(first.skills).toBeGreaterThan(30);
    for (const name of ['agent-office-orchestration', 'using-superpowers', 'writing-plans', 'emil-design-eng', 'apple-design']) expect(fs.existsSync(path.join(project, '.agents/skills', name, 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(project, '.agents/skills/emil-design-eng/AGENT-OFFICE-LICENSE'))).toBe(true);
    const second = installBundledSkills({ provider: 'antigravity', scope: 'project', project });
    expect(second.filesWritten).toBe(0);
    expect(fs.readFileSync(path.join(project, '.agents/rules/agent-office.md'), 'utf8')).toContain('trigger: always_on');
  });
  it('detects foreign skills before writing any new skill', () => {
    const project = temp(); const foreign = path.join(project, '.claude/skills/emil-design-eng');
    fs.mkdirSync(foreign, { recursive: true }); fs.writeFileSync(path.join(foreign, 'SKILL.md'), 'my own skill');
    expect(() => installBundledSkills({ provider: 'claude-code', scope: 'project', project })).toThrow('not managed');
    expect(fs.existsSync(path.join(project, '.claude/skills/agent-office-orchestration'))).toBe(false);
    expect(fs.readFileSync(path.join(foreign, 'SKILL.md'), 'utf8')).toBe('my own skill');
  });
  it('preserves a user edit on reinstall and keeps global Antigravity skills in its native shared directory', () => {
    const home = temp();
    installBundledSkills({ provider: 'antigravity', scope: 'user', home });
    const file = path.join(home, '.gemini/config/skills/emil-design-eng/SKILL.md');
    fs.appendFileSync(file, '\nUser customization.');
    expect(() => installBundledSkills({ provider: 'antigravity', scope: 'user', home })).toThrow('modified locally');
    expect(fs.readFileSync(file, 'utf8')).toContain('User customization.');
  });
});

describe('Setup choices and credentials', () => {
  it('supports the native CLI read-only gate with project hooks and no global hook installation', () => {
    const project = temp(); const home = temp(); const data = temp(); vi.stubEnv('AGENT_OFFICE_HOME', data);
    installGoogleHooks({ provider: 'antigravity', scope: 'project', project, yes: true }, 'install', { home });
    expect(fs.existsSync(path.join(home, '.gemini/config/hooks.json'))).toBe(false);
    expect(hasReadOnlyGate(project, home)).toBe(true);
    expect(hasReadOnlyGate(undefined, home)).toBe(false);
  });
  it('routes an explicit Antigravity selection to its own hooks and App bridge, not Claude hooks', async () => {
    vi.stubEnv('AGENT_OFFICE_SKIP_ANTIGRAVITY_CHECK', '1');
    const project = temp(); const installGoogle = vi.fn(); const installClaude = vi.fn(); const bridge = vi.fn();
    const result = await configureConnection({ provider: 'antigravity', connection: 'native', scope: 'project', project, yes: true }, { ui: ui(), store: new ProviderStore(temp()), installGoogleHooks: installGoogle, installHooks: installClaude, installNativeBridge: bridge, validateSkills: vi.fn() });
    expect(result).toMatchObject({ provider: 'antigravity', mode: 'native', hookStatus: 'installed' });
    expect(installGoogle).toHaveBeenCalledWith(expect.objectContaining({ provider: 'antigravity', project, yes: true }), 'install', undefined);
    expect(bridge).toHaveBeenCalledOnce(); expect(installClaude).not.toHaveBeenCalled();
  });
  it('does not install a harness for an unattended setup without a provider selection', async () => {
    const installClaude = vi.fn(); const result = await configureConnection({ yes: true }, { ui: ui(), installHooks: installClaude });
    expect(result).toBeNull(); expect(installClaude).not.toHaveBeenCalled();
  });
  it('reuses saved API settings and configures Live independently of the text profile', async () => {
    const store = new ProviderStore(temp()); const project = temp(); const terminal = ui();
    const selected = await configureConnection({ provider: 'custom', connection: 'api', protocol: 'anthropic', scope: 'project', project, yes: true, 'api-name': 'Minha API', model: 'test-model', 'api-key-env': 'OFFICE_TEST_KEY' }, { ui: terminal, store, env: { OFFICE_TEST_KEY: 'PRIVATE-TEST-KEY' }, validateSkills: vi.fn() });
    if (!selected || !('profileId' in selected)) throw new Error('Expected API profile selection.');
    expect(store.read().chatMode).toBe('api'); expect(store.read().activeId).toBe(selected?.profileId);
    const again = await configureConnection({ provider: 'custom', connection: 'api', scope: 'project', project, yes: true, profile: selected?.profileId }, { ui: terminal, store, validateSkills: vi.fn() });
    expect(again && 'profileId' in again ? again.profileId : undefined).toBe(selected.profileId); expect(store.read().profiles).toHaveLength(1);
    await configureConnection({ provider: 'custom', connection: 'api', protocol: 'anthropic', scope: 'project', project, yes: true, 'api-name': 'Minha API', model: 'test-model', 'api-key-env': 'OFFICE_TEST_KEY' }, { ui: terminal, store, env: { OFFICE_TEST_KEY: 'PRIVATE-TEST-KEY' }, validateSkills: vi.fn() });
    expect(store.read().profiles).toHaveLength(1);
    await configureVoice({ 'voice-key-env': 'OFFICE_VOICE_KEY' }, { ui: terminal, store, env: { OFFICE_VOICE_KEY: 'PRIVATE-GOOGLE-KEY' } });
    expect(store.read().activeId).toBe(selected?.profileId);
    expect(store.read().live).toMatchObject({ model: 'gemini-4-live', conversationMode: 'agent' });
    expect(store.read().live?.profileId).not.toBe(selected?.profileId);
    await configureVoice({ 'voice-key-env': 'OFFICE_VOICE_KEY' }, { ui: terminal, store, env: { OFFICE_VOICE_KEY: 'PRIVATE-GOOGLE-KEY' } });
    expect(store.read().profiles).toHaveLength(2);
    await configureConnection({ provider: 'claude-code', connection: 'native', scope: 'project', project, yes: true, 'skip-hooks': true }, { ui: terminal, store, validateSkills: vi.fn(), detectClaude: () => ({ found: false }) });
    expect(store.read().activeId).toBeNull(); expect(store.read().chatMode).toBe('native'); expect(store.read().profiles).toHaveLength(2);
    expect(store.read().live?.profileId).toBeTruthy();
    expect(JSON.stringify(terminal.ok.mock.calls)).not.toContain('PRIVATE');
    expect(() => secretFromEnv('not a variable')).toThrow();
  });
  it('preserves foreign sidecars and refuses an occupied namespace', () => {
    const home = temp(); vi.stubEnv('AGENT_OFFICE_HOME', path.join(home, 'office-data'));
    const config = path.join(home, '.gemini/config/config.json'); fs.mkdirSync(path.dirname(config), { recursive: true });
    fs.writeFileSync(config, JSON.stringify({ sidecars: { foreign: { enabled: true } }, preference: 'keep' }));
    installNativeBridge({ home }); installNativeBridge({ home });
    expect(JSON.parse(fs.readFileSync(config, 'utf8'))).toMatchObject({ preference: 'keep', sidecars: { foreign: { enabled: true }, 'agent-office-native': { enabled: true } } });
    const another = temp(); const occupied = path.join(another, '.gemini/config/config.json'); fs.mkdirSync(path.dirname(occupied), { recursive: true });
    const original = JSON.stringify({ sidecars: { 'agent-office-native': { enabled: false } } }); fs.writeFileSync(occupied, original);
    expect(() => installNativeBridge({ home: another })).toThrow('already in use'); expect(fs.readFileSync(occupied, 'utf8')).toBe(original);
  });
  it('runs the actual setup CLI with a custom profile and never prints the key', async () => {
    const root = temp(); const project = path.join(root, 'My project (test)'); fs.mkdirSync(project);
    const env = { ...process.env, NO_COLOR: '1', AGENT_OFFICE_HOME: path.join(root, 'office-data'), OFFICE_CLI_TEST_KEY: 'PRIVATE-CLI-TEST-KEY' };
    const child = spawn(process.execPath, ['scripts/setup.mjs', '--provider', 'custom', '--connection', 'api', '--protocol', 'anthropic', '--scope', 'project', '--project', project, '--model', 'test-model', '--api-key-env', 'OFFICE_CLI_TEST_KEY', '--yes'], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = ''; child.stdout.on('data', (data) => { output += data; }); child.stderr.on('data', (data) => { output += data; });
    const timer = setTimeout(() => child.kill(), 30000);
    const code = await new Promise((resolve) => child.on('close', resolve)); clearTimeout(timer);
    expect(code, output).toBe(0); expect(output).not.toContain('PRIVATE-CLI-TEST-KEY');
    const saved = new ProviderStore(env.AGENT_OFFICE_HOME).read(); expect(saved.profiles[0].kind).toBe('anthropic');
    expect(fs.existsSync(path.join(project, '.agents/skills/agent-office-orchestration/SKILL.md'))).toBe(true);
  }, 40000);
});

describe('Distribution review regressions', () => {
  it('installs global Claude skills under CLAUDE_CONFIG_DIR', () => {
    const home = temp(); const config = path.join(home, 'custom-config');
    vi.stubEnv('CLAUDE_CONFIG_DIR', config);
    installBundledSkills({ provider: 'claude-code', scope: 'user', home });
    expect(fs.existsSync(path.join(config, 'skills/agent-office-orchestration/SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(config, 'rules/agent-office.md'))).toBe(true);
    expect(fs.existsSync(path.join(home, '.claude'))).toBe(false);
  });
  it('redacts saved provider secrets from Google history before sending API context', async () => {
    const home = temp(); vi.spyOn(os, 'homedir').mockReturnValue(home);
    const id = '11111111-1111-4111-a111-111111111111';
    const dir = path.join(home, '.gemini/antigravity-cli/brain', id, '.system_generated/logs');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'transcript.jsonl'), JSON.stringify({ type: 'assistant', content: 'Keep PRIVATE-HISTORY-TEST-KEY out of context; password=hidden-password' }));
    const store = new ProviderStore(path.join(home, 'office'));
    store.update({ action: 'save', profile: { name: 'API', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'test', keys: [{ name: 'Main', secret: 'PRIVATE-HISTORY-TEST-KEY' }] } });
    store.update({ action: 'select', id: store.read().profiles[0].id });
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] })));
    vi.stubGlobal('fetch', fetchFn);
    const engine = new OfficeEngine(); engine.ingest({ provider: 'antigravity', surface: 'cli', kind: 'session.start', sessionId: id, ts: Date.now() });
    const emit = vi.fn();
    await createChatRegistry([], store)('antigravity')!.send({ agent: engine.snapshot().agents[0], message: 'Status?', history: [], locale: 'pt-BR' }, emit, new AbortController().signal);
    expect(fetchFn).toHaveBeenCalledOnce();
    const body = fetchFn.mock.calls[0][1].body;
    expect(body).not.toContain('PRIVATE-HISTORY-TEST-KEY'); expect(body).not.toContain('hidden-password'); expect(body).toContain('[REDACTED]');
    expect(emit).toHaveBeenCalledWith({ type: 'done', text: 'ok' });
  });
});
