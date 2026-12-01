# HUD — Consolidação das discussões após a atualização do projeto

**Período coberto:** 30/11/2026 (a partir do marco “Atualização do projeto”) até 01/12/2026  
**Natureza do documento:** consolidação das discussões, decisões, recomendações e pontos em aberto.  
**Escopo:** evolução do HUD para uma plataforma de operações autônomas multiagente, conectores, colaboração multimodelo, memória de projetos e integração com Obsidian.

> Este documento registra o que foi discutido após o marco indicado. Recomendações são identificadas como tais; propostas ainda não aprovadas permanecem como pontos em aberto. Ele não substitui a arquitetura geral do HUD nem altera automaticamente sua versão oficial.

---

## 1. Direção geral do produto

A discussão consolidou uma mudança importante de posicionamento: o HUD não deve ser entendido apenas como uma interface de chat com vários personagens de IA. A direção desejada é uma **plataforma de operações autônomas multiagente**, na qual agentes especializados acompanham objetivos, executam tarefas, reagem a eventos e colaboram sob a coordenação do sistema.

O chat continua sendo uma das interfaces de interação, mas não é o núcleo arquitetural. O sistema deve conseguir manter responsabilidades e operações ativas mesmo quando não há uma conversa aberta ou uma solicitação nova do usuário.

### 1.1 Princípios preservados

- Multi-Agent Workspace, com agentes especializados e workspaces próprios.
- Orquestração central do HUD, sem transformar o produto em um único chat com subagentes invisíveis.
- Execução híbrida: recursos locais e serviços externos.
- Arquitetura modular monolith, adequada a um projeto desenvolvido e mantido individualmente.
- O HUD mantém o controle sobre tarefas, permissões, workspaces, conexões, estado e histórico.
- Modelos e runtimes podem ser substituídos sem reconstruir a definição dos agentes.
- A automação deve priorizar mecanismos determinísticos e locais antes de acionar modelos de linguagem.
- A operação deve continuar útil mesmo sem Obsidian ou integrações externas opcionais.

## 2. Agentes, assistentes e bots

Foi discutida a diferença entre agentes, assistentes e bots para evitar que os agentes do HUD sejam implementados apenas como bots reativos.

As definições operacionais adotadas para o projeto são:

| Conceito | Papel no HUD |
|---|---|
| **Agente** | Entidade orientada a objetivos, capaz de interpretar estado, planejar ações, utilizar ferramentas, acompanhar resultados e adaptar a execução. |
| **Assistente** | Interface de ajuda e interação com o usuário, contextual e conversacional; pode antecipar necessidades e encaminhar demandas. |
| **Bot** | Mecanismo delimitado, geralmente reativo, voltado a uma operação específica ou automação previsível. |

Essas categorias não são universais; servem como distinções práticas para a arquitetura do HUD. Bots continuam úteis como mecanismos internos, mas não devem limitar o comportamento dos agentes.

### 2.1 Agentes principais

A estrutura de oito agentes permanece:

- **Nix:** pesquisa, navegação, coleta de informações e fontes.
- **Byte:** dados, planilhas, estatística, consultas e análises.
- **Patch:** programação, edição de código, debugging, terminal, Git/GitHub e engenharia de software.
- **Glitch:** criação e produção de conteúdo.
- **Nova:** planejamento e estratégia.
- **Hex:** revisão, validação, consistência e qualidade.
- **Quark:** investigação técnica, diagnóstico e resolução de problemas.
- **Dot:** assistente geral, entrada inicial e encaminhamento.

Dot pode funcionar como ponto de entrada, mas o Orchestrator permanece um serviço independente. Patch continua sendo o especialista formal em engenharia de software, e não apenas um executor de scripts.

## 3. Autonomia e operações persistentes

A arquitetura anterior já previa tarefas, workflows, agendamentos, eventos e orquestração, mas seu fluxo predominante era:

`solicitação do usuário → plano → execução dos agentes → resultado → encerramento`

A discussão identificou a necessidade de um ciclo persistente de responsabilidades que continue depois que uma tarefa individual termina.

### 3.1 Entidades operacionais

| Entidade | Significado |
|---|---|
| **Task** | Unidade de execução delimitada, com início, resultado e encerramento. |
| **Objective** | Resultado ou condição que se pretende alcançar. |
| **Operation** | Responsabilidade persistente que pode originar diversas tarefas ao longo do tempo. |
| **Routine** | Verificação ou atividade recorrente, normalmente disparada por agenda ou condição. |
| **Event** | Mudança observada que pode exigir uma reação do sistema. |

