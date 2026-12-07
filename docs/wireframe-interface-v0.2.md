# HUD --- Wireframe Funcional e Especificação de Interface

**Versão:** 0.2\
**Status:** Proposta de UX e arquitetura de interface\
**Escopo:** Wireframe funcional, navegação, componentes, atribuição de
IAs/runtimes e ferramentas por tarefa.

------------------------------------------------------------------------

## 1. Objetivo

Este documento especifica a estrutura funcional inicial da interface do
HUD, um **Multi-Agent Workspace** para organizar agentes especializados,
tarefas, workflows, ferramentas, integrações e diferentes engines de IA.

A interface deve combinar: - A fluidez conversacional de um assistente
moderno. - A organização de workspaces e arquivos de uma IDE. - A
transparência operacional de uma plataforma de automação. - O controle
de execução, permissões e escolha de engines de um ambiente multiagente.

O chat é a principal interface de interação, mas não é o núcleo do
produto. O trabalho é organizado em tarefas, especificações, planos,
operações e resultados.

### Princípios centrais

1.  **Conversa como eixo de interação:** o usuário descreve o que
    precisa em linguagem natural.
2.  **Task Workspace como unidade de trabalho:** cada tarefa possui
    contexto, especificação, plano, agentes, engines, ferramentas,
    operações e entregáveis.
3.  **Agentes especializados:** cada agente possui identidade, skills,
    ferramentas e limites próprios.
4.  **Atribuição explícita e editável:** o usuário pode escolher qual
    agente, modelo, provider ou runtime executa cada parte da tarefa.
5.  **Orquestração supervisionada:** o HUD pode sugerir e organizar
    atribuições, mas o usuário mantém controle e pode alterar o plano.
6.  **Transparência operacional:** ações são representadas por cards com
    status e detalhes expansíveis.
7.  **Autonomia contextual:** serviços e operações podem funcionar em
    modo automático, manual ou bloqueado.
8.  **Segurança centralizada:** nenhuma escolha de IA ou modo automático
    ultrapassa as políticas do Permission Engine.

------------------------------------------------------------------------

## 2. Estrutura global da interface

A interface principal é dividida em quatro regiões:

