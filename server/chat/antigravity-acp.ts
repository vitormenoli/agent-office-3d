import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { binDir } from '../../scripts/lib/paths.mjs';
import type { ChatRequest } from './types.ts';
import type { ChatStreamEvent } from '../../shared/chat.ts';

type Obj = Record<string, unknown>;
export interface AcpPeer {
  request(method: string, params: Obj): Promise<unknown>;
  close(): void;
}
export type PeerFactory = (bin: string, cwd: string, onText: (text: string) => void, signal: AbortSignal) => AcpPeer;

/** A fork must never rely on the model's read-only instruction alone. */
export function hasReadOnlyGate(project?: string, home = os.homedir()): boolean {
  const file = path.join(binDir(), 'google-hook.mjs');
  try { if (!fs.readFileSync(file, 'utf8').includes('agent-office-read-only-gate-v1')) return false; }
  catch { return false; }
  const candidates = [path.join(home, '.gemini/config/hooks.json'), ...(project ? [path.join(project, '.agents/hooks.json')] : [])];
  const expected = `node "${file.replaceAll('\\', '/')}" --agent-office-3d`;
  return candidates.some((candidate) => {
    try {
      const settings = JSON.parse(fs.readFileSync(candidate, 'utf8').replace(/^\uFEFF/, ''));
      const named = settings['agent-office-3d'];
      return named?.enabled !== false && named?.PreToolUse?.some((g: { matcher?: string; hooks?: { command?: string }[] }) =>
        (g.matcher === '.*' || g.matcher === '*') && g.hooks?.some((h) => h.command === expected));
    } catch { return false; }
  });
}

/** ACP is JSON-RPC over NDJSON. All filesystem, terminal and permission requests are denied. */
export const createAcpPeer: PeerFactory = (bin, cwd, onText, signal) => {
  const child: ChildProcessWithoutNullStreams = spawn(bin, ['acp', '--agent', 'agent-office-observer'], {
    cwd, env: { ...process.env, AGENT_OFFICE_DISABLED: '1', AGENT_OFFICE_READ_ONLY: '1' }, shell: false, windowsHide: true,
  });
  let nextId = 0; let buffer = ''; let closed = false;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  const rejectAll = (error: Error) => { for (const p of pending.values()) p.reject(error); pending.clear(); };
  const write = (value: unknown) => { if (!closed) child.stdin.write(JSON.stringify(value) + '\n'); };
  const close = () => {
    if (closed) return;
    closed = true;
    signal.removeEventListener('abort', close);
    rejectAll(new Error(signal.aborted ? 'aborted' : 'closed'));
    child.stdin.end();
    if (process.platform === 'win32' && child.pid) {
      const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, shell: false, stdio: 'ignore' });
      killer.on('error', () => child.kill());
    } else child.kill();
  };
  signal.addEventListener('abort', close, { once: true });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk;
    if (buffer.length > 2_000_000) { close(); return; }
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1);
      try {
        const j = JSON.parse(line);
        if (typeof j.id === 'number' && pending.has(j.id)) {
          const p = pending.get(j.id)!; pending.delete(j.id);
          if (j.error) p.reject(j.error); else p.resolve(j.result);
        } else if (j.method && j.id !== undefined) {
          if (j.method === 'session/request_permission') write({ jsonrpc: '2.0', id: j.id, result: { outcome: { outcome: 'cancelled' } } });
          else write({ jsonrpc: '2.0', id: j.id, error: { code: -32601, message: 'Office side chat does not provide tools' } });
        } else if (j.method === 'session/update' && j.params?.update?.sessionUpdate === 'agent_message_chunk') {
          const content = j.params.update.content;
          if (content?.type === 'text' && typeof content.text === 'string') onText(content.text);
        }
      } catch { /* stdout may contain non-protocol diagnostics */ }
    }
  });
  child.stderr.on('data', () => {});
  child.stdin.on('error', () => {});
  child.on('error', () => { rejectAll(new Error('agent_failed')); close(); });
  child.on('close', () => { rejectAll(new Error('agent_closed')); closed = true; signal.removeEventListener('abort', close); });
  if (signal.aborted) close();
  return {
    request(method, params) {
      if (closed) return Promise.reject(new Error('closed'));
      return new Promise((resolve, reject) => {
        const id = ++nextId; pending.set(id, { resolve, reject });
        write({ jsonrpc: '2.0', id, method, params });
      });
    }, close,
  };
};

/** false means no paid turn was started: caller may use the bounded observer fallback. */
export async function sendAcpFork(req: ChatRequest, bin: string, emit: (e: ChatStreamEvent) => void, signal: AbortSignal, opts: { peerFactory?: PeerFactory; gate?: () => boolean; timeoutMs?: number; model?: string } = {}): Promise<boolean> {
  if (!(opts.gate ?? (() => hasReadOnlyGate(req.agent.projectPath)))()) return false;
  if (signal.aborted) { emit({ type: 'error', code: 'aborted' }); return true; }
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 180_000);
  const combined = AbortSignal.any([signal, timeout]);
  let reply = ''; let prompted = false;
  const peer = (opts.peerFactory ?? createAcpPeer)(bin, req.agent.projectPath ?? os.tmpdir(), (text) => {
    if (reply.length >= 8000) return;
    const delta = text.slice(0, 8000 - reply.length); reply += delta;
    emit({ type: 'delta', text: delta });
  }, combined);
  try {
    const init = await peer.request('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'Agent Office 3D', version: '0.2.0' } }) as { agentCapabilities?: { sessionCapabilities?: { fork?: unknown } } };
    if (!init.agentCapabilities?.sessionCapabilities?.fork) return false;
    const fork = await peer.request('session/fork', { sessionId: req.agent.agentId ?? req.agent.sessionId, cwd: req.agent.projectPath ?? os.tmpdir(), mcpServers: [] }) as { sessionId?: string };
    if (!fork.sessionId || fork.sessionId === (req.agent.agentId ?? req.agent.sessionId)) return false;
    const sessionId = fork.sessionId;
    const model = opts.model ?? req.agent.model;
    if (model) {
      const variant = model.match(/^(.*)-(low|medium|high|xhigh|max)$/);
      await peer.request('session/set_config_option', { sessionId, configId: 'model', value: variant?.[1] ?? model });
      if (variant) await peer.request('session/set_config_option', { sessionId, configId: 'thought_level', value: variant[2] });
    }
    await peer.request('session/set_mode', { sessionId, modeId: 'default' });
    const prompt = [
      `Answer this separate, read-only office side chat in ${req.locale === 'pt-BR' ? 'Brazilian Portuguese' : 'English'}.`,
      'You have a native fork of the original history. No tools are available. Never edit, run commands, invoke MCP, subagents, workflows or schedules. Answer briefly from memory.',
      ...req.history.map((h) => `${h.role}: ${h.text}`), `User: ${req.message}`,
    ].join('\n');
    emit({ type: 'start' }); prompted = true;
    await peer.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: prompt }] });
    emit(reply.trim() ? { type: 'done', text: reply } : { type: 'error', code: 'agent_failed' });
    return true;
  } catch {
    if (!prompted && !combined.aborted) return false;
    emit({ type: 'error', code: signal.aborted ? 'aborted' : timeout.aborted ? 'timeout' : 'agent_failed' });
    return true;
  } finally { peer.close(); }
}