Foi proposta a inclusão de um **Agent Operations Manager**, responsável por acompanhar operações persistentes e transformar eventos relevantes em novas tarefas.

### 3.2 Exemplo de operação persistente

Um agente Patch acompanha um projeto de software:

1. Um evento informa que houve um novo commit.
2. Verificações determinísticas executam testes.
3. Se os testes falharem, o HUD aciona Patch para diagnosticar o problema.
4. Patch prepara uma correção, respeitando as permissões configuradas.
5. O sistema executa novamente os testes.
6. O resultado, as alterações e as evidências são registrados.
7. O usuário é notificado quando houver uma decisão ou aprovação necessária.
8. A operação permanece ativa e aguarda o próximo evento.

A operação não precisa manter um modelo ativo continuamente. Seu estado fica persistido e o sistema é reativado por eventos, rotinas ou condições.

### 3.3 Níveis de autonomia

Foram propostos quatro níveis configuráveis:

1. **Reativo:** o agente trabalha apenas quando solicitado.
2. **Assistido:** identifica oportunidades e recomenda ações, mas aguarda iniciativa ou confirmação.
3. **Coordenado:** pode iniciar tarefas, delegar e executar ações previamente autorizadas.
4. **Autônomo:** acompanha objetivos e toma decisões dentro das políticas e limites definidos.

A autonomia efetiva deve ser uma política do sistema, não apenas uma instrução no prompt do agente.

É importante distinguir:

- **Autonomia do agente:** interpretar objetivos, decidir como agir, planejar e utilizar ferramentas.
- **Autonomia do sistema:** detectar eventos, iniciar processos, administrar recursos, controlar execução e aplicar políticas.

### 3.4 Execução proativa em camadas

A recomendação foi utilizar quatro camadas, acionando LLMs somente quando necessário:

| Camada | Mecanismo | Exemplos |
|---|---|---|
| 1 | Automação determinística, sem LLM | Horários, arquivos alterados, processos concluídos, limites e testes. |
| 2 | Regras locais, sem LLM | Filtros de relevância, deduplicação, agrupamento e persistência. |
| 3 | Decisão inteligente com LLM | Diagnóstico, interpretação de contexto e escolha de agente. |
| 4 | Execução autônoma com LLM e ferramentas | Corrigir, atualizar, executar workflows e solicitar aprovação. |

O fluxo recomendado é:

`Event Bus → Trigger Engine → regras locais → construção de contexto → avaliação do agente → Policy Engine → Workflow Engine → validação → atualização da operação`

Essa abordagem reduz consumo de tokens, evita polling inteligente desnecessário e mantém decisões de risco sob controle.

### 3.5 Componentes envolvidos

Novos conceitos ou responsabilidades propostos:

- **Agent Operations Manager:** administra objetivos e operações persistentes.
- **Trigger Engine:** avalia eventos e condições que podem iniciar ações.
- **Policy Engine:** aplica limites de autonomia, permissões, aprovações e políticas.
- **Context Manager:** monta o contexto necessário para cada execução.
- **Memory Manager:** mantém e recupera conhecimento e estado persistente.

Componentes existentes que devem ser reaproveitados:

- Event Bus
- Scheduler
- Workflow Engine
- Task Manager
- Orchestrator
- Permission Engine
- Runtime Manager

A recomendação é ampliar responsabilidades e integrar módulos, não criar serviços independentes desnecessários.

## 4. Orquestração e colaboração entre agentes

Foi reafirmado o modelo de orquestração híbrida, hierárquica e orientada a eventos.

### 4.1 Separação de responsabilidades

- **Orchestrator:** decide quem deve trabalhar e coordena a demanda.
- **Workflow Engine:** determina quando e em que ordem as etapas são executadas.
- **Agentes:** decidem como executar suas especialidades.
- **Permission/Policy Engine:** controla o que pode ser feito e em quais condições.

Modalidades de execução:

1. **Orquestração centralizada:** o Orchestrator seleciona agentes e acompanha a tarefa.
2. **Workflows:** etapas, dependências, condições e paralelismo definidos.
3. **Colaboração dinâmica:** agentes podem solicitar contribuições, consultas ou revisões, sem retirar do HUD o controle global.

### 4.2 Delegação e consulta

- **Delegação:** transfere uma parte delimitada do trabalho a outro agente.
- **Consulta:** solicita contribuição pontual, sem transferir a responsabilidade principal.

Cada tarefa deve manter um responsável principal, mesmo quando vários agentes colaboram.

