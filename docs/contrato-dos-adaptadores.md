# O contrato comum dos adaptadores de IA (Etapa 21, D61)

O hubagentes fala com IAs de quatro jeitos. Cada etapa de uma tarefa é feita por uma delas: a do
bloco, a do agente ou a da equipe. Para a etapa, não importa qual: as quatro cumprem o mesmo
contrato, e trocar de IA não muda o que o agente recebe nem o que o hub registra.

## As seis partes do contrato

| Parte | O que é | Quem garante |
|---|---|---|
| **Começar** | A etapa recebe as instruções (quem o agente é) e o pedido (o que fazer, com o material). As duas partes vêm do pacote de contexto (Etapa 17), o mesmo para qualquer IA. | O hub monta; o adaptador entrega à IA do jeito dela. |
| **Texto ao vivo** | O texto da resposta chega aos pedaços (`aoTexto`), e a conversa mostra enquanto ele chega (D53). | O adaptador traduz o streaming da IA. |
| **Chamada de ferramenta** | A IA pede uma ferramenta; quem roda é sempre o hub (`executar`). | O adaptador leva o pedido ao hub e devolve o resultado à IA. |
| **Permissão** | Antes de cada ferramenta, o hub decide: pode, pergunta à pessoa, ou nunca. A autonomia do agente e a aprovação prévia (Etapa 18) entram aqui. | Só o hub. O adaptador nunca usa a aprovação própria da IA para as ferramentas do hub. |
| **Cancelar** | "Parar" e o tempo máximo da etapa param a IA no meio (`AbortSignal`). | O adaptador encerra a chamada ou o processo. |
| **Uso** | O modelo que respondeu, os tokens de entrada e saída, o tempo e as ferramentas usadas. Vão para a tabela de uso: o consumo, os limites e o Desempenho. | O adaptador lê da IA; o hub grava. |

Em código, o contrato é o `MotorDeExecucao` de `pacotes/servidor/src/motores.ts`. A entrada é
`EntradaDoMotor`: instruções, pedido, ferramentas, `executar`, sinal, `aoTexto`, `aoMudar` e
voltas. A saída é a do laço do núcleo: texto, modelo, tokens, tempo e as ferramentas usadas.

## Os quatro adaptadores

| | IAs pela API (compatíveis com a OpenAI) | Claude pela API | Codex (plano do ChatGPT) | Claude Code (plano do Claude) |
|---|---|---|---|---|
| **Onde** | `motorDeChat` → `rodarAgente` (núcleo) | `motorClaude` (SDK oficial da Anthropic) | `codex.ts` (`codex app-server`, JSON-RPC) | `claude-code.ts` (o `claude` da pessoa, `-p` e `stream-json`) |
| **IAs** | Groq, Gemini, Mistral, OpenRouter, GitHub Models, OpenAI, Ollama | Claude | Codex | Claude Code |
| **Começar** | mensagem de sistema + mensagem da pessoa | `system` + mensagem | `thread/start` + `turn/start` | `--append-system-prompt-file` + entrada padrão |
| **Texto ao vivo** | `stream: true`, os pedaços `delta.content` | `messages.stream`, os pedaços `text_delta` | `item/agentMessage/delta` | `text_delta` do `stream-json` |
| **Ferramentas** | `tools` no formato da OpenAI; o laço do núcleo chama `executar` | `tools` do SDK; o laço do adaptador chama `executar` | `dynamicTools` no `thread/start`; o Codex chama com `item/tool/call` (D50) | Tool Gateway: um endereço MCP só da etapa, com só as ferramentas do hub (D39) |
| **Permissão** | a do hub, dentro de `executar` | a do hub | a do hub; os pedidos de aprovação do próprio Codex também vão para a caixa do hub | a do hub (as ferramentas próprias do Claude Code ficam desligadas: `--tools ""`) |
| **Cancelar** | aborta o `fetch` | aborta o stream | `turn/interrupt` e encerra o processo | encerra o processo |
| **Uso** | `usage` da resposta | `usage` do SDK | o fim do turno | o evento `result` |
| **Voltas por etapa** | a política (`turnos_etapa`, padrão 8) | a política | o laço do Codex | `--max-turns 30` |
| **Login** | a chave no cofre do sistema | a chave no cofre | o login do próprio Codex (o hub não vê) | o login do próprio Claude Code (o hub não vê) |

## A passagem entre IAs

Uma IA nunca fala direto com a outra: a passagem é sempre pelo hub.

- **Etapa seguinte:** a etapa recebe, no pedido, as entregas das etapas de que depende, dentro
  do pacote de contexto. Quando a etapa anterior foi feita por outra IA, a conversa registra a
  passagem (de qual IA para qual, e quantos tokens de contexto foram).
- **Ajuda a um colega (`pedir_ajuda`):** o colega pode estar em outra IA (a dele). O hub leva o
  pedido e devolve a resposta, com os limites da política.
- **Revisão independente** (política `revisao_independente`): o Hex revisa com uma IA diferente
  das que fizeram o trabalho na execução. Usa a da equipe se ela não trabalhou; senão, a que o
  hub sugere entre as conectadas. Sem outra IA conectada, fica a dele.

## A escolha da IA de cada etapa

- **A ordem:** a IA do bloco, depois a do agente, depois a da equipe. A reserva da D40 continua:
  se a IA própria falha por algo que não é da conta, a da equipe assume.
- **A sugestão:** `sugerirIa` olha o que a etapa precisa (ferramentas, código, imagem, material
  longo, raciocínio, economia) e as IAs conectadas, e diz uma, com o motivo. Aparece no roteiro e
  no bloco. Não escolhe sozinha: a pessoa escolhe no bloco do fluxo.
