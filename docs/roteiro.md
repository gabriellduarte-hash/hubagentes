# Roteiro

O que já foi feito e o que vem, na ordem. As decisões por trás de cada etapa estão em
[`decisoes.md`](decisoes.md).

Desde 2026-11-25, a base do produto é a arquitetura v0.2
([`arquitetura-v0.2.md`](arquitetura-v0.2.md)): um app local de agentes que usam ferramentas.
Ela é aplicada sobre o que já existe; o que foi adotado, adiado ou trocado está em D20 a D24.

## Feito

| Quando | Etapa | Decisões |
|---|---|---|
| 2026-11-22 | Núcleo: esquemas, 8 cargos em YAML, montador de instruções, execução com aprovação | D02, D03, D04 |
| 2026-11-22 | Painel visual (canvas de blocos, caderno da empresa, inspetor) | D02 |
| 2026-11-22 | Tarefas como conversas agendadas, página inicial | D05 |
| 2026-11-23 | Hub local: MCP (stdio e HTTP), armazém, sincronia ao vivo, agendador | D01, D06, D16 |
| 2026-11-23 | Resultados como arquivos (.xlsx, .docx, .eml, .csv) | D07 |
| 2026-11-23 | Equipe fixa de personagens em SVG, com microanimações | D08 |
| 2026-11-24 | Identidade visual "definida" | D09 |
| 2026-11-24 | Conversa como chat de IA (carregamento e atividade) | D10 |
| 2026-11-25 | Pedido direto na página inicial, arquivos como material, mandar para outra tarefa, resultado por e-mail (rascunho .eml) | D17, D18, D19 |

## Etapas concluídas

### Etapa 1. Motores gratuitos no navegador (D11), feita em 2026-11-24

- [x] Motor por personagem: IA conectada ou manual (padrão), OpenRouter, Gemini, Groq
- [x] OpenRouter com botão "Conectar conta" (OAuth PKCE), com limite e expiração na chave
- [x] Gemini e Groq por chave colada, com link para criar a chave grátis
- [x] Chave só na memória por padrão; "lembrar neste navegador" opcional, com aviso
- [x] Lista de modelos lida ao vivo; modelos grátis em destaque
- [x] O painel faz sozinho as etapas com motor; aprovações e material continuam com a pessoa
- [x] Cota acabou ou chave falhou: a etapa espera, com o motivo e o que fazer
- [x] Uso da cota na tela quando o provedor informa (OpenRouter informa)
- [x] Testes do adaptador e do executor (14 testes) e no navegador (chamadas reais sem chave, OpenRouter simulado no caminho feliz)
- [ ] Teste com uma conta gratuita de verdade: o Gabriel conecta a dele e roda uma tarefa

**Onde está:** `pacotes/hud/src/motores/` (`provedores.ts`: adaptador e login; `conexoes.ts`:
chaves e trabalho em curso; `executor.ts`: quem faz as etapas), a página "Motores de IA" e o
cartão "Motor" de cada personagem. O motor escolhido fica no agente (`motor` no esquema); a
chave, só no navegador.

### Etapa 1b. Começar fácil (D17, D18, D19), feita em 2026-11-25

- [x] Caixa de pedido na página inicial, com sugestão de quem faz
- [x] Tarefa "Pedidos para <nome>" por personagem, criada no primeiro pedido
- [x] Campo da conversa começa execuções; anexos no pedido e na conversa
- [x] Word, Excel, PDF, texto, CSV, HTML e e-mail lidos no navegador
- [x] "Mandar para outra tarefa" com o resultado como anexo
- [x] Destinatário na saída; rascunho .eml com anexo; o hub salva o .eml
- [x] Perguntas sem resposta e empresa sem nome viram avisos
- [x] Testes: leitura de arquivos e e-mail com anexo (núcleo), pedido direto (painel), .eml salvo (hub); cenário do Dot de ponta a ponta no navegador

**Onde está:** `pacotes/nucleo/src/leitura.ts` (ler arquivos), `formatos.ts` (`emailDaSaida`,
`gerarEmlComAnexos`), `modelos.ts` (`modeloAvulso`); no painel, `arquivos/ler.ts` (PDF),
`componentes/PedidoRapido.tsx`, `Anexos.tsx` e `SaidaFinal.tsx` (e-mail), e `pedirDireto` na loja.

### Etapa 1c. IA da equipe (D25), feita em 2026-11-25

- [x] IA da equipe no Caderno: quem não tem IA própria trabalha com ela; personagem pode ter outra IA ou ficar no manual
- [x] Página "IA da equipe": em cima, com qual IA a equipe trabalha e "Testar agora"; embaixo, um guia por IA (passo a passo, link da chave, colar, "Conectar e testar")
- [x] Teste de verdade ao conectar, com o modelo recomendado e até três tentativas
- [x] Erros com a solução e o link (privacidade do OpenRouter, token do GitHub, Ollama fechado, cota, modelo fora do ar)
- [x] O hub faz as etapas sozinho, mesmo com o painel fechado; execução começada por MCP fica com a IA que começou
- [x] Chaves no cofre do sistema (GNOME Keyring / Credential Manager), com arquivo 600 de reserva
- [x] IAs novas: GitHub Models, Mistral, Ollama, OpenAI; adaptador único no núcleo
- [x] Pedido e conversa avisam quando não há IA, com "Conectar uma IA grátis"
- [x] Testes: 9 no núcleo, 5 no hub, 2 novos no painel; navegador com Ollama simulado (sucesso, chave errada, Ollama fora do ar, tentar de novo, escuro, celular)
- [ ] O Gabriel conecta uma conta de verdade e roda o pedido do Dot

