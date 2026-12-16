import { useState } from 'react';
import { useLocale } from '../i18n/index.ts';

type Key = { id?: string; name: string; secret?: string; exhausted?: boolean };
type Profile = { id?: string; name: string; kind: 'openai' | 'gemini' | 'anthropic'; baseUrl: string; model: string; keys: Key[] };
type State = { token: string; activeId: string | null; profiles: Profile[]; chatMode?: 'native' | 'api' };
const fresh = (): Profile => ({ name: '', kind: 'openai', baseUrl: '', model: '', keys: [{ name: 'Principal', secret: '' }] });

/** Secrets only live in this form until submitted; never persisted in browser storage. */
export function ProviderSettings() {
  const pt = useLocale() === 'pt-BR';
  const text = (en: string, br: string) => pt ? br : en;
  const [state, setState] = useState<State | null>(null);
  const [draft, setDraft] = useState<Profile | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      const r = await fetch('/api/providers', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      setState(await r.json() as State);
    } catch { setStatus(text('Open the local office to configure providers.', 'Abra o escritório local para configurar provedores.')); }
  }
  async function update(body: unknown) {
    if (!state || busy) return;
    setBusy(true);
    setStatus('');
    try {
      const r = await fetch('/api/providers', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-agent-office-management': state.token }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error();
      setState({ ...await r.json() as Omit<State, 'token'>, token: state.token });
      setDraft(null);
      setStatus(text('Saved.', 'Salvo.'));
    } catch { setStatus(text('Could not save. Check the fields and local server.', 'Não foi possível salvar. Confira os campos e o servidor local.')); }
    finally { setBusy(false); }
  }
  const input = 'w-full rounded border border-ink-700 bg-ink-950 p-2 text-xs text-ink-100';
  return <details className="py-3" onToggle={(e) => { if (e.currentTarget.open && !state) void load(); }}>
    <summary className="cursor-pointer text-sm text-brand">{text('Agent connections & API providers', 'Conexões de agentes e provedores API')}</summary>
    <div className="mt-3 space-y-3 text-xs text-ink-300">
      <p>{text('Claude Code and Antigravity are built-in harness connections. Run npm run setup to choose one and configure its hooks and bundled skills. API profiles are separate connections for context-based chat. Codex and OpenCode harnesses remain planned.', 'Claude Code e Antigravity são conexões de agentes incluídas. Execute npm run setup para escolher e configurar hooks e skills incluídas. Perfis API são conexões separadas para chat de contexto. Os harnesses Codex e OpenCode continuam planejados.')}</p>
      <p>{text('Antigravity uses your existing CLI login. If needed, run in a terminal:', 'O Antigravity usa seu login existente no CLI. Se necessário, execute no terminal:')} <code>agy login</code></p>
      <p>{text('Install monitoring for your project:', 'Instale o monitoramento no seu projeto:')} <code className="break-all">npm run google:hooks -- install --provider antigravity --scope project --project C:/seu/projeto --yes</code></p>
      {state && <>
        <label className="block">{text('API profile for context-based chat', 'Perfil API para chat de contexto')}
          <select className={input} value={state.chatMode === 'api' ? state.activeId ?? '' : ''} disabled={busy} onChange={(e) => void update({ action: 'select', id: e.target.value || null })}>
            <option value="">{text('Native agent connection (existing login)', 'Conexão nativa do agente (login existente)')}</option>
            {state.profiles.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}
          </select>
        </label>
        <p>{text('Selecting an API changes text questions to context-based API chat; voice keeps its own Who answers setting. API profiles do not monitor or launch coding agents. Tasks still require the native session connector.', 'Selecionar uma API faz as perguntas de texto usarem chat de contexto pela API; a voz mantém sua própria opção Quem responde. Perfis API não monitoram nem iniciam agentes de código. Tarefas continuam exigindo o conector da sessão nativa.')}</p>
        {state.profiles.map((p) => <div key={p.id} className="rounded border border-ink-700 p-2">
          <strong>{p.name}</strong><p className="break-all">{p.model} · {p.baseUrl}</p>
          <p>{p.keys.map((k) => `${k.name}${k.exhausted ? text(' (quota exhausted)', ' (cota esgotada)') : ''}`).join(', ')}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => setDraft({ ...p, keys: p.keys.map((k) => ({ ...k, secret: '' })) })}>{text('Edit', 'Editar')}</button>
            <button type="button" disabled={busy} onClick={() => void update({ action: 'reset', id: p.id })}>{text('Retry keys', 'Reativar chaves')}</button>
            <button type="button" disabled={busy} onClick={() => void update({ action: 'delete', id: p.id })}>{text('Remove', 'Remover')}</button>
          </div>
        </div>)}
        <button type="button" className="text-brand" onClick={() => setDraft({ ...fresh(), keys: [{ name: text('Primary', 'Principal'), secret: '' }] })}>+ {text('Add provider', 'Adicionar provedor')}</button>
      </>}
      {draft && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void update({ action: 'save', profile: draft }); }}>
        <fieldset disabled={busy} className="space-y-3">
          <label className="block">{text('Provider name', 'Nome do provedor')}<input required maxLength={80} className={input} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="block">{text('API protocol', 'Protocolo da API')}
            <select className={input} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as Profile['kind'], baseUrl: e.target.value === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta' : e.target.value === 'anthropic' ? 'https://api.anthropic.com/v1' : '' })}>
              <option value="openai">OpenAI-compatible / {text('Custom', 'Personalizado')}</option><option value="anthropic">Anthropic / Claude API</option><option value="gemini">Google Gemini API</option>
            </select>
          </label>
          <label className="block">{text('API base URL', 'Endereço da API')}<input required type="url" className={input} placeholder="https://api.exemplo.com/v1" value={draft.baseUrl} onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} /></label>
          <label className="block">{text('Model identifier', 'Identificador do modelo')}<input required maxLength={128} className={input} value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} /></label>
          <p>{text('Extra key queue: the next key is used only when the provider explicitly confirms exhausted credit or quota. Temporary errors never exhaust keys. Provider and model stay the same.', 'Fila de chaves extras: a próxima chave só é usada quando o provedor confirma crédito ou cota esgotados. Erros temporários não esgotam chaves. O provedor e o modelo permanecem os mesmos.')}</p>
          {draft.keys.map((k, i) => <div key={k.id ?? i} className="space-y-2 rounded border border-ink-700 p-2">
            <label className="block">{i === 0 ? text('Primary key name', 'Nome da chave principal') : text('Extra key name', 'Nome da chave extra')}<input required className={input} value={k.name} maxLength={80} onChange={(e) => setDraft({ ...draft, keys: draft.keys.map((v, n) => n === i ? { ...v, name: e.target.value } : v) })} /></label>
            <label className="block">{text('API key', 'Chave de API')}<input required={!k.id} type="password" autoComplete="new-password" className={input} value={k.secret ?? ''} placeholder={k.id ? text('Saved; leave blank to keep', 'Salva; deixe vazio para manter') : text('Paste your API key', 'Cole sua chave de API')} onChange={(e) => setDraft({ ...draft, keys: draft.keys.map((v, n) => n === i ? { ...v, secret: e.target.value } : v) })} /></label>
            {draft.keys.length > 1 && <button type="button" onClick={() => setDraft({ ...draft, keys: draft.keys.filter((_, n) => n !== i) })}>{text('Remove key', 'Remover chave')}</button>}
          </div>)}
          {draft.keys.length < 20 && <button type="button" onClick={() => setDraft({ ...draft, keys: [...draft.keys, { name: `${text('Account', 'Conta')} ${draft.keys.length + 1}`, secret: '' }] })}>+ {text('Add extra key', 'Adicionar chave extra')}</button>}
          <div className="flex gap-4"><button className="text-brand" type="submit">{busy ? '…' : text('Save provider', 'Salvar provedor')}</button><button type="button" onClick={() => setDraft(null)}>{text('Cancel', 'Cancelar')}</button></div>
        </fieldset>
      </form>}
      {status && <p role="status">{status}</p>}
    </div>
  </details>;
}
