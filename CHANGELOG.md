# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **OpenCode integration (live monitoring)** — an OpenCode 2.6+ V2 plugin
  (`integrations/opencode/`) that runs inside the OpenCode server, subscribes to lifecycle events
  (`ctx.event.subscribe`) and the tool hooks (`ctx.tool.hook`), resolves session/subagent metadata
  (`ctx.session.get`) and POSTs sanitized payloads to `POST /api/events/opencode`. The new
  OpenCode adapter (`server/adapters/opencode/`) validates everything again. Sessions, subagents
  (child sessions with `parentID`, agent type and task title), tool calls, permission requests and
  replies, forms, compaction, failures and interruption are mapped to the office states.
  `npm run opencode:install | opencode:uninstall | opencode:status`
  (`scripts/hooks-opencode.mjs`) copy/remove the three plugin files in a dedicated
  `agent-office-3d` folder under an OpenCode `plugins/` directory (user or project scope) without
  ever editing `opencode.json(c)`, with backups, dry-run, consent and an ownership check.
  Docs: `docs/opencode-integration.md`.
- New normalized event kind `permission.granted` (and `"opencode"` engine defaults: `oc-` short
  id, "OpenCode" role): leaves `waiting` with an info activity entry when a pending permission is
  allowed. OpenCode's `permission.replied` maps to `permission.granted` (`once` / `always`) or
  `permission.denied` (`reject`). The engine also recognizes OpenCode's `subagent` / legacy
  `task` launcher tools and adopts a subagent task title from `subagent.start` detail when no
  tool call queued it.

### Changed

- `GET /api/chat` now includes `providers` (currently `['claude-code']`): the providers with an
  implemented chat adapter (`server/chat/index.ts` `chatProviderIds`). The office hides **Talk**
  and ignores **E** for live agents of other providers (OpenCode) instead of letting the chat fail
  with `unsupported_provider`; demo mode and simulated agents keep their scripted answers.
- `npm run uninstall` (`scripts/uninstall.mjs`) now also removes the OpenCode plugin folder(s)
  (user config + current project) through `uninstallPlugin`; `--purge-data` still only runs when
  nothing was left behind.
- Landing page: the roadmap lists OpenCode under "Available today" (live monitoring) and the FAQ
  and uninstall copy mention OpenCode and `opencode:*` commands; roadmap lead/tag updated to v0.2.
- OpenCode plugin: bookkeeping (session metadata, started flags, caches and the dedupe sets for
  stream events and tool calls) is now shared process-wide by every plugin instance loaded in one
  OpenCode server. OpenCode loads one instance per project location and each receives the same
  event stream, so with several project locations active the same event could be reported two or
  three times (tripled activity entries and tool counts, duplicate `session.start`).

## [0.2.0] — 2026-12-15

### Added

- **First-person mode** (**F** or *Enter the office*): you walk the office as a character labeled
  **YOU** — WASD, mouse look (pointer lock), Shift to run, arrow keys to turn, Esc to leave.
  Eye-height camera, collision with walls, desks, furniture and other characters (nav grid).
- **See as the agent** (**V** near an agent): the camera moves into the agent's eyes and its
  monitor(s) show its live state — task, tool, file name (only with `shareFileNames`), activity
  log. Never commands or file contents.
- **Talk to an agent** (**E** near an agent, or *Talk* in the detail panel) — **opt-in**
  (`"chat": true` in `config.json`, off by default, never with `--allow-remote`). A read-only,
  throwaway fork of the agent's Claude Code session answers (`claude -p --resume --fork-session
  --no-session-persistence --tools Read,Grep,Glob`), streamed into a balloon over the agent and a
  chat panel; the agent turns to face you. Same-origin token, rate and concurrency limits,
  timeout. Demo mode answers with scripted, clearly marked text. See `docs/agent-chat.md`.
- Smooth 0.5 s camera transitions between the overview, first person and the agent's eyes.
- **"Next versions" board** in the office (Codex, Antigravity, other agents, more maps,
  floors/rooms by project) and `ROADMAP.md` with community credits.
- Code seams for later: `src/office/maps/` (`MapDefinition`, only `office` playable) and
  `server/chat/` (`AgentChatAdapter`; Codex and Antigravity registered as not implemented).

### Changed

- **F** now enters/leaves first person; full screen moved to **Shift + F**.
- One wall poster made room for the roadmap board.

### Dependencies

- Merged Dependabot updates (lint and build tooling, jsdom, ws, fonts, GitHub Actions) and the CSP fix by
  [@vellosuite](https://github.com/vellosuite) (#8).

## [0.1.0] — 2026-12-05

First public release.

### Added

- **3D office**: isometric, fully procedural office with 10 desks and a lounge, built with
  React Three Fiber; one stylized character per agent and per subagent, with deterministic colors.
- **Agent states**: available, working, waiting, done, error, disconnected and unknown, derived by
  the shared `OfficeEngine` state machine. Errors only come from real failure events; inactivity
  becomes `unknown`.
- **Claude Code integration** through official async command hooks (14 events, including
  `SubagentStart` / `SubagentStop`), with a zero-dependency, privacy-preserving hook script.
- **Local service** (`node:http` + `ws`) on `127.0.0.1:4317`: token-protected ingest
  (`POST /api/events/:provider`), Host/Origin checks, rate and size limits, WebSocket stream at
  `/ws`, `GET /api/health` and `GET /api/state`.
- **Provider adapter interface** with the Claude Code adapter; Codex, OpenCode, Gemini CLI and
  OpenClaw registered as planned stubs.
- **Guided setup** (`npm run setup`): Node check, build, local config with a random token, Claude
  Code detection and hook installation for all projects, one project or skip — with backups.
- **Hook management**: `hooks:install`, `hooks:uninstall`, `hooks:status` with `--scope`,
  `--project`, `--yes` and `--dry-run`; `npm run uninstall` with optional `--purge-data`.
- **Demo mode**: in-browser simulator using the same engine, always labeled
  "DEMO MODE — SIMULATED DATA"; `npm run simulate` for simulated traffic to a running service.
- **Office UI**: sidebar with agents grouped by project/session, filters, agent detail panel with
  recent activity, follow camera, camera controls, settings (quality, animations, labels, language),
  offline overlay with automatic reconnect.
- **Landing page** with an interactive demo preview, install tutorial and Claude Code integration
  guide; GitHub Pages build (`npm run build:pages`, demo only).
- **Internationalization**: English and Brazilian Portuguese.
- **Documentation**: installation, troubleshooting, architecture, privacy, uninstall, Claude Code
  integration, adapters, release checklist.
- **CI** (Ubuntu Node 22/24, Windows Node 22) and GitHub Pages deployment workflows, issue and PR
  templates, Dependabot.

[Unreleased]: https://github.com/vitormenoli/agent-office-3d/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/vitormenoli/agent-office-3d/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/vitormenoli/agent-office-3d/releases/tag/v0.1.0
