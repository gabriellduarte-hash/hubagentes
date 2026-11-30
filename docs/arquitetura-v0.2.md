# HUD --- Arquitetura e Especificação do Projeto

**Documento-base para o projeto no Claude**\
**Versão:** 0.2\
**Data:** 25/11/2026\
**Status:** Arquitetura conceitual consolidada; implementação ainda não
iniciada

------------------------------------------------------------------------

## 1. Visão geral

HUD é um aplicativo desktop de agentes de IA, projetado inicialmente
para uso individual (projeto solo), com execução híbrida --- local e em
serviços externos --- e criação automática de workflows.

O objetivo é permitir que o usuário selecione um agente, descreva uma
tarefa e deixe o sistema planejar e executar as etapas necessárias. Uma
tarefa pode ser resolvida por um único agente ou delegada a outros
agentes em sequência ou em paralelo.

O HUD não deve ser apenas um chat com personagens. Ele combina:

-   **Agents:** especialistas que interpretam e conduzem tarefas.
-   **Tools:** capacidades operacionais que os agentes podem utilizar.
-   **Workflows:** planos de execução compostos por etapas e
    dependências.
-   **Runtime:** ambiente responsável por executar ferramentas
    localmente ou remotamente.
-   **Providers:** serviços e modelos de IA utilizados pelos agentes.
-   **Task Context:** contexto compartilhado, entradas, resultados e
    artefatos de uma tarefa.

### Princípios do produto

1.  **Local-first:** dados e operações locais permanecem no computador
    sempre que possível.
2.  **Hybrid execution:** modelos podem estar na nuvem enquanto
    ferramentas trabalham localmente.
3.  **Automatic workflows:** o usuário descreve o objetivo; o
    Orchestrator monta o fluxo.
4.  **User control:** permissões e ações sensíveis permanecem sob
    controle do usuário.
5.  **Provider independent:** agentes não dependem de um único
    fornecedor de IA.
6.  **Solo project:** a arquitetura deve ser sustentável por um único
    desenvolvedor, sem exigir uma comunidade de contribuidores ou
    infraestrutura central.
7.  **Extensibility without community dependency:** plugins, SDKs e
    integrações podem ser possibilidades futuras, mas não são requisitos
    do MVP nem pressupõem aceitar contribuições externas.

------------------------------------------------------------------------

## 2. Público, distribuição e modelo de desenvolvimento

### Decisões definidas

  -----------------------------------------------------------------------
  Dimensão                            Decisão
  ----------------------------------- -----------------------------------
  Público inicial                     Uso individual / projeto solo

  Execução                            Híbrida: local + cloud

  Workflows                           Automáticos por padrão

  Plataforma inicial                  Desktop, priorizando Windows

  Arquitetura                         Modular monolith

  Infraestrutura central              Não obrigatória

  Contribuições externas              Não fazem parte do modelo inicial

  Licenciamento/distribuição          Em aberto; decidir antes de
                                      qualquer publicação
  -----------------------------------------------------------------------

O projeto deve ser organizado para facilitar manutenção por uma única
pessoa. Evitar microserviços, infraestrutura distribuída, marketplace,
sincronização multiusuário e sistemas complexos de contribuição enquanto
não houver necessidade concreta.

**Importante:** "projeto solo" não significa necessariamente que o
software nunca será distribuído. Futuras possibilidades podem incluir
distribuição fechada, releases públicos, versões pagas, plugins
selecionados ou publicação parcial de componentes. Essas opções
permanecem em aberto e não devem orientar prematuramente a arquitetura.

Não assumir licença MIT, GPL, AGPL ou qualquer outra até que a
estratégia de distribuição seja definida.

------------------------------------------------------------------------

## 3. Conceitos centrais

  -----------------------------------------------------------------------
  Conceito                            Responsabilidade
  ----------------------------------- -----------------------------------
  Agent                               Especialização, instruções,
                                      capacidades e limites de um agente

  Tool                                Operação executável, com contrato
                                      de entrada e saída

  Workflow                            Grafo de etapas, condições e
                                      dependências

  Orchestrator                        Interpreta a solicitação e planeja
                                      a execução

  Runtime                             Executa ferramentas em ambiente
                                      local ou remoto

  Provider                            Integração com um fornecedor/modelo
                                      de IA

  Connection                          Autenticação e configuração de um
                                      serviço externo

  Task Context                        Estado compartilhado de uma tarefa

  Artifact                            Arquivo, dado ou resultado
                                      produzido ou utilizado

  Permission Engine                   Autoriza ou bloqueia operações
  -----------------------------------------------------------------------