### 4.3 Limites operacionais sugeridos para testes

Valores iniciais propostos, ainda sujeitos a validação:

- Profundidade máxima de delegação: 3.
- Até 4 agentes simultâneos.
- Até 2 tentativas adicionais para falhas recuperáveis.
- Um responsável principal por tarefa.
- Limites configuráveis de turnos, tempo, custo/tokens e concorrência.
- Política explícita de parada, cancelamento e aprovação.

Métricas sugeridas:

- Task Completion Rate
- Average Execution Time
- Delegation Efficiency
- Token/Cost per Task
- Agent Success Rate
- Rework Rate
- Tool Success Rate
- Context Utilization

## 5. Colaboração multimodelo

A discussão diferenciou agente e modelo: **o agente representa a especialidade e a responsabilidade; o modelo é um motor de raciocínio que pode ser escolhido ou substituído**.

O objetivo não é apenas disponibilizar vários modelos no HUD. É permitir que o usuário escolha runtimes como Claude Code, Codex ou alternativas baseadas em Gemini, e que eles trabalhem sobre as mesmas definições de agentes, ferramentas, bibliotecas, workspaces e políticas.

### 5.1 Modalidades de colaboração

1. **Single Model:** um modelo conduz a execução.
2. **Multi-Model Sequential:** modelos diferentes atuam em sequência.
3. **Multi-Model Parallel:** modelos executam partes independentes simultaneamente.
4. **Multi-Model Collaborative:** modelos trocam resultados, revisam e ajustam iterativamente.

Papéis possíveis:

- **Planner:** planeja, divide tarefas e define critérios.
- **Executor:** implementa ou executa.
- **Reviewer:** valida de forma independente.
- **Researcher/Verifier:** pesquisa e verifica informações.
- **Specialist:** assume uma parte especializada.

Exemplo discutido:

`Claude planeja → Codex implementa e testa → Claude revisa → Hex faz revisão independente → Orchestrator consolida`

### 5.2 Execução assíncrona

A colaboração deve suportar:

- Fila de tarefas.
- Execução assíncrona e paralela.
- Estado persistente.
- Dependências e eventos de conclusão, falha ou bloqueio.
- Cancelamento, timeout e retomada.
- Contexto compartilhado estruturado.
- Registro de resultados e evidências.

Um modelo pode continuar trabalhando em uma tarefa independente enquanto outro está ocupado.

### 5.3 Regra de coordenação

Um modelo não deve chamar diretamente outro modelo. Ele solicita ao HUD uma transferência ou colaboração. O HUD:

1. valida a solicitação;
2. escolhe o agente, modelo e runtime adequados;
3. seleciona o contexto relevante;
4. aplica permissões e limites;
5. registra a execução;
6. recebe e consolida o resultado.

Isso evita ciclos infinitos, consumo descontrolado, conflitos e bypass das políticas.

### 5.4 Componentes propostos

- Model Collaboration Manager
- Model Assignment
- Shared Task Context
- Execution Queue
- Dependency Manager
- Result Evaluator
- Handoff Manager

As preferências de modelo podem existir por agente, papel, tarefa ou operação. O Model Router deve verificar capacidades necessárias e escolher um modelo compatível, em vez de fixar permanentemente um fornecedor em cada agente.

### 5.5 Interoperabilidade de runtimes

Camadas conceituais:

- **Agent Definition Layer:** HPS, identidade, instruções, skills e permissões.
- **Agent Runtime Layer:** Claude Code, Codex, Gemini/API, runtimes locais e outros.
- **HUD Control Layer:** tarefas, workspaces, bibliotecas, permissões, histórico e coordenação global.
- **Runtime Adapter Layer:** traduz o contrato comum para cada runtime.

A interface de conexão pode ser unificada, mas autenticação e integração precisam respeitar os fluxos oficiais de cada fornecedor. Não se deve presumir que uma assinatura consumer autoriza chamadas programáticas de terceiros, nem reutilizar cookies ou tokens privados de sessões de navegador.

O HUD deve continuar como autoridade sobre identidade, permissões, estado e coordenação global. Um runtime externo pode coordenar subtarefas internas dentro de limites explícitos, mas não deve competir com o Orchestrator do HUD pelo controle da mesma tarefa.

## 6. Connectors Hub e integração com serviços externos

Foi discutida uma experiência de conexão de serviços semelhante a hubs de conectores de plataformas de agentes. O objetivo é permitir que o usuário conecte serviços uma vez e disponibilize suas capacidades aos agentes autorizados, independentemente do modelo utilizado.