**Onde está:** `pacotes/nucleo/src/ia.ts` (provedores, teste, erros, recomendado),
`pacotes/servidor/src/cofre.ts` e `ia.ts` (cofre, executor, `/api/ia`), e no painel
`motores/conexoes.ts`, `PaginaMotores.tsx` (IA da equipe) e `SeletorMotor.tsx`.

## App local de agentes (D20 a D24): etapas 2 a 9

Cada etapa diz qual parte da arquitetura v0.2 ela cobre e quando conta como pronta.

### Etapa 2. Equipe nova (D22), feita em 2026-11-25. Arquitetura: §4

- [x] Os 8 papéis reescritos: Dot (assistente geral), Nix (pesquisador), Byte (dados), Patch (desenvolvedor), Glitch (conteúdo), Nova (estrategista), Hex (revisor), Quark (investigador técnico)
- [x] Esquema do papel com `capacidades` (únicas na equipe) e `ferramentas`
- [x] O trabalho de escritório virou modelo de tarefa do personagem mais próximo; o RH ficou com a Nova (currículos, vagas, cultura)
- [x] Modelos novos: "Corrigir um bug" (Patch → Hex → aprovação) e "Investigar um problema" (Quark)
- [x] Conversão automática: cargo antigo → cargo de hoje, repetidos juntados, "Pedidos para X" renomeada; ids internos estáveis
- [x] Cores e desenhos seguem o personagem; página inicial, Equipe, sugestão de quem faz (sem pista: o Dot) e README atualizados
- [x] Perguntas dos papéis todas opcionais (o aviso de obrigatória continua no núcleo, testado com um catálogo de teste)
- [x] Testado com uma cópia dos dados do Gabriel: Nix e Patch viraram o Dot sem perder respostas, o revisor virou o Hex; 243 testes

**Aceite:** a equipe nova aparece em todo o painel; um espaço antigo é convertido sem perder
tarefas; os testes passam.

### Etapa 3. Runtime local com ferramentas: o marco do Dot (D26), feita em 2026-11-25. Arquitetura: §20, fases 2 a 4

- [x] Adaptador de modelos no núcleo, usado pelo painel e pelo hub (adiantado na etapa 1c)
- [x] Ollama (modelos no próprio computador), pelo mesmo formato de chat (adiantado na etapa 1c)
- [x] Chamada de ferramentas (function calling), com o laço do agente no núcleo (`rodarAgente`)
- [x] Resposta em streaming (feita na rodada v5, D33)
- [x] Registro de ferramentas no núcleo: esquema Zod que vira JSON Schema para o modelo
- [x] Primeiras ferramentas: ler arquivo (com PDF), listar pasta, salvar arquivo (.docx e .xlsx de verdade)
- [x] Motor de permissões v1: pastas autorizadas, a política da arquitetura (§11), atalhos seguidos, credenciais e o cofre do hub negados sempre
- [x] Pedido de permissão na conversa: Permitir, Sempre nesta pasta, Negar; a etapa espera
- [x] Chave da IA no hub, no cofre do sistema (D25, adiantado na etapa 1c)
- [x] Na conversa, cada uso de ferramenta vira uma linha da atividade
- [x] Estados novos: pensando, usando ferramenta ("Byte está lendo pedidos.csv"), esperando permissão
- [x] Página "Ferramentas": pastas autorizadas, as regras, as ferramentas prontas e as que vêm depois, com quem usa cada uma

**Aceite: feito.** No navegador, com um Ollama simulado, aconteceu isto:

- O Byte olhou a pasta, leu `pedidos.csv` e entregou com o conteúdo.
- O Dot pediu para substituir `resumo.md`. Com Permitir, salvou e entregou.

