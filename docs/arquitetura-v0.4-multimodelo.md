# HUD — Arquitetura Multimodelo e Integração do Google Antigravity

**Versão:** 0.4  
**Data:** 03/12/2026  
**Status:** Proposta arquitetural — integração a validar

---

## 1. Objetivo da atualização

Esta atualização amplia a arquitetura multimodelo do HUD com a inclusão do **Google Antigravity SDK** como uma terceira alternativa de runtime de agentes, ao lado do Claude Agent SDK e do Codex.

O objetivo é permitir que o usuário escolha diferentes motores de execução sem precisar reconstruir os agentes, suas especializações, ferramentas, bibliotecas, permissões ou workspaces.

A integração deve preservar o princípio central do projeto:

> Os agentes pertencem ao HUD. Os providers e runtimes são motores intercambiáveis utilizados para executar suas capacidades.

A mudança também busca reduzir a necessidade de implementar manualmente mecanismos já oferecidos pelos runtimes especializados, como:

- Ciclo de execução do agente.
- Leitura e edição de arquivos.
- Execução de comandos.
- Gerenciamento de sessões.
- Streaming de eventos.
- Interrupção e retomada.
- Uso de ferramentas.
- Delegação e subagentes.
- Aprovações e políticas de segurança.
- Integração com MCP.

## 2. Contexto: arquitetura multimodelo

O HUD foi concebido como um Multi-Agent Workspace, no qual agentes especializados executam tarefas por meio de diferentes modelos e ferramentas.

A arquitetura diferencia quatro conceitos:

| Conceito | Responsabilidade |
|---|---|
| Agent | Define identidade, especialidade, instruções e capacidades |
| Provider | Disponibiliza modelos de IA |
| Runtime | Implementa o ambiente e o ciclo de execução do agente |
| Orchestrator | Coordena tarefas, agentes, dependências e delegações |

Essa separação permite utilizar um mesmo agente com diferentes motores, sem duplicar sua configuração.

Por exemplo, o agente Patch pode utilizar Claude, Codex ou Antigravity para realizar atividades de engenharia de software.

A escolha do runtime não deve modificar sua identidade, especialização ou conjunto de responsabilidades.

## 3. Motores de execução considerados

### 3.1 Claude Agent SDK

O Claude Agent SDK permite incorporar as capacidades do Claude Code em aplicações próprias.

É uma alternativa para utilizar um harness de agente já desenvolvido, sem precisar implementar manualmente todo o ciclo de execução.

Capacidades relevantes:

- Leitura e edição de arquivos.
- Execução de comandos.
- Gerenciamento de sessões.
- Streaming de eventos.
- Uso de ferramentas.
- Subagentes.
- Hooks.
- Controle de permissões.
- Integração com MCP.

**Papel no HUD:** runtime especializado para execução de tarefas utilizando modelos Claude e as capacidades do Claude Code.

Documentação: https://docs.claude.com/en/api/agent-sdk/overview

### 3.2 OpenAI Codex

A integração com Codex deve considerar duas alternativas complementares:

**Codex SDK**

Permite utilizar capacidades de execução programática em aplicações externas.

**Codex App Server**

Oferece uma interface mais completa para integrar o Codex a aplicações, incluindo gerenciamento de conversas, eventos e interações de execução.

Capacidades relevantes:

- Execução de tarefas de programação.
- Leitura e edição de arquivos.
- Execução de comandos.
- Sessões e conversas.
- Streaming.
- Interrupções e aprovações.
- Integração com o ambiente de desenvolvimento.

**Papel no HUD:** runtime especializado para engenharia de software e execução de tarefas programáticas, com possibilidade de integração mais profunda por meio do App Server.

Documentação: https://developers.openai.com/codex/

### 3.3 Google Antigravity SDK

O Google Antigravity SDK passa a ser considerado o terceiro runtime da arquitetura multimodelo.

Sua importância está em disponibilizar uma interface programática para incorporar capacidades do harness de agentes do Antigravity em aplicações próprias.

