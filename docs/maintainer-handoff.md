# Antigravity integration: maintainer handoff and acceptance status

This is a contribution for review, not a claim of complete Claude Code parity. The primary goal is Antigravity support. Google Live, provider configuration and bundled skills are additional work. No maintainer approval is implied by local test results.

## Implemented and locally verified

- Antigravity/Gemini monitoring adapters and hook installer; separate App/CLI/IDE surface identification and real-session/subagent mapping.
- Native Antigravity App side conversations use a copy of the selected session; CLI uses an ACP fork. Casual conversation is isolated. Explicit tasks can be routed to the original session when its connector supports delivery. Existing Claude Code integration remains available.
- Google Live voice engine is included in the application. Native mode obtains project answers from the native agent; Live receives microphone audio, gives brief acknowledgments and pronounces those answers. It is a two-stage pipeline, not the original agent generating speech directly. Context-based API voice remains a distinct option.
- Voice interruption, canceled-audio suppression, one-time missing-route recovery, utterance deduplication and lossless growing playback queue up to an explicit safety limit. Native answer text is also visible; incremental speech transcript checking cannot guarantee perfect recitation before every sound.
- Encrypted local API profiles and additional-key queue. Anthropic Messages, Gemini and OpenAI-compatible protocols. Temporary rate limits do not mark a key exhausted or rotate it; rotation requires structured evidence of exhausted daily quota/credit.
- `npm run setup` offers Claude Code, Antigravity and Custom; arrow navigation in interactive terminals and explicit flags for unattended use. Native connection reuses the official client's login. API profiles are reusable and separate from voice credentials. API credentials do not create a native harness session or confer an Antigravity login.
- Bundled Superpowers and Emil Markdown skills, pinned source revisions, SHA-256 manifest and MIT licenses. Setup installs discoverable copies and short role-routing rules: Superpowers for orchestration; Emil for interface roles. Foreign or modified skills are preserved and reported. All skill bodies are not injected into every prompt.
- First-person E interaction and third-person agent selection lead to the conversation panel. Windows double-click launcher is included; it is a local-service launcher, not an Electron executable.

## Evidence and its limits

`npm run check`: lint, TypeScript, Vitest and local/Pages production builds. Final local run: **470 passed, 3 skipped, 31 test files**. Skips are platform-dependent symlink installer cases, not untested live features disguised as passing tests. Tests include mocked API authentication, setup in temporary paths with spaces, no printed credentials, bundle integrity/idempotence, preserved foreign configuration, native task isolation and audio/interruption regressions.

Earlier real local runs used Antigravity App Hydrogen High, two CLI subagents Hydrogen Low and Google Live with synthetic public speech as input. CLI subagent forks replied independently without changing original transcript hashes. App interruption followed by a new question completed and preserved the original transcript hash. These observations are local evidence, not reproducible CI or a guarantee for every client release/account.

Observed brief Live acknowledgment: about 0.4–0.8 seconds after the synthetic input file ended. Native first text: about 11–20 seconds after forwarding. Audio cancellation: about 265–267 milliseconds from new synthetic input onset. These are samples with different timing boundaries, not acoustic microphone measurements or service guarantees.

## Implemented but acceptance pending

- Physical microphone/speaker quality, echo cancellation, natural interruption and sustained 15-minute conversations. The user reported fast/clipped speech and failed resumption before the latest fixes; synthetic tests passed afterward, but user acceptance on the physical device is still pending.
- Gemini-based native IDE validation and App-native subagent conversation coverage. App/CLI success does not establish full IDE or every subagent implementation parity.
- Live provider availability, free-tier entitlement, rate limits and model IDs for the maintainer's project. Prior local calls worked, but this is not universal entitlement. Do not enable billing or silently substitute models. Revalidate configured models against official Google documentation and the account.
- Anthropic API and arbitrary custom endpoints against real credentials. Protocol behavior is tested with mocks; no paid Anthropic call was used as evidence.
- Skill compliance by models, global/project discovery on other operating systems and client versions. Installing Markdown/rules is not mechanical enforcement of model behavior.
- Full fresh-user setup and client login experience (arrow selection followed by hidden synthetic key entry was manually exercised on Windows), uninstall/rollback for all new artifacts, macOS/Linux packaging, and CI on GitHub. Temporary-directory automated setup passed; that is narrower than a full novice-user installation.

## Known remaining limitations / audit priorities

1. Native response latency remains substantial. The user requested quicker responses; acknowledgments hide silence but do not solve native generation time. Verify actual streaming opportunities before changing chunking. Do not claim 2–3 second native answers.
2. Native App integration relies on observed private client RPC/sidecar behavior; review authorization, CSRF handling, loopback restrictions, cancellation/cleanup and compatibility with future Antigravity releases. Fail safely when unavailable.
3. Read-only CLI forks require the installed tool-denial gate; verify project-only and user-wide configuration. Do not bypass it to make tests pass.
4. Exact spoken fidelity is best effort and checked incrementally. Review rare late packets, truncated utterances, quota/reconnect behavior and microphone echo on actual devices.
5. Setup modifies the chosen harness configuration and installs skills; App bridge uses shared Antigravity configuration. Review backups, conflict checks, permissions and clear explanation of global effects.
6. Local encrypted storage uses a key on the same machine. This is protection against casual file inspection, not an OS keychain or protection against an attacker with the user's full filesystem access.

## Not implemented in this contribution

- Native Codex/OpenCode connectors, universal browser OAuth for all providers, and a general provider-plugin SDK.
- Managed application orchestrator that autonomously creates a persistent team, per-agent model/reasoning selection, or guaranteed automatic delegation.
- Multi-agent spoken meetings, participant turn arbitration and shared live debate.
- Electron installer/executable, remote-hosted voice, and a guarantee of 100% Claude parity.

## Suggested Claude Code audit sequence

1. Run `npm ci` and `npm run check` in a clean checkout. Review skipped tests and GitHub CI results independently.
2. Read `docs/antigravity-integration.pt-BR.md`, `docs/native-conversation.pt-BR.md`, `docs/live-voice.pt-BR.md`, and `docs/setup-providers-skills.pt-BR.md`.
3. Audit native connector safety and source/fork identity; then run App, CLI and IDE cases with disposable projects and real subagents. Hash original transcripts before/after casual questions; separately confirm explicit task delivery.
4. Run setup separately for Claude native, Antigravity native and each API protocol in disposable home/project directories. Confirm native/API selection, key secrecy, backups, idempotence and foreign configuration preservation.
5. Validate voice with physical devices, five interruptions, short/long answers, stop-only then a new question, temporary limits, disconnect/reconnect and voice changes. Confirm no persistent audio/transcript logs.
6. Reproduce the remaining latency, improve it where supported, then mark individual acceptance items complete with evidence. Keep future team/model/meeting work separate from this contribution's acceptance.

Third-party source attribution and exact revisions: `skills/bundled.json` and `skills/vendor/*/LICENSE`.
