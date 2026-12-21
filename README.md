# ◈ EQUINOX

Uma camada que une as suas IAs. Você conecta as IAs e os serviços que já usa e trabalha como num
CLI ou num chat de IA:
- **você pede;**
- **a IA responde ou propõe um plano;**
- **o trabalho vai para um modelo.** Uma tarefa longa pode ser dividida entre vários.

O hub não limita o modelo. Cada IA trabalha com as próprias ferramentas, na pasta da conversa.

O nome do app é EQUINOX desde a D118. O nome técnico continua `hubagentes`: o instalador, a pasta, os
pacotes `@hubagentes/*`, o comando, as variáveis
`HUBAGENTES_*` e a pasta de dados. A direção atual é a D114, em
[`docs/plano-v1.md`](docs/plano-v1.md). Desde ela, o hub não tem mais agentes, receitas, caderno da
empresa, extensões nem SDK. Os projetos voltaram na D120, de um jeito mais simples.

## Como usar

**App desktop:** `npm run app` abre o EQUINOX numa janela, com o hub dentro. Fechar a
janela deixa o app na bandeja, e o que está agendado segue rodando. Os instaladores (Windows,
Linux, macOS) saem com `npm run empacotar -w @hubagentes/desktop` ou pelo CI.

**Pelo terminal:**

```bash
npm run hub          # gera o HUD e liga o hub: painel em http://localhost:4321
```

O menu fica recolhido à esquerda e abre ao passar o mouse ("fixar" deixa aberto). O tema é escuro;
o claro está no pé do menu.

| Tela | O que tem |
|---|---|
| Nova conversa | "O que faremos hoje?", poucas pílulas (o que espera você, as últimas conversas, o próximo horário, o projeto que mudou) e, na base, o campo com a IA, o projeto e os anexos |
| Conversa | Tudo na ordem, com o mais novo perto do campo, preso na base. No topo ficam as etapas e a troca "Terminal \| Etapas"; no menu ⋯, "Começa sozinha…", Renomear, Abrir a pasta, Baixar o log e Apagar |
| Conversas | A lista, com busca |
| Projetos | Um card por projeto. Dentro: uma conversa nova, as recentes, Instruções, Contexto, Programado e Skills |
| Agendado | O que começa sozinho, com o resumo do que rodou desde a última visita |
| IAs | Uma linha por IA, com o logo: instalar, entrar, testar, tornar principal |
| Ferramentas | O que as IAs usam além da pasta: busca na web, e-mail, GitHub, Google, Notion, Slack, servidores MCP e fluxos do n8n |
| Skills | As skills (pastas com um SKILL.md) que o Claude Code, o Codex e o Antigravity leem, por IA |

Os dados ficam em `~/.hubagentes/hub.db`, um banco SQLite. A pasta muda com `HUBAGENTES_DADOS`.
O painel atualiza ao vivo, e os horários disparam pelo servidor mesmo com o navegador fechado.

## A conversa, o plano e a execução

1. **Você escreve.** A IA da conversa lê o que já foi dito e a pasta. A conversa ganha um nome curto,
   tirado do pedido, que você pode trocar em ⋯ › Renomear.
2. **Ela decide:**
   - para uma pergunta ou uma conversa, responde ali mesmo;
   - para um trabalho, propõe um plano com uma ou mais etapas.
   Quem interpreta o pedido é a IA: "crie uma planilha fictícia" vira uma etapa que cria a
   planilha, não um pedido de arquivo.
3. **O plano.** Uma lista de etapas, e em cada uma a IA que vai fazer. As que rodam ao mesmo tempo
   dizem "junto com a 2". Você troca a IA, pede "Mudar o plano" ou clica em "Começar" ("Agendar",
   quando o pedido tem horário). Em "Entregar em", o resultado pode ir além da pasta: por e-mail, para
   um canal do Slack ou para uma página do Notion (os conectados em Ferramentas). A escolha vira a
   última etapa, e o envio pede a sua confirmação.
4. **A execução.** Um terminal, com ✓ no que terminou, o tempo de cada etapa e:
   - **Cada etapa:** o texto ao vivo, o que a IA leu, criou, editou e rodou (com +/−), e a lista
     de afazeres.
   - **Etapas independentes** rodam ao mesmo tempo, em IAs diferentes quando há mais de uma
     conectada.
   - **O recado:** o que você escreve durante a execução vai para as IAs que estão trabalhando.
   - **Esc** para.
   - **"mais N ações"** numa etapa abre o registro inteiro dela.
   - **"Etapas"**, no topo, mostra um card por etapa, na ordem. O clique num card leva à etapa no
     terminal.
