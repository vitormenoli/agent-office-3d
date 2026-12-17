# Claude Code integration

Agent Office 3D shows your real Claude Code sessions as characters in a 3D office. It does this with
**Claude Code hooks**: small commands that Claude Code runs on lifecycle events (session start, tool
use, subagent start, …). Our hook turns each event into a tiny, privacy-safe message and sends it to
the Agent Office service running on your own computer.

- Works with **Claude Code 2.1.0 or newer** (async hooks, `SubagentStart`/`SubagentStop` and
  `agent_id` in hook payloads). Verified against Claude Code 2.1.336.
- Windows (Git Bash or PowerShell as the hook shell), macOS and Linux.
- Nothing leaves your machine. No telemetry, no cloud.

## How it works

```
Claude Code ──(hook event JSON on stdin)──► node claude-code-hook.mjs --agent-office-3d
                                                  │  whitelists + sanitizes fields locally
                                                  ▼
                      POST http://127.0.0.1:4317/api/events/claude-code
                      header x-agent-office-token: <local token>
                      body { v: 1, source: "hook", ts, payload }
                                                  │
                                                  ▼
                 Agent Office service ── adapter (re-validates) ── OfficeEngine
                                                  │
                                                  ▼ WebSocket /ws
                                         3D office in your browser
```

1. `npm run setup` (or `npm run hooks:install`) copies
   [`integrations/claude-code/hook.mjs`](../integrations/claude-code/hook.mjs) to
   `~/.agent-office-3d/bin/claude-code-hook.mjs` and adds one **async** hook entry per event to the
   Claude Code settings file you choose.
2. Claude Code runs the hook in the background for each event. `async: true` means Claude Code
   never waits for it, so it cannot slow you down.
3. The hook reads the event from stdin, keeps only whitelisted fields, and POSTs them to the local
   service with a 1.5 s timeout. If the service is not running, the hook silently exits.
4. The service's Claude Code adapter
   ([`server/adapters/claude-code/normalize.ts`](../server/adapters/claude-code/normalize.ts))
   validates everything again and feeds the `OfficeEngine`, which derives each character's state.

The hook is a single dependency-free file. It **always** exits with code 0, never prints to stdout,
caps stdin at 1 MiB / 3 s and swallows every error, so a problem on our side can never break or
block Claude Code.

## Events and state mapping

| Claude Code hook | Normalized event | Effect in the office |
| --- | --- | --- |
| `SessionStart` | `session.start` | A character appears at a free desk, state **available** |
| `UserPromptSubmit` | `prompt.submit` | **working** (the prompt itself is never sent) |
| `PreToolUse` | `tool.start` | **working**, shows the tool name. For the `Agent` (legacy `Task`) tool, remembers the task description for the subagent that is about to start |
| `PostToolUse` | `tool.end` | back to **working** if it was waiting (e.g. after a permission prompt) |
| `PostToolUseFailure` | `tool.error` | short red "tool failed" badge + error count. User interrupts are shown as a warning, not an error |
| `PermissionRequest` | `permission.request` | **waiting** (needs you) |
| `PermissionDenied` | `permission.denied` | leaves **waiting** |
| `Notification` | `notification` | `permission_prompt`, `elicitation_dialog`, `elicitation_url_dialog`, `agent_needs_input` → **waiting**; `idle_prompt` → **available** |
| `Stop` | `turn.stop` | **done** (short celebration), then **available** |
| `StopFailure` | `turn.error` | **error** with the category (`rate_limit`, `server_error`, `authentication_failed`, `billing_error`, `unknown`, …) |
| `SubagentStart` | `subagent.start` | A new character (subagent) joins, linked to its parent, with the task title |
| `SubagentStop` | `subagent.stop` | Subagent **done**, then leaves the office |
| `PreCompact` | `compact` | Logged in the activity feed |
| `SessionEnd` | `session.end` | Session and all its subagents **disconnected** at once; subagents removed after a few seconds, the session after 10 minutes |

The adapter also understands `TaskCreated` / `TaskCompleted` (`task.created` / `task.completed`)
for future use; the installer does not register them.

