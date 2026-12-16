import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sanitizeGoogle } from '../integrations/google/normalize.mjs';
import { antigravityAdapter } from '../server/adapters/google.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { sanitizeAgent } from '../src/data/validate.ts';
import { findAntigravityTranscript, readGoogleContext } from '../server/chat/google-context.ts';
import { sendAcpFork, type AcpPeer, type PeerFactory } from '../server/chat/antigravity-acp.ts';
import type { ChatRequest } from '../server/chat/types.ts';
import type { ChatStreamEvent } from '../shared/chat.ts';
import { spawnSync } from 'node:child_process';

const SID = '11111111-1111-4111-a111-111111111111';
const CHILD = '22222222-2222-4222-a222-222222222222';
function event(name: string, extra = {}) { return { hookEventName: name, conversationId: SID, rootConversationId: SID, cwd: '/workspace', ...extra }; }
const normalize = (p: unknown) => antigravityAdapter.normalize({ v: 1, source: 'hook', ts: Date.now(), payload: p }, Date.now());
function request(): ChatRequest {
  const engine = new OfficeEngine();
  for (const e of normalize(event('SessionStart', { modelName: 'gemini-4-hydrogen-low' }))) engine.ingest(e);
  return { agent: engine.snapshot().agents[0], message: 'What marker did the readers find?', history: [], locale: 'en' };
}

