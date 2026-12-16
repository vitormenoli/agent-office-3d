import { useEffect, useRef, useState } from 'react';
import type { LiveInfo, LiveState, LiveVoice, VoiceFailureDetails } from '../../shared/live.ts';
import { LIVE_MODELS } from '../../shared/live.ts';
import { LiveConversation, liveRequest, loadVoices } from '../data/voice.ts';
import { useLocale } from '../i18n/index.ts';

const input = 'w-full rounded border border-ink-700 bg-ink-950 p-2 text-xs text-ink-100';
function errorText(code: string, pt: boolean, details?: VoiceFailureDetails) {
  if (code === 'temporary_limit' && details) {
    const source = details.stage === 'speech' ? pt ? 'síntese de voz' : 'speech synthesis' : 'Gemini Live';
    const limits = { requests_per_minute: pt ? 'requisições por minuto' : 'requests per minute', tokens_per_minute: pt ? 'tokens por minuto' : 'tokens per minute', daily: pt ? 'uso diário' : 'daily usage', concurrency: pt ? 'sessões simultâneas' : 'concurrent sessions' };
    const limit = details.limit ? ` · ${limits[details.limit]}` : '';
    const wait = details.retryAfterMs ? pt ? ` Aguarde pelo menos ${Math.ceil(details.retryAfterMs / 1000)} s.` : ` Wait at least ${Math.ceil(details.retryAfterMs / 1000)} s.` : '';
    return pt ? `Limite temporário na ${source} (${details.model}${limit}).${wait} A chave não foi marcada como esgotada.` : `Temporary limit in ${source} (${details.model}${limit}).${wait} The key was not marked exhausted.`;
  }
  const errors: Record<string, [string, string]> = {
    audio_buffer_full: ['The audio queue exceeded its safety limit. Restart the voice conversation.', 'A fila de áudio excedeu o limite de segurança. Reinicie a conversa por voz.'],
    speech_failed: ['The speech service could not pronounce the answer. The native answer remains available below.', 'O serviço de voz não conseguiu pronunciar a resposta. A resposta do agente continua disponível abaixo.'],
    native_runtime_unavailable: ['Open Antigravity App with the Agent Office connector enabled.', 'Abra o Antigravity App com o conector Agent Office ativado.'],
    native_subagent_unavailable: ['A native session connector for this subagent is not available yet.', 'O conector de sessão nativa deste subagente ainda não está disponível.'],
    native_provider_unavailable: ['This interface does not yet expose a native side-conversation connector.', 'Esta interface ainda não expõe um conector de conversa lateral nativa.'],
    native_task_unavailable: ['Sending tasks to this working session is not supported yet.', 'O envio de tarefas a esta sessão de trabalho ainda não está disponível.'],
    native_answer_failed: ['The native agent could not answer. Its main session was preserved.', 'O agente nativo não conseguiu responder. Sua sessão principal foi preservada.'],
    native_audio_mismatch: ['The voice did not match the native answer and was stopped. Read the original answer below.', 'A fala divergiu da resposta do agente e foi interrompida. Leia a resposta original abaixo.'],
    native_audio_timeout: ['Live did not finish pronouncing the native answer in time. The text is available below.', 'O Live não concluiu a fala da resposta a tempo. O texto está disponível abaixo.'],
    google_profile_required: ['Select a Google API profile in Voice settings.', 'Selecione um perfil Google API nas configurações de voz.'],
    all_keys_exhausted: ['All keys have confirmed exhausted quota. Review your Google project quota.', 'Todas as chaves tiveram esgotamento de cota confirmado. Confira a cota do projeto Google.'],
    authentication: ['Google rejected this API key or its permissions.', 'A Google recusou a chave ou suas permissões.'],
    model_unavailable: ['This model is not available for your Google project. Choose another model in settings.', 'Este modelo não está disponível para seu projeto Google. Escolha outro nas configurações.'],
    configuration_rejected: ['Google rejected the model or voice configuration. Review your selection.', 'A Google recusou a configuração de modelo ou voz. Confira a seleção.'],
    microphone_permission: ['Allow microphone access to start a voice conversation.', 'Permita o acesso ao microfone para iniciar a conversa.'],
    microphone_unavailable: ['No usable microphone or audio support was found.', 'Não foi encontrado microfone ou suporte de áudio disponível.'],
    live_disabled: ['Voice is available in the local office only.', 'A voz está disponível apenas no escritório local.'],
    busy: ['Another voice session is active or reconnecting. End it and try again.', 'Outra conversa de voz está ativa ou encerrando. Encerre e tente novamente.'],
    temporary_limit: ['Temporary Google limit. Your key was not marked as exhausted.', 'Limite temporário da Google. Sua chave não foi marcada como esgotada.'],
    session_rejected: ['Google closed the session. Check model access and try again.', 'A Google encerrou a sessão. Confira o acesso ao modelo e tente novamente.'],
  };
  return errors[code]?.[pt ? 1 : 0] ?? (pt ? 'Não foi possível conectar. Confira a chave, o modelo e a rede e tente novamente.' : 'Could not connect. Check the key, model and network, then retry.');
}

