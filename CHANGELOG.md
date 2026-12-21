# Mudanças

As versões seguem o formato `maior.menor.correção`. Durante o beta, levam `-beta.N`
(`0.2.0-beta.1`, `0.2.0-beta.2`…) e saem no canal beta. As decisões por trás de cada mudança
estão em [docs/decisoes.md](docs/decisoes.md) (o número D entre parênteses).

## Próxima versão

- **Um e-mail começa a tarefa (D124).** Em "Começa sozinha…" ou em Programado no projeto, escolha
  "chegar um e-mail" e diga o remetente, uma palavra do assunto ou os dois. O hub lê o Gmail pela conexão
  do Google em Ferramentas, só lendo, a cada 2 minutos. Só conta o que chega depois de ligar.
- **Outro programa começa a tarefa (D124).** "Outro programa chamar (webhook)" cria um endereço e uma
  chave, que aparece uma vez, com um exemplo pronto para copiar. Só programas deste computador chamam,
  como um n8n ou um script, até 30 vezes por hora. Com a tarefa ocupada, a chamada espera na fila.
- **O que vem de fora não manda na IA.** O texto do e-mail ou do webhook chega marcado como texto de fora,
  e nessas execuções o "Permitir tudo nesta conversa" não vale.
- **Os anexos do e-mail ainda não** vão para a pasta: as ferramentas oficiais do Gmail não os baixam.
- **"Entregar em" no plano (D125).** No pé do plano, escolha onde o resultado vai: só na pasta, um
  e-mail, um canal do Slack ou uma página do Notion. A escolha vira a última etapa, com o destino escrito,
  e o envio pede a sua confirmação, como sempre. A IA também propõe a entrega quando o pedido diz "e me
  mande por e-mail".
- **Desfazer um arquivo só (D126).** Na lista do que uma etapa mudou, cada arquivo tem "desfazer": volta
  aquele arquivo e deixa o resto.
- **Etapas juntas num repositório Git, cada uma na sua pasta (D127).** Quando duas etapas rodam ao mesmo
  tempo numa pasta com Git, cada uma trabalha numa pasta separada (um worktree), e o hub traz o resultado
  de volta. Se as duas mexeram no mesmo arquivo, a versão da segunda fica ao lado, com um aviso, em vez de
  uma apagar a outra. O seu repositório não ganha commit nem branch.
- **O app instalado se chama EQUINOX (D128):** o instalador, o atalho e a entrada em "Aplicativos
  instalados". Quem atualiza continua na mesma pasta, com os mesmos dados e configurações.
- **Fluxos do n8n (D129).** Em Ferramentas › Fluxo do n8n, ponha o endereço do webhook de um fluxo, o que
  ele faz e, se ele pedir, uma chave. As etapas podem chamar o fluxo e usar a resposta dele. Cada chamada
  mostra o que vai e pede a sua confirmação, a não ser que você escolha "vai sem perguntar". O caminho
  contrário, o n8n começando uma tarefa, usa o webhook da tarefa. O passo a passo dos dois está em
  `docs/n8n.md`. Ainda não testado com um n8n de verdade.
- **Skills (D130).** A página Skills mostra as skills (pastas com um `SKILL.md`) que o Claude Code, o Codex
  e o Antigravity têm na sua pasta pessoal. Na página do projeto, "Skills › Pôr" copia uma delas para o
  projeto, onde as três IAs procuram. As etapas no Claude Code agora podem usar as skills (antes ficavam
  de fora da lista de ferramentas).

## 0.2.0-beta.12 (2026-12-20)

O novo visual e o novo nome, EQUINOX (D117 a D119), os projetos em cards (D120), o "quando chegar um arquivo" mais confiável (D122) e as correções do teste do beta.11 no Windows, com
o Codex (D115 e D116).

- **O app se chama EQUINOX,** com o símbolo ◈. Os seus dados, o instalador e a conexão MCP não mudam
  de nome.
- **Visual novo, de terminal:** preto, branco e cinzas escuros. Nada é separado por linha: só pelo
  espaço e pelo tom. O verde marca só o detalhe que está vivo (o símbolo, o que trabalha, o que deu
  certo), e os logos das IAs e dos serviços ficam em cores. O tema claro está no pé do menu.
- **Menu recolhido:** abre ao passar o mouse, com conversas, projetos e agendado. "fixar" deixa
  aberto.
- **"O que faremos hoje?":** a tela inicial tem o símbolo, a pergunta e poucas pílulas: o que espera
  você, as últimas conversas, o próximo horário e o projeto que mudou. O campo fica na base.
- **A conversa sobe da base:** o campo fica preso embaixo, e os pedidos de confirmação aparecem logo
  em cima dele.
- **"Terminal | Etapas" em cada tarefa:** o terminal mostra o que cada IA lê, cria e roda. Em Etapas,
  cada uma é um card, na ordem, e o clique leva à etapa no terminal. O canvas saiu.
- **Nomes curtos:** "Quero que você crie uma planilha de vendas…" vira "Planilha de vendas", na
  conversa e na pasta. O nome que você escreve vale mais. As conversas antigas ganham um nome curto e
  ficam na mesma pasta.
- **Agendado** mostra o que rodou sozinho desde a sua última visita, com o que precisa de você em cima.
- **Projetos em cards (D120).** Cada projeto é uma pasta do computador e tem uma página com:
  - o campo para uma conversa nova e as conversas recentes;
  - **Instruções,** que toda IA segue naquele projeto;
  - **Contexto,** com arquivos de consulta que vão junto com todo pedido;
  - **Programado,** para criar ali mesmo uma tarefa que roda num horário ou quando chega um arquivo.
- **"Quando chegar um arquivo" mais confiável (D122):**
  - olha também as subpastas, até 3 níveis;
  - espera o arquivo terminar de chegar;
  - o que chega enquanto a tarefa roda não se perde mais;
  - se a própria tarefa salva o arquivo que a dispara, o hub para na segunda vez e mostra o motivo;
  - dá para pedir por texto: "quando chegar um .csv na pasta entrada, compare as vendas" vira um plano com
    "Agendar".
