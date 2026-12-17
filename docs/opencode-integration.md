# OpenCode integration

Agent Office 3D shows your real **OpenCode** sessions (and their subagents) as characters in the
3D office. The integration is a small **OpenCode plugin** that runs inside the OpenCode server:
it watches the session lifecycle through OpenCode's public event stream and its tool hooks, keeps
only whitelisted, sanitized fields and sends them to the local Agent Office service on your
machine.

- Works with **OpenCode 2.6.0 or newer** (V2 plugin API: `ctx.event.subscribe`, `ctx.tool.hook`).
  Verified against OpenCode **2.6.1**.
- Live monitoring only for now: the optional "talk to an agent" chat still requires Claude Code
  (see [Limitations](#limitations-honest-list)).
- Nothing leaves your machine. No telemetry, no cloud, no AI tokens.

## How it works

```
OpenCode server (one plugin instance per project location)
  ├─ ctx.event.subscribe(types)      session lifecycle, permissions, forms, compaction
  └─ ctx.tool.hook("execute.before"/"execute.after")   tool name + status (and whitelisted detail)
                    │  whitelists + sanitizes fields locally (integrations/opencode/sanitize.ts)
                    ▼
        POST http://127.0.0.1:4317/api/events/opencode
        header x-agent-office-token: <local token>
        body { v: 1, source: "hook", ts, payload }
                    │
                    ▼
   Agent Office service ── OpenCode adapter (re-validates) ── OfficeEngine
                    │
                    ▼ WebSocket /ws
            3D office in your browser
```

1. `npm run opencode:install` copies three files from
   [`integrations/opencode/`](../integrations/opencode/) (`index.ts`, `config.ts`, `sanitize.ts`)
   into a dedicated `agent-office-3d` folder inside an OpenCode plugins folder. OpenCode discovers
   plugin folders there automatically — **no `opencode.json(c)` is edited**.
2. The next time the OpenCode server loads that location, it calls the plugin's `setup(ctx)`: the
   plugin subscribes to a fixed list of lifecycle events (never text/reasoning deltas) and
   registers the two tool hooks. Hooks only schedule work; they never await I/O, so they cannot
   slow a tool call down.
3. For every event the plugin reads the session metadata it needs (`ctx.session.get`, cached per
   session; `session.created` / `session.renamed` updates it) and builds a whitelisted payload.
   The POST is fire-and-forget with a 1.5 s timeout. If the service is not running the request
   fails silently and nothing is retried.
4. The service's OpenCode adapter
   ([`server/adapters/opencode/normalize.ts`](../server/adapters/opencode/normalize.ts))
   validates everything again (envelope, ids, charsets, lengths, kinds) and feeds the
   `OfficeEngine`, which derives each character's state.

The plugin has no runtime dependencies beyond Node builtins (`node:fs`, `node:os`,
`node:path`) and the runtime OpenCode itself provides (fetch, `AbortController`). Every handler
is wrapped so an unexpected error can never break an OpenCode session or tool call.

## Events and state mapping

| OpenCode signal | Payload `event` | Normalized event | Effect in the office |
| --- | --- | --- | --- |
| `session.created` (top-level) or the first event seen for an unknown session | `session.start` | `session.start` | A character appears at a free desk, state **available**. Sessions that already existed when the plugin loaded are discovered lazily from their next event |
| `session.inbox.delivered` | `prompt.submit` | `prompt.submit` | **working** (the prompt text is never sent) |
| `tool.execute.before` hook | `tool.start` | `tool.start` | **working**, shows the tool name (`read`, `edit`, `shell`, `execute`, …). For the `subagent` tool (legacy `task`), remembers the task description and requested agent for the child that is about to start |
| `tool.execute.after` hook, `status: "completed"` | `tool.end` | `tool.end` | back to **working** if it was waiting |
| `tool.execute.after` hook, `status: "error"` | `tool.error` | `tool.error` | short red "tool failed" badge + error count. The error text is classified locally (`not_found`, `permission`, `timeout`, `interrupted`, `invalid_input`, `other`) and never forwarded; interrupts are shown as a warning, not an error |
| `session.execution.succeeded` (top-level session) | `turn.stop` | `turn.stop` | **done** (short celebration), then **available** |
| `session.execution.succeeded` (child session) | `subagent.stop` | `subagent.stop` | Subagent **done**, then leaves the office |
| `session.execution.failed` | `turn.error` | `turn.error` | **error** with the category from `error.type` (e.g. `provider.free-limit`, `provider.no-route`) |
| `session.execution.interrupted` (`reason: "user"`) | `tool.error` with `is_interrupt: true` | `tool.error` (interrupt) | warning: the running tool was interrupted; the turn is over. Other reasons (`shutdown`, `superseded`, `inactivity`) are ignored |
| `permission.asked` | `permission.request` | `permission.request` | **waiting** (needs you); the permission action (`edit`, `shell`, `read`, `subagent`, `external_directory`, …) is shown as the tool |
| `permission.replied` with `reply: "once"` / `"always"` | `permission.replied` | `permission.granted` | **working** again — "Permission granted for {tool}" |
| `permission.replied` with `reply: "reject"` | `permission.replied` | `permission.denied` | leaves **waiting** — "Permission denied" |
| `form.created` | `notification` (`notification_type: "agent_needs_input"`) | `notification` | **waiting** (the agent is asking you a question in a form) |
| `session.created` with `parentID` that is not a fork, or the first event of such a child session | `subagent.start` | `subagent.start` | A new character (subagent) joins, linked to its parent, with its agent type (`explore`, `general`, …) and the task title |
| `session.compaction.started` | `compact` | `compact` | Logged in the activity feed |
| `session.deleted` / `session.archived` | `session.end` | `session.end` | Session and all its subagents **disconnected** at once; subagents removed after a few seconds, the session after 10 minutes |

Time-based rules are the same as for Claude Code (in the engine): a **working** agent with no
events for 5 minutes becomes **unknown** (never "error"); "done" goes back to "available" after
8 s; finished subagents leave after ~12 s; a session with **no events at all for 3 hours** is
**removed** together with its subagents. See [architecture.md](architecture.md#state-machine).

## Privacy: exactly what is sent

Only these payload fields, validated by the plugin **and** again by the service (anything else is
dropped):

| Field | Content |
| --- | --- |
| `event` | One of the fixed event names in the table above |
| `session_id` | Top-level OpenCode session id (validated charset, max 128 chars) |
| `agent_id`, `agent_type` | Present only for events inside a subagent / child session |
| `cwd` | Project folder path (stays on your machine; the UI shows only the folder name) |
| `session_title` | Session title if OpenCode provides one (generated by OpenCode from the prompt; cut at 80 chars) |
| `model` | Model id (display only, e.g. `deepseek-v4.1-flash`) |
| `tool_name`, `tool_use_id` | e.g. `read`, `subagent`, `execute` and the tool call id |
| `reply` | `once`, `always` or `reject` |
| `reason` | Category word only (`deleted`, `archived`) |
| `notification_type` | `agent_needs_input` |
| `is_interrupt`, `error_kind` | Boolean. `tool.error`: coarse **local** classification (`not_found`, `permission`, `timeout`, `interrupted`, `invalid_input`, `other`). `turn.error`: OpenCode's machine category `error.type` (e.g. `provider.free-limit`) |
| `tool_detail` | Only for the `subagent` / legacy `task` tool (and `subagent.start`): the task `description` (max 100 chars) and requested agent type (max 64 chars). Optionally a file **basename** (see below) |

**Never sent:** prompts, tool inputs (Code Mode `code`, commands, file contents, edits, search
patterns, URLs, MCP arguments, subagent prompts), tool outputs, assistant messages, permission
resource lists, form titles/answers, reasoning/text deltas, and raw error messages or response
bodies.

Optional: set `"shareFileNames": true` in `~/.agent-office-3d/config.json` to also send the **file
name only** (e.g. `app.ts`, never the folder) for the `read`, `write` and `edit` tools. It is off
by default.

OpenCode loads one plugin instance per project location, and every instance receives the same
server event stream (tool hooks may also run on more than one instance). All instances in one
server process therefore share their bookkeeping — session metadata, started/emitted flags,
caches and bounded dedupe sets keyed by event id and tool call id — so an event or tool call is
reported once, never once per location. A plugin instance also ignores event-stream events whose
location names a different project folder. The service listens on `127.0.0.1` only and requires
the random token from `~/.agent-office-3d/config.json`.

## Install, uninstall, status

Every command explains exactly which folder changes and asks for confirmation. In non-interactive
terminals pass `--yes`. Nothing is written to your OpenCode configuration files.

```bash
# Install for ALL OpenCode projects (recommended)
npm run opencode:install -- --scope user

# Install for ONE project only: <project>/.opencode/plugins/agent-office-3d/
npm run opencode:install -- --scope project --project ../my-app

# Advanced: explicit folder / preview without writing
npm run opencode:install -- --plugin-dir /path/to/plugins/agent-office-3d
npm run opencode:install -- --scope user --dry-run

# Status: where the plugin is installed, whether it matches this checkout, is the service up
npm run opencode:status

# Remove the plugin folder (other plugins and your config stay)
npm run opencode:uninstall -- --scope user
npm run opencode:uninstall -- --scope project --project ../my-app
npm run opencode:uninstall                # checks the user folder and the current project

# Remove everything Agent Office installed (Claude Code hooks + OpenCode plugin)
npm run uninstall
```

After installing, **restart the OpenCode server** (or open a new session so the location loads
its plugins), make sure the office is running (`npm start`) and use OpenCode normally. Check
`npm run opencode:status` any time.

### What files change

| Scope | Folder |
| --- | --- |
| `--scope user` | `<config dir>/plugins/agent-office-3d/` — `<config dir>` is `$OPENCODE_CONFIG_DIR`, else `$XDG_CONFIG_HOME/opencode`, else `~/.config/opencode` |
| `--scope project --project <dir>` | `<project>/.opencode/plugins/agent-office-3d/` — only that project; can be committed to git and shared (it contains no personal paths or tokens) |
| `--plugin-dir <path>` | exactly that folder |

The folder holds the three files copied from `integrations/opencode/`: `index.ts` (plugin entry),
`config.ts` (config lookup), `sanitize.ts` (whitelist helpers). Setup also creates
`~/.agent-office-3d/config.json` with a random token if it does not exist yet (the same file the
service and the Claude Code hook use).

Safety rules of the installer:

- `opencode.json` / `opencode.jsonc` and every other plugin are left untouched.
- Installing twice does not duplicate anything; the second run reports "already installed and up
  to date".
- Before replacing an existing copy, the old folder is copied to `~/.agent-office-3d/backups/` as
  `<ISO timestamp>-opencode-plugin`.
- Files are written to a temporary sibling folder and renamed into place.
- Uninstall only deletes a folder whose `index.ts` carries our plugin id marker; a folder with
  the same name that is not ours is reported and left untouched.
- `npm run opencode:status` compares the installed files with this repository copy.

## Configuration and environment

`~/.agent-office-3d/config.json`: `port` (default 4317), `token` (generated), optional
`shareFileNames`.

| Variable | Effect |
| --- | --- |
| `AGENT_OFFICE_HOME` | Use another data folder instead of `~/.agent-office-3d`. The OpenCode server must see it too |
| `AGENT_OFFICE_PORT` | Override the port (plugin, service and the `npm run dev` proxy). Set it where the OpenCode server runs as well |
| `AGENT_OFFICE_DISABLED=1` | The plugin does nothing (temporary off switch without uninstalling). Set it where the OpenCode server runs |
| `AGENT_OFFICE_DEBUG=1` | The plugin prints short diagnostics to stderr (never payload contents). OpenCode server logs receive them |
| `OPENCODE_CONFIG_DIR`, `XDG_CONFIG_HOME` | Where OpenCode's global config (and its `plugins/` folder) lives — respected by the installer |

## Limitations (honest list)

- **Version range.** Built for the OpenCode V2 plugin API; verified against OpenCode 2.6.1. The
  installer warns below 2.6.0. Older 1.x releases use a different plugin API and are not
  supported.
- **Chat is Claude Code only.** The optional "talk to an agent" feature (press **E**) still needs
  a Claude Code session; OpenCode agents do not answer it yet (the `AgentChatAdapter` for
  OpenCode is future work). The service reports which providers can answer chat
  (`ChatInfo.providers`), so the office hides **Talk** and ignores **E** for live OpenCode agents;
  demo mode and simulated agents keep their scripted answers.
- **Restart needed.** OpenCode loads a plugin when a location boots; install/uninstall affects
  the next server start (or next location load).
- **No `SessionEnd` when a client just quits.** Closing the TUI/CLI does not end the session, so
  its character stays at the desk (a **working** one turns **unknown** after 5 minutes) and is
  **removed automatically after 3 hours without events**, together with its subagents. Deleting
  or archiving the session (`session.deleted` / `session.archived`) disconnects it right away.
  Restarting the service clears everything sooner.
- **Background subagents.** When a turn ends while a background subagent is still running,
  OpenCode reports the main turn as succeeded (`done`) and resumes the main session when the
  subagent finishes; the office follows those events, so the main character may celebrate
  briefly and go back to **working** when it resumes.
- **Non-interactive runs** (`opencode run` without a TTY) cannot ask for permission: OpenCode
  auto-rejects the request, so the office shows **waiting** for an instant, then **denied** and a
  failed tool (classified `permission`). That is OpenCode's real behavior, not an office error.
- **Waiting detection** relies on `permission.asked`, `permission.replied` and `form.created`.
  Prompts that OpenCode does not publish as events cannot be detected. After a form is answered
  the agent returns to **working** on its next tool event.
- **Code Mode.** Calls made inside the `execute` tool appear as the `execute` tool (plus whatever
  nested tool calls OpenCode reports separately, e.g. `read`, `glob`, `shell`). Internal helper
  calls that are not tools do not appear.
- **Subagent task titles** come from the `subagent` tool's `description` and the child session
  title. They are matched to the child session by agent type, then in launch order (FIFO); when
  several subagents of the same type start at once, two titles can occasionally be swapped.
- **Errors are only real errors:** `session.execution.failed` (`turn.error`) and failed tools
  (`tool.error`). A permission rejection also produces a failed tool in OpenCode. Silence becomes
  **unknown**, never **error**.
- **Model changes and renames** are tracked from `session.step.started` and `session.renamed`;
  a session that existed before the service started appears on its next event (no backfill).
- **User forks** (`session.forked` / sessions with a `fork` field) are shown as their own
  top-level characters, not as subagents.

## Troubleshooting

- `npm run opencode:status` — shows where the plugin is installed, whether it matches this
  checkout, and whether the service answers (it also warns if the service is running without the
  OpenCode adapter).
- Nothing appears: make sure `npm start` is running, the plugin is installed in the folder
  OpenCode actually reads (`npm run opencode:status`), and the OpenCode server was restarted
  after installing. OpenCode caches locations: quit and reopen it if a new session still shows
  nothing.
- Wrong port: plugin, service and the `npm run dev` proxy all read `config.json`;
  `AGENT_OFFICE_PORT` overrides it (set it where the OpenCode server is launched too).
- For diagnostics run the OpenCode server with `AGENT_OFFICE_DEBUG=1` in its environment; the
  plugin logs short lines prefixed `[agent-office-3d opencode]` to stderr (HTTP status or
  connection errors, never payload contents).
- If no valid `config.json` exists, the plugin silently does nothing (and picks one up within a
  couple of seconds after `npm run setup` creates it).
- Temporarily disable without uninstalling: launch the OpenCode server with
  `AGENT_OFFICE_DISABLED=1`.