Diferentemente do Google Gen AI SDK, que oferece acesso ao modelo e seus recursos de inferência, o Antigravity SDK busca disponibilizar um ambiente mais completo de execução de agentes.

Capacidades relevantes identificadas na documentação apresentada:

- Leitura e edição de arquivos.
- Execução de comandos no terminal.
- Busca em diretórios.
- Delegação para subagentes.
- Sessões persistentes.
- Streaming de eventos.
- Integração com MCP.
- Agent Skills.
- Políticas de segurança.
- Hooks de ciclo de vida.

**Papel no HUD:** runtime especializado para execução de agentes utilizando o harness do Google Antigravity.

Documentação:
- https://antigravity.google/
- https://antigravity.google/docs

**Atenção:** a integração deve ser tratada como experimental até que sejam validados o suporte efetivo ao Windows, os requisitos de distribuição, a estabilidade do SDK e os mecanismos de autenticação disponíveis.

## 4. Diferenciação entre as ferramentas Google

É importante não tratar todas as ferramentas do Google como alternativas equivalentes.

| Ferramenta | Categoria | Responsabilidade |
|---|---|---|
| Google Gen AI SDK | SDK de inferência | Acesso aos modelos Gemini, geração e function calling |
| Gemini CLI | Agente de terminal | Execução de tarefas por meio de uma interface de linha de comando |
| Gemini CLI SDK | Integração programática | Incorporar capacidades do Gemini CLI em aplicações |
| Google ADK | Framework de agentes | Construção e orquestração de agentes próprios |
| Google Antigravity SDK | Runtime de agente | Incorporar o harness de agentes do Antigravity |

### 4.1 Google Gen AI SDK

É adequado quando o HUD deseja controlar diretamente o ciclo do agente.

Nesse cenário, o HUD precisa implementar:

- Planejamento.
- Seleção e execução de ferramentas.
- Controle de contexto.
- Gerenciamento de sessões.
- Interrupção e retomada.
- Tratamento de erros.
- Orquestração.

É uma opção importante para agentes nativos do HUD, mas não substitui automaticamente um runtime especializado.

### 4.2 Gemini CLI SDK

Pode ser interessante para uma integração mais próxima do ecossistema TypeScript.

Entretanto, é necessário acompanhar sua maturidade e verificar quais funcionalidades estão efetivamente disponíveis, em vez de presumir que todas as capacidades do Gemini CLI estão expostas pelo SDK.

### 4.3 Google ADK

O Agent Development Kit é um framework para desenvolver agentes próprios.

Oferece mecanismos de:

- Construção de agentes.
- Ferramentas customizadas.
- Workflows sequenciais.
- Execução paralela.
- Orquestração dinâmica.
- Sessões.
- Eventos.
- Integração com MCP.

O ADK é mais indicado quando o HUD deseja desenvolver um agente ou workflow sob controle próprio, em vez de incorporar diretamente um harness especializado.

### 4.4 Antigravity SDK como prioridade

Para o objetivo de incorporar um runtime pronto, o Antigravity SDK deve ser investigado antes do Gen AI SDK e do ADK.

A escolha não significa abandonar as outras ferramentas. Cada uma pode atender a uma necessidade diferente.

## 5. Comparação dos runtimes

| Critério | Claude Agent SDK | Codex SDK / App Server | Antigravity SDK |
|---|---|---|---|
| Harness pronto | Sim | Sim | Sim |
| Leitura de arquivos | Nativa | Nativa | Nativa |
| Edição de arquivos | Nativa | Nativa | Nativa |
| Terminal | Nativo | Nativo | Nativo |
| Sessões | Sim | Sim | Sim |
| Streaming | Sim | Sim | Sim |
| Interrupção | Sim | Sim | A validar |
| Retomada | Sim | Sim | A validar |
| Subagentes | Sim | Conforme interface | Sim |
| MCP | Sim | Integração disponível | Sim |
| Aprovações | Sim | Sim | A validar |
| Políticas de segurança | Sim | Sim | Sim |
| Linguagem principal de integração | Python / TypeScript | Interface de servidor / SDK | Python |
| Maturidade | Mais estabelecida | Mais estabelecida | Preview a validar |

