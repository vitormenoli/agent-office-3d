# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Third person** (**C** in first person): a camera behind your character that stays out of walls
  and furniture; the mouse wheel sets the distance. The choice is remembered.
- **Jump** (**Space**), high enough to get on hedges, benches and crates outside.
- **Drag characters** in the overview: pick up yourself or an agent with the mouse and drop it
  somewhere else. An agent lands and walks back to what it was doing; its state never changes.
- **B** also works while you walk, without leaving first person.

### Changed

- **Each look has its own grounds in the building view**, with a different shape and layout: a city
  block with streets, shops and a basketball court (office); a round island with a moat, a
  drawbridge, a market, a chapel, a windmill and fields inside a palisade (castle); an asteroid with
  craters, a rocket, domes and a solar field (space station).
- Your character (**YOU**) is always visible in the overview.

### Fixed

- Switching the building, the look, the quality or the view no longer leaves your character inside
  a wall, in the air or on a floor that does not exist: it stays where it was, or goes to the
  closest free spot.

## [0.4.0] — 2026-12-28

### Added

- **Building view** (Settings → *Closed building*, or **B**; off by default): the office becomes a
  closed building with one floor per company of `config.json`, or per project when there are none,
  and at least three floors. The overview shows the whole building or one open floor (floor bar,
  Page Up / Page Down, or a click on a window). In first person you walk between four walls, take
  the stairs, leave through the front door and teleport between floors (1–9, 0 for outside).
  Each look has its own grounds: a square with a parking lot, a walled village around the castle,
  a landing deck around the space station.

## [0.3.0] — 2026-12-28

### Added

- **Themes** (Settings → *Look*): the same office as a **castle** (stone walls, battlements, torches
  and banners, by [@jaredoxi](https://github.com/jaredoxi), #28) or as a **space station** (metal
  deck, stars, a ringed planet outside the windows). The original office stays the default, and
  desks, paths and camera are the same in all of them.
- **Floors by folder** (opt-in): a `companies` list in `config.json` gives each company a floor,
  matched by the folder that holds the session. Each floor is a full office with its own desks;
  sessions in no listed folder go to *Other*. A floor bar shows agent counts and who is waiting,
  and picking an agent in the sidebar goes to its floor. No `companies`, no change. Only company
  names reach the browser; the hook sends nothing new (#9).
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
  and uninstall copy mention OpenCode and `opencode:*` commands; roadmap lead/tag updated to v0.3.
- OpenCode plugin: bookkeeping (session metadata, started flags, caches and the dedupe sets for
  stream events and tool calls) is now shared process-wide by every plugin instance loaded in one
  OpenCode server. OpenCode loads one instance per project location and each receives the same
  event stream, so with several project locations active the same event could be reported two or
  three times (tripled activity entries and tool counts, duplicate `session.start`).

### Fixed

- A session waiting on the user (a permission prompt or a question) is no longer removed from the
  office after 3 h of inactivity.
- `npm start` on a busy port (and the other early exits in `scripts/start.mjs`) now exits with the
  intended code on Windows with Node 24 instead of crashing in libuv while the port-probe handle
  was still closing. CI now also runs Windows with Node 24 (#22).
- Agent chat: an empty first result from a resumed session no longer ends the answer with an empty
  balloon, and a Claude Code too old for the model now says so instead of a generic failure (#24).
- The Claude Code hook reports the project root (`CLAUDE_PROJECT_DIR`) instead of the current
  directory, so a `cd` into a subfolder no longer renames the project or breaks the chat (#24).
- Switching from Live to Demo no longer logs a React `removeChild` error (#19).

### Dependencies

- Dependabot updates #31, #36, #37, #38, #40 and #41. three.js 0.188 and TypeScript 7 wait for the
  libraries that depend on them.

### Thanks

- [@JoaoV1t0r](https://github.com/JoaoV1t0r) (OpenCode, #27), [@vellosuite](https://github.com/vellosuite)
  (floors, #18), [@jaredoxi](https://github.com/jaredoxi) (castle, #28),
  [@kolinabir](https://github.com/kolinabir) (#25), [@kanalia7355](https://github.com/kanalia7355)
  (#30), and [@mentorbionline](https://github.com/mentorbionline) and
  [@leonardokarpinski](https://github.com/leonardokarpinski) for the detailed bug reports.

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

[Unreleased]: https://github.com/vitormenoli/agent-office-3d/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/vitormenoli/agent-office-3d/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/vitormenoli/agent-office-3d/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/vitormenoli/agent-office-3d/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/vitormenoli/agent-office-3d/releases/tag/v0.1.0