- **O projeto à vista na conversa:** o topo mostra "projeto / conversa", e o campo escolhe o projeto num
  menu.
- **Conectar virou duas páginas:** IAs e Ferramentas.
- **Corrigido:** o texto interno do plano aparecia na tela enquanto a IA escrevia, e renomear uma
  conversa depois de uma execução trocava a pasta dela.

- **Uma etapa que não terminou nunca aparece como feita:**
  - a IA diz o que faltou e o hub pede mais uma tentativa sozinho, com a causa do erro;
  - se não der, a etapa espera você com "Não terminou: …", "Tentar de novo" e o Desfazer dela;
  - se a conexão cai no meio do trabalho, a IA continua de onde estava.
- **O Codex e as outras IAs de terminal recebem do hub** o PDF, o Word, o Excel, os gráficos e as
  contas em planilha. Antes, a etapa do PDF parava por falta de um conversor.
- **Números:** o hub lê a coluna inteira antes de decidir se o ponto é decimal ou de milhar. Antes,
  "1234.56" virava texto, e os totais não batiam.
- **"Permitir tudo nesta conversa":**
  - um clique para de perguntar sobre pastas e comandos;
  - enviar e-mail, publicar e pedir administrador continuam perguntando;
  - o Codex não pergunta mais pelo que faz dentro da pasta da conversa.
- **Os arquivos abrem da conversa:** nas linhas "Criou" e "Editou", no texto das IAs e numa lista no
  fim da execução, com "Abrir a pasta". Scripts e programas só aparecem na pasta, sem rodar.
- **O registro mais curto:** cada comando numa linha, sem o PowerShell em volta. Um clique abre o
  comando e a saída inteiros.
- **O log da conversa** em ⋯ › "Baixar o log", com tudo o que foi pedido, rodado e respondido. A IA
  da conversa também passa a ver os erros das execuções.
- **O e-mail que falta conectar** é avisado já no plano.
- **Qual IA faz cada etapa, sempre à vista (D116):**
  - no plano, o Automático mostra a IA que vai rodar ("Codex auto");
  - na execução, o logo e o nome da IA ficam em cada etapa, e embaixo, quem trabalha agora;
  - no fim, um resumo: "Codex: etapas 1, 3 e 4 · Claude Code: etapa 2";
  - o Codex tem um nome só em todo lugar (antes, às vezes aparecia como "ChatGPT").

## 0.2.0-beta.11 (2026-12-19)

O hub vira a camada que une as suas IAs (D114). Você conversa, a IA responde ou planeja, e o
trabalho vai para um ou mais modelos, como num CLI. O roteiro de teste está em `docs/teste-v1.md`,
no repositório.

- **Um painel novo, do zero, com o visual aprovado no protótipo:**
  - **Nova conversa:** o campo escuro, com a IA, o modelo, a pasta e os anexos.
  - **A conversa:** o pedido, a resposta, o plano e a execução, tudo na ordem.
  - **Conectar:** as IAs da sua conta, os outros jeitos de conectar e os serviços.
- **A IA da conversa decide:**
  - para uma pergunta, ela responde;
  - para um trabalho, ela propõe um plano.
  - Sem perguntas antes de começar. "Crie uma planilha fictícia" agora cria a planilha, em vez
    de procurar um arquivo que não existe.
- **O plano em cartões ou em canvas:** a IA e o modelo de cada etapa, "Mudar o plano",
  "Começar" ou "Agendar".
- **A execução como no terminal:**
  - cada etapa com a IA, o modelo, o tempo, o que leu, criou, editou e rodou, e os afazeres;
  - o recado durante a execução, e esc para parar;
  - "Tentar de novo" ou outra IA quando uma etapa falha;
  - o rodapé com o contexto e os arquivos mudados;
  - a vista Etapas, com as que rodam juntas na mesma coluna.
- **Só o essencial de limite:**
  - na pasta da conversa, a IA é livre;
  - a confirmação vale só para enviar algo para fora e para mexer fora da pasta;
  - tudo tem "Desfazer". Etapas ao mesmo tempo desfazem só o que cada uma escreveu.
- **Continuam:** o agendamento e os gatilhos (no menu ⋯ › "Começa sozinha…"), o hub como servidor
  MCP (ferramentas novas: `nova_conversa`, `mandar_mensagem`, `comecar_plano`...) e todas as
  conexões.
- **Saíram:**
  - o caderno da empresa, as receitas e os agentes;
  - os pacotes, as extensões e o SDK;
  - os projetos, Desempenho e Comparar IAs;
  - o modo sem hub;
  - a conferência dos números e a revisão obrigatória.
- **Os dados de antes não passam para o banco novo (`hub.db`).** O arquivo antigo fica onde está.

## 0.2.0-beta.10 (2026-12-18)

A versão de teste das IAs da sua conta: o hub instala e faz o login delas, mostra o trabalho como
no terminal e separa a conversa do trabalho. O teste dela está em `docs/teste-beta10.md`, no
repositório.

- **O hub instala e faz o login das IAs da sua conta (D103, D104):**
  - **Codex, Claude Code e Antigravity são as três primeiras opções,** no primeiro uso e na
    página IAs. Cada uma tem um botão só: Instalar, Entrar no navegador ou Conectado.
  - **Antes de instalar, o hub procura onde a IA já está:** a pasta do instalador oficial, as do
    npm (nvm, Volta, pnpm, bun), Homebrew, WinGet e o PATH. Achando uma cópia que funciona, usa
    essa e guarda o caminho; as outras aparecem como "outras cópias", com "Usar esta".
  - **"Instalar" roda o instalador oficial** na pasta que o hub escolhe (a oficial de cada IA) e
    mostra as linhas dele enquanto instala.
  - **"Entrar no navegador" abre o login da própria IA.** Se a página mostrar um código, você cola
    no hub. Se não der pelo painel, "Entrar pelo terminal" abre uma janela com o login.
