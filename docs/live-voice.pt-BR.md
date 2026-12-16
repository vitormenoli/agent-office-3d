# Conversa por voz — Gemini Live

O escritório oferece áudio bidirecional nativo com o Gemini Live. O modelo recebe áudio e produz áudio pela mesma conexão contínua; a reprodução não é uma narração do chat de texto.

## Configurar

1. Abra o escritório local e entre em **Configurações → Conversa por voz · Gemini Live**.
2. Cole uma chave Google AI Studio em **Adicionar chave Google API**, ou selecione um perfil Google já salvo.
3. Escolha o modelo e a voz. **Carregar vozes** consulta o catálogo oficial; use a pesquisa para encontrar outras vozes.
4. Abra o chat de um agente real, clique **Conversar por voz** e permita o microfone.
5. Use **Voz do agente** para escolher uma preferência individual; **Silenciar** fecha a conexão Google e **Encerrar** libera o microfone e apaga a conversa temporária da memória do aplicativo.

As configurações de voz são independentes do provedor escolhido para o chat de texto. Chaves e fila de chaves podem ser editadas em **Conexões de agentes e provedores API**. O aplicativo não habilita faturamento e não altera a configuração do seu projeto Google.

## Nível gratuito e escolha do motor

Em 15/12/2026, a documentação oficial lista entrada e saída gratuitas no Free Tier de `gemini-4-live`, e limites próprios para esse nível. Por isso ele é o padrão. `gemini-3.8-live` está disponível como escolha manual. Acesso e limites continuam sujeitos ao projeto, região e regras Google. O aplicativo não consegue determinar pelo formato da chave se o projeto tem faturamento habilitado; para usar apenas o nível gratuito, use uma chave de projeto sem faturamento.

- [Gemini 4 Live e preços](https://aistudio.google.com/docs/models/gemini-4-live#pricing)
- [Limites Free do Gemini 4 Live](https://aistudio.google.com/docs/rate-limits#gemini-4-live)
- [Níveis de faturamento](https://aistudio.google.com/docs/billing)
- [Catálogo de vozes](https://aistudio.google.com/api-reference/voices/list-voices)

Não há troca automática de modelo. Se a Google recusar o modelo ou a voz, a interface informa o problema. No 4, o catálogo é consultado com paginação; no 3.8, são oferecidas as 30 vozes documentadas. Clonagem de voz não faz parte desta implementação.

## Contexto e privacidade

Em **Quem responde → O próprio agente**, a pergunta vai a uma cópia nativa do personagem escolhido, quando o conector oferecer suporte. O Live recebe o texto produzido por essa cópia e faz a leitura. Um aviso curto de recebimento pode ser produzido pelo Live enquanto espera. A disponibilidade da conversa nativa varia por harness e superfície; consulte `native-conversation.pt-BR.md`.

O modo opcional **Assistente observador** consulta estado e trechos recentes da conversa local. Ele não equivale ao agente original e não é escolhido silenciosamente quando a conversa nativa estiver indisponível.

O servidor resolve os arquivos conhecidos do provedor e distingue agente principal e subagente. Não recebe caminhos arbitrários do navegador. A consulta exclui blocos privados de raciocínio e argumentos de ferramentas; também remove chaves conhecidas e padrões reconhecíveis de credenciais. Isso não equivale a uma garantia de detecção de qualquer segredo em linguagem natural.

O contexto selecionado e o áudio são enviados à Google. No modo observador, a sessão só tem uma ferramenta de leitura do contexto. No modo nativo, perguntas ficam na cópia lateral; somente uma tarefa explícita pode ser encaminhada à sessão principal quando o conector suportar essa operação. A conversa casual não é incluída no pedido da tarefa.

O aplicativo não grava áudio, não persiste transcrições ou identificadores de retomada e não os inclui em logs. Durante a conexão, transcrições temporárias limitadas podem existir em memória para recuperar uma interrupção ou uma troca de voz; são descartadas ao encerrar. As políticas de tratamento de dados da API Google continuam aplicáveis.

As chaves ficam no armazenamento local criptografado já usado pelos provedores. O navegador recebe apenas metadados e tickets temporários. Voz funciona somente no serviço local; fica desativada na demonstração Pages e em execução com `--allow-remote`.

## Cotas e reconexão

Erros temporários usam reconexão limitada com a mesma chave. A fila só avança quando a Google confirma esgotamento diário ou de crédito em dados estruturados. Falha de autenticação não é tratada como cota. Chaves de um mesmo projeto podem compartilhar o mesmo limite, portanto acrescentá-las não necessariamente aumenta a cota.

O proxy usa retomada de sessão quando a Google fornece um identificador válido. Quando a retomada não está disponível, uma nova conexão recebe o contexto do agente e o histórico temporário limitado da conversa de voz. Não reenvia gravações antigas do microfone nem troca de modelo silenciosamente.

## Validação

Os testes automatizados usam um servidor WebSocket Google simulado para verificar o setup, áudio PCM nas duas direções, múltiplas partes, autenticação, isolamento, paginação de vozes, reconexão e regras de chave. Os testes de áudio verificam bytes incompletos, reamostragem entre taxas e buffer limitado com interrupções e respostas curtas.

Uma chamada real ao Google requer chave configurada e teste de microfone/alto-falantes no navegador. O teste manual de aceite deve cobrir pelo menos 15 minutos, cinco interrupções, fones e alto-falantes, troca de voz e reconexão. Resultados simulados não são comprovação dessa qualidade em um dispositivo real.

O Antigravity App e CLI já foram exercitados com Hydrogen e subagentes reais na integração de monitoramento. A validação nativa do IDE com Gemini segue pendente enquanto esse modelo não aparece em seu seletor. O catálogo do IDE é independente da chave Google usada pela voz.


## Áudio contínuo e retomada

O caminho padrão usa somente a sessão Live para receber e produzir áudio; não chama o TTS separado de 10 requisições diárias observado no protótipo. A resposta sobre o projeto continua sendo produzida pelo agente nativo. A fila do navegador preserva rajadas de áudio, e a interrupção limpa o áudio cancelado. A interface aguarda a reprodução pendente antes de indicar “Ouvindo”, mantendo o microfone ativo para interromper.

Se o Live confirmar a fala, mas não a encaminhar, o servidor pode solicitar uma recuperação única do encaminhamento ainda ausente. Não repete uma tarefa já enviada. A recuperação e o diagnóstico mantêm somente estado/transcrição limitada em memória; os eventos de diagnóstico enviados ao cliente têm etapas e contagens, sem o conteúdo da fala.