A tabela representa capacidades gerais e não substitui a validação das versões efetivamente utilizadas.

É importante distinguir capacidades do produto original de funcionalidades realmente expostas pelo SDK.

## 6. Arquitetura proposta

A arquitetura deve manter uma camada de abstração entre os agentes e os runtimes.

### 6.1 Visão geral

```text
HUD APPLICATION
│
├── Agent Layer
│   ├── Nix
│   ├── Byte
│   ├── Patch
│   ├── Glitch
│   ├── Nova
│   ├── Hex
│   ├── Quark
│   └── Dot
│
├── Agent Definition Layer
│   ├── HPS
│   ├── Identity
│   ├── Instructions
│   ├── Skills
│   ├── Tool Requirements
│   └── Context Configuration
│
├── Agent Runtime Interface
│   ├── Runtime Selection
│   ├── Session Management
│   ├── Event Normalization
│   ├── Execution Control
│   └── Handoff Management
│
├── Runtime Adapters
│   ├── Claude Agent SDK Adapter
│   ├── Codex Adapter
│   ├── Antigravity Adapter
│   └── Native HUD Runtime
│
└── HUD Control Layer
    ├── Orchestrator
    ├── Permission Engine
    ├── Tool Gateway
    ├── Context Manager
    ├── Session Manager
    ├── Event Bus
    ├── Workflow Engine
    └── Workspace Manager
```

### 6.2 Agent Definition Layer

Essa camada define o comportamento do agente independentemente do motor escolhido.

O HPS continua sendo a fonte oficial das definições.

Cada agente possui:

- Identidade.
- Especialização.
- Instruções.
- Skills.
- Ferramentas disponíveis.
- Integrações permitidas.
- Políticas.
- Requisitos de contexto.
- Preferências de execução.

O runtime não deve ser responsável por definir a identidade do agente.

### 6.3 Agent Runtime Interface

Essa camada fornece um contrato comum para os diferentes motores.

Responsabilidades:

1. Receber a tarefa.
2. Selecionar o adaptador.
3. Preparar o contexto.
4. Iniciar a execução.
5. Normalizar eventos.
6. Gerenciar sessões.
7. Processar interrupções.
8. Registrar resultados.
9. Encaminhar handoffs.
10. Atualizar o estado da tarefa.

### 6.4 Runtime Adapters

Cada integração possui seu próprio adaptador.

O adaptador traduz o contrato do HUD para a interface específica do runtime.

Exemplos:

- Claude Adapter: converte tarefas e permissões para o Claude Agent SDK.
- Codex Adapter: converte tarefas para o Codex SDK ou App Server.
- Antigravity Adapter: converte tarefas para o Antigravity SDK.
- Native Runtime: executa agentes próprios utilizando os modelos e ferramentas gerenciados diretamente pelo HUD.

Os adaptadores devem evitar dependências específicas entre si.

## 7. Contrato comum de runtime

A interface deve oferecer um conjunto de operações comuns.

Exemplo conceitual:

```ts
interface AgentRuntime {
  initialize(config: RuntimeConfig): Promise<void>;

  execute(task: AgentTask): AsyncIterable<AgentEvent>;

  interrupt(taskId: string): Promise<void>;

  resume(sessionId: string): AsyncIterable<AgentEvent>;

  getSession(sessionId: string): Promise<RuntimeSession>;

  shutdown(): Promise<void>;
}
```

### 7.1 Eventos normalizados

O HUD deve traduzir os eventos dos diferentes runtimes para um formato comum.

Exemplo:

```ts
type AgentEvent =
  | { type: "session.started"; sessionId: string }
  | { type: "message.delta"; content: string }
  | { type: "tool.requested"; tool: string; input: unknown }
  | { type: "tool.started"; tool: string }
  | { type: "tool.completed"; tool: string; output: unknown }
  | { type: "approval.required"; action: unknown }
  | { type: "agent.delegated"; agentId: string }
  | { type: "execution.completed"; result: unknown }
  | { type: "execution.failed"; error: string };
```

