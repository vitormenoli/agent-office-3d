# Antigravity, Gemini CLI e provedores API

Esta contribuição acrescenta integração ao projeto original de Vitor Menoli. O estado de aceite e as pendências estão em [maintainer handoff](maintainer-handoff.md). As observações locais abaixo não representam aprovação do mantenedor.

## Usar neste computador

O repositório está em `C:\github\agent-office-3d`. As dependências estão instaladas e o projeto está compilado.

```powershell
cd C:\github\agent-office-3d
npm start
```

Abra `http://127.0.0.1:4317/#/office`. Você também pode abrir `Iniciar-Escritorio.cmd`.

Os hooks Antigravity foram instalados no escopo do usuário, preservando as outras integrações. Inicie uma conversa nova no Antigravity depois da instalação. Conversas anteriores podem precisar ser reiniciadas para carregar hooks novos. Use `agy login` se o CLI ainda não estiver autenticado. O escritório não recebe sua senha nem seus tokens de login Google.

O chat é ativado por `"chat": true` em `%USERPROFILE%\.agent-office-3d\config.json`. O login do `agy` e a assinatura do usuário são reutilizados pelo chat nativo. Esse chat pode consumir a cota do modelo.

## O que foi integrado

| Recurso | Claude Code original | Antigravity nesta modificação |
| --- | --- | --- |
| Personagem por conversa | Sim | Sim, usando `conversationId` |
| Projeto e modelo | Sim | Sim, pelos metadados dos hooks |
| Início de trabalho | Envio de prompt | `PreInvocation`, antes das chamadas ao modelo |
| Ferramentas e falhas | Hooks Claude | `PreToolUse` e `PostToolUse` |
| Perguntas ao usuário | Eventos de permissão | Ferramentas explícitas de pergunta/permissão |
| Fim de turno | `Stop` | `Stop`; não encerra quando `fullyIdle` é falso |
| Subagentes | `agent_id` | `rootConversationId` + `conversationId` |
| Chat sem alterar o trabalho | Fork da sessão | Fork ACP nativo no CLI; observador com recorte no App/IDE |
| Encerramento da sessão | `SessionEnd` | O protocolo público usado não oferece evento equivalente |
| Negação de toda permissão | Evento próprio | Só é possível observar o que o Antigravity expõe |

A cena 3D, filtros, visão do personagem, atividade e primeira pessoa usam o mesmo motor, agora com o identificador `antigravity`. Não há um escritório separado para cada provedor.

**A expressão “100% equivalente ao Claude” ainda não descreve todos os recursos.** O CLI agora usa um **fork nativo por ACP**, com o histórico fornecido pelo próprio Antigravity, quando o protocolo e o bloqueio global de ferramentas estão disponíveis. Se o fork não estiver disponível antes de iniciar uma resposta paga, o chat usa o observador com recorte de contexto. Depois que a resposta começa, uma falha não provoca uma segunda chamada automática.

As conversas do **App e IDE não podem ser carregadas ou bifurcadas pelo ACP do CLI**. Nelas o chat continua usando até 64 mil caracteres de um recorte do transcript, sem campos privados de pensamento. Isso também vale para perfis API.

Validação real neste computador: **Antigravity App 2.41.1**, com **Gemini Hydrogen Medium** e dois subagentes reais, e **agy 1.5.30 / ACP 1.5.31**, também com dois subagentes reais em **Hydrogen Low**. O App e os dois filhos usaram Hydrogen, confirmado nos metadados dos transcripts. O chat por fork CLI e o chat de um filho do App foram testados com **Hydrogen Low** e responderam o marcador corretamente; o hash do transcript principal permaneceu igual.

O **Antigravity IDE 2.5.5** foi aberto em uma janela separada com uma pasta de teste. Seu seletor apresentou somente Claude Opus 5.5 e Claude Sonnet 5.5. Nenhum prompt foi enviado por esse IDE porque o usuário pediu somente Gemini/Hydrogen. A validação de modelo Gemini nessa interface permanece pendente; não houve simulação de um teste concluído. O contrato de hooks e o local de armazenamento IDE estão cobertos por testes automatizados.

## Como os componentes se comunicam

```text
Antigravity App / CLI / IDE
  -> hooks.json
  -> integrations/google/hook.mjs (stdin JSON, camelCase)
  -> normalize.mjs (lista permitida de campos)
  -> POST local /api/events/antigravity, com token
  -> adaptador Google -> OfficeEngine -> WebSocket -> personagens 3D

Chat nativo
  -> CLI: session/fork por ACP, sem retomar ou enviar prompts à conversa original
  -> App/IDE ou fallback: recorte do transcript + observador em diretório temporário
  -> prompt por stdin NDJSON; não usa --resume nem --conversation
  -> resultado NDJSON -> resposta no escritório
```

No fork ACP, o cliente não fornece acesso a arquivos nem terminal, rejeita todas as solicitações de permissão e só envia o prompt para um ID novo. Um hook global verificado nega toda ferramenta quando o processo de chat sinaliza AGENT_OFFICE_READ_ONLY=1. O fork preserva o modelo do agente e seu esforço; o diretório original não recebe comandos de retomada.

O observador de fallback possui `tools: []`, `excludeDefaultComponents: true` e não herda MCP nem customizações. A conversa temporária também tem um hook que nega todas as ferramentas e regras de permissão que negam comandos, escrita, MCP e acesso web. O nome do agente selecionado é conferido no stream. O `agy 1.5.30` anuncia um catálogo amplo de ferramentas no evento `init` mesmo com o observador restrito; esse catálogo não é usado para decidir quais ferramentas permitir.