5. **Quando uma etapa falha,** ela espera você: "Tentar de novo", tentar noutra IA, ou um recado
   com o ajuste.
6. **No fim,** a entrega aparece embaixo do terminal, e a conversa continua: você pergunta, pede um ajuste
   ou outra coisa.

**No "Automático":**
- a etapa usa a IA da conversa;
- etapas ao mesmo tempo podem ir para outras IAs conectadas da sua conta, do computador ou grátis;
- uma IA paga por uso só entra se você escolher.

**A pasta.** Sem escolha, cada conversa ganha uma pasta em `~/Documentos/hubagentes/<nome da conversa>`
(muda com `HUBAGENTES_SAIDAS`). Renomear a conversa depois não troca a pasta. Também dá para
trabalhar numa pasta sua.

**O projeto (D120).** É uma pasta com um nome, instruções e arquivos de consulta:
- **as instruções** vão em todo pedido e em toda etapa das conversas do projeto;
- **o contexto** aceita até 20 arquivos. Os da própria pasta a IA já lê;
- **"Tirar da lista",** num projeto sem conversas, esquece o nome, as instruções e o contexto. A pasta
  fica.

## Os limites (só o essencial)

- **Na pasta da conversa, a IA usa as próprias ferramentas livremente:** ler, criar, editar e
  rodar comandos.
- **O hub pede a sua confirmação só para:**
  - enviar algo para fora: e-mail, mensagem, push, publicar;
  - mexer fora da pasta da conversa.
  Negar não trava: a IA recebe o motivo e segue.
- **"Permitir tudo nesta conversa"** (no cartão ou no menu ⋯) para de perguntar sobre pastas e
  comandos. O que sai do computador continua perguntando, um por um, e dá para voltar atrás
  embaixo do campo ou no menu.
- **Nunca:** o cofre, os dados do hub, as chaves do sistema (.ssh, .gnupg, .aws...) e os arquivos
  do sistema.
- **O "Desfazer":** antes de cada etapa, o hub guarda uma cópia da pasta, em
  `~/.hubagentes/copias`, sem precisar do Git. O "Desfazer" volta o que ainda está como a etapa
  deixou e mantém o que mudou depois. Na lista dos arquivos mudados, "desfazer" volta um arquivo só
  (D126). Etapas que rodam ao mesmo tempo dividem a pasta, então cada uma desfaz só o que ela disse
  que escreveu.
- **Etapas juntas num repositório Git (D127):** quando a pasta da conversa é um repositório Git, cada
  etapa que roda junto com outra trabalha numa pasta separada (um worktree), e o hub traz o resultado de
  volta. Se duas mexeram no mesmo arquivo, a versão da segunda fica ao lado (`app.etapa-2.ts`), com um
  aviso. O seu repositório não ganha commit nem branch.

## Começa sozinha

No menu ⋯ da conversa, ou em Programado na página do projeto, o plano guardado roda sozinho:
- **num horário:** "toda segunda às 8h", pedido em texto e confirmado com "Agendar";
- **por um gatilho:**
  - um arquivo novo ou mudado numa pasta ou nas subpastas dela (até 3 níveis). Também dá para pedir por
    texto: "quando chegar um .csv na pasta entrada, compare as vendas";
  - um e-mail que chega no Gmail, de um remetente ou com uma palavra no assunto;
  - outro programa deste computador chamando o endereço da tarefa (webhook), com uma chave;
  - um commit num repositório;
  - o fim de outra conversa;
  - as IAs falhando demais nas últimas 24 horas.

A lateral mostra as conversas agendadas à parte. Pausar e retomar ficam no mesmo diálogo.

O gatilho de arquivo (D122):
- espera o arquivo terminar de chegar;
- não dispara com o que a própria conversa escreveu;
- guarda o que chegou durante uma execução para a próxima;
- se a tarefa salva o próprio arquivo que a dispara, para na segunda vez e mostra o motivo.

O e-mail e o webhook (D124):
- o e-mail usa a conexão do Google em Ferramentas, só lendo, e precisa de um filtro. O hub olha a cada 2
  minutos, e só o que chega depois de ligar começa a tarefa. Os anexos ainda não vão para a pasta;
