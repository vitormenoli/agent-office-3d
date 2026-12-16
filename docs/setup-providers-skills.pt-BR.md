# Setup: provedores, voz e skills incluídas

Execute `npm run setup`. Em terminal interativo, use ↑/↓ e Enter para escolher **Claude Code**, **Antigravity** ou **Personalizado**. O instalador distingue conexão nativa (login no cliente oficial já instalado) de perfil API. Não autentica uma assinatura Claude ou Antigravity com uma chave API.

Na conexão nativa, escolha o escopo de projeto ou usuário. O Antigravity recebe seus hooks e, salvo `--no-app-bridge`, a ponte compartilhada do App. O setup não precisa de VS Code. Para iniciar o serviço posteriormente, use `npm start`; no Windows, também há `Iniciar-Escritorio.cmd`.

Perfis API aceitam Anthropic Messages, Google Gemini ou OpenAI compatível. Informe nome, URL e identificador de modelo válidos. Chaves são solicitadas em entrada oculta; alternativamente use `--api-key-env NOME_DA_VARIAVEL`, passando apenas o nome da variável. Nunca coloque uma chave literal em argumentos. Perfis salvos podem ser reutilizados. A fila extra só avança por esgotamento confirmado, não por erros temporários.

Exemplo sem terminal interativo, com a variável `MINHA_CHAVE` já definida:

```powershell
npm run setup -- --provider custom --connection api --protocol anthropic --scope project --project "C:\meu projeto" --model IDENTIFICADOR_VALIDO --api-key-env MINHA_CHAVE --yes
```

Para conexão nativa: `npm run setup -- --provider antigravity --connection native --scope project --project "C:\meu projeto" --yes`. Consulte `npm run setup -- --help` para as opções. Sem seleção explícita, uma execução não interativa não instala um harness por adivinhação.

**Google Live faz parte do produto.** A credencial Google da voz pode ser configurada agora ou depois; adiar a chave não remove o motor. A seleção de API para chat não altera a credencial de voz. Perguntas API usam um contexto limitado; não substituem o agente nativo nem executam tarefas. Tarefas explícitas continuam dependendo de um conector nativo compatível.

O clone inclui `skills/agent-office-orchestration`, `skills/vendor/superpowers`, `skills/vendor/emil` e o manifesto `skills/bundled.json`, com revisões fixadas e licenças MIT preservadas. O setup verifica integridade e instala cópias nos diretórios nativos de descoberta:

| Destino | Skills | Regra de roteamento |
| --- | --- | --- |
| Claude / projeto | `.claude/skills` | `.claude/rules/agent-office.md` |
| Claude / usuário | `$CLAUDE_CONFIG_DIR/skills` ou `~/.claude/skills` | mesmo diretório base, `rules/agent-office.md` |
| Antigravity / projeto | `.agents/skills` | `.agents/rules/agent-office.md` |
| Antigravity / usuário | `~/.gemini/config/skills` | `~/.gemini/config/rules/agent-office.md` |

O orquestrador recebe orientação para usar Superpowers na fase adequada. Design/front-end e QA visual consultam as skills Emil relevantes; back-end, copy e mídia não carregam todos os conteúdos visuais. A regra é curta e referencia Markdown, sem colocar todas as skills no contexto. O modelo ainda precisa respeitar as instruções e o harness precisa suportar descoberta de skills.

Skills externas ou modificadas pelo usuário não são sobrescritas silenciosamente. A reinstalação sem mudanças é idempotente. As configurações de runtime e credenciais ficam fora do repositório. Não compartilhe essa pasta de dados ao enviar um PR.

Estado honesto da entrega e tarefas para auditoria: [maintainer handoff](maintainer-handoff.md).
