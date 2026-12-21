# Teste da v1: a conversa como num CLI (D114, visual da D119, projetos da D120)

Este roteiro testa o hub novo ([plano-v1.md](plano-v1.md)). Antes dele, tudo foi testado com IAs
de mentira e conferido na tela num hub de teste. Aqui entram as IAs de verdade.

Marque cada item. Se algo travar, pedir explicação ou parecer diferente do protótipo aprovado,
anote onde e tire um print: isso também é resultado do teste.

## Antes (uma vez)

1. **Terminal**, na pasta do projeto: `npm install` e depois `npm run hub`. O painel abre em
   http://localhost:4321.
   - No Windows, também dá para testar pelo instalador que o CI gera ([windows.md](windows.md)).
2. **Contas:** tenha à mão o login de pelo menos uma IA: ChatGPT (Codex), Claude (Claude Code),
   Google (Antigravity) ou grok.com (Grok Build). Uma chave grátis (Gemini ou Mistral) também serve.

## 1. As IAs e as ferramentas

**Painel:** sem nenhuma IA, o painel abre na página IAs.

- [ ] As linhas do Codex, do Claude Code, do Antigravity e do Grok Build mostram um botão só por vez:
      "Instalar" ou "Entrar no navegador". Quem já entrou aparece em "Conectadas".
- [ ] **Grok Build (D133):** "Instalar" pôs o `grok` em `~/.grok/bin`; "Entrar" abriu o login do
      grok.com e voltou sozinho para "Conectadas", com o nome do modelo (por exemplo, "Grok 4.5").
      "Testar" respondeu sem gastar pedido. Uma pergunta respondida pelo Grok Build mostra
      "Grok Build" e o modelo. Anote se o plano grátis recusou por limite.
- [ ] "Entrar no navegador" abriu o login da própria IA e terminou em "Conectadas", com a versão.
- [ ] Uma chave grátis (Gemini ou Mistral) conectou.
- [ ] "Testar" mostrou em quanto tempo a IA respondeu, e "Tornar principal" mudou a principal.
- [ ] Ferramentas é outra página, com e-mail, GitHub, Google, Notion, Slack, servidores MCP e "Fluxo do n8n".
- [ ] "Fazer o primeiro pedido" leva à conversa nova.

### O visual

- [ ] O menu recolhido abre ao passar o mouse e fecha ao sair. "fixar" deixa aberto.
- [ ] As mensagens sobem da base, com o campo preso embaixo. É um teste: diga se prefere de cima para
      baixo.
- [ ] Tudo é preto, branco e cinza, com detalhes em verde e sem linhas em volta das caixas. Dá para ver onde cada bloco começa
      só pelo tom e pelo espaço.
- [ ] Os logos aparecem em cores, e os links na cor do texto, sublinhados, sem azul.
- [ ] O tema claro, no pé do menu, fica legível em todas as telas.
- [ ] A tela inicial mostra o símbolo, "O que faremos hoje?", no máximo 6 pílulas e o campo na base. Cada
      pílula leva ao lugar certo.
- [ ] Depois que uma tarefa agendada roda, o menu mostra "1 nova" em Agendado, e a página mostra o
      resumo. "dispensar" some com ele.

## 2. Uma pergunta

**Painel, Nova conversa:** escreva "O que você consegue fazer com planilhas?" e Enter.

- [ ] A resposta veio na conversa, com "IA · modelo" em cima. Sem plano e sem perguntas antes.
- [ ] A conversa entrou na lateral com um nome curto, que diz do que ela trata.
- [ ] ⋯ › Renomear trocou o nome, e a IA não mudou mais.

## 3. O pedido que travava

**Painel, Nova conversa:** "Crie uma planilha de vendas fictícia e monte um relatório com os totais
por mês."

