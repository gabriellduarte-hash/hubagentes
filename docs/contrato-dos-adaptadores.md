# O contrato comum dos adaptadores de IA (Etapa 21, D61; Etapa 23, D73; Etapa 24, D74)

O HUD de Criação fala com IAs de cinco jeitos. Cada parte de uma tarefa é feita por uma delas: a
escolhida na parte ou a que o hub escolhe (a principal, ou a que mais combina). Para a parte, não
importa qual: as cinco cumprem o mesmo contrato, e trocar de IA não muda o que a parte recebe nem
o que o hub registra.

## As seis partes do contrato

| Parte | O que é | Quem garante |
|---|---|---|
| **Começar** | A etapa recebe as instruções (o tipo de trabalho, as Preferências e os limites) e o pedido (o que fazer, com o material). As duas partes vêm do pacote de contexto (Etapa 17), o mesmo para qualquer IA. | O hub monta; o adaptador entrega à IA do jeito dela. |
| **Texto ao vivo** | O texto da resposta chega aos pedaços (`aoTexto`), e a conversa mostra enquanto ele chega (D53). | O adaptador traduz o streaming da IA. |
| **Chamada de ferramenta** | A IA pede uma ferramenta; quem roda é sempre o hub (`executar`). | O adaptador leva o pedido ao hub e devolve o resultado à IA. |
| **Permissão** | Antes de cada ferramenta, o hub decide: pode, pergunta à pessoa, ou nunca. A autonomia da tarefa e a aprovação prévia (Etapa 18) entram aqui. | Só o hub. O adaptador nunca usa a aprovação própria da IA para as ferramentas do hub. |
| **Cancelar** | "Parar" e o tempo máximo da etapa param a IA no meio (`AbortSignal`). | O adaptador encerra a chamada ou o processo. |
| **Uso** | O modelo que respondeu, os tokens de entrada e saída, o tempo e as ferramentas usadas. Vão para a tabela de uso: o consumo, os limites e o Desempenho. | O adaptador lê da IA; o hub grava. |

Em código, o contrato é o `MotorDeExecucao` de `pacotes/servidor/src/motores.ts`, e os cinco
adaptadores o cumprem: `motorDeChat`, `motorClaude`, `motorCodex`, `motorClaudeCode` e
`motorAntigravity` (experimental, D74).
- **A entrada** é `EntradaDoMotor`: instruções, pedido, ferramentas, `executar`, sinal, `aoEvento`
  e voltas. O Codex, o Claude Code e o Antigravity recebem também a pasta (`cwd`) e `retomar`. O Codex recebe
  ainda `perguntar` (as aprovações dele) e `cautela`.
- **A saída** é a do laço do núcleo (texto, modelo, tokens, tempo e as ferramentas usadas), mais a
  sessão, nos motores que a têm.

## Os eventos numa lista única (Etapa 23)

Cada adaptador traduz o que a IA dele manda para os mesmos eventos (`EventoDoMotor`, no núcleo,
`motor.ts`). O hub lê todos num lugar só: a tela da etapa rodando muda igual para as quatro IAs.

| Evento | Quando |
|---|---|
| `sessao` | A conversa do motor começou, ou continuou a de antes (`retomada`). Só no Codex e no Claude Code. |
| `pensando` | Esperando o modelo. O texto parcial recomeça. |
| `texto` | Um pedaço do texto que o modelo está escrevendo. |
| `ferramenta_pedida` | O modelo pediu uma ferramenta do hub. A permissão vem depois, no hub. |
| `ferramenta_feita` | A ferramenta voltou (`ok` ou não). |
| `aprovacao` | O próprio motor pediu para rodar um comando ou mudar arquivos (o Codex). O pedido cai na caixa do hub. |
| `uso` | O modelo e os tokens, no fim. |
| `erro` | A etapa falhou. Parar não é erro. |
| `fim` | O texto entregue. |

O `uso`, o `fim` e o `erro` saem de um lugar só (`comFim`), igual para os quatro. Um motor que
não tem um evento não o inventa: o Claude Code não pede aprovação dele, então não manda
`aprovacao`.

## As capacidades declaradas (Etapa 23)

Cada adaptador declara o que faz (`CAPACIDADES_DOS_ADAPTADORES`). `capacidadesDaIa` soma o que vem
do modelo: se entende imagens e a janela de contexto.

