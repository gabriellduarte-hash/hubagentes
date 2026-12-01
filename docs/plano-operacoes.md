# Plano: projetos, memória, operações e colaboração entre IAs (D54)

Este plano desmembra em etapas do hubagentes:

- **[discussoes-2026-12-01.md](discussoes-2026-12-01.md):** a consolidação das discussões de
  30/11 e 01/12;
- **[roteiro-conectores-v0.2.md](roteiro-conectores-v0.2.md), §15 a §17:** o comportamento dos
  agentes e as fases A a H.

Cada etapa diz:

- o que já existe no código;
- o que falta construir;
- como saber que ficou pronta;
- o que depende de uma decisão do Gabriel.

Os documentos chamam o produto de "HUD"; aqui, é o hubagentes. Os nomes dos componentes (Policy
Engine, Context Manager…) vêm dos documentos e aparecem uma vez com o que são no código. Tudo
continua um único programa (o monólito modular): cada componente é um módulo, não um serviço à
parte.

## 1. O que o documento de 01/12 traz de novo

Muito do documento já estava no roteiro v0.2 (§15 a §17):

- agente, assistente e bot;
- os oito agentes;
- os níveis de autonomia;
- as operações persistentes;
- os conectores;
- os limites de delegação.

O que é novo:

- **colaboração entre IAs** (§5): papéis por etapa (planejar, executar, revisar), passagem pelo
  hub e escolha da IA pela capacidade;
- **memória de projetos** (§7):
  - a pasta de conhecimento em Markdown;
  - o estado no SQLite;
  - checkpoints;
  - contexto por camadas;
  - a busca FTS5;
- **Obsidian** (§8): opcional, começando pela mesma pasta aberta como cofre (vault);
- **uma ordem diferente:** a memória vem primeiro, antes das operações e dos conectores.

## 2. O que já existe

| No documento | Hoje no hubagentes | O que falta |
|---|---|---|
| Orchestrator | O roteiro do pedido (`nucleo/src/roteiro.ts`, D37) e a divisão pela equipe (`orquestracao.ts`, D38). O Dot é a porta de entrada; o roteiro é um passo à parte, como o documento pede. | Um responsável principal explícito em cada tarefa. |
| Workflow Engine | O fluxo da tarefa (`execucao.ts`): dependências e etapas em paralelo (D38). | Condições ("se falhar, faça…"). |
| Scheduler | O agendador no servidor (`servidor/src/agendador.ts`). | Gatilhos que não são horário. |
| Event Bus | Os eventos de cada tarefa no SQLite, e o `/api/eventos` para o painel. | Eventos de fora (arquivo, commit) e operações que os escutam. |
| Task Manager | As tarefas, as execuções e o "⋯" (D53). | — |
| Permission Engine | As pastas autorizadas (`permissoes.ts`), as perguntas de aprovação e o envio aprovado ao agendar (D53). | As categorias leitura, escrita, envio externo e destrutiva; permissão por agente. |
| Policy Engine | `politica.ts`: profundidade 3, tentativas 2, 4 agentes por tarefa, IAs simultâneas por tipo, reserva e revisão externa (D38, D40, D44). Os limites do §4.3 já são o padrão. | Autonomia, custo ou tokens por tarefa, tempo por tarefa. |
| Delegação e consulta | `pedir_ajuda` por capacidade, com limite: é a consulta. | A delegação formal: transferir uma parte, com responsável e resultado. |
| Runtimes | Claude Code (Tool Gateway, D39), Codex (dynamicTools, D50), Claude pela API, Ollama, Gemini, Groq e OpenRouter. | O contrato comum escrito; a escolha da IA pela capacidade. |
| IA de cada um | A IA do agente, a IA da equipe e a reserva (D25, D40). | A IA por papel ou por etapa. |
| Métricas | O Desempenho (D40): etapas, falhas, tempo, tokens e ferramentas, por agente e por IA. | Retrabalho, eficiência da delegação, custo por tarefa, uso do contexto. |
| Tool Gateway | O gateway do Claude Code, e um único `executar` para o Codex e as APIs, com a mesma permissão (D50). | Uma auditoria que dê para consultar; as categorias. |
| MCP | `mcp-cliente.ts`: STDIO e Streamable HTTP, servidor confiável ou não. | A descoberta na tela de Conexões. |
| Credential Manager | O cofre do sistema (`cofre.ts`). | — |
| Conectores | E-mail (SMTP e Google com OAuth e PKCE, D45), Tavily (D44) e GitHub. | Uma página de Conexões única, com a saúde de cada uma; Drive, Agenda, Notion, Slack. |
| Memória | O caderno da empresa (sobre, regras, glossário, documentos), e o tom e as regras de cada agente. | Projeto, estado, checkpoints, histórico pesquisável. |
| HPS | `agentes-nativos/` e `contratos`: papel, instruções, limites, capacidades e ferramentas (D34). | Objetivos, critérios de qualidade e autonomia. |
| Visualizador | Documentos, planilhas, cartões e arquivos salvos (D53). | Vira a base da página do projeto. |