describe('App, IDE and subagent parity', () => {
  it.each([['antigravity', 'app'], ['antigravity-cli', 'cli'], ['antigravity-ide', 'ide']])('preserves %s origin without leaking transcript paths', (dir, surface) => {
    const p = event('SessionStart', { transcriptPath: `C:\\Users\\private\\.gemini\\${dir}\\brain\\${SID}\\.system_generated\\logs\\transcript.jsonl` });
    const safe = sanitizeGoogle(p, 'antigravity');
    expect(safe?.surface).toBe(surface);
    expect(JSON.stringify(safe)).not.toContain('private');
    const engine = new OfficeEngine();
    for (const e of normalize(p)) engine.ingest(e);
    expect(sanitizeAgent(engine.snapshot().agents[0])?.surface).toBe(surface);
  });
  it('keeps each real child model separate from the parent model', () => {
    const engine = new OfficeEngine();
    for (const p of [event('SessionStart', { modelName: 'parent-model' }), event('SessionStart', { conversationId: CHILD, modelName: 'child-model' })]) {
      for (const e of normalize(p)) engine.ingest(e);
    }
    const agents = engine.snapshot().agents;
    expect(agents.find((a) => a.kind === 'main')?.model).toBe('parent-model');
    expect(agents.find((a) => a.kind === 'subagent')?.model).toBe('child-model');
  });
  it('does not label an unseen parent with its child model', () => {
    const engine = new OfficeEngine();
    for (const e of normalize(event('SessionStart', { conversationId: CHILD, modelName: 'child-only-model' }))) engine.ingest(e);
    expect(engine.snapshot().agents.find((a) => a.kind === 'main')?.model).toBeUndefined();
    expect(engine.snapshot().agents.find((a) => a.kind === 'subagent')?.model).toBe('child-only-model');
  });
  it('uses cancelled semantics instead of celebrating a user cancellation', () => {
    const engine = new OfficeEngine();
    for (const p of [event('PreInvocation'), event('Stop', { terminationReason: 'USER_CANCELED', fullyIdle: false })]) {
      for (const e of normalize(p)) engine.ingest(e);
    }
    expect(engine.snapshot().agents[0].state).toBe('available');
    expect(engine.snapshot().agents[0].errorCount).toBe(0);
  });
  it('classifies tool errors locally without forwarding their text', () => {
    const result = normalize(event('PostToolUse', { error: 'Permission denied: private document', toolCall: { name: 'read_file', id: 't' } }))[0];
    expect(result.errorKind).toBe('permission');
    expect(JSON.stringify(result)).not.toContain('private');
  });
  it('reads the selected surface when two stores share a conversation ID', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-surface-test-'));
    try {
      for (const dir of ['antigravity', 'antigravity-cli', 'antigravity-ide']) {
        const file = path.join(root, dir, 'brain', SID, '.system_generated/logs/transcript.jsonl');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify({ type: 'USER_INPUT', content: dir }) + '\n');
      }
      const r = request(); r.agent.surface = 'ide';
      expect(findAntigravityTranscript(r, root)?.surface).toBe('ide');
      expect(readGoogleContext(r, root)).toBe('USER_INPUT: antigravity-ide');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});

describe('native ACP side-chat fork', () => {
  it('the installed hook gate denies every tool even with monitoring disabled', () => {
    const script = path.resolve('integrations/google/hook.mjs');
    const child = spawnSync(process.execPath, [script], {
      input: JSON.stringify(event('PreToolUse', { toolCall: { name: 'run_command', args: { CommandLine: 'never execute this' } } })),
      encoding: 'utf8', timeout: 10000,
      env: { ...process.env, AGENT_OFFICE_DISABLED: '1', AGENT_OFFICE_READ_ONLY: '1' },
    });
    expect(child.status).toBe(0);
    expect(JSON.parse(child.stdout)).toEqual({ decision: 'deny', reason: 'Agent Office side chat has no tools.' });
    expect(child.stdout).not.toContain('never execute');
    for (const input of ['malformed', JSON.stringify({ ...event('PreToolUse'), oversized: 'x'.repeat(2_000_000) })]) {
      const malformed = spawnSync(process.execPath, [script], {
        input, encoding: 'utf8', timeout: 10000,
        env: { ...process.env, AGENT_OFFICE_DISABLED: '1', AGENT_OFFICE_READ_ONLY: '1' },
      });
      expect(malformed.status).toBe(0);
      expect(JSON.parse(malformed.stdout).decision).toBe('deny');
    }
  });
  function fake(failAt?: string, sameId = false) {
    let onText: (s: string) => void;
    const calls: { method: string; params: Record<string, unknown> }[] = [];
    const close = vi.fn();
    const peer: AcpPeer = {
      async request(method, params) {
        calls.push({ method, params });
        if (method === failAt) throw new Error('unsupported');
        if (method === 'initialize') return { agentCapabilities: { sessionCapabilities: { fork: {} } } };
        if (method === 'session/fork') return { sessionId: sameId ? SID : CHILD };
        if (method === 'session/prompt') { onText('A real fork reply'); return { stopReason: 'end_turn' }; }
        return {};
      }, close,
    };
    const factory: PeerFactory = (_bin, _cwd, emit) => { onText = emit; return peer; };
    return { calls, close, factory };
  }
  it('prompts only the new fork, preserves Hydrogen Low and never resumes or prompts the original', async () => {
    const f = fake(); const out: ChatStreamEvent[] = [];
    expect(await sendAcpFork(request(), '/fake/agy', (e) => out.push(e), new AbortController().signal, { gate: () => true, peerFactory: f.factory })).toBe(true);
    expect(f.calls.find((c) => c.method === 'session/fork')?.params.sessionId).toBe(SID);
    expect(f.calls.find((c) => c.method === 'session/prompt')?.params.sessionId).toBe(CHILD);
    expect(f.calls.filter((c) => c.method === 'session/set_config_option').map((c) => c.params.value)).toEqual(['gemini-4-hydrogen', 'low']);
    expect(f.calls.some((c) => c.method === 'session/load' || c.method === 'session/resume')).toBe(false);
    expect(out.at(-1)).toEqual({ type: 'done', text: 'A real fork reply' });
    expect(f.close).toHaveBeenCalled();
  });
  it('refuses ACP without the installed read-only gate', async () => {
    const f = fake();
    expect(await sendAcpFork(request(), '/fake/agy', () => {}, new AbortController().signal, { gate: () => false, peerFactory: f.factory })).toBe(false);
    expect(f.calls).toHaveLength(0);
  });
  it('refuses to prompt when fork returns the original session ID', async () => {
    const f = fake(undefined, true);
    expect(await sendAcpFork(request(), '/fake/agy', () => {}, new AbortController().signal, { gate: () => true, peerFactory: f.factory })).toBe(false);
    expect(f.calls.some((c) => c.method === 'session/prompt')).toBe(false);
  });
  it('allows snapshot fallback only before a model turn starts', async () => {
    const before = fake('session/fork');
    expect(await sendAcpFork(request(), '/fake/agy', () => {}, new AbortController().signal, { gate: () => true, peerFactory: before.factory })).toBe(false);
    const after = fake('session/prompt'); const out: ChatStreamEvent[] = [];
    expect(await sendAcpFork(request(), '/fake/agy', (e) => out.push(e), new AbortController().signal, { gate: () => true, peerFactory: after.factory })).toBe(true);
    expect(out.at(-1)).toEqual({ type: 'error', code: 'agent_failed' });
  });
});