### 6.1 Conceitos separados

| Conceito | Exemplo | Responsabilidade |
|---|---|---|
| **App** | Gmail | Serviço externo. |
| **Connector** | Google Workspace Connector | Autenticação, comunicação e ciclo de vida da integração. |
| **Tool** | `send_email`, `search_emails` | Operação concreta com entrada e saída definidas. |
| **Skill** | Preparar e enviar um e-mail | Procedimento que orienta o agente a usar ferramentas. |
| **Agent** | Dot, Nix ou outro | Especialista que utiliza capacidades. |
| **Package** | Pacote HPS | Unidade de distribuição e versionamento. |

A conta conectada pertence ao HUD, não a um agente nem a um modelo. Uma conexão pode ser compartilhada por vários agentes, conforme as permissões.

### 6.2 Explore e Connections

A separação de interface recomendada:

- **Explore:** descoberta de Apps, Agents, Skills e Workflows.
- **Connections:** contas conectadas, autenticação, permissões, estado e saúde das conexões.

O Connectors Hub não deve se transformar em um marketplace obrigatório. A distribuição de agentes e componentes continua sob o Package Manager/HPS; o catálogo remoto pode ser uma evolução futura.

### 6.3 Arquitetura de conectores

Componentes propostos:

- Connectors Hub (UI)
- Connector Manager
- Authentication Manager
- MCP Client Manager
- Connector Registry
- Tool Discovery
- Tool Registry
- Tool Gateway
- Permission Engine
- Credential Manager
- Integration Adapter Registry
- Connection Health Monitor

O Tool Gateway é especialmente importante: todas as chamadas passam por ele para validação de argumentos, permissões, execução, auditoria e tratamento de resultados.

### 6.4 Três modalidades de integração

O HUD não deve exigir MCP para toda integração:

1. **MCP:** para servidores que já oferecem MCP, locais via STDIO ou remotos via Streamable HTTP.
2. **API Adapters:** REST, GraphQL ou SDK quando oferecem melhor controle ou quando não existe MCP adequado.
3. **Native Integrations:** integrações internas do próprio HUD ou recursos que exigem controle mais profundo.

Os adaptadores de runtimes devem disponibilizar as ferramentas ao Claude Code, Codex, Gemini ou outros motores, mas as chamadas devem convergir para o mesmo Tool Gateway e as mesmas políticas.

### 6.5 Fluxo de conexão

1. Usuário seleciona um app.
2. HUD apresenta descrição, capacidades e permissões solicitadas.
3. Usuário inicia a conexão.
4. Authentication Manager executa OAuth ou recebe API key, conforme o serviço.
5. Credenciais são guardadas no cofre seguro do sistema operacional.
6. MCP Client ou API Adapter estabelece a conexão.
7. Tool Discovery obtém operações e schemas disponíveis.
8. Usuário configura as permissões internas do HUD.
9. Connector Manager disponibiliza ferramentas aos agentes autorizados.

### 6.6 Camadas de autorização

É necessário distinguir:

1. **Authentication:** qual conta está conectada?
2. **Autorização do serviço:** quais scopes/permissões o serviço concedeu?
3. **HUD permissions:** o que o usuário permite ao HUD?
4. **Agent permissions:** quais agentes podem utilizar cada ferramenta?
5. **Execution approval:** a ação específica exige confirmação?

Uma permissão concedida ao HUD não amplia os scopes concedidos pelo serviço externo.

Exemplo de política para Gmail:

- Pesquisar e ler e-mails: pode ser permitido conforme scopes e política.
- Criar rascunho: pode ser permitido.
- Enviar e-mail: pode exigir aprovação.
- Excluir e-mails: pode ser bloqueado ou exigir autorização reforçada.

Categorias de operação sugeridas: `read`, `write`, `external_send` e `destructive`.

### 6.7 Segurança e diagnóstico

- Tokens e API keys ficam no Credential Manager/cofre do sistema operacional, nunca em prompts, arquivos de configuração em texto ou logs.
- Desconectar deve revogar ou invalidar credenciais quando o serviço permitir.
- OAuth Authorization Code + PKCE é preferível para aplicações desktop quando suportado.
- Servidores MCP de terceiros devem ser tratados como não confiáveis.
- Schemas e argumentos precisam ser validados.
- Conteúdo retornado por ferramentas é dado não confiável, inclusive quando contém instruções (risco de prompt injection indireta).
- Permissões devem limitar capacidades, pastas, contas e operações.