- **O plano em cartões (D105):**
  - **Um pedido simples vira um cartão. Um pedido dividido vira cartões em sequência,** com
    "Cartões | Canvas" para ver o fluxo na horizontal.
  - **Cada etapa tem a IA e o modelo em seletores discretos.** Começam em "Automático"; um
    clique mostra as IAs conectadas e os modelos de cada uma. Os modelos vêm da própria IA: o
    Codex lista os da sua conta, e o `agy` os dele.
  - **O modelo escolhido para o Codex agora vale:** antes, o Codex sempre usava o padrão da conta.
- **O Antigravity agora é o `agy`, o CLI do Google (D104):** entra com a sua conta Google, sem
  chave do Gemini. Os modelos vêm do próprio `agy`. Continua experimental.
- **O instalador ficou sem o Python:** nada mais usava o Python embutido depois do `agy`.
- **A execução como no terminal (D107, D108):**
  - **O que a IA faz aparece linha a linha:** os arquivos lidos, editados (com +N −N) e criados,
    e os comandos, com "falhou" em vermelho. Clicar na linha abre o diff ou a saída do comando.
  - **A lista de afazeres da IA,** o texto dela chegando, o "pensando" animado com os segundos e
    "parar (Esc)", e as permissões dentro da etapa.
  - **No fim, o rodapé:** IA · modelo · contexto ocupado · arquivos mudados.
  - **"Terminal | Etapas"** troca para a visão de antes, e a escolha fica guardada.
- **Conversar, perguntar e pedir (D106, D109, D110):**
  - **O hub lê cada mensagem e separa a conversa do trabalho,** pelas palavras e sem chamar uma
    IA. Ao lado do botão aparece "Responder" ou "Fazer como tarefa", e um clique troca.
  - **Uma pergunta, uma ideia ou uma dúvida é respondida na hora,** pela mesma IA das etapas, sem
    nada que mude algo: sem plano, sem arquivos e sem comandos.
  - **No início, a conversa fica acima da caixa,** guardada no hub, com as últimas para retomar.
    Cada resposta tem "Fazer como tarefa", que leva junto o que foi conversado.
  - **Numa tarefa,** perguntas e respostas ficam entre as execuções, e a próxima execução recebe o
    que foi conversado.
  - **Durante a execução, o campo vira "Recado para a IA":** a pergunta é respondida sem parar, e
    o recado faz a etapa recomeçar na hora, já com ele (na mesma sessão no Codex e no Claude Code).
    As próximas etapas também recebem.

## 0.2.0-beta.9 (2026-12-14)

A versão de teste da v0.5: o hub coordena as IAs que você já usa, sem agentes. O teste dela é o
report semanal com a sua planilha, descrito em `docs/teste-report-semanal.md`, no repositório.

- **HUD de Criação, sem agentes (D82, D83, D84):**
  - **O app muda de nome na tela:** HUD de Criação. A pasta de dados, os instaladores e a linha de
    comando continuam `hubagentes`, e a atualização segue normal.
  - **Cada etapa do fluxo é uma parte:** título, instruções, tipo de trabalho, a IA (a escolhida
    pelo hub ou uma que você fixa) e as ferramentas. A IA de cada parte muda no inspetor ou no
    painel da tarefa (aba Partes).
  - **Saem a Equipe, a página de cada agente, os personagens e o "@Agente".** Entram as páginas
    IAs e Preferências. Tom, regras, assinatura e as respostas de cada tipo de trabalho ficam nas
    Preferências e valem para tudo.
  - **As suas tarefas migram sozinhas,** com uma cópia do banco antes: cada bloco de agente vira
    uma parte, e os ajustes de cada agente (tom, regras, respostas, a IA escolhida, a autonomia) vão
    para as Preferências, as partes e as tarefas. As conversas ficam inteiras.
  - **As skills instaladas valem para todas as partes.** Pacotes de agente não se instalam mais:
    o hub explica como transformar o que o agente sabia numa skill ou numa ferramenta.
- **A rede de segurança (D85, D101):**
  - **"Desfazer" o que uma parte mudou:** antes de cada parte que pode mudar arquivos, o hub guarda
    uma cópia das pastas liberadas para escrita. No fim, a conversa mostra os arquivos novos, mudados
    e apagados, com o "Desfazer". O que você mudou depois fica como está.
  - **As cópias são do próprio hub, sem precisar do Git** (no Windows também): cada conteúdo é
    guardado uma vez só, e uma subpasta que não mudou não ocupa nada na cópia seguinte. Os
    .gitignore da pasta valem, e o Git dela, se houver, fica intocado.
  - **Um e-mail não sai duas vezes na mesma execução:** nem com "Tentar de novo", nem trocando de
    IA, nem pelo "Enviar agora" depois de a IA ter enviado. A IA fica sabendo que já saiu e segue.
  - **"Não sei se saiu":** se a conexão cair no meio do envio, o hub não tenta sozinho. Você confere
    na caixa de saída e escolhe entre "Enviar de novo" e "Já saiu, não enviar".
- **Cada IA com as ferramentas dela (D86):**
  - **O Claude Code usa as ferramentas dele** para ler, editar, rodar comandos e pesquisar, na
    pasta da parte e nas outras pastas liberadas. Cada pedido de permissão passa pelo hub, que
    decide pelas suas regras e, quando precisa, pergunta no cartão da conversa. Commit, push,
    apagar pastas e `sudo` sempre perguntam, com o comando à vista.
  - **Cada uso aparece na conversa** como os das ferramentas do hub ("Editou README.md" com o que
    mudou, "Rodou `npm test`" com a saída).
  - **Na escolha da IA,** numa parte de código, conta a IA que edita e roda comandos sozinha.
  - **Com um serviço em manual,** a parte usa as ferramentas do hub, e cada uso espera você.
