# O ACP no HUD de Criação (Etapa 49, D113)

O ACP (Agent Client Protocol, [agentclientprotocol.com](https://agentclientprotocol.com)) é um
protocolo aberto entre um programa que usa um agente (o "cliente", como um editor de código) e o
agente. Com ele, o hub conecta uma IA nova sem um adaptador escrito à mão para ela.

## 1. O que ele resolve

Hoje cada IA de terminal tem um adaptador próprio no hub:
- o Codex, pelo app-server;
- o Claude Code, pelo SDK;
- o Antigravity, pelo worker em Python.

Cada um custa uma etapa inteira de trabalho e quebra quando o programa muda.

Com o ACP, um agente que fala o protocolo entra com o comando que o abre. O hub trata todos do
mesmo jeito:
- o texto ao vivo;
- os cartões do que ele fez;
- a lista de afazeres;
- o contexto ocupado;
- os pedidos de permissão;
- continuar a conversa ao refazer a etapa.

## 2. Como conectar

**Onde:** no painel, página **IAs**, em **Avançado › Cada IA, passo a passo**, cartão **Outro
agente (ACP)** (experimental, no grupo "Com a sua conta"). Precisa do hub ligado.

1. **No terminal:** instale o agente e entre na conta dele, como ele ensina. O hub nunca vê essa
   conta.
2. **No painel:** escreva o comando que abre o agente no modo ACP. O site de cada agente diz qual é.
   - Um caminho com espaço vai entre aspas.
   - Também vale uma lista JSON: `["node", "C:\\agentes\\agente.mjs"]`.
3. **No painel:** clique em **Conectar e testar**.
   - O hub abre o agente, faz o `initialize` e o `session/new`, e fecha.
   - Nenhum pedido é feito a ele nesse teste: a conta dele não gasta nada.
   - O comando fica guardado no cofre do sistema, como as chaves.

Depois disso, ele aparece nos seletores de IA de cada etapa como **Outro agente (ACP)**. O nome
dele aparece nos cartões da conversa, do jeito que ele mesmo se apresenta.

## 3. Quais agentes

O hub fala a **versão 1** do ACP. Vimos citados:
- o **Gemini CLI**, que fala ACP sozinho;
- o **Claude Code** e o **Codex**, por adaptadores.

O hub já tem conectores próprios e mais completos para o Codex e o Claude Code: para eles, use os
de sempre. O ACP serve para os agentes que o hub ainda não conhece.

**Ainda não testado com nenhum agente de verdade.** Os comandos de cada agente mudam entre
versões: confira no site de cada um antes de conectar. O teste do hub usa um agente de mentira (a
seção 7).

## 4. O que acontece numa etapa

1. O hub abre o agente pelo comando, na mesma pasta do Codex e do Claude Code:
   - a pasta marcada como de código entre as liberadas, ou a primeira liberada;
   - sem nenhuma pasta liberada, uma pasta de trabalho do próprio hub.
2. `initialize`: o hub se apresenta e confere a versão.
   - Se o agente responder outra versão, a etapa para com um aviso claro.
   - Se ele pedir login, o aviso diz para entrar pelo terminal dele.
3. `session/new`, ou `session/load` para continuar a conversa de antes (quando o agente sabe).
   - As **ferramentas do hub** da etapa (e-mail, planilhas, conectores) vão pelo Tool Gateway, um
     servidor MCP local, só para esta etapa.
   - Se o agente não aceitar servidores MCP por HTTP, o pedido avisa que as ferramentas do hub não
     chegaram e que ele use as dele.
4. `session/prompt` com as instruções da etapa e o pedido.
5. O que o agente manda em `session/update` vira:
   - texto ao vivo;
   - cartões ("Leu vendas.csv", "Editou totais.py" com o diff, "Rodou `npm test`" com a saída);
   - a lista de afazeres;
   - o contexto ocupado no rodapé do terminal.
6. **Parar:** o hub manda `session/cancel` e fecha o agente.

## 5. Permissões e segurança

**Os pedidos do agente:** cada `session/request_permission` vira um pedido ao hub. O hub decide
pelas mesmas regras das ferramentas próprias do Claude Code:
- o modo do serviço na tarefa (bloqueado nega, manual pergunta);
- as pastas liberadas e o motor de permissões;
- os comandos que sempre perguntam (commit, push, apagar tudo).

**Quando o hub pergunta,** o pedido aparece no cartão da etapa, como os outros:
- o hub responde ao agente "permitir uma vez" ou "negar uma vez";
- nunca "permitir sempre", para a decisão continuar sendo do hub.

**Numa conversa** (sem etapa), o hub nega todo pedido de arquivo, comando ou web.

**O hub não empresta ao agente os arquivos nem o terminal dele mesmo.** Ele declara essas duas
capacidades desligadas: o agente usa as próprias e pede permissão.

**O limite:**
- O hub não consegue tirar ferramentas de um agente ACP.
- Se o agente fizer algo sem pedir, o cartão diz "(sem pedir ao hub)". Ler e buscar ficam de fora
  desse aviso.
- A pasta de trabalho do agente sempre entra na cópia de antes da etapa, como a do Codex. O que ele
  mudar, pedindo ou não, dá para desfazer, mesmo numa etapa só de leitura.
- Use agentes em que você confia, como faria no terminal.

**O comando:**
- Ele roda no seu computador, como se você o digitasse.
- Só o painel do próprio hub pode gravá-lo. O hub recusa pedidos de outros sites e de outros
  endereços, a mesma proteção dos servidores MCP cadastrados por comando.

## 6. A versão 2 do protocolo

O site já descreve uma versão 2:
- os nomes das capacidades mudam;
- o pedido devolve a resposta antes de o agente terminar.

O site não diz se ela já é estável. O hub fica na versão 1 até a versão 2 ser a recomendada; um
agente que só fale a 2 é recusado com um aviso.

## 7. Como testar sem um agente de verdade

**Onde:** no terminal, na pasta do repositório.

- O agente de mentira é `pacotes/servidor/testes/acp-falso.mjs`, que fala a versão 1.
  - Ele lê um arquivo sem pedir.
  - Ele edita outro pedindo permissão.
  - Ele roda `npm test` sem pedir.
  - Ele manda o plano e o contexto ocupado.
- `npx vitest run pacotes/servidor/testes/etapa49.test.ts` roda a conversa inteira:
  - a permissão concedida e a negada;
  - a conversa retomada;
  - o agente sem MCP;
  - o "Parar";
  - os erros de versão, de login e de comando errado;
  - uma tarefa de código feita pelo agente dentro do hub.