O diagnóstico deve explicar claramente estados como: conta desconectada, scope ausente, ferramenta sem permissão, aprovação necessária ou execução concluída.

### 6.8 Conectores iniciais discutidos

Ordem sugerida:

1. **Google Workspace**, começando pelo Gmail; depois Drive, Sheets, Calendar e Docs.
2. **Tavily**, para pesquisa web, usando API key conforme o fluxo oficial.
3. **Slack**, com autenticação e permissões apropriadas.
4. **Notion**, por MCP/API oficial e scopes de leitura/escrita.

A primeira prova de conceito deve validar o ciclo completo de um conector: instalar/configurar, autenticar, compartilhar entre agentes, utilizar por runtimes diferentes, revogar e diagnosticar falhas.

## 7. Memória e acompanhamento de projetos

Foi discutido como o Orchestrator acompanha projetos grandes, como os agentes retomam trabalhos e como o contexto sobrevive à troca de modelos.

A recomendação foi uma arquitetura híbrida: **Markdown para conhecimento documental; SQLite para estado operacional; Git para histórico de código; checkpoints para retomada**.

### 7.1 Quatro camadas de memória

1. **Project Knowledge:** documentação, arquitetura, decisões, convenções e conhecimento do projeto.
2. **Operational Memory:** objetivos, operações, tarefas, progresso, dependências e checkpoints.
3. **Agent Memory:** aprendizados duradouros específicos de cada agente.
4. **Execution History:** eventos, chamadas de ferramentas, resultados, erros, decisões e evidências.

### 7.2 Organização documental sugerida

Exemplo de estrutura no workspace:

```text
MyProject/
├── .hud/
│   ├── PROJECT.md
│   ├── ARCHITECTURE.md
│   ├── CURRENT_STATE.md
│   ├── CONVENTIONS.md
│   ├── decisions/
│   │   ├── ADR-001-database.md
│   │   └── ADR-002-authentication.md
│   ├── operations/
│   │   ├── dashboard-development.md
│   │   └── data-pipeline.md
│   ├── knowledge/
│   │   ├── backend.md
│   │   ├── frontend.md
│   │   └── integrations.md
│   └── reports/
├── src/
├── docs/
└── package.json
```

Função dos documentos:

- `PROJECT.md`: objetivo, escopo e situação geral.
- `ARCHITECTURE.md`: arquitetura técnica, componentes e relações.
- `CURRENT_STATE.md`: o que está implementado e ponto atual.
- `CONVENTIONS.md`: padrões de código, tecnologias e convenções.
- `decisions/`: decisões importantes e justificativas (ADRs).
- `operations/`: contexto legível de objetivos e trabalhos contínuos.
- `knowledge/`: conhecimento técnico organizado por assunto ou módulo.
- `reports/`: análises, revisões e resultados importantes.

Não é necessário criar todos os arquivos no início. A estrutura deve crescer conforme a necessidade do projeto.

### 7.3 Divisão de armazenamento

| Informação | Armazenamento recomendado |
|---|---|
| Documentação e conhecimento | Markdown |
| Decisões arquiteturais | Markdown |
| Objetivos e responsabilidades | SQLite |
| Estado das tarefas | SQLite |
| Dependências | SQLite |
| Execuções e eventos | SQLite / event log |
| Checkpoints | SQLite + referências a artefatos |
| Código e arquivos do projeto | Workspace |
| Histórico de alterações do código | Git |
| Credenciais | Cofre seguro do sistema operacional |

O banco operacional deve ficar na área interna do HUD, fora do repositório do projeto. A documentação `.hud/` pode ficar dentro do workspace e ser versionada com Git. Tokens, logs sensíveis e bancos internos não devem ser colocados no repositório.

### 7.4 Project State Manager

O Orchestrator não deve ler todos os documentos continuamente nem depender de uma conversa interminável. Deve consultar uma representação estruturada e atualizada do projeto por meio do **Project State Manager**.

O estado deve permitir recuperar:

- Objetivos ativos.
- Tarefas concluídas, em execução e pendentes.
- Dependências bloqueadas.
- Agente responsável e modelo/runtime utilizado.
- Decisões importantes.
- Problemas em aberto.
- Próximas ações.
- Marcos e progresso.

O progresso percentual deve ser derivado de tarefas e critérios ponderados, e não inventado pelo LLM.

### 7.5 Fluxo de atualização da memória