### Regra arquitetural fundamental

**Agent, Tool, Provider e Runtime devem permanecer independentes.**

Um agente não deve conter implementação direta de ferramentas, depender
de um provedor específico ou controlar diretamente o sistema
operacional. O agente solicita capacidades; o Orchestrator e o Runtime
coordenam a execução; o Permission Engine valida as permissões.

------------------------------------------------------------------------

## 4. Agentes

O conjunto inicial de agentes é:

  -----------------------------------------------------------------------
  Agente                              Especialização proposta
  ----------------------------------- -----------------------------------
  **Nix**                             Pesquisa, navegação, coleta de
                                      informações e extração de fontes

  **Byte**                            Dados, planilhas, estatística,
                                      consultas e análises

  **Patch**                           Programação, edição de código,
                                      debugging, terminal, Git e GitHub

  **Glitch**                          Criação e produção de conteúdo e
                                      materiais

  **Nova**                            Planejamento, estratégia e
                                      estruturação de problemas

  **Hex**                             Revisão, validação, consistência e
                                      qualidade

  **Quark**                           Investigação técnica, diagnóstico e
                                      resolução de problemas

  **Dot**                             Assistente geral, interação inicial
                                      e encaminhamento de tarefas
  -----------------------------------------------------------------------

As especializações são propostas de produto. Devem ser refinadas com
instruções, capacidades e ferramentas concretas durante a implementação.

### 4.1. Patch --- Coding & Development Agent

Patch é o agente responsável por desenvolvimento de software e operações
de engenharia de código. Ele não é apenas um agente capaz de executar
scripts: é o especialista em compreender projetos, navegar por bases de
código, editar múltiplos arquivos, executar testes e trabalhar com
repositórios.

#### Responsabilidades

-   Compreender a estrutura de projetos e seus arquivos.
-   Criar, ler, editar, mover e organizar arquivos de código.
-   Pesquisar símbolos, referências, funções e dependências.
-   Implementar funcionalidades.
-   Corrigir bugs e realizar debugging.
-   Refatorar código.
-   Executar scripts, comandos, testes, builds e linters.
-   Interpretar logs e mensagens de erro.
-   Gerenciar dependências e configurações de projeto.
-   Trabalhar com Git local.
-   Integrar com GitHub por meio de autenticação autorizada.
-   Consultar repositórios, branches, commits, Issues e Pull Requests.
-   Criar branches, commits e Pull Requests, sujeitos às permissões
    configuradas.
-   Revisar diffs e explicar alterações.
-   Criar e atualizar documentação técnica.

#### Toolbox de Patch

  -----------------------------------------------------------------------
  Grupo                               Ferramentas/capacidades
  ----------------------------------- -----------------------------------
  Code workspace                      Leitura, edição, criação e busca de
                                      arquivos; edição multi-arquivo;
                                      diff

  Terminal                            PowerShell/CMD inicialmente;
                                      Python, Node.js, npm e comandos
                                      autorizados

  Git                                 Status, diff, log, branch,
                                      checkout, commit, merge e operações
                                      configuradas

  GitHub                              Repositórios, Issues, Pull
                                      Requests, revisões e metadados via
                                      API/CLI

  Quality                             Testes, linters, formatters,
                                      análise estática e validações

  Dependencies                        Leitura e atualização controlada de
                                      dependências

  Documentation                       README, documentação de APIs e
                                      comentários técnicos
  -----------------------------------------------------------------------

#### Fluxo típico de Patch

1.  Receber tarefa e identificar o projeto-alvo.
2.  Inspecionar estrutura, arquivos, tecnologias e estado do Git.
3.  Formular um plano de implementação.
4.  Criar uma branch de trabalho quando apropriado.
5.  Editar os arquivos necessários.
6.  Executar testes, builds e verificações.
7.  Analisar erros e corrigir quando possível.
8.  Apresentar diff e resumo das alterações.
9.  Solicitar aprovação para operações de publicação ou impacto elevado.
10. Criar commit e/ou Pull Request se autorizado.

#### Limites de segurança

-   Patch não deve ter acesso irrestrito ao computador por padrão.
-   O usuário deve selecionar ou autorizar os diretórios de projeto.
-   Comandos devem respeitar limites de diretório, tempo e recursos.
-   Operações destrutivas, privilegiadas ou fora do workspace exigem
    aprovação ou são bloqueadas.
