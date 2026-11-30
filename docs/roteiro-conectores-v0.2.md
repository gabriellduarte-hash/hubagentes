# HUD --- Roteiro de implementação do Connectors Hub

**Versão:** 0.2\
**Data:** 30/11/2026\
**Escopo:** comportamento e autonomia dos agentes, operações persistentes,
coordenação multiagente, conectores, autenticação, ferramentas, permissões
e integração com runtimes.

------------------------------------------------------------------------

## 1. Objetivo

Criar uma camada central de conexões do HUD para que o usuário conecte
serviços externos uma única vez e disponibilize suas capacidades aos
agentes autorizados.

O Connectors Hub deve reduzir a fricção de configuração de ferramentas
--- por exemplo, pesquisa web, leitura de documentos e envio de e-mails
--- sem criar integrações isoladas para cada agente ou para cada
fornecedor de IA.

A conexão pertence ao HUD. Os agentes recebem acesso controlado às
operações disponibilizadas por ela.

## 2. Princípios arquiteturais

1.  **Conectar uma vez, compartilhar com controle:** uma conta conectada
    pode ser utilizada por vários agentes, conforme as permissões
    concedidas.
2.  **Separar conexão de autorização:** autenticar uma conta não
    significa liberar todas as operações para todos os agentes.
3.  **Manter o HUD como autoridade:** permissões, auditoria, políticas e
    acesso aos workspaces continuam sob controle do HUD.
4.  **Independência de runtime:** Claude Code, Codex, Gemini e runtimes
    nativos devem acessar as mesmas capacidades por meio de uma camada
    comum do HUD.
5.  **Abordagem híbrida:** usar MCP quando houver um servidor adequado;
    usar adaptadores de API/SDK quando oferecerem melhor controle;
    implementar integrações nativas para recursos internos.
6.  **Segurança por padrão:** credenciais nunca devem ser expostas ao
    modelo, a prompts, arquivos de configuração em texto ou logs.
7.  **Implementação incremental:** validar o ciclo completo com poucos
    conectores antes de ampliar o catálogo.

## 3. Conceitos que não devem ser confundidos

  -----------------------------------------------------------------------
  Conceito                Responsabilidade        Exemplo
  ----------------------- ----------------------- -----------------------
  App                     Serviço externo         Gmail, Slack, Notion

  Connector               Integração que          Google Workspace
                          autentica e comunica    Connector
                          com o serviço           

  Tool                    Operação executável     `search_emails`,
                          disponibilizada pelo    `send_email`
                          conector                

  Skill                   Procedimento que        Preparar e enviar um
                          orienta o uso de uma ou e-mail
                          mais tools              

  Agent                   Especialista que recebe Dot, Nix, Nova
                          objetivos e utiliza     
                          capacidades             

  Workflow                Sequência coordenada de Pesquisar, resumir e
                          etapas                  enviar relatório

  Package                 Unidade de distribuição Pacote `.hudpkg`
                          de componentes do HUD   
  -----------------------------------------------------------------------

O conector fornece capacidades técnicas. A skill define como
utilizá-las. O agente decide quando elas são relevantes dentro de seu
objetivo e de suas políticas.

## 4. Arquitetura proposta

### 4.1 Componentes

-   **Connectors Hub (interface):** área para descobrir, conectar e
    administrar integrações.
-   **Connector Manager:** instalação, configuração, atualização, estado
    e ciclo de vida dos conectores.
-   **Authentication Manager:** fluxos OAuth, API keys, tokens de acesso
    e renovação.
-   **Credential Manager:** armazenamento seguro de credenciais,
    inicialmente com Windows Credential Manager/DPAPI.
-   **MCP Client Manager:** conexão com servidores MCP locais via STDIO
    e remotos via Streamable HTTP.
-   **Integration Adapter Registry:** registro de adaptadores REST,
    GraphQL, SDK e integrações nativas.
-   **Tool Discovery:** descoberta de ferramentas e schemas expostos por
    conectores MCP ou adaptadores.
-   **Tool Registry:** catálogo interno de tools disponíveis no HUD.
-   **Tool Gateway:** ponto único pelo qual as chamadas de ferramentas
    são validadas, autorizadas, executadas e auditadas.
-   **Permission Engine:** políticas por conta, conector, agente,
    ferramenta e tipo de operação.
-   **Connection Health Monitor:** monitoramento de conexão, expiração,
    falhas e necessidade de reautenticação.
-   **Event integration:** publicação de eventos dos conectores para o
    Event Bus e para as Agent Operations.

### 4.2 Fluxo de uma conexão

1.  O usuário abre o Connectors Hub e escolhe um app.
2.  O HUD apresenta a finalidade do conector, as capacidades disponíveis
    e as permissões solicitadas.
3.  O usuário inicia a conexão.
4.  O Authentication Manager executa o fluxo oficial de OAuth ou
    solicita uma API key.
5.  As credenciais são armazenadas no cofre seguro do sistema
    operacional.
6.  O MCP Client ou Integration Adapter estabelece a conexão.
7.  O Tool Discovery identifica as operações e seus schemas.
8.  O HUD registra as ferramentas no Tool Registry.
9.  O usuário define quais agentes podem utilizar cada capacidade e
    quais ações exigem aprovação.
10. Os agentes autorizados passam a solicitar operações pelo Tool
    Gateway.

### 4.3 Fluxo de execução de uma ferramenta

1.  O agente identifica a necessidade de uma operação.
2.  O runtime encaminha a solicitação ao Tool Gateway do HUD.
3.  O Gateway valida a identidade do agente, a conexão selecionada, os
    argumentos e a política aplicável.
4.  Se necessário, o HUD solicita aprovação explícita ao usuário.
5.  O conector executa a operação usando a credencial armazenada --- sem
    entregar a credencial ao modelo.
6.  O resultado retorna ao agente como dado não confiável, sujeito a
    validação e tratamento.