## 3. Pontos para acertar antes de implementar

1. **O nome da pasta.** O documento usa `.hud/`. Fica `.hubagentes/` (D55): é o nome do
   produto, e `.hud` é genérico demais para ficar na pasta de um projeto qualquer.
2. **Ler e-mails e criar rascunhos no Gmail.** O documento e a Fase F do v0.2 contam com isso.
   - **O bloqueio:** pelo login do Google, `gmail.readonly` e `gmail.compose` são permissões
     restritas. Exigem a avaliação de segurança paga do Google (D51).
   - **A alternativa:** ler pelo IMAP com a senha de app da pessoa, a mesma do envio por SMTP. É
     só leitura, fica no cofre e não passa pela análise do Google.
   - *Decisão do Gabriel:* IMAP, esperar, ou deixar a leitura de e-mail de fora.
3. **Memória do agente** ("aprendizados duradouros").
   - **Hoje,** quem escreve as regras e o tom do agente é a pessoa.
   - **O risco:** aprender sozinho mudaria o comportamento sem a pessoa ver.
   - **A proposta:** o agente sugere ("Aprendi: …"), e a pessoa aceita ou descarta.
4. **Operações em cima de tarefas.** O beta é feito de tarefas. Uma operação gera tarefas, então
   nada do que existe quebra: o agendamento de hoje vira um tipo de gatilho.
5. **Login das IAs.** O documento confirma a regra que já vale:
   - o hub não toca na conta do Claude nem do ChatGPT. O Claude Code e o Codex usam o login do
     programa da própria pessoa; as APIs usam chave; nada de cookies do navegador;
   - um "Gemini CLI" só entra com o login oficial dele.

## 4. As etapas

A numeração continua a do [roteiro](roteiro.md), depois da Etapa 14 (o SDK). As Etapas 11 a 14 seguem como estão.

### Etapa 15. Projetos e a pasta de conhecimento

*Do documento: Fase 1 (itens 1 e 2). Sem Obsidian por agora (D55): só os arquivos `.md`. Feita: D56.*

**Construir:**

- [x] **O projeto:**
  - no SQLite, com nome, pasta (autorizada) e data;
  - a tarefa ganha um `projeto` opcional.
- [x] **A pasta `.hubagentes/` na pasta do projeto,** criada aos poucos:
  - `PROJETO.md` (curto: objetivo, escopo, situação);
  - `ESTADO_ATUAL.md` e `CONVENCOES.md`;
  - `decisoes/`, com um arquivo por decisão.

  Cada um com propriedades em YAML no topo (`tipo`, `projeto`, `situacao`): Markdown comum, que
  qualquer editor abre (e o Obsidian também, se um dia entrar).
- [x] **A página do projeto:**
  - os documentos, que abrem no visualizador (D53);
  - as tarefas do projeto;
  - as propostas dos agentes, para aceitar ou descartar.
