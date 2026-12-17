# Troubleshooting

Start here:

```bash
npm run hooks:status
```

It shows where the Agent Office hooks are installed, which config file is used and whether the
service answers. Most problems are one of the cases below.

## Nothing appears in the office

1. Is the service running? `npm start` must stay open in a terminal. Open
   `http://127.0.0.1:4317/api/health` — it should answer with JSON.
2. Did you start a **new** Claude Code session after installing the hooks? Running sessions keep
   the hooks they loaded at startup.
3. Inside Claude Code, run `/hooks`. You should see entries whose command ends with
   `--agent-office-3d`. If not, install them: `npm run hooks:install`.
4. If you installed for **one project**, Claude Code must be started inside that project folder.
5. Sessions that were already running when the service started appear on their next event (there
   is no backfill).

## Port 4317 is already in use

`npm start` checks the port before building or starting anything:

- If Agent Office 3D is already running there, it just opens it
  (`Agent Office 3D ... is already running at http://127.0.0.1:4317`).
- If another program holds the port, it stops with:

  ```
  Port 4317 is already in use by another program (it is not Agent Office 3D).
  ```

- Find what uses the port:
  - Windows: `netstat -ano | findstr :4317` then `tasklist /FI "PID eq <pid>"`
  - macOS/Linux: `lsof -i :4317`
- Use another port for both the hook and the service:

  ```bash
  # PowerShell
  $env:AGENT_OFFICE_PORT = "4318"; npm start
  # bash / zsh
  AGENT_OFFICE_PORT=4318 npm start
  ```

  For a permanent change, edit `port` in `~/.agent-office-3d/config.json` (the hook, the service
  and the `npm run dev` proxy all read it). If you use the environment variable instead, it must also be set in the
  environment that launches Claude Code, so the hook uses the same port.

## "Dependencies are not installed"

`npm start` and `npm run dev` stop with this message when `node_modules` is missing or incomplete
(for example right after cloning). Run `npm install` in the repository folder and try again.
`npm run setup` runs `npm install` for you when needed.

## Hooks run but no events arrive

Debug the hook by hand (no data leaves your machine; diagnostics never include payload contents):

```bash
# bash / Git Bash / zsh
echo '{"session_id":"test","hook_event_name":"SessionStart","source":"startup","cwd":"/tmp/demo"}' \
  | AGENT_OFFICE_DEBUG=1 node ~/.agent-office-3d/bin/claude-code-hook.mjs
```

```powershell
# PowerShell
$env:AGENT_OFFICE_DEBUG = "1"
'{"session_id":"test","hook_event_name":"SessionStart","source":"startup","cwd":"C:/demo"}' |
  node "$HOME/.agent-office-3d/bin/claude-code-hook.mjs"
Remove-Item Env:AGENT_OFFICE_DEBUG
```

Typical messages:

| Message | Meaning / fix |
| --- | --- |
| `POST -> HTTP 202` (or another 2xx) | Works — a "test" character should appear |
| `service unreachable (ECONNREFUSED)` | The service is not running, or is on another port |
| `POST -> HTTP 401` / `403` | Token mismatch: the hook and the service read different `config.json` files (check `AGENT_OFFICE_HOME`) |
| `no valid config.json found` | Run `npm run setup` |
| `disabled via AGENT_OFFICE_DISABLED=1` | Unset `AGENT_OFFICE_DISABLED` |

To see hook diagnostics during a real Claude Code session, start Claude Code with
`AGENT_OFFICE_DEBUG=1` set and look at Claude Code's debug output (`claude --debug`), which
includes hook stderr.

## `node` is not found by the hook shell

Claude Code runs hook commands through a shell that may not load the same `PATH` as your
interactive terminal.

- **Windows:** Claude Code typically uses Git Bash. Open Git Bash and run `node --version`. If it
  fails, reinstall Node.js with "Add to PATH" checked, or add `C:\Program Files\nodejs` to your
  user `PATH`, then restart Claude Code.
- **macOS/Linux with nvm/fnm/asdf:** the hook shell is non-interactive. Set a default version
  (`nvm alias default 22`) and make sure your version manager is initialized in a file that
  non-interactive shells read (e.g. `~/.zshenv`), or install Node.js system-wide.