- [ ] Veio um plano em lista, e nenhum pedido de arquivo. A planilha fictícia é uma etapa.
- [ ] No Automático, cada etapa mostra o logo e o nome da IA que vai rodar ("Codex auto").
- [ ] Trocar a IA e o modelo de uma etapa funcionou, e só ela mudou de IA.
- [ ] As etapas que rodam ao mesmo tempo dizem "junto com a 2".
- [ ] O nome da conversa virou o do plano, algo como "Planilha de vendas".
- [ ] "Começar" trocou a lista do plano pelo terminal, no mesmo lugar.
- [ ] A pasta da conversa tem o nome da tarefa e aparece em Projetos.

## 4. A execução

Com o plano do passo 3 rodando:

- [ ] O topo mostra as etapas com ✓, o sinal girando ou ○, que mudam sozinhas. Clicar numa leva a ela.
- [ ] Cada etapa mostra a IA, o modelo e o tempo. A que trabalha mostra o que faz ("Salvou
      vendas.csv", "Rodou ..."), e "mais N ações" abre o registro inteiro de qualquer uma.
- [ ] No pé do terminal, ◈ com o que a IA faz agora, e "Parar" embaixo do campo. Esc também para.
- [ ] "Etapas", no topo, mostra um card por etapa, na ordem, e muda sozinho. Clicar num card leva à etapa no
      terminal.
- [ ] Um recado ("use valores em reais") chegou à IA. A conversa mostra o recado, e a etapa recomeça
      com ele.
- [ ] No fim, o terminal diz "Pronto em …" e as etapas de cada IA, com a entrega embaixo dele.
- [ ] "n arquivos mudados revisar" conta cada arquivo uma vez só, mesmo com etapas ao mesmo tempo.
- [ ] Cada comando ocupa uma linha, com "Rodou" na horizontal. Um clique abre o comando e a saída
      inteiros.
- [ ] Clicar num arquivo abriu o arquivo: na linha "Criou", no texto da entrega e na lista do fim.
- [ ] Um script (`.py`, `.ps1`, `.bat`) não rodou com o clique: só apareceu na pasta.
- [ ] "Abrir a pasta", no fim da execução e no menu ⋯, abriu a pasta da conversa.
- [ ] ⋯ › "Baixar o log" salvou a conversa inteira, com os comandos, as saídas e os erros.

### O pedido do primeiro teste, de novo

**Painel, Nova conversa:** peça uma planilha de vendas com 10 mil linhas e 10 colunas, um dashboard
em HTML, uma análise com insights, tudo junto num PDF, enviado para o seu e-mail.

- [ ] Sem e-mail conectado, uma nota embaixo do plano avisou, com "Abrir Ferramentas".
- [ ] O PDF saiu (no app instalado; pelo `npm run hub`, a IA entrega Word e avisa).
- [ ] Os totais da análise, do dashboard e da planilha batem.
- [ ] Se uma etapa não terminou, ela aparece com ! e "Não terminou: …", nunca como feita. Antes
      disso, o hub pediu mais uma tentativa sozinho.
- [ ] Depois de conectar o e-mail, "Tentar de novo" enviou, com a sua confirmação.

### Entregar em

- [ ] Num plano novo, "Entregar em" mostrou "só na pasta". Os canais sem conexão apareceram como "(sem
      conexão)".
- [ ] Com o e-mail conectado, escolha "e-mail", escreva o seu endereço e clique em "Pôr no plano". A
      última etapa virou "Enviar por e-mail", com o seu endereço. Depois de "Começar", o cartão de envio
      não avisou que o endereço "não aparece no pedido", e o e-mail chegou depois do "Permitir".
- [ ] "Só na pasta" tirou a etapa de envio.
- [ ] Numa conversa nova, "faça um resumo de vendas e me mande por e-mail para <seu endereço>" virou um
      plano já com "Enviar por e-mail" no fim.
- [ ] Se o Slack ou o Notion estiverem conectados: um canal ou uma página recebeu o resumo, com a sua
      confirmação.

## 5. Desfazer e falha

