# Teste da v1: a conversa como num CLI (D114)

Este roteiro testa o hub novo ([plano-v1.md](plano-v1.md)). Antes dele, tudo foi testado com IAs
de mentira e conferido na tela num hub de teste. Aqui entram as IAs de verdade.

Marque cada item. Se algo travar, pedir explicação ou parecer diferente do protótipo aprovado,
anote onde e tire um print: isso também é resultado do teste.

## Antes (uma vez)

1. **Terminal**, na pasta do projeto: `npm install` e depois `npm run hub`. O painel abre em
   http://localhost:4321.
   - No Windows, também dá para testar pelo instalador que o CI gera ([windows.md](windows.md)).
2. **Contas:** tenha à mão o login de pelo menos uma IA: ChatGPT (Codex), Claude (Claude Code) ou
   Google (Antigravity). Uma chave grátis (Groq ou Gemini) também serve.

## 1. Conectar

**Painel:** sem nenhuma IA, o painel abre em Conectar.

- [ ] Os cartões do Codex, do Claude Code e do Antigravity mostram um botão só por vez:
      "Instalar", "Entrar no navegador" ou "Conectado".
- [ ] "Entrar no navegador" abriu o login da própria IA e terminou em "Conectado", com a versão e
      o caminho.
- [ ] Em "Outros jeitos de conectar", uma chave grátis conectou.
- [ ] "As suas IAs" lista as conectadas, com "Testar".
- [ ] "Fazer o primeiro pedido" leva à conversa nova.

## 2. Uma pergunta

**Painel, Nova conversa:** escreva "O que você consegue fazer com planilhas?" e Enter.

- [ ] A resposta veio na conversa, com "IA · modelo" em cima. Sem plano e sem perguntas antes.
- [ ] A conversa entrou na lateral, com o título do pedido.

## 3. O pedido que travava

**Painel, Nova conversa:** "Crie uma planilha de vendas fictícia e monte um relatório com os totais
por mês."

- [ ] Veio um plano em cartões, e nenhum pedido de arquivo. A planilha fictícia é uma etapa.
- [ ] Trocar a IA e o modelo de uma etapa funcionou.
- [ ] "Cartões | Canvas" mostra as etapas que rodam juntas na mesma coluna.
- [ ] "Começar" fechou o cartão do plano ("aprovado") e abriu o terminal.

## 4. A execução no terminal

Com o plano do passo 3 rodando:

- [ ] O topo mostra "Etapa n de N" e as etapas em pílulas, que mudam sozinhas.
- [ ] Cada etapa mostra a IA, o modelo, o tempo e o que fez ("Salvou vendas.csv", "Rodou ...").
- [ ] A linha de status mostra "Pensando…" ou "Trabalhando…", com "esc para parar".
- [ ] Um recado ("use valores em reais") chegou à IA. O terminal mostra o recado, e a etapa
      recomeça com ele.
- [ ] No fim, "■ Pronto em …", com a entrega da última etapa aberta.
- [ ] O rodapé conta os arquivos mudados uma vez só, mesmo com etapas ao mesmo tempo.
- [ ] "Terminal | Etapas" troca a vista. Clicar numa etapa volta ao terminal nela.
- [ ] Os arquivos estão na pasta da conversa (⋯ › Copiar o caminho da pasta).

## 5. Desfazer e falha

- [ ] "Desfazer" numa etapa voltou os arquivos dela e só os dela, sem levar os da etapa que rodou
      junto.
- [ ] Desligue a internet no meio de uma etapa. A etapa falhou e esperou: "Tentar de novo" e
      "ou noutra IA" funcionaram.

## 6. Os limites

- [ ] Dentro da pasta da conversa, a IA criou e editou sem perguntar.
- [ ] "Salve uma cópia em `Documentos`" (fora da pasta) pediu confirmação no cartão. "Negar" não
      travou: a IA seguiu e disse o que faltou.
- [ ] Com o e-mail conectado, "envie o relatório para mim" pediu confirmação com o destinatário,
      o assunto e o anexo, e só saiu depois do "Permitir".

## 7. Começa sozinha

- [ ] "Todo dia às 9h, resuma a planilha" virou um plano com "Agendar".
- [ ] Depois de agendar, a conversa apareceu em "Agendadas" na lateral.
- [ ] Em ⋯ › "Começa sozinha…", pausar, retomar e um gatilho de arquivo numa pasta funcionaram.

## 8. O hub como servidor MCP

**Terminal:** `claude mcp add -s user -t http hubagentes http://localhost:4321/mcp`.

- [ ] Numa conversa do Claude Code, "liste as conversas do hubagentes" funcionou.
- [ ] Um pedido feito por lá apareceu no painel, e o plano começou quando você mandou.

## Anote

Escreva o que travou, as mensagens de erro e os prints. Leve isso para a próxima conversa.