-   Push, merge, publicação e criação de Pull Request devem seguir a
    política configurada.
-   Credenciais GitHub devem ser armazenadas no cofre seguro do sistema
    operacional.
-   O modelo não pode contornar o Permission Engine.

#### Integração com os demais agentes

Os outros agentes podem delegar trabalho de programação a Patch por
capacidades como `code.inspect`, `code.edit`, `code.debug` ou
`git.review`, sem receber acesso direto ao terminal.

Hex pode revisar as alterações de Patch. Quark pode investigar problemas
difíceis. Nova pode estruturar o plano de desenvolvimento. Dot pode
encaminhar solicitações de programação.

------------------------------------------------------------------------

## 5. Arquitetura tecnológica proposta

A stack é uma proposta inicial, não uma decisão irreversível. Priorizar
simplicidade de desenvolvimento, distribuição desktop e manutenção solo.

  ------------------------------------------------------------------------
  Camada                  Tecnologia proposta     Responsabilidade
  ----------------------- ----------------------- ------------------------
  Desktop shell           Tauri 2                 Aplicativo desktop e
                                                  integração com SO

  Frontend                React + TypeScript      HUD, telas, editor
                                                  visual e interação

  Core                    Rust                    Segurança, permissões,
                                                  processos e runtime
                                                  local

  Workers                 Python                  Processamento de
                                                  documentos, dados e
                                                  automações

  Banco principal         SQLite                  Configurações, tarefas,
                                                  agentes, workflows e
                                                  histórico

  Analytics               DuckDB + Polars         Processamento analítico
                                                  e planilhas grandes

  Browser automation      Playwright              Automação de navegador,
                                                  quando necessária

  Model integrations      Adaptadores próprios    Integração independente
                                                  com provedores

  Tool interoperability   MCP Client              Conexão com
                                                  ferramentas/servidores
                                                  compatíveis
  ------------------------------------------------------------------------

### 5.1. Processos lógicos

1.  **Desktop UI:** interface React dentro do Tauri.
2.  **Core Runtime:** backend Rust, controle de permissões, arquivos e
    processos.
3.  **Agent/Orchestration Engine:** planejamento, chamadas a modelos e
    delegação.
4.  **Tool Workers:** processos isolados para Python, terminal, browser
    e ferramentas específicas.

No MVP, esses componentes podem rodar no mesmo computador. Não criar uma
arquitetura de microserviços ou exigir servidor central.

### 5.2. Estrutura de diretórios proposta

``` text
hud/
│
├── apps/
│   └── desktop/
│       ├── src/
│       │   ├── components/
│       │   ├── agents/
│       │   ├── tasks/
│       │   ├── workflows/
│       │   ├── toolbox/
│       │   ├── providers/
│       │   ├── settings/
│       │   └── hud/
│       └── src-tauri/
│
├── core/
│   ├── orchestrator/
│   ├── agent-engine/
│   ├── workflow-engine/
│   ├── tool-registry/
│   ├── permission-engine/
│   ├── provider-manager/
│   ├── event-bus/
│   ├── task-context/
│   └── runtime-manager/
│
├── workers/
│   ├── python/
│   ├── document/
│   ├── spreadsheet/
│   ├── browser/
│   └── terminal/
│
├── agents/
│   ├── nix/
│   ├── byte/
│   ├── patch/
│   ├── glitch/
│   ├── nova/
│   ├── hex/
│   ├── quark/
│   └── dot/
│
├── tools/
│   ├── filesystem/
│   ├── document/
│   ├── spreadsheet/
│   ├── web-search/
│   ├── browser/
│   ├── email/
│   ├── github/
│   ├── git/
│   ├── python/
│   ├── sql/
│   └── mcp/
│
├── providers/
│   ├── openai/
│   ├── anthropic/
│   ├── google/
│   ├── xai/
│   ├── openrouter/
│   └── ollama/
│
├── packages/
│   ├── contracts/
│   ├── sdk/
│   ├── agent-ui/
│   └── workflow-ui/
│
├── migrations/
├── tests/
├── docs/
└── examples/
```

Essa estrutura é lógica e pode ser simplificada durante a implementação.
Não criar pacotes vazios ou processos separados apenas para seguir o
desenho.

------------------------------------------------------------------------

## 6. Módulos principais

### 6.1. Agent Registry