``` text
┌──────────────────────────────────────────────────────────────────────────────┐
│ TOPBAR: Projeto / Tarefa | Agente | Engine / Modelo | Autonomia | Config.   │
├────────────────┬───────────────────────────────────────┬─────────────────────┤
│                │                                       │                     │
│ SIDEBAR        │ WORKSPACE PRINCIPAL                   │ PAINEL CONTEXTUAL   │
│                │                                       │                     │
│ Home           │ Conversa                              │ Detalhes            │
│ Projects       │ Plano                                 │ Arquivos            │
│ Tasks          │ Cards de operações                    │ Agentes             │
│ Agents         │ Aprovações                             │ Engines             │
│ Workflows      │ Resultados                             │ Ferramentas         │
│ Scheduler      │                                       │ Permissões          │
│                │ Composer / Anexos                      │ Atividade           │
│                │                                       │                     │
├────────────────┴───────────────────────────────────────┴─────────────────────┤
│ STATUS BAR: tarefas ativas | operações | aprovações | runtime | notificações │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Regiões

#### 2.1 Sidebar

Navegação global para: - Home - Projects - Tasks - Agents - Workflows -
Scheduler - Connectors - Providers & Runtimes - Extensions - Memory &
Knowledge - History - Settings

A sidebar deve ser recolhível e permitir acesso rápido a tarefas
recentes e projetos favoritos.

#### 2.2 Topbar

Apresenta o contexto de trabalho atual: - Projeto e tarefa. - Agente
principal ou equipe de agentes. - Engine/runtime ativo. - Modelo
selecionado, quando relevante. - Perfil de autonomia. - Aprovações
pendentes. - Acesso ao painel contextual.

A topbar deve mostrar um resumo, não concentrar todas as configurações.
Seletores detalhados abrem popovers ou painéis.

#### 2.3 Workspace principal

Área de trabalho predominante. Contém: - Conversa. - Especificação e
plano da tarefa. - Cards de operações. - Aprovações. - Resultados e
entregáveis. - Composer de mensagens e anexos.

#### 2.4 Painel contextual

Painel lateral recolhível que apresenta informações relacionadas ao
elemento selecionado: - Detalhes da tarefa. - Arquivos. - Agentes e
atribuições. - Engines e modelos. - Ferramentas e integrações. -
Permissões. - Atividade e logs.

O painel deve mudar conforme o contexto, sem retirar o usuário da
tarefa.

#### 2.5 Status bar

Mostra informações operacionais resumidas: - Quantidade de tarefas em
execução. - Agentes ativos. - Operações aguardando aprovação. - Estado
dos runtimes. - Alertas e notificações.

------------------------------------------------------------------------

## 3. Home / Dashboard

A Home é o ponto de entrada do HUD. Deve ser simples e orientada à
continuidade do trabalho.

### Elementos

-   Campo de entrada para iniciar uma tarefa.
-   Seleção opcional do projeto.
-   Agente de entrada padrão (Dot).
-   Anexos.
-   Tarefas recentes e em andamento.
-   Acesso aos agentes.
-   Avisos de execução e aprovações pendentes.

### Comportamento

1.  O usuário descreve a tarefa.
2.  Dot ou o Orchestrator interpreta a solicitação.
3.  O HUD identifica projeto, contexto, capacidades e possíveis agentes.
4.  O sistema abre um Task Workspace.
5.  O HUD apresenta uma primeira interpretação e propõe um plano
    editável.

A Home não deve priorizar métricas de produtividade ou logs técnicos.
Esses dados pertencem às áreas de acompanhamento.

------------------------------------------------------------------------

## 4. Task Workspace

O Task Workspace é a tela central do produto e a unidade visual de
colaboração entre usuário, agentes e engines.

### 4.1 Cabeçalho da tarefa

Deve exibir: - Nome da tarefa. - Projeto associado. - Estado atual. -
Agente responsável ou equipe. - Engine/modelo em uso ou política de
seleção. - Perfil de autonomia. - Atalho para editar atribuições.

### 4.2 Linha do tempo conversacional

A conversa pode conter: - Mensagens do usuário. - Respostas dos
agentes. - Perguntas de esclarecimento. - Resumos operacionais. -
Propostas de plano. - Cards de operações. - Pedidos de aprovação. -
Resultados e entregáveis.

Os agentes devem comunicar decisões operacionais em linguagem natural,
sem expor raciocínio interno privado. A interface deve mostrar resumos
verificáveis: o que será feito, por quem, com qual ferramenta e qual o
resultado.

### 4.3 Composer

O campo de mensagem deve permitir: - Texto livre. - Anexos. - Referência
a arquivos e recursos do projeto. - Menção ou seleção de agente. -
Instrução para alterar o plano. - Solicitação de revisão ou delegação. -
Continuação de uma tarefa concluída.

O composer não deve exigir que o usuário conheça previamente a estrutura
interna de agentes e runtimes.

### 4.4 Painel contextual

Abas sugeridas: - **Detalhes:** objetivo, estado, responsável e
resumo. - **Plano:** etapas, dependências e critérios de conclusão. -
**Agentes & IAs:** atribuições e engines por etapa. - **Ferramentas:**
ferramentas e integrações habilitadas. - **Arquivos:** arquivos
envolvidos e entregáveis. - **Atividade:** eventos, operações e
histórico. - **Permissões:** autorizações efetivas da tarefa.

------------------------------------------------------------------------

## 5. Atribuição de agentes, IAs, modelos e runtimes por tarefa

Esta seção é uma ampliação essencial da interface. O usuário precisa
conseguir definir não apenas qual agente participa de uma tarefa, mas
também **qual IA/engine executa cada parte do trabalho**.

O HUD deve distinguir quatro conceitos que podem aparecer próximos na
interface, mas não devem ser confundidos:

  -----------------------------------------------------------------------
  Conceito                O que representa        Exemplo
  ----------------------- ----------------------- -----------------------
  Agente                  Especialista            Patch, Byte, Nix
                          responsável pelo        
                          trabalho                

  Provider/modelo         Serviço e modelo que    Claude, GPT, Gemini
                          fornece a capacidade de 
                          raciocínio              

  Runtime/engine          Harness ou ambiente que Claude Agent SDK, Codex
                          executa o ciclo do      App Server,
                          agente                  Antigravity, Native
                                                  Runtime

  Ferramentas             Capacidades             Terminal, filesystem,
                          operacionais que o      browser, Gmail, GitHub,
                          agente pode utilizar    MCP
  -----------------------------------------------------------------------

Um agente pode utilizar diferentes modelos ou runtimes, conforme a
tarefa e as capacidades necessárias. Uma ferramenta não é um modelo; um
runtime não é um agente.

### 5.1 Modos de atribuição

A tarefa deve oferecer três modos:

#### A. Automático --- recomendado como padrão

O Orchestrator sugere e seleciona agentes, modelos e runtimes de acordo
com: - Especialidade necessária. - Capacidades do runtime. - Ferramentas
disponíveis. - Custo e latência estimados, quando conhecidos. -
Disponibilidade e saúde do provider. - Políticas e permissões. -
Preferências definidas pelo usuário.

O usuário pode revisar ou substituir as escolhas.

#### B. Assistido

O HUD propõe as atribuições, mas solicita confirmação antes de fixar o
plano ou iniciar etapas relevantes.

#### C. Manual

O usuário escolhe explicitamente: - Agente responsável. -
Provider/modelo. - Runtime/engine. - Ferramentas disponíveis. - Papel do
agente na etapa. - Ordem e dependências.

O modo manual não deve obrigar o usuário a preencher detalhes técnicos
desnecessários. Deve permitir selecionar um agente e aceitar suas
configurações padrão, alterando apenas o que desejar.

### 5.2 Editor de atribuições da tarefa

Adicionar ao Task Workspace um painel ou modal chamado **Equipe &
Engines** (ou **Task Orchestration**).

Estrutura proposta:

``` text
┌──────────────────────────────────────────────────────────────────────┐
│ EQUIPE & ENGINES                                             [Fechar]│
├──────────────────────────────────────────────────────────────────────┤
│ Modo de atribuição: [ Automático | Assistido | Manual ]              │
│                                                                      │
│ PLANO DA TAREFA                                                      │
│                                                                      │
│ 1. Investigar a estrutura atual                                     │
│    Agente: [Nix ▼]                                                   │
│    IA / Modelo: [Gemini ▼]                                           │
│    Runtime: [Native Runtime ▼]                                       │
│    Ferramentas: [Browser] [Filesystem] [MCP]                         │
│    Papel: [Investigação ▼]                                           │
│                                                                      │
│ 2. Implementar a integração                                          │
│    Agente: [Patch ▼]                                                  │
│    IA / Modelo: [Claude ▼]                                            │
│    Runtime: [Claude Agent SDK ▼]                                      │
│    Ferramentas: [Filesystem] [Terminal] [Git] [MCP]                   │
│    Papel: [Executor principal ▼]                                      │
│                                                                      │
│ 3. Revisar implementação                                              │
│    Agente: [Hex ▼]                                                    │
│    IA / Modelo: [GPT ▼]                                               │
│    Runtime: [Codex App Server ▼]                                      │
│    Ferramentas: [Filesystem] [Test Runner] [Git]                      │
│    Papel: [Revisor independente ▼]                                   │
│                                                                      │
│  Dependências: 2 depende de 1; 3 depende de 2                        │
│                                                                      │
│ [+ Adicionar etapa]  [+ Adicionar agente]                             │
│                                                                      │
│ [Restaurar sugestões]                         [Salvar atribuições]   │
└──────────────────────────────────────────────────────────────────────┘
```

Os nomes e combinações acima são exemplos de interface, não uma
indicação de compatibilidade já implementada entre todos os runtimes e
ferramentas. O HUD deve apresentar somente combinações realmente
disponíveis e compatíveis.

### 5.3 Atribuição por etapa

Cada etapa do plano deve permitir configurar:

-   Nome e objetivo.
-   Agente responsável.
-   Papel do agente.
-   Provider/modelo.
-   Runtime/engine.
-   Ferramentas permitidas.
-   Contexto e arquivos disponibilizados.
-   Dependências.
-   Critérios de conclusão.
-   Política de aprovação.
-   Limites de execução.

Papéis possíveis: - **Executor principal:** conduz a etapa e entrega o
resultado. - **Especialista:** executa uma parte delimitada. -
**Pesquisador:** coleta e organiza evidências. - **Revisor:** verifica o
resultado de outro agente. - **Consultor:** fornece análise sem assumir
a execução. - **Coordenador:** organiza tarefas delegadas, quando
permitido.

Uma etapa pode ter mais de um agente, desde que o plano indique
claramente responsabilidade, escopo e forma de integração dos
resultados.

### 5.4 Delegação e divisão do trabalho

O usuário deve poder definir qual IA faz qual parte de uma tarefa
complexa.

Exemplo:

**Tarefa:** implementar uma integração Google no HUD.

  -----------------------------------------------------------------------
  Etapa             Responsável       Papel             Entrega
  ----------------- ----------------- ----------------- -----------------
  Investigar APIs e Nix               Pesquisador       Fontes e
  requisitos                                            requisitos

  Definir           Nova              Planejador        Proposta técnica
  arquitetura                                           

  Implementar       Patch             Executor          Código
  integração                          principal         

  Criar testes      Patch / Byte,     Especialista      Testes
                    conforme a                          
                    natureza                            

  Revisar segurança Hex               Revisor           Relatório de
  e consistência                                        revisão
  -----------------------------------------------------------------------

O provider/modelo e runtime são configurados em cada etapa. Assim, o
usuário pode, por exemplo, manter Patch como responsável pela
implementação, mas escolher um runtime/modelo diferente para a revisão
independente.

### 5.5 Visualização em grafo ou lista

O plano deve oferecer inicialmente uma visualização em lista
hierárquica, mais simples e legível. Uma visualização em grafo pode ser
adicionada para workflows complexos.

A lista deve exibir: - Ordem. - Dependências. - Agente e papel. -
Modelo/provider. - Runtime. - Ferramentas. - Estado. - Possibilidade de
editar, duplicar, remover ou reordenar.

A visualização em grafo deve mostrar paralelismo e dependências, mas não
substituir a lista como modo padrão.

### 5.6 Troca de IA durante a tarefa

O usuário pode alterar a IA/modelo/runtime: - Antes da execução. - Entre
etapas. - Após falha de uma etapa. - Ao solicitar uma segunda opinião. -
Ao delegar revisão para outro agente.

Ao trocar o runtime durante uma tarefa em andamento, o HUD deve informar
se: - A sessão pode ser continuada diretamente. - Será necessário criar
uma nova sessão. - O contexto será reconstruído a partir da Task
Specification, histórico e artefatos. - Algumas ferramentas ou
capacidades deixarão de estar disponíveis.

Não prometer portabilidade de sessão entre runtimes quando ela não
existir. O HUD deve preservar a continuidade por meio do contexto
estruturado da tarefa, não presumir que sessões proprietárias são
intercambiáveis.

### 5.7 Fallback e indisponibilidade

A atribuição pode incluir uma alternativa: - Modelo alternativo. -
Runtime alternativo. - Agente alternativo. - Execução manual ou
aguardando intervenção.

O fallback deve respeitar compatibilidade de ferramentas, contexto,
permissões e capacidades. O sistema não deve trocar silenciosamente para
um modelo ou serviço que implique política de dados diferente.

### 5.8 Resumo visível da equipe

No cabeçalho da tarefa, apresentar um resumo compacto, por exemplo:

``` text
Equipe: Nix → Patch → Hex
Engines: Gemini / Claude / GPT
Modo: Assistido
Etapas: 3
```

Clicar no resumo abre o editor de atribuições.

------------------------------------------------------------------------

## 6. Seleção e atribuição de ferramentas por tarefa

Além de escolher a IA, o usuário deve conseguir controlar quais
ferramentas estarão disponíveis para cada tarefa e para cada etapa.

### 6.1 Separar catálogo de ferramentas e ferramentas habilitadas

-   **Tool Registry:** catálogo global de ferramentas
    instaladas/disponíveis.
-   **Task Tool Set:** conjunto de ferramentas habilitadas para uma
    tarefa.
-   **Step Tool Set:** subconjunto disponibilizado a uma etapa ou
    agente.
-   **Permission Engine:** autoridade que valida se a operação pode ser
    executada.

Habilitar uma ferramenta na tarefa não concede automaticamente todas as
permissões. A ferramenta pode estar disponível, mas certas operações
exigirem aprovação ou permanecerem bloqueadas.

### 6.2 Editor de ferramentas

A interface deve apresentar ferramentas agrupadas por categoria:

-   Arquivos e workspace.
-   Terminal e execução local.
-   Navegação e pesquisa web.
-   Dados e planilhas.
-   E-mail e calendário.
-   Armazenamento e documentos.
-   Código e controle de versão.
-   Integrações MCP.
-   Ferramentas especializadas.

Cada ferramenta deve mostrar: - Nome e descrição. - Origem (nativa,
integração, MCP ou extensão). - Estado da conexão. - Agentes que podem
utilizá-la. - Etapas em que está habilitada. - Nível de permissão. -
Modo de execução: automático, manual ou bloqueado.

### 6.3 Configuração em três níveis

1.  **Global:** ferramentas instaladas, conexões e políticas.
2.  **Agente/projeto:** ferramentas padrão permitidas para determinado
    agente ou projeto.
3.  **Tarefa/etapa:** ferramentas efetivamente disponibilizadas para
    aquela execução.

Uma configuração mais específica pode restringir uma configuração geral,
mas não deve ampliar permissões acima do limite definido pela política
global.

### 6.4 Exemplo de configuração

``` text
TAREFA: Implementar integração Google