Time-based rules (in the engine): a **working** agent with no events for 5 minutes becomes
**unknown** (never "error"); "done" goes back to "available" after 8 s; finished subagents leave
after ~12 s; a session with **no events at all for 3 hours** (any state except `waiting`, e.g. its terminal was
killed without `SessionEnd`) is **removed** together with its subagents. Activity inside a
subagent keeps its session alive, and a removed session that sends another event simply comes
back. See [architecture.md](architecture.md#state-machine) for the full table.

## Privacy: exactly what is sent

Only these fields, after validation (anything else is dropped by the hook **and** again by the
service):

| Field | Content |
| --- | --- |
| `hook_event_name` | e.g. `PreToolUse` |
| `session_id` | Claude Code session id |
| `cwd` | Project folder path (stays on your machine; the UI shows only the folder name) |
| `agent_id`, `agent_type` | Present only for events inside a subagent |
| `tool_name`, `tool_use_id` | e.g. `Bash`, `Read`, `mcp__github__create_issue` |
| `source`, `reason` | Category words only (e.g. `startup`, `prompt_input_exit`); free text is dropped |
| `notification_type` | e.g. `permission_prompt` |
| `permission_mode`, `is_interrupt`, `model`, `session_title` | Short metadata (title cut at 80 chars) |
| `error_kind` | `StopFailure`: Claude Code's error category. `PostToolUseFailure`: a coarse **local** classification (`not_found`, `permission`, `timeout`, `interrupted`, `invalid_input`, `other`) — the raw error text never leaves the hook process |
| `tool_detail` | Only for the `Agent`/`Task` tool: `description` (max 100 chars) and `subagent_type`. Optionally a file **basename** (see below) |

**Never sent:** prompts, tool inputs (commands, file contents, edits, search patterns, URLs…), tool
outputs, assistant messages (`last_assistant_message`), notification messages, transcript paths and
raw error messages.

Optional: set `"shareFileNames": true` in `~/.agent-office-3d/config.json` to also send the **file
name only** (e.g. `app.ts`, never the folder) for `Read`, `Edit`, `MultiEdit`, `Write` and
`NotebookEdit`. It is off by default.

The service listens on `127.0.0.1` only. Posting events requires the random token stored in
`~/.agent-office-3d/config.json` (created by setup, never printed); reads (`/api/state`, `/ws`) are
limited to loopback `Host` headers and allowed origins.

## Install, uninstall, status

Every command explains exactly which file changes and asks for confirmation. In non-interactive
terminals pass `--yes`. Nothing is ever installed into the user scope without you choosing it.

```bash
# Guided setup (build, config, Claude Code detection, hook installation)
npm run setup

# Install for ONE project (recommended to start) -> <project>/.claude/settings.local.json
# Pass the project folder: npm runs scripts from the agent-office-3d folder, so relative paths
# resolve from there and leaving out --project targets the agent-office-3d folder itself.
npm run hooks:install -- --scope project --project ../my-app
npm run hooks:install -- --scope project --project ../my-app --shared  # <project>/.claude/settings.json (committed to git)

# Install for ALL projects -> ~/.claude/settings.json (or $CLAUDE_CONFIG_DIR/settings.json)
npm run hooks:install -- --scope user

# Advanced: explicit settings file / preview without writing
npm run hooks:install -- --settings-file /path/to/settings.json
npm run hooks:install -- --scope user --dry-run

# Status: where hooks are installed, config path, whether the service is running
npm run hooks:status

# Remove our hooks everywhere they were installed (+ user settings if they contain ours)
npm run hooks:uninstall
npm run hooks:uninstall -- --scope project --project ../my-app
npm run hooks:uninstall -- --purge          # also delete the copied hook script
npm run hooks:uninstall -- --purge-data     # also delete ~/.agent-office-3d

# Remove everything Agent Office 3D installed (hooks, hook script, optionally data)
npm run uninstall
```

After installing, **start a new Claude Code session**: running sessions keep the hooks they loaded
at startup.

### What files change

| Scope | File |
| --- | --- |
| `--scope user` | `~/.claude/settings.json` (respects `CLAUDE_CONFIG_DIR`) — applies to **all** projects |
| `--scope project --project <dir>` | `<project>/.claude/settings.local.json` — personal settings, normally git-ignored; the installer does not edit `.gitignore`, so check `git status` if the file is new |
| `--scope project --project <dir> --shared` | `<project>/.claude/settings.json` — shared with your team via git |
| `--settings-file <path>` | exactly that file |

What is added: for each of the 14 events above, one matcher group:

```json
{ "hooks": [{ "type": "command", "command": "node \"C:/Users/you/.agent-office-3d/bin/claude-code-hook.mjs\" --agent-office-3d", "async": true, "timeout": 10 }] }
```

See [`examples/claude-settings.hooks.example.json`](../examples/claude-settings.hooks.example.json).
The path uses forward slashes and double quotes so the same command works in Git Bash, PowerShell,
bash and zsh. The trailing `--agent-office-3d` is our ownership marker.

Safety rules of the installer:

- Your other settings (`model`, `permissions`, `env`, `statusLine`, …) and your own hooks keep their
  values, and key order is preserved. Installing twice does not duplicate anything.
- The file is rewritten as 2-space-indented JSON with LF line endings, so custom whitespace (tabs,
  4 spaces, CRLF) is normalized, and an empty `"hooks": {}` you had before is gone after uninstall.
  Use the backup in `~/.agent-office-3d/backups/` for a byte-exact restore.
- Uninstall removes only handlers whose command contains `agent-office-3d`, and only drops a
  matcher group / event list / `hooks` object if removing our handler left it empty.
- If a settings file is not valid JSON, nothing is written and you get the file path to fix.
- Writes are atomic (temporary file + rename).
- Installed locations are tracked in `~/.agent-office-3d/installations.json` so uninstall finds them.

### Backups

Before any write, the current file is copied to `~/.agent-office-3d/backups/` as
`<ISO timestamp>-<original path with separators replaced>.json`. If the file did not exist yet, a
small `*.missing.json` marker records that (restoring means deleting the file). To restore, copy a
backup back over the settings file.

## Configuration and environment

`~/.agent-office-3d/config.json` (see [`examples/config.example.json`](../examples/config.example.json)):
`port` (default 4317), `token` (generated), optional `shareFileNames`.

| Variable | Effect |
| --- | --- |
| `AGENT_OFFICE_HOME` | Use another data folder instead of `~/.agent-office-3d` (keep it inside your user profile) |
| `AGENT_OFFICE_PORT` | Override the port (hook, service and the `npm run dev` proxy) |
| `AGENT_OFFICE_DISABLED=1` | The hook does nothing (temporary off switch without uninstalling) |
| `AGENT_OFFICE_DEBUG=1` | The hook prints short diagnostics to stderr (never payload contents) |
| `CLAUDE_CONFIG_DIR` | Claude Code's config folder (user-scope settings live here) |

Debug a hook by hand:

```bash
echo '{"session_id":"test","hook_event_name":"SessionStart","source":"startup","cwd":"/tmp/demo"}' \
  | AGENT_OFFICE_DEBUG=1 node ~/.agent-office-3d/bin/claude-code-hook.mjs
```

## Limitations (honest list)

- **No "thinking" hook.** Claude Code has no event for model reasoning, so a long stretch of
  thinking without tool calls is shown as **working** (from the prompt or last tool).
- **Idle detection** relies on `Stop` and the `idle_prompt` notification. A **working** agent that
  receives no events for 5 minutes becomes **unknown** — never **error**.
- **Killed terminals.** Ctrl+C, closing the terminal or a crash may not emit `SessionEnd`, and
  nothing tells the service the process is gone. Such a session stays at its desk (a **working**
  one turns **unknown** after 5 minutes) and is **removed automatically after 3 hours without
  events**, together with its subagents. To clear it sooner, restart the service (`npm start`).
  A session that is **waiting** on you (a permission prompt or a question) is kept, however long it
  waits; if its terminal was killed mid-prompt it stays until `SessionEnd` or a service restart.
- **Ordering.** Async hooks run in parallel processes, so events can arrive slightly out of order.
  The engine ignores state changes older than the current state, but the activity feed may show
  near-simultaneous events in a slightly different order.
- **Subagent task titles** come from the `Agent` tool's `description`. They are matched to the
  `SubagentStart` that follows by subagent type, then in launch order (FIFO). When several
  subagents of the same type start at once, two titles can occasionally be swapped.
- **Waiting for you** is detected via `PermissionRequest` and `Notification`
  (`permission_prompt`, `elicitation_dialog`, `agent_needs_input`…). Prompts that Claude Code does
  not report through hooks cannot be detected.
- **Errors are only real errors:** `StopFailure` (API/rate limit/auth/billing) and failed tools
  (`PostToolUseFailure`). The office never invents failures from silence.
- Hooks are loaded when a Claude Code session starts; install/uninstall affects new sessions.
- The hook needs `node` on the `PATH` of the shell Claude Code uses for hooks.
- Sessions running before the service started appear on their next event (there is no backfill).

## Troubleshooting

- `npm run hooks:status` — shows where hooks are installed and whether the service answers.
- Nothing appears: make sure `npm start` is running, start a **new** Claude Code session, and run
  `/hooks` inside Claude Code to see that the Agent Office entries are listed.
- Wrong port: the hook, the service and the `npm run dev` proxy all read `config.json`;
  `AGENT_OFFICE_PORT` overrides it (set it where Claude Code is launched too, or the hook keeps
  using the config port).
- If the hook finds no valid `config.json`, or the service is down or answers with an error, the
  hook silently does nothing and exits `0` — Claude Code is never affected.
- Temporarily disable without uninstalling: set `AGENT_OFFICE_DISABLED=1` in the environment that
  launches Claude Code.