7.  O HUD registra a execução e seu resultado na auditoria.

## 5. Modelo de autenticação e permissões

A autorização deve ser avaliada em camadas independentes:

  -----------------------------------------------------------------------
  Camada                              Pergunta respondida
  ----------------------------------- -----------------------------------
  Autenticação                        Qual conta foi conectada?

  Permissões do serviço               Quais recursos e operações a
                                      conta/OAuth scope permite?

  Permissões do HUD                   O usuário autorizou o HUD a
                                      utilizar essa capacidade?

  Permissões do agente                Este agente pode utilizar esta
                                      ferramenta e esta conta?

  Aprovação de execução               Esta operação específica exige
                                      confirmação antes de executar?
  -----------------------------------------------------------------------

Uma permissão concedida no HUD não amplia o acesso autorizado pelo
serviço externo. Da mesma forma, um OAuth scope amplo não significa que
todos os agentes receberão acesso amplo.

### 5.1 Categorias de operação

-   **Read:** consultar ou recuperar dados.
-   **Write:** criar ou alterar dados.
-   **External send:** enviar mensagens, e-mails ou publicar conteúdo
    para terceiros.
-   **Destructive:** excluir dados ou executar ações difíceis de
    reverter.

### 5.2 Política inicial sugerida

  -----------------------------------------------------------------------
  Operação                            Política inicial
  ----------------------------------- -----------------------------------
  Pesquisar ou ler dados              Permitir somente aos agentes
                                      autorizados

  Criar rascunho                      Permitir conforme a política do
                                      agente

  Enviar e-mail ou mensagem           Exigir aprovação do usuário

  Alterar ou publicar conteúdo        Exigir aprovação inicialmente

  Excluir dados                       Bloquear por padrão ou exigir
                                      aprovação explícita reforçada
  -----------------------------------------------------------------------

As políticas devem ser configuráveis. A conexão de uma conta não deve
conceder automaticamente acesso universal.

### 5.3 Diagnóstico de autorização

A interface deve informar claramente em que etapa ocorreu uma falha:

-   Conta desconectada ou sessão expirada.
-   Escopo OAuth ausente.
-   Permissão insuficiente no serviço externo.
-   Agente sem autorização no HUD.
-   Ferramenta bloqueada pela política.
-   Aprovação do usuário necessária.
-   Erro de execução no serviço externo.

Isso evita tratar todos os problemas como uma genérica "falha de
conexão".

## 6. Segurança e credenciais

-   Utilizar OAuth Authorization Code com PKCE quando suportado pelo
    provedor e adequado ao aplicativo desktop.
-   Utilizar redirect URI controlada pelo HUD e seguir os requisitos
    oficiais de cada provedor.
-   Armazenar tokens e API keys no cofre de credenciais do sistema
    operacional.
-   Implementar renovação segura de tokens e revogação ao desconectar
    uma conta.
-   Nunca inserir credenciais em prompts, contexto de agente, arquivos
    de configuração em texto ou logs.
-   Não reutilizar tokens de autenticação de providers de IA como
    credenciais de conectores.
-   Validar argumentos e schemas antes da execução.
-   Tratar conteúdo retornado por serviços e servidores MCP como dados
    não confiáveis: ele pode conter instruções maliciosas ou tentativas
    de prompt injection.
-   Isolar servidores MCP locais e ferramentas de terceiros conforme o
    risco e as permissões solicitadas.
-   Registrar auditoria com agente, conector, conta, ferramenta,
    horário, decisão de política e resultado --- sem registrar segredos.

**Atenção:** OAuth não elimina toda a configuração do provedor. Google
Workspace, por exemplo, pode exigir projeto no Google Cloud, APIs
habilitadas, configuração de consentimento, scopes específicos e,
dependendo do caso, revisão/verificação ou aprovação administrativa. O
HUD não deve prometer uma conexão "one-click" antes de cumprir esses
requisitos.

## 7. Estratégia de integração: MCP, API e integração nativa

O HUD deve suportar três caminhos complementares:

### MCP

Preferir quando o serviço oferece um servidor MCP oficial ou confiável e
as ferramentas expostas atendem ao caso de uso.

-   MCP local: STDIO.
-   MCP remoto: Streamable HTTP.
-   Descoberta dinâmica de ferramentas e schemas.
-   Mesmo servidor pode continuar sendo utilizado quando o usuário troca
    o provider de IA.

### API/SDK Adapters

Utilizar quando uma API oficial oferece controle mais preciso, melhor
cobertura, autenticação mais adequada ou maior estabilidade do que um
servidor MCP disponível.

### Native Integrations

Utilizar para recursos internos do HUD ou integrações que exigem
controle profundo sobre permissões, eventos, estado e execução.

A escolha deve ser feita por conector e capacidade, não por uma regra
que obrigue todo serviço a utilizar MCP.

## 8. Integração com agentes e runtimes

O usuário conecta uma conta no HUD, e não diretamente em cada agente ou
modelo.

-   O Connector Manager mantém a conexão e suas credenciais.
-   O Permission Engine define quais agentes podem utilizar cada
    ferramenta.
-   O Tool Gateway é o ponto de controle de todas as chamadas.
-   Os runtimes nativos e externos recebem ferramentas por adaptadores
    compatíveis com suas interfaces.
-   Claude Code, Codex e Gemini não devem manter cópias independentes
    das conexões do HUD quando a operação puder ser mediada pelo
    Gateway.
-   A troca de runtime não deve exigir reconectar os apps.

O runtime externo pode possuir seu próprio ciclo interno de execução,
mas não deve contornar as políticas globais do HUD. O desenho de
integração precisa garantir que chamadas a ferramentas controladas pelo
HUD passem pelo Gateway.

## 9. Connectors Hub, Connections e Explore

Separar descoberta de extensões da administração das conexões já
estabelecidas.

### Connectors Hub / Connections