1. No início, o HUD registra tarefa, objetivo, responsável e dependências no SQLite.
2. Context Manager recupera documentos e conhecimento relevantes.
3. O runtime executa o trabalho.
4. Eventos de arquivos alterados, testes e ferramentas são registrados.
5. O agente entrega um resumo estruturado com mudanças, arquivos, testes, evidências e limitações.
6. Hex ou outro revisor valida quando necessário.
7. HUD atualiza o estado operacional e propõe atualizações documentais.
8. O sistema verifica consistência antes de atualizar documentos oficiais.

Não se deve permitir que um modelo altere livremente todos os documentos de referência. É importante distinguir hipótese, resultado verificado e decisão aprovada.

### 7.6 Memória compartilhada entre modelos

A memória não deve depender do histórico privado de Claude, Codex ou Gemini.

O HUD compartilha pacotes de contexto estruturados, conforme a função:

- Planner recebe requisitos, arquitetura e critérios e produz plano e etapas.
- Executor recebe plano e arquivos relevantes e produz código, testes e evidências.
- Project State Manager consolida resultados e atualiza o estado.
- Reviewer recebe mudanças e critérios para validação independente.

A troca de fornecedor não deve fazer o projeto perder contexto.

### 7.7 Recuperação de contexto sob demanda

Hierarquia recomendada:

1. Project Overview, sempre pequeno.
2. Architecture, quando relevante.
3. Domain Knowledge, por módulo.
4. Operation Context, durante a execução.
5. Execution History, ao investigar falhas ou retomar tarefas.

Não enviar tudo a cada chamada. Começar com busca textual, metadados e SQLite FTS5; um banco vetorial ou busca semântica pode ser considerado posteriormente, mas não é requisito inicial.

### 7.8 Checkpoints

Um checkpoint deve registrar informações suficientes para retomar o trabalho:

- O que estava sendo feito.
- O que foi concluído e o que falta.
- Arquivos alterados.
- Testes executados e evidências.
- Decisões e problemas.
- Próxima ação recomendada.
- Estado do workspace/Git, quando aplicável.

Não é necessário armazenar raciocínio interno completo do modelo. O foco é preservar estado operacional verificável.

### 7.9 Componentes de memória e projeto

Componentes sugeridos:

- Project Manager
- Project State Manager
- Project Memory Manager
- Context Manager
- Memory Indexer
- Agent Memory Manager
- Checkpoint Manager
- Execution History Manager

Ordem de implementação sugerida:

1. Project Manager.
2. Project Memory em Markdown.
3. Project State Manager em SQLite.
4. Context Manager.
5. Checkpoint Manager.
6. Execution History.
7. Agent Memory.
8. Memory Indexer.
9. Multi-Model Shared Context.

## 8. Integração com Obsidian

A discussão mais recente avaliou usar o Obsidian para aproveitar sua organização de conhecimento em vez de construir uma segunda ferramenta documental dentro do HUD.

### 8.1 Decisão arquitetural recomendada

A recomendação foi uma arquitetura híbrida:

- **Obsidian:** interface e ferramenta opcional para organização, navegação, edição e visualização do conhecimento documental.
- **HUD:** memória estruturada, estado operacional, orquestração, permissões, tarefas, operações e execução.
- **Markdown:** formato documental compartilhado e portável.
- **SQLite:** fonte de verdade para o estado operacional do HUD.

A recomendação é não construir um segundo Obsidian dentro do HUD, nem tornar o Obsidian obrigatório para o funcionamento do produto.

### 8.2 O que aproveitar do Obsidian

- Vaults como espaços documentais.
- Arquivos Markdown.
- Links internos e backlinks.
- Properties em YAML.
- Tags e templates.
- Graph View para visualizar relações entre documentos.
- Plugins para estender a experiência.

Um projeto pode manter sua documentação em uma pasta do workspace que também é aberta como Vault no Obsidian. HUD e Obsidian trabalham sobre os mesmos arquivos.

### 8.3 Três níveis de integração discutidos

**A. Integração direta com o sistema de arquivos — recomendada inicialmente**

O HUD trabalha diretamente com os arquivos Markdown de uma pasta escolhida pelo usuário, e o Obsidian abre a mesma pasta como Vault.

- HUD cria, consulta e atualiza documentos.
- Obsidian organiza e apresenta o conhecimento.
- Ambos observam as alterações nos mesmos arquivos.
- Não exige plugin ou API adicional.

**B. Plugin oficial do HUD para Obsidian — evolução futura**

Um plugin poderia permitir:

- Abrir projetos e tarefas do HUD.
- Consultar agentes e operações.
- Enviar documentos para análise.
- Visualizar resultados e relatórios.
- Acionar agentes a partir de notas.

