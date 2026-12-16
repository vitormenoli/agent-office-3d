# Conversa nativa, tarefas e voz fiel

## O que mudou

Nas configurações de voz, **Quem responde → O próprio agente** usa uma conversa lateral nativa. O modo **Assistente observador** continua disponível como opção explícita. O sistema não troca silenciosamente uma conversa nativa por uma análise de recortes do histórico.

No modo nativo, o Gemini Live recebe áudio e encaminha a fala ao agente selecionado. A resposta sobre o projeto é produzida pela cópia nativa desse agente; o próprio canal Live pronuncia o texto recebido. O caminho padrão não chama o modelo TTS separado. A escolha do motor de áudio não altera o modelo de trabalho do agente. O Live pode dar um aviso curto de recebimento enquanto espera, sem inventar a resposta do projeto.

## Perguntas e ações

- Perguntas e conversa casual usam sessão lateral; não são acrescentadas ao histórico principal.
- Uma tarefa explícita por voz pode ser encaminhada à sessão principal. O roteador é instruído a tratar hipóteses, dúvidas, citações e pedidos ambíguos como perguntas.
- No texto, a seleção **Pergunta / Tarefa** deixa explícito o destino da mensagem. A seleção volta para Pergunta ao trocar de agente.
- O envio de uma tarefa inclui somente o pedido. Não inclui todo o histórico da conversa casual.
- A confirmação de encaminhamento não significa que a edição terminou. A execução continua na ferramenta nativa, com suas permissões e seus estados.
- Não há repetição automática de tarefas em caso de entrega incerta. Chamadas de voz repetidas com o mesmo identificador não são executadas novamente, e uma mesma tarefa textual na conversa de voz é protegida contra repetição automática.

O aviso breve de recebimento não afirma que um arquivo foi lido ou editado. O texto da resposta nativa é enviado ao leitor Live ao concluir a resposta; o áudio é reproduzido em streaming, antes de toda a fala ser gerada. A transcrição de saída é conferida incrementalmente com o texto nativo. Divergências interrompem a leitura; a resposta original fica disponível no painel. Essa conferência não garante que nenhuma divergência seja ouvida antes de ser detectada. Há consumo do modelo do agente e do motor de áudio; preservar o histórico principal não elimina esse consumo.

O Live é instruído a dar um aviso breve e natural por pedido e, em uma espera longa, no máximo mais um aviso curto. Os avisos não fazem chamadas ao TTS separado. Isso não elimina a espera pelo agente nativo.

## Como acessar

O painel de conversa é compartilhado por todas as visões. Em primeira pessoa, aproxime-se do personagem e pressione **E**: o mouse é liberado e o mesmo painel de texto/voz se abre. Em visão geral, selecione o agente e abra **Conversar**. A disponibilidade do conector é independente da câmera e deve ser informada sem responder por outro personagem.

## Conector Antigravity App

`node scripts/native-bridge.mjs` instala um sidecar gerenciado pelo Antigravity, com backup das configurações. Ele anuncia ao escritório local o endereço de loopback e a credencial CSRF do runtime. Esses dados ficam em memória do servidor, expiram sem heartbeat e não são enviados ao navegador nem registrados nos logs.

A integração foi desenvolvida contra o protocolo do App instalado, versão 2.41.1. Ela replica o mecanismo do `/btw`: cria uma trajetória `SIDE_QUESTION` baseada na conversa selecionada, desabilita ferramentas na pergunta, acompanha somente os passos novos e cancela/remove somente o filho que ela própria criou. O identificador da sessão principal nunca é usado como destino dessas operações de limpeza.

Uma sessão lateral reconhece o contexto preservado pelo provedor até o momento da cópia, incluindo eventuais compactações anteriores. Não há promessa de recuperar informação que o provedor já descartou. A limpeza da cópia no provedor é tentada mesmo em cancelamento; retenção e caches internos do provedor seguem seu próprio funcionamento.