- o webhook só aceita programas deste computador, com a chave da tarefa, até 30 vezes por hora. A chave
  aparece uma vez; "Nova chave" troca;
- o texto que chega por eles vai para a IA como texto de fora, nunca como instrução, e o "Permitir tudo
  nesta conversa" não vale nessas execuções.

O Duet e os dots não entram no Agendado, por enquanto
([`docs/agendado-e-agentes.md`](docs/agendado-e-agentes.md)).

## As IAs

| IA | Como conecta | Custo |
|---|---|---|
| ChatGPT (Codex) | "Instalar" e "Entrar no navegador": o hub instala o Codex oficial (se ainda não houver um no computador) e abre o login do ChatGPT. O login fica no Codex | o do seu plano |
| Claude Code | "Instalar" e "Entrar no navegador": o hub instala o Claude Code oficial (se ainda não houver um) e abre o login da sua conta do Claude. O login fica no Claude Code | o do seu plano |
| Antigravity (Google) | "Instalar" e "Entrar no navegador": o hub instala o `agy` oficial do Google e abre o login da sua conta Google. Experimental | o da sua conta Google |
| Grok Build (xAI) | "Instalar" e "Entrar": o hub instala o `grok` oficial da xAI e abre o login da sua conta do grok.com. O login fica no Grok Build, sem chave. Experimental (D133) | o do seu plano no grok.com (o grátis tem poucos pedidos) |
| OpenRouter | "Entrar com o OpenRouter" (entra com a conta, sem copiar chave) | grátis |
| Gemini, Mistral, GitHub Models | a chave (ou o token) de cada uma | grátis, com limites |
| Ollama | sem chave, roda no seu computador. O hub sugere o modelo pela memória e baixa com barra de progresso | sem custo |
| OpenAI, Claude (API) | a chave da plataforma | pago |
| Agente ACP | o comando do agente (D113). Experimental | o do agente |

A lista da página IAs é a ordem em que elas assumem (D131): a primeira é a principal, a que responde
no Automático. Se ela falhar, a seguinte assume a resposta ou a etapa, e assim por diante; "Tornar
principal" leva uma IA para o topo. Uma IA que você escolheu no seletor (da conversa ou da etapa) não
é trocada sozinha. Cada IA mostra o nome do modelo que usa de verdade, visto no último teste ou uso.

Antes de instalar, o hub procura onde a IA já está. Achando uma cópia que funciona, usa essa.
As chaves ficam no cofre do sistema (GNOME Keyring, KWallet ou Credential Manager). O hub nunca
guarda a senha nem os cookies das suas contas: o login fica no programa de cada IA.

Limites e privacidade de cada IA: [`docs/motores-gratuitos.md`](docs/motores-gratuitos.md).

**Claude Code (D39, D86).** O hub roda o Claude Code da pessoa, sem modificação, no modo sem tela.
Quem for distribuir o hub com o Claude Code precisa aceitar os Termos Comerciais da Anthropic;
cada pessoa usa a própria conta.

## Os serviços

Na página Ferramentas:
- **E-mail:**
  - pela sua conta Google (o cliente OAuth é criado uma vez,
    [`docs/google-oauth.md`](docs/google-oauth.md)) ou por SMTP;
  - todo envio pede a sua confirmação, no cartão da conversa.
- **Google Workspace:** pelos servidores MCP oficiais ([`docs/google-mcp.md`](docs/google-mcp.md)).
- **GitHub:** com um token seu.
- **Busca na web:** pela Tavily, com ou sem conta.
- **Servidores MCP de fora:**
  - por comando ou endereço;
  - o Notion e o Slack entram com login;
  - cada uso pede permissão, a não ser que você marque o servidor como confiável.
- **Fluxos do n8n (D129):**
  - pelo endereço do webhook do fluxo, com uma chave opcional, guardada no cofre do sistema;
  - uma etapa chama o fluxo e usa a resposta dele. Cada chamada pede permissão, a não ser que você
    escolha "vai sem perguntar";
  - o caminho contrário, o n8n começando uma tarefa, usa o webhook da tarefa. O passo a passo dos dois
    está em [`docs/n8n.md`](docs/n8n.md).

## Skills

Uma skill é uma pasta com um `SKILL.md`: instruções prontas que a IA usa quando o pedido combina (D130).
O Claude Code, o Codex e o Antigravity leem as skills sozinhos; as IAs por chave não usam.

