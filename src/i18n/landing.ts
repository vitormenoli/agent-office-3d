import type { Messages } from './index.ts';

/**
 * Landing page copy (EN + PT-BR). The slogan lives in common.ts (brand.slogan)
 * and stays in English in both languages on purpose.
 */
export const landingMessages: Messages = {
  en: {
    'landing.a11y.newTab': 'opens in a new tab',

    'landing.copy.action': 'Copy',
    'landing.copy.done': 'Copied!',
    'landing.copy.failed': 'Copy failed',
    'landing.copy.failedHint': 'Your browser blocked clipboard access. Select the text and press Ctrl+C (Cmd+C on macOS).',

    'landing.nav.label': 'Main',
    'landing.nav.home': 'Agent Office 3D — back to top',
    'landing.nav.skip': 'Skip to content',
    'landing.nav.features': 'Features',
    'landing.nav.how': 'How it works',
    'landing.nav.install': 'Install',
    'landing.nav.claude': 'Claude Code',
    'landing.nav.faq': 'FAQ',
    'landing.nav.roadmap': 'Roadmap',
    'landing.nav.github': 'Agent Office 3D on GitHub',
    'landing.nav.openOffice': 'Open office',
    'landing.nav.openMenu': 'Open menu',
    'landing.nav.closeMenu': 'Close menu',
    'landing.nav.language': 'Language',

    'landing.hero.description':
      'Watch your AI coding agents work as characters in a 3D office, in real time. Agent Office 3D listens to Claude Code hooks on your own machine and turns every session, subagent and tool call into something you can see at a glance.',
    'landing.hero.cta.demo': 'Try Live Demo',
    'landing.hero.cta.start': 'Get Started',
    'landing.hero.cta.github': 'View on GitHub',
    'landing.hero.trust': 'Open source · MIT · Local-first · No telemetry',
    'landing.hero.tagOss': 'open source',
    'landing.hero.terminal.label': 'Example: Claude Code hook events and the office state they produce',
    'landing.hero.terminal.caption':
      'Illustration: SessionStart makes an agent available; prompts and tools make it work; permission requests make it wait; Stop marks it done.',
    'landing.hero.terminal.listening': 'agent office listening on',
    'landing.hero.terminal.subagents': '3 new characters',

    'landing.preview.title': 'Interactive preview of the 3D office (simulated data)',
    'landing.preview.loading': 'loading 3D office',
    'landing.preview.load': 'Load 3D preview',
    'landing.preview.noWebgl':
      'The 3D preview needs WebGL, which seems to be disabled or unavailable in this browser. Enable hardware acceleration and reload.',
    'landing.preview.caption':
      'Everything in this window is simulated in your browser — no server, no network. Simulated agents start, work, wait for approval and finish, just like real Claude Code sessions in live mode.',
    'landing.preview.open': 'Open full demo',
    'landing.preview.failed': 'The 3D preview could not be loaded. Reload the page or open the full demo.',
    'landing.preview.reload': 'Reload page',

    'landing.features.kicker': 'features',
    'landing.features.title': 'Everything your agents are doing, at a glance',
    'landing.features.lead':
      'A terminal is great for one agent. When you run several sessions and subagents at once, a room full of characters tells you more in a second than ten scrolling logs.',
    'landing.features.realtime.title': 'Real-time from real hooks',
    'landing.features.realtime.body':
      'Driven by official Claude Code hook events — sessions, prompts, tool calls, permission prompts, subagents — streamed over a local WebSocket.',
    'landing.features.characters.title': 'A character per agent and subagent',
    'landing.features.characters.body':
      'Every session gets its own desk and color. Subagents join the office linked to their parent, with their task title, and leave when they finish.',
    'landing.features.states.title': 'Honest states',
    'landing.features.states.body':
      'Available, working, waiting for you, done, error, disconnected and unknown. Errors only come from real failure events — silence is never shown as an error.',
    'landing.features.sessions.title': 'Many sessions, many projects',
    'landing.features.sessions.body':
      'Run Claude Code in several terminals and repositories. Filter the office by project or session and see who needs your attention first.',
    'landing.features.privacy.title': 'Private and local-first',
    'landing.features.privacy.body':
      'No telemetry, no cloud, no account. Prompts, commands, file contents and responses never leave the hook. The service listens on 127.0.0.1 only.',
    'landing.features.demo.title': 'Demo mode in the browser',
    'landing.features.demo.body':
      'Try everything without installing anything. The demo runs fully client-side and is always clearly labeled as simulated data.',
    'landing.features.camera.title': 'Camera, focus and follow',
    'landing.features.camera.body':
      'Orbit, zoom and pan the isometric office, click a character for details and recent activity, or follow it as it walks around.',
    'landing.features.i18n.title': 'English and Portuguese',
    'landing.features.i18n.body': 'The whole interface is available in English and Brazilian Portuguese, switchable at any time.',
    'landing.features.open.title': 'Open source, built for adapters',
    'landing.features.open.body':
      'MIT licensed. A small adapter interface normalizes provider events, so Codex, OpenCode, Gemini CLI and OpenClaw can plug into the same office.',

    'landing.how.kicker': 'how it works',
    'landing.how.title': 'From a hook event to a character on screen — all on your machine',
    'landing.how.lead':
      'Four small pieces, no cloud in between. Each one does a single job and refuses anything it does not understand.',
    'landing.how.diagramLabel': 'Data flow: Claude Code hooks, local service, WebSocket, 3D office',
    'landing.how.hooks.where': 'claude code',
    'landing.how.hooks.title': 'Claude Code hooks',
    'landing.how.hooks.body':
      'An async command hook runs on each lifecycle event, keeps only whitelisted fields and posts a tiny envelope with your local token.',
    'landing.how.service.where': 'node service',
    'landing.how.service.title': 'Local service',
    'landing.how.service.body':
      'A Node.js service on 127.0.0.1 checks the token, Host and Origin, then an adapter normalizes the event for the state engine.',
    'landing.how.socket.where': 'websocket',
    'landing.how.socket.title': 'WebSocket stream',
    'landing.how.socket.body':
      'The engine derives each agent’s state and pushes snapshots and changes to the browser. Clients can only ping — they never control anything.',
    'landing.how.office.where': 'browser',
    'landing.how.office.title': '3D office',
    'landing.how.office.body':
      'React Three Fiber renders the office: characters walk to their desks, type, wait, celebrate and leave as events arrive.',
    'landing.how.note.loopback.title': 'loopback only',
    'landing.how.note.loopback.body':
      'The service binds to 127.0.0.1 and rejects requests without the random local token. Nothing is reachable from your network by default.',
    'landing.how.note.engine.title': 'one engine, two modes',
    'landing.how.note.engine.body':
      'The same state machine runs in the service (live mode) and in your browser (demo mode), so the demo behaves exactly like the real thing.',
    'landing.how.note.async.title': 'never blocks claude code',
    'landing.how.note.async.body':
      'Hooks are async, time out quickly, always exit with code 0 and stay silent. If the office is not running, nothing happens.',
    'landing.how.more': 'Components, security model and state machine in',

    'landing.install.kicker': 'install',
    'landing.install.title': 'Up and running in a few minutes',
    'landing.install.lead':
      'Clone the repository, run the guided setup and start the office. The commands are the same in PowerShell, Git Bash, macOS and Linux.',
    'landing.install.step': 'Step {n}',
    'landing.install.asideLabel': 'Requirements and notes',
    'landing.install.clone.title': 'Get the code',
    'landing.install.clone.body': 'Clone the repository and install the dependencies.',
    'landing.install.setup.title': 'Run the guided setup',
    'landing.install.setup.body':
      'Checks Node.js (>= 20.19), builds the app, creates ~/.agent-office-3d/config.json with a random local token and asks where to install the Claude Code hooks. Your settings file is backed up before anything changes.',
    'landing.install.setup.scope.user': 'All projects — your user settings (~/.claude/settings.json).',
    'landing.install.setup.scope.project': 'One project — <project>/.claude/settings.local.json, just for you.',
    'landing.install.setup.scope.skip': 'Skip — install later with npm run hooks:install, or use demo mode only.',
    'landing.install.start.title': 'Start the office',
    'landing.install.start.body': 'Starts the local service on http://127.0.0.1:4317 (loopback only) and opens the office in your browser.',
    'landing.install.start.note': 'Keep this terminal open while you work. Stop it with Ctrl+C — Claude Code keeps working normally without it.',
    'landing.install.session.title': 'Start a new Claude Code session',
    'landing.install.session.body':
      'Open a new Claude Code session in another terminal. Sessions that were already running keep the hooks they loaded at startup, so restart them to see them in the office.',
    'landing.install.req.title': 'Requirements',
    'landing.install.req.any': 'any recent version',
    'landing.install.req.liveOnly': 'live mode',
    'landing.install.req.browser': 'Modern browser',
    'landing.install.win.title': 'Windows notes',
    'landing.install.win.shells': 'Works in PowerShell, Windows Terminal and Git Bash. Commands are identical in all of them.',
    'landing.install.win.policy': 'If PowerShell says "npm.ps1 cannot be loaded because running scripts is disabled", use npm.cmd instead, e.g.',
    'landing.install.win.node':
      'Claude Code runs hooks through its own shell. If characters never appear, make sure node is on the PATH of that shell (node --version in Git Bash).',
    'landing.install.win.firewall':
      'The service listens on 127.0.0.1 only, so no firewall exception is needed. If Windows asks anyway, you can safely deny public network access.',
    'landing.install.more.title': 'Useful commands',
    'landing.install.cmd.status': 'Where hooks are installed and whether the service is running.',
    'landing.install.cmd.install': 'Install hooks for one project only — replace the path (add --dry-run to preview).',
    'landing.install.cmd.uninstallHooks': 'Remove only the Agent Office hooks, with backups.',
    'landing.install.cmd.uninstall': 'Remove everything Agent Office installed (optional --purge-data).',
    'landing.install.cmd.simulate': 'Send clearly simulated events to a running service.',
    'landing.install.cmd.dev': 'Development mode with hot reload.',

    'landing.claude.kicker': 'claude code integration',
    'landing.claude.title': 'Built on official Claude Code hooks',
    'landing.claude.lead':
      'No patching, no wrappers, no log scraping. Agent Office registers one async hook per lifecycle event and only reads what those events already expose.',
    'landing.claude.installed.title': 'What gets installed',
    'landing.claude.installed.script': 'A single dependency-free hook script, copied to',
    'landing.claude.installed.entries':
      'One async hook entry for each of 14 events in the settings file you choose, marked with "--agent-office-3d" so uninstall removes only ours. Your other settings and hooks are never touched.',
    'landing.claude.installed.config': 'A local config with the port and a random token:',
    'landing.claude.installed.backups': 'A timestamped backup of every settings file before it is modified, in ~/.agent-office-3d/backups/.',
    'landing.claude.scopes.caption': 'Hook installation scopes and the file each one modifies',
    'landing.claude.scopes.scope': 'Scope',
    'landing.claude.scopes.file': 'File',
    'landing.claude.scopes.user': 'All projects',
    'landing.claude.scopes.project': 'One project',
    'landing.claude.scopes.skip': 'Skip',
    'landing.claude.scopes.skipFile': 'nothing is written',
    'landing.claude.uninstall.title': 'Uninstall',
    'landing.claude.uninstall.body':
      'Removes only the hook entries that contain the Agent Office marker, backing up each file first. Add --purge-data to also delete ~/.agent-office-3d.',
    'landing.claude.map.title': 'Event → state mapping',
    'landing.claude.map.caption': 'How Claude Code hook events map to character states',
    'landing.claude.map.event': 'Hook event',
    'landing.claude.map.state': 'State',
    'landing.claude.map.effect': 'What you see',
    'landing.claude.map.noEvents': 'no events',
    'landing.claude.map.sessionStart': 'A character arrives and takes a free desk.',
    'landing.claude.map.working': 'Typing at the desk; the current tool name is shown.',
    'landing.claude.map.subagentStart': 'A new character joins, linked to its parent, with its task title.',
    'landing.claude.map.waiting': 'Permission prompt or question: the agent needs you.',
    'landing.claude.map.stop': 'A short celebration, then back to available. Finished subagents leave the office.',
    'landing.claude.map.toolFailure': 'A brief red “tool failed” badge; the agent keeps working.',
    'landing.claude.map.stopFailure': 'Real API failure (rate limit, auth, billing, server error).',
    'landing.claude.map.sessionEnd': 'The session and its subagents leave.',
    'landing.claude.map.unknown': 'A working agent with no events for 5 minutes. Never shown as an error.',
    'landing.claude.privacy.sentTitle': 'Exactly what is sent (to your own machine)',
    'landing.claude.privacy.sentBody':
      'The hook whitelists these fields, validates each one and drops everything else. The service validates them again.',
    'landing.claude.privacy.detailNote':
      'tool_detail exists only for the Agent/Task tool: the subagent description (max 100 chars) and type. File names are never sent unless you opt in with "shareFileNames": true, and then only the base name.',
    'landing.claude.privacy.neverTitle': 'Never sent',
    'landing.claude.privacy.never.prompts': 'Your prompts',
    'landing.claude.privacy.never.toolInputs': 'Tool inputs: commands, file contents, edits, search patterns, URLs',
    'landing.claude.privacy.never.outputs': 'Tool outputs and responses',
    'landing.claude.privacy.never.messages': 'Assistant and notification messages',
    'landing.claude.privacy.never.transcripts': 'Transcript paths',
    'landing.claude.privacy.never.errors': 'Raw error messages (only a coarse category)',
    'landing.claude.privacy.transport':
      'Everything goes to http://127.0.0.1 with a random local token. There is no telemetry and nothing is sent to the internet.',
    'landing.claude.limits.title': 'Honest limitations',
    'landing.claude.limits.thinking': 'There is no “thinking” hook: long reasoning without tool calls shows as working.',
    'landing.claude.limits.killed':
      'Closing a terminal or Ctrl+C may skip SessionEnd; such sessions become unknown after inactivity and are cleaned up later.',
    'landing.claude.limits.ordering': 'Async hooks run in parallel, so near-simultaneous events can arrive slightly out of order.',
    'landing.claude.limits.titles': 'When several subagents of the same type start at once, two task titles can occasionally be swapped.',
    'landing.claude.limits.newSession': 'Hooks load when a session starts: install or uninstall affects new sessions only.',
    'landing.claude.limits.node': 'The hook needs node on the PATH of the shell Claude Code uses for hooks.',
    'landing.claude.docs': 'Read the full integration guide',

    'landing.faq.kicker': 'faq',
    'landing.faq.title': 'Questions, answered',
    'landing.faq.cost.q': 'Does it cost anything or use AI tokens?',
    'landing.faq.cost.a':
      'No. Agent Office 3D is free and open source, and it never calls any AI model — it only reads hook events. Your Claude Code usage is billed by Anthropic as usual, exactly the same with or without Agent Office.',
    'landing.faq.privacy.q': 'Is my code or are my prompts sent anywhere?',
    'landing.faq.privacy.a':
      'No. The hook drops prompts, commands, tool arguments, file contents and responses before anything leaves the process, and the only destination is the service on 127.0.0.1. There is no telemetry, analytics or external request at runtime.',
    'landing.faq.performance.q': 'Will it slow down Claude Code?',
    'landing.faq.performance.a':
      'No. Hooks are registered as async, so Claude Code never waits for them. The hook has short timeouts, always exits with code 0 and prints nothing. If the office is not running, it simply does nothing.',
    'landing.faq.windows.q': 'Does it work on Windows?',
    'landing.faq.windows.a':
      'Yes — Windows is a first-class target. It works with PowerShell and Git Bash as the hook shell, and also on macOS and Linux. The installer writes paths with forward slashes and quotes so the same command works in every shell.',
    'landing.faq.unknown.q': 'Why does an agent show “unknown”?',
    'landing.faq.unknown.a':
      'Unknown means “not enough information”, not “broken”. It appears when a working agent sends no events for 5 minutes — for example a long reasoning step, or a terminal closed without SessionEnd. The next event brings it back.',
    'landing.faq.demo.q': 'What is the difference between demo and live mode?',
    'landing.faq.demo.a':
      'Live mode shows your real Claude Code sessions through the local service. Demo mode runs a simulator entirely in your browser and is always labeled “DEMO MODE — SIMULATED DATA”. The hosted website only offers demo mode.',
    'landing.faq.providers.q': 'Does it support Codex, Gemini CLI or other agents?',
    'landing.faq.providers.a':
      'Claude Code and OpenCode are supported today. The office is provider-agnostic: adapters for Codex, Gemini CLI and OpenClaw are on the roadmap, and contributions are welcome.',
    'landing.faq.uninstall.q': 'How do I uninstall it?',
    'landing.faq.uninstall.a':
      'Run npm run uninstall. It removes the Agent Office hook entries (backing up each settings file first), the copied hook script and the OpenCode plugin folder; add --purge-data to also delete ~/.agent-office-3d. Then delete the cloned folder. If you only want to drop the OpenCode plugin, use npm run opencode:uninstall.',

    'landing.roadmap.kicker': 'roadmap',
    'landing.roadmap.title': 'Where the office goes next',
    'landing.roadmap.lead':
      'v0.4 turns the office into a building: a floor per project, stairs, teleport, and a village around the castle. The next steps open the office to more agents and more ways to look at their work.',
    'landing.roadmap.now.tag': 'v0.4 · now',
    'landing.roadmap.now.title': 'Available today',
    'landing.roadmap.next.tag': 'next',
    'landing.roadmap.next.title': 'More agents',
    'landing.roadmap.later.tag': 'later',
    'landing.roadmap.later.title': 'More office',
    'landing.roadmap.item.claude': 'Claude Code adapter with subagents',
    'landing.roadmap.item.office': 'Isometric 3D office with 10 desks and a lounge',
    'landing.roadmap.item.states': 'Seven honest agent states',
    'landing.roadmap.item.demo': 'In-browser demo mode',
    'landing.roadmap.item.privacy': 'Local-first, token-protected service',
    'landing.roadmap.item.i18n': 'English and Portuguese (BR)',
    'landing.roadmap.item.codex': 'Codex adapter',
    'landing.roadmap.item.opencode': 'OpenCode adapter, live monitoring (chat adapter next)',
    'landing.roadmap.item.gemini': 'Gemini CLI adapter',
    'landing.roadmap.item.openclaw': 'OpenClaw adapter',
    'landing.roadmap.item.layouts': 'Custom office layouts',
    'landing.roadmap.item.characters': 'Character customization',
    'landing.roadmap.item.replay': 'Session replay and timeline',
    'landing.roadmap.item.notifications': 'Optional desktop notifications when an agent waits for you',
    'landing.roadmap.item.stats': 'Per-session activity stats',
    'landing.roadmap.requestAdapter': 'Request an adapter',
    'landing.roadmap.suggest': 'Suggest a feature',

    'landing.credits.kicker': 'credits',
    'landing.credits.title': 'Created by Vitor Menoli',
    'landing.credits.body':
      'Agent Office 3D started as a simple wish: to see at a glance what every AI agent is doing, without reading ten terminals. Thanks for trying it out.',
    'landing.credits.contribute':
      'Contributions of every size are welcome — bug reports, adapters for other agents, translations, office props, docs. Come say hi in the community Discord.',
    'landing.credits.star': 'Star on GitHub',
    'landing.credits.contributing': 'How to contribute',
    'landing.credits.site': 'Website',
    'landing.credits.discord': 'Community Discord',

    'landing.footer.navLabel': 'Project links',
    'landing.footer.license': 'MIT License',
    'landing.footer.privacy': 'Privacy',
    'landing.footer.security': 'Security',
    'landing.footer.attributions': 'Attributions',
    'landing.footer.changelog': 'Changelog',
    'landing.footer.madeBy': 'Made by',
    'landing.footer.mit': 'Released under the MIT License.',
    'landing.footer.pagesBuild': 'Hosted demo build — no backend, simulated data only.',
    'landing.footer.disclaimer':
      'Agent Office 3D is an independent open source project. It is not affiliated with, endorsed by or sponsored by Anthropic. “Claude” and “Claude Code” are trademarks of Anthropic, PBC. All other trademarks belong to their respective owners.',
  },

  'pt-BR': {
    'landing.a11y.newTab': 'abre em uma nova aba',

    'landing.copy.action': 'Copiar',
    'landing.copy.done': 'Copiado!',
    'landing.copy.failed': 'Falha ao copiar',
    'landing.copy.failedHint': 'O navegador bloqueou a área de transferência. Selecione o texto e pressione Ctrl+C (Cmd+C no macOS).',

    'landing.nav.label': 'Principal',
    'landing.nav.home': 'Agent Office 3D — voltar ao topo',
    'landing.nav.skip': 'Pular para o conteúdo',
    'landing.nav.features': 'Recursos',
    'landing.nav.how': 'Como funciona',
    'landing.nav.install': 'Instalação',
    'landing.nav.claude': 'Claude Code',
    'landing.nav.faq': 'Perguntas',
    'landing.nav.roadmap': 'Roadmap',
    'landing.nav.github': 'Agent Office 3D no GitHub',
    'landing.nav.openOffice': 'Abrir escritório',
    'landing.nav.openMenu': 'Abrir menu',
    'landing.nav.closeMenu': 'Fechar menu',
    'landing.nav.language': 'Idioma',

    'landing.hero.description':
      'Veja seus agentes de IA de programação trabalhando como personagens em um escritório 3D, em tempo real. O Agent Office 3D escuta os hooks do Claude Code na sua própria máquina e transforma cada sessão, subagente e chamada de ferramenta em algo que você entende com um olhar.',
    'landing.hero.cta.demo': 'Experimentar a demo',
    'landing.hero.cta.start': 'Começar',
    'landing.hero.cta.github': 'Ver no GitHub',
    'landing.hero.trust': 'Código aberto · MIT · Local-first · Sem telemetria',
    'landing.hero.tagOss': 'código aberto',
    'landing.hero.terminal.label': 'Exemplo: eventos de hook do Claude Code e o estado que eles geram no escritório',
    'landing.hero.terminal.caption':
      'Ilustração: SessionStart deixa o agente disponível; prompts e ferramentas o colocam para trabalhar; pedidos de permissão o deixam aguardando; Stop marca como finalizado.',
    'landing.hero.terminal.listening': 'agent office ouvindo em',
    'landing.hero.terminal.subagents': '3 novos personagens',

    'landing.preview.title': 'Prévia interativa do escritório 3D (dados simulados)',
    'landing.preview.loading': 'carregando escritório 3D',
    'landing.preview.load': 'Carregar prévia 3D',
    'landing.preview.noWebgl':
      'A prévia 3D precisa de WebGL, que parece estar desativado ou indisponível neste navegador. Ative a aceleração por hardware e recarregue a página.',
    'landing.preview.caption':
      'Tudo nesta janela é simulado no seu navegador — sem servidor, sem rede. Agentes simulados começam, trabalham, aguardam aprovação e terminam, exatamente como sessões reais do Claude Code no modo ao vivo.',
    'landing.preview.open': 'Abrir demo completa',
    'landing.preview.failed': 'Não foi possível carregar a prévia 3D. Recarregue a página ou abra a demo completa.',
    'landing.preview.reload': 'Recarregar página',

    'landing.features.kicker': 'recursos',
    'landing.features.title': 'Tudo o que seus agentes estão fazendo, num relance',
    'landing.features.lead':
      'O terminal funciona bem para um agente. Quando você roda várias sessões e subagentes ao mesmo tempo, uma sala cheia de personagens diz mais em um segundo do que dez logs rolando.',
    'landing.features.realtime.title': 'Tempo real a partir de hooks reais',
    'landing.features.realtime.body':
      'Movido pelos eventos oficiais de hooks do Claude Code — sessões, prompts, ferramentas, pedidos de permissão, subagentes — transmitidos por um WebSocket local.',
    'landing.features.characters.title': 'Um personagem por agente e subagente',
    'landing.features.characters.body':
      'Cada sessão ganha sua mesa e sua cor. Subagentes entram no escritório ligados ao agente principal, com o título da tarefa, e vão embora quando terminam.',
    'landing.features.states.title': 'Estados honestos',
    'landing.features.states.body':
      'Disponível, trabalhando, aguardando você, finalizado, erro, desconectado e desconhecido. Erros só vêm de eventos reais de falha — silêncio nunca vira erro.',
    'landing.features.sessions.title': 'Várias sessões, vários projetos',
    'landing.features.sessions.body':
      'Rode o Claude Code em vários terminais e repositórios. Filtre o escritório por projeto ou sessão e veja quem precisa da sua atenção primeiro.',
    'landing.features.privacy.title': 'Privado e local-first',
    'landing.features.privacy.body':
      'Sem telemetria, sem nuvem, sem conta. Prompts, comandos, conteúdo de arquivos e respostas nunca saem do hook. O serviço escuta apenas em 127.0.0.1.',
    'landing.features.demo.title': 'Modo demonstração no navegador',
    'landing.features.demo.body':
      'Experimente tudo sem instalar nada. A demo roda inteiramente no navegador e é sempre identificada claramente como dados simulados.',
    'landing.features.camera.title': 'Câmera, foco e seguir',
    'landing.features.camera.body':
      'Gire, aproxime e mova o escritório isométrico, clique em um personagem para ver detalhes e atividade recente, ou siga-o enquanto ele anda.',
    'landing.features.i18n.title': 'Inglês e português',
    'landing.features.i18n.body': 'Toda a interface está disponível em inglês e português do Brasil, e você pode trocar a qualquer momento.',
    'landing.features.open.title': 'Código aberto, pronto para adaptadores',
    'landing.features.open.body':
      'Licença MIT. Uma interface de adaptador pequena normaliza os eventos de cada provedor, para que Codex, OpenCode, Gemini CLI e OpenClaw possam entrar no mesmo escritório.',

    'landing.how.kicker': 'como funciona',
    'landing.how.title': 'De um evento de hook a um personagem na tela — tudo na sua máquina',
    'landing.how.lead': 'Quatro peças pequenas, sem nuvem no meio. Cada uma faz um único trabalho e recusa o que não entende.',
    'landing.how.diagramLabel': 'Fluxo de dados: hooks do Claude Code, serviço local, WebSocket, escritório 3D',
    'landing.how.hooks.where': 'claude code',
    'landing.how.hooks.title': 'Hooks do Claude Code',
    'landing.how.hooks.body':
      'Um hook de comando assíncrono roda a cada evento do ciclo de vida, mantém só campos permitidos e envia um envelope mínimo com o seu token local.',
    'landing.how.service.where': 'serviço node',
    'landing.how.service.title': 'Serviço local',
    'landing.how.service.body':
      'Um serviço Node.js em 127.0.0.1 confere o token, o Host e a Origin; depois um adaptador normaliza o evento para o motor de estados.',
    'landing.how.socket.where': 'websocket',
    'landing.how.socket.title': 'Stream por WebSocket',
    'landing.how.socket.body':
      'O motor calcula o estado de cada agente e envia snapshots e mudanças para o navegador. Clientes só podem enviar ping — nunca controlam nada.',
    'landing.how.office.where': 'navegador',
    'landing.how.office.title': 'Escritório 3D',
    'landing.how.office.body':
      'React Three Fiber desenha o escritório: personagens vão até a mesa, digitam, esperam, comemoram e saem conforme os eventos chegam.',
    'landing.how.note.loopback.title': 'somente loopback',
    'landing.how.note.loopback.body':
      'O serviço escuta em 127.0.0.1 e rejeita requisições sem o token local aleatório. Por padrão, nada fica acessível pela sua rede.',
    'landing.how.note.engine.title': 'um motor, dois modos',
    'landing.how.note.engine.body':
      'A mesma máquina de estados roda no serviço (modo ao vivo) e no navegador (modo demonstração), então a demo se comporta exatamente como o uso real.',
    'landing.how.note.async.title': 'nunca trava o claude code',
    'landing.how.note.async.body':
      'Os hooks são assíncronos, têm timeout curto, sempre saem com código 0 e ficam em silêncio. Se o escritório não estiver rodando, nada acontece.',
    'landing.how.more': 'Componentes, modelo de segurança e máquina de estados em',

    'landing.install.kicker': 'instalação',
    'landing.install.title': 'Funcionando em poucos minutos',
    'landing.install.lead':
      'Clone o repositório, rode o setup guiado e inicie o escritório. Os comandos são os mesmos no PowerShell, Git Bash, macOS e Linux.',
    'landing.install.step': 'Passo {n}',
    'landing.install.asideLabel': 'Requisitos e observações',
    'landing.install.clone.title': 'Baixe o código',
    'landing.install.clone.body': 'Clone o repositório e instale as dependências.',
    'landing.install.setup.title': 'Rode o setup guiado',
    'landing.install.setup.body':
      'Verifica o Node.js (>= 20.19), compila o app, cria ~/.agent-office-3d/config.json com um token local aleatório e pergunta onde instalar os hooks do Claude Code. O arquivo de configurações é copiado em backup antes de qualquer mudança.',
    'landing.install.setup.scope.user': 'Todos os projetos — suas configurações de usuário (~/.claude/settings.json).',
    'landing.install.setup.scope.project': 'Um projeto — <projeto>/.claude/settings.local.json, só para você.',
    'landing.install.setup.scope.skip': 'Pular — instale depois com npm run hooks:install, ou use apenas o modo demonstração.',
    'landing.install.start.title': 'Inicie o escritório',
    'landing.install.start.body': 'Inicia o serviço local em http://127.0.0.1:4317 (somente loopback) e abre o escritório no navegador.',
    'landing.install.start.note': 'Deixe este terminal aberto enquanto trabalha. Pare com Ctrl+C — o Claude Code continua funcionando normalmente sem ele.',
    'landing.install.session.title': 'Abra uma nova sessão do Claude Code',
    'landing.install.session.body':
      'Abra uma nova sessão do Claude Code em outro terminal. Sessões que já estavam abertas mantêm os hooks carregados ao iniciar; reinicie-as para vê-las no escritório.',
    'landing.install.req.title': 'Requisitos',
    'landing.install.req.any': 'qualquer versão recente',
    'landing.install.req.liveOnly': 'modo ao vivo',
    'landing.install.req.browser': 'Navegador moderno',
    'landing.install.win.title': 'Observações para Windows',
    'landing.install.win.shells': 'Funciona no PowerShell, Windows Terminal e Git Bash. Os comandos são idênticos em todos.',
    'landing.install.win.policy':
      'Se o PowerShell disser "npm.ps1 cannot be loaded because running scripts is disabled", use npm.cmd no lugar, por exemplo',
    'landing.install.win.node':
      'O Claude Code executa os hooks no próprio shell. Se os personagens nunca aparecerem, confira se o node está no PATH desse shell (node --version no Git Bash).',
    'landing.install.win.firewall':
      'O serviço escuta apenas em 127.0.0.1, então nenhuma exceção de firewall é necessária. Se o Windows perguntar mesmo assim, pode negar o acesso a redes públicas.',
    'landing.install.more.title': 'Comandos úteis',
    'landing.install.cmd.status': 'Onde os hooks estão instalados e se o serviço está rodando.',
    'landing.install.cmd.install': 'Instala os hooks em um único projeto — troque o caminho (adicione --dry-run para pré-visualizar).',
    'landing.install.cmd.uninstallHooks': 'Remove apenas os hooks do Agent Office, com backups.',
    'landing.install.cmd.uninstall': 'Remove tudo o que o Agent Office instalou (opcional --purge-data).',
    'landing.install.cmd.simulate': 'Envia eventos claramente simulados para um serviço em execução.',
    'landing.install.cmd.dev': 'Modo de desenvolvimento com hot reload.',

    'landing.claude.kicker': 'integração com claude code',
    'landing.claude.title': 'Construído sobre os hooks oficiais do Claude Code',
    'landing.claude.lead':
      'Sem patches, sem wrappers, sem ler logs. O Agent Office registra um hook assíncrono por evento do ciclo de vida e só lê o que esses eventos já expõem.',
    'landing.claude.installed.title': 'O que é instalado',
    'landing.claude.installed.script': 'Um único script de hook, sem dependências, copiado para',
    'landing.claude.installed.entries':
      'Uma entrada de hook assíncrona para cada um dos 14 eventos no arquivo de configurações que você escolher, marcada com "--agent-office-3d" para que a desinstalação remova só as nossas. Suas outras configurações e hooks nunca são alterados.',
    'landing.claude.installed.config': 'Uma configuração local com a porta e um token aleatório:',
    'landing.claude.installed.backups': 'Um backup com data e hora de cada arquivo de configurações antes de alterá-lo, em ~/.agent-office-3d/backups/.',
    'landing.claude.scopes.caption': 'Escopos de instalação dos hooks e o arquivo que cada um altera',
    'landing.claude.scopes.scope': 'Escopo',
    'landing.claude.scopes.file': 'Arquivo',
    'landing.claude.scopes.user': 'Todos os projetos',
    'landing.claude.scopes.project': 'Um projeto',
    'landing.claude.scopes.skip': 'Pular',
    'landing.claude.scopes.skipFile': 'nada é gravado',
    'landing.claude.uninstall.title': 'Desinstalar',
    'landing.claude.uninstall.body':
      'Remove apenas as entradas de hook que contêm a marca do Agent Office, fazendo backup de cada arquivo antes. Adicione --purge-data para apagar também ~/.agent-office-3d.',
    'landing.claude.map.title': 'Evento → estado',
    'landing.claude.map.caption': 'Como os eventos de hook do Claude Code viram estados dos personagens',
    'landing.claude.map.event': 'Evento de hook',
    'landing.claude.map.state': 'Estado',
    'landing.claude.map.effect': 'O que você vê',
    'landing.claude.map.noEvents': 'sem eventos',
    'landing.claude.map.sessionStart': 'Um personagem chega e ocupa uma mesa livre.',
    'landing.claude.map.working': 'Digitando na mesa; o nome da ferramenta atual aparece.',
    'landing.claude.map.subagentStart': 'Um novo personagem entra, ligado ao agente principal, com o título da tarefa.',
    'landing.claude.map.waiting': 'Pedido de permissão ou pergunta: o agente precisa de você.',
    'landing.claude.map.stop': 'Uma pequena comemoração e volta a ficar disponível. Subagentes que terminaram saem do escritório.',
    'landing.claude.map.toolFailure': 'Um selo vermelho rápido de “ferramenta falhou”; o agente continua trabalhando.',
    'landing.claude.map.stopFailure': 'Falha real da API (limite de uso, autenticação, cobrança, erro do servidor).',
    'landing.claude.map.sessionEnd': 'A sessão e seus subagentes vão embora.',
    'landing.claude.map.unknown': 'Um agente trabalhando sem eventos por 5 minutos. Nunca é mostrado como erro.',
    'landing.claude.privacy.sentTitle': 'Exatamente o que é enviado (para a sua própria máquina)',
    'landing.claude.privacy.sentBody':
      'O hook mantém só estes campos, valida cada um e descarta todo o resto. O serviço valida tudo de novo.',
    'landing.claude.privacy.detailNote':
      'tool_detail existe apenas para a ferramenta Agent/Task: a descrição do subagente (até 100 caracteres) e o tipo. Nomes de arquivo nunca são enviados, a não ser que você ative "shareFileNames": true — e mesmo assim, só o nome, sem a pasta.',
    'landing.claude.privacy.neverTitle': 'Nunca enviado',
    'landing.claude.privacy.never.prompts': 'Seus prompts',
    'landing.claude.privacy.never.toolInputs': 'Entradas das ferramentas: comandos, conteúdo de arquivos, edições, buscas, URLs',
    'landing.claude.privacy.never.outputs': 'Saídas das ferramentas e respostas',
    'landing.claude.privacy.never.messages': 'Mensagens do assistente e das notificações',
    'landing.claude.privacy.never.transcripts': 'Caminhos de transcrição',
    'landing.claude.privacy.never.errors': 'Mensagens de erro brutas (apenas uma categoria genérica)',
    'landing.claude.privacy.transport':
      'Tudo vai para http://127.0.0.1 com um token local aleatório. Não há telemetria e nada é enviado para a internet.',
    'landing.claude.limits.title': 'Limitações, com honestidade',
    'landing.claude.limits.thinking': 'Não existe hook de “pensando”: raciocínios longos sem ferramentas aparecem como trabalhando.',
    'landing.claude.limits.killed':
      'Fechar o terminal ou usar Ctrl+C pode pular o SessionEnd; essas sessões ficam desconhecidas após inatividade e são removidas depois.',
    'landing.claude.limits.ordering': 'Hooks assíncronos rodam em paralelo, então eventos quase simultâneos podem chegar um pouco fora de ordem.',
    'landing.claude.limits.titles': 'Quando vários subagentes do mesmo tipo começam juntos, dois títulos de tarefa podem ocasionalmente se trocar.',
    'landing.claude.limits.newSession': 'Os hooks são carregados quando a sessão começa: instalar ou desinstalar só afeta sessões novas.',
    'landing.claude.limits.node': 'O hook precisa do node no PATH do shell que o Claude Code usa para hooks.',
    'landing.claude.docs': 'Ler o guia completo de integração',

    'landing.faq.kicker': 'perguntas frequentes',
    'landing.faq.title': 'Perguntas respondidas',
    'landing.faq.cost.q': 'Custa alguma coisa ou consome tokens de IA?',
    'landing.faq.cost.a':
      'Não. O Agent Office 3D é gratuito e de código aberto, e nunca chama nenhum modelo de IA — ele só lê eventos de hooks. O uso do Claude Code é cobrado pela Anthropic normalmente, exatamente igual com ou sem o Agent Office.',
    'landing.faq.privacy.q': 'Meu código ou meus prompts são enviados para algum lugar?',
    'landing.faq.privacy.a':
      'Não. O hook descarta prompts, comandos, argumentos de ferramentas, conteúdo de arquivos e respostas antes de qualquer coisa sair do processo, e o único destino é o serviço em 127.0.0.1. Não há telemetria, analytics nem requisições externas em tempo de execução.',
    'landing.faq.performance.q': 'Isso deixa o Claude Code mais lento?',
    'landing.faq.performance.a':
      'Não. Os hooks são registrados como assíncronos, então o Claude Code nunca espera por eles. O hook tem timeouts curtos, sempre sai com código 0 e não imprime nada. Se o escritório não estiver rodando, ele simplesmente não faz nada.',
    'landing.faq.windows.q': 'Funciona no Windows?',
    'landing.faq.windows.a':
      'Sim — o Windows é prioridade. Funciona com PowerShell e Git Bash como shell dos hooks, e também no macOS e Linux. O instalador grava caminhos com barras normais e aspas, para que o mesmo comando funcione em qualquer shell.',
    'landing.faq.unknown.q': 'Por que um agente aparece como “desconhecido”?',
    'landing.faq.unknown.a':
      'Desconhecido significa “informação insuficiente”, não “quebrado”. Aparece quando um agente trabalhando fica 5 minutos sem enviar eventos — por exemplo, um raciocínio longo ou um terminal fechado sem SessionEnd. O próximo evento traz o estado de volta.',
    'landing.faq.demo.q': 'Qual a diferença entre o modo demonstração e o ao vivo?',
    'landing.faq.demo.a':
      'O modo ao vivo mostra suas sessões reais do Claude Code através do serviço local. O modo demonstração roda um simulador inteiramente no navegador e sempre exibe “MODO DEMONSTRAÇÃO — DADOS SIMULADOS”. O site hospedado oferece apenas o modo demonstração.',
    'landing.faq.providers.q': 'Funciona com Codex, Gemini CLI ou outros agentes?',
    'landing.faq.providers.a':
      'Hoje o Claude Code e o OpenCode são suportados. O escritório não depende de provedor: adaptadores para Codex, Gemini CLI e OpenClaw estão no roadmap, e contribuições são bem-vindas.',
    'landing.faq.uninstall.q': 'Como desinstalo?',
    'landing.faq.uninstall.a':
      'Rode npm run uninstall. Ele remove as entradas de hook do Agent Office (fazendo backup de cada arquivo de configurações antes), o script de hook copiado e a pasta do plugin do OpenCode; adicione --purge-data para apagar também ~/.agent-office-3d. Depois, apague a pasta clonada. Se quiser remover só o plugin do OpenCode, use npm run opencode:uninstall.',

    'landing.roadmap.kicker': 'roadmap',
    'landing.roadmap.title': 'Os próximos passos do escritório',
    'landing.roadmap.lead':
      'A v0.4 transforma o escritório num prédio: um andar por projeto, escada, teletransporte e uma vila em volta do castelo. Os próximos passos abrem o escritório para mais agentes e mais formas de acompanhar o trabalho deles.',
    'landing.roadmap.now.tag': 'v0.4 · agora',
    'landing.roadmap.now.title': 'Disponível hoje',
    'landing.roadmap.next.tag': 'em seguida',
    'landing.roadmap.next.title': 'Mais agentes',
    'landing.roadmap.later.tag': 'depois',
    'landing.roadmap.later.title': 'Mais escritório',
    'landing.roadmap.item.claude': 'Adaptador do Claude Code com subagentes',
    'landing.roadmap.item.office': 'Escritório 3D isométrico com 10 mesas e área de descanso',
    'landing.roadmap.item.states': 'Sete estados honestos de agente',
    'landing.roadmap.item.demo': 'Modo demonstração no navegador',
    'landing.roadmap.item.privacy': 'Serviço local-first protegido por token',
    'landing.roadmap.item.i18n': 'Inglês e português (BR)',
    'landing.roadmap.item.codex': 'Adaptador para Codex',
    'landing.roadmap.item.opencode': 'Adaptador do OpenCode, monitoramento ao vivo (conversa fica para depois)',
    'landing.roadmap.item.gemini': 'Adaptador para Gemini CLI',
    'landing.roadmap.item.openclaw': 'Adaptador para OpenClaw',
    'landing.roadmap.item.layouts': 'Layouts de escritório personalizados',
    'landing.roadmap.item.characters': 'Personalização de personagens',
    'landing.roadmap.item.replay': 'Replay e linha do tempo das sessões',
    'landing.roadmap.item.notifications': 'Notificações opcionais quando um agente espera por você',
    'landing.roadmap.item.stats': 'Estatísticas de atividade por sessão',
    'landing.roadmap.requestAdapter': 'Pedir um adaptador',
    'landing.roadmap.suggest': 'Sugerir um recurso',

    'landing.credits.kicker': 'créditos',
    'landing.credits.title': 'Criado por Vitor Menoli',
    'landing.credits.body':
      'O Agent Office 3D nasceu de uma vontade simples: ver num relance o que cada agente de IA está fazendo, sem ler dez terminais. Obrigado por experimentar.',
    'landing.credits.contribute':
      'Contribuições de qualquer tamanho são bem-vindas — relatos de bugs, adaptadores para outros agentes, traduções, objetos para o escritório, documentação. Venha dar um oi no Discord da comunidade.',
    'landing.credits.star': 'Dar uma estrela no GitHub',
    'landing.credits.contributing': 'Como contribuir',
    'landing.credits.site': 'Site',
    'landing.credits.discord': 'Discord da comunidade',

    'landing.footer.navLabel': 'Links do projeto',
    'landing.footer.license': 'Licença MIT',
    'landing.footer.privacy': 'Privacidade',
    'landing.footer.security': 'Segurança',
    'landing.footer.attributions': 'Atribuições',
    'landing.footer.changelog': 'Histórico de versões',
    'landing.footer.madeBy': 'Feito por',
    'landing.footer.mit': 'Distribuído sob a Licença MIT.',
    'landing.footer.pagesBuild': 'Versão hospedada de demonstração — sem backend, apenas dados simulados.',
    'landing.footer.disclaimer':
      'O Agent Office 3D é um projeto independente de código aberto. Não é afiliado, endossado nem patrocinado pela Anthropic. “Claude” e “Claude Code” são marcas registradas da Anthropic, PBC. As demais marcas pertencem aos seus respectivos donos.',
  },
};
