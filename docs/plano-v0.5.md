# Plano da v0.5: o hub sem agentes, coordenando as IAs (D82)

As fontes:
- a decisão do Gabriel em 2026-12-09;
- dois documentos que ele montou com o GPT, que não estão no repositório:
  - "Redirecionamento Arquitetural: de Agentes Especializados para Processos Orquestrados";
  - "HUD — Process Persistence & Continuity Protocol v0.2".

Este plano compara a decisão e os documentos com o código de hoje (0.2.0-beta.8). Diz o que fica, o
que muda e o que sai, e divide o trabalho em etapas.

## 1. A decisão

**Os agentes saem.** Saem os personagens, os cargos, a equipe, o "@Agente" e a página do agente.

**O hub coordena as IAs.** Ele:
- recebe o pedido em texto e entende o que se quer;
- divide o trabalho em partes, quando precisa;
- escolhe a IA de cada parte;
- conecta o que falta;
- agenda, acompanha e entrega.

Uma tarefa simples vai inteira para uma IA.

**A regra das ferramentas:**
1. **A IA tem uma ferramenta própria para a ação** (editar arquivos, rodar comandos, pesquisar): usa
   a dela.
2. **Ela não tem:** o hub entrega a dele.
3. **Falta uma conexão, uma autorização ou uma ferramenta:**
   - o hub resolve, com um clique para conectar;
   - ou o plano diz o que falta e como resolver;
   - quando não existe solução, criamos uma: uma extensão, um servidor MCP ou uma ferramenta nova
     do hub.

**Para quem é:** a pessoa de escritório. Ela não sabe planejar um processo longo, dividir o trabalho
entre IAs, conectar ferramentas nem agendar. Ela pede como pediria a um colega, e a complexidade
fica por baixo.

**O exemplo que guia o plano** (§3): "puxe os dados da minha planilha de vendas toda segunda-feira,
atualize os gráficos dos reports semanais e gere uma apresentação em PDF com os dados e os
insights".

## 2. O que fica, o que muda e o que sai

### Fica

- **A base:** TypeScript, Electron e SQLite. Os documentos voltam a propor Rust e Tauri, e isso
  continua fora, como na v0.4 ([plano-v0.4.md](plano-v0.4.md) §1.1).
- **As IAs:**
  - os adaptadores: Codex, Claude Code, Claude pela API, Ollama e Antigravity;
  - a troca automática quando uma IA falha (D68);
  - a conversa que continua (D73);
  - várias IAs na mesma parte (D76);
  - a comparação entre as IAs (D75).
- **Ferramentas e conexões:**
  - o Tool Gateway;
  - as permissões em automático, manual e bloqueado (D71);
  - os cartões de operação (D72);
  - o cofre e a página Conexões;
  - os servidores MCP de fora e os logins (D63, D64, D81).
- **O resto que já existe:** a agenda, o histórico pesquisável, os resultados na pasta e a consulta
  de dados com SQL (D29).
- **Skills e extensões:**
  - as skills, no formato `SKILL.md`, que o Claude Code já lê sozinho;
  - as extensões de ferramenta e de integração, com o SDK (D78–D80).

### Muda

| Hoje | Na v0.5 |
|---|---|
| Cada etapa é de um agente (papel, tom, IA) | Cada parte tem objetivo, instruções e critérios de pronto, escritos pelo planejador. A IA é escolhida pelo hub ou por você |
| O Dot planeja, como personagem | O planejador do hub, sem personagem |
| O Hex revisa | A conferência: o hub mede o que dá para medir, e outra IA revisa quando vale a pena |
| Tom, regras e respostas por agente | Preferências gerais: o seu tom, a assinatura, as regras da empresa |
| Permissões por agente | Por tarefa e por parte (já existem, D71) |
| Página Equipe | Página IAs: o que está conectado, o que cada uma faz bem e o custo |
| Claude Code sem as ferramentas próprias (`--tools ""`) | Com as próprias, e os pedidos de permissão vêm para o hub |

### Sai

- Os personagens (Nix, Patch, Glitch, Byte, Nova, Hex, Quark e Dot), os cargos e a página de cada
  agente.
