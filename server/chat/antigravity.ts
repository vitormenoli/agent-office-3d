import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentChatAdapter } from './types.ts';
import type { SpawnFn } from './claude-code.ts';
import { sendAcpFork } from './antigravity-acp.ts';
import { googleChatPrompt, readGoogleContext, findAntigravityTranscript } from './google-context.ts';

export function findAgyBinary(env: NodeJS.ProcessEnv = process.env): string | null {
  const override = env.AGENT_OFFICE_AGY_BIN;
  const dirs = (env.PATH ?? env.Path ?? '').split(path.delimiter);
  const candidates = [override, ...dirs.map((d) => path.join(d, process.platform === 'win32' ? 'agy.exe' : 'agy'))];
  if (env.LOCALAPPDATA) candidates.push(path.join(env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe'));
  return candidates.find((p): p is string => { try { return !!p && path.isAbsolute(p) && fs.statSync(p).isFile(); } catch { return false; } }) ?? null;
}

import { OBSERVER } from '../../integrations/google/observer.mjs';
export { OBSERVER };

export function createAntigravityChat(opts: { spawnFn?: SpawnFn; resolveBin?: () => string | null; timeoutMs?: number; model?: string; acp?: boolean } = {}): AgentChatAdapter {
  return {
    id: 'antigravity', displayName: 'Google Antigravity', implemented: true,
    async send(req, emit, signal) {
      if (signal.aborted) { emit({ type: 'error', code: 'aborted' }); return; }
      const bin = (opts.resolveBin ?? findAgyBinary)();
      if (!bin) { emit({ type: 'error', code: 'cli_not_found' }); return; }
      if (opts.acp !== false && findAntigravityTranscript(req)?.surface === 'cli') {
        if (await sendAcpFork(req, bin, emit, signal, { timeoutMs: opts.timeoutMs, model: opts.model })) return;
      }
      let dir: string | undefined;
      try {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-chat-'));
        fs.mkdirSync(path.join(dir, '.agents', 'agents'), { recursive: true });
        fs.writeFileSync(path.join(dir, '.agents', 'agents', 'agent-office-observer.md'), OBSERVER);
        const gate = path.join(dir, 'deny-tools.mjs');
        const node = process.execPath;
        if (/["`$%\r\n]/.test(gate + node)) throw new Error('Unsafe executable path');
        fs.writeFileSync(gate, `process.stdout.write(JSON.stringify({decision:'deny',reason:'Agent Office side chat has no tools.'}));`);
        fs.writeFileSync(path.join(dir, '.agents', 'hooks.json'), JSON.stringify({ 'agent-office-chat-deny': {
          PreToolUse: [{ matcher: '.*', hooks: [{ type: 'command', command: `"${node}" "${gate}"`, timeout: 5 }] }],
        } }));
        const args = ['--input-format', 'stream-json', '--agent', 'agent-office-observer', '--disable-slash-commands', '--output-format', 'stream-json', '--print-timeout', '150s', '--settings', JSON.stringify({
          permissions: { deny: ['write_file(*)', 'command(*)', 'mcp(*)', 'read_url(*)', 'execute_url(*)'], allow: [], ask: [] },
        })];
        const model = opts.model ?? req.agent.model;
        if (model) args.push('--model', model);
        // No --resume/--conversation: the original session is never opened for writing.
        const child = (opts.spawnFn ?? ((c, a, o) => spawn(c, a, o)))(bin, args, {
          cwd: dir, env: { ...process.env, AGENT_OFFICE_DISABLED: '1' }, windowsHide: true, shell: false,
        });
        emit({ type: 'start' });
        await new Promise<void>((resolve) => {
          let text = '';
          let result: { status?: string; response?: string } | undefined;
          let verifiedObserver = false;
          let done = false;
          const finish = (code?: 'aborted' | 'timeout' | 'agent_failed') => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            signal.removeEventListener('abort', abort);
            if (code) {
              if (process.platform === 'win32' && child.pid) {
                const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, shell: false, stdio: 'ignore' });
                killer.on('error', () => child.kill());
              } else child.kill();
              emit({ type: 'error', code });
            }
            else {
              try {
                if (!result || !verifiedObserver) throw new Error('Unverified observer');
                if (result.status !== 'SUCCESS' || typeof result.response !== 'string' || !result.response.trim()) throw new Error('No reply');
                emit({ type: 'done', text: result.response.slice(0, 8000) });
              } catch { emit({ type: 'error', code: 'agent_failed' }); }
            }
            resolve();
          };
          const abort = () => finish('aborted');
          const timer = setTimeout(() => finish('timeout'), opts.timeoutMs ?? 180_000);
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
          child.stdout.setEncoding('utf8');
          child.stdout.on('data', (s: string) => {
            if (done) return;
            text += s;
            if (text.length > 1_000_000) return finish('agent_failed');
            let nl: number;
            while ((nl = text.indexOf('\n')) >= 0) {
              const line = text.slice(0, nl); text = text.slice(nl + 1);
              try {
                const event = JSON.parse(line);
                if (event.event === 'init') {
                  // agy 1.5.30 lists the full catalog in init even for tool-free agents.
                  // Verify the selected agent; its empty tool set, deny hook and
                  // permission rules enforce isolation independently of that list.
                  verifiedObserver = event.init?.agent === 'agent-office-observer';
                  if (!verifiedObserver) return finish('agent_failed');
                }
                if (event.event === 'result') result = event.result;
              } catch { /* ignore non-JSON diagnostics */ }
            }
          });
          child.stderr.on('data', () => {});
          child.on('error', () => finish('agent_failed'));
          child.on('close', (code) => finish(code === 0 ? undefined : 'agent_failed'));
          child.stdin.on('error', () => {});
          child.stdin.end(JSON.stringify({ event: 'user', message: { content: googleChatPrompt(req, readGoogleContext(req)) } }) + '\n', 'utf8');
        });
      } catch { emit({ type: 'error', code: 'agent_failed' }); }
      finally {
        // Only the exact freshly generated temp workspace is removed.
        if (dir && path.dirname(dir) === os.tmpdir() && path.basename(dir).startsWith('agent-office-chat-')) {
          try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* Windows process may still hold its cwd briefly. */ }
        }
      }
    },
  };
}