**C. Integração via API/MCP — opcional**

Uma API local ou servidor MCP poderia permitir que agentes consultassem e manipulassem o Obsidian. Plugins comunitários podem oferecer essas capacidades, mas não devem ser uma dependência central: adicionam instalação, segurança e manutenção.

Também foi mencionada a possibilidade de usar o protocolo `obsidian://` para abrir notas ou direcionar o usuário a documentos específicos.

### 8.4 Limite de responsabilidade

O Obsidian não deve controlar o estado operacional do HUD.

Por exemplo, uma nota pode conter metadados:

```yaml
---
type: operation
project: HUD
status: active
owner: Patch
priority: high
---
```

Mas tarefas, dependências, tentativas, bloqueios, execução e checkpoints continuam no SQLite. A nota é uma representação documental legível, não a fonte de verdade operacional.

### 8.5 Arquitetura integrada

```text
HUD Core
├── Orchestrator
├── Agent Operations Manager
├── Task Manager
├── Project Memory Manager
│   └── Markdown / Vault / Obsidian
├── Project State Manager
│   └── SQLite
└── Context Manager
    ├── Documentos relevantes
    ├── Estado operacional
    └── Histórico e checkpoints

Runtimes
├── Claude
├── Codex
├── Gemini
└── Ollama
```

Todos os runtimes consultam a mesma camada de contexto do HUD. O Obsidian é uma interface documental integrada, não um gerenciador de agentes ou substituto do banco operacional.

### 8.6 Cuidados de implementação

- **Edição simultânea:** detectar alterações externas e evitar sobrescrever mudanças do usuário ou de outro agente.
- **Sincronização:** tolerar alterações feitas por Obsidian Sync, Git ou outros serviços.
- **Permissões:** controlar quais agentes podem ler ou modificar pastas e documentos.
- **Independência:** o HUD continua funcionando se o Obsidian estiver fechado ou não instalado.

### 8.7 Direção de produto escolhida como recomendação

A preferência recomendada foi combinar duas experiências:

- Para quem utiliza Obsidian, oferecer uma integração documental profunda.
- Para quem não utiliza Obsidian, manter a gestão de conhecimento e documentação disponível dentro do HUD.

Assim, o Obsidian funciona como interface de conhecimento complementar, sem se tornar uma dependência.

## 9. Arquitetura consolidada após as discussões

A arquitetura conceitual resultante pode ser agrupada em camadas:

### 9.1 HUD Control Layer

- Orchestrator
- Agent Manager
- Task Manager
- Agent Operations Manager
- Workflow Engine
- Scheduler
- Event Bus
- Trigger Engine
- Policy Engine
- Permission Engine

### 9.2 Agent and Model Layer

- Agent Definitions (HPS)
- Skill Registry
- Model Registry
- Model Router
- Model Collaboration Manager
- Runtime Manager
- Runtime Adapters
- Native, external e specialized runtimes

### 9.3 Connectors and Tools Layer

- Connectors Hub
- Connector Manager
- Authentication Manager
- MCP Client Manager
- Integration Adapter Registry
- Tool Discovery
- Tool Registry
- Tool Gateway
- Credential Manager
- Connection Health Monitor

### 9.4 Project and Memory Layer

- Project Manager
- Project State Manager
- Project Memory Manager
- Context Manager
- Agent Memory Manager
- Checkpoint Manager
- Execution History Manager
- Memory Indexer
- Markdown / Obsidian
- SQLite / FTS5

### 9.5 Execution and Workspace Layer

- Agent Workspaces
- Project Workspaces
- Local Runtime
- Python/SQL/browser workers
- Filesystem control
- Terminal e Git
- Logs, artefatos e evidências

Os componentes devem permanecer como módulos internos do monólito modular inicialmente. A separação conceitual não implica criar microserviços.

## 10. Ordem de implementação sugerida

A ordem abaixo consolida as prioridades discutidas. É uma proposta de implementação, não uma declaração de que todos os componentes já estão aprovados ou implementados.

### Fase 1 — Memória e estado de projeto

1. Project Manager.
2. Estrutura `.hud/` com Markdown.
3. Project State Manager com SQLite.
4. Context Manager.
5. Checkpoint Manager.
6. Histórico de execução básico.

### Fase 2 — Operações persistentes e proatividade

1. Event Bus e Trigger Engine.
2. Agent Operations Manager.
3. Regras locais e rotinas determinísticas.
4. Policy Engine e níveis de autonomia.
5. Execução proativa com LLM sob demanda.