- **Gráficos e PDF de apresentação (D87):**
  - **Gráfico de barras, linhas ou pizza** a partir de uma planilha ou de uma tabela. O hub faz a
    conta e o desenho, então os números saem certos com qualquer IA, até uma pequena no Ollama. O
    gráfico fica em `Resultados/graficos` da tarefa e abre no visualizador.
  - **Relatório e apresentação em PDF com os gráficos:** a apresentação sai em A4 deitado, um slide
    por título. O botão "PDF" do resultado e o PDF anexado ao e-mail também levam os gráficos.
  - **A planilha é lida de novo a cada execução,** do computador ou do Google Drive (pelo link).
  - **A pasta Resultados da tarefa:** salvar lá não pede permissão e nunca apaga um arquivo que já
    existe (o novo vira "x (2)").
- **O que falta, resolvido no plano (D88):**
  - **O plano confere o que o pedido precisa** antes de você começar: o e-mail, o Google (Gmail,
    Agenda, Drive), o Notion, o Slack, a busca na web, a planilha, o gráfico, o PDF e o código.
  - **"Conectar" no próprio plano:** se uma conta não está conectada, o botão abre o formulário ali
    mesmo, e o plano continua onde estava. Cada linha diz o que acontece se começar sem ela.
  - **Quando o hub não tem a ferramenta** (WhatsApp, Trello, Instagram…), o plano diz o que falta e
    o caminho: uma extensão ou um servidor MCP de fora.
- **O planejador novo (D89):**
  - **O relatório de dados sai sempre do mesmo jeito:** "puxe os dados da planilha de vendas toda
    segunda e gere uma apresentação em PDF com os gráficos e os insights" vira ler a planilha,
    calcular, fazer os gráficos, escrever os insights e montar o PDF nos Resultados.
  - **No máximo três perguntas, juntas, no próprio plano:** onde está a planilha, se atualiza um
    arquivo ou faz um novo, que horas. O que já veio no pedido não é perguntado.
  - **Mudar o plano falando:** "faça às 9h", "só às sextas", "mande também para a Ana", "sem os
    gráficos", "use o Claude nos insights".
- **Aprovar só quando há risco (D90):** um pedido sem risco começa sozinho em 3 segundos (dá para
  esperar). Quando o plano envia algo, repete sozinho, apaga, publica ou usa uma IA paga por uso, o
  cartão pede o seu OK e diz por quê. Para confirmar sempre: IAs › Avançado › "Pedir o meu OK em
  todo plano".
- **A entrega primeiro (D91):** a execução terminada mostra o resultado no topo. As etapas ficam
  recolhidas em "Como foi feito", a um clique. A aba "Atividade" da tarefa virou "Histórico".
- **O contexto sem projeto (D92):** no trabalho dividido, cada parte recebe o pedido e o que as
  outras já entregaram, também no Claude Code, no Codex e no Antigravity.
- **O primeiro uso mais curto (D92):** o hub recomenda um caminho pelo que achou no computador
  (sem nada instalado, o OpenRouter, grátis). Logo abaixo vêm o Claude, o ChatGPT e o Antigravity,
  este num clique com a chave do Gemini. O resto fica em "Outros jeitos".
- **Horários mais claros (D93):** a tarefa agendada segue o relógio do fuso dela, com o horário de
  verão. Na aba Agendamento você escolhe o que fazer com um horário perdido (rodar, pular ou
  perguntar) e quando a execução anterior ainda não terminou (pular ou esperar).
- **O plano aprovado é o modelo (D94):** ao agendar, o plano fica guardado na tarefa, e cada
  execução pelo horário segue as mesmas etapas. A aba Plano mostra esse plano.
- **O aviso de pronto e o que saiu (D95):** quando uma execução que começou sozinha termina, o
  HUD avisa com a entrega ("ficou pronta" e a primeira linha ou os arquivos) e um "Ver" que abre a
  execução. Também dá para ligar a notificação do computador. A aba Agendamento ganhou "O que
  saiu", com cada execução que terminou e a entrega dela.
- **Os gatilhos moram na tarefa (D96):** na aba Agendamento, "Começa sozinha quando…" adiciona um
  gatilho: um arquivo numa pasta, outra tarefa que terminou, um commit novo ou falhas demais. A
  página Operações virou "Começam sozinhas": a lista das tarefas que começam pelo horário ou por um
  gatilho, com o que aconteceu e quanto gastou. Pausar a tarefa pausa também os gatilhos dela.
- **A conferência dos números (D97):** quando uma IA entrega um texto sobre dados, o hub confere
  cada número com os dados (a planilha, as consultas, as entregas anteriores e as contas simples
  com eles). Um número que não está lá volta para a IA corrigir, e a conversa diz quais. Depois de
  duas voltas, a entrega segue com um aviso dos números a conferir.
- **Os critérios de pronto conferidos pelo hub (D98):** antes de aceitar uma entrega, o hub confere
  sozinho:
  - se os arquivos salvos abrem;
  - se o PDF tem as páginas e os gráficos que o texto cita;
  - se os arquivos do registro da etapa mudaram de verdade;
  - numa parte que mexeu em código, se os testes do projeto passam (o hub roda).

  O que não passa volta para a IA com o motivo, e a entrega mostra o que foi conferido.
- **Outra IA revisa quando vale a pena (D99):** quando o pedido pede revisão, ou quando o trabalho
  é escrever um texto importante (contrato, proposta, comunicado, carta…), o plano ganha uma
  revisão feita por uma IA diferente da que escreveu. "Sem revisão" no pedido dispensa. Dá para
  desligar a dos textos importantes em IAs > Avançado.
- **O PDF no aviso de pronto, e o aviso quando algo falha (D100):** o "O que saiu" mostra o
  arquivo que a IA entregou (o PDF do report), que abre com um clique, e o aviso de pronto diz qual
  é. Uma execução que começou sozinha e parou também avisa: a IA falhou, uma parte espera a sua
  permissão ou o tempo acabou. O aviso diz o quê e o que fazer.

## 0.2.0-beta.8 (2026-12-09)