Esse modelo facilita a apresentação unificada de eventos na interface do HUD.

Nem todos os runtimes necessariamente suportarão todos os eventos. O adaptador deve indicar funcionalidades não disponíveis sem simular capacidades inexistentes.

### 7.2 Capabilities do runtime

Cada adaptador deve declarar suas capacidades.

Exemplo:

```ts
interface RuntimeCapabilities {
  streaming: boolean;
  persistentSessions: boolean;
  interruption: boolean;
  resume: boolean;
  subagents: boolean;
  mcp: boolean;
  hooks: boolean;
  approvalControls: boolean;
  fileOperations: boolean;
  terminalExecution: boolean;
}
```

Isso permite que o HUD selecione o runtime conforme as exigências da tarefa.

Por exemplo, uma tarefa que exige subagentes e retomada de sessão não deve ser atribuída automaticamente a um runtime que não ofereça essas capacidades.

## 8. Integração com a arquitetura tecnológica do HUD

A arquitetura atual utiliza:

- Tauri 2.
- React.
- TypeScript.
- Rust Core.
- Python Workers.
- SQLite.
- MCP Client.
- Provider Adapters.

A integração do Antigravity deve respeitar essa estrutura.

### 8.1 Execução do Antigravity

Como o SDK é baseado em Python, a proposta inicial é executá-lo por meio de um worker Python.

```text
Tauri / React
     │
     ▼
Rust Core
     │
     ▼
Runtime Manager
     │
     ├── Claude Adapter
     │
     ├── Codex Adapter
     │
     └── Antigravity Adapter
              │
              ▼
         Python Worker
              │
              ▼
         Antigravity SDK
```

O Rust Core permanece responsável pelo controle da aplicação.

O worker Python atua como processo de execução isolado, responsável por interagir com o SDK.

A comunicação pode ocorrer por IPC, utilizando JSON-RPC ou um protocolo estruturado equivalente.

### 8.2 Responsabilidades do worker

O worker deverá:

- Inicializar o SDK.
- Receber tarefas.
- Configurar sessões.
- Executar operações.
- Transmitir eventos.
- Processar solicitações de aprovação.
- Receber interrupções.
- Encaminhar resultados.
- Reportar erros.
- Encerrar processos de maneira controlada.

### 8.3 Distribuição

Antes de disponibilizar o Antigravity como opção padrão, será necessário verificar:

- Compatibilidade do SDK com Windows.
- Disponibilidade do binário compilado para a plataforma.
- Dependências externas.
- Necessidade de instalação separada.
- Distribuição e licenciamento.
- Atualizações do SDK.
- Autenticação.
- Requisitos de conectividade.

O HUD deve manter a integração modular, permitindo desativar ou remover um runtime sem afetar os demais.

## 9. Controle de permissões e segurança

A integração de novos runtimes não altera a autoridade do Permission Engine.

O HUD continua sendo responsável por decidir o que cada agente pode executar.

### 9.1 Hierarquia de permissões

```text
USER POLICY
    │
    ▼
HUD PERMISSION ENGINE
    │
    ▼
AGENT PERMISSIONS
    │
    ▼
RUNTIME ADAPTER
    │
    ▼
RUNTIME EXECUTION
```

As políticas internas de cada runtime devem respeitar as permissões estabelecidas pelo HUD.

Uma aprovação concedida pelo runtime não deve ser suficiente para ultrapassar as restrições globais.

### 9.2 Categorias de permissão

| Categoria | Exemplos |
|---|---|
| Read | Ler arquivos e consultar diretórios |
| Write | Criar, editar e remover arquivos autorizados |
| Execute | Executar comandos no terminal |
| Network | Acessar serviços externos |
| Integration | Utilizar Gmail, Slack, Notion etc. |
| External Send | Enviar mensagens ou documentos |
| Destructive | Executar operações destrutivas |