Área operacional para: - Ver contas conectadas. - Conectar ou
desconectar serviços. - Renovar autenticação. - Consultar estado e saúde
da conexão. - Revisar scopes e permissões. - Administrar quais agentes
podem usar cada ferramenta. - Consultar histórico e auditoria.

### Explore

Área de descoberta e instalação de extensões, organizada por categorias:

-   **Apps:** conectores e integrações com serviços externos.
-   **Agents:** novos agentes especialistas.
-   **Skills:** habilidades reutilizáveis.
-   **Workflows:** automações e processos reutilizáveis.

A instalação e distribuição de componentes continuam sob
responsabilidade do Package Manager/HPS. O Connectors Hub não deve se
transformar no gerenciador de todos os tipos de pacote.

## 10. Conectores iniciais

Ordem sugerida para validação:

  ------------------------------------------------------------------------
                         Ordem Conector              Primeiro caso de uso
  ---------------------------- --------------------- ---------------------
                             1 Google Workspace ---  Pesquisar e ler
                               Gmail                 e-mails; criar
                                                     rascunhos; envio com
                                                     aprovação

                             2 Tavily                Pesquisa web e
                                                     extração de conteúdo

                             3 Google Drive          Pesquisar e recuperar
                                                     arquivos

                             4 Google Sheets         Ler e atualizar
                                                     planilhas autorizadas

                             5 Slack                 Pesquisar mensagens e
                                                     interagir em canais
                                                     autorizados

                             6 Notion                Pesquisar, ler e
                                                     criar/atualizar
                                                     conteúdo
  ------------------------------------------------------------------------

A expansão para Calendar, Docs e outros serviços Google pode ocorrer
depois que o fluxo básico estiver estável.

### Observações por serviço

-   **Google Workspace:** há servidores MCP oficiais para diferentes
    serviços, mas a configuração de projeto, APIs e OAuth ainda pode
    exigir etapas do usuário ou do administrador.
-   **Tavily:** o caminho MCP documentado utiliza API key/autorização
    por header. Não presumir OAuth sem suporte oficial confirmado.
-   **Slack:** avaliar o servidor MCP remoto oficial e as políticas de
    aprovação do workspace.
-   **Notion:** avaliar o servidor MCP oficial e as permissões de
    leitura/escrita disponibilizadas pela conexão.

A disponibilidade de um servidor MCP não garante, por si só, que o
conector esteja pronto para uso sem configuração adicional.

## 11. Roadmap de implementação

### Fase 1 --- Fundação do Connectors Hub

-   [ ] Definir contratos e schemas de Connector, Connection, Tool e
    Credential Reference.
-   [ ] Implementar Connector Manager.
-   [ ] Implementar Authentication Manager.
-   [ ] Integrar Credential Manager ao cofre do Windows.
-   [ ] Implementar estados de conexão: não conectado, conectando,
    ativo, precisa reautenticar, erro e desconectado.
-   [ ] Implementar desconexão e revogação de credenciais.
-   [ ] Criar a interface inicial de Connections.

**Critério de conclusão:** o usuário consegue conectar, consultar o
estado e desconectar uma conta com credenciais armazenadas de forma
segura.

### Fase 2 --- MCP e descoberta de ferramentas

-   [ ] Implementar MCP Client para STDIO.
-   [ ] Implementar MCP Client para Streamable HTTP.
-   [ ] Implementar descoberta de ferramentas e schemas.
-   [ ] Criar Tool Registry.
-   [ ] Validar schemas e argumentos.
-   [ ] Implementar monitoramento básico de saúde e reconexão.
-   [ ] Tratar resultados externos como dados não confiáveis.

**Critério de conclusão:** o HUD conecta um servidor MCP, descobre suas
ferramentas e as registra sem configuração manual individual de cada
operação.

### Fase 3 --- Tool Gateway e permissões

-   [ ] Implementar Tool Gateway como ponto único de execução.
-   [ ] Integrar Permission Engine.
-   [ ] Criar permissões por conexão, agente, ferramenta e categoria de
    operação.
-   [ ] Implementar fluxo de aprovação para ações sensíveis.
-   [ ] Criar trilha de auditoria.
-   [ ] Exibir diagnósticos que diferenciem falha de autenticação,
    scope, permissão e execução.

**Critério de conclusão:** uma ferramenta só executa quando a conta, o
serviço, o HUD, o agente e a política de aprovação permitem a operação.

### Fase 4 --- Primeiro conector completo: Gmail

-   [ ] Implementar fluxo oficial de autenticação Google.
-   [ ] Solicitar apenas os scopes necessários ao primeiro caso de uso.
-   [ ] Implementar pesquisa e leitura de e-mails.
-   [ ] Implementar criação de rascunhos.
-   [ ] Implementar envio com aprovação explícita.
-   [ ] Testar expiração, renovação e revogação.
-   [ ] Disponibilizar as tools para mais de um agente autorizado.

**Critério de conclusão:** Dot e outro agente autorizado conseguem
utilizar a mesma conexão Gmail, respeitando permissões e aprovações.

### Fase 5 --- Pesquisa web e arquivos

-   [ ] Implementar Tavily.
-   [ ] Guardar a API key no Credential Manager.
-   [ ] Disponibilizar pesquisa e extração via Tool Gateway.
-   [ ] Implementar Google Drive.
-   [ ] Implementar Google Sheets.
-   [ ] Avaliar quais operações devem usar MCP e quais devem usar
    adaptadores de API.

**Critério de conclusão:** agentes autorizados conseguem pesquisar a web
e consultar arquivos/planilhas sem manter integrações próprias.

### Fase 6 --- Slack e Notion

-   [ ] Implementar conexão Slack.
-   [ ] Implementar pesquisa de mensagens e operações de escrita
    selecionadas.
-   [ ] Implementar conexão Notion.
-   [ ] Implementar pesquisa, leitura e escrita conforme permissões.
-   [ ] Testar permissões por workspace, usuário e agente.