Ferramentas habilitadas na tarefa:
[x] Filesystem do workspace
[x] Terminal
[x] Git
[x] Browser / Pesquisa web
[x] Google Drive
[ ] Gmail - envio
[ ] Google Calendar - edição

ETAPA: Implementação (Patch)
[x] Filesystem
[x] Terminal
[x] Git
[ ] Browser
[ ] Gmail
[ ] Calendar

ETAPA: Pesquisa (Nix)
[x] Browser
[x] Pesquisa web
[x] Filesystem (leitura)
[ ] Terminal
[ ] Git
```

O HUD deve permitir copiar as ferramentas de uma etapa para outra,
aplicar conjuntos predefinidos e restaurar as sugestões do Orchestrator.

------------------------------------------------------------------------

## 7. Cards de operações

Cada operação executada deve ser representada por um card incorporado à
linha do tempo.

### Estrutura comum

-   Tipo e nome da operação.
-   Status.
-   Agente responsável.
-   Provider/modelo e runtime, quando relevantes.
-   Ferramenta utilizada.
-   Resumo legível.
-   Detalhes expansíveis.
-   Ações disponíveis.

### Tipos principais

-   Terminal.
-   Alteração de arquivos e diff.
-   Pesquisa e navegação.
-   Leitura ou transformação de dados.
-   Integração externa.
-   Delegação entre agentes.
-   Aprovação.
-   Testes e validação.
-   Entrega de artefato.

### Estados

-   Pendente.
-   Preparando.
-   Executando.
-   Aguardando aprovação.
-   Concluído.
-   Falhou.
-   Cancelado.
-   Bloqueado.

### Regras de UX

1.  Cards recolhidos por padrão, exceto quando uma decisão ou erro
    exigir atenção.
2.  Resumo deve explicar o resultado sem abrir detalhes.
3.  Logs e parâmetros completos ficam dentro do card.
4.  Atualizações devem atualizar o card da operação, evitando
    duplicações na conversa.
5.  Aprovações permanecem visíveis até decisão.
6.  Cancelamento deve interromper a operação quando o runtime permitir e
    registrar o resultado.

------------------------------------------------------------------------

## 8. Autonomia e políticas por serviço

Cada serviço pode operar em três modos:

-   **Automático:** executar sem aprovação individual quando a operação
    estiver dentro das permissões concedidas.
-   **Manual:** preparar a operação e aguardar aprovação.
-   **Bloqueado:** não disponibilizar a operação.

Automático não significa acesso irrestrito.

A execução autorizada depende de: **autonomia configurada + permissão
concedida + política de segurança + compatibilidade técnica.**

### Níveis de configuração

1.  Padrão global.
2.  Padrão por projeto/agente.
3.  Override da tarefa.
4.  Restrições específicas da etapa.

A configuração mais restritiva deve prevalecer quando houver conflito
com políticas superiores.

### Controle rápido

A topbar pode mostrar: - Operações automáticas. - Operações manuais. -
Aprovações pendentes. - Atalho para configurar serviços.

------------------------------------------------------------------------

## 9. Agent Workspace

Cada agente possui uma página própria com:

-   Identidade e descrição.
-   Especialidade.
-   Skills.
-   Ferramentas padrão.
-   Providers/modelos compatíveis ou preferidos.
-   Runtimes compatíveis.
-   Permissões.
-   Workspace.
-   Memória e contexto.
-   Tarefas recentes.
-   Histórico e métricas.

O agente não deve ser reduzido a um nome associado a um modelo. A
identidade e a especialização pertencem à definição HPS; provider e
runtime são configurações de execução.

### Abas sugeridas

-   Visão geral.
-   Skills.
-   Ferramentas.
-   Engines e modelos.
-   Memória.
-   Permissões.
-   Histórico.
-   Configurações.

------------------------------------------------------------------------

## 10. Connectors Hub

Centraliza conexões e integrações externas.

Distinguir: - **Conexão:** conta autenticada. - **Integration:**
implementação que comunica com o serviço. - **Tool:** operação
disponibilizada ao agente. - **Permission:** autorização para usar a
operação.

A tela deve mostrar: - Serviços conectados e desconectados. - Estado de
autenticação. - Contas vinculadas. - Escopos concedidos. - Ferramentas
expostas pela integração. - Agentes autorizados. - Ações de conectar,
reconectar e revogar.

Uma conta conectada não concede acesso irrestrito a todos os agentes.

------------------------------------------------------------------------

## 11. Outras telas

  Tela                   Responsabilidade
  ---------------------- ------------------------------------------
  Projects               Organizar workspaces e contexto
  Tasks                  Consultar, filtrar e retomar tarefas
  Agents                 Gerenciar agentes especializados
  Workflows              Criar e editar fluxos reutilizáveis
  Scheduler              Agendar tarefas e rotinas
  Connectors             Gerenciar integrações e contas
  Providers & Runtimes   Configurar providers, modelos e engines
  Extensions             Instalar e gerenciar pacotes HPS
  Memory & Knowledge     Organizar conhecimento persistente
  History                Consultar eventos e execuções anteriores
  Settings               Configurações globais

------------------------------------------------------------------------

## 12. Navegação sugerida

``` text
HUD
├── Home
├── Projects
├── Tasks
├── Agents
├── Workflows
├── Scheduler
│
├── MANAGEMENT
│   ├── Connectors
│   ├── Providers & Runtimes
│   ├── Tools
│   ├── Extensions
│   └── Memory & Knowledge
│
├── History
└── Settings
```

A área **Tools** pode ser uma visão global do Tool Registry. Dentro de
uma tarefa, o usuário vê apenas o conjunto de ferramentas habilitado
para aquela tarefa e suas etapas.

------------------------------------------------------------------------

## 13. Arquitetura funcional da interface

A UI deve consumir serviços do HUD Core por contratos e eventos
normalizados. Não deve depender diretamente de APIs específicas de
Claude, Codex, Gemini ou Antigravity.

### Componentes de interface

-   `AppShell`
-   `Sidebar`
-   `Topbar`
-   `StatusBar`
-   `HomeView`
-   `ProjectView`
-   `TaskWorkspace`
-   `ConversationTimeline`
-   `MessageComposer`
-   `TaskSpecificationPanel`
-   `ExecutionPlanView`
-   `TaskAssignmentEditor`
-   `AgentAssignmentCard`
-   `ModelRuntimeSelector`
-   `TaskToolSelector`
-   `PermissionSummary`
-   `OperationCard`
-   `ApprovalCard`
-   `ContextPanel`
-   `AgentWorkspace`
-   `ConnectorHub`
-   `ProviderRuntimeSettings`

### Serviços de aplicação associados

-   Task Workspace Manager.
-   Task Conversation Manager.
-   Task Specification Manager.
-   Task Planner.
-   Orchestrator.
-   Agent Assignment Manager.
-   Model/Runtime Routing Manager.
-   Tool Registry e Tool Gateway.
-   Task Tool Policy Manager.
-   Permission Engine.
-   Approval Manager.
-   Task Presentation Manager.
-   Event Bus.

### Fluxo de configuração e execução

``` text
Instrução do usuário
        ↓
