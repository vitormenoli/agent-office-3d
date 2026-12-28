<div align="center">

<img src="public/favicon.svg" alt="Logo do Agent Office 3D" width="88" height="88" />

# Agent Office 3D

**Your AI agents. Your virtual office.**

Veja seus agentes de IA de programação trabalhando como personagens em um escritório 3D, em tempo
real — movidos por eventos reais de hooks do Claude Code e de um plugin nativo do OpenCode,
inteiramente na sua máquina.

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-77DD77.svg)](LICENSE)
[![Node >= 20.19](https://img.shields.io/badge/node-%3E%3D20.19-77DD77?logo=node.js&logoColor=white)](https://nodejs.org/)
[![CI](https://github.com/vitormenoli/agent-office-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/vitormenoli/agent-office-3d/actions/workflows/ci.yml)
[![Demo ao vivo](https://img.shields.io/badge/demo-GitHub%20Pages-77DD77)](https://vitormenoli.github.io/agent-office-3d/)
[![PRs bem-vindos](https://img.shields.io/badge/PRs-bem--vindos-77DD77.svg)](CONTRIBUTING.md)

[English](README.md) · **Português (BR)**

[Demo ao vivo](https://vitormenoli.github.io/agent-office-3d/) ·
[Início rápido](#início-rápido) ·
[Integração com Claude Code](docs/claude-code-integration.md) ·
[Integração com OpenCode](docs/opencode-integration.md) ·
[Solução de problemas](docs/troubleshooting.md)

</div>

---

![O escritório do Agent Office 3D no modo demonstração com vários agentes do Claude Code e um subagente](docs/screenshots/office.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/agent-panel.png" alt="Painel de detalhes do agente com estado, ferramenta atual e atividade recente" /></td>
    <td width="50%"><img src="docs/screenshots/landing.png" alt="Página inicial do Agent Office 3D" /></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/live-claude-code.jpg" alt="Live mode with a real Claude Code session and three subagents" /><br /><sub><b>Modo ao vivo, dados reais:</b> uma sessão real do Claude Code 2.1.336 (agente principal + 3 subagentes <code>Explore</code> em paralelo) capturada durante os testes.</sub></p>

## Novidades da v0.2

- **Entre no escritório.** Aperte **F** (ou *Entrar no escritório*) e você vira um personagem
  (com o rótulo **VOCÊ**): ande com **WASD**, olhe com o mouse, corra com **Shift**. Paredes, mesas
  e móveis bloqueiam a passagem.
- **Ver como o agente.** Perto de um agente, aperte **V**: a câmera vai para os olhos dele e o
  monitor mostra o que ele está fazendo agora — tarefa, ferramenta, nome do arquivo (só com
  `shareFileNames`) e o log de atividade. **V** de novo volta para você.
- **Converse com um agente** *(opcional)*. Perto de um agente, aperte **E**: pergunte o que ele
  está fazendo e a resposta aparece digitando num balão sobre a cabeça dele e no painel de
  conversa; o agente vira o rosto para você. Quem responde é uma **cópia somente leitura da sessão
  do Claude Code do agente, com a mesma memória** — nada do que você diz chega ao agente no
  terminal. Desligado por padrão, veja [docs/agent-chat.md](docs/agent-chat.md).
- **Placa "Próximas versões"** na parede do escritório: suporte a Codex e Antigravity, outros
  agentes, mais mapas (escritório futurista, casa, nave espacial) e andares/salas por projeto.
  Veja o [ROADMAP.md](ROADMAP.md).

Toda troca entre a visão geral, a primeira pessoa e os olhos do agente é uma transição suave de 0,5 s.

> A documentação detalhada em `docs/` está em inglês. Este README resume tudo o que você precisa em
> português.

## Por quê

O terminal funciona bem para um agente. Quando você roda várias sessões do Claude Code ou do
OpenCode, cada uma criando subagentes, fica difícil saber quem está trabalhando, quem terminou e —
principalmente — quem está **esperando por você**. O Agent Office 3D transforma cada sessão e
subagente em um personagem num escritório isométrico, para você entender tudo num relance.

- **Gratuito e de código aberto** (MIT). **Não consome tokens de IA** — só lê eventos de hooks e do
  plugin do OpenCode (a conversa com agentes, opcional e desligada por padrão, é a única exceção).
- **Local-first.** Sem telemetria, sem nuvem, sem conta. Nada sai da sua máquina.
- **Nunca deixa seus agentes mais lentos.** Os hooks do Claude Code são assíncronos, sempre saem
  com código `0` e não imprimem nada; o plugin do OpenCode só agenda trabalho sem bloquear nenhuma
  ferramenta.

## Recursos

- **Tempo real a partir de eventos reais** — sessões, prompts, ferramentas, pedidos de permissão,
  subagentes e falhas, de hooks do Claude Code e de um plugin do OpenCode, transmitidos por um
  WebSocket local.
- **Um personagem por agente e subagente** — cada sessão ganha uma mesa e uma cor; subagentes
  entram ligados ao agente principal, com o título da tarefa, e saem quando terminam.
- **Estados honestos** — disponível, trabalhando, aguardando, finalizado, erro, desconectado,
  desconhecido. Erros só vêm de eventos reais de falha; silêncio vira "desconhecido", nunca "erro".
- **Várias sessões e projetos** — filtre por projeto ou sessão e veja quem precisa de atenção.
- **Três visuais** — o escritório clássico, um castelo ou uma estação espacial (Ajustes → *Visual*).
- **Modo prédio** (**B**) — o escritório fechado dos quatro lados, com um andar por projeto e área
  externa: quarteirão com ruas e lojas, vila murada com fosso em volta do castelo, base num asteroide
  no espaço.
  Em primeira pessoa, suba a escada ou se teletransporte entre os andares.
- **Controles de câmera** — girar, aproximar, mover, focar um personagem e segui-lo.
- **Pegar e soltar** — arraste você ou um agente com o mouse; o agente cai no lugar e volta andando pro
  que estava fazendo.
- **Primeira pessoa** — ande e pule entre os seus agentes (**C** troca pra terceira pessoa), veja pelos olhos deles o monitor ao vivo e
  (opcional) converse com uma cópia somente leitura deles.
- **Modo demonstração** — um simulador que roda só no navegador, sempre identificado como
  **"MODO DEMONSTRAÇÃO — DADOS SIMULADOS"**. O site hospedado roda apenas o modo demonstração.
- **Inglês e português (BR)** em toda a interface.
- **Núcleo independente de provedor** — os adaptadores do Claude Code (hooks) e do OpenCode (plugin
  nativo) estão implementados; Codex, Gemini CLI e OpenClaw estão no roadmap.

## Início rápido

Requisitos: **Node.js >= 20.19**, **Git** e **Claude Code >= 2.1** ou **OpenCode >= 2.6** para o
modo ao vivo (o modo demonstração só precisa de um navegador com WebGL). Rodar os testes
(`npm test`, `npm run check`) exige **Node.js 22.22.2+ ou 24.15+**.

```bash
git clone https://github.com/vitormenoli/agent-office-3d.git
cd agent-office-3d
npm install
npm run setup
npm start
```

Depois abra uma **nova** sessão do Claude Code em qualquer projeto (`claude`). Seu agente entra no
escritório.

**Usa OpenCode?** O `npm run setup` também compila o app e cria `~/.agent-office-3d/config.json`
(pule os hooks do Claude Code se você só usa OpenCode). Depois instale o plugin do OpenCode para
todos os projetos, reinicie o OpenCode e abra uma sessão:

```bash
npm run opencode:install -- --scope user
```

Mais em [docs/opencode-integration.md](docs/opencode-integration.md).

> **Windows:** tudo funciona no PowerShell, Windows Terminal e Git Bash. Se o PowerShell disser
> `npm.ps1 cannot be loaded because running scripts is disabled`, use `npm.cmd` no lugar
> (`npm.cmd run setup`). Veja [docs/installation.md](docs/installation.md).

### Atualizando da v0.1

Pare o serviço (Ctrl+C) e, dentro da pasta `agent-office-3d`:

```bash
git pull
npm install
npm start -- --rebuild
```

O `--rebuild` garante que a versão nova seja compilada. Seus hooks e o `config.json` continuam como
estão.

### O que o `npm run setup` faz

1. Verifica a versão do Node.js (>= 20.19).
2. Compila o app e o serviço local.
3. Cria `~/.agent-office-3d/config.json` com um **token local aleatório** (nunca impresso).
4. Detecta o Claude Code e **pergunta** onde instalar os hooks:
   - **Todos os projetos** — suas configurações de usuário, `~/.claude/settings.json`
   - **Um projeto** — `<projeto>/.claude/settings.local.json` (configurações pessoais, normalmente
     ignoradas pelo git; o instalador não edita o `.gitignore`, então confira o `git status` se o
     arquivo for novo)
   - **Pular** — instale depois com `npm run hooks:install`, ou use apenas o modo demonstração
5. Faz **backup** do arquivo em `~/.agent-office-3d/backups/` antes de qualquer mudança e só
   adiciona entradas marcadas com `--agent-office-3d`. Suas outras configurações e hooks mantêm
   valores e ordem (o arquivo é regravado como JSON com 2 espaços, então espaçamentos
   personalizados são normalizados).

Sem interação: `npm run setup -- --yes --scope project --project ../meu-app`.

## Uso

| Comando | O que faz |
| --- | --- |
| `npm start` | Inicia o serviço local em `http://127.0.0.1:4317` (somente loopback) e abre `#/office` |
| `npm run dev` | Desenvolvimento: serviço com reinício automático + Vite com hot reload em `http://127.0.0.1:5173` |
| `npm run hooks:status` | Onde os hooks estão instalados, caminho da config, se o serviço responde |
| `npm run hooks:install` | Instala os hooks (`--scope user\|project`, `--project <pasta>`, `--yes`, `--dry-run`) |
| `npm run hooks:uninstall` | Remove apenas os hooks do Agent Office, com backups |
| `npm run opencode:install` | Instala o plugin do OpenCode (`--scope user\|project`, `--project <pasta>`, `--yes`, `--dry-run`) |
| `npm run opencode:status` | Onde o plugin do OpenCode está instalado, se bate com este checkout, se o serviço responde |
| `npm run opencode:uninstall` | Remove a pasta do plugin do OpenCode (outros plugins e sua config ficam) |
| `npm run uninstall` | Remove tudo o que o Agent Office instalou: hooks e script do Claude Code, o plugin do OpenCode (pasta do usuário + projeto atual; `--purge-data` apaga também `~/.agent-office-3d`) |
| `npm run simulate` | Envia eventos claramente **simulados** para um serviço em execução |
| `npm test` · `npm run lint` · `npm run typecheck` | Verificações de qualidade |
| `npm run build` · `npm run build:pages` | Build local (`dist/`) · build de demonstração para GitHub Pages (`dist-pages/`) |
| `npm run check` | Tudo acima, como o CI executa |

No escritório: arraste para girar, use a roda do mouse para aproximar, clique em um personagem para
ver detalhes e use a barra lateral para filtrar por projeto ou sessão. A barra superior alterna
entre os modos **ao vivo** e **demonstração** e guarda as configurações (qualidade, animações,
rótulos, idioma).

### Controles

| Tecla | Visão geral (isométrica) | Primeira pessoa |
| --- | --- | --- |
| **F** | Entrar no escritório (primeira pessoa) | Voltar para a visão geral |
| **W A S D** | — | Andar |
| **Mouse** | Arrastar para girar, roda para aproximar · arrastar um personagem para mover | Olhar em volta (clique no escritório para capturar o mouse) · terceira pessoa: a roda ajusta a distância |
| **Setas** | Mover a câmera | Virar e olhar para cima/baixo |
| **Shift** | — | Correr |
| **Espaço** | — | Pular |
| **C** | — | Primeira pessoa / terceira pessoa |
| **V** | — | Perto de um agente: ver como o agente · de novo: voltar para você |
| **Q / E** | Girar a câmera | **E** perto de um agente: conversar (painel de conversa; **Esc** fecha) |
| **Esc** | Fechar painéis | Fechar a conversa · sair da primeira pessoa |
| **B** | Ligar / desligar o prédio fechado | Ligar / desligar o prédio fechado, sem parar de andar |
| **Page Up / Page Down** | Prédio: subir / descer um andar | Prédio: teletransporte um andar acima / abaixo |
| **1 – 9 / 0** | — | Prédio: teletransporte pra esse andar / pra fora |
| **Shift + F** | Tela cheia | Tela cheia |
| **[** | Mostrar/ocultar a barra lateral | Mostrar/ocultar a barra lateral |

## Integração com Claude Code

O Agent Office registra um **hook de comando assíncrono** para cada evento do ciclo de vida
(14 eventos), que executa `~/.agent-office-3d/bin/claude-code-hook.mjs`. O hook mantém apenas campos
permitidos e os envia para `http://127.0.0.1:4317/api/events/claude-code` com o seu token local.

| Evento de hook | Estado |
| --- | --- |
| `SessionStart` | disponível — um personagem ocupa uma mesa |
| `UserPromptSubmit`, `PreToolUse`, `PostToolUse` | trabalhando (mostra a ferramenta) |
| `SubagentStart` | novo personagem ligado ao principal, trabalhando |
| `PermissionRequest`, `Notification` (permissão / pergunta) | aguardando — precisa de você |
| `Stop`, `SubagentStop` | finalizado → disponível (subagentes saem) |
| `PostToolUseFailure` | selo vermelho rápido de "ferramenta falhou" |
| `StopFailure` | erro (limite de uso, autenticação, cobrança, erro do servidor) |
| `SessionEnd` | desconectado |
| 5 min sem eventos enquanto trabalhava | desconhecido — nunca erro |

Detalhes completos (em inglês) em
**[docs/claude-code-integration.md](docs/claude-code-integration.md)**.

## Integração com OpenCode

A integração com o OpenCode é um plugin pequeno (`integrations/opencode/`) que roda dentro do
servidor **OpenCode >= 2.6**. Ele assina apenas eventos de ciclo de vida (`ctx.event.subscribe`) e
registra os dois hooks de ferramenta (`tool.execute.before` / `tool.execute.after`) para saber o
nome da ferramenta e o resultado. O plugin mantém só campos da whitelist e faz POST em
`http://127.0.0.1:4317/api/events/opencode` com o seu token local; o adaptador do OpenCode no
serviço revalida tudo antes de chegar ao motor. O `npm run opencode:install` copia o plugin para
`<pasta de config>/plugins/agent-office-3d/` (ou para `.opencode/plugins/` de um projeto) — o
OpenCode descobre o plugin sozinho, então **nenhum `opencode.json(c)` é editado**.

| Evento do OpenCode | Estado |
| --- | --- |
| `session.created` (ou o primeiro evento de uma sessão existente) | disponível — um personagem ocupa uma mesa |
| `session.inbox.delivered` | trabalhando |
| `tool.execute.before` / `after` | trabalhando, mostra o nome da ferramenta; falhas mostram um selo vermelho rápido |
| `permission.asked` / `permission.replied` | aguardando — precisa de você; concedida ou negada libera |
| `session.execution.succeeded` | finalizado → disponível (subagentes concluídos saem) |
| `session.execution.failed` | erro (categoria de máquina vinda de `error.type`) |
| sessão filha (`parentID`, não é fork) | novo subagente ligado ao principal, com o tipo de agente e o título da tarefa |
| `session.deleted`, `session.archived` | desconectado |
| 5 min sem eventos enquanto trabalhava | desconhecido — nunca erro |

A conversa opcional com o agente (tecla E) continua só para Claude Code. Detalhes completos (em
inglês) em **[docs/opencode-integration.md](docs/opencode-integration.md)**.

## Modo demonstração

Abra **[a demo hospedada](https://vitormenoli.github.io/agent-office-3d/)** ou, localmente,
`http://127.0.0.1:4317/#/office?demo=1`. O simulador roda inteiramente no navegador com o mesmo
motor de estados do serviço, e toda tela mostra **MODO DEMONSTRAÇÃO — DADOS SIMULADOS**. O build do
GitHub Pages não tem backend e nunca se conecta a nada.

## Privacidade e segurança

- **Nada sai da sua máquina.** Sem telemetria, sem analytics, sem requisições externas em tempo de
  execução (as fontes vêm no pacote e todos os modelos 3D são gerados por código).
- **Nunca enviado, nem localmente:** prompts, entradas das ferramentas (comandos, conteúdo de
  arquivos, edições, buscas, URLs), saídas, mensagens do assistente e de notificações, caminhos de
  transcrição e mensagens de erro brutas.
- **Enviado apenas para `127.0.0.1`:** nome do evento, id da sessão, caminho da pasta do projeto (a
  interface mostra só o nome da pasta), id/tipo do subagente, nome e id de uso da ferramenta,
  palavras de categoria (origem, motivo, tipo de notificação, modo de permissão, ação/resposta de
  permissão), o indicador de interrupção, o nome do modelo, o título da sessão se o provedor
  fornecer um (até 80 caracteres), o título da tarefa do subagente (até 100 caracteres) e uma
  categoria genérica de erro.
- **Conversa com agentes (opcional, desligada por padrão):** quando você liga, as mensagens que
  você digita no escritório vão para o Claude Code (e dele para a Anthropic, como qualquer prompt
  digitado no terminal). Quem responde é uma cópia descartável e somente leitura da sessão do
  agente. Nunca fica disponível com `--allow-remote`. Detalhes: [docs/agent-chat.md](docs/agent-chat.md).
- O serviço escuta em **127.0.0.1**, exige o **token aleatório** para receber eventos, valida
  **Host** e **Origin** em toda requisição (proteção contra DNS rebinding e requisições de outras
  páginas) e só aceita `ping` pelo WebSocket.

Veja [docs/privacy.md](docs/privacy.md) e [SECURITY.md](SECURITY.md).

## Configuração

`~/.agent-office-3d/config.json` (o setup grava `version`, `host`, `port` e `token`; adicione
`shareFileNames`, `chat` e `companies` você mesmo para ativar):

```json
{
  "version": 1,
  "host": "127.0.0.1",
  "port": 4317,
  "token": "<aleatório, gerado pelo npm run setup>",
  "shareFileNames": false,
  "chat": false
}
```

`chat: true` (opcional) permite conversar com os seus agentes do Claude Code pelo escritório
(aperte **E** perto de um). Veja em [docs/agent-chat.md](docs/agent-chat.md) exatamente o que roda
e quais são as travas de segurança.

`shareFileNames: true` (opcional) envia também o **nome** dos arquivos usados por `Read`, `Edit`,
`MultiEdit`, `Write` e `NotebookEdit` (ex.: `app.ts`, nunca a pasta).

### Andares por pasta (opcional)

Roda sessões de várias empresas ou clientes? Dê um andar para cada uma. Adicione uma lista
`companies`, com a(s) pasta(s) que guardam os projetos de cada empresa:

```json
{
  "companies": [
    { "name": "Acme", "path": "~/work/acme" },
    { "name": "Beta Corp", "paths": ["/Volumes/SSD/beta", "~/clients/beta"] }
  ]
}
```

A sessão cai no andar cuja pasta contém o diretório de trabalho dela (a pasta mais específica
vence); sessões fora de todas as pastas vão para **Outros**. Cada andar é um escritório inteiro,
com mesas próprias, e os subagentes sentam no andar do agente principal. Uma barra sobre o
escritório troca de andar e mostra quantos agentes cada um tem, com um selo quando alguém ali está
aguardando você; escolher um agente na barra lateral leva você ao andar dele. No modo prédio (**B**),
esses andares ficam empilhados num prédio só; sem `companies`, cada projeto ganha o próprio andar lá.

As pastas precisam ser absolutas (`~/` é a sua pasta pessoal). O serviço compara com o diretório
de trabalho que o hook já envia; só os **nomes** das empresas chegam ao navegador. Entradas que o
serviço não consegue usar são ignoradas com um aviso na inicialização. Sem `companies`, o
escritório funciona exatamente como antes. Reinicie o serviço depois de editar a lista.

| Variável de ambiente | Efeito |
| --- | --- |
| `AGENT_OFFICE_PORT` | Troca a porta (hook e serviço — defina também onde o Claude Code é iniciado) |
| `AGENT_OFFICE_HOME` | Usa outra pasta de dados no lugar de `~/.agent-office-3d` (mantenha dentro do seu perfil de usuário) |
| `AGENT_OFFICE_DISABLED=1` | O hook não faz nada — desliga temporariamente sem desinstalar |
| `AGENT_OFFICE_DEBUG=1` | O hook imprime diagnósticos curtos no stderr (nunca o conteúdo) |
| `CLAUDE_CONFIG_DIR` | Pasta de configuração do Claude Code (onde ficam as configurações de usuário) |

## Desinstalar

```bash
npm run uninstall                  # remove os hooks do Agent Office (com backups), o script do hook e o plugin do OpenCode
npm run uninstall -- --purge-data  # apaga também ~/.agent-office-3d (config, token, backups)
```

Depois apague a pasta clonada. Detalhes: [docs/uninstall.md](docs/uninstall.md).

## Solução de problemas

- **Nada aparece:** o `npm start` está rodando? Você abriu uma sessão **nova** do Claude Code? Rode
  `npm run hooks:status` e `/hooks` dentro do Claude Code.
- **Porta 4317 em uso:** outra instância está rodando, ou troque `port` em
  `~/.agent-office-3d/config.json` (o hook, o serviço e o proxy de desenvolvimento leem esse valor).
  `AGENT_OFFICE_PORT` também funciona, mas precisa estar definida também no ambiente que inicia o
  Claude Code — senão o hook continua enviando para a 4317.
- **Os hooks rodam mas nada chega:** o `node` precisa estar no `PATH` do shell que o Claude Code
  usa para hooks. Investigue com `AGENT_OFFICE_DEBUG=1`.
- **Tela preta:** o WebGL está desativado — ative a aceleração por hardware.

Mais em [docs/troubleshooting.md](docs/troubleshooting.md).

## Arquitetura

```
Claude Code ──hook (assíncrono)──► claude-code-hook.mjs ──POST + token──► serviço local (127.0.0.1:4317)
                                                                               │ adaptador → OfficeEngine
                                                                               ▼
                                         escritório 3D (React Three Fiber) ◄── WebSocket /ws
```

| Caminho | Papel |
| --- | --- |
| `integrations/claude-code/hook.mjs` | Script de hook sem dependências (whitelist + sanitização + POST) |
| `server/` | Serviço Node local: `node:http` + `ws`, verificações de segurança, adaptadores |
| `server/adapters/` | Adaptadores de provedores → `NormalizedEvent` |
| `shared/engine.ts` | Máquina de estados `OfficeEngine`, compartilhada pelo serviço e pela demo |
| `shared/protocol.ts` | Tipos de eventos, snapshots e mensagens do WebSocket |
| `src/` | App React: página inicial, interface do escritório, cena 3D, fontes de dados, i18n |
| `scripts/` | setup, start, dev, instalador de hooks, desinstalação, simulador |

Aprofundamento: [docs/architecture.md](docs/architecture.md) · adaptadores:
[docs/adapters.md](docs/adapters.md).

## Roadmap

- [x] Adaptador do Claude Code com subagentes, escritório 3D, modo demonstração, EN/PT-BR (v0.1)
- [x] Primeira pessoa, ver como o agente, conversa opcional com uma cópia somente leitura (v0.2)
- [x] Adaptador do OpenCode, andares por pasta, visual de castelo e de estação espacial (v0.3)
- [x] Modo prédio: um andar por projeto, escada, teletransporte e vila em volta do castelo (v0.4)
- [ ] Suporte a OpenAI Codex e Google Antigravity, depois outros agentes (conversa no OpenCode, Gemini CLI, OpenClaw)
- [ ] Mais mapas: plantas novas pra andar dentro (casa, nave espacial)
- [ ] Salas por projeto — sugestão de [@vellosuite](https://github.com/vellosuite) ([#9](https://github.com/vitormenoli/agent-office-3d/issues/9))

A lista completa, com os créditos, está no [ROADMAP.md](ROADMAP.md) — e na placa dentro do escritório.

Ideias são bem-vindas nas [issues](https://github.com/vitormenoli/agent-office-3d/issues).

## Contribuindo

Contribuições de qualquer tamanho são bem-vindas — bugs, adaptadores, traduções, objetos para o
escritório, documentação. Leia o [CONTRIBUTING.md](CONTRIBUTING.md) e o
[Código de Conduta](CODE_OF_CONDUCT.md) e rode `npm run check` antes de abrir um pull request.

## Agradecimentos

Inspirado conceitualmente no Claw3D e em jogos de simulação de escritório — com identidade própria;
nenhum código ou asset de terceiros foi copiado. Feito com React, three.js, React Three Fiber, drei,
zustand, Tailwind CSS, Vite e ws. Fontes: Space Grotesk e JetBrains Mono (SIL OFL 1.1). Veja
[ATTRIBUTIONS.md](ATTRIBUTIONS.md).

## Autor e comunidade

Criado por **Vitor Menoli** — [vitormenoli.com](https://vitormenoli.com/) ·
[GitHub @vitormenoli](https://github.com/vitormenoli) ·
[Discord da comunidade](https://discord.gg/bMq8GC7dJV)

Se o Agent Office 3D for útil para você, uma estrela no GitHub ajuda muito.

## Licença

[MIT](LICENSE) © 2026 Vitor Menoli

O Agent Office 3D é um projeto independente de código aberto, não afiliado, endossado nem
patrocinado pela Anthropic. "Claude" e "Claude Code" são marcas registradas da Anthropic, PBC.