**Critério de conclusão:** os conectores funcionam pela mesma
infraestrutura, sem lógica especial de autorização espalhada pelos
agentes.

### Fase 7 --- Integração ampla com runtimes

-   [ ] Definir o contrato de exposição de tools aos runtimes.
-   [ ] Criar adaptadores para runtimes nativos.
-   [ ] Criar adaptadores para runtimes externos suportados.
-   [ ] Garantir que chamadas mediadas pelo HUD passem pelo Tool
    Gateway.
-   [ ] Testar troca de provider/runtime sem reconectar serviços.
-   [ ] Unificar eventos, erros, cancelamento e auditoria.

**Critério de conclusão:** diferentes runtimes utilizam as mesmas
conexões e políticas do HUD.

### Fase 8 --- Explore e ecossistema

-   [ ] Criar a área Explore.
-   [ ] Separar Apps, Agents, Skills e Workflows.
-   [ ] Integrar descoberta e instalação ao Package Manager/HPS.
-   [ ] Definir metadados, compatibilidade, permissões declaradas e
    dependências.
-   [ ] Permitir conectores de terceiros com revisão de segurança.
-   [ ] Planejar catálogo remoto como evolução futura, sem torná-lo
    dependência do funcionamento local.

**Critério de conclusão:** o usuário consegue descobrir e instalar
extensões sem misturar o ciclo de vida dos pacotes com o gerenciamento
das contas conectadas.

### Fase 9 --- Eventos e operações proativas

-   [ ] Definir como conectores publicam eventos no Event Bus.
-   [ ] Integrar webhooks quando o serviço oferecer suporte.
-   [ ] Definir alternativas de polling com frequência e custo
    controlados quando webhooks não existirem.
-   [ ] Permitir que Agent Operations associem eventos a objetivos e
    rotinas.
-   [ ] Aplicar filtros determinísticos antes de acionar modelos.
-   [ ] Respeitar as permissões e políticas de autonomia do agente.

**Critério de conclusão:** eventos externos podem iniciar tarefas
relevantes sem exigir que um LLM fique consultando continuamente os
serviços.

## 12. Testes de aceitação transversais

Antes de considerar a infraestrutura pronta, validar:

-   [ ] Uma conexão pode ser compartilhada por dois ou mais agentes
    autorizados.
-   [ ] Um agente sem permissão não consegue executar a ferramenta.
-   [ ] Um runtime externo não consegue contornar o Tool Gateway nas
    ferramentas mediadas pelo HUD.
-   [ ] Uma ação que exige aprovação não é executada antes da
    confirmação.
-   [ ] Tokens expirados geram diagnóstico e fluxo de reautenticação.
-   [ ] Desconectar uma conta revoga ou invalida o acesso armazenado
    conforme o mecanismo do serviço.
-   [ ] Trocar o provider/runtime não exige reconectar o app.
-   [ ] Os logs não contêm tokens, API keys ou outros segredos.
-   [ ] Respostas de ferramentas externas não são tratadas como
    instruções confiáveis.
-   [ ] Falhas de rede, rate limits e indisponibilidade do serviço são
    comunicados de forma compreensível.
-   [ ] A auditoria permite identificar qual agente executou qual
    operação, em qual conta e sob qual política.

## 13. Decisões em aberto

As decisões abaixo precisam ser fechadas durante o desenho técnico, sem
bloquear a construção da fundação:

1.  **OAuth do aplicativo:** começar com credenciais OAuth próprias do
    HUD ou exigir configuração de projeto pelo usuário nos primeiros
    conectores?
2.  **MCP remoto:** quais servidores serão conectados diretamente e
    quais serão encapsulados por adaptadores próprios?
3.  **Compartilhamento de conta:** permitir múltiplas contas do mesmo
    serviço desde a primeira versão?
4.  **Políticas padrão:** quais ferramentas serão somente leitura, quais
    exigirão aprovação e quais ficarão bloqueadas?
5.  **Exposição aos runtimes:** usar MCP como interface comum do Tool
    Gateway, adaptadores específicos por runtime ou uma combinação dos
    dois?
6.  **Eventos:** quais conectores iniciais oferecem webhooks confiáveis
    e quais exigirão polling?
7.  **Distribuição:** como revisar, assinar e atualizar conectores de
    terceiros antes de permitir sua instalação?

## 14. Prioridade recomendada

A prioridade não deve ser conectar muitos serviços rapidamente. O
primeiro objetivo é provar um ciclo completo e seguro:

**Conectar uma conta → descobrir ferramentas → conceder acesso a agentes
→ executar pelo Gateway → aprovar ações sensíveis → auditar → revogar a
conexão.**

Gmail é um bom primeiro teste porque exercita leitura, escrita, envio
externo, scopes OAuth e aprovação. Tavily pode ser o segundo conector
por ter um escopo mais delimitado e validar o uso de API key/MCP.

Depois que esse ciclo estiver sólido, Slack, Notion e os demais serviços
passam a ser principalmente novos adaptadores, e não novas arquiteturas
de integração.


---

## 15. Definição do comportamento dos agentes

O HUD deve operar como uma plataforma de operações autônomas multiagente, e não apenas como uma interface de chat com personagens especializados.

Os agentes são entidades especializadas e orientadas a objetivos. Eles podem receber solicitações do usuário, acompanhar responsabilidades persistentes, reagir a eventos, planejar tarefas, utilizar ferramentas, colaborar com outros agentes e verificar os resultados de suas ações — sempre dentro das políticas do HUD.

A conversa é uma das interfaces de interação, mas não define o ciclo de vida do agente.

### 15.1 Agentes, assistentes e bots

Para fins de arquitetura do HUD, adotar as seguintes definições operacionais:

| Tipo | Comportamento | Papel no HUD |
|---|---|---|
| Bot | Executa uma operação delimitada, normalmente acionada por um evento ou comando | Automação pontual ou ferramenta especializada |
| Assistente | Mantém interação contextual com o usuário e ajuda a formular ou encaminhar solicitações | Interface conversacional |
| Agente | Persegue objetivos, avalia contexto, escolhe ações, utiliza ferramentas e acompanha resultados | Unidade especializada de trabalho e operação |

Essas categorias podem coexistir. Um agente pode oferecer uma interface de assistente e acionar bots ou rotinas determinísticas, mas não deve ser reduzido a um chatbot reativo.

### 15.2 Identidade e contrato de comportamento

Cada agente deve possuir uma definição estruturada, distribuída entre sua identidade, instruções, capacidades e políticas.

A definição deve especificar:

- **Identidade:** nome, propósito, especialidade e posicionamento.
- **Objetivos:** tipos de resultados pelos quais o agente é responsável.
- **Responsabilidades persistentes:** projetos, áreas ou condições que pode acompanhar ao longo do tempo.
- **Competências:** skills, ferramentas e tipos de tarefa que sabe executar.
- **Limites:** atividades fora de sua especialidade, operações proibidas e situações que exigem encaminhamento.
- **Critérios de qualidade:** como avaliar se o trabalho foi concluído corretamente.
- **Critérios de escalonamento:** quando pedir ajuda, delegar, consultar outro agente ou solicitar decisão humana.
- **Política de autonomia:** quais iniciativas pode tomar sem uma solicitação imediata.
- **Política de comunicação:** quando notificar o usuário, como apresentar resultados e como relatar bloqueios.

As instruções do agente descrevem seu comportamento esperado, mas não substituem as políticas executáveis do HUD. Permissões e limites de execução devem ser impostos pelo Permission Engine e pelos demais componentes de controle.

### 15.3 Agentes principais do HUD

Os oito agentes principais devem manter especialidades distintas e colaborar por meio do Orchestrator.

| Agente | Especialidade | Responsabilidade central |
|---|---|---|
| **Dot** | Assistência geral e encaminhamento | Receber demandas, esclarecer objetivos quando necessário, identificar o agente ou fluxo adequado e acompanhar a experiência do usuário |
| **Nix** | Pesquisa e navegação | Pesquisar na web e em fontes conectadas, coletar evidências, comparar informações e apresentar fontes e incertezas |
| **Byte** | Dados e análises | Trabalhar com planilhas, bases de dados, estatística, consultas, transformações e interpretação analítica |
| **Patch** | Engenharia de software | Inspecionar projetos, programar, editar múltiplos arquivos, depurar, testar, refatorar e trabalhar com ferramentas de desenvolvimento |
| **Glitch** | Criação e produção de conteúdo | Produzir, adaptar e organizar conteúdos em formatos e canais adequados |
| **Nova** | Planejamento e estratégia | Estruturar objetivos, avaliar alternativas, elaborar planos, priorizar iniciativas e acompanhar indicadores |
| **Hex** | Revisão e qualidade | Revisar entregáveis, verificar consistência, validar critérios, identificar riscos e apontar problemas |
| **Quark** | Investigação e diagnóstico técnico | Investigar falhas, analisar causas, diagnosticar comportamentos e propor soluções técnicas |

A especialidade define a responsabilidade principal, não uma prisão funcional. Um agente pode executar uma tarefa adjacente quando possuir capacidade e autorização, mas deve encaminhar trabalhos especializados quando isso melhorar a qualidade ou reduzir o risco.

### 15.4 Ciclo operacional do agente

O comportamento de um agente deve seguir um ciclo controlado:

1. **Perceber:** receber uma solicitação, evento, atualização de estado ou acionamento de uma rotina.
2. **Interpretar:** compreender o objetivo, o contexto disponível, as restrições e o resultado esperado.
3. **Avaliar:** verificar se a demanda pertence à sua especialidade e se possui as capacidades necessárias.
4. **Planejar:** definir ações, etapas, ferramentas, critérios de sucesso e possíveis dependências.
5. **Autorizar:** solicitar ao HUD a execução das capacidades necessárias; o agente não concede permissões a si próprio.
6. **Executar:** utilizar tools, skills, workflows e runtimes autorizados.
7. **Verificar:** conferir resultados, executar validações e identificar falhas ou lacunas.
8. **Adaptar:** corrigir a estratégia, repetir uma etapa dentro dos limites ou pedir colaboração.
9. **Registrar:** atualizar o estado estruturado da tarefa ou operação, sem depender de manter toda a conversa como memória.
10. **Comunicar ou aguardar:** apresentar o resultado, solicitar decisão humana quando necessário ou permanecer aguardando novos eventos.

O agente não deve declarar uma tarefa concluída apenas porque uma ferramenta retornou sucesso. Deve verificar se o resultado atende ao objetivo e aos critérios de qualidade definidos.

### 15.5 Task, Objective, Operation, Routine e Event

O HUD deve distinguir uma tarefa pontual de uma responsabilidade contínua.

| Entidade | Definição | Exemplo |
|---|---|---|
| **Task** | Unidade de execução delimitada, com início, estado e resultado | Corrigir um bug específico |
| **Objective** | Resultado que se deseja alcançar | Manter um projeto estável |
| **Operation** | Responsabilidade persistente que acompanha um objetivo e pode gerar várias tarefas | Acompanhar a saúde de um projeto |
| **Routine** | Verificação ou atividade recorrente, acionada por agenda ou condição | Executar testes toda manhã |
| **Event** | Mudança observada que pode disparar uma avaliação ou ação | Novo commit, e-mail recebido ou falha em teste |

Uma Operation não é uma conversa permanente nem um processo que precisa manter um modelo ativo. Ela mantém estado estruturado, regras, gatilhos, histórico operacional e vínculo com um agente responsável.

### 15.6 Agent Operations

Adicionar o conceito de **Agent Operations** para permitir que agentes mantenham responsabilidades entre tarefas.