- [x] **Os agentes:**
  - leem a pasta e escrevem nela com a trava de sempre;
  - mudar um documento oficial (o `PROJETO.md`, as decisões) é uma proposta que a pessoa aceita.
- [x] **Edição de fora:** antes de escrever, o hub confere se o arquivo mudou desde que foi lido.
  - Se mudou, não sobrescreve: guarda uma cópia de conflito e avisa.
  - Qualquer editor, uma sincronização ou o Git contam como edição de fora.

**Pronto quando:**

- um projeto nasce de uma pasta;
- um documento editado em outro programa aparece atualizado no hub;
- um agente que tenta escrever por cima de uma edição de fora não a apaga.

### Etapa 16. Estado do projeto, histórico e checkpoints

*Do documento: Fase 1 (itens 3, 5 e 6). Feita: D57.*

**Construir:**

- [x] **O estado no SQLite:**
  - as tarefas do projeto (feitas, em andamento, na fila);
  - o que está bloqueado;
  - as decisões (com o link do arquivo);
  - os problemas em aberto e as próximas ações.
- [x] **O progresso:** tarefas feitas sobre o total, com peso opcional por tarefa. Nunca um número
  da IA.
- [x] **A entrega estruturada:** no fim da etapa, o hub pede um bloco curto (o que mudou,
  arquivos, testes, evidências, limites) e junta ao que já registra (ferramentas usadas, arquivos
  salvos, comandos).
- [x] **O checkpoint:** um por etapa concluída ou interrompida, feito desse material. Não guarda
  o raciocínio da IA. "Retomar" começa do último.
- [x] **O histórico pesquisável:** índice FTS5 (do SQLite) sobre as entregas, as notas e os
  documentos do projeto.

**Pronto quando:**

- uma tarefa parada no meio (o app fechado) volta com "Retomar", e o agente recebe o checkpoint;
- uma decisão antiga aparece pela busca de uma palavra.

### Etapa 17. Contexto sob medida

*Do documento: Fase 1 (item 4), §7.6 e §7.7. É o "Context Manager". Feita: D58.*

**Construir:**

- [x] **O pacote de contexto de cada etapa, em camadas:**
  1. a visão geral do projeto, sempre curta;
  2. o caderno e as regras;
  3. o material e as entregas de que a etapa depende;
  4. os trechos achados pela busca;
  5. o checkpoint, quando retoma.
- [x] **O orçamento por IA:** o tamanho do contexto de cada modelo. O Desempenho registra o que
  entrou, o "uso do contexto".
- [x] **O mesmo pacote para qualquer IA** (Claude Code, Codex, API, Ollama): trocar de IA não perde
  nada.

**Pronto quando:**

- a mesma etapa, feita com duas IAs, recebe o mesmo pacote;
- em tarefas longas, os tokens por etapa caem (medido no Desempenho).

### Etapa 18. Contrato do agente, autonomia e políticas

*Do documento: Fase 2 (item 4). Do roteiro v0.2: as Fases A e D. Feita: D59 (a política por operação entra com a Etapa 19).*

**Construir:**

- [x] **No HPS:** objetivos, responsabilidades, critérios de qualidade e a autonomia padrão
  (reativo, assistido, coordenado, autônomo).
- [x] **As categorias de ferramenta:** leitura, escrita, envio externo e destrutiva. Cada
  ferramenta, do hub e do MCP, ganha a sua.
- [x] **A política por agente e por operação:** o que pode sem perguntar.
  - O "envio aprovado ao agendar" (D53) vira um caso de aprovação prévia: destino, pasta ou
    ferramenta, sempre com desfazer.
- [x] **Os limites que faltam:** custo ou tokens por tarefa, tempo por tarefa e turnos por etapa.

**Pronto quando:**

- um agente "assistido" só sugere;
- um envio externo pergunta, menos o que foi aprovado antes;
- estourar o orçamento para a tarefa, com aviso.

### Etapa 19. Operações e gatilhos

*Do documento: Fase 2. Do roteiro v0.2: a Fase C. Feita: D60.*

**Construir:**