## Git Bash vs PowerShell

- The commands in this repository are identical in both shells.
- The installed hook command uses forward slashes and double quotes
  (`node "C:/Users/you/.agent-office-3d/bin/claude-code-hook.mjs" --agent-office-3d`), which works
  in Git Bash, PowerShell and cmd.
- Setting environment variables differs: Git Bash `export AGENT_OFFICE_DEBUG=1`, PowerShell
  `$env:AGENT_OFFICE_DEBUG = "1"`.
- PowerShell error `npm.ps1 cannot be loaded because running scripts is disabled`: use `npm.cmd`
  or `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`.

## Firewall prompts

The service binds to `127.0.0.1` (loopback) only and is not reachable from your network. Windows
Defender Firewall or macOS normally do not prompt for loopback-only servers; if they do, you can
safely **deny** network access — local connections keep working. Do not use `--allow-remote`
unless you understand the risk (see [SECURITY.md](../SECURITY.md)).

## The office is black / "WebGL" errors

The 3D office needs WebGL.

- Enable hardware acceleration (Chrome/Edge: *Settings → System → Use graphics acceleration when
  available*; Firefox: *Settings → Performance*), then restart the browser.
- Check `chrome://gpu` (or `edge://gpu`) — WebGL should be "Hardware accelerated".
- Update your GPU drivers; some remote-desktop and VM sessions disable WebGL.
- Lower the **Quality** setting in the office settings on older machines.

## "Service offline" overlay in live mode

The office shows an overlay when it cannot reach the local service, and reconnects automatically.

- Start (or restart) `npm start`; keep the tab open — it reconnects on its own.
- Use **Retry now** to reconnect immediately, or **Open demo mode** to explore without the service.
- If you opened the page from another address (for example a LAN IP), use
  `http://127.0.0.1:4317/#/office` instead: the service only accepts loopback hosts.

## Agents stuck in "unknown"

`unknown` means "not enough information", never "error". A working agent becomes `unknown` after
5 minutes without events, for example:

- a long reasoning step without tool calls (there is no "thinking" hook);
- a terminal closed or killed with Ctrl+C, which may skip `SessionEnd`.

The next event from that session brings it back to its real state.

## Characters of closed sessions are still in the office

When a session ends normally (`/exit`, `SessionEnd`), its character and all its subagents switch to
**disconnected** at once, subagents leave after a few seconds and the session after 10 minutes.

A terminal that was killed or closed may never send `SessionEnd`, so the service cannot know the
session is gone. Such a character stays at its desk (as `unknown` if it was working) and is
**removed automatically after 3 hours without any event** — it is removed, not shown as an error.
(A session in the `waiting` state, blocked on a permission prompt or a question, is kept.)
If you do not want to wait, restart the service (Ctrl+C, then `npm start`); the browser tab
reconnects on its own. A session that is still alive but was silent for 3 hours reappears on its
next event. One whose terminal was killed while `waiting` stays until `SessionEnd` or a service
restart.

## Invalid settings JSON

```
<path>/settings.json is not valid JSON (...). Nothing was changed. Fix the file (or restore it from a backup) and try again.
```

The installer never writes to a settings file it cannot parse — nothing was changed. Open the file
it names, fix the JSON (a trailing comma or a missing quote is typical), then run
`npm run hooks:install` again. Backups of every file we modified are in
`~/.agent-office-3d/backups/`.

## Temporarily disable Agent Office

Set `AGENT_OFFICE_DISABLED=1` in the environment that launches Claude Code. The hook then exits
immediately without doing anything. Unset it to re-enable. To remove the hooks completely, see
[uninstall.md](uninstall.md).

## Debug logging

| Where | How |
| --- | --- |
| Hook | `AGENT_OFFICE_DEBUG=1` — short diagnostics on stderr, never payload contents |
| Service | `npm start -- --verbose` — logs event kinds and counts, never contents |
| Browser | DevTools console and the **Network → WS** tab for `/ws` messages |

## Still stuck?

Open a [bug report](https://github.com/vitormenoli/agent-office-3d/issues/new?template=bug_report.yml)
with your OS, shell, Node.js and Claude Code versions and the output of `npm run hooks:status`.
**Never paste your token, prompts or private code.**
