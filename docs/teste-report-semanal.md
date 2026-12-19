# Teste: o report semanal com a sua planilha

> **Histórico.** Este teste é do fluxo de tarefas da v0.5. Desde a D114, o roteiro de teste é o [teste-v1.md](teste-v1.md).

O teste da Etapa 40 ([plano-v0.5.md](plano-v0.5.md), §3). Ele passa quando você agenda o report
**sem ajuda** e recebe o PDF na segunda. Por isso este guia não ensina o caminho na tela: se você
precisar de ajuda em algum ponto, anote onde. Isso também é resultado do teste.

## Antes (uma vez)

1. **App:** atualize para a 0.2.0-beta.9. No canal beta, o app procura a versão nova ao abrir,
   baixa em segundo plano e o painel mostra "atualizar". Se preferir, baixe o instalador na página
   de Releases do projeto no GitHub.
2. **Planilha:** tenha no computador uma planilha `.xlsx` ou `.csv` com as vendas. Ela precisa ter
   uma coluna de data ou de semana e uma de valor. O Google Planilhas ainda não entra neste teste.
3. **IA:** deixe conectada pelo menos uma das suas (Claude Code ou Codex). Com duas, o hub escolhe
   uma para cada parte e outra pode revisar.

## O teste

1. **App, Início:** escreva o pedido com as suas palavras. Por exemplo: "Toda segunda, leia a
   minha planilha de vendas, compare a semana com a anterior, faça gráficos e insights e monte uma
   apresentação em PDF nos reports semanais."
2. Responda o que o hub perguntar e agende.
3. Para não esperar a segunda, rode uma vez pelo "Executar agora", no menu ⋯ da tarefa.
4. **Na segunda às 8h,** deixe o app aberto (pode ficar na bandeja). Se o computador estiver
   desligado no horário, a tarefa segue o que estiver escolhido em "Se o horário não der certo",
   na Agenda da tarefa.

## O que conferir

- [ ] As perguntas vieram numa tela só, e só as que faltavam (onde está a planilha, arquivo novo
      ou o mesmo, que horas).
- [ ] O plano coube em poucas linhas e dizia "Toda segunda às …".
- [ ] Você agendou sem precisar de ajuda.
- [ ] Ao terminar, chegou um aviso que cita o PDF.
- [ ] O PDF abre direto do "O que saiu", na Agenda da tarefa. Ele fica em
      `~/Documentos/hubagentes`, na pasta da tarefa.
- [ ] O PDF tem páginas em paisagem, com os gráficos e os insights.
- [ ] **Os números batem com a planilha.** Confira um total da semana e a diferença para a semana
      anterior com a sua própria conta.
- [ ] A entrega mostra a linha "Conferido pelo hub".
- [ ] Na segunda seguinte, com uma semana nova na planilha, saiu um PDF novo com a semana nova.

## Se algo der errado

Anote:

- em que passo foi;
- o que você esperava e o que apareceu (um print ajuda);
- a mensagem do aviso, se houve.

Se a execução parou, o aviso diz o quê e o que fazer. O "Tentar de novo" fica na execução, na
Conversa da tarefa.