A 0.2.0-beta.7 não chegou a sair: o instalador do Windows parou num teste do Antigravity (no
Windows, os acentos chegavam trocados ao worker), corrigido nesta versão. Tudo o que estava nela
vem aqui.

- **Ferramentas e autonomia por tarefa (D71):**
  - **Cada serviço em automático, manual ou bloqueado:** e-mail, Agenda, Drive, arquivos, pesquisa
    na web, terminal, Git e GitHub, outros servidores MCP e ajuda de colegas. No manual, cada uso
    espera você, mesmo numa pasta liberada. No bloqueado, os agentes nem recebem as ferramentas.
  - **Em três níveis:** o padrão da equipe (Ferramentas), cada agente (Equipe) e cada tarefa (no
    painel, em "Ferramentas e autonomia"). Vale o mais restrito: a tarefa nunca libera o que a
    equipe bloqueou.
  - **Por etapa:** em "Equipe e IAs", desligue ferramentas uma a uma, use um conjunto pronto ("Só
    ler e pesquisar", "Sem enviar nada para fora") ou repita em todas as etapas.
  - **No topo da tarefa,** uma pílula mostra quantos serviços estão em manual ou bloqueados.
- **Cartões de operação (D72):**
  - **Cada ação de um agente vira um cartão** na conversa: salvar um arquivo, rodar um comando,
    pesquisar, enviar. Ele mostra o estado (executando, esperando você, concluído, falhou,
    bloqueado) e muda no lugar, sem mensagens repetidas.
  - **O pedido de permissão é o próprio cartão,** aberto até você decidir. Os detalhes (o que vai
    acontecer, os parâmetros, o diff, a saída do comando) ficam recolhidos.
  - **"Parar" interrompe só a etapa,** que espera um "Tentar de novo".
- **O contrato da v0.4 nos quatro adaptadores (D73):**
  - **O Codex e o Claude Code continuam de onde pararam.** Quando você refaz uma etapa (Tentar de
    novo, depois de parar, ou na volta da revisão), a mesma IA continua a conversa dela e lembra o
    que já leu e fez. A linha da etapa diz "continuou a conversa".
  - **Na página IA,** cada cartão mostra o que a IA faz no hub: texto ao vivo, ferramentas,
    continuar a conversa, janela de contexto…
  - **Por dentro:** as quatro IAs mandam os mesmos eventos e declaram as capacidades. É a base do
    Antigravity e da comparação entre as IAs.
- **Antigravity, experimental (D74):**
  - **Uma IA nova na página IA:** o Antigravity, o motor de agentes do Google, com a sua chave do
    Gemini. Ele faz etapas inteiras com as ferramentas do hub e a permissão de sempre. As
    ferramentas próprias dele ficam desligadas.
  - **Instala com um clique.** O hub agora traz um Python dentro do instalador, e o botão
    "Instalar o Antigravity" põe a versão testada só para o hub.
  - **Continua de onde parou** quando você refaz a etapa, como o Codex e o Claude Code.
  - **Experimental:** o hub nunca o escolhe sozinho, só quando ele é a IA da equipe.
- **Comparar as IAs (D75):**
  - **No Desempenho,** marque as IAs conectadas e compare. Cada uma faz a mesma tarefa do Patch:
    achar e corrigir o erro de um projeto de demonstração, rodar os testes e documentar.
  - **O hub mede sozinho:** roda os testes originais antes e depois, e mostra o tempo, os tokens,
    as ferramentas, a mudança (com o diff) e se a IA documentou. Uma IA que muda o teste não passa
    por isso.
  - **O relatório e o código de cada IA** ficam na sua pasta de resultados, em `Comparações`.
- **A mesma etapa em várias IAs (D76):**
  - **"Fazer em várias IAs e o Hex escolhe a melhor":** em Equipe e IAs, marque de 2 a 3 IAs
    conectadas numa etapa. Elas fazem a etapa ao mesmo tempo, só lendo e pesquisando (nada é salvo
    nem enviado), e o Hex, com uma IA que não fez nenhuma versão, entrega a melhor e diz por quê.
  - **A conversa mostra todas:** "versão 1 de 2", "versão 2 de 2", cada uma com a IA que fez, e a
    escolha do Hex. Só a versão escolhida segue para as próximas etapas.
- **Notion e Slack com login (D81):**
  - **Em Ferramentas › Servidores MCP de fora, "Ligar com um clique":** o Notion abre a página de
    login dele; depois de permitir, os agentes já usam as ferramentas do Notion.
  - **O Slack pede um app seu** (um app interno do workspace, com o MCP aprovado pelo
    administrador). O painel mostra o endereço de volta para cadastrar no app e pede o Client ID.
  - **Qualquer servidor MCP por endereço que peça login** passa a mostrar "pede login", com
    Entrar e Sair da conta. Antes ele aparecia como "fora do ar".
  - **O acesso fica no cofre do sistema** e se renova sozinho antes de vencer. Se o serviço
    cortar o acesso, o servidor volta a pedir login, sem abrir nada sozinho.
- **SDK e linha de comando para criar extensões (D80):**
  - **`hubagentes criar`** faz um agente, uma skill, uma ferramenta ou uma integração pelo modelo
    pronto, já válido e com textos de exemplo para trocar.
  - **`hubagentes testar`** simula o hub sem instalar nada:
    - de um agente, mostra as instruções que a IA recebe;
    - de uma skill, o que o agente carrega;
    - de uma ferramenta ou integração, roda o código com as mesmas barreiras do hub e confere os
      casos de `testes/*.json`.
  - **`hubagentes chave`** cria a chave para assinar pacotes, sem precisar do openssl.
  - **O código das ferramentas fica mais simples:** o ajudante do SDK cuida do protocolo MCP e
    confere a entrada. A ferramenta só descreve o que recebe e faz o trabalho.
  - **Python:** escreva com o SDK oficial do MCP e ligue em Ferramentas > Servidores MCP de fora.
  - **O guia** está em docs/sdk.md: do zero ao pacote instalado.
  - **Quando o código de um pacote quebra ao ligar,** a página Extensões mostra o erro de verdade,
    e não a versão do Node.
- **Extensões com código: ferramentas e integrações (D79):**
  - **Instale uma ferramenta ou integração** pela página Extensões, como um agente ou uma skill.
    O código roda num processo separado, fora do hub, com limites: lê só a pasta dele, escreve
    só na pasta de dados dele, não abre outros programas, tem tempo e memória contados, e a rede
    fica só nos endereços que ele declarou (sem nenhum declarado, no Linux o sistema corta a rede).
  - **Antes de instalar, você vê o código por fora:** as ferramentas que os agentes vão receber, os
    limites, a rede, as credenciais e o que este computador garante. Instalar pede também a caixa
    "Confio neste pacote".
  - **No cartão do pacote:** escolha quais agentes usam as ferramentas e guarde as credenciais (vão
    para o cofre do sistema; só esse pacote recebe; remover o pacote apaga).
  - **Na tarefa:** ferramentas que só leem rodam sozinhas; as que mudam ou enviam algo perguntam a
    cada uso, mostrando o que vai sair.
  - **Para quem cria pacotes:** um servidor MCP em Node.js e um `codigo.yaml` que declara tudo; o
    `hubagentes validar` confere. Exemplo completo em `exemplos/aviso-webhook` (avisos num canal
    por webhook). O formato está em docs/hps.md.
- **Extensões: agentes e skills de fora (D78):**
  - **Uma página nova, Extensões** (em Gestão): instale um agente ou uma skill de um arquivo
    `.hubpkg` ou, para quem está criando, de uma pasta.
  - **Antes de instalar, você vê** quem entra na equipe, as permissões que o pacote pede (as novas
    marcadas), do que ele depende e se veio assinado. Nada fica ativo sem a sua aprovação, e uma
    versão nova que pedir mais pergunta de novo.
  - **Depois:** desative e ative, recarregue a pasta, volte à versão anterior ou remova. Remover
    não apaga as tarefas, os resultados nem o histórico; os agentes nativos são protegidos.
  - **Na Equipe,** os agentes instalados aparecem com a etiqueta "extensão".
  - **Para quem cria pacotes:** `hubagentes empacotar <pasta>` gera o `.hubpkg` (com `--chave`,
    assinado). O formato está em docs/hps.md.
- **Skills e a página de cada agente (D77):**
  - **Skills:** passo a passos prontos da equipe (pesquisar com fontes, resumo executivo, e-mail
    profissional, revisão de texto, conferência de números, investigação de erro). Cada agente vê
    o nome e quando usar as dele, e carrega o passo a passo quando a etapa combina. A mesma skill
    serve a vários agentes.
  - **A página de cada agente:** na Equipe, clique num agente para ver as skills dele (ligue ou
    desligue), as permissões, as rotinas (as tarefas dele, com o próximo horário) e as últimas
    entregas. "Configurar" abre as respostas, o tom, as regras e a IA, como antes.
  - **Para quem cria pacotes:** o formato `SKILL.md` (Agent Skills) num pacote HPS do tipo
    `skill`, e o `validar` da linha de comando confere skills também (veja docs/hps.md).
- **A escolha da IA aprende com o Desempenho (D76):** a IA que anda falhando perde a vez para outra
  conectada, a que quase não falha ganha preferência, e nas etapas de código conta quem corrigiu o
  projeto na comparação das IAs. O motivo aparece na etapa ("deu certo em 19 de 20 etapas").

## 0.2.0-beta.6 (2026-12-08)

- **A conversa trabalha sozinha (D68):**
  - **Nenhuma etapa espera você colar a resposta de uma IA.** Se a IA de um agente não está
    conectada, ou a equipe não tem uma IA escolhida, o hub usa a IA conectada que mais combina com
    a etapa e diz qual foi.
  - **Quando a IA de uma etapa falha** (limite, fora do ar), outra conectada assume, até duas
    vezes, e a conversa mostra a troca.
  - **O hub pede permissão antes de trocar** para uma IA paga por uso (Claude ou OpenAI pela API),
    ou antes de tirar os dados do computador (do Ollama para a nuvem). É um clique: "Fazer com
    OpenAI".
- **Várias IAs na mesma tarefa (D68):** com a escolha automática (IA › Avançado), cada etapa pode
  ir para a IA conectada que combina mais com ela, por exemplo código com o Codex. No topo da
  conversa, uma linha mostra quem faz cada parte e com qual IA.
- **A conversa continua (D68):** depois de uma execução, o campo vira "Continuar a conversa". "Agora
  deixe mais curto" chega à equipe com o pedido e o resultado anteriores. A equipe lembra até 10
  execuções: as duas últimas inteiras e as outras resumidas. O número muda em IA › Avançado, de 0
  a 10.
- **O modo manual sai da frente (D68):** copiar as instruções e colar a resposta fica num "Fazer à
  mão" recolhido. Enquanto a IA trabalha, o campo não pede mais para colar.
- **Novo layout (D69):**
  - **No topo da tarefa:** quem faz cada parte, com qual IA, e quantas coisas esperam você.
  - **Painel da direita com abas:** Detalhes, Plano, Equipe e IAs, Ferramentas, Arquivos,
    Atividade e Permissões. Abre pelo botão "Painel".
  - **Barra de status embaixo:** o que está executando, o que espera você e as IAs conectadas.
    Cada item leva ao lugar certo.
  - **Menu reorganizado e a página Agenda:** as execuções dos próximos 7 dias e as tarefas
    agendadas, com pausar e mudar o horário.
- **Correções (D69):**
  - Adicionar o exemplo não desconecta mais a IA da equipe.
  - O selo da etapa não mostra mais "· ·" quando o hub escolhe a IA.
- **Equipe e IAs por tarefa (D70):**
  - **Três modos por tarefa:**
    - Automático: o hub escolhe e troca a IA sozinho; é o padrão.
    - Assistido: mostra quem faz o quê antes de começar, e toda troca de IA espera você.
    - Manual: cada etapa vai com a IA que você escolheu.
  - **Um editor por etapa** na aba "Equipe e IAs" do painel: agente, papel, IA e modelo,
    ferramentas e dependências. "Restaurar sugestões" devolve a escolha ao hub.
  - **Trocar a IA de uma etapa no meio da execução** vale para as etapas que ainda não começaram, e
    a conversa diz o que mudou.
  - **"@Patch faça X"** no campo da conversa: só esse agente responde, com a conversa até aqui.
    Digitar "@" mostra os agentes.
  - **"mude o plano: …"**: a equipe propõe um plano novo e, se você confirmar, ele vira o fluxo da
    tarefa. Dá para começar, ver no canvas ou agendar.

## 0.2.0-beta.5 (2026-12-06)

- **O e-mail sai pela senha de app (D67):** para enviar pelo Gmail, o caminho é uma senha de app,
  que leva dois minutos para criar na sua conta Google. Assim não aparece mais o aviso de "app
  não verificado" do Google. O "Entrar com o Google" saiu das telas até o app ser verificado;
  quem já entrou com ele continua enviando.

- **A revisão que se resolve sozinha (D65):** quando o Hex não libera o que vai sair, você não
  precisa mais levar o recado de um agente para o outro.
  - O hub devolve o trabalho, com as notas do Hex, a quem fez, e a revisão confere de novo. São
    até 2 voltas, ajustável em IA > Avançado.
  - Se ainda faltar algo, a conversa mostra o que falta e três botões: enviar a versão possível,
    responder o que falta (vai direto para quem fez) ou não enviar.
  - Quem escreve e não pesquisa na web é lembrado de pedir a quem pesquisa, em vez de inventar.
- **O roteiro põe a pesquisa antes (D65):** quando o pedido precisa de fatos de fora (produtos,
  modelos, preços, links) que não vieram com ele, a equipe começa pesquisando.

## 0.2.0-beta.4 (2026-12-06)

- **Projetos (D56):** um projeto é uma pasta do computador. O hub cria nela a `.hubagentes/`,
  com o PROJETO.md, o ESTADO_ATUAL.md, o CONVENCOES.md e uma pasta de decisões, em arquivos
  `.md` que qualquer editor abre.
  - Os agentes das tarefas do projeto leem essa pasta antes de trabalhar.
  - O estado eles atualizam na hora; a visão geral, as convenções e as decisões viram propostas
    que você aceita ou descarta na página do projeto.
  - Se você mudou um documento em outro programa, o hub não escreve por cima: guarda uma cópia de
    conflito ao lado e avisa.
  - A página do projeto tem o campo para pedir, as propostas, as tarefas e os documentos, que
    abrem no visualizador. No cabeçalho de cada tarefa dá para escolher o projeto.
- **O andamento do projeto (D57):** a página mostra quanto já foi feito, pela situação das
  tarefas (feita, em andamento, esperando você, na fila), com um peso opcional por tarefa. As
  tarefas que se repetem ficam fora da conta. O número vem do que o hub registrou, nunca de uma IA.
- **O registro de cada etapa (D57):** nas tarefas de projeto, o agente termina com um registro
  curto (o que mudou, arquivos, testes, pendências). Ele sai do resultado, aparece na conversa
  e as pendências vão para o andamento do projeto.
- **Retomar de onde parou (D57):** a etapa que parou no meio (o app fechou, a IA falhou)
  recomeça sabendo o que já fez, e não manda de novo um e-mail que já saiu.
- **Buscar no histórico (D57):** a página do projeto procura nas entregas, nos pedidos, nas
  notas e nos documentos, sem ligar para acentos. Os agentes do projeto também buscam.
- **Contexto sob medida (D58):** o que cada agente recebe sai de um pacote em camadas, igual para
  qualquer IA. Quando o material não cabe no tamanho de contexto da IA, o hub corta de propósito
  (primeiro os trechos de ajuda, depois os documentos de referência, por último o material, os
  maiores primeiro), em vez de deixar a IA cortar as instruções.
  - No Ollama, informe em IA da equipe › Avançado o "Context length" que você usa no app dele
    (o padrão é 4.096).
  - O Desempenho mostra quanto da janela cada IA usou e quantas etapas tiveram corte.
  - Nas tarefas de projeto, o pedido já chega com os trechos do histórico que combinam com ele.
- **Autonomia dos agentes (D59):** cada agente tem um nível (reativo, assistido ou coordenado),
  em Equipe › agente › Autonomia. Todos começam como assistidos: o que sai do hub ou muda algo
  espera você.
- **A tarefa agendada aprende com você (D59):** na primeira execução, o hub pergunta antes de
  enviar ou mudar algo.
  - Se você permitiu tudo e ela terminou sem erro, as próximas seguem sozinhas no horário para os
    mesmos itens.
  - Um item novo pergunta de novo, e uma execução com erro volta a perguntar.
  - A aba Agendamento mostra o que segue sem perguntar, e cada item se desfaz ali.
- **Limites novos (D59):** tempo por execução e voltas com ferramentas por etapa, em IA da
  equipe › Avançado.
- **Operações (D60):** uma página nova, onde uma operação reage ao que acontece sem gastar IA à
  toa.
  - **Os gatilhos:** um commit novo, um arquivo novo numa pasta, uma tarefa que terminou, ou
    falhas demais. O hub confere sozinho.
  - **Acompanhar um repositório:** a cada commit, os testes rodam sem IA. Se falharem, o Patch
    diagnostica e propõe a correção; você aprova, ele aplica, e os testes rodam de novo.
  - **Cada operação mostra** os últimos eventos e quanto gastou ("nenhuma chamada de IA" quando
    os testes passam).
  - **As tarefas agendadas aparecem como rotinas,** com o que já segue sem perguntar.
- **Uma IA por etapa (D61):** no fluxo, cada bloco pode ter a sua IA (planejar com uma, fazer
  com outra, revisar com uma terceira). O hub sugere a IA pelo que a etapa precisa (código,
  imagens, material longo, economia), no roteiro e no bloco.
  - A passagem entre as IAs é sempre pelo hub, e a conversa registra cada uma.
  - **Revisão com outra IA** (IA da equipe › Avançado): o Hex revisa com uma IA diferente das que
    fizeram o trabalho.
- **Google com Gmail, Agenda e Drive (D63, D64):** em Conexões › Conectar o Google, três passos
  (criar o seu cliente no Google, colar no hub, entrar). Pelos servidores oficiais do Google e
  com um cliente só seu: o Google não pede verificação e nenhum intermediário vê os seus dados.
  - Os agentes leem e buscam e-mails, criam rascunhos, veem a agenda e leem o Drive.
  - Enviar pede a sua aprovação, e o pedido de aprovação do Google aparece na mesma caixa.
- **Conexões (D62):** uma página com cada conta e servidor (e-mail, busca, GitHub, servidores
  MCP, pastas do computador).
  - **Cada um mostra:** o estado, as permissões, quem usa, o diagnóstico (o motivo e o que fazer),
    Testar e Desconectar.
  - **Ferramentas:** o registro de todas, com a categoria de cada uma (leitura, escrita, envio
    externo, pode apagar).
  - **Auditoria:** cada ferramenta que os agentes usaram, com filtro e com a sua resposta à
    permissão.

## 0.2.0-beta.3 (2026-12-01)

- **O Codex com as ferramentas do hub (D50):** os agentes no Codex leem arquivos, consultam
  planilhas, buscam na web e enviam e-mails pelo hub, com a mesma permissão de sempre.
- **O Codex do app ChatGPT para Linux** é encontrado sozinho.
- **Entrar com o Google sem configurar nada (D51):** o app já vem com o cliente do Google; é
  só clicar em "Entrar com o Google".
  O Google ainda mostra "app não verificado" no login (Avançado › Acessar hubagentes) até a
  verificação da marca, que pede um domínio próprio (D52).
- **A página inicial do site** diz o que o hubagentes faz e como usa a conta Google (D52).
- **Ver o que a equipe está fazendo, como num chat (D53):** cada etapa diz o que faz numa linha, e
  enquanto o agente trabalha aparecem as ações, o que ele faz agora ("Pesquisando na web…",
  "Salvando…", "Escrevendo") e o texto chegando, já formatado. As instruções internas saem da
  tela.
- **Visualizador de documentos (D53):** "Ver" abre o resultado em tela cheia, como documento,
  como planilha (abas, busca e ordem) ou como cartões, para listas com imagens e links. Também
  abre os arquivos que a equipe salvou.
- **PDF (D53):** no app, a equipe salva em PDF, os resultados têm o botão "PDF" e o envio pode
  anexar em PDF.
- **Menu "⋯" em cada tarefa (D53):** editar, executar ou parar, pausar a agenda e excluir, sem
  abrir a tarefa.
- **Envio agendado sem ninguém olhando (D53):** ao agendar um pedido com envio, você aprova o
  envio para aqueles endereços, e no horário ele sai sozinho. A agenda da tarefa deixa desfazer.
- **Correções (D53):**
  - a revisão do Hex vê todo o trabalho da equipe;
  - um resultado que pede ajuste não sai por e-mail;
  - o e-mail com anexo traz uma mensagem de verdade, com um trecho do conteúdo.

## 0.2.0-beta.2 (2026-11-30)

- **O ícone do hubagentes:** o Loop, no instalador, na barra de tarefas e no menu Iniciar (D49).
- **"Enviar diagnóstico"** (Ferramentas › Diagnóstico, ou "Mais opções"): um arquivo técnico, sem
  chaves e sem os seus pedidos, para anexar quando relatar um problema (D49).
- **Dados de uso, opcionais (D48):** o código para enviar contagens anônimas, com o seu aceite e
  sem o conteúdo dos seus pedidos. Fica inativo até haver um destino configurado; até lá, nada é
  registrado.
- **O formato dos dados passa ao 2:** o hub guarda uma cópia antes de converter.

## 0.2.0-beta.1 (2026-11-30): o primeiro beta

**O que tem:**

- **A equipe de 8 agentes** (Dot, Nix, Byte, Patch, Glitch, Nova, Hex e Quark).
  - O pedido vira um roteiro para você conferir antes de começar (D37).
  - Um agente faz, ou a equipe divide, com etapas em paralelo (D38).
  - O Hex revisa o que sai do hub (D38).
- **As IAs:**
  - Claude Code e Codex com o seu plano (D33, D39, D44);
  - Claude pela API (D39);
  - Ollama no computador (D35);
  - Gemini, Groq, OpenRouter e outras, com chave.
- **As ferramentas:**
  - ler arquivos e planilhas (com SQL);
  - salvar Word e Excel de verdade;
  - buscar na web pela Tavily (D44);
  - ler páginas;
  - programar no seu projeto (Patch).

  Tudo com as suas permissões.
- **O e-mail com confirmação:** "Confirme o envio" no resultado; entrar com o Google ou com uma
  senha de app (D44, D45).
- **Desempenho:** números e sugestões do que ajustar (D40).
- **O app** para Windows e Linux, que fica na bandeja (D32, D43).
- **Versões:** a versão aparece no menu, e o hub guarda uma cópia dos seus dados antes de mudar
  de versão (D46).
- **Atualização sozinha:** o app procura versões novas do canal beta, baixa em segundo plano e
  mostra "Atualizar para…" no menu. Nunca reinicia no meio de uma execução (D46).
- **Termos do beta** no instalador, e a política de privacidade publicada (D47).

**Limites conhecidos:**

- **O instalador não é assinado:** o Windows avisa na instalação ("Mais informações › Executar
  assim mesmo").
- **Entrar com o Google** depende do projeto no Google Cloud, em modo de teste (até 100 contas;
  o acesso dura 7 dias).
- **Com o Codex**, os agentes ainda não usam as ferramentas do hub (D39).

## 0.1.0: antes do beta

O desenvolvimento até a D43. Não foi publicado.