Cadastro de agentes, especializações, instruções, versões, ferramentas
permitidas, modelos padrão e capacidades.

### 6.2. Provider Manager

Conexões com provedores, autenticação, catálogo de modelos, capacidades,
limites, streaming e consumo.

### 6.3. Tool Registry

Registro e descoberta de ferramentas, schemas de entrada/saída,
permissões e destino de execução.

### 6.4. Orchestrator

Interpreta solicitações, identifica objetivo e restrições, escolhe
agentes e cria o plano.

### 6.5. Workflow Engine

Valida e executa planos, gerencia dependências, paralelismo, condições,
retry, pausa, retomada e cancelamento.

### 6.6. Task Context

Mantém objetivo, entradas, artefatos, descobertas, fontes, resultados e
estado compartilhado.

### 6.7. Runtime Manager

Decide e controla execução local ou remota. No MVP, priorizar execução
local e chamadas diretas a APIs externas.

### 6.8. Permission Engine

Controla acesso a arquivos, ferramentas, contas, comandos, operações
destrutivas e ações externas.

### 6.9. Integration Manager

Gerencia OAuth, contas conectadas e credenciais externas.

### 6.10. Event & History Manager

Registra eventos, logs, resultados, erros, consumo e auditoria.

------------------------------------------------------------------------

## 7. Orquestração e workflows automáticos

Princípio: **a IA planeja; o Workflow Engine executa.**

O usuário seleciona um agente e descreve a tarefa. O Orchestrator:

1.  Interpreta a solicitação.
2.  Identifica entradas, objetivo, restrições e resultado esperado.
3.  Decide se um agente basta ou se haverá delegação.
4.  Seleciona ferramentas e capacidades.
5.  Cria um grafo de execução.
6.  Valida permissões, recursos e disponibilidade dos modelos.
7.  Entrega o plano ao Workflow Engine.
8.  Acompanha eventos e trata falhas.
9.  Consolida e apresenta o resultado.

### 7.1. DAG

Workflows são representados como grafos direcionados acíclicos (DAGs).
Cada nó representa uma operação; cada aresta representa dependência.

Etapas independentes podem executar em paralelo. Uma etapa só começa
quando suas dependências estiverem concluídas.

### 7.2. Delegação

Um agente solicita uma capacidade, em vez de chamar diretamente outro
agente ou executar operações fora de sua especialização.

Exemplo: Nix identifica necessidade de análise de dados e solicita
`data.analysis`; o Orchestrator delega a Byte. Byte retorna um resultado
estruturado e Nix continua.

### 7.3. Controle de complexidade

-   Tarefas simples devem usar um agente e poucas ferramentas.
-   Delegação deve ocorrer quando trouxer benefício real.
-   Definir limite inicial de quatro agentes por tarefa, configurável.
-   Definir limites de custo, tokens, tempo, tentativas e profundidade
    de delegação.
-   Evitar ciclos e chamadas recursivas sem limite.

### 7.4. Persistência e retomada

Persistir o estado após cada etapa concluída. Em caso de falha ou
encerramento do aplicativo, permitir retomar a execução sem repetir
operações já concluídas.

Usar idempotência sempre que possível, especialmente em operações
externas.

------------------------------------------------------------------------

## 8. Toolbox e plugins

A Toolbox é a biblioteca de capacidades disponível aos agentes.

### Categorias iniciais

-   Filesystem: ler, listar, criar e escrever arquivos em diretórios
    autorizados.
-   Documents: extrair texto e metadados de TXT, PDF, DOCX e formatos
    suportados.
-   Spreadsheets: ler e escrever XLSX/CSV, inspecionar colunas e
    processar dados.
-   Data: Python, DuckDB, Polars e operações estatísticas.
-   Web: busca, abertura de páginas e extração de conteúdo.
-   Browser: automação controlada.
-   Email: leitura, rascunhos e envio autorizado.
-   Git/GitHub: repositórios, branches, commits, Issues e Pull Requests.
-   MCP: conexão com servidores de ferramentas compatíveis.

### Estratégia

A Toolbox deve começar com ferramentas nativas essenciais. MCP é um
mecanismo de interoperabilidade, não a fundação exclusiva do sistema.

Um SDK ou sistema de plugins pode ser criado futuramente para uso
próprio ou distribuição selecionada. Marketplace e contribuições
comunitárias não são requisitos.

Plugins externos devem ser isolados e declarar permissões. Não permitir
execução irrestrita dentro do processo principal.