Testes novos: 8 no hub (permissões, atalho, leitura, .docx, pedir, negar, "sempre nesta
pasta") e 5 no núcleo (laço do agente).

### Etapa 4. Persistência e consumo (D27), feita em 2026-11-25. Arquitetura: §7.4, §9, §12

- [x] SQLite (`node:sqlite`) no lugar do `espaco.json`, com conversão automática e backup (`espaco.json.migrado`)
- [x] Artefatos continuam como arquivos; o banco guarda os documentos e o registro
- [x] Consumo de cada etapa: tokens, modelo, provedor, duração e ferramentas
- [x] Limites por dia (etapas e tokens) e por mês (tokens), com a etapa parando e destravando ao aumentar
- [x] Perfis de modelo (econômico, equilibrado, raciocínio, código, visão, local), sempre na mesma IA
- [x] Troca automática para outro modelo da mesma IA quando um sai do ar ou estoura a cota por minuto
- [x] Retomar uma execução depois de desligar o hub, sem repetir etapas concluídas (testado)

**Aceite: feito.** Numa cópia dos dados do Gabriel, o JSON virou banco sem perder nada. No
navegador:

- o consumo apareceu;
- o limite de 1 etapa por dia parou a segunda etapa;
- com o limite aumentado, ela concluiu.

Testes novos: 4 no armazém (dois processos, migração, consumo), 5 no executor (consumo,
limite, perfil, modelo reserva, retomada) e 2 no núcleo (perfis, reserva).

### Etapa 5. Orquestrador: workflows automáticos (D28), feita em 2026-11-25. Arquitetura: §7, fase 5

- [x] O Dot interpreta o pedido e propõe um plano: quem faz o quê e em que ordem, como um fluxo
- [x] O plano vira modelo de tarefa; passa pelo compilador (DAG) e aparece antes de começar; "Ver e mudar no canvas"
- [x] Delegação por capacidade durante a execução (`pedir_ajuda`: o Byte pede `pesquisa.web` e o Nix responde)
- [x] Limites: 4 etapas por plano, dependência só para trás, 2 ajudas por etapa, profundidade 1, tempo por etapa (D26) e limites de consumo (D27)
- [x] Sem modelo conectado, a sugestão por palavras (D17) continua como reserva

**Aceite: feito.** No navegador, o pedido "pesquise o preço do papel A4, monte uma planilha
comparando e escreva um post" sugeriu a equipe. O Dot propôs Nix → Byte → Glitch, e os três
rodaram em sequência, cada um com o resultado do anterior (teste no hub confere o conteúdo
recebido). Testes novos: 4 no núcleo, 3 no hub (plano, aceite, delegação) e 3 no painel.

### Etapa 6. Ferramentas de dados e web (D29), feita em 2026-11-25. Arquitetura: §8, §16

- [x] `consultar_dados`: o Byte consulta planilhas e CSV com SQL (SQLite em memória), sem mandar o arquivo inteiro para o modelo
- [ ] Python isolado pelo Pyodide (adiado: o MVP passou sem ele, ver D29)
- [x] `buscar_web` (Tavily, 1.000 buscas grátis por mês, chave no cofre) e `ler_pagina` (pelo hub, com proteção contra endereços internos)
- [x] Cartão "Busca na web" em Ferramentas, com o passo a passo da chave grátis

**Aceite: feito.** O teste do MVP da arquitetura ("leia uma planilha, pesquise informações
complementares, analise os dados, crie um relatório e salve o documento no computador")
passou no navegador sem configurar etapa por etapa: Dot planejou, Byte consultou com SQL, Nix
buscou na web e Glitch salvou o .docx. Testes novos: 7 no hub (SQL, xlsx, só leitura,
endereços internos, redirecionamento, HTML, busca).

### Etapa 7. Patch: código, terminal e Git (D30), feita em 2026-11-25. Arquitetura: §4.1

- [x] Workspace: a pasta autorizada marcada como "projeto de código"
- [x] Ler (com linhas), buscar (regex) e editar código (troca exata), com diff
- [x] Terminal com pasta, 2 minutos, saída limitada e sem variáveis de segredo
- [x] Política: comandos que só leem ou testam rodam; o resto pergunta mostrando o comando; perigosos negados
- [x] Git local: status, diff, log, branch, criar branch; commit sempre com aprovação e o diff; push e merge ficam com a pessoa

**Aceite: feito.** Num projeto de teste, o Patch criou a branch, corrigiu o bug, rodou os
testes e mostrou o diff. O commit só aconteceu com aprovação (testado no hub e no navegador).
Testes novos: 16 no hub (14 comandos e 2 de aceite com git de verdade).

### Etapa 8. Integrações (D31), feita em 2026-11-25. Arquitetura: fase 6

- [x] Envio de e-mail com aprovação, pelo runtime local (SMTP da conta da pessoa; substitui o plano de D19 no Supabase); "Enviar agora" nos resultados
- [x] GitHub: repositórios, issues e PRs; abrir issue, comentar e abrir PR com aprovação
- [x] Cliente MCP: o hub usa servidores MCP de fora como ferramentas, com permissão a cada uso (ou confiável); o servidor MCP do hub continua
- [ ] Automação de navegador (Playwright): adiada, ver D31

**Aceite: feito.** As operações externas (e-mail, issue, ferramenta MCP) só aconteceram
depois da aprovação e ficaram registradas na conversa. Testes novos: 5 no hub, com o
servidor MCP de teste em `pacotes/servidor/testes/servidor-mcp-teste.mjs`. No navegador, os
cartões de integração conectam e mostram os erros com a solução.

### Etapa 9. App desktop e distribuição (D32), feita em 2026-11-25 (falta a parte do Gabriel). Arquitetura: fase 8

- [x] Casca Electron com o painel e o hub dentro (`pacotes/desktop`); `node:sqlite`, cofre e pdf.js confirmados no Electron 45
- [x] Chaves no cofre do sistema (etapa 1c)
- [x] App na bandeja: fechar a janela não desliga; o agendamento e a IA da equipe seguem sozinhos; "abrir junto com o computador"
- [x] Empacotamento (electron-builder): AppImage, NSIS e DMG; testado o app Linux empacotado com `--verificar`
- [x] CI para o instalador do Windows e do Linux (`.github/workflows/desktop.yml`)
- [ ] Rodar o CI e testar a instalação no Windows (precisa do repositório no GitHub)
- [ ] Atualização automática (depende de onde publicar)
- [ ] **Decidir a licença e a forma de distribuição** antes de publicar qualquer coisa (decisão do Gabriel)

**Aceite:** a parte técnica está feita e verificada no Linux. A instalação limpa no Windows
espera o CI rodar.

### Rodada v5: conexão fluida e visual (D33), feita em 2026-11-27

- [x] Codex como motor: entrar com o ChatGPT pelo Codex instalado, etapas como turnos do `codex app-server`, aprovações na caixa do hub
- [x] Detecção automática do Codex (e da conta) e do Ollama; colar qualquer chave e o hub reconhece a IA
- [x] Teste completo: conta, modelos, resposta, ferramentas e streaming
- [x] Streaming do texto na conversa
- [x] Introdução de primeiro uso no Início, com sugestões de primeiro pedido
- [x] IA da equipe: automático por padrão, "Avançado" com o resto; Ferramentas em linhas recolhíveis
- [x] Visual v5: tokens quentes e leves, Geist só, tema do sistema, menu de IDE, caixa de chat, resumo do dia, conversa compacta
- [ ] Testar o Codex de verdade (o Gabriel instala o Codex e entra com a conta)

## Arquitetura v0.3: agentes e pacotes (D34)

Ajustes do Gabriel sobre a v0.3:
- o nome continua hub;
- cada agente é único e especializado;
- skills podem ser compartilhadas;
- o trabalho continua por tarefas e fluxos, sem um chat para cada agente.

### Etapa 10. Contratos (HPS 1.0) e os 8 agentes em pacotes, feita em 2026-11-28. Arquitetura v0.3: §8.1–8.5, §8.7

- [x] `pacotes/contratos`: manifesto, definição do agente, permissões, faixas de versão, validador e JSON Schema
- [x] Regras: id `publicador.tipo.nome`, semver, compatibilidade, caminhos presos no pacote, `com.hubagentes` só para nativos, só declarativo
- [x] Equipe única: papel, nome do personagem e capacidades sem repetir; nomes reservados ficam com o hub
- [x] Os 8 nativos em `agentes-nativos/<papel>/`, com a definição idêntica (testado), lidos pelo hub, pelo painel e pelo app desktop
- [x] `hubagentes validar [pasta ...]`

**Aceite:** nada mudou para quem usa; os testes passam com a equipe vinda dos pacotes; um pacote que copia um nativo é recusado e um especialista novo é aceito.

### Correções depois do teste do Gabriel (D35), feitas em 2026-11-28

- [x] Anexos: o original fica guardado no hub; o agente usa o anexo pelo nome (ler, consultar, mandar por e-mail) e não procura nas pastas
- [x] Ollama: detecção completa, modelo sugerido pela memória, baixar com barra de progresso, conectar e testar o modelo escolhido, conferência automática enquanto desligado
- [ ] Investigar o OpenRouter grátis esgotando os 5 minutos sem resposta
- [x] E-mail do pedido (D36): o hub avisa quando o agente diz que enviou e não enviou; o destino é conferido (aprovação, resultado, caixa de pedido); a entrega vem sem relato do processo; o e-mail sai com assunto do conteúdo, texto limpo e HTML; o painel mostra as entregas formatadas

### Roteiro do pedido (D37), feito em 2026-11-29

- [x] "Entendi assim": as etapas, para quem, quando e as dúvidas; começar, corrigir ou cancelar
- [x] Roteiro simples na hora (sem IA) e o da IA em seguida, conferido contra o pedido
- [x] Horários em português ("toda segunda às 9h"...) e "Agendar": o pedido vira uma tarefa agendada
- [x] O roteiro vai no pedido de cada etapa (hub, painel e MCP) e o hub avisa a etapa de envio não feita
- [x] O plano da equipe (Dot) com o mesmo "Entendi assim" (feito no D38: um orquestrador só)

## Orquestração, motores e inteligência operacional (D38–D40)

A partir da análise do GPT que o Gabriel trouxe (2026-11-29). O Ollama e o OpenRouter continuam.

### Etapa A. Orquestração (D38), feita em 2026-11-29

- [x] Um orquestrador só: o roteiro diz quem faz cada etapa e o que depende do quê; o hub escolhe entre um agente (individual) e a equipe
- [x] O envio vai para quem tem `enviar_email` (o Dot); o Hex revisa antes de algo sair (política, ligada por padrão)
- [x] Cada bloco faz só a sua parte do roteiro; a conferência de envio é por bloco
- [x] Etapas independentes em paralelo, com limite por tipo de IA no hub inteiro e fila ("Na fila")
- [x] Política da equipe em Avançado: etapas ao mesmo tempo (1 computador, 3 nuvem, 1 assinatura), 2 níveis de ajuda, 2 pedidos de ajuda por etapa, 1 tentativa a mais, orçamento por execução, revisão antes de sair

### Etapa B. Motores (D39), feita em 2026-11-29

- [x] Um contrato de motor e os adaptadores (chat, Claude pela API, Codex e Claude Code com laço próprio)
- [x] Claude pela API com o SDK oficial (`@anthropic-ai/sdk` 1.8.0): streaming, ferramentas do hub, erros com o que fazer, teste completo
- [x] Claude Code da pessoa: detectar, conferir o login, "Verificar", rodar sem tela e sem as ferramentas próprias
- [x] Tool Gateway: um endereço MCP por etapa com as ferramentas do agente, pela mesma caixa de permissão
- [x] As ferramentas do hub no Codex, pelo `dynamicTools` (D50): conferido no esquema do próprio Codex e no `thread/start` do Codex de verdade
- [ ] O turno completo no Codex de verdade, com a IA chamando uma ferramenta do hub (depois do login do Gabriel)
- [ ] Teste de verdade com o Claude Code e com uma chave da API (o Gabriel)

### Etapa C. Inteligência operacional (D40), feita em 2026-11-29

- [x] Página "Desempenho": números do período, por agente e por IA (consumo + conversa)
- [x] Regras simples com o número e onde resolver; nenhuma muda nada sozinha
- [x] Reserva automática (política): a IA da equipe assume quando a do agente falha, e a conversa diz

### Busca na web sem conta (D41), feita em 2026-11-29

- [x] `buscar_web` funciona sem configuração (DuckDuckGo, daqui do computador), uma busca por vez e com memória de 10 min
- [x] Tavily opcional: com ela conectada, a busca vai por ela e volta ao DuckDuckGo se falhar
- [x] Ferramentas > Busca na web: "Funcionando · sem conta" e "Fazer uma busca de teste"
- [ ] Teste de verdade numa tarefa com o Nix buscando (o Gabriel)

### Ferramentas guiadas e Tavily principal (D42), a planejar

- [ ] Busca: Tavily com a conta → Tavily sem chave (`X-Tavily-Access-Mode: keyless`) → DuckDuckGo de reserva
- [ ] "Entrar com a Tavily" pelo navegador (OAuth do servidor MCP), com "colar a chave" de reserva
- [ ] Cartão de configuração no pedido ("Entendi assim"), antes de começar: conectar ou continuar com o padrão
- [ ] Etapa "Ferramentas" no primeiro uso (busca na web recomendada, e-mail, outras), com "pular por agora"
- [ ] Rótulos de fonte na conversa e buscas por fonte no Desempenho
- [ ] Confirmar os termos da Tavily sem chave para um app distribuído

### O app no Windows (D43), começada em 2026-11-29

- [x] Programas da pessoa no Windows: atalhos .cmd do npm, pastas de instalação comuns, sem janela de console, fechar a árvore de processos
- [x] Travas do Windows: a raiz do disco, as pastas do sistema e os comandos perigosos do cmd e do PowerShell
- [x] Resultados nos Documentos que o sistema indicar (OneDrive incluído)
- [x] Guia: docs/windows.md (testar do zero, desenvolver, continuar numa máquina nova)
- [x] Workflow no Windows: os 422 testes passando lá e o instalador gerado (terceira execução, 2026-11-29)
- [ ] Teste do zero na Área Restrita do Windows, pelo roteiro do guia (o Gabriel)
- [ ] Ícone do app; assinatura do instalador quando houver distribuição

### Envio com confirmação e ferramentas no primeiro uso (D44), feita em 2026-11-30

- [x] O envio é do hub, com "Confirme o envio" no resultado (e "Conectar o e-mail" ali mesmo); registro do envio, sem enviar duas vezes sem querer
- [x] "Envie a planilha para…" depois de pronto: proposta de envio do último resultado, sem rodar o agente de novo
- [x] Planilha sem tabela vira texto; assunto pelo título ou pelo pedido
- [x] Primeiro uso: "Entrar com o Claude" (Claude Code) no topo; passos da Tavily e do e-mail
- [x] Busca: Tavily com a conta → Tavily sem chave → DuckDuckGo
- [x] Política: o perfil inicial do roteiro v0.2 (3 níveis de ajuda, 2 tentativas, 4 agentes por tarefa)
- [x] Entrar com o Google (D45): OAuth com PKCE e retorno no próprio hub, envio pela API do Gmail, renovação e revogação
- [x] O projeto e o cliente OAuth no Google Cloud (o Gabriel, 2026-11-30)
- [x] O cliente dentro do app: só "Entrar com o Google" (D51)
- [ ] Pôr o ID e o segredo no GitHub (`gh variable set` / `gh secret set`) e publicar o app no Google (o Gabriel)
- [ ] A verificação do Google para o gmail.send (Search Console, vídeo, motivo) (o Gabriel)
- [ ] Teste no Windows com o .exe novo (o Gabriel)

### Beta: versões, atualização e uso (D46)

- [x] Passo 1: versão única 0.2.0-beta.1 (script `npm run versao`), à vista no menu, no terminal e na bandeja; CHANGELOG.md; formato dos dados com cópia antes de mudar, migrações e recusa de dados mais novos
- [x] Passo 2: projeto fechado, todos os direitos reservados (D47); rascunhos dos termos do beta e da política de privacidade
- [x] Os textos aprovados, com o contato; publicados em https://gabriellduarte-hash.github.io/hubagentes/ (workflow paginas)
- [x] O código continua público (visível, todos os direitos reservados); os betas saem como Releases do próprio repositório
- [x] Passo 3: Releases de pré-lançamento pela tag (rascunho → instaladores → publicação com as notas do CHANGELOG); o app se atualiza sozinho no canal beta; termos do beta no instalador
- [ ] Testar a atualização de verdade: instalar a 0.2.0-beta.1 e receber a 0.2.0-beta.2 (o Gabriel)
- [x] Passo 4: coleta de uso com aceite, anônima e sem conteúdo, e "O que é enviado" (D48); inativa até haver destino
- [ ] Ligar a coleta: o projeto no PostHog (UE, grátis), a URL e a chave no build, e a política atualizada antes (o Gabriel)
- [x] "Enviar diagnóstico" sob demanda, com os registros limpos para anexar a um relato (D49)
- [x] O ícone do app: o Loop (D49)

### Antes da beta.3 (D53), feita em 2026-12-01

- [x] A revisão automática vê todo o trabalho; resultado com "PRECISA DE AJUSTE" não sai por e-mail
- [x] PDF pelo app desktop: `salvar_arquivo` .pdf, botão "PDF" e "Anexar em PDF" no envio
- [x] Envio aprovado ao agendar (só nas execuções do agendamento, só os endereços do roteiro), com desfazer na agenda
- [x] E-mail com anexo: mensagem com o que segue e um trecho
- [x] A etapa como num chat de IA: o que ela faz, o rastro ao vivo e o texto formatado, sem as instruções internas
- [x] Menu "⋯" em cada tarefa: editar, executar ou parar, pausar a agenda, excluir
- [x] Visualizador de documentos: documento, tabela e cartões; arquivos salvos pela equipe
- [ ] Testar no Windows: PDF, envio agendado e visualizador (o Gabriel)

### Roteiro v0.2: Connectors Hub e Agent Operations

As fases A a H do [roteiro-conectores-v0.2.md](roteiro-conectores-v0.2.md) (§17) entraram nas
Etapas 15 a 21 (D54). O mapa fase por fase está em [plano-operacoes.md](plano-operacoes.md), §5.

### Etapa 11. Skills e a página de cada agente (D77). Arquitetura v0.3: §6.12, §6.15, §8.3

- [x] Registro de skills no formato Agent Skills (`SKILL.md`): o agente vê o nome e a descrição e carrega o texto quando precisa
- [x] Uma skill usada por dois agentes (aceite da v0.3); skills nativas tiradas do que os cargos já sabem fazer
- [x] Página do agente (o "workspace" da v0.3): configurações, skills, permissões, rotinas (tarefas agendadas com ele) e histórico. O trabalho continua nas tarefas, com o fluxo; nada de um chat para cada agente


### Etapa 12. Gerenciador de pacotes local (declarativo) (D78). Arquitetura v0.3: §6.13, §8.10, §8.12–8.14

- [x] Instalar de uma pasta (desenvolvimento) e de um `.hubpkg` (zip com hashes SHA-256 e assinatura opcional, extração segura)
- [x] Dependências por faixa de versão; ativar, desativar, atualizar e voltar à versão anterior; remover sem apagar o trabalho
- [x] Tela de consentimento das permissões; atualização não amplia permissão sem perguntar; nativos protegidos contra remoção
- [x] Tabelas no SQLite (pacotes, versões, dependências, permissões) e a página "Extensões"
- [x] **Aceite:** um agente feito fora do repositório é instalado sem mexer no núcleo

### Etapa 13. Código em processo isolado. Arquitetura v0.3: §8.6, §8.13

- [x] Ferramentas e integrações com código como servidores MCP em processo separado (reaproveita o cliente da etapa 8) (D79)
- [x] Limites de pastas, tempo e memória; rede negada quando possível; credencial só a declarada e aprovada; código de terceiros só com confiança explícita (D79: Node com `--permission`, `unshare -rn` no Linux sem rede declarada, guarda de rede no processo, cofre por pacote, caixa "Confio")
- [x] Uma integração de exemplo feita fora do repositório (`exemplos/aviso-webhook`: um servidor MCP sem nada do hub)

### Etapa 14. SDK TypeScript e linha de comando. Arquitetura v0.3: §6.16, §8.8, §8.9

- [x] `@hubagentes/sdk`: tipos, esquemas e um simulador do hub para testar pacotes (D80: `pacotes/sdk`; o simulador roda o código com o mesmo `isolado.ts` do hub)
- [x] `hubagentes criar | validar | testar | empacotar` (e `chave`), com modelos prontos e documentação ([sdk.md](sdk.md))
- [x] Python pelos SDKs oficiais do MCP, ligado como servidor MCP de fora; o hub ainda não roda Python de pacote (sem isolamento para ele, D79)
- [x] **Aceite:** o teste da etapa cria, testa, assina e empacota uma integração só pela linha de comando, e o hub instala e o agente usa. Falta o aceite com uma pessoa seguindo só o sdk.md

**Depois:** catálogo remoto e distribuição, junto com a decisão da licença (D32).

## Projetos, memória, operações e colaboração entre IAs (D54, D55)

O plano completo, com o que já existe e quando cada etapa fica pronta, está em
[plano-operacoes.md](plano-operacoes.md). A origem é
[discussoes-2026-12-01.md](discussoes-2026-12-01.md). Ordem: 15 → 16 → 17 → 18 → 19 → 21, com a
20 em paralelo. Sem Obsidian por agora; a autonomia começa no nível assistido (D55).

### Etapa 15. Projetos e a pasta de conhecimento (D56)

- [x] O projeto (nome, pasta, tarefas do projeto)
- [x] A pasta `.hubagentes/` em Markdown, com propriedades em YAML
- [x] A página do projeto, com os documentos e as propostas
- [x] Proposta de mudança nos documentos oficiais; edição de fora sem sobrescrever

### Etapa 16. Estado do projeto, histórico e checkpoints (D57)

- [x] O estado no SQLite e o progresso pela contagem de tarefas
- [x] A entrega estruturada e o checkpoint; "Retomar"
- [x] O histórico pesquisável (FTS5)

### Etapa 17. Contexto sob medida (D58)

- [x] O pacote de contexto em camadas, o mesmo para qualquer IA
- [x] O orçamento por IA e o uso do contexto no Desempenho

### Etapa 18. Contrato do agente, autonomia e políticas (D59)

- [x] Objetivos, critérios de qualidade e autonomia no HPS
- [x] As categorias de ferramenta (leitura, escrita, envio externo, destrutiva)
- [x] A política por agente e por operação, com aprovações prévias (o caso geral da D53): começa
  assistido; a ação agendada que passou limpa na primeira vez segue sozinha (D55). A parte "por
  operação" entra com as operações, na Etapa 19.
- [x] Os limites de custo, tempo e turnos

### Etapa 19. Operações e gatilhos (D60)

- [x] Objetivo, Operação, Rotina e Evento
- [x] Gatilhos sem IA (arquivo, commit, execução, limite) e regras locais
- [x] A página "Operações"
- [x] O Patch acompanhando um repositório; a rotina de e-mail como operação

### Etapa 20. Conexões (em paralelo, D62)

- [x] A página "Conexões": estado, permissões, agentes, saúde, desconectar
- [x] O registro de ferramentas, a auditoria e o diagnóstico
- [x] Gmail (ler, rascunho, enviar), Agenda e Drive pelos servidores MCP oficiais do Google, com o
  cliente da própria pessoa (D63, D64). Isso resolve a leitura de e-mail sem verificação
- [x] Notion e Slack pelos servidores MCP oficiais, com o login OAuth do MCP (D81): o Notion em um
  clique; o Slack com o app da própria pessoa

### Etapa 21. Colaboração entre IAs (D61)

- [x] A IA por etapa e a escolha pela capacidade
- [x] A passagem entre IAs pelo hub e a revisão com outra IA
- [x] O contrato comum dos adaptadores, escrito

## Arquitetura v0.4: várias IAs e o Antigravity (D65)

O plano está em [plano-v0.4.md](plano-v0.4.md). As etapas 23 a 26 esperam as decisões do §5.

### Etapa 22. A revisão que se resolve sem a pessoa levar recado (D65)

- [x] O roteiro põe a pesquisa antes quando faltam fatos de fora
- [x] O Hex devolve o trabalho com as notas, sozinho, até as voltas da política
- [x] No fim das voltas, a pessoa decide com um clique: versão possível, responder ou não enviar

### Etapa 23. O contrato da v0.4 nos quatro adaptadores (D73)

- [x] Os eventos numa lista única, as capacidades declaradas e a sessão com id

### Etapa 24. Antigravity, experimental (D74)

- [x] O worker Python, a detecção, a chave do cofre e o Tool Gateway
- [x] O Python do hub no instalador (D66) e a instalação do Antigravity com um clique

### Etapa 25. Comparar as IAs (D75)

- [x] A mesma tarefa do Patch em cada IA conectada, com o relatório

### Etapa 26. Escolha automática e a mesma etapa em várias IAs (D76)

- [x] A escolha pelas capacidades e pelo Desempenho; o paralelo com o Hex avaliando

## Wireframe v0.2: a conversa que trabalha sozinha (D68)

O plano está em [plano-wireframe-v0.2.md](plano-wireframe-v0.2.md). A Etapa 27 adianta a escolha
automática da Etapa 26.

### Etapa 27. A conversa que trabalha sozinha (D68)

- [x] Nenhuma etapa espera colar: sem IA, ou com a IA desconectada, vai a conectada que mais combina
- [x] Troca em cadeia quando a IA falha (até duas), com a nota na etapa
- [x] Permissão de um clique quando a troca muda os dados de lugar ou o custo
- [x] Escolha automática da IA de cada etapa (ou só a IA da equipe)
- [x] A conversa continua com o pedido e o resultado das últimas execuções (até 10; as antigas resumidas)
- [x] Resumo "quem faz o quê, com qual IA" no topo; "Fazer à mão" recolhido

### Etapa 28. O novo layout (AppShell) (D69)

- [x] Cabeçalho da tarefa com a equipe, as IAs, o modo da escolha e o que espera você
- [x] Painel da direita com abas: Detalhes, Plano, Agentes e IAs, Ferramentas, Arquivos, Atividade, Permissões
- [x] Barra de status: executando, esperando você, etapas paradas, IAs conectadas
- [x] Menu do §12: Início, Projetos, Equipe, Agenda (página nova), Operações; Gestão embaixo

### Etapa 29. "Equipe e IAs" por tarefa (D70)

- [x] Os modos Automático, Assistido e Manual, por tarefa (no servidor e na previsão da tela)
- [x] O editor por etapa no painel: agente, papel, IA e modelo, ferramentas, dependências; "Restaurar sugestões"
- [x] A troca de IA no meio da execução vale para as etapas que não começaram, com uma nota
- [x] "@Agente" no campo (só esse agente responde) e "mude o plano: …" (a equipe propõe, você confirma)

### Etapa 30. Ferramentas e autonomia por tarefa (D71)

- [x] O conjunto de ferramentas da tarefa e da etapa; automático, manual ou bloqueado por serviço

### Etapa 31. Cards de operação (D72)

- [x] Um card por operação, com os estados do §7, atualizado no lugar

## v0.5: o hub sem agentes, coordenando as IAs (D82)

O plano está em [plano-v0.5.md](plano-v0.5.md), com o exemplo que guia tudo (a planilha de vendas
→ gráficos → apresentação em PDF, toda segunda) e o "pronto quando" de cada etapa.

### Etapa 32. Sem agentes (D84)

- [x] Cada etapa do fluxo vira uma parte (objetivo, instruções, IA, ferramentas); as tarefas migram sozinhas
- [x] Saem Equipe, a página do agente, os personagens e o "@Agente"; entra a página IAs
- [x] Tom, regras e assinatura viram preferências gerais; os agentes nativos viram receitas do planejador
- [x] Sem pacotes do tipo agente nem `hubagentes criar agente`; as Operações sem agente dono
- [x] O nome que aparece vira HUD de Criação (D83); README e docs sem agentes

### Etapa 33. A rede de segurança (D85)

- [x] Cópia antes de cada parte que mexe em arquivos, o que mudou e "Desfazer"
- [x] Envios sem repetição e o estado "não sei se foi", começando pelo e-mail

### Etapa 34. Cada IA com as ferramentas dela (D86)

- [x] A tabela do que cada IA tem, usada na escolha e nas instruções
- [x] O Claude Code com as ferramentas próprias e a permissão no cartão do hub

### Etapa 35. Ferramentas de escritório do hub (D87)

- [x] Gráfico em SVG a partir de uma tabela; relatório e apresentação em PDF
- [x] Ler uma planilha (do computador ou do Drive) a cada execução e calcular nela

### Etapa 36. O que falta, resolvido no plano (D88)

- [x] Conferir cada necessidade antes do plano; "Conectar" dentro do plano (o Google Planilhas fica para depois)

### Etapa 37. O planejador novo e a tela simples

- [ ] Poucas perguntas; o plano em frases curtas; aprovar só com risco; tudo é Tarefa
- [ ] O contexto de uma tarefa sem projeto; o primeiro uso até uma IA funcionando (Codex, Claude Code, Antigravity)

### Etapa 38. Tarefas que começam sozinhas

- [ ] O horário e os gatilhos das Operações (D60) dentro da própria tarefa
- [ ] O plano aprovado como modelo; horário perdido e execução sobreposta; fuso e horário de verão
- [ ] O aviso de pronto com a entrega e o histórico simples

### Etapa 39. A conferência

- [ ] Critérios de pronto e números do texto conferidos pelo hub; revisão por outra IA quando vale a pena

### Etapa 40. O exemplo de ponta a ponta

- [ ] O exemplo do plano num teste e numa versão para o Gabriel testar

## Pausado: nuvem (D21)

- **Supabase (D12).** Login, tabelas do espaço e das vidas com RLS por usuário, sincronia
  quando online.
- **Conector MCP remoto (D13).** Edge Function `/mcp`, Supabase Auth como servidor OAuth 2.1,
  teste como conector personalizado no Claude.
- **Painel no GitHub Pages.** Volta como vitrine do modo navegador, com uma página sobre os
  motores, os limites gratuitos e a privacidade.

## Depois

- Motores pagos (Claude, OpenAI, xAI) pelo mesmo adaptador
- MCP App: o painel dentro do chat da IA
- Agentes externos como "trabalhadores" (A2A, APIs de agentes)
- Arquivos enviados inteiros para a IA (imagens, PDF escaneado), além do texto (D18)
- Python isolado (Pyodide) para estatística que o SQL não faz (D29)
- Automação de navegador (Playwright) e e-mail Outlook com OAuth (D31)
- Memória de longo prazo, versão para macOS
