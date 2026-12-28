# Roadmap

Ideas for the next versions of Agent Office 3D. **Nothing here has a date or a promise** —
it is the list we work from, and it changes as people use the project. The same list hangs on
the **“Próximas versões / Next versions”** board inside the office (left wall, next to the door).

Want something? Open an [issue](https://github.com/vitormenoli/agent-office-3d/issues) — ideas that
come from the community are credited here with the author's handle.

## Shipped

- **Next release** — building view: closed building with a floor per project, stairs, teleport and
  grounds around it (a village around the castle).
- **v0.3** — OpenCode live monitoring (by [@JoaoV1t0r](https://github.com/JoaoV1t0r)), floors by
  folder through `companies` (by [@vellosuite](https://github.com/vellosuite)), and two extra looks
  for the office: castle (by [@jaredoxi](https://github.com/jaredoxi)) and space station.
- **v0.2** — first-person mode (walk the office, collide with walls and desks), “see as the agent”
  (the agent's monitor shows its live task, tool and log), and talking to an agent (opt-in, through
  a read-only copy of its Claude Code session). Office code split so maps and agent adapters can
  be added later.
- **v0.1** — Claude Code adapter with subagents, isometric 3D office, demo mode, EN / PT-BR.

## Next

### More agents

- [ ] **OpenCode chat** — live monitoring shipped in v0.3; talking to an OpenCode agent is still open.
- [ ] **OpenAI Codex** — show Codex CLI sessions in the office (event adapter + chat adapter).
- [ ] **Google Antigravity** — same, for Antigravity agents.
- [ ] **Other agents** — Gemini CLI, OpenClaw… The seams already exist: `server/adapters/`
  (events) and `server/chat/` (`AgentChatAdapter`, chat). The Codex and Antigravity chat adapters
  are registered as *not implemented* stubs.

### More maps

- [ ] **Futuristic office**, **house**, **spaceship**. Maps are registered in
  `src/office/maps/` (`MapDefinition`); today only `office` is playable, the others are
  `planned` entries. The castle and space station of v0.3 are looks of that same office map.

### Organizing many agents

- [ ] **Rooms per project** (floors per folder shipped in v0.3) — suggested by
  [@vellosuite](https://github.com/vellosuite) in
  [#9](https://github.com/vitormenoli/agent-office-3d/issues/9). Idea: inside a
  floor, group agents into rooms by project through a config mapping (or a hook field). To be built in small PRs, each passing `npm run check`.

### Later

- [ ] Character customization and custom office layouts
- [ ] Session replay / timeline
- [ ] Optional desktop notification when an agent is waiting for you

## Thanks

- [@vellosuite](https://github.com/vellosuite) — Content-Security-Policy fix for the demo site
  ([#8](https://github.com/vitormenoli/agent-office-3d/pull/8)) and the floors/rooms idea
  ([#9](https://github.com/vitormenoli/agent-office-3d/issues/9)), and the floors
  implementation ([#18](https://github.com/vitormenoli/agent-office-3d/pull/18)).
- [@JoaoV1t0r](https://github.com/JoaoV1t0r) — OpenCode integration ([#27](https://github.com/vitormenoli/agent-office-3d/pull/27)).
- [@jaredoxi](https://github.com/jaredoxi) — castle look ([#28](https://github.com/vitormenoli/agent-office-3d/pull/28)).
- [@kolinabir](https://github.com/kolinabir) and [@kanalia7355](https://github.com/kanalia7355) — fixes for
  waiting agents and for the busy port on Windows.