O chat não abre o transcript original para escrita. No teste de fork nativo, o hash SHA-256 do transcript original foi conferido antes e depois e permaneceu idêntico. A conversa de observação é uma conversa nova e o próprio Antigravity pode guardar seu histórico normalmente. O diretório temporário criado pelo escritório é removido após a chamada, quando não estiver bloqueado pelo Windows.

## Provedores API e fila de chaves

Abra a engrenagem de configurações e expanda **Conexões de agentes e provedores API**. Clique em **+ Adicionar provedor**.

Campos: nome, protocolo, endereço base da API, identificador do modelo e chave principal. Você pode adicionar chaves extras com nomes próprios. Há suporte a **API compatível com OpenAI Chat Completions** e **API Google Gemini**. Compatibilidade com OpenAI aqui significa esse protocolo de API; não significa integração com sessões do Codex.

Selecione um perfil no campo de conexão do chat para utilizá-lo. Sem perfil selecionado, o chat Antigravity usa o `agy` e seu login existente. Para Gemini CLI, o chat usa um perfil API. O Claude Code mantém seu chat nativo original.

Os perfis API respondem ao chat lateral dos agentes Google com um recorte do contexto, inclusive quando o CLI teria suporte a fork nativo. Eles não criam agentes de programação nem monitoram um harness por conta própria. Ao usar um perfil API, o recorte é enviado ao endpoint que você configurou. Login em um harness e chave de API são conexões distintas.

Rodízio:

1. Usa a chave principal e depois as extras, na ordem exibida.
2. Só marca uma chave esgotada diante de códigos estruturados reconhecidos do provedor: `insufficient_quota`, `billing_hard_limit_reached`, `credit_balance_exhausted`, ou quota diária Gemini identificada explicitamente em `ErrorInfo`.
3. Um `429` genérico, timeout, falha de rede, erro de autenticação ou erro `5xx` não troca a chave e não a marca como esgotada.
4. Mantém exatamente o provedor, o endpoint e o modelo ao passar para a próxima chave.
5. A marcação persiste. Use **Reativar chaves** após renovar o crédito ou a cota. Não há reset automático baseado em suposições sobre datas do provedor.

As chaves ficam criptografadas com AES-256-GCM no diretório de dados do escritório. A chave de criptografia fica em um arquivo local separado. Essa proteção depende também das permissões do usuário no sistema; não é um cofre do Windows. O backend nunca devolve os segredos ao navegador, e a interface não os coloca em localStorage. Ao editar, deixar o campo vazio preserva a chave salva. O servidor não segue redirects que poderiam encaminhar credenciais a outro endereço.

## Instalar ou remover hooks

Para um projeto específico:

```powershell
npm run google:hooks -- install --provider antigravity --scope project --project C:/github/meu-projeto --dry-run
npm run google:hooks -- install --provider antigravity --scope project --project C:/github/meu-projeto --yes
```

Para todos os projetos Antigravity:

```powershell
npm run google:hooks -- install --provider antigravity --scope user --yes
npm run google:hooks -- status --provider antigravity --scope user
npm run google:hooks -- uninstall --provider antigravity --scope user --yes
```

Gemini CLI mantém um instalador separado porque os formatos são diferentes:

```powershell
npm run google:hooks -- install --provider gemini-cli --scope project --project C:/github/meu-projeto --yes
```

O suporte Gemini CLI foi implementado a partir do contrato de hooks e validado em testes automatizados; não foi autenticado nem testado com uma conta real nesta entrega. Sua disponibilidade depende do tipo de conta e da versão instalada.

O Antigravity usa `.agents/hooks.json` ou `~/.gemini/config/hooks.json`. O Gemini CLI usa `.gemini/settings.json`. O instalador salva backups em `~/.agent-office-3d/backups`. Reinstalar atualiza os scripts sem duplicar os hooks. A remoção mantém o observador global, pois outras instalações por projeto podem usá-lo; se nenhuma instalação precisar mais dele, você pode remover `~/.gemini/config/agents/agent-office-observer.md`.

## Validação

- `npm run check`: lint, TypeScript, 408 testes aprovados, 3 pulados pelo projeto, build local e build Pages.
- Teste real com `agy 1.5.30`: leu um arquivo de teste, o escritório recebeu os hooks e registrou o personagem como concluído.
- Chat real separado: identificou corretamente o conteúdo lido pela conversa original.
- App com dois subagentes reais: início, leitura, retorno e conclusão recebidos pelo escritório.
- A origem App/CLI/IDE e o modelo próprio de cada subagente são preservados e exibidos. Cancelamentos do usuário não aparecem como sucesso; categorias de falha são extraídas localmente.
- Testes de contrato cobrem subagentes, privacidade dos eventos, mesclagem/remoção de hooks, armazenamento de segredos e rodízio por cota confirmada.
- Também foi corrigida uma falha de encerramento no Windows quando a porta do escritório já estava ocupada.
- APIs externas com chaves de usuário foram testadas com respostas simuladas; nenhuma chave foi solicitada ou presumida.

## Próximos harness

Codex e OpenCode continuam identificados como planejados. Para integrá-los será preciso implementar telemetria e chat próprios, não apenas cadastrar uma URL. O registro de adaptadores e a separação entre conexão do harness e perfil de inferência já permitem esse trabalho sem alterar o motor 3D. Login OAuth de cada produto deve usar o mecanismo oficialmente oferecido por esse produto; não foi criado um OAuth genérico fictício.

Referências: [repositório original](https://github.com/vitormenoli/agent-office-3d), [hooks Antigravity](https://antigravity.google/docs/hooks/), [modo headless do agy](https://antigravity.google/docs/cli/headless/), [agentes personalizados](https://antigravity.google/docs/subagents/), [hooks Gemini CLI](https://geminicli.com/docs/hooks/), [ACP e limites entre superfícies](https://antigravity.google/docs/ide/extensions/acp/).
