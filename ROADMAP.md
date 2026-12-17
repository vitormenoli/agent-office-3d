# Roadmap

Ideas for the next versions of Agent Office 3D. **Nothing here has a date or a promise** —
it is the list we work from, and it changes as people use the project. The same list hangs on
the **“Próximas versões / Next versions”** board inside the office (left wall, next to the door).

Want something? Open an [issue](https://github.com/vitormenoli/agent-office-3d/issues) — ideas that
come from the community are credited here with the author's handle.

## Shipped

- **v0.2** — first-person mode (walk the office, collide with walls and desks), “see as the agent”
  (the agent's monitor shows its live task, tool and log), and talking to an agent (opt-in, through
  a read-only copy of its Claude Code session). Office code split so maps and agent adapters can
  be added later.
- **v0.1** — Claude Code adapter with subagents, isometric 3D office, demo mode, EN / PT-BR.

## Next

### More agents

- [x] **OpenCode** — live monitoring through a native OpenCode 2.6+ plugin (lifecycle events +
  tool hooks: sessions, subagents, permissions, forms, compaction) with its own installer
  (`npm run opencode:install`). An OpenCode **chat** adapter is still open.
- [ ] **OpenAI Codex** — show Codex CLI sessions in the office (event adapter + chat adapter).
- [ ] **Google Antigravity** — same, for Antigravity agents.
- [ ] **Other agents** — Gemini CLI, OpenClaw… The seams already exist: `server/adapters/`
  (events) and `server/chat/` (`AgentChatAdapter`, chat). The Codex and Antigravity chat adapters
  are registered as *not implemented* stubs.

### More maps

- [ ] **Futuristic office**, **house**, **spaceship**. Maps are registered in
  `src/office/maps/` (`MapDefinition`); today only `office` is playable, the others are
  `planned` entries.

### Organizing many agents

- [ ] **Floors per folder, rooms per project** — suggested by
  [@vellosuite](https://github.com/vellosuite) in
  [#9](https://github.com/vitormenoli/agent-office-3d/issues/9). Idea: group agents on floors by
  folder through `companies` in `config.json`, and into rooms by project through a config mapping
  (or a hook field). To be built in small PRs, each passing `npm run check`.

### Later

- [ ] Character customization and custom office layouts
- [ ] Session replay / timeline
- [ ] Optional desktop notification when an agent is waiting for you

## Thanks

- [@vellosuite](https://github.com/vellosuite) — Content-Security-Policy fix for the demo site
  ([#8](https://github.com/vitormenoli/agent-office-3d/pull/8)) and the floors/rooms idea
  ([#9](https://github.com/vitormenoli/agent-office-3d/issues/9)).