| IA | Na pasta pessoal | No projeto |
| --- | --- | --- |
| Claude Code | `~/.claude/skills` | `.claude/skills` |
| Codex | `~/.agents/skills` (e o antigo `~/.codex/skills`) | `.agents/skills` |
| Antigravity | `~/.gemini/config/skills`, `~/.agents/skills` e as pastas do `agy` | `.agents/skills` |

- A página **Skills** mostra as de cada IA.
- Na página do projeto, **Skills › Pôr** copia uma delas para `.claude/skills` e `.agents/skills` do
  projeto, e as três IAs passam a ver. O "x" só aparece nas que o EQUINOX pôs, e apagar pede um segundo
  clique. Uma skill que você escreveu na pasta nunca é apagada por aqui.

## O hub como servidor MCP

Outra IA (Claude Desktop, um editor...) conversa com o hub como você conversaria. As execuções
rodam no hub, com as IAs e os limites dele, e os pedidos de confirmação ficam com você.

- **stdio:** `node <pasta>/pacotes/servidor/bin/hubagentes.mjs mcp` (fala com o hub aberto).
- **HTTP:** com o hub ligado, em `http://localhost:4321/mcp`.

Use o caminho **completo** do `node` (`which node`): o programa da IA pode não enxergar o `node`
do nvm.

```bash
claude mcp add -s user -t http hubagentes http://localhost:4321/mcp
```

| Ferramenta | Para quê |
|---|---|
| `listar_conversas`, `ver_conversa` | Ver as conversas, o plano, a execução e o que espera você |
| `nova_conversa`, `mandar_mensagem` | Pedir (durante uma execução, a mensagem vira recado) |
| `comecar_plano` | Começar o plano, quando você quiser |
| `responder_pedido` | Registrar a **sua** decisão num pedido de confirmação |
| `parar`, `abrir_hud` | Parar a execução; o endereço do painel |

Segurança:
- o hub só escuta em 127.0.0.1;
- recusa Host e Origem de fora, contra páginas maliciosas;
- só chama as IAs que você conectou, na sua conta.

## Como rodar

Tudo no **terminal**, na pasta do projeto (`cd ~/hubagentes`):

```bash
npm install          # instala as dependências (só na primeira vez)
npm run hub          # gera o HUD e liga o hub (painel + MCP por HTTP + agendador)
npm test             # roda os testes de todos os pacotes
npm run tipos        # confere os tipos do TypeScript
npm run build        # gera a versão de produção do HUD em pacotes/hud/dist
npm run app          # o app desktop (Electron)
```

| Pacote | O que tem |
|---|---|
| `pacotes/nucleo` | As conversas e os eventos, o plano, o agendamento, os textos para as IAs, os adaptadores das IAs. Sem tela e sem rede |
| `pacotes/servidor` | O hub: o banco, as conversas, as etapas nas IAs, as cópias, as conexões, o MCP e o HTTP |
| `pacotes/hud` | O painel (React): a conversa, as listas, as IAs e as ferramentas |
| `pacotes/desktop` | O app (Electron), com o hub dentro |

## Documentação

- [`docs/plano-v1.md`](docs/plano-v1.md): a direção atual (D114), o que ficou e o que saiu.
- [`docs/teste-v1.md`](docs/teste-v1.md): o roteiro de teste da v1, passo a passo.
- [`docs/decisoes.md`](docs/decisoes.md): o registro das decisões, com o porquê de cada uma. As
  arquiteturas e os planos antigos (em `docs/`) ficam como histórico.
- [`CHANGELOG.md`](CHANGELOG.md): o que muda em cada versão (`hubagentes versao` mostra a sua).
- [`docs/windows.md`](docs/windows.md): o app no Windows: gerar o instalador, testar do zero,
  desenvolver numa máquina nova.
- [`docs/acp.md`](docs/acp.md): conectar um agente pelo ACP.
- [`docs/agendado-e-agentes.md`](docs/agendado-e-agentes.md): o Agendado pelo hub ou por agentes como o
  Duet e os dots (D121: fica no hub), e as regras propostas para o e-mail e o webhook.
- [`LICENSE`](LICENSE): todos os direitos reservados (beta fechado, D47). Quem participa do beta
  usa os instaladores nos [termos do beta](docs/termos-do-beta.md). A
  [política de privacidade](docs/privacidade.md) diz o que fica no computador e o que sai. As duas
  estão publicadas em https://gabriellduarte-hash.github.io/hubagentes/.