O adaptador depende de um protocolo interno sujeito a mudanças de versão. Atualizações do Antigravity exigem revalidar a compatibilidade. Uma operação presente num esquema não implica que aquele endpoint esteja exposto diretamente; o caminho efetivamente validado é a criação de trajetória lateral usada pelo cliente.

## Cobertura atual

| Integração | Pergunta nativa | Tarefa na sessão principal |
|---|---|---|
| Antigravity App | Implementada e validada com a Ada real | Implementada; teste real de confirmação sem edição de arquivos |
| Antigravity CLI | Usa o fork ACP já existente, sem observador automático | Ainda não implementada neste conector |
| Claude Code principal | Usa o fork nativo já existente | Ainda não implementada neste conector |
| Claude Code subagente | Recusa o caminho que responderia pelo pai; conector específico pendente | Pendente |
| Antigravity IDE e Gemini CLI | Não anunciados como conversa nativa disponível | Pendente |

A infraestrutura recebe o identificador do personagem/subagente escolhido; a presença do botão não significa cobertura de 100% de cada harness. Subagentes do App precisam de teste real específico. Reuniões, orquestrador gerenciado, seleção de modelo por agente e skills padrão estão no planejamento de continuidade.

## Validação observada

Uma pergunta lateral real da Ada retornou o marcador de validação e resposta sobre o trabalho, com hash SHA-256 do transcript principal idêntico antes e depois. A chamada inicial levou aproximadamente 17,4 segundos. A leitura posterior foi otimizada para acompanhar passos novos, sem reler toda a trajetória a cada atualização; a latência deve ser medida no dispositivo e na sessão real.

Na repetição com a leitura otimizada, o primeiro trecho chegou em 15.564 ms e a chamada terminou em 15.912 ms, novamente com histórico principal preservado. O modelo observado na sessão principal era Hydrogen High. A integração não mudou o modelo de trabalho para produzir esse resultado. A latência permanece uma limitação a melhorar.

Uma tarefa de confirmação foi encaminhada à sessão principal e sua resposta apareceu como `PLANNER_RESPONSE`. Nesse caso, a mudança do histórico principal era intencional. O teste solicitou explicitamente não usar ferramentas nem alterar arquivos.

Uma chamada TTS real para a frase de recebimento retornou áudio PCM em streaming, com primeiro áudio em aproximadamente 743 ms e duração total da chamada em aproximadamente 999 ms. Esses valores são uma amostra, não uma garantia de latência.

Os testes automatizados verificam a seleção da sessão, bloqueio de ferramentas na cópia, limpeza somente do filho, histórico casual ausente na tarefa, rejeição de caminhos que personificariam o pai, voz fiel, deduplicação e streaming de áudio. A validação física do microfone, eco, reprodução no dispositivo e uso prolongado continua necessária; a rodada de áudio sintético e subagentes reais está descrita abaixo.


## Rodada de voz, interrupções e subagentes em 15/12/2026

A conversa por voz agora mantém uma cópia lateral por sessão de voz, com até 16 turnos. A cópia é renovada quando o agente original avança ou muda de modelo. O histórico temporário da conversa acompanha a renovação em memória. A limpeza assíncrona cancela/remove somente as cópias próprias e é drenada antes de descartar as credenciais no encerramento.

No App / Hydrogen High, as amostras com cópia nova produziram primeiro texto em 14,9–16,1 s; a pergunta seguinte reutilizou a cópia em 0–1 ms e produziu texto em 10,6–10,9 s. Esses tempos começam no encaminhamento ao adaptador; não são o tempo desde a primeira sílaba nem a latência até o primeiro som. A espera pelo modelo nativo ainda é relevante.