Cada operação deve registrar, no mínimo:

- Identificador e nome.
- Agente responsável e eventuais colaboradores.
- Objetivo e escopo.
- Recursos, projetos ou conexões acompanhados.
- Estado atual e última avaliação.
- Gatilhos e rotinas associados.
- Políticas de autonomia e permissões aplicáveis.
- Condições de sucesso, pausa, encerramento e escalonamento.
- Orçamento de execução, limites de tentativas e timeouts.
- Histórico de eventos, tarefas geradas e resultados relevantes.

O Agent Operations Manager administra essas operações. O Event Bus, Scheduler, Trigger Engine, Orchestrator e Workflow Engine devem ser reaproveitados como infraestrutura, evitando criar mecanismos duplicados.

#### Exemplo: Patch acompanhando um projeto

1. O usuário cria uma operação para acompanhar a estabilidade de um projeto.
2. Patch fica associado à operação como agente responsável.
3. Um evento de commit ou atualização do repositório é recebido.
4. Regras determinísticas iniciam testes e verificações configuradas.
5. Se todos os critérios forem atendidos, o estado da operação é atualizado sem acionar um LLM.
6. Se houver falha, o sistema reúne logs e contexto relevante e aciona Patch para investigar.
7. Patch identifica a causa provável e propõe ou prepara uma correção, respeitando as permissões concedidas.
8. O runtime executa os testes novamente.
9. O HUD registra o resultado e notifica o usuário quando houver conclusão relevante, risco ou necessidade de decisão.
10. A operação permanece ativa e aguarda o próximo evento.

### 15.7 Níveis de autonomia

A autonomia deve ser configurável por agente e, quando necessário, por operação.

| Nível | Nome | Comportamento permitido |
|---:|---|---|
| 1 | **Reativo** | Só executa quando recebe uma solicitação direta do usuário ou do Orchestrator |
| 2 | **Assistido** | Pode identificar oportunidades, analisar situações e recomendar ações, mas não inicia execução autônoma |
| 3 | **Coordenado** | Pode iniciar tarefas, chamar ferramentas e delegar dentro de responsabilidades e políticas previamente autorizadas |
| 4 | **Autônomo** | Acompanha objetivos persistentes e toma decisões operacionais dentro de limites, orçamento e permissões definidos |

Autonomia não deve ser implementada apenas por instruções em prompt. O nível efetivo precisa ser aplicado pelo Policy Engine, Permission Engine, Scheduler, Orchestrator e Workflow Engine.

Mesmo no nível autônomo, ações sensíveis podem continuar exigindo aprovação. Autonomia não equivale a acesso irrestrito ao computador, às contas ou aos dados do usuário.

### 15.8 Autonomia do agente e autonomia do sistema

São dimensões diferentes e complementares:

- **Autonomia do agente:** interpretar objetivos, avaliar situações, planejar, escolher ferramentas, adaptar estratégias e solicitar colaboração.
- **Autonomia do sistema:** detectar eventos, iniciar rotinas, administrar recursos, aplicar políticas, controlar concorrência, interromper execuções e recuperar falhas.

O sistema deve conseguir executar verificações e automações determinísticas sem ativar um modelo. O agente deve ser acionado quando houver necessidade real de interpretação, julgamento ou planejamento.

### 15.9 Orquestração e colaboração multiagente

Adotar orquestração híbrida, hierárquica e orientada a eventos.

**Responsabilidades:**

- **Orchestrator:** decide quais agentes participam, distribui responsabilidades e acompanha o resultado global.
- **Workflow Engine:** controla sequência, dependências, condições, paralelismo e execução das etapas.
- **Agente responsável:** conduz a tarefa dentro de sua especialidade e responde pelo resultado delegado.
- **Agentes colaboradores:** fornecem contribuições especializadas, executam subtarefas ou revisam resultados.
- **Permission Engine:** valida se a ação solicitada é permitida.
- **Runtime Manager:** encaminha a execução para o runtime adequado.

Três modalidades devem ser suportadas:

1. **Orquestração centralizada:** o Orchestrator seleciona os agentes e acompanha a execução.
2. **Workflows definidos:** o processo possui etapas, dependências, condições e possíveis paralelismos previamente estruturados.
3. **Colaboração dinâmica:** um agente pode solicitar consulta, revisão ou delegação a outro agente, desde que respeite os limites e a política global.

O Orchestrator permanece responsável pela coordenação global. Um runtime externo pode coordenar subtarefas internas, mas não deve se tornar um segundo orquestrador concorrente do HUD.

#### Delegação versus consulta

- **Delegação:** transfere uma parte delimitada do trabalho para outro agente, com objetivo, contexto necessário, resultado esperado e responsabilidade definidos.
- **Consulta:** solicita uma contribuição pontual, opinião técnica ou validação, sem transferir a responsabilidade principal pela tarefa.

Toda delegação deve ter escopo, responsável, critério de conclusão e retorno esperado. O agente principal integra os resultados e continua responsável pelo objetivo que recebeu.

#### Limites operacionais iniciais

Usar os seguintes valores como perfil inicial de teste, ajustáveis após observar resultados:

- Profundidade máxima de delegação: 3 níveis.
- Agentes simultâneos por tarefa: até 4.
- Agente responsável principal: um por tarefa.
- Tentativas adicionais para falhas recuperáveis: até 2.
- Timeout por etapa e por tarefa.
- Orçamento de tokens/custo por tarefa.
- Condição explícita de parada.
- Política de aprovação por categoria de ação.

### 15.10 Contexto e memória dos agentes

Não compartilhar automaticamente conversas completas entre agentes. O contexto deve ser preparado conforme a necessidade da tarefa.

Separar:

