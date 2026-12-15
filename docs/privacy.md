# Privacy

**Short version:** Agent Office 3D has no telemetry, no analytics, no accounts and no cloud. Data
from Claude Code goes from a hook process on your machine to a service on your machine
(`127.0.0.1`) and to a browser tab on your machine. Nothing is sent to the internet — not to the
author, not to Anthropic, not to anyone.

## What the hook reads and what it sends

Claude Code passes each hook a JSON document on stdin. That document can contain sensitive data
(your prompt, tool inputs such as commands and file contents, tool outputs, the last assistant
message, transcript paths). The hook **whitelists** a few fields, validates each one (type,
characters, length) and drops everything else **before** anything leaves the process.

### Sent to `127.0.0.1` only

| Field | Content |
| --- | --- |
| `hook_event_name` | e.g. `PreToolUse` |
| `session_id` | Claude Code session id |
| `cwd` | Project folder path. Stays on your machine; the UI shows only the folder name |
| `agent_id`, `agent_type` | Only for events inside a subagent |
| `tool_name`, `tool_use_id` | e.g. `Bash`, `Read`, `mcp__github__create_issue` |
| `source`, `reason` | Category words only (`startup`, `prompt_input_exit`, …); free text is rejected |
| `notification_type` | e.g. `permission_prompt` |
| `permission_mode`, `is_interrupt`, `model` | Short metadata |
| `session_title` | Session title if Claude Code provides one, cut at 80 characters |
| `error_kind` | `StopFailure`: Claude Code's error category. `PostToolUseFailure`: a coarse **local** classification (`not_found`, `permission`, `timeout`, `interrupted`, `invalid_input`, `other`) |
| `tool_detail` | Only for the `Agent` / `Task` tool: the subagent `description` (max 100 chars) and `subagent_type`. Optionally a file **base name** (see below) |

### Never sent

- your prompts;
- tool inputs: commands, file paths and contents, edits, search patterns, URLs, MCP arguments;
- tool outputs and responses;
- assistant messages and notification messages;
- transcript paths;
- raw error messages (only the category above).

### Opt-in: file names

With `"shareFileNames": true` in `~/.agent-office-3d/config.json`, the hook also sends the **base
name** (e.g. `app.ts`, never the folder) of files used by `Read`, `Edit`, `MultiEdit`, `Write`
and `NotebookEdit`. It is **off** by default.

### Floors by folder

The optional `companies` list in `config.json` is read by the service only. It matches each
session's working directory (already sent by the hook) against the listed folders; the folders are
never sent to the browser, only the company **names**. The hook sends nothing new.

## What the service keeps

- Agent state and a short activity list **in memory only**. Nothing is written to disk; stopping
  the service forgets everything.
- `--verbose` logs event kinds and counts, never contents. The token is never printed.
- `~/.agent-office-3d/` contains your config (port, token), the copied hook script, backups of
  settings files we modified and the list of places where hooks were installed.

## The browser app

- All JavaScript, CSS, fonts (Space Grotesk, JetBrains Mono) and 3D content are bundled. There are
  no CDN requests, remote fonts, remote models or HDR environments.
- Settings (language, quality, animations…) are stored in your browser's `localStorage`.
- In live mode the app only talks to the local service (`/ws` on the same origin).
- The project folder path is used locally for grouping; the UI shows only the folder name by default.

## Demo mode and the hosted website

- Demo mode is a simulator that runs entirely in your browser; its data is fake and always labeled
  **"DEMO MODE — SIMULATED DATA"**.
- The GitHub Pages site (`https://vitormenoli.github.io/agent-office-3d/`) is a static demo-only
  build. It has no backend, never connects to a local service and contains no analytics. GitHub
  itself, as the host, may keep standard server logs under
  [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

## Costs

Agent Office 3D is free and never calls an AI model, so it uses no AI tokens. Your Claude Code
usage is billed by Anthropic exactly as it would be without Agent Office.

## Verifying

Everything above is in the source:

- whitelist and sanitizing: [`integrations/claude-code/hook.mjs`](../integrations/claude-code/hook.mjs)
  (`sanitizePayload`);
- re-validation: [`server/adapters/claude-code/normalize.ts`](../server/adapters/claude-code/normalize.ts);
- tests with real, anonymized payloads: [`tests/`](../tests/).

Run the hook by hand with `AGENT_OFFICE_DEBUG=1` to see what it does (diagnostics never include
payload contents) — see [troubleshooting.md](troubleshooting.md#hooks-run-but-no-events-arrive).
