# Teste: o beta.10 com as IAs da sua conta

> **Histórico.** Este teste é do beta.10, antes da D114. O roteiro de teste atual é o [teste-v1.md](teste-v1.md).

O teste da Etapa 47 ([plano-v0.6.md](plano-v0.6.md)). Tudo das Etapas 42 a 46 foi testado com IAs
de mentira; aqui entram o Codex, o Claude Code e o Antigravity de verdade.

O ideal é testar numa máquina Windows limpa, como no beta.9. Se algo pedir ajuda ou explicação,
anote onde: isso também é resultado do teste.

## Antes (uma vez)

1. **Navegador:** baixe o instalador da 0.2.0-beta.10 na página de Releases do projeto no GitHub.
   Quem já tem o app no canal beta recebe a atualização sozinho ao abrir.
2. **Contas:** tenha à mão o login do ChatGPT (Codex), do Claude (Claude Code) e do Google
   (Antigravity). Uma conta só já permite quase todo o teste; com duas ou três, dá para comparar.
3. **Uma pasta de teste:** crie `Documentos\teste-hub` com uma planilha `vendas.csv` (colunas
   `data` e `valor`, umas 20 linhas). Libere a pasta para escrita quando o hub pedir.

## 1. As IAs da conta (Etapas 42 e 43)

**App, página IAs:** para cada IA, use o botão único dela ("Instalar", "Entrar no navegador" ou
"Conectado").

- [ ] Se a IA já estava instalada, o hub achou sozinho (sem instalar de novo).
- [ ] "Instalar" mostrou as linhas do instalador oficial e terminou em "Entrar no navegador".
- [ ] "Entrar no navegador" abriu o login da própria IA. Se apareceu um código, colar no hub
      funcionou.
- [ ] As três terminaram em "Conectado".

## 2. O plano em cartões (Etapa 44)

**App, Início:**

1. Peça algo simples: "Resuma o vendas.csv da pasta teste-hub em 5 tópicos."
2. Depois, algo dividido: "Leia o vendas.csv, faça um gráfico por semana e escreva um resumo para
   a diretoria."

- [ ] O pedido simples virou um cartão; o dividido, cartões em sequência.
- [ ] Trocar a IA e o modelo de uma etapa funcionou, e a execução usou a escolhida (o terminal
      mostra "IA · modelo").

## 3. A execução como no terminal (Etapa 45)

**App, Início:** "Na pasta teste-hub, crie um script que some a coluna valor do vendas.csv por
mês e rode o script." Faça com o Codex e, se puder, com o Claude Code.

- [ ] As ações apareceram linha a linha (leu, criou, editou com +N −N, rodou o comando).
- [ ] Clicar numa edição abriu o diff; clicar num comando abriu a saída.
- [ ] A lista de afazeres da IA apareceu e foi sendo marcada.
- [ ] O rodapé no fim mostrou IA · modelo · contexto · arquivos mudados.
- [ ] O Esc (com o foco no terminal) ou "parar" parou a etapa.
- [ ] "Terminal | Etapas" trocou a visão, e a escolha ficou depois de fechar e abrir o app.

## 4. A conversa (Etapa 46)

**App, Início:**

1. "Qual a diferença entre CSV e XLSX?"
2. Em seguida: "E para as contas da casa, como você organizaria a planilha?"
3. Clique em "Fazer como tarefa" na resposta que tiver a sugestão.

- [ ] As perguntas foram marcadas como "Responder" antes de enviar, e a resposta chegou ali
      mesmo, sem plano.
- [ ] Nenhum arquivo mudou na pasta teste-hub depois das perguntas.
- [ ] "Fazer como tarefa" abriu o plano só com o pedido, e a tarefa levou junto o que foi
      conversado.
- [ ] Ao voltar ao Início, a conversa estava lá; "Nova conversa" começou outra, e a de antes
      aparece em "Conversas" para retomar.

**App, numa tarefa já entregue (aba Conversa):**

1. "O que você achou da entrega? Dá para melhorar?"
2. "Refaça o resumo mais curto, com as decisões no começo."

- [ ] A primeira foi respondida entre as execuções; a segunda foi lida como "Fazer" e começou
      uma execução nova.

## 5. O recado durante a execução (Etapa 46)

**App:** comece uma execução que demore (o script do passo 3 serve). Enquanto ela roda:

1. Mande o recado: "Use só os meses de novembro e dezembro."
2. Pergunte: "Quanto ainda falta?"

- [ ] O campo virou "Recado para a IA" enquanto a execução rodava.
- [ ] O recado apareceu no terminal ("› Seu recado: …"), a etapa recomeçou sem falha e o
      resultado seguiu o recado.
- [ ] No Codex e no Claude Code, a linha da etapa disse que continuou a conversa de antes.
- [ ] A pergunta foi respondida sem parar a execução.

## Se algo der errado

Anote:

- em que passo foi e com qual IA;
- o que você esperava e o que apareceu (um print ajuda);
- a mensagem do aviso, se houve;
- se o app travou ou fechou, o que você tinha acabado de fazer.