- **Contexto da tarefa:** objetivo, instruções, arquivos, dados e decisões relevantes para a execução atual.
- **Estado da operação:** progresso, eventos, indicadores, decisões e condições persistentes.
- **Memória do agente:** informações duradouras e úteis para sua especialidade, com origem e relevância identificáveis.
- **Histórico de execução:** eventos, chamadas de ferramentas, resultados, erros e aprovações.
- **Contexto compartilhado:** subconjunto de informações explicitamente disponibilizado a agentes colaboradores.

O Context Manager deve montar o contexto sob demanda. O Memory Manager deve administrar memória estruturada e persistente. O histórico conversacional pode ser uma fonte de informação, mas não deve ser a única forma de manter o estado operacional.

### 15.11 Uso eficiente de modelos e tokens

Agentes não precisam manter um LLM ativo continuamente.

Adotar uma arquitetura em camadas:

1. **Automação determinística:** horários, eventos de arquivos, conclusão de processos, limites e execução de testes.
2. **Regras locais:** filtros, deduplicação, classificação simples, condições e agrupamento.
3. **Avaliação com LLM:** interpretação de situações ambíguas, diagnóstico, priorização e seleção de ações.
4. **Execução inteligente:** planejamento e uso de ferramentas quando a situação exigir intervenção do agente.

Antes de chamar um modelo, o sistema deve verificar se uma regra ou rotina determinística já resolve o caso.

Mecanismos de eficiência:

- Contexto sob demanda, com resumos e referências em vez de carregar todo o histórico.
- Skills carregadas apenas quando necessárias.
- Roteamento por capacidade, complexidade, latência e custo.
- Cache de resultados e deduplicação de eventos.
- Limites de delegação e concorrência.
- Orçamentos de tokens e custos.
- Retry apenas para falhas recuperáveis.
- Condições de parada e prevenção de ciclos de delegação.
- Registro de decisões e resultados em estado estruturado.

### 15.12 Comportamento proativo e notificações

A proatividade deve ser orientada a eventos e responsabilidades, não a verificações contínuas sem propósito.

O fluxo recomendado é:

1. Um evento é recebido pelo Event Bus.
2. O Trigger Engine verifica se existe alguma operação ou rotina associada.
3. Regras locais filtram eventos irrelevantes, duplicados ou fora das condições.
4. O Context Manager reúne somente os dados necessários.
5. Quando houver ambiguidade ou necessidade de decisão, o Orchestrator aciona o agente adequado.
6. O agente avalia a situação e propõe ou executa uma ação conforme sua autonomia.
7. O Permission Engine valida a ação e solicita aprovação quando necessário.
8. O Workflow Engine executa as etapas autorizadas.
9. O resultado é verificado, registrado e associado à operação.
10. O HUD notifica o usuário apenas quando houver informação relevante, conclusão, risco ou decisão pendente.

As notificações devem ser configuráveis por operação e por tipo de evento. Evitar notificações excessivas de eventos rotineiros que não exigem atenção.

### 15.13 Métricas para avaliar agentes e operações

Acompanhar, no mínimo:

- **Task Completion Rate:** proporção de tarefas concluídas com sucesso.
- **Agent Success Rate:** taxa de sucesso por agente e especialidade.
- **Average Execution Time:** duração média das execuções.
- **Delegation Efficiency:** benefício obtido com delegação em relação ao custo adicional.
- **Token/Cost per Task:** consumo por tarefa e operação.
- **Rework Rate:** frequência de retrabalho ou correções posteriores.
- **Tool Success Rate:** taxa de sucesso das ferramentas utilizadas.
- **Context Utilization:** relação entre contexto fornecido e informação efetivamente útil.
- **Approval Rate:** proporção de ações que exigiram aprovação e foram autorizadas.
- **Proactive Signal Quality:** proporção de alertas ou iniciativas proativas considerados relevantes.

As métricas devem ajudar a ajustar políticas, modelos, skills e workflows, e não incentivar autonomia indiscriminada.

## 16. Integração entre Agent Operations e Connectors Hub

Os conectores são também fontes potenciais de eventos e não apenas ferramentas acionadas sob demanda.

Exemplos:

- Gmail pode fornecer eventos de novas mensagens, quando suportado pela integração e pelas permissões concedidas.
- Slack pode sinalizar novas mensagens ou eventos de canais autorizados.
- Notion pode fornecer eventos de alterações quando a API e a integração suportarem webhooks.
- GitHub ou ferramentas de desenvolvimento podem informar commits, pull requests e mudanças de estado.
- Tavily pode ser utilizado sob demanda por operações de pesquisa, mas não deve ser tratado automaticamente como uma fonte de eventos contínuos.

A integração deve seguir este fluxo:

1. O Connector recebe ou consulta o evento.
2. O evento é normalizado e publicado no Event Bus.
3. O Trigger Engine identifica as Agent Operations interessadas.
4. Regras locais decidem se o evento merece processamento adicional.
5. O agente é acionado apenas quando for necessário interpretar ou agir.
6. Qualquer operação sobre o serviço externo passa novamente pelo Tool Gateway e pelo Permission Engine.
7. O resultado atualiza a operação e pode gerar uma notificação.

Webhooks devem ser preferidos quando forem confiáveis e disponíveis. Quando não houver suporte, utilizar polling controlado, com frequência, limites e custos definidos. Não manter agentes consultando continuamente serviços externos sem necessidade.

## 17. Roadmap integrado: comportamento dos agentes e conectores

A evolução dos agentes deve acompanhar a infraestrutura de conectores. Não adianta disponibilizar muitas ferramentas se os agentes não possuem um ciclo de responsabilidade, autorização e verificação consistente.

### Fase A — Contrato e comportamento dos agentes
- [ ] Definir o schema de Agent Definition no HPS.
- [ ] Padronizar identidade, objetivos, responsabilidades, competências, limites e critérios de qualidade.
- [ ] Formalizar os perfis dos oito agentes principais.
- [ ] Definir níveis de autonomia e políticas aplicáveis.
- [ ] Separar instruções de agente das permissões executáveis do HUD.
- [ ] Definir o ciclo operacional padrão do agente.