### 9.3 Regras

- Runtimes não recebem acesso irrestrito ao computador.
- Operações devem respeitar workspaces autorizados.
- Credenciais permanecem sob controle do HUD.
- Aprovações são registradas.
- Ações externas e destrutivas seguem políticas específicas.
- MCP e ferramentas de terceiros são tratados como fontes não confiáveis.
- O HUD mantém histórico auditável das execuções.

## 10. Compartilhamento de agentes entre runtimes

A inclusão do Antigravity reforça a necessidade de separar a definição do agente do ambiente de execução.

O usuário deve poder selecionar o motor utilizado sem reconstruir o agente.

Exemplo:

```text
AGENT: PATCH

Specialization:
Software Engineering

Skills:
- Code Analysis
- Debugging
- Refactoring
- Testing
- Git Management

Runtime Options:
- Claude Agent SDK
- Codex
- Antigravity SDK
- Native HUD Runtime
```

O mesmo princípio se aplica aos outros agentes.

A seleção pode ser:

1. Manual: usuário escolhe o runtime.
2. Preferencial: cada agente possui um runtime padrão.
3. Automática: HUD escolhe conforme capacidades e políticas.

A escolha automática deverá considerar:

- Capacidades necessárias.
- Disponibilidade do runtime.
- Preferências do usuário.
- Custo.
- Latência.
- Context window.
- Compatibilidade com ferramentas.
- Histórico de sucesso.

O HUD deve registrar qual runtime executou cada tarefa para permitir comparação e auditoria.

## 11. Colaboração multimodelo

A arquitetura também deve permitir a utilização de diferentes motores em uma mesma tarefa.

Exemplos:

### 11.1 Execução sequencial

```text
Claude: Planejamento
       │
       ▼
Codex: Implementação
       │
       ▼
Antigravity: Revisão
       │
       ▼
HUD: Validação e entrega
```

### 11.2 Execução paralela

```text
              TASK
                │
        ┌───────┼────────┐
        ▼       ▼        ▼
      Claude   Codex   Antigravity
        │       │        │
        └───────┼────────┘
                ▼
        Result Evaluator
                │
                ▼
           HUD Output
```

### 11.3 Regras de colaboração

Os modelos não devem estabelecer comunicação direta e descontrolada entre si.

Toda delegação deve passar pelo HUD.

O processo é:

1. Agente identifica necessidade de delegação.
2. Runtime solicita handoff.
3. HUD valida a solicitação.
4. Orchestrator escolhe o agente e runtime de destino.
5. Context Manager prepara o contexto.
6. Permission Engine valida as capacidades.
7. Novo runtime executa a tarefa.
8. Resultado retorna ao HUD.
9. Task Manager atualiza o estado.

Isso preserva a rastreabilidade e evita orquestradores concorrentes.

## 12. Relacionamento com MCP e Connectors Hub

MCP permanece independente do provider.

A arquitetura deve permitir que diferentes runtimes utilizem as mesmas integrações, desde que suas interfaces sejam compatíveis.

```text
HUD CONNECTORS HUB
        │
        ▼
TOOL GATEWAY
        │
        ├── MCP Servers
        ├── API Adapters
        └── Native Integrations
                │
                ▼
        Authorized Tools
```

O HUD mantém:

- Registro de conectores.
- Autenticação.
- Credenciais.
- Permissões.
- Descoberta de ferramentas.
- Monitoramento de conexão.
- Auditoria.

O runtime pode consumir ferramentas do HUD ou ferramentas próprias, desde que a política de segurança permita.

Não se deve assumir que a existência de suporte a MCP em um runtime significa compatibilidade automática com todas as integrações do HUD.

## 13. Relação com HPS e Agent Skills

O HPS permanece como padrão oficial para definir e distribuir agentes.

A inclusão de novos runtimes não deve criar formatos diferentes para cada provider.

A estrutura do agente continua sendo:

```text
agent/
├── manifest.json
├── identity.md
├── instructions.md
├── config.schema.json
├── skills/
├── tools/
├── workflows/
└── resources/
```

O HUD pode utilizar adaptadores para converter instruções, skills e ferramentas para os formatos específicos de cada runtime.

Agent Skills deve ser considerado um formato de interoperabilidade quando houver compatibilidade efetiva.

O princípio é manter uma única fonte da verdade para a definição dos agentes.

## 14. Observabilidade e histórico

A integração de múltiplos runtimes exige um histórico unificado.

O HUD deve registrar:

- Agente responsável.
- Runtime utilizado.
- Modelo utilizado, quando disponível.
- Tarefa executada.
- Sessão.
- Eventos.
- Ferramentas chamadas.
- Aprovações.
- Arquivos modificados.
- Resultado.
- Erros.
- Tempo de execução.
- Consumo de tokens ou custo, quando disponibilizado.

Essas informações serão importantes para avaliar a qualidade de cada runtime.

O armazenamento operacional permanece no SQLite, enquanto arquivos e resultados ficam nos workspaces.

## 15. Prova de conceito: comparação dos três motores

Antes de adotar o Antigravity como runtime estável, deve ser realizada uma prova de conceito utilizando o agente Patch.

A mesma tarefa deve ser executada com Claude, Codex e Antigravity.

### 15.1 Tarefa de teste

Utilizar um projeto local de demonstração e solicitar:

1. Inspecionar a estrutura do projeto.
2. Identificar um problema existente.
3. Explicar a causa.
4. Planejar uma correção.
5. Implementar a alteração.
6. Executar testes.
7. Revisar o diff.
8. Documentar as alterações.

### 15.2 Critérios de avaliação

| Critério | O que avaliar |
|---|---|
| Integração | Facilidade de inicialização e comunicação |
| Filesystem | Leitura, escrita e controle do workspace |
| Terminal | Execução de comandos e tratamento de erros |
| Sessões | Persistência e retomada |
| Streaming | Qualidade dos eventos e atualizações |
| Interrupção | Capacidade de cancelar operações |
| Aprovações | Integração com Permission Engine |
| Subagentes | Delegação e coordenação |
| MCP | Compatibilidade com ferramentas externas |
| Segurança | Isolamento e controle de permissões |
| Distribuição | Facilidade de instalação no Windows |
| Estabilidade | Erros, falhas e recuperação |
| Custo | Consumo e custos de execução |

### 15.3 Resultado esperado

A prova de conceito deve produzir:

- Adaptador funcional.
- Worker integrado ao HUD.
- Execução de tarefas.
- Streaming de eventos.
- Gerenciamento de sessões.
- Controle de permissões.
- Registro de histórico.
- Relatório comparativo.

O objetivo não é identificar apenas o melhor modelo, mas o runtime mais adequado para a arquitetura do HUD.

## 16. Riscos e pontos de validação

### 16.1 Maturidade do Antigravity SDK

O SDK deve ser tratado como uma integração experimental enquanto estiver em preview.

Mudanças de interface, limitações e incompatibilidades podem exigir manutenção frequente.

### 16.2 Compatibilidade com Windows

A integração depende da compatibilidade entre Python, binário compilado e ambiente Windows.

Esse ponto precisa ser validado antes de comprometer a distribuição.

### 16.3 Diferenças entre runtimes

Nem todas as funcionalidades são equivalentes.

O HUD precisa trabalhar com capacidades declaradas e não assumir que todos os motores implementam os mesmos recursos.

### 16.4 Autenticação

Cada provider possui mecanismos próprios de autenticação.

O HUD deve oferecer uma interface unificada, mas preservar os fluxos oficiais de cada serviço.

Não se deve reutilizar cookies, tokens privados ou credenciais de aplicações de maneira não autorizada.

### 16.5 Segurança

Um runtime especializado pode possuir suas próprias ferramentas de execução.