------------------------------------------------------------------------

## 9. Providers e modelos de IA

Separar três conceitos:

-   **Provider:** fornecedor do modelo.
-   **Connection:** autenticação e conexão.
-   **Model Profile:** perfil lógico selecionado pelo agente.

### Provedores considerados

  Provider           Integração considerada
  ------------------ -----------------------------------
  Google Gemini      API oficial
  OpenAI             API oficial
  Anthropic Claude   API oficial
  xAI Grok           API oficial
  OpenRouter         API unificada para vários modelos
  Ollama             Modelos locais

### Limitação importante: assinaturas de consumo

Não presumir que uma assinatura ChatGPT, Claude ou Grok dê direito a
usar seus modelos via API em um aplicativo de terceiros.

Não construir integração baseada em extração de cookies, sessões ou
tokens privados de aplicativos oficiais. Respeitar os termos e
mecanismos de autenticação de cada fornecedor.

Ferramentas oficiais de linha de comando ou SDKs podem ser avaliados
individualmente, considerando suas licenças, termos e compatibilidade.
Não tratar isso como um mecanismo universal de acesso à assinatura.

### Perfis lógicos de modelo

-   `economy`: tarefas simples e baixo custo.
-   `balanced`: uso geral.
-   `reasoning`: problemas complexos.
-   `coding`: programação.
-   `vision`: imagens e documentos visuais.
-   `local`: modelos instalados localmente.

O Provider Manager resolve o perfil para um modelo disponível e
compatível.

### Fallback

Fallback só pode ocorrer entre modelos que atendam às capacidades
necessárias. Respeitar políticas de privacidade: não enviar dados a
outro provedor sem autorização adequada.

Registrar tokens de entrada/saída, custo estimado, modelo, provedor,
duração e ferramenta utilizada.

Permitir limites por tarefa, dia e mês.

------------------------------------------------------------------------

## 10. Execução híbrida

### Local Runtime

Responsável por:

-   Arquivos e diretórios.
-   Planilhas e documentos.
-   Python, DuckDB e Polars.
-   Terminal.
-   Git local.
-   Browser local.
-   Modelos Ollama.
-   Operações que exigem dados locais.

### Cloud / serviços externos

Responsável por:

-   Chamadas a APIs de modelos.
-   Pesquisa e serviços web.
-   APIs de e-mail e serviços conectados.
-   Integrações externas.
-   Eventual execução remota futura.

Um modelo pode estar na nuvem enquanto suas ferramentas são executadas
localmente. A localização do modelo não determina a localização das
ferramentas.

Não expor portas locais à internet. Se execução remota for adicionada no
futuro, preferir conexão de saída autenticada iniciada pelo desktop.

------------------------------------------------------------------------

## 11. Segurança e permissões

O Permission Engine é independente dos modelos e agentes. Nenhuma
instrução do modelo pode ignorá-lo.

Permissões devem considerar:

-   Agente.
-   Ferramenta.
-   Recurso.
-   Operação.
-   Destino de execução.

### Política inicial sugerida

  Ação                                       Política padrão
  ------------------------------------------ -------------------------------------
  Ler arquivo selecionado                    Permitido
  Listar pasta autorizada                    Permitido
  Criar arquivo em workspace                 Permitido
  Modificar arquivo original                 Aprovação/configuração
  Excluir arquivos                           Aprovação
  Executar script                            Ambiente controlado e limites
  Comando privilegiado                       Bloqueado por padrão
  Ler e-mail                                 Conta conectada e escopo autorizado
  Criar rascunho                             Permitido conforme autorização
  Enviar e-mail                              Aprovação
  Git status/diff/log                        Permitido no workspace
  Commit                                     Conforme política
  Push/merge/publicação                      Aprovação
  Acessar diretórios externos ao workspace   Aprovação

### Isolamento

-   Core Rust com acesso controlado ao sistema.
-   Workers Python isolados.
-   Terminal com diretório de trabalho, timeout e limites.
-   Browser com perfil separado.
-   Conectores MCP com permissões individuais.

Usar o cofre seguro do sistema operacional para credenciais. No Windows,
avaliar Windows Credential Manager/DPAPI, além de mecanismos de
isolamento compatíveis com o sistema.

------------------------------------------------------------------------

## 12. Modelo de dados

SQLite será o banco principal. Arquivos e artefatos devem permanecer no
filesystem, com metadados e referências no banco, evitando armazenar
documentos grandes como BLOBs sem necessidade.