function VoicePicker({ voice, onChange, disabled = false }: { voice: string; onChange: (voice: string) => void; disabled?: boolean }) {
  const pt = useLocale() === 'pt-BR';
  const [voices, setVoices] = useState<LiveVoice[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = voices.filter((v) => `${v.id} ${v.name} ${v.description ?? ''}`.toLowerCase().includes(query.toLowerCase()));
  async function load() {
    setBusy(true); setStatus('');
    try { setVoices((await loadVoices()).voices); }
    catch (e) { setStatus(errorText(e instanceof Error ? e.message : '', pt)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <label className="block">{pt ? 'Voz' : 'Voice'}
      <select className={input} value={voice} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value={voice}>{voices.find((v) => v.id === voice)?.name ?? voice}</option>
        {matches.filter((v) => v.id !== voice).slice(0, 100).map((v) => <option key={v.id} value={v.id}>{v.name} · {v.id}</option>)}
      </select>
    </label>
    <div className="flex gap-2">
      <input className={input} aria-label={pt ? 'Pesquisar vozes' : 'Search voices'} placeholder={pt ? 'Pesquisar nome ou descrição' : 'Search name or description'} value={query} onChange={(e) => setQuery(e.target.value)} disabled={disabled} />
      <button type="button" disabled={busy || disabled} className="shrink-0 text-brand" onClick={() => void load()}>{busy ? '…' : pt ? 'Carregar vozes' : 'Load voices'}</button>
    </div>
    {!!voices.length && <p>{pt ? `${matches.length} de ${voices.length} vozes; refine a busca para ver outras.` : `${matches.length} of ${voices.length} voices; refine your search to see others.`}</p>}
    {status && <p role="status">{status}</p>}
  </div>;
}

export function LiveSettings() {
  const pt = useLocale() === 'pt-BR';
  const [open, setOpen] = useState(false);
  return <details className="py-3" onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-sm text-brand">{pt ? 'Conversa por voz · Gemini Live' : 'Voice conversation · Gemini Live'}</summary>
    {open && <LiveSettingsForm pt={pt} />}
  </details>;
}

function LiveSettingsForm({ pt }: { pt: boolean }) {
  const [info, setInfo] = useState<LiveInfo | null>(null);
  const [status, setStatus] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { let canceled = false; void liveRequest<LiveInfo>().then((v) => { if (!canceled) setInfo(v); }).catch(() => { if (!canceled) setStatus(errorText('live_disabled', pt)); }); return () => { canceled = true; }; }, [pt]);
  async function update(body: unknown) {
    setBusy(true); setStatus('');
    try { setInfo(await liveRequest<LiveInfo>('', body)); setStatus(pt ? 'Preferência salva. O modelo vale para a próxima conversa.' : 'Preference saved. Model changes apply to the next conversation.'); }
    catch (e) { setStatus(errorText(e instanceof Error ? e.message : '', pt)); }
    finally { setBusy(false); }
  }
  async function addKey() {
    if (!secret.trim() || !info?.enabled) return;
    setBusy(true); setStatus('');
    try {
      const before = await fetch('/api/providers', { cache: 'no-store' }).then((r) => r.json()) as { token: string; profiles: { id: string }[] };
      const res = await fetch('/api/providers', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-agent-office-management': before.token }, body: JSON.stringify({ action: 'save', profile: { name: pt ? 'Google · Voz Live' : 'Google · Live voice', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: info.settings.model, keys: [{ name: pt ? 'Principal' : 'Primary', secret: secret.trim() }] } }) });
      if (!res.ok) throw new Error('configuration_rejected');
      const after = await res.json() as { profiles: { id: string }[] };
      const added = after.profiles.find((p) => !before.profiles.some((old) => old.id === p.id));
      setSecret('');
      if (!added) throw new Error();
      setInfo(await liveRequest<LiveInfo>('', { profileId: added.id }));
      setStatus(pt ? 'Chave salva para voz. O provedor do chat de texto foi preservado.' : 'Key saved for voice. The text chat provider was preserved.');
    } catch (e) { setStatus(errorText(e instanceof Error ? e.message : '', pt)); }
    finally { setBusy(false); }
  }
  return <div className="mt-3 space-y-3 text-xs text-ink-300">
    <p>{pt ? 'Áudio ao vivo com um assistente que consulta o contexto do agente. Conversa temporária: não grava áudio, não salva transcrições e não altera a sessão principal.' : 'Live audio with an assistant that reads the agent context. Temporary conversation: no audio recordings, saved transcripts, or changes to the main session.'}</p>
    <p>{pt ? 'Gemini 4 Live e 3.8 Live têm nível gratuito, sujeito às cotas e disponibilidade do seu projeto Google. Use uma chave de projeto sem faturamento para permanecer no nível gratuito; o aplicativo não altera o faturamento.' : 'Gemini 4 Live and 3.8 Live offer a free tier, subject to your Google project quota and availability. Use a project key without billing to stay on the free tier; the app never changes billing.'}</p>
    {info?.enabled && <fieldset disabled={busy} className="space-y-3">
      <label className="block">{pt ? 'Perfil Google para voz' : 'Google profile for voice'}
        <select className={input} value={info.settings.profileId ?? ''} onChange={(e) => void update({ profileId: e.target.value || null })}>
          <option value="">{pt ? 'Selecione ou adicione uma chave' : 'Select or add a key'}</option>
          {info.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.available ? '' : pt ? ' · cota esgotada' : ' · quota exhausted'}</option>)}
        </select>
      </label>
      <label className="block">{pt ? 'Quem responde' : 'Who answers'}<select className={input} value={info.settings.conversationMode ?? 'agent'} onChange={(e) => void update({ conversationMode: e.target.value })}>
        <option value="agent">{pt ? 'O próprio agente · sessão nativa + voz fiel' : 'The agent · native session + exact speech'}</option>
        <option value="observer">{pt ? 'Assistente observador · Gemini Live' : 'Observer assistant · Gemini Live'}</option>
      </select></label>
      <label className="block">{pt ? 'Motor Gemini Live para áudio' : 'Gemini Live audio engine'}<select className={input} value={info.settings.model} onChange={(e) => void update({ model: e.target.value })}>{LIVE_MODELS.map((model) => <option key={model} value={model}>{model}</option>)}</select></label>
      <VoicePicker key={`${info.settings.model}:${info.settings.profileId}`} voice={info.settings.defaultVoice} onChange={(defaultVoice) => void update({ defaultVoice })} disabled={busy} />
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void addKey(); }}>
        <label className="block">{pt ? 'Adicionar chave Google API' : 'Add Google API key'}<input className={input} type="password" autoComplete="new-password" maxLength={4096} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={pt ? 'Cole sua chave do Google AI Studio' : 'Paste your Google AI Studio key'} /></label>
        <button className="text-brand" type="submit" disabled={!secret.trim() || busy}>{pt ? 'Salvar chave para voz' : 'Save key for voice'}</button>
      </form>
      <p>{pt ? 'Gerencie a fila de chaves em “Conexões de agentes e provedores API”. A troca só ocorre por esgotamento confirmado; chaves do mesmo projeto compartilham cota.' : 'Manage extra keys under “Agent connections & API providers”. Rotation happens only on confirmed exhaustion; keys from the same project share quota.'}</p>
    </fieldset>}
    {status && <p role="status">{status}</p>}
  </div>;
}