O HUD deve garantir que as permissões globais sejam respeitadas também nas operações iniciadas internamente pelo runtime.

### 16.6 Dependência de serviços externos

A integração com runtimes externos depende de disponibilidade, autenticação e conectividade.

O Native HUD Runtime deve permanecer como alternativa para preservar flexibilidade.

## 17. Plano de implementação

### Fase 1 — Contrato comum

- Definir AgentRuntime Interface.
- Definir RuntimeCapabilities.
- Definir AgentEvent.
- Definir Runtime Manager.
- Definir o modelo de sessões.

### Fase 2 — Adaptadores existentes

- Consolidar integração Claude.
- Consolidar integração Codex.
- Normalizar eventos.
- Validar interrupção e retomada.
- Integrar Permission Engine.

### Fase 3 — Antigravity

- Validar instalação e compatibilidade.
- Desenvolver worker Python.
- Implementar Antigravity Adapter.
- Implementar comunicação com Rust Core.
- Validar streaming e sessões.
- Integrar ferramentas e permissões.

### Fase 4 — Comparação

- Executar a mesma tarefa nos três motores.
- Comparar capacidades.
- Avaliar segurança.
- Avaliar estabilidade.
- Documentar limitações.

### Fase 5 — Roteamento multimodelo

- Implementar seleção manual.
- Implementar runtime preferencial por agente.
- Implementar seleção automática.
- Integrar métricas de desempenho.
- Habilitar colaboração multimodelo.

## 18. Decisões arquiteturais propostas

| Decisão | Direção |
|---|---|
| Arquitetura | Multimodelo e multi-runtime |
| Claude | Claude Agent SDK |
| OpenAI | Codex SDK / App Server |
| Google | Antigravity SDK |
| Alternativa Google | ADK e Gen AI SDK |
| Abstração | Agent Runtime Interface |
| Integração Antigravity | Worker Python |
| Comunicação interna | IPC estruturado |
| Orquestração | HUD Orchestrator |
| Permissões | HUD Permission Engine |
| Definição de agentes | HPS |
| Ferramentas | HUD Tool Gateway / MCP |
| Histórico | SQLite + artefatos |
| Distribuição | Modular e independente por runtime |

## 19. Conclusão

A inclusão do Antigravity amplia as possibilidades de execução multimodelo do HUD e reduz a dependência de um único ecossistema.

A arquitetura passa a considerar três motores especializados:

- Claude Agent SDK.
- OpenAI Codex.
- Google Antigravity SDK.

O Google ADK e o Gen AI SDK permanecem como alternativas para cenários de agentes próprios e execução nativa.

A decisão mais importante não é escolher um runtime único, mas desenvolver uma camada de abstração que permita utilizar diferentes motores sem fragmentar os agentes e o funcionamento do HUD.

O HUD continua sendo responsável por:

- Identidade dos agentes.
- Organização das tarefas.
- Contexto e memória.
- Workspaces.
- Ferramentas e integrações.
- Permissões.
- Orquestração.
- Histórico.
- Supervisão.

Os runtimes são responsáveis por executar as capacidades solicitadas.

> O HUD define quem trabalha, o que precisa ser feito e quais limites devem ser respeitados. O runtime fornece o ambiente de execução. O modelo fornece a capacidade de raciocínio. A arquitetura mantém tudo integrado e intercambiável.

---

**Referências oficiais para validação**

- Anthropic Agent SDK: https://docs.claude.com/en/api/agent-sdk/overview
- OpenAI Codex: https://developers.openai.com/codex/
- Google Antigravity: https://antigravity.google/
- Google AI for Developers: https://ai.google.dev/
- Google ADK: https://google.github.io/adk-docs/
- Gemini CLI: https://github.com/google-gemini/gemini-cli

**Observação:** funcionalidades, versões, disponibilidade e condições de distribuição devem ser verificadas nas documentações oficiais antes da implementação. A inclusão do Antigravity neste documento representa uma decisão de investigação e arquitetura, não a confirmação de que sua integração já foi implementada ou validada no HUD.