### Entidades/tabelas previstas

  Tabela                     Conteúdo
  -------------------------- --------------------------------
  `agents`                   Cadastro dos agentes
  `agent_versions`           Versões das definições
  `agent_tool_permissions`   Ferramentas autorizadas
  `providers`                Provedores
  `provider_connections`     Conexões e referências seguras
  `models`                   Catálogo de modelos
  `model_profiles`           Perfis lógicos
  `tasks`                    Solicitações
  `task_contexts`            Contexto operacional
  `workflows`                Definições de workflows
  `workflow_nodes`           Etapas
  `workflow_edges`           Dependências
  `executions`               Execuções de etapas
  `tools`                    Catálogo de ferramentas
  `tool_versions`            Versões de ferramentas
  `connected_accounts`       Contas externas
  `artifacts`                Arquivos e resultados
  `approvals`                Aprovações pendentes
  `events`                   Eventos e auditoria
  `usage_records`            Consumo e custos

### Contexto de tarefa

Estrutura conceitual:

``` typescript
interface TaskContext {
  taskId: string;
  objective: string;
  inputs: ArtifactReference[];
  outputs: ArtifactReference[];
  findings: Finding[];
  sources: SourceReference[];
  completedSteps: string[];
  pendingSteps: string[];
  permissions: PermissionGrant[];
  constraints: TaskConstraints;
}
```

Evitar enviar documentos inteiros ao contexto do LLM quando uma
ferramenta local puder consultar apenas as partes necessárias. Usar
referências de artefatos.

------------------------------------------------------------------------

## 13. Contratos entre componentes

Usar contratos tipados e schemas validáveis. TypeScript pode definir
contratos compartilhados com JSON Schema para interoperabilidade entre
Rust, Python e serviços.

### Agent

``` typescript
interface AgentDefinition {
  id: string;
  name: string;
  version: string;
  description: string;
  instructions: string[];
  capabilities: string[];
  allowedTools: string[];
  defaultModel: ModelProfile;
}

interface AgentRuntime {
  execute(input: AgentInput): AsyncIterable<AgentEvent>;
  cancel(taskId: string): Promise<void>;
}
```

### Tool

``` typescript
interface ToolDefinition {
  id: string;
  name: string;
  version: string;
  description: string;
  category: string;
  inputSchema: JSONSchema;
  outputSchema: JSONSchema;
  permissions: string[];
  executionTarget: "local" | "cloud" | "either";
}

interface ToolExecutor {
  execute(
    input: unknown,
    context: ToolExecutionContext
  ): Promise<ToolResult>;
}
```

### Provider

``` typescript
interface ModelProvider {
  id: string;
  authenticate(): Promise<AuthResult>;
  listModels(): Promise<ModelInfo[]>;
  generate(request: ModelRequest): AsyncIterable<ModelEvent>;
  getCapabilities(modelId: string): Promise<ModelCapabilities>;
}
```

### Workflow Engine

``` typescript
interface WorkflowEngine {
  validate(workflow: WorkflowDefinition): Promise<ValidationResult>;
  execute(
    workflowId: string,
    context: TaskContext
  ): AsyncIterable<WorkflowEvent>;
  pause(executionId: string): Promise<void>;
  resume(executionId: string): Promise<void>;
  cancel(executionId: string): Promise<void>;
}
```

### Eventos de agente

Eventos possíveis:

-   `thinking`
-   `tool_requested`
-   `delegation_requested`
-   `progress`
-   `artifact_created`
-   `completed`
-   `failed`

A interface visual usa os eventos para atualizar estados dos
personagens, indicadores de atividade e histórico.

------------------------------------------------------------------------

## 14. Interface do HUD

Áreas principais:

1.  **Home:** agentes, tarefas recentes e criação de tarefas.
2.  **Task Monitor:** etapas, agentes ativos, ferramentas, progresso e
    logs.
3.  **Toolbox:** ferramentas e conectores disponíveis.
4.  **Workflow Studio:** visualização e edição de workflows.
5.  **AI Models:** conexões, modelos, perfis e consumo.
6.  **Settings:** permissões, armazenamento e preferências.

### Fluxo padrão

1.  Usuário seleciona um agente.
2.  Descreve a tarefa.
3.  Anexa arquivos, se necessário.
4.  HUD apresenta um plano resumido.
5.  Usuário pode revisar ou modificar o plano.
6.  Execução começa, respeitando aprovações.
7.  HUD apresenta resultado e artefatos.