- [x] **As entidades:**
  - **Objetivo;**
  - **Operação:** uma responsabilidade contínua, com dono, autonomia, gatilhos, estado e as
    tarefas que gerou;
  - **Rotina:** o agendamento de hoje, como um tipo de gatilho;
  - **Evento.**
- [x] **Gatilhos sem IA:**
  - horário (já existe);
  - arquivo novo ou alterado numa pasta autorizada;
  - commit novo num repositório (Git local);
  - execução concluída ou com falha;
  - um limite (falhas no Desempenho, por exemplo).
- [x] **Regras locais antes da IA:** filtrar, não repetir o mesmo evento, juntar eventos numa
  janela de tempo.
- [x] **A página "Operações":** ativa ou pausada, os últimos eventos, as tarefas que gerou e quanto
  gastou.
- [x] **O primeiro caso: o Patch acompanha um repositório.**
  1. Um commit novo chega.
  2. Os testes rodam como um comando, sem IA.
  3. Se passaram, o hub só registra.
  4. Se falharam, o Patch diagnostica e propõe a correção, que pede aprovação.
  5. Os testes rodam de novo, e tudo fica registrado.
- [x] **O segundo caso:** a tarefa agendada de e-mail vira uma operação, com o envio aprovado.

**Pronto quando:**

- com os testes passando, nenhuma chamada de IA acontece (contado no Desempenho);
- com falha, nasce uma tarefa do Patch com o diagnóstico e o pedido de aprovação.

### Etapa 20. Conexões

*Do documento: Fase 3. Do roteiro v0.2: as Fases E a G. Feita a página, o registro, a auditoria e o diagnóstico: D62. Os conectores novos esperam decisões (D62).*

**Construir:**

- [x] **A página "Conexões":** cada conta (Google, e-mail, Tavily, GitHub, servidores MCP) com:
  - o estado;
  - as permissões dadas pelo serviço;
  - os agentes que a usam;
  - o teste de saúde;
  - desconectar, que revoga o acesso quando o serviço deixa.
- [x] **O registro de ferramentas:** a categoria de cada uma e os agentes que podem usá-la (hoje,
  é pelo cargo).
- [x] **A auditoria:** a lista das chamadas, com filtro. Os eventos já existem; falta a vista.
- [x] **O diagnóstico** com os estados do §6.7:
  - conta desconectada;
  - permissão do serviço faltando;
  - sem permissão no hub;
  - precisa aprovar.
- [ ] **Os próximos conectores, na ordem proposta:**
  1. Google Drive com `drive.file`, que não é sensível;
  2. Google Agenda, que é sensível e entra com a verificação do Google;
  3. ler e-mail (ver o ponto 2 da seção 3);
  4. Notion, pelo MCP oficial;
  5. Slack.

**Pronto quando:**

- uma conexão é usada por dois agentes, em duas IAs diferentes;
- desconectar corta o acesso de todos;
- cada falha aparece com o motivo e o que fazer.

### Etapa 21. Colaboração entre IAs

*Do documento: Fase 4 e §5. Feita: D61 (o contrato escrito: [contrato-dos-adaptadores.md](contrato-dos-adaptadores.md)).*

**Construir:**

- [x] **A IA por etapa:** no roteiro e no fluxo, cada etapa pode ter a sua (planejar com uma,
  executar com outra, revisar com uma terceira). Hoje, a IA é do agente.
- [x] **A escolha pela capacidade:** a etapa diz do que precisa (ferramentas, imagem, contexto
  longo, custo), e o hub escolhe entre as IAs conectadas. Começa como sugestão no roteiro.
- [x] **A passagem entre IAs, sempre pelo hub,** como o `pedir_ajuda` já faz: o pedido, o pacote
  de contexto e o resultado ficam registrados.
- [x] **A revisão independente:** o Hex com uma IA diferente da que fez o trabalho (uma opção da
  política).
- [x] **O contrato comum dos adaptadores, escrito:** começar, texto ao vivo, chamada de
  ferramenta, permissão, cancelar e uso. Os quatro adaptadores de hoje já fazem isso.