- O "@Agente" no campo, a política da equipe por agente e o editor de agente por etapa.
- Os pacotes do tipo agente e o `hubagentes criar agente`.
- **Os textos dos agentes nativos (`agentes-nativos/`) não se perdem.** Eles viram receitas internas
  que o planejador usa para escrever as instruções de cada parte. Por exemplo: o que um analista de
  dados confere, ou como um revisor lê um texto.

## 3. O exemplo, de ponta a ponta

### O que a pessoa vê

1. **Ela escreve o pedido.**
2. **O hub pergunta, numa tela só, apenas o que impede o plano.** Por exemplo:
   - "Onde está a planilha de vendas?" (um arquivo do computador ou do Google Drive);
   - "Os reports semanais: atualizo um arquivo que você já tem ou faço um novo a cada semana?";
   - "Que horas na segunda?", se o pedido não disse.
3. **O plano aparece em poucas linhas:**
   > Toda segunda às 8h:
   > 1. Ler a planilha "Vendas 2026" (Google Drive).
   > 2. Calcular os totais da semana e comparar com a anterior.
   > 3. Fazer os gráficos.
   > 4. Escrever os insights.
   > 5. Montar a apresentação em PDF e guardar em Resultados › Reports semanais.
   >
   > Falta: conectar o Google Drive. **[Conectar]**

   Quem faz cada parte aparece num detalhe pequeno, que se muda falando ("use o Claude nos
   insights").
4. **Um botão: "Agendar".** Aqui a pessoa aprova porque é uma tarefa que repete, sem ninguém olhando.
   Numa tarefa de uma vez e sem risco, o hub já começa.
5. **Toda segunda chega um aviso** "O report da semana está pronto", com o PDF. Se algo falhar, o
   aviso diz o quê e o que fazer.

### O que acontece por baixo

- **Os números vêm dos dados, e não da IA.** Ler, calcular e desenhar os gráficos são ferramentas
  do hub, que dão sempre o mesmo resultado. A IA escreve os insights a partir dos números já
  calculados. A conferência checa que todo número do texto está nos dados.
- **A IA dos insights recebe a tabela pronta,** e não a planilha inteira.
- **O PDF sai do HTML,** pelo Chromium do app (D53).
- **Cada segunda é uma execução da mesma tarefa,** com o plano aprovado como modelo.

### O que falta hoje para esse exemplo

| Parte | Hoje | Falta |
|---|---|---|
| Planilha do computador | O hub lê .xlsx e .csv (`leitura.ts`, `dados.ts`) | Ler a mesma planilha da pasta a cada execução, e não só como anexo |
| Planilha do Google | As ferramentas do Google são Gmail, Agenda e Drive (D63) | Ler o Google Planilhas. E o login do Google pede hoje um cliente criado pela própria pessoa (§7) |
| Calcular | A consulta de dados com SQL (D29) | Usar dentro da tarefa agendada, nos dados da planilha |
| Gráficos | Nenhuma ferramenta | Uma ferramenta de gráfico do hub, em SVG, sem instalar nada |
| Apresentação em PDF | PDF de um documento (D53) | Um formato de apresentação: páginas em paisagem, um gráfico por página |
| Agendar pelo texto | Existe (D37) | Nada |
| Aviso de pronto | A notificação do app | Levar o PDF junto e dizer o que falhou em português |

## 4. Simplicidade: as regras da tela

1. **Uma caixa de pedido.** O hub pergunta pouco, tudo junto e só o que impede o plano.
2. **O plano em frases curtas,** sem palavra técnica: nada de MCP, token, sandbox, worktree ou nome
   de modelo.
3. **Aprovar só quando há risco:** enviar algo para fora, gastar com IA paga, apagar, conectar uma
   conta nova ou agendar uma tarefa. No resto, o trabalho começa direto, com a cópia dos arquivos e o
   "Desfazer" como rede de segurança (§5.6).
4. **O que falta aparece dentro do plano,** com o botão que resolve.
5. **A entrega vem primeiro.** O caminho (cartões, IAs, ferramentas) fica recolhido.
6. **Mudar é falando:** "faça às 9h", "use o Gemini", "mande também para a Ana".
7. **Tudo é Tarefa,** no espírito do Getting Things Done. Uma tarefa começa por você, por um
   horário (agendada) ou por um gatilho. "Processo", "atividade" e "etapa" ficam por dentro.

## 5. Como funciona por baixo

### 5.1 O planejador

1. **Entende o pedido** e lista o que precisa: ler uma planilha, desenhar um gráfico, escrever,
   enviar um e-mail…
2. **Divide em partes só quando ajuda:**
   - outra IA é melhor numa parte;
   - partes independentes podem andar juntas;
   - o trabalho é longo.

   Uma tarefa simples vira uma parte só.
3. **Escreve para cada parte** o objetivo, as instruções, as entradas, os critérios de pronto e o
   que ela entrega. Usa as receitas dos antigos agentes.

### 5.2 O que cada IA tem

O hub mantém uma tabela com o que cada IA tem (arquivos, terminal, web) e o que faz bem, segundo o
Desempenho (D40, D76). A regra do §1 vale aqui: a ferramenta própria primeiro, a do hub para o que
falta.

| IA | Ferramentas próprias | Como o hub mantém a permissão |
|---|---|---|
| Codex | Arquivos e comandos | Já hoje: o Codex pede ao hub quando sai da pasta da parte |
| Claude Code | Arquivos, comandos e web | Passa a usar as próprias. Os pedidos de permissão vão para uma ferramenta do hub (`--permission-prompt-tool`, conferido na versão 2.1.331) |
| Antigravity | Arquivos e comandos | Continua com as do hub até conferirmos as políticas do SDK |
| Claude pela API, Ollama | Nenhuma | Usam as do hub |

**As conexões são sempre do hub, para todas as IAs** (Gmail, Drive, Notion, Slack…). É um lugar só,
com o login guardado no cofre.

### 5.3 O que falta, resolvido

Antes de mostrar o plano, o hub confere cada necessidade, nesta ordem:
1. alguma IA conectada faz isso sozinha;
2. o hub tem a ferramenta;
3. a conexão existe, mas falta entrar: o plano mostra o botão "Conectar";
4. não existe: o plano diz o que falta e o caminho, como uma extensão ou um servidor MCP de fora.

Mais tarde (§6), uma IA poderá criar a extensão que falta pelo SDK (D80), e você revisa antes de
instalar.

### 5.4 O contexto compartilhado

**Isto já existe, nos projetos.**
- A pasta `.hubagentes/` do projeto guarda a visão geral, o `ESTADO_ATUAL.md`, as convenções e as
  decisões (D55, D56).
- Cada etapa recebe esses documentos como uma nota nas instruções, dentro do orçamento de cada IA
  (D58).
- A IA não escreve nesses documentos direto: o hub grava, e as propostas esperam a pessoa (D56).

**Falta:**
- **uma tarefa sem projeto também ter contexto:** o pedido, o plano aprovado e o que cada parte
  entregou, numa nota do mesmo jeito;
- **a nota chegar às IAs com ferramentas próprias** pelo caminho das instruções. Para o Claude
  Code, é o `--append-system-prompt`; para o Codex e o Antigravity, as instruções da sessão.

**Fica de fora:** o hub não escreve `AGENTS.md` nem `CLAUDE.md` na pasta da pessoa. Esses arquivos
são dela, e o hub sobrescreveria o que ela escreveu.

O estado de verdade continua no banco do hub.

### 5.5 A conferência

**O hub confere sozinho o que dá para medir:**
- o arquivo existe e abre;
- o PDF tem as páginas e os gráficos;
- os números do texto estão nos dados;
- os testes passam;
- o envio foi confirmado.

**O relatório da IA vale só para o que não dá para medir:** as decisões e o que faltou. Ele já
existe como o "Registro da etapa" (Mudou, Arquivos, Testes, Pendências; D57). Na v0.5, o hub
confere os itens Arquivos e Testes com o diff e com a própria execução dos testes.

**Outra IA revisa** quando o pedido pede, ou quando a parte é um texto importante.

### 5.6 A segurança da autonomia

- **Cópia dos arquivos:** antes de cada parte que mexe em arquivos, o hub faz uma cópia (as cópias
  do próprio hub, sem Git, D101). Depois mostra o que mudou e oferece o "Desfazer".
- **Envios para fora sem repetição** (e-mail, publicar, criar evento):
  - **o que já existe:** ao retomar uma etapa, o e-mail que já saiu vem marcado para não sair de
    novo (D57);
  - **o que falta:**
    - a mesma proteção na troca de IA (D68), no "Tentar de novo" e em todos os envios, e não só no
      e-mail;
    - cada envio ter uma chave;
    - se a resposta não veio, o hub conferir antes de tentar de novo e, na dúvida, perguntar.
- **Tarefas agendadas:** a primeira execução pede as permissões. As seguintes usam as mesmas, e o que for novo
  pergunta de novo (D55).
- **Conteúdo de fora pode tentar enganar a IA** (e-mails, páginas da web). Mesmo com as ferramentas
  próprias liberadas, os envios passam sempre pela política do hub.

### 5.7 O que não entra (dos documentos)

- **Rust e Tauri.**
- **O histórico de eventos completo,** com 15 tabelas e 14 estados. O banco de hoje (transações,
  migrações e cópias) e o registro bastam. Entram só as tabelas que as etapas pedirem, como os
  envios e as execuções da tarefa agendada.
- **"Checkpoint" do raciocínio da IA.** O que se recupera de verdade é:
  - a sessão da própria IA (D73);
  - os arquivos, pela cópia do §5.6;
  - as entregas.
- **Trocar de IA no meio de uma parte.** A troca acontece entre partes, ou refazendo a parte (D68).
- **As três etapas fixas no banco.** Planejar, Fazer e Conferir são só um jeito de agrupar na tela.
- **Pastas de rascunho e de entrega para tudo.** Só quando duas partes em paralelo escrevem nas
  mesmas coisas.

## 6. As etapas

A ordem tem dois motivos:
- **a Etapa 32 vem primeiro** porque todo o resto supõe um hub sem agentes;
- **a rede de segurança (33) vem antes das ferramentas próprias (34)** porque autonomia só vale se
  der para desfazer.

### Etapa 32. Sem agentes (feita, D84)

É o maior pedaço: a palavra "agente" aparece em cerca de 160 arquivos do código (73 no painel, 36 no
núcleo, 34 no servidor).

- [x] Cada etapa do fluxo vira uma parte: objetivo, instruções, IA (automática ou escolhida) e
      ferramentas
- [x] As tarefas que existem migram sozinhas (com cópia do banco antes, como em toda migração), e as
      instruções do agente entram na parte
- [x] Sai do painel: Equipe, a página do agente, os personagens e o "@Agente". Entra a página IAs
- [x] Tom, regras e assinatura viram preferências gerais
- [x] Os textos dos agentes nativos viram receitas internas do planejador
- [x] Pacotes do tipo agente: o hub avisa e não instala. O `hubagentes criar agente` sai do SDK
- [x] As Operações (D60) deixam de ter um agente como dono
- [x] O nome que aparece passa a ser **HUD de Criação** (§8). README, docs e textos do app sem
      agentes

**Pronto quando:** as tarefas de antes rodam igual e nenhuma tela fala de agente.

### Etapa 33. A rede de segurança (feita, D85)

- [x] Cópia antes de cada parte que mexe em arquivos (commit numa pasta com Git), o que mudou e o
      "Desfazer"
- [x] Envios com proteção contra repetição e o estado "não sei se foi", começando pelo e-mail

**Pronto quando:**
- uma parte que estraga um arquivo se desfaz com um clique;
- um e-mail não sai duas vezes, nem com "Tentar de novo".

### Etapa 34. Cada IA com as ferramentas dela (feita, D86)

- [x] A tabela do que cada IA tem (§5.2), usada na escolha da IA e nas instruções
- [x] O Claude Code com as ferramentas próprias e os pedidos de permissão no cartão do hub
- [x] O hub entrega só o que a IA não tem. As conexões, para todas

**Pronto quando:** o Claude Code edita e roda comandos na pasta da parte, e cada pedido de permissão
aparece no cartão.

### Etapa 35. Ferramentas de escritório do hub (feita, D87)

- [x] Gráfico (barras, linhas, pizza) a partir de uma tabela, em SVG
- [x] Relatório e apresentação em PDF, com os gráficos
- [x] Ler uma planilha (do computador ou do Drive) a cada execução e calcular nela

**Pronto quando:** qualquer IA, até a do Ollama, monta o PDF do exemplo com os números conferidos.

### Etapa 36. O que falta, resolvido no plano (feita, D88)

- [x] Conferir cada necessidade antes de mostrar o plano (§5.3)
- [x] "Conectar" dentro do plano: Notion, Slack, e-mail e o Google como está hoje
- [x] Quando não há solução, dizer o que falta e o caminho
- [x] O Google Planilhas e o Google com um clique ficam para depois da implementação (§8): o plano
  diz que falta e o caminho de hoje

**Pronto quando:** pedir algo que usa uma conta não conectada leva ao botão certo, sem sair do
plano.

### Etapa 37. O planejador novo e a tela simples

- [x] Poucas perguntas, juntas, e só o que impede o plano (D89)
- [x] O plano em frases curtas, mudado falando, com "quem faz" num detalhe (D89)
- [x] Aprovar só quando há risco (§4) (D90)
- [x] Tudo é Tarefa (agendada ou por gatilho quando repete). A entrega primeiro, o caminho recolhido (D91; o horário e os gatilhos dentro da tarefa são a Etapa 38)
- [x] O contexto de uma tarefa sem projeto, e a nota de contexto nas IAs com ferramentas próprias (§5.4) (D92)
- [x] O primeiro uso revisto, até uma IA funcionando (§7, risco 1) (D92)

**Pronto quando:** o pedido do exemplo vira o plano do §3 com no máximo três perguntas.

### Etapa 38. Tarefas que começam sozinhas

Hoje existem duas coisas: a tarefa agendada e as Operações, com os gatilhos de arquivo novo numa
pasta, commit, outra tarefa que terminou e limite de falhas (D60). Na v0.5 as duas viram uma só:
**uma tarefa que começa por um horário ou por um gatilho.**

- [x] O horário e os gatilhos das Operações dentro da própria tarefa (a página Operações vira uma
      lista das tarefas que começam sozinhas) (D96)
- [x] O plano aprovado vira o modelo, e cada execução segue o modelo (D94)
- [x] Horário perdido: rodar, pular ou perguntar (hoje roda uma vez) (D93)
- [x] A execução anterior ainda rodando: esperar ou pular (D93)
- [x] Fuso e horário de verão explícitos (D93)
- [x] O aviso de pronto, com a entrega, e o histórico simples (cada segunda, o que saiu) (D95)

**Pronto quando:** a tarefa do exemplo roda quatro segundas seguidas (no teste, com o relógio
adiantado) sem pedir nada depois da primeira.

### Etapa 39. A conferência

- [x] Os critérios de pronto de cada parte conferidos pelo hub (§5.5, D98)
- [x] Os números do texto conferidos com os dados (D97)
- [x] A revisão por outra IA quando vale a pena (o que era do Hex) (D99)

**Pronto quando:** um insight com um número que não está na planilha volta para a IA corrigir.

### Etapa 40. O exemplo de ponta a ponta

- [x] O exemplo do §3 num teste, com uma planilha e uma IA de mentira (D100)
- [ ] Uma versão de teste para o Gabriel rodar com a planilha e as IAs dele: a 0.2.0-beta.9, com o guia [teste-report-semanal.md](teste-report-semanal.md)

**Pronto quando:** o Gabriel agenda o exemplo sem ajuda e recebe o PDF na segunda.

### Etapa 41. O que a versão de teste pediu

- [x] As cópias do próprio hub, sem Git, para o Windows limpo ter o "Desfazer" (D101)

### Etapas 42 a 45. Como usar o CLI direto (D103, depois do teste no Windows)

O Gabriel testou a beta.9 numa máquina Windows limpa. O que pediu (2026-12-17), com o protótipo
aprovado (telas Conectar, Plano e Execução):

**Etapa 42. O hub instala, acha e faz o login das IAs de terminal**
- [x] Achar antes de instalar: as pastas oficiais, npm (nvm, Volta, pnpm, bun), Homebrew, WinGet e
  o PATH; uma cópia escolhida e guardada; as outras aparecem como "outras cópias" (D103)
- [x] Instalar pelo instalador oficial, na pasta que o hub manda; o progresso com as linhas do
  instalador (D103)
- [x] Entrar pelo navegador: o hub lê o endereço, o painel abre, e o código da página é colado no
  hub; sem dar pelo painel, o login abre numa janela de terminal (D103)
- [x] O painel: Codex, Claude Code e Antigravity como as três primeiras opções, com Instalar,
  Entrar e as cópias (a tela Conectar do protótipo) (D104)

**Etapa 43. O Antigravity pelo `agy`**
- [x] O motor pelo CLI oficial do Google (`agy`), no lugar do SDK em Python com a chave do Gemini
  (D104)
- [x] Tirar o Python do instalador (com o OK do Gabriel, 2026-12-17)

**Etapa 44. O plano em cartões**
- [x] Um cartão para a tarefa simples; cartões em sequência (e o canvas, se quiser) para a longa
  (D105)
- [x] A IA e o modelo de cada etapa, em seletores só de texto (o atual, com um fundo leve);
  todas começam em "Automático"; os modelos vêm de cada CLI (D105)

**Etapa 45. A execução e a conversa como no terminal**
- [x] O que as IAs de terminal fazem chega ao hub: os comandos e os arquivos do Codex, a lista de
  afazeres (Codex e Claude Code) e o uso do contexto; as cópias contam as linhas (+N −N) (D107)
- [x] A visão de terminal durante a execução: os arquivos lidos e editados (+N −N), a lista de
  afazeres, a animação de "pensando" e o rodapé (IA · modelo · contexto · arquivos mudados); a
  pessoa alterna para as Etapas, e o canvas continua na aba Fluxo. O recado para a IA ficou na
  Etapa 46 (D108)

**Etapa 46. Conversar, perguntar e pedir (D106)**
- [x] O hub lê a intenção de cada mensagem (conversa, tarefa, recado, mudar o plano), pelas
  palavras, com a troca a um clique (D106)
- [x] A conversa responde pela mesma IA das etapas, sem nada que mude algo, com o contexto da
  tarefa; fica na conversa da tarefa ou, no início, guardada no hub (D109)
- [x] Durante a execução, o recado vai para a IA (a etapa recomeça na mesma sessão) e a pergunta
  é respondida sem parar; depois da entrega, discutir, continuar ou mudar a rota (D110)

### Mais tarde

O que vem depois da Etapa 46 está no [plano da v0.6](plano-v0.6.md) (D111).

- Mapear o ACP: um conector genérico para IAs novas, sem escrever cada adaptador à mão (D102).
- Ferramentas para quem programa começando: ver o que a IA mudou no código, linha a linha (D102).
- Gatilhos novos: um e-mail novo e um webhook. Arquivo numa pasta, commit e outra tarefa já existem (D60).
- Entregar o resultado onde a pessoa está (Slack, e-mail), como faz o Hermes Agent (§9).
- O Google Planilhas e o Google com um clique (§8).
- Uma IA cria a extensão que falta pelo SDK, e você revisa antes de instalar.
- Pastas separadas para partes em paralelo que escrevem nas mesmas coisas (worktrees, para código).
- O Antigravity com as ferramentas próprias.

## 7. Riscos

1. **O maior obstáculo não é o hub: é ter uma IA conectada.**
   - O Claude Code e o Codex pedem instalar e entrar.
   - A API cobra por uso.
   - O Ollama precisa de um computador bom.

   Para a pessoa de escritório, o primeiro uso precisa chegar a uma IA funcionando em poucos passos.
   O primeiro uso da D33 e da D44 é revisto na Etapa 37.
2. **O Google pede hoje um cliente criado pela própria pessoa (D63).** Para quem não é técnico, isso
   é uma barreira.
   - Conectar com um clique pede um cliente do hub, aprovado pelo Google.
   - Os escopos do Gmail e do Drive passam por verificação, e alguns também por uma avaliação de
     segurança, com tempo e custo.

   Enquanto isso, a planilha pode vir do computador.
3. **Sem os agentes, três coisas se perdem:**
   - **o tom por papel:** vira preferência geral;
   - **as permissões padrão por papel:** passam a ser por tarefa e por parte;
   - **os pacotes de agentes de terceiros:** deixam de existir.
4. **Uma combinação pede cuidado:** tarefa agendada sem ninguém olhando, IA com as ferramentas próprias e
   conteúdo de fora. O §5.6 trata disso, e as tarefas agendadas começam pedindo as permissões.
5. **A IA erra números.** Por isso calcular e desenhar ficam com o hub, e a conferência checa o
   texto.
6. **A Etapa 32 é grande.** Ela mexe em boa parte do código e dos cerca de 760 testes. Vai em
   partes, com os testes passando a cada commit.
7. **Custo:** uma tarefa agendada com IA paga gasta toda semana.
   - Antes de agendar, o plano mostra a estimativa, a partir do que o Desempenho já mediu.
   - Cada tarefa agendada tem um teto de gasto.

## 8. Decisões

### Do Gabriel (2026-12-09)

- Os agentes saem.
- O hub coordena várias IAs e divide o trabalho quando precisa.
- As ferramentas próprias da IA vêm primeiro, e o hub entrega o que falta.
- O hub resolve as conexões e autorizações que faltam, ou criamos a solução.
- Para a pessoa de escritório: simples na frente, complexo por baixo.
- **Toda a implementação primeiro (32 → 40).** Depois, as ferramentas e conexões, a começar pelo
  Google.
- **As IAs principais são o Codex, o Claude Code e o Antigravity,** pela facilidade de instalar e
  conectar. São as primeiras do primeiro uso e da escolha automática. O Claude pela API e o Ollama
  continuam funcionando, como alternativas.
- **O nome passa a ser HUD de Criação.**
  - Muda o nome que a pessoa vê: o app, a janela, as telas e os documentos.
  - O nome técnico fica por enquanto, porque trocar quebraria a atualização de quem já instalou e
    separaria os dados: o identificador do instalador, a pasta de dados, as variáveis
    `HUBAGENTES_*`, a linha de comando `hubagentes` e os pacotes `@hubagentes/*`.
- **O termo continua sendo Tarefas,** no espírito do Getting Things Done. A que repete é uma tarefa
  agendada ou com gatilho.

### Seguindo as recomendações (dá para mudar)

- A base fica TypeScript, Electron e SQLite.
- O contexto continua na pasta `.hubagentes/` do projeto (D55, D56). Uma tarefa sem projeto ganha
  o contexto dela no hub. O hub não escreve `AGENTS.md` nem `CLAUDE.md` na pasta da pessoa.
- Aprovar só quando há risco.

### Em aberto (depois da implementação)

1. **O Google para quem não é técnico:** pedir ao Google a verificação de um cliente do hub (com
   tempo e custo), ou seguir com o cliente da própria pessoa e com os arquivos do computador?
2. **Os gatilhos novos** (e-mail novo, webhook): quando entram, e qual vem primeiro?
3. **O nome técnico:** trocar também `hubagentes` (instalador, pasta de dados, linha de comando),
   com uma migração que leve os dados e a atualização junto?

## 9. O Hermes Agent, para comparar

O Gabriel achou um projeto parecido com o que o hub quer ser, mas com outro escopo: o Hermes Agent,
da Nous Research. É um agente de código aberto (licença MIT), lançado em 2026. Pelas fontes
consultadas em 2026-12-09:
- **é um agente só,** que roda o próprio laço com o modelo que a pessoa escolher (pela conta da Nous,
  pelo OpenRouter ou por um endereço próprio);
- **tem um agendador** em que a pessoa descreve o trabalho em texto: relatório diário, auditoria
  semanal…;
- **entrega o resultado onde a pessoa está:** Telegram, Discord, Slack, WhatsApp ou o terminal;
- **guarda memória e skills** entre as conversas.

**A diferença para o HUD de Criação:**

| | Hermes Agent | HUD de Criação |
|---|---|---|
| Quem trabalha | O próprio Hermes, com um modelo pela API | O Codex, o Claude Code e o Antigravity da pessoa, cada um com as ferramentas dele |
| Várias IAs | Troca o modelo do agente | Divide a tarefa e põe uma IA em cada parte |
| Onde se usa | Terminal e aplicativos de mensagem | Um app para a pessoa de escritório |
| Conexões | As do Hermes | Um lugar só, que serve a todas as IAs |

**O que vale trazer:**
- **a entrega onde a pessoa está:** o aviso de pronto da Etapa 38 também por Slack ou e-mail
  ("Mais tarde");
- **descrever o agendamento em texto:** o hub já faz isso (D37);
- **as skills que vêm do uso:** uma tarefa que deu certo vira um passo a passo reaproveitável. Fica
  para depois.

**O que não vale trazer:** ser um agente próprio. O hub coordena os agentes que a pessoa já tem.

Fontes:
- [Hermes Agent, site oficial](https://hermes-agent.nousresearch.com/)
- [Documentação](https://hermes-agent.nousresearch.com/docs)
- [Agendamento (resumo da documentação)](https://www.greptile.com/grepository/nousresearch/hermes-agent/docs/scheduled-automation)