export function LiveVoiceControls({ agentKey, disabled }: { agentKey: string; disabled: boolean }) {
  const locale = useLocale(); const pt = locale === 'pt-BR';
  const [info, setInfo] = useState<LiveInfo | null>(null);
  const [state, setState] = useState<LiveState | 'idle'>('idle');
  const [status, setStatus] = useState('');
  const [context, setContext] = useState<{ available: boolean; updatedAt: number } | null>(null);
  const [answer, setAnswer] = useState('');
  const [muted, setMuted] = useState(false);
  const [saving, setSaving] = useState(false);
  const conversation = useRef<LiveConversation | null>(null);
  const voice = info?.settings.agentVoices[agentKey] ?? info?.settings.defaultVoice ?? 'Kore';
  useEffect(() => { return () => { conversation.current?.stop(); conversation.current = null; }; }, [agentKey]);
  async function start() {
    setStatus(''); setAnswer(''); setContext(null); setMuted(false); setState('connecting');
    const live = new LiveConversation((message) => {
      if (message.type === 'state') setState(message.state);
      if (message.type === 'context') setContext(message);
      if (message.type === 'answer') setAnswer(message.text);
      if (message.type === 'error') { setStatus(errorText(message.code, pt, message.details)); if (!message.recoverable) setState('idle'); }
    });
    conversation.current = live;
    void liveRequest<LiveInfo>().then(setInfo).catch(() => {});
    await live.start(agentKey, locale);
  }
  function stop() { conversation.current?.stop(); conversation.current = null; setState('idle'); setMuted(false); setContext(null); setAnswer(''); }
  async function changeVoice(next: string) {
    setSaving(true); setStatus('');
    try { setInfo(await liveRequest<LiveInfo>('', { agentKey, voice: next })); conversation.current?.changeVoice(next); }
    catch (e) { setStatus(errorText(e instanceof Error ? e.message : '', pt)); }
    finally { setSaving(false); }
  }
  const labels: Record<LiveState | 'idle', string> = pt ? { idle: 'Conversar por voz', connecting: 'Conectando…', listening: 'Ouvindo', thinking: 'Consultando o agente…', speaking: 'Respondendo', reconnecting: 'Reconectando…', muted: 'Microfone silenciado' } : { idle: 'Talk by voice', connecting: 'Connecting…', listening: 'Listening', thinking: 'Asking the agent…', speaking: 'Speaking', reconnecting: 'Reconnecting…', muted: 'Microphone muted' };
  return <section aria-label={pt ? 'Conversa por voz' : 'Voice conversation'} className="space-y-2 border-b border-ink-700 px-4 py-3 text-xs text-ink-300" onKeyDown={(e) => e.stopPropagation()} onKeyUp={(e) => e.stopPropagation()}>
    <div className="flex flex-wrap items-center gap-3">
      {state === 'idle' ? <button type="button" disabled={disabled || __DEPLOY_TARGET__ === 'pages'} className="rounded bg-brand px-3 py-2 font-medium text-ink-950 disabled:opacity-40" onClick={() => void start()}>{labels.idle}</button> : <>
        <span role="status">{labels[state]}</span>
        <button type="button" disabled={state === 'connecting'} className="text-brand" onClick={() => { const next = !muted; setMuted(next); conversation.current?.setMuted(next); }}>{muted ? pt ? 'Reativar microfone' : 'Unmute' : pt ? 'Silenciar' : 'Mute'}</button>
        <button type="button" className="text-brand" onClick={stop}>{pt ? 'Encerrar' : 'End'}</button>
      </>}
      <button type="button" disabled={disabled} onClick={() => { void liveRequest<LiveInfo>().then(setInfo).catch(() => setStatus(errorText('live_disabled', pt))); }}>{pt ? 'Voz do agente' : 'Agent voice'}</button>
    </div>
    {info?.enabled && <VoicePicker key={`${info.settings.model}:${info.settings.profileId}`} voice={voice} onChange={(next) => void changeVoice(next)} disabled={saving || state === 'connecting' || state === 'reconnecting'} />}
    <p>{pt ? 'Perguntas usam conversa isolada; tarefas explícitas podem ir à sessão principal. O Gemini Live recebe seu áudio e pronuncia a resposta produzida pelo agente.' : 'Questions use an isolated conversation; explicit tasks may enter the working session. Gemini Live receives your audio and pronounces the answer produced by the agent.'}</p>
    {context && <p>{context.available ? pt ? 'Contexto recente disponível' : 'Recent context available' : pt ? 'Histórico indisponível: usando apenas o estado observado' : 'History unavailable: using observed status only'} · {new Date(context.updatedAt).toLocaleTimeString(locale)}</p>}
    {status && <p role="status" className="text-state-waiting">{status}</p>}
    {answer && <details className="rounded border border-ink-700 p-2"><summary className="cursor-pointer">{pt ? 'Última resposta do agente' : 'Latest agent answer'}</summary><p className="mt-2 whitespace-pre-wrap">{answer}</p></details>}
  </section>;
}