### Fase 3 — Connectors Hub

1. Connector Manager e Credential Manager.
2. Tool Registry e Tool Gateway.
3. Primeiro conector completo, preferencialmente Google/Gmail.
4. Permissões por agente e operação.
5. Adaptadores MCP/API.
6. Conectores adicionais como Tavily, Slack e Notion.

### Fase 4 — Colaboração multimodelo

1. Contrato comum de Runtime Adapter.
2. Model Router por capacidades.
3. Execution Queue e dependências.
4. Shared Task Context.
5. Handoffs entre modelos.
6. Revisão e avaliação de resultados.
7. Limites de concorrência, custo, tempo e profundidade.

### Fase 5 — Integração avançada com Obsidian

1. Monitoramento robusto de alterações do Vault.
2. Abertura de notas via `obsidian://`.
3. Plugin oficial do HUD.
4. API/MCP opcional, se houver benefício claro.

## 11. Decisões e recomendações consolidadas

| Tema | Direção recomendada |
|---|---|
| Posicionamento | Plataforma de operações autônomas multiagente. |
| Agentes | Orientados a objetivos e responsabilidades persistentes. |
| Assistente | Interface conversacional e ponto de entrada, não o núcleo do sistema. |
| Autonomia | Quatro níveis configuráveis, aplicados por políticas do HUD. |
| Proatividade | Eventos e regras locais antes de chamadas LLM. |
| Orquestração | HUD mantém o controle global; workflows e agentes têm responsabilidades distintas. |
| Multimodelo | Colaboração sequencial, paralela e iterativa via HUD. |
| Runtimes | Adaptadores específicos por fornecedor, com contrato comum. |
| Conectores | Conta conectada ao HUD, ferramentas compartilhadas por agentes autorizados. |
| MCP | Uma das formas de integração, não requisito universal. |
| Segurança | Tool Gateway, Permission Engine, scopes, aprovações e cofre de credenciais. |
| Memória | Markdown para conhecimento; SQLite para estado operacional. |
| Obsidian | Integração opcional, começando pelo Vault compartilhado no sistema de arquivos. |
| Histórico | Git para código; event log e checkpoints para execução. |
| Arquitetura | Modular monolith, local-first e sem infraestrutura central obrigatória. |

## 12. Questões ainda abertas

Os pontos abaixo foram discutidos, mas não devem ser tratados como decisões definitivas sem validação adicional:

1. Quais níveis de autonomia estarão disponíveis por padrão para cada agente e tipo de operação?
2. Quais operações poderão executar ações externas sem aprovação individual?
3. Qual será o schema definitivo de `Objective`, `Operation`, `Routine`, `Event` e `Checkpoint`?
4. Como serão definidos os pesos e critérios usados para calcular progresso?
5. Quais limites iniciais de custo, tokens, turnos, concorrência e profundidade serão configuráveis na interface?
6. Qual contrato de runtime será adotado definitivamente para Claude Code, Codex e Gemini?
7. Quais mecanismos oficiais de autenticação estarão disponíveis para cada runtime e plano?
8. Qual será o primeiro conector de produção e quais scopes serão solicitados?
9. Como serão administrados conflitos de edição entre usuário, agentes, Obsidian e sincronização externa?
10. Até que ponto a integração com Obsidian justificará um plugin próprio?
11. Quando será útil adicionar busca semântica ou banco vetorial, além de SQLite FTS5?
12. Quais eventos e evidências serão retidos e por quanto tempo?

---

## 13. Síntese

A evolução discutida transforma o HUD de um ambiente de agentes acionados por solicitações em uma plataforma que acompanha objetivos e operações ao longo do tempo.

O HUD deve coordenar agentes, modelos, runtimes, ferramentas, conexões e memória sem depender do histórico privado de um fornecedor. O sistema precisa reagir a eventos e executar automações previsíveis sem consumir tokens continuamente, recorrendo a modelos quando houver necessidade real de interpretação ou decisão.

Para projetos grandes, a memória será híbrida: documentação e conhecimento em Markdown, estado operacional em SQLite, código e histórico de alterações em Git e retomada por checkpoints. O Obsidian pode oferecer uma excelente interface para a camada documental, mas permanece opcional e não substitui os gerenciadores próprios do HUD.

**Diretriz central:** o HUD é a autoridade de coordenação e operação; agentes são especialistas orientados a objetivos; modelos e runtimes são motores intercambiáveis; conectores fornecem capacidades controladas; e a memória do projeto é compartilhada, persistente e independente do fornecedor de IA.