O Workflow Studio é opcional para o uso comum. O usuário não precisa
desenhar fluxos manualmente.

### Estados visuais dos agentes

-   Idle
-   Thinking
-   Tool requested
-   Working
-   Delegating
-   Waiting approval
-   Success
-   Error
-   Sleeping

A máquina de estados visual deve ser independente da lógica do agente,
permitindo trocar personagens ou animações sem modificar o runtime.

------------------------------------------------------------------------

## 15. Plano de implementação

A implementação deve ser incremental e adequada a um desenvolvedor solo.
Não construir todos os módulos e integrações simultaneamente.

### Fase 1 --- Fundação

-   Repositório e estrutura inicial.
-   Tauri + React + TypeScript.
-   Backend Rust.
-   SQLite e migrations.
-   Configuração e logs.
-   Comunicação UI/Core.

**Aceite:** aplicativo instalável, persistência básica e eventos
funcionando.

### Fase 2 --- Toolbox e Local Runtime

-   Tool Registry.
-   File Reader.
-   Spreadsheet Reader.
-   File Writer.
-   Document Extractor.
-   Python Worker.
-   DuckDB/Polars.
-   Permissões de arquivos.

**Aceite:** ler e processar arquivos localmente sem configuração manual
de dependências pelo usuário.

### Fase 3 --- Provider Manager

-   OpenRouter.
-   Gemini API.
-   Ollama.
-   OpenAI API.
-   Streaming.
-   Function calling.
-   Catálogo e capacidades de modelos.
-   Controle de consumo.

**Aceite:** um mesmo agente pode usar diferentes modelos sem alterar sua
definição.

### Fase 4 --- Primeiro Agent Runtime

-   Agent Registry.
-   Definições de agentes.
-   Agent Runtime.
-   Prompt templates.
-   Tool calling.
-   Task Context.
-   Eventos e estados.

**Aceite:** Dot recebe uma solicitação, chama uma ferramenta local e
devolve resultado.

### Fase 5 --- Orchestrator e Workflow Engine

-   Planejamento automático.
-   Geração e validação de DAGs.
-   Execução sequencial e paralela.
-   Delegação entre agentes.
-   Retry, pausa, retomada e cancelamento.
-   Limites de custo e execução.

**Aceite:** uma tarefa é executada por pelo menos três agentes, com
compartilhamento de resultados.

### Fase 6 --- Integrações

-   OAuth.
-   Pesquisa web.
-   Git e GitHub.
-   Google Drive.
-   Gmail.
-   Browser automation.
-   MCP Client.

**Aceite:** agentes realizam operações externas autorizadas e registram
seus resultados.

### Fase 7 --- Workflow Studio

-   Editor visual.
-   Templates.
-   Edição de etapas.
-   Importação/exportação.
-   Visualização de dependências.

**Aceite:** usuário consegue inspecionar e alterar um workflow
automático.

### Fase 8 --- Estabilização e distribuição

-   Instalador Windows.
-   Atualização.
-   Testes automatizados.
-   Recuperação de tarefas.
-   Documentação de usuário.
-   Política de privacidade e segurança.
-   Decisão de licenciamento/distribuição.

**Aceite:** instalação limpa, configuração de um provedor e execução de
tarefa sem assistência do desenvolvedor.

------------------------------------------------------------------------

## 16. MVP recomendado

O MVP deve provar o núcleo do produto, não implementar todas as ideias.

### Agentes iniciais

-   Dot: entrada geral e encaminhamento.
-   Nix: pesquisa e coleta.
-   Byte: dados e planilhas.
-   Patch: desenvolvimento e código.

Os demais agentes podem ser adicionados quando o runtime estiver
estável.

### Ferramentas iniciais

-   File Reader.
-   Document Extractor.
-   Spreadsheet Reader.
-   File Writer.
-   Python.
-   DuckDB.
-   Web Search.
-   Git local para Patch.

### Providers iniciais

-   Gemini API.
-   OpenRouter.
-   Ollama.

OpenAI e Anthropic podem ser adicionados como adaptadores após validar a
interface de Provider.

### Orquestração inicial

-   Execução individual.
-   Delegação automática.
-   Sequência.
-   Paralelismo.
-   Aprovação de ações externas.
-   Persistência e retomada.

### Teste de aceitação principal

Solicitação:

> Leia uma planilha, pesquise informações complementares, analise os
> dados, crie um relatório e salve o documento no computador.