Task Workspace
        ↓
Interpretação e investigação de contexto
        ↓
Task Specification
        ↓
Plano proposto
        ↓
Atribuição de agentes, modelos e runtimes
        ↓
Seleção de ferramentas por tarefa e etapa
        ↓
Validação de capacidades e permissões
        ↓
Revisão/ajuste pelo usuário
        ↓
Execução pelo Workflow Engine
        ↓
Eventos normalizados → Cards e conversa
        ↓
Validação e entrega
```

### Contrato conceitual de atribuição

``` ts
type AssignmentMode = "automatic" | "assisted" | "manual";

type AgentRole =
  | "lead"
  | "executor"
  | "specialist"
  | "researcher"
  | "reviewer"
  | "consultant"
  | "coordinator";

interface TaskStepAssignment {
  stepId: string;
  agentIds: string[];
  roleByAgent: Record<string, AgentRole>;
  providerId?: string;
  modelId?: string;
  runtimeId?: string;
  enabledToolIds: string[];
  dependencyStepIds: string[];
  approvalPolicy: "automatic" | "manual";
  contextScopeId?: string;
}

interface TaskOrchestrationConfig {
  mode: AssignmentMode;
  assignments: TaskStepAssignment[];
  allowOrchestratorReassignment: boolean;
  requireApprovalForReassignment: boolean;
}
```

Este contrato é ilustrativo e deve ser refinado junto aos modelos de
domínio. A configuração efetiva precisa ser validada pelo Core antes da
execução.

------------------------------------------------------------------------

## 14. Regras de consistência e segurança

1.  A UI nunca concede permissões por si só.
2.  O Permission Engine é a autoridade final.
3.  Ferramentas selecionadas são capacidades disponíveis, não
    autorizações irrestritas.
4.  Provider, modelo e runtime devem ser identificados separadamente.
5.  O HUD deve validar se o runtime suporta as ferramentas e capacidades
    exigidas.
6.  Não trocar silenciosamente provider/runtime quando isso alterar
    política de dados, custo ou permissões.
7.  Falhas e fallbacks devem ser visíveis e registrados.
8.  Sessões proprietárias não devem ser consideradas portáveis entre
    runtimes sem suporte explícito.
9.  A Task Specification e os artefatos estruturados preservam a
    continuidade entre engines.
10. O usuário pode revisar, editar ou substituir as atribuições
    sugeridas pelo Orchestrator.
11. O modo automático respeita limites globais, limites do projeto,
    permissões e políticas.
12. Agentes externos seguem as mesmas regras de autorização dos agentes
    principais.

------------------------------------------------------------------------

## 15. Princípios finais de UX

-   A conversa deve continuar sendo a forma mais simples de iniciar e
    orientar o trabalho.
-   O plano deve tornar explícito o que será feito.
-   O editor de atribuições deve tornar explícito **quem faz cada parte
    e qual IA/engine executa essa parte**.
-   O seletor de ferramentas deve tornar explícito **quais capacidades
    estão disponíveis para cada tarefa e etapa**.
-   Cards devem tornar explícito o que está acontecendo e o que foi
    produzido.
-   O painel contextual deve oferecer controle sem sobrecarregar a área
    principal.
-   A complexidade deve aparecer progressivamente, conforme a
    necessidade do usuário.
-   O HUD deve permitir tanto automação assistida quanto configuração
    manual detalhada.

### Princípio orientador

> O usuário descreve o objetivo; o HUD estrutura o trabalho; o
> Orchestrator propõe quem faz cada parte; o usuário pode ajustar
> agentes, IAs, runtimes e ferramentas; o Workflow Engine coordena a
> execução; e o Permission Engine garante que cada operação respeite as
> autorizações.

------------------------------------------------------------------------

## 16. Próximas etapas de design e implementação

1.  **Design System v0.1:** cores, tipografia, ícones, espaçamentos,
    tokens e estados.
2.  **Componentes estruturais:** AppShell, Sidebar, Topbar, Workspace,
    ContextPanel e StatusBar.
3.  **Componentes de tarefa:** ConversationTimeline, Composer,
    Specification, Plan e OperationCards.
4.  **Editor de atribuições:** escolha de agente, papel,
    provider/modelo, runtime e ferramentas por etapa.
5.  **Editor de ferramentas:** seleção global, por projeto, tarefa e
    etapa.
6.  **Protótipo navegável:** Home → criação da tarefa → plano →
    atribuições → execução → resultado.
7.  **Integração com o Core:** contratos, eventos normalizados e
    validação de permissões.

A primeira implementação deve priorizar o fluxo completo de uma tarefa,
incluindo a possibilidade de alterar as atribuições antes e durante a
execução, respeitando os limites de cada runtime.