**Pronto quando:** "Claude planeja → Codex implementa e testa → Claude revisa → Hex revisa" roda
como um fluxo, com o contexto passando pelo hub.

### Depois, sem data

- **O Obsidian** (abrir a pasta como cofre, um plugin, ou a API): só depois dos arquivos `.md` em
  uso, e com benefício claro (D55).
- **A busca semântica:** quando a FTS5 deixar de achar o que importa em projetos reais.
- **O Explore** (Fase H do v0.2): apps, agentes, skills e fluxos, pelo gerenciador de pacotes.

## 5. A ordem, e por quê

**A ordem proposta:** 15 → 16 → 17 → 18 → 19 → 21, com a 20 em paralelo.

- **A memória primeiro, como o documento propõe.** Projeto, estado e contexto são a base das
  operações e da colaboração entre IAs. O Obsidian fica para depois (D55): a Etapa 15 usa só
  arquivos `.md`.
- **A Etapa 18 antes da 19.** Uma operação que age sozinha precisa dos limites de autonomia antes.
- **A Etapa 20 corre em paralelo.** Ela quase não depende das outras: é tela, registro e conectores
  novos. Se os testes do beta pedirem mais conectores, ela sobe na fila.

**Onde ficam as fases do roteiro v0.2:**

| Fase | Vai para |
|---|---|
| A | Etapa 18 |
| B | Feita em grande parte (D38); o resto na 18 e na 21 |
| C | Etapa 19 |
| D | Etapas 16 a 18 |
| E | Etapa 20 |
| F | Etapas 19 e 20 |
| G | Etapas 20 e 21 |
| H | Depois |

## 6. As questões em aberto (§12), com uma recomendação

O Gabriel aceitou as recomendações, menos a 1 e a 10, que mudaram (D55):

- **1:** tudo começa no nível assistido. Numa ação agendada, se a primeira execução teve todos os
  itens permitidos e terminou sem erro, as próximas seguem sozinhas para esses itens.
- **10:** sem Obsidian por agora; só arquivos `.md`.

A tabela abaixo é a recomendação original.

| # | Questão | Recomendação |
|---|---|---|
| 1 | Autonomia padrão | Nas tarefas, todos reativos (como hoje). As operações começam como assistidas. Coordenado só por operação, escolhido pela pessoa. Autônomo só depois de números bons no Desempenho. |
| 2 | Ação externa sem aprovação | Só o que a pessoa aprovou antes, naquela operação (destino ou ferramenta), como no envio agendado (D53). Ação destrutiva, nunca. |
| 3 | Esquemas de Objetivo, Operação, Rotina, Evento e Checkpoint | Definir nas Etapas 16 e 19, com o mínimo, e crescer pelo uso. |
| 4 | Pesos do progresso | A contagem de tarefas; um peso por tarefa, opcional, dado pela pessoa. |
| 5 | Limites na tela | Os de hoje (D38, D44), mais o custo e o tempo por tarefa. Os turnos ficam nas opções avançadas. |
| 6 | Contrato dos runtimes | Escrito a partir do que os quatro adaptadores já fazem (Etapa 21). |
| 7 | Login de cada runtime | O de cada programa (Claude Code, Codex), chave nas APIs, nada de cookies. Já é a regra. |
| 8 | Primeiro conector em produção | O envio pelo Gmail já está no beta. O próximo é o Drive com `drive.file`. A leitura de e-mail depende do ponto 2 da seção 3. |
| 9 | Conflitos de edição | Nunca sobrescrever: conferir antes de escrever, cópia de conflito e aviso. |
| 10 | Plugin do Obsidian | Não por enquanto: primeiro o nível A em uso. |
| 11 | Busca semântica | Quando a FTS5 falhar em projetos reais, medido. |
| 12 | Por quanto tempo guardar | Os eventos das execuções por 90 dias (dá para mudar); os últimos checkpoints de cada tarefa; os arquivos de evidência ficam na pasta do projeto. |
