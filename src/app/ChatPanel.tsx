/**
 * Side panel of the agent chat ("E para conversar"): history + input.
 * The reply also appears, typing, in the balloon over the agent (src/office/characters/ChatBubble.tsx).
 * Live replies come from a read-only copy of the agent's session (see src/data/chat.ts).
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { CHAT_MAX_MESSAGE } from '../../shared/chat.ts';
import { LiveVoiceControls } from './LiveVoice.tsx';
import { sendChatMessage } from '../data/chat.ts';
import { useLocale } from '../i18n/index.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type ChatMessage } from '../state/store.ts';
import { IconClose } from './icons.tsx';
import { Avatar, cx, StateBadge, Tag } from './ui.tsx';

const EMPTY: ChatMessage[] = [];

export function ChatPanel({ onClose }: { onClose: () => void }) {
  const t = useT();
  const pt = useLocale() === 'pt-BR';
  const chatKey = useOfficeStore((s) => s.chatKey);
  const agent = useOfficeStore((s) => (s.chatKey ? s.agents[s.chatKey] : undefined));
  const messages = useOfficeStore((s) => (s.chatKey ? (s.chats[s.chatKey] ?? EMPTY) : EMPTY));
  const demo = useOfficeStore((s) => s.connection.mode === 'demo') || !!agent?.simulated;
  const [draft, setDraft] = useState('');
  const [intent, setIntent] = useState<'question' | 'task'>('question');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const busy = messages.some((m) => m.pending);

  useEffect(() => {
    setIntent('question');
    inputRef.current?.focus({ preventScroll: true });
  }, [chatKey]);

  // Keep the newest message in view while the reply streams in.
  const lastText = messages.length ? messages[messages.length - 1].text : '';
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, lastText]);

  if (!agent || !chatKey) return null;

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    void sendChatMessage(chatKey, text, intent);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
    // Keys typed here must not walk the player or trigger office shortcuts.
    e.stopPropagation();
  };

  return (
    <aside
      aria-labelledby="agent-chat-title"
      className={cx(
        'z-40 flex min-h-0 flex-col border-ink-700 bg-ink-900',
        'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[62dvh] max-sm:rounded-t-xl max-sm:border-t max-sm:shadow-2xl max-sm:shadow-black/70',
        'sm:absolute sm:inset-y-0 sm:right-0 sm:w-[340px] sm:border-l sm:shadow-2xl sm:shadow-black/60',
        'xl:static xl:w-[360px] xl:shrink-0 xl:shadow-none',
      )}
    >
      <header className="flex items-start gap-3 border-b border-ink-700 p-4">
        <Avatar name={agent.name} color={agent.color} size="lg" dim={agent.state === 'disconnected'} />
        <div className="min-w-0 flex-1">
          <h2 id="agent-chat-title" className="truncate text-base font-semibold text-ink-100">
            {t('chat.title', { name: agent.name })}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StateBadge state={agent.state} />
            {demo && <Tag tone="demo">{t('chat.demoTag')}</Tag>}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('chat.close')}
          title={`${t('chat.close')} (Esc)`}
          className="-mt-1 -mr-1 rounded p-1.5 text-ink-300 hover:text-ink-100"
        >
          <IconClose size={16} />
        </button>
      </header>

      <p className={cx('border-b border-ink-700 px-4 py-2 text-[11px] leading-snug', demo ? 'text-state-waiting' : 'text-ink-300')}>
        {demo ? t('chat.demoNote') : pt ? 'Perguntas seguem a opção Quem responde nas configurações de voz. Tarefas explícitas são enviadas à sessão de trabalho quando o conector oferecer suporte.' : 'Questions follow Who answers in voice settings. Explicit tasks are sent to the working session when supported by its connector.'}
      </p>

      <LiveVoiceControls key={chatKey} agentKey={chatKey} disabled={demo} />

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3" aria-live="polite">
        {messages.length === 0 && <p className="py-6 text-center text-sm text-ink-400">{t('chat.empty')}</p>}
        {messages.map((m) => (
          <div key={m.id} className={cx('flex flex-col', m.role === 'user' ? 'items-end' : 'items-start')}>
            <span className="mb-0.5 text-[10px] tracking-wide text-ink-400 uppercase">{m.role === 'user' ? t('chat.you') : agent.name}</span>
            <div
              className={cx(
                'max-w-[90%] rounded-2xl px-3 py-2 text-sm leading-snug break-words whitespace-pre-wrap',
                m.role === 'user' ? 'rounded-br-sm bg-brand text-ink-950' : 'rounded-bl-sm bg-ink-800 text-ink-100',
                m.error && 'border border-state-error/60 bg-ink-900 text-state-error',
              )}
            >
              {m.error ? t(m.error) : m.text || (m.pending ? t('chat.typing') : '')}
              {m.pending && m.text && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-ink-300 align-middle" />}
            </div>
          </div>
        ))}
      </div>

      <label className="px-3 pt-2 text-xs text-ink-300">{pt ? 'Mensagem para o agente' : 'Message to agent'}
        <select className="ml-2 rounded border border-ink-700 bg-ink-950 p-1" value={intent} onChange={(e) => setIntent(e.target.value as 'question' | 'task')}>
          <option value="question">{pt ? 'Pergunta · conversa isolada' : 'Question · isolated conversation'}</option>
          <option value="task">{pt ? 'Tarefa · enviar à sessão principal' : 'Task · send to working session'}</option>
        </select>
      </label>
      <form onSubmit={send} className="flex items-end gap-2 border-t border-ink-700 p-3">
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, CHAT_MAX_MESSAGE))}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => e.stopPropagation()}
          rows={2}
          maxLength={CHAT_MAX_MESSAGE}
          placeholder={t('chat.placeholder', { name: agent.name })}
          aria-label={t('chat.placeholder', { name: agent.name })}
          className="min-h-10 flex-1 resize-none rounded-md border border-ink-700 bg-ink-950 px-2.5 py-2 text-sm text-ink-100 placeholder:text-ink-400 focus:border-brand/70 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="rounded-md bg-brand px-3 py-2 text-sm font-medium text-ink-950 transition-opacity disabled:opacity-40"
        >
          {t('chat.send')}
        </button>
      </form>
    </aside>
  );
}