**Critério de conclusão:** todos os agentes possuem contrato comportamental consistente e limites verificáveis pelo sistema.

### Fase B — Orquestração e colaboração
- [ ] Consolidar o Orchestrator como coordenador global.
- [ ] Formalizar o contrato de delegação e consulta.
- [ ] Implementar limites de profundidade, concorrência, tentativas e orçamento.
- [ ] Definir responsabilidade principal e integração de resultados.
- [ ] Implementar fallback e condições de parada.
- [ ] Registrar eventos e métricas de execução.

**Critério de conclusão:** agentes conseguem colaborar sem perder rastreabilidade, controle de execução ou responsabilidade pelo resultado.

### Fase C — Agent Operations e eventos
- [ ] Implementar Agent Operations Manager.
- [ ] Definir entidades Task, Objective, Operation, Routine e Event.
- [ ] Integrar Event Bus, Scheduler e Trigger Engine.
- [ ] Persistir o estado das operações no SQLite.
- [ ] Permitir iniciar, pausar, retomar e encerrar operações.
- [ ] Implementar regras determinísticas antes de acionar LLMs.

**Critério de conclusão:** um agente pode acompanhar uma responsabilidade persistente e gerar tarefas quando condições configuradas forem atendidas.

### Fase D — Políticas, contexto e memória
- [ ] Implementar ou consolidar Policy Engine.
- [ ] Definir regras por agente, operação, ferramenta e nível de autonomia.
- [ ] Implementar Context Manager.
- [ ] Implementar Memory Manager.
- [ ] Separar memória, estado operacional e histórico de conversas.
- [ ] Criar controles de retenção, revisão e descarte de contexto.

**Critério de conclusão:** agentes recebem apenas o contexto necessário e não conseguem ultrapassar seus limites por meio de instruções ou delegação.

### Fase E — Fundação dos conectores
- [ ] Implementar Connector Manager e Authentication Manager.
- [ ] Integrar Credential Manager ao cofre do Windows.
- [ ] Implementar MCP Client para STDIO e Streamable HTTP.
- [ ] Implementar Tool Discovery e Tool Registry.
- [ ] Implementar Tool Gateway e auditoria.
- [ ] Integrar o Permission Engine às chamadas de ferramentas.

**Critério de conclusão:** ferramentas externas são descobertas, autorizadas e executadas por uma infraestrutura central.

### Fase F — Primeiro conector e primeiro caso proativo
- [ ] Conectar Gmail com scopes mínimos.
- [ ] Disponibilizar pesquisa/leitura e criação de rascunhos.
- [ ] Exigir aprovação para envio de e-mails.
- [ ] Compartilhar a conexão entre agentes autorizados.
- [ ] Criar uma Agent Operation demonstrativa acionada por evento ou rotina.
- [ ] Validar que o sistema usa regras locais antes de acionar um LLM.

**Critério de conclusão:** um agente utiliza uma conexão compartilhada, executa ações autorizadas, respeita aprovações e pode participar de uma operação persistente.

### Fase G — Expansão e integração de runtimes
- [ ] Adicionar Tavily, Drive e Sheets.
- [ ] Adicionar Slack e Notion.
- [ ] Integrar eventos e webhooks quando disponíveis.
- [ ] Criar adaptadores de ferramentas para runtimes externos.
- [ ] Garantir que todos respeitem o Tool Gateway.
- [ ] Validar troca de provider/runtime sem reconectar serviços.

**Critério de conclusão:** os agentes mantêm comportamento, conexões e políticas consistentes independentemente do runtime escolhido.

### Fase H — Explore e ecossistema
- [ ] Criar Explore para Apps, Agents, Skills e Workflows.
- [ ] Integrar a instalação ao Package Manager/HPS.
- [ ] Definir revisão de segurança e compatibilidade de extensões.
- [ ] Planejar catálogo remoto como evolução opcional.

**Critério de conclusão:** o usuário pode expandir o HUD sem acoplar extensões ao núcleo ou comprometer o modelo de permissões.

## 18. Primeiro cenário integrado recomendado

O primeiro cenário de ponta a ponta deve combinar comportamento de agente, operação persistente e conector externo:

**Dot recebe o objetivo → Nova estrutura a operação → usuário conecta Gmail → Permission Engine define o acesso → Nix pesquisa informações quando necessário → Dot ou Glitch prepara um resumo → Gmail cria um rascunho → usuário aprova o envio → HUD registra a execução.**

Esse cenário valida:

- Encaminhamento entre agentes.
- Definição de um objetivo e uma operação.
- Uso compartilhado de conexão.
- Ferramentas descobertas pelo conector.
- Permissões por agente e por operação.
- Aprovação humana para envio externo.
- Auditoria e persistência de estado.

Em paralelo, o cenário de Patch acompanhando um repositório deve validar o lado proativo e técnico: evento de commit, execução determinística de testes, diagnóstico com LLM apenas quando necessário, correção dentro das permissões e verificação posterior.

## 19. Diretriz final

O HUD deve combinar três capacidades que precisam permanecer distintas, mas integradas:

1. **Agentes orientados a objetivos:** especialistas que interpretam, planejam, executam, colaboram e acompanham responsabilidades.
2. **Infraestrutura de operações:** eventos, rotinas, políticas, contexto, memória, orquestração e execução controlada.
3. **Ecossistema de capacidades:** conectores, ferramentas, skills, workflows e runtimes.

O Connectors Hub amplia o que os agentes podem fazer. Agent Operations define o que eles acompanham e quando devem agir. O Orchestrator e os mecanismos de política determinam como a colaboração e a execução permanecem coordenadas, seguras e eficientes.

A implementação deve evoluir em conjunto, mas sem tentar construir autonomia irrestrita ou integrar dezenas de serviços de uma só vez. O primeiro marco é provar um ciclo pequeno, completo, observável e seguro.