O início da fala é detectado no PCM de 16 kHz recebido do navegador, após as restrições de cancelamento de eco/ruído do microfone. São exigidos 60 ms acima do limiar e 300 ms de silêncio para um novo disparo. A interrupção cancela geração e fala pendentes, além de limpar áudio já enviado que ainda pode estar tocando no navegador. O teste sintético real mediu 341 ms desde o início do arquivo de entrada até a interrupção; isso inclui silêncio inicial do sintetizador. Eco e microfone físico precisam de teste próprio.

Fragmentos da mesma transcrição não cancelam repetidamente a resposta. Resultados e erros de chamadas canceladas são descartados. Pedidos como “responda apenas”, “explique” ou “repita” são conversa, mesmo que o roteador sugira tarefa. Antes dessa proteção, uma frase de prova foi encaminhada como tarefa à Ada; não solicitava arquivos ou comandos. As provas seguintes preservaram o SHA-256 do histórico principal.

O protótipo anterior usava cache de frases fixas e TTS separado. Esse caminho deixou de ser o padrão após a resposta real da Google informar 10 requisições diárias no Free Tier para o TTS configurado. Atualmente os avisos e a leitura da resposta usam o Live já conectado. Áudio e transcrição do usuário não são persistidos pelo escritório. Limites do próprio Live continuam sujeitos ao projeto Google; adicionar chaves do mesmo projeto não aumenta necessariamente a cota.

Dois subagentes reais do Antigravity CLI foram criados com Hydrogen Low e leram o marcador de prova. Cada um respondeu em seu próprio fork ACP, identificando papel e marcador, em 5,7 s / 4,2 s, sem alterar os três históricos originais. As conversas textuais foram verificadas individualmente porque a API local limita concorrência; isso não impede a execução paralela dos subagentes. Esta prova não equivale a validar subagentes do App.

Verificação final: 445 testes passaram, 3 ignorados, 28 arquivos. Lint, tipos e builds local/Pages passaram, incluindo testes de reutilização, cancelamento antes da transcrição, áudio ainda em reprodução, recuperação de falha temporária e manutenção do microfone.


## Retomada após interrupção — validação atual

A máquina de estados distingue o fim de uma fala gerada pelo Live do início de uma nova fala do usuário. Fragmentos tardios da transcrição e pacotes de áudio de uma resposta cancelada não devem cancelar ou se misturar à pergunta substituta. O painel só volta a “Ouvindo” quando o áudio pendente termina, mantendo a captura ativa durante a reprodução para aceitar interrupções.

O servidor acompanha em memória se a fala atual já foi enviada ao agente. Quando o Live confirma uma interrupção, mas omite a chamada de encaminhamento, um mecanismo de recuperação solicita esse encaminhamento uma vez, somente se ele ainda não ocorreu e após silêncio suficiente. Ele não executa nem repete tarefas por conta própria. Um comando isolado de parar aguarda uma eventual nova pergunta. Chamadas com identificadores distintos para a mesma fala são protegidas contra envio repetido.

A fila de reprodução preserva rajadas acima de cinco segundos, crescendo até um limite explícito de 120 segundos. O comportamento antigo apagava áudio pendente quando a fila excedia cinco segundos. Testes de 20 segundos em 24 kHz e 48 kHz confirmam que a fila atual mantém a ordem e o número de amostras. O limite máximo agora produz um erro explícito, em vez de pular palavras silenciosamente.

As provas reais incluem uma resposta longa interrompida, recuperação de uma chamada omitida e atendimento da nova pergunta pelo agente nativo, com o hash do histórico principal idêntico. Outra pergunta natural de interrupção também completou o fluxo. Foram usados áudios sintéticos públicos como entrada, pelo Google Live real; isso não substitui teste físico de microfone, cancelamento de eco e percepção da fala no dispositivo.

Verificação da rodada de voz anterior: 457 testes aprovados, 3 ignorados, 30 arquivos; lint, tipos e builds local/Pages aprovados. As medidas e limitações da contribuição estão também em [maintainer handoff](maintainer-handoff.md). Os números históricos acima descrevem versões anteriores e não constituem garantias de latência.