| | Chat | Claude (API) | Codex | Claude Code | Antigravity |
|---|---|---|---|---|---|
| Texto ao vivo | sim | sim | sim | sim | sim |
| Ferramentas do hub | sim | sim | sim (dynamicTools) | sim (Tool Gateway) | sim (Tool Gateway) |
| Parar no meio | sim | sim | sim | sim | sim |
| Continua a conversa ao refazer a etapa | não | não | sim, enquanto o Codex do hub está aberto | sim | sim |
| Laço de agente próprio | não | não | sim | sim | sim |
| Atende pedidos de ajuda dos colegas | sim | sim | não | não | não |
| Servidores MCP cadastrados | sim | sim | não | não | não |
| Pede aprovação dos comandos dele | não | não | sim | não | não |

O hub usa as capacidades assim:
- **Pedido de ajuda:** só vai a quem atende colegas. Quem não atende recebe a resposta "faz etapas
  inteiras".
- **Laço próprio:** a etapa vai inteira numa vez. As trocas de modelo e as esperas entre
  tentativas valem só para quem não tem laço próprio.
- **Servidores MCP de fora:** só para quem os recebe.
- **A sugestão de IA:** etapa com ferramentas não vai para quem não usa as do hub. O material
  longo pesa contra uma janela pequena (a janela declarada).
- **A página IA:** cada cartão mostra "No hub: …" com o que a IA faz.

## A sessão (Etapa 23)

Toda etapa que roda no Codex ou no Claude Code ganha o id da conversa do motor. O hub guarda esse
id por execução e bloco. Numa nova tentativa do mesmo bloco, na mesma execução e na mesma IA, ele
pede para continuar. Isso vale para "Tentar de novo", para a etapa parada pela pessoa, para a volta
da revisão e para um ajuste. O pedido vem com "Nova tentativa desta etapa…", e a linha da etapa
diz "continuou a conversa".

- **Codex:** um turno novo no mesmo thread. Só se o Codex do hub ainda está aberto e nada mudou
  nas instruções, nas ferramentas, na pasta e na cautela da Etapa 30. Uma permissão mais restrita
  não herda um thread mais solto. O thread é efêmero: se ele sumiu, começa outro com o pedido de
  sempre.
- **Claude Code:** `--session-id <uuid>` na primeira vez e `--resume <uuid>` na nova tentativa. A
  sessão fica no histórico do próprio Claude Code, que a apaga sozinho depois de um tempo. Se ela
  sumiu ("No conversation found"), começa outra. O teste de conexão continua com
  `--no-session-persistence` e não deixa nada no histórico.
- **Antigravity:** um `conversation_id` por etapa, salvo na pasta de dados do hub
  (`antigravity/sessoes`). Na nova tentativa, o worker retoma (`RESUME`); se a conversa sumiu
  antes de começar, abre outra com o pedido de sempre.
- **Chat e Claude pela API:** não guardam conversa. Quem continua é o hub, pelo checkpoint da etapa
  (D57), como antes.

## Os cinco adaptadores

