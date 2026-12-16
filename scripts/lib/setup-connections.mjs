import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ProviderStore } from './provider-store.mjs';
import * as terminal from './ui.mjs';
import { installHooks, detectClaude, reportClaude } from '../hooks.mjs';
import { installGoogleHooks } from '../google-hooks.mjs';
import { installNativeBridge } from '../native-bridge.mjs';
import { installBundledSkills } from './bundled-skills.mjs';

export const SETUP_PROVIDERS = [
  { id: 'claude-code', label: 'Claude Code', hint: 'Login existente no Claude Code ou perfil Anthropic API' },
  { id: 'antigravity', label: 'Antigravity', hint: 'Login existente no App/CLI ou perfil Google Gemini API' },
  { id: 'custom', label: 'Personalizado / Custom', hint: 'Cadastrar ou reutilizar um perfil API' },
];
export const API_PROTOCOLS = [
  { id: 'anthropic', label: 'Anthropic / Claude API', baseUrl: 'https://api.anthropic.com/v1' },
  { id: 'gemini', label: 'Google Gemini API', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
  { id: 'openai', label: 'OpenAI compatível / Personalizado', baseUrl: '' },
];
export function secretFromEnv(name, env = process.env) {
  if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('Informe somente o nome da variável da chave, nunca a chave no argumento.');
  const value = env[name];
  if (!value || value.length > 4096 || /[\p{Cc}]/u.test(value)) throw new Error('A variável indicada não contém uma chave utilizável. O valor não foi exibido.');
  return value;
}
async function required(ui, value, question) {
  if (value?.trim()) return value.trim();
  if (!ui.isInteractive()) throw new Error(`Informe ${question} por opção do setup.`);
  const text = await ui.ask(`${question}:`);
  if (!text) throw new Error(`${question} é obrigatório.`);
  return text;
}
export async function chooseScope(opts, ui = terminal) {
  let scope = opts.scope; let project = opts.project;
  if (!scope) {
    if (!ui.isInteractive()) throw new Error('Use --scope project --project CAMINHO ou --scope user.');
    scope = ['project', 'user'][await ui.choose('Onde conectar o agente e instalar as skills?', [
      { label: 'Somente um projeto', hint: 'Recomendado: limita as regras e skills a essa pasta' },
      { label: 'Todos os projetos deste usuário', hint: 'Hooks, regras e skills globais do harness escolhido' },
    ], 0)];
  }
  if (scope === 'project') {
    if (!project && ui.isInteractive()) project = await ui.ask(`Pasta do projeto [${process.cwd()}]:`);
    project = path.resolve(project || process.cwd());
    if (!fs.existsSync(project) || !fs.statSync(project).isDirectory()) throw new Error('A pasta do projeto precisa existir antes de configurar.');
  }
  return { scope, ...(project ? { project } : {}) };
}

export async function configureApi(opts, { ui = terminal, store = new ProviderStore(), env = process.env } = {}) {
  const saved = store.read().profiles;
  let existing = opts.profile;
  if (!existing && saved.length && ui.isInteractive() && !opts['api-key-env']) {
    const choice = await ui.choose('Usar uma conexão salva ou adicionar outra?', [...saved.map((p) => ({ label: p.name, hint: `${p.kind} · ${p.model}` })), { label: '+ Adicionar provedor' }], 0);
    if (choice < saved.length) existing = saved[choice].id;
  }
  if (existing) {
    const profile = saved.find((p) => p.id === existing);
    if (!profile) throw new Error('Perfil salvo não encontrado.');
    store.update({ action: 'select', id: profile.id }); return profile;
  }
  let protocol = opts.protocol ?? (opts.provider === 'claude-code' ? 'anthropic' : opts.provider === 'antigravity' ? 'gemini' : undefined);
  if (!protocol) {
    if (!ui.isInteractive()) throw new Error('Use --protocol anthropic, gemini ou openai.');
    protocol = API_PROTOCOLS[await ui.choose('Protocolo da API', API_PROTOCOLS.map((p) => ({ label: p.label })), 0)].id;
  }
  const definition = API_PROTOCOLS.find((p) => p.id === protocol);
  if (!definition) throw new Error('Protocolo não suportado. Use anthropic, gemini ou openai.');
  const name = await required(ui, opts['api-name'] ?? (protocol === 'anthropic' ? 'Anthropic / Claude API' : protocol === 'gemini' ? 'Google Gemini API' : undefined), 'Nome do provedor');
  let baseUrl = opts['api-base-url'];
  if (!baseUrl && ui.isInteractive()) baseUrl = await ui.ask(`Endereço base da API [${definition.baseUrl || 'https://api.exemplo.com/v1'}]:`);
  baseUrl ||= definition.baseUrl;
  const model = await required(ui, opts.model, 'Identificador exato do modelo');
  const secret = opts['api-key-env'] ? secretFromEnv(opts['api-key-env'], env) : await ui.askSecret('Chave da API');
  const keys = [{ name: 'Principal', secret }];
  if (ui.isInteractive()) for (let n = 1; n < 20; n++) {
    if (await ui.choose('Fila opcional: trocar somente por esgotamento confirmado', [{ label: 'Concluir cadastro' }, { label: '+ Adicionar chave extra', hint: 'Erros temporários não esgotam chaves' }], 0) === 0) break;
    const keyName = await required(ui, undefined, 'Nome da chave extra');
    keys.push({ name: keyName, secret: await ui.askSecret('Chave extra') });
  }
  const normalizedUrl = new URL(baseUrl).href.replace(/\/+$/, '');
  const same = saved.find((p) => p.name === name && p.kind === protocol && p.baseUrl === normalizedUrl && p.model === model && p.keys.length === keys.length && p.keys.every((k, n) => k.name === keys[n].name && k.secret === keys[n].secret));
  if (same) { store.update({ action: 'select', id: same.id }); ui.ok(`Perfil API existente reutilizado: ${name}.`); return same; }
  store.update({ action: 'save', profile: { name, kind: protocol, baseUrl, model, keys } });
  const profile = store.read().profiles.at(-1);
  store.update({ action: 'select', id: profile.id });
  ui.ok(`Perfil API salvo: ${name}. Chaves criptografadas; nenhum valor foi exibido.`);
  ui.hint('API atende perguntas de texto por contexto. Não autentica nem inicia o App/CLI do agente. Voz e tarefas nativas mantêm seus próprios conectores.');
  return profile;
}

export async function configureConnection(opts, dependencies = {}) {
  const ui = dependencies.ui ?? terminal;
  let provider = opts.provider;
  if (!provider) {
    if (!ui.isInteractive()) {
      // Preserve explicit legacy --scope invocations; an unattended bare setup
      // never installs hooks or modifies another harness without a selection.
      if (opts.scope && !opts['skip-hooks']) provider = 'claude-code';
      else { ui.info('Conexão não selecionada; execute o setup interativo ou use --provider.'); return null; }
    } else provider = SETUP_PROVIDERS[await ui.choose('Qual agente deseja conectar ao escritório?', SETUP_PROVIDERS, 0)].id;
  }
  if (!SETUP_PROVIDERS.some((p) => p.id === provider)) throw new Error('Use --provider claude-code, antigravity ou custom. Codex/OpenCode nativos ainda não estão implementados.');
  let mode = opts.connection ?? (provider === 'custom' ? 'api' : undefined);
  if (!mode) mode = ui.isInteractive() ? ['native', 'api'][await ui.choose('Como deseja conectar?', [
    { label: 'Agente instalado / login existente', hint: 'Conversa nativa com a sessão original; hooks de monitoramento' },
    { label: 'Perfil de API', hint: 'Chat de contexto por chave; não é login no App/CLI' },
  ], 0)] : 'native';
  if (!['native', 'api'].includes(mode) || provider === 'custom' && mode !== 'api') throw new Error('Conexão inválida. Personalizado usa --connection api.');
  const selection = await chooseScope(opts, ui);
  (dependencies.validateSkills ?? installBundledSkills)({ provider, ...selection, dryRun: true }, dependencies.repo);
  if (!ui.isInteractive() && !opts.yes) throw new Error('Use --yes para aplicar a conexão selecionada em modo não interativo.');
  if (mode === 'api') {
    const profile = await configureApi({ ...opts, provider }, dependencies);
    return { provider, mode, profileId: profile.id, ...selection, hookStatus: 'not-applicable' };
  }
  let hookStatus = 'skipped';
  if (provider === 'claude-code') {
    const found = (dependencies.detectClaude ?? detectClaude)();
    if (dependencies.ui) ui.info(found.found ? 'Claude Code detectado.' : 'Claude Code não detectado. Instale/autentique o cliente para iniciar agentes.'); else reportClaude(found);
  } else {
    const check = process.env.AGENT_OFFICE_SKIP_ANTIGRAVITY_CHECK === '1' ? { status: 1 } : spawnSync('agy --version', { shell: true, windowsHide: true, encoding: 'utf8', timeout: 15000 });
    ui.info(check.status === 0 ? 'Antigravity CLI detectado. O App pode ser usado com o conector nativo.' : 'O CLI agy não foi detectado; o App pode usar o conector nativo. Instale o cliente desejado antes de iniciar agentes.');
    ui.hint('A autenticação continua no cliente oficial. Para o CLI, use agy login quando necessário.');
  }
  if (!opts['skip-hooks']) {
    ui.info(`Conexão ${provider}: hooks no escopo ${selection.scope}. As skills serão instaladas no mesmo escopo.`);
    if (provider === 'antigravity' && !opts['no-app-bridge']) ui.hint('Inclui sidecar global do Antigravity App, com backup e preservação das demais configurações.');
    const accepted = opts.yes || await ui.confirm('Aplicar essa conexão?');
    if (!accepted) return { provider, mode, ...selection, hookStatus: 'cancelled', cancelled: true };
    if (provider === 'claude-code') hookStatus = (await (dependencies.installHooks ?? installHooks)({ ...selection, shared: opts.shared, yes: true, checkClaude: false })).status;
    else {
      (dependencies.installGoogleHooks ?? installGoogleHooks)({ provider: 'antigravity', ...selection, yes: true }, 'install', dependencies.environment);
      if (!opts['no-app-bridge']) (dependencies.installNativeBridge ?? installNativeBridge)(dependencies.environment);
      hookStatus = 'installed';
    }
  }
  (dependencies.store ?? new ProviderStore()).update({ action: 'select', id: null });
  return { provider, mode, ...selection, hookStatus };
}

export async function configureVoice(opts, { ui = terminal, store = new ProviderStore(), env = process.env } = {}) {
  ui.info('Google Live faz parte do motor de voz incluído; não é um plugin opcional.');
  const current = store.read();
  let profile;
  const candidates = current.profiles.filter((p) => p.kind === 'gemini' && p.baseUrl === 'https://generativelanguage.googleapis.com/v1beta');
  if (!opts['voice-key-env'] && candidates.some((p) => p.id === current.live?.profileId)) { ui.ok('Configuração de voz existente preservada.'); return; }
  let choice = opts['voice-key-env'] ? candidates.length : candidates.length + 1;
  if (!opts['voice-key-env'] && ui.isInteractive()) choice = await ui.choose('Credencial Google para a voz', [...candidates.map((p) => ({ label: `Usar ${p.name}` })), { label: 'Adicionar chave Google API', hint: 'Entrada oculta; armazenamento local criptografado' }, { label: 'Configurar a chave depois nas configurações de voz', hint: 'O motor continua incluído na instalação' }], candidates.length ? 0 : candidates.length + 1);
  if (choice < candidates.length) profile = candidates[choice];
  else if (choice === candidates.length) {
    const secret = opts['voice-key-env'] ? secretFromEnv(opts['voice-key-env'], env) : await ui.askSecret('Chave Google para Live');
    profile = candidates.find((p) => p.keys.some((k) => k.secret === secret));
    if (!profile) {
      store.update({ action: 'save', profile: { name: 'Google · voz Live', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-4-live', keys: [{ name: 'Principal', secret }] } });
      profile = store.read().profiles.at(-1);
    }
  }
  if (!profile) { ui.info('Motor Live incluído. Informe a chave em Configurações → Conversa por voz quando desejar usar áudio.'); return; }
  const next = store.read();
  next.live = { model: 'gemini-4-live', defaultVoice: 'Kore', agentVoices: {}, conversationMode: 'agent', ...next.live, profileId: profile.id };
  store.write(next);
  ui.ok('Credencial de voz configurada sem alterar o provedor das perguntas de texto.');
}
