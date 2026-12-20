# Crew: fixed characters for your own agents

By default every agent gets a generated name, color and look. A crew file gives the subagents of
your projects a fixed identity, matched by their **real agent type** (the `name` in
`.claude/agents/*.md`, reported by Claude Code hooks as `agent_type`). It also sets the office sign.

```bash
npm run crew:import -- --project ../my-app --sign "MY TEAM"
npm run crew:import -- --project ../my-app --looks warrior,smith   # choose designs, in file order
```

The importer only **reads** the project. It writes `~/.agent-office-3d/crew.json`; run it again for
other projects to merge their agents. Restart Agent Office 3D to apply changes.

```json
{
  "version": 1,
  "sign": "MY TEAM",
  "agents": {
    "code-reviewer": { "name": "Code Reviewer", "look": "chief", "color": "#7FB8FF" }
  }
}
```

- `look`: `strategist`, `warrior`, `scholar`, `brawler`, `chief` or `smith`.
- `name`, `look`, `color` (`#rrggbb`), `role` and `title` are optional. `sign` takes up to 40 characters.
- `role` is the technical role: the importer copies the first two sentences of the definition's
  `description` and refreshes it on every import. `title` is an optional friendly description you
  write yourself; it never changes the technical role.
- `--only a,b,c` imports just those types (e.g. to leave out a main-session identity such as
  `berk-principal`). The order of `agents` in the file is the order of the desks.
- The same type in two projects shares one identity. Without the file nothing changes.

## Crew mode

When the crew file lists at least one agent, the live office runs in **crew mode**:

- Every member is always in the room, at its own fixed desk (in file order), and never wanders.
  The office has 10 desks: members past the 10th are not drawn, so keep the crew at 10 or fewer.
- Its state comes **only** from real events of its subagent instances (`SubagentStart`, tools,
  permission prompts, `SubagentStop`…). With several instances running, the most urgent wins:
  waiting > working > error > unknown.
- **Available** means no instance of that agent is running. After a normal finish (`SubagentStop`)
  the member shows **done** for 3 minutes; the last task and its outcome (finished or stopped early)
  stay in the detail panel. Interrupted instances are not counted as finished, and a later
  interruption of another instance does not erase a finish that is still within the window
  (an active instance always takes precedence).
  *Provisional:* the 3-minute window (`crewDoneHoldMs`) is a technical choice that has not been
  validated by the owner yet; it may change.
- Main sessions and agents outside the crew are not drawn in the room: they are listed in the
  **command** panel of the sidebar. A main session is shown as "Main session" ("Sessão principal"),
  not with a generated name; its short id tells sessions apart.
- Agents outside the room have no desk: their detail panel shows no desk and no camera controls.
  In a main session's detail panel, the subagents that belong to the crew are listed as their
  crew member (once per member), never as a hidden instance; the activity log does the same.
- Crew members have no chat: a member aggregates instances and has no session of its own, so
  the "Talk" button and the first-person "E" prompt are not offered for it. Agents with a real
  session (main sessions in the command panel) keep their chat.
- The first-person "you" avatar is not drawn in crew mode: only the crew is in the room. It
  stays in the normal (non-crew) mode.
- Counters and history live in memory: they reset when the service restarts.
- Demo mode is unchanged.