| | IAs pela API (compatíveis com a OpenAI) | Claude pela API | Codex (plano do ChatGPT) | Claude Code (plano do Claude) | Antigravity (experimental) |
|---|---|---|---|---|---|
| **Onde** | `motorDeChat` → `rodarAgente` (núcleo) | `motorClaude` (SDK oficial da Anthropic) | `codex.ts` (`codex app-server`, JSON-RPC) | `claude-code.ts` (o `claude` da pessoa, `-p` e `stream-json`) | `antigravity.ts` (o `agy` da pessoa, `stream-json` na entrada e na saída; D104) |
| **IAs** | Gemini, Mistral, OpenRouter, GitHub Models, OpenAI, Ollama | Claude | Codex | Claude Code | Antigravity |
| **Começar** | mensagem de sistema + mensagem da pessoa | `system` + mensagem | `thread/start` + `turn/start` (ou só `turn/start`, ao continuar) | `--append-system-prompt-file` + entrada padrão, com `--session-id` (ou `--resume`) | uma linha `user` na entrada padrão, com as instruções da etapa no começo da mensagem (o `agy` não tem instruções de sistema); `--conversation` para continuar |
| **Texto ao vivo** | `stream: true`, os pedaços `delta.content` | `messages.stream`, os pedaços `text_delta` | `item/agentMessage/delta` | `text_delta` do `stream-json` | `text_delta` dos `step_update` |
| **Ferramentas** | `tools` no formato da OpenAI; o laço do núcleo chama `executar` | `tools` do SDK; o laço do adaptador chama `executar` | `dynamicTools` no `thread/start`; o Codex chama com `item/tool/call` (D50) | Tool Gateway: um endereço MCP só da etapa, com só as ferramentas do hub (D39) | Tool Gateway pelo `.agents/mcp_config.json` da pasta de trabalho da etapa |
| **Permissão** | a do hub, dentro de `executar` | a do hub | a do hub; os pedidos de aprovação do próprio Codex também vão para a caixa do hub | a do hub (as ferramentas próprias do Claude Code ficam desligadas: `--tools ""`) | a do hub; o `--settings` da sessão libera só o MCP do hub e nega comandos (sem tela, o `agy` nega sozinho o que pediria) |
| **Cancelar** | aborta o `fetch` | aborta o stream | `turn/interrupt` e encerra o processo | encerra o processo | encerra o processo |
| **Uso** | `usage` da resposta | `usage` do SDK | o fim do turno | o evento `result` | o `usage` do evento `result` |
| **Voltas por etapa** | a política (`turnos_etapa`, padrão 8) | a política | o laço do Codex | `--max-turns 30` | o laço do Antigravity |
| **Login** | a chave no cofre do sistema | a chave no cofre | o login do próprio Codex (o hub não vê) | o login do próprio Claude Code (o hub não vê) | o login do próprio `agy`, com a conta Google (o hub não vê) |

O conector ACP (`acp.ts`, D113) é o sexto: serve aos agentes que a pessoa conecta pelo comando e ao
Grok Build (D133), que o hub instala e roda como `grok agent [--model <id>] stdio`. Ele pede ao Grok
Build que use o login guardado (`authenticate` com `cached_token`) e lê o modelo da sessão nas
`configOptions`. A permissão de cada ação dele passa pelo hub (`session/request_permission`).

## A passagem entre IAs

Uma IA nunca fala direto com a outra: a passagem é sempre pelo hub.

- **Etapa seguinte:** a etapa recebe, no pedido, as entregas das etapas de que depende, dentro
  do pacote de contexto. Quando a etapa anterior foi feita por outra IA, a conversa registra a
  passagem (de qual IA para qual, e quantos tokens de contexto foram).
- **Ajuda de outro tipo de trabalho (`pedir_ajuda`):** quem ajuda pode estar em outra IA. O hub
  leva o pedido e devolve a resposta, com os limites da política.
- **Revisão independente** (política `revisao_independente`): a revisão usa uma IA diferente
  das que fizeram o trabalho na execução. Usa a principal se ela não trabalhou; senão, a que o
  hub sugere entre as conectadas. Sem outra IA conectada, fica a da revisão.

## A escolha da IA de cada etapa

- **A ordem:** a IA escolhida na parte, depois a principal. A reserva da D40 continua: se a IA
  escolhida falha por algo que não é da conta, a principal assume.
- **A sugestão:** `sugerirIa` olha o que a etapa precisa (ferramentas, código, imagem, material
  longo, raciocínio, economia) e as IAs conectadas, e diz uma, com o motivo. Aparece no roteiro e
  no bloco. Desde a Etapa 27 (D68), `escolherIa` também escolhe sozinha quando a etapa não tem IA
  conectada.
- **O histórico (D76):** as duas recebem o histórico das IAs (`HistoricoDasIas`: etapas e falhas
  nos últimos 30 dias, e se corrigiu o projeto na última comparação). `pesoDoHistorico` tira 3
  pontos de quem falha muito e soma 1 a quem quase não falha; nas etapas de código, a comparação
  vale ±1. O servidor manda o histórico em `/api/ia`, e o HUD prevê a mesma escolha.
- **A mesma etapa em várias IAs (D76):** o bloco com `varias_ias` (2 ou 3 motores) vira, ao
  começar a execução (`expandirVariasIas`), uma versão por IA (`versao_de`, a IA fixa, só
  leitura) e um bloco que escolhe (`escolhe`, o Hex, com o id do original). Quem escolhe vai com
  uma IA que não fez nenhuma versão, quando houver. Da entrega dele, a linha "Escolhida: …" fica no
  evento (`dados.versao_escolhida`) e só a versão segue.