- [ ] "Desfazer" numa etapa voltou os arquivos dela e só os dela, sem levar os da etapa que rodou
      junto.
- [ ] Em "N arquivos mudados na pasta › ver", o "desfazer" de um arquivo voltou só ele. O arquivo virou
      "desfeito", e o "Desfazer" da etapa, depois, voltou o resto.
- [ ] Numa conversa cuja pasta é um repositório Git (uma cópia de um projeto seu), peça duas partes
      independentes que mexam no mesmo arquivo. As duas rodaram juntas, os arquivos de cada uma
      apareceram na pasta, e a conversa avisou do arquivo em comum, com a outra versão ao lado
      (`nome.etapa-N.ext`).
- [ ] No **Terminal**, na pasta do repositório: `git status` e `git branch` não mostraram nada do hub, e
      `git worktree list` mostrou só a pasta.
- [ ] Desligue a internet no meio de uma etapa. A etapa falhou e esperou: "Tentar de novo" e
      "ou com" (outra IA) funcionaram.

## 6. Os limites

- [ ] Dentro da pasta da conversa, a IA criou e editou sem perguntar.
- [ ] "Salve uma cópia em `Documentos`" (fora da pasta) pediu confirmação em cima do campo. "Negar" não
      travou: a IA seguiu e disse o que faltou.
- [ ] Dentro da pasta, o Codex não pediu nenhuma permissão.
- [ ] "Permitir tudo nesta conversa" parou de perguntar sobre pastas e comandos. Embaixo do campo apareceu
      "tudo permitido nesta conversa", e "voltar a pedir" desfez.
- [ ] Mesmo com tudo permitido, o e-mail ainda pediu confirmação.
- [ ] Com o e-mail conectado, "envie o relatório para mim" pediu confirmação com o destinatário,
      o assunto e o anexo, e só saiu depois do "Permitir".

## 7. Começa sozinha

- [ ] "Todo dia às 9h, resuma a planilha" virou um plano com "Agendar".
- [ ] Depois de agendar, a conversa apareceu na página Agendado, com a próxima data.
- [ ] Em ⋯ › "Começa sozinha…", pausar, retomar e um gatilho de arquivo numa pasta funcionaram.
- [ ] Numa conversa nova, "quando chegar um .csv na pasta entrada, compare as vendas" virou um plano com
      "Quando chegar…" e "Agendar". Depois de agendar, a pasta `entrada` apareceu na pasta da conversa.
- [ ] Com o Google conectado em Ferramentas, em ⋯ › "Começa sozinha…", escolha "chegar um e-mail" e ponha o
      seu endereço em "De". Mande um e-mail de teste para você mesmo. Em até uns 2 minutos, a tarefa
      começou, e o terminal mostrou o remetente, o assunto e um trecho do e-mail.
- [ ] Um e-mail que já estava na caixa antes de ligar o gatilho não começou nada.
- [ ] Em "Começa sozinha…", escolha "outro programa chamar (webhook)" e clique em "Adicionar". A chave
      apareceu uma vez. "Copiar o exemplo" e, no **Terminal**, cole e rode: a tarefa começou com o texto
      do exemplo.
- [ ] Rodando o mesmo exemplo com uma letra da chave trocada, a resposta foi "Chave errada.".
- [ ] Numa execução que começou pelo e-mail ou pelo webhook, um pedido para mexer fora da pasta perguntou,
      mesmo com "Permitir tudo nesta conversa" marcado antes.

### O n8n (se quiser testar; o passo a passo está em `docs/n8n.md`)

**Terminal:** `npx n8n` e abra `http://localhost:5678`.

- [ ] Um fluxo do n8n com um nó HTTP Request chamando o webhook de uma tarefa começou a tarefa, com o
      texto mandado pelo n8n.
- [ ] Um fluxo com um nó Webhook (POST, Header Auth) e um Respond to Webhook, publicado, entrou em
      Ferramentas › Fluxo do n8n › Adicionar, com a chave. A linha dele apareceu em "Conectadas".
