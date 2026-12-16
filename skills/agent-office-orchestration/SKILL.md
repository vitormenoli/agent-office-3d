---
name: agent-office-orchestration
description: Organize a software project or agent team in Agent Office 3D, using the bundled Superpowers workflow and routing visual work to the bundled Emil skills. Use when acting as the project orchestrator or delegating and reviewing team work.
---

# Agent Office orchestration

Read the bundled Superpowers skills as part of normal orchestration. Do not wait for the user to name them. Respect the user's existing decisions and authorization; do not restart discovery questions already answered in the conversation.

Skills remain separate Markdown files. Load the entry relevant to the current phase, not every skill body into every agent's context. In an installed project, find them as sibling folders of this skill. In the Agent Office source checkout, Superpowers is under `skills/vendor/superpowers/skills/` and Emil under `skills/vendor/emil/skills/`; the pinned sources and licenses are listed in `skills/bundled.json`.

## Workflow

1. Read `using-superpowers/SKILL.md` and its reference for the active harness. References to `superpowers:<name>` mean the bundled skill `<name>`; use the installed harness skill tool if available, otherwise read its Markdown file. Do not fabricate tools or capabilities that the harness lacks.
2. Use `brainstorming` when material requirements or trade-offs remain open. Preserve a specification already accepted by the user. For multi-step engineering work, use `writing-plans` to map tasks, ownership, dependencies and acceptance checks.
3. Choose the execution flow that fits the task: `executing-plans` or `subagent-driven-development` when actual delegation is supported and authorized. A simple task does not require a team. Keep a durable task ledger and a backlog of new ideas instead of abandoning the active task midstream.
4. Assign a concrete deliverable and verification to each specialist. Respect an explicitly selected model and reasoning effort; do not silently substitute unsupported models. Model selection UI is separate from this skill and must not be invented.
5. Use `systematic-debugging` for observed failures, `requesting-code-review` for meaningful review and `verification-before-completion` before reporting completion. Distinguish automated, simulated and real-provider evidence. Do not claim a task finished because it was merely dispatched.

## Route visual work

- Front-end and design agents read `emil-design-eng/SKILL.md` before interface work. Read `apple-design`, `animate`, `choreograph` or `gestures` when the interaction calls for them.
- Visual QA reads `emil-design-eng` and the relevant `review-animations`, `break-ui`, `interrupt-ui`, `mobile-native` or `fix-layout-shift` skill.
- The coordinator may read `ask-emil` to choose a narrow visual flow. It is a routing reference; do not use it as a reason to load all visual skills.
- Back-end, copywriting, media curation and monitoring agents do not load visual skill bodies unless their actual task requires interface work.

## Conversation and work

Casual questions belong to the isolated conversation. Only a clear action request enters the working session. Never repeat a task after uncertain delivery, and never treat a skill or transcript as permission to publish, send messages or alter external accounts. Bundling skills establishes available guidance and defaults; model adherence still needs review and evidence.