O sistema deve executar a tarefa com múltiplos agentes sem exigir que o
usuário configure manualmente cada etapa.

### Fora do MVP

-   Oito agentes completamente desenvolvidos.
-   Marketplace.
-   Sistema de usuários.
-   Sincronização na nuvem.
-   Runtime remoto.
-   Editor visual completo.
-   Integrações com dezenas de serviços.
-   Memória de longo prazo sofisticada.
-   Ecossistema público de plugins.

------------------------------------------------------------------------

## 17. Custos e estratégia de infraestrutura

Priorizar ferramentas gratuitas e execução local.

  -----------------------------------------------------------------------
  Item                                Estratégia
  ----------------------------------- -----------------------------------
  Desktop e frontend                  Frameworks open source

  Backend                             Rust

  Workers                             Python

  Banco                               SQLite

  Analytics                           DuckDB/Polars

  Modelos                             APIs com faixas gratuitas, quando
                                      disponíveis, e modelos locais

  Orquestração                        Local

  Armazenamento                       Computador do usuário

  Infraestrutura central              Não necessária no MVP
  -----------------------------------------------------------------------

Custos variáveis principais: - APIs de modelos. - Pesquisa web e
serviços externos. - OCR ou extração especializada, se houver serviço
pago. - Eventual infraestrutura remota futura.

O usuário deve visualizar consumo e definir limites por tarefa, dia e
mês.

------------------------------------------------------------------------

## 18. Riscos e decisões de engenharia

  -----------------------------------------------------------------------
  Risco                               Mitigação
  ----------------------------------- -----------------------------------
  Diferentes modelos interpretam      Adaptadores e contratos
  ferramentas de forma diferente      padronizados

  Delegação excessiva                 Limites de agentes, profundidade e
                                      orçamento

  Interrupção de tarefa               Persistência após cada etapa e
                                      retomada

  Ferramentas falham                  Timeout, retry e tratamento de
                                      erros

  Plugins inseguros                   Isolamento e permissões

  Credenciais vazam                   Cofre do sistema operacional

  Modelo gratuito fica indisponível   Fallback compatível e configurável

  Arquivos grandes sobrecarregam      Processamento local e referências
  contexto                            de artefatos

  Workflow entra em ciclo             Validação de DAG e limites

  Ação externa duplicada após retry   Idempotência e registro de
                                      operações
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 19. Decisões consolidadas e pontos em aberto

### Consolidadas

-   HUD é um aplicativo desktop de agentes de IA.
-   Público inicial: uso individual, projeto solo.
-   Execução híbrida.
-   Workflows automáticos por padrão.
-   Agentes, ferramentas, provedores e runtime independentes.
-   Patch é o especialista em programação, edição de código, terminal,
    Git e GitHub.
-   Execução local é prioritária para arquivos e dados do usuário.
-   Modelos podem ser fornecidos por APIs externas ou executados
    localmente.
-   O sistema não depende de infraestrutura central.
-   Permissões e aprovações são parte estrutural do runtime.
-   A primeira plataforma priorizada é Windows.

### Em aberto

-   Licença e modelo de distribuição.
-   Possibilidade de releases públicos ou versão comercial.
-   Suporte futuro a macOS e Linux.
-   Estratégia de atualização.
-   Framework definitivo do Workflow Engine.
-   Provedores adicionais.
-   Integração com ferramentas oficiais de CLI de fornecedores de IA.
-   Política detalhada de memória de longo prazo.
-   Formato final dos manifests e SDK.
-   Estratégia de backup e exportação de dados.

Não tratar itens em aberto como decisões tomadas.

------------------------------------------------------------------------

## 20. Próximo marco técnico

O primeiro marco deve ser um protótipo funcional mínimo:

**Dot recebe uma tarefa → consulta um modelo → solicita uma ferramenta →
o Runtime valida a permissão → a ferramenta local executa → o resultado
retorna ao agente → Dot responde ao usuário.**

Depois, implementar Patch como primeiro agente especializado em
desenvolvimento, incluindo leitura de workspace, edição de código,
execução controlada de comandos e Git local.

Com esse núcleo funcionando, adicionar delegação, workflows com
múltiplos agentes, GitHub e demais integrações.

**Diretriz final:** construir uma base pequena, modular e confiável, que
uma única pessoa consiga manter. Não antecipar marketplace, comunidade,
servidores ou abstrações que ainda não resolvem uma necessidade real.