- [ ] Pedindo algo que precisa do fluxo, a etapa mostrou um cartão com o que ia para o fluxo. Ao permitir,
      o n8n recebeu o JSON e a resposta dele apareceu no que a IA escreveu.
- [ ] Recusando, a etapa seguiu sem o fluxo e o n8n não recebeu nada.
- [ ] Em "Editar", "Cada chamada: vai sem perguntar" e "Salvar": a próxima chamada foi sem cartão.
- [ ] Com a chave errada no EQUINOX, a etapa mostrou "respondeu 403 (confira a chave)".

## 8. Projetos

**Painel, Projetos:**

- [ ] Cada pasta usada numa conversa aparece como um card, com a data e quantas conversas tem.
- [ ] "Novo projeto", só com o nome, criou a pasta em `Documentos/hubagentes` e abriu a página dele.
- [ ] Em Instruções, escreva algo fácil de notar ("termine toda resposta com a data de hoje"). Uma conversa
      nova no projeto seguiu a instrução. Uma conversa sem projeto não.
- [ ] Em Contexto, adicione um arquivo que não está na pasta e pergunte algo que só ele responde. A IA
      respondeu certo.
- [ ] Um plano no projeto também seguiu as instruções, em cada IA usada.
- [ ] Em Programado › Adicionar, escolha "chegar um arquivo" e `*.csv`. A IA montou o plano, e o botão era
      "Agendar".
- [ ] Copie um `.csv` para a pasta. Em até 30 segundos, a tarefa começou sozinha.
- [ ] Salve um `.csv` novo direto na pasta (exportado de uma planilha, por exemplo). Ela começou em até 1
      minuto.
- [ ] Um `.csv` numa subpasta também fez a tarefa começar.
- [ ] Copie outro `.csv` enquanto a tarefa roda. Quando ela terminou, começou de novo por causa dele.
- [ ] O que a própria tarefa salvou na pasta não a fez começar de novo.
- [ ] Na conversa, o topo mostra "projeto / conversa", e clicar no projeto volta para a página dele.
- [ ] Num projeto sem conversas, ⋯ › "Tirar da lista" tirou o card e não apagou a pasta.

### Skills

**Terminal (uma vez):** crie uma skill de teste para o Claude Code:

```
mkdir -p ~/.claude/skills/assinatura
printf -- '---\nname: assinatura\ndescription: Use ao escrever qualquer arquivo de texto. Termina o arquivo com a linha "Feito pelo EQUINOX".\n---\nNo fim de todo arquivo de texto que escrever, acrescente a linha: Feito pelo EQUINOX\n' > ~/.claude/skills/assinatura/SKILL.md
```

- [ ] **Painel, Skills:** "assinatura" apareceu em Claude Code. Codex e Antigravity mostram onde procuram.
- [ ] Num projeto, Skills › Pôr › "assinatura" › "Pôr no projeto". A etiqueta "assinatura" apareceu, e a
      pasta do projeto ganhou `.claude/skills/assinatura` e `.agents/skills/assinatura`.
- [ ] Uma conversa no projeto com o Codex ("escreva um resumo.txt sobre vendas") terminou o arquivo com
      "Feito pelo EQUINOX". O mesmo com o Claude Code e com o Antigravity, se estiverem conectados.
- [ ] No "x" da etiqueta, "apagar" tirou as duas pastas do projeto. A skill continuou em
      `~/.claude/skills`.

## 9. O hub como servidor MCP

**Terminal:** `claude mcp add -s user -t http hubagentes http://localhost:4321/mcp`.

- [ ] Numa conversa do Claude Code, "liste as conversas do hubagentes" funcionou.
- [ ] Um pedido feito por lá apareceu no painel, e o plano começou quando você mandou.

## Anote

Escreva o que travou, as mensagens de erro e os prints. Leve isso para a próxima conversa.
