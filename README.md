# HUD de Criação

Painel visual para **criar com várias IAs ao mesmo tempo**. Você pede o que precisa; o hub divide o
trabalho em partes só quando isso ajuda, manda cada parte para a IA que mais combina e junta o
resultado. Quem trabalha é a IA que você já usa: o ChatGPT pelo Codex, o Claude pelo Claude Code ou
pela API, o Antigravity, OpenRouter, Gemini, Groq, Ollama... ou a IA de chat conectada por MCP.

O nome técnico continua `hubagentes` (a pasta, os pacotes `@hubagentes/*`, o comando, as variáveis
`HUBAGENTES_*` e a pasta de dados). Desde a v0.5 (D82) o hub não tem mais agentes nem personagens:
- cada etapa do fluxo é uma **parte**, com objetivo, instruções, a IA (automática ou escolhida) e as
  ferramentas;
- o **tipo de trabalho** de cada parte (geral, pesquisa, dados e planilhas, código, conteúdo,
  planejamento, revisão, diagnóstico técnico) vem de uma receita interna, que o planejador usa
  para montar as instruções e escolher a IA;
- o tom, as regras e a assinatura ficam nas **Preferências** e valem para tudo;
- os dados de antes, com agentes, são convertidos sozinhos: cada bloco de agente vira uma parte e
  os ajustes de cada agente vão para as Preferências.

## Como usar

**App desktop** (etapa 9): `npm run app` abre o HUD de Criação numa janela, com o hub dentro.
Fechar a janela deixa o app na bandeja, e as tarefas agendadas seguem rodando. Os instaladores
(Windows, Linux, macOS) saem com `npm run empacotar -w @hubagentes/desktop` ou pelo CI.

**Pelo terminal:**

```bash
npm run hub          # gera o HUD e liga o hub: painel em http://localhost:4321
```

| Tela | O que tem |
|---|---|
| Primeiro uso | Sem IA conectada, o Início vira uma conversa curta para conectar uma: entrar com o ChatGPT (Codex), com o OpenRouter, Ollama no computador ou colar qualquer chave. O teste aparece como uma lista e termina com sugestões de primeiro pedido |
| Início | "O que vamos criar agora?", a **caixa de pedido** (Enter confere o pedido; o "Tipo de trabalho" fica no automático ou você troca) e o resumo do dia: o que precisa de você, o que está trabalhando e o que vem a seguir |
| Criar tarefa | Nome, modelo pronto (ou em branco), o tipo de trabalho e quando rodar |
| Tarefa › Conversa | Como um chat de IA: cada execução é um bloco com o estado, a barra por etapa e o que está acontecendo agora. Só a etapa da vez vem aberta, com o texto chegando ao vivo; ações das ferramentas e instruções ficam em toggles. "Detalhes" (canto direito) mostra a próxima execução e o histórico |
| Tarefa › Fluxo | O canvas, com o painel **Peças** (preferências e blocos) e o inspetor de cada parte: tipo de trabalho, título, instruções, IA e ferramentas |
| Tarefa › Agendamento | Só manual, semanal (dias e hora), mensal ou uma vez; pausar e retomar |
| Tarefa › Registro | Histórico de execuções (situação, gatilho, duração) com o rastro de cada uma |
| IAs, Ferramentas, Conexões e Preferências | Valem para todas as tarefas; cada tarefa pode mudar a IA e as ferramentas das partes dela |

Quem faz cada etapa:
- **Uma IA conectada ao hub** (IAs): o hub manda cada parte para ela, mesmo com o painel fechado.
- **Uma IA conectada por MCP** (Claude Code, Gemini CLI, VS Code...): você pede "rode a tarefa X do
  hubagentes" e ela faz as partes, uma etapa de cada vez. As aprovações continuam sendo suas, na
  conversa da IA ou no painel.
- **Você, à mão:** copia as instruções da parte, cola em qualquer IA e traz a resposta.

Com o hub ligado, os dados ficam em `~/.hubagentes/espaco.db`, um banco SQLite (muda com `HUBAGENTES_DADOS`; o `espaco.json` de versões anteriores é importado sozinho), o painel
atualiza ao vivo quando a IA age, e os horários disparam pelo servidor mesmo com o navegador fechado.
Aberto sem o hub (`npm run hud`, modo de desenvolvimento), o painel funciona só no navegador.

**A rede de segurança (Etapa 33):** antes de cada parte que pode mudar arquivos, o hub guarda uma
cópia das pastas em que ela escreve, em `~/.hubagentes/copias`. As cópias são do próprio hub (D101),
sem precisar do Git: cada conteúdo é guardado uma vez só, e uma subpasta que não mudou não custa nada
na foto seguinte. O Git da pasta, se houver, fica intocado. No fim, a conversa mostra o que mudou, com o
"Desfazer": volta o que ainda está como a parte deixou e mantém o que mudou depois. Cada envio para
fora (por enquanto, o e-mail) tem uma chave (execução, destinatários e assunto) e não sai duas vezes
na mesma execução, nem com "Tentar de novo". Se a conexão cair no meio, o hub não tenta sozinho: você
confere e escolhe entre "Enviar de novo" e "Já saiu".

## Pedido direto, anexos e e-mail

O jeito mais rápido de usar: na página inicial, escreva o pedido ("revise este contrato") ou
solte um arquivo na caixa. O "Tipo de trabalho" fica no automático (o hub escolhe pelas palavras)
ou você troca; com **Enter**, o hub mostra como entendeu e a conversa abre já trabalhando. Cada tipo
de trabalho tem a sua tarefa "Pedido", criada no primeiro pedido e reaproveitada nos próximos.

- **"Entendi assim" (o roteiro).** Antes de começar, o hub mostra como entendeu o pedido: as
  partes, o tipo de trabalho de cada uma, para quem vai e quando. Você começa, corrige ou cancela.
- **Uma parte ou várias (D38).** No automático, o hub decide: se uma parte dá conta, vira uma
  execução na tarefa de pedidos; se o pedido junta trabalhos diferentes, o hub divide (cada parte
  um bloco) e as partes que não dependem uma da outra rodam ao mesmo tempo, cada uma com a sua IA.
  Uma revisão confere antes de algo sair. "Ver no canvas" cria a tarefa sem começar.
- **Anexos.** No pedido e no campo da conversa: Word, Excel, PDF, texto, CSV, HTML e e-mail.
  O texto é lido no próprio navegador. Com o hub ligado, o original fica guardado nele: a
  IA usa o anexo pelo nome (consultar a planilha, mandar o original por e-mail) e não
  procura nas suas pastas.
- **Campo da conversa.** Sem execução aberta, o que você escreve ou anexa começa uma execução nova.
- **Mandar para outra tarefa.** No resultado, escolha outra tarefa: o resultado entra como anexo
  no campo dela, pronto para começar.
- **E-mail.** Marque "Mandar o resultado por e-mail" no pedido, ou preencha "Enviar por e-mail
  para" no bloco de saída. O resultado ganha um rascunho `.eml` com o arquivo anexado, que abre no
  seu programa de e-mail, e "Abrir no e-mail" (só o texto). O envio automático vem com o Supabase.

Perguntas sem resposta e empresa sem nome nas Preferências não travam a execução: viram avisos.

## IAs

Conecte uma IA e as partes passam a ser feitas sozinhas. Na primeira vez, o próprio Início
guia; depois, fica em **IAs** ("Conectar outra IA"). A primeira IA conectada vira a principal,
já com o modelo recomendado. Com várias conectadas, o hub escolhe a que mais combina com cada
parte (pelo tipo de trabalho e pelo que deu certo antes); no modo Assistido, a troca pede permissão.

- **Automático.** O hub procura o que já existe no computador (o Codex logado, o Ollama
  rodando). Ao colar uma chave, ele reconhece de qual IA ela é.
- **Teste completo.** Ao conectar e em "Testar", o hub confere conta, modelos, resposta,
  ferramentas e streaming.
- **Avançado.** Um clique mostra o resto: modelo e perfis, o guia de cada IA, as partes que usam
  outra IA, consumo e limites.

| IA | Como conecta | Custo |
|---|---|---|
| ChatGPT (Codex) | "Instalar" e "Entrar no navegador": o hub instala o Codex oficial (se ainda não houver um no computador) e abre o login do ChatGPT. O login fica no Codex | o do seu plano |
| Claude Code | "Instalar" e "Entrar no navegador": o hub instala o Claude Code oficial (se ainda não houver um) e abre o login da sua conta do Claude. O login fica no Claude Code | o do seu plano |
| Antigravity (Google) | "Instalar" e "Entrar no navegador": o hub instala o `agy` oficial do Google e abre o login da sua conta Google. Experimental | o da sua conta Google |
| OpenRouter | "Entrar com o OpenRouter" (entra com a conta, sem copiar chave) | grátis |
| Gemini (Google) | chave do Google AI Studio | grátis |
| Groq | chave do console do Groq | grátis |
| GitHub Models | token do GitHub com a permissão Models | grátis (limite diário baixo) |
| Mistral | chave do console da Mistral | grátis |
| Ollama | sem chave, roda no seu computador. O hub sugere o modelo pela memória do computador e baixa com barra de progresso | sem custo |
| OpenAI | chave da plataforma | pago |
| Claude (API) | chave do Claude Console (começa com sk-ant-), pelo SDK oficial da Anthropic; só com o hub | pago |

Em "Avançado", cada IA tem o passo a passo para pegar a chave e o botão que abre a página certa.
Conectar pede uma resposta de verdade ao modelo. Se algo falhar, a mensagem diz o que fazer.
Exemplo: os modelos grátis do OpenRouter só funcionam depois de permitir, na privacidade da
conta, os modelos que treinam com os dados.

- **Com o hub ligado:**
  - o hub faz as etapas, mesmo com o painel fechado;
  - as chaves ficam no cofre do sistema (GNOME Keyring, KWallet ou Credential Manager);
  - o painel só sabe quais IAs estão conectadas.
- **Sem o hub:** o painel faz as etapas enquanto estiver aberto, e a chave fica no navegador.
- **Cada parte:** usa a IA escolhida pelo hub ou uma que você fixou no inspetor da parte (ou no
  painel da tarefa, aba Partes).
- **Execuções começadas por MCP:** uma execução começada por uma IA conectada por MCP (Claude
  Code, por exemplo) fica com ela.
- **O que continua com você:** material de entrada e aprovações.

**Codex.** Com o ChatGPT (Codex), cada etapa vira uma conversa do Codex na pasta de código (ou
na primeira pasta autorizada). Quando o Codex quer rodar um comando ou mudar arquivos, o pedido
aparece na mesma caixa de permissão da conversa.

**Claude Code (D39, D86).** O hub roda o Claude Code da pessoa, sem modificação, no modo sem tela.
Para arquivos, comandos e web, ele usa as ferramentas dele (ler, editar, terminal), na pasta da
parte e nas outras pastas liberadas. Todo pedido de permissão vai para o hub, que decide pelas
mesmas regras das ferramentas dele e, quando precisa, pergunta no cartão da conversa. O resto (o
e-mail, o Google, o projeto, as extensões) chega por um endereço MCP do hub aberto só durante a
etapa (o Tool Gateway). Cada uso entra na conversa como o das outras IAs. Quem for distribuir o hub
com o Claude Code precisa aceitar os Termos Comerciais da Anthropic; cada pessoa usa a própria conta.

**Como o hub divide o trabalho (D38).** Em "Avançado":
- quantas partes rodam ao mesmo tempo em cada tipo de IA (computador 1, nuvem 3, assinatura 1);
- quantas partes, no máximo, por execução;
- até quantos níveis de ajuda entre tipos de trabalho (2) e quantos pedidos de ajuda por etapa (2);
- quantas vezes tentar de novo (1);
- um orçamento de tokens por execução;
- a revisão antes de sair;
- a reserva: se a IA de uma parte falhar, a IA principal assume a etapa.

A etapa que passar do limite espera a vez ("Na fila") e começa sozinha.

**Desempenho (D40).** No menu, "Desempenho" mostra como as tarefas estão indo nos últimos 7 ou 30
dias:
- execuções, chamadas de IA, quantas deram certo, tempo médio e tokens;
- os mesmos números por tarefa e por IA, mais as etapas refeitas e as entregas com aviso;
- "O que ajustar": regras simples. Por exemplo: uma IA que falha muito, o Ollama lento,
  retrabalho alto, avisos do hub repetidos, ou a revisão pegando erro muitas vezes. Cada sugestão
  diz o número que a disparou e onde resolver.

**Consumo e limites.** Em "Avançado", veja quantas etapas e tokens foram gastos hoje e no
mês, e defina limites por dia e por mês. Ao chegar no limite, a etapa para e espera. Com
"escolher o modelo pelo tipo de trabalho de cada parte", cada parte usa um modelo do perfil do trabalho dela
(código; dados e diagnóstico: raciocínio; geral: econômico), sempre da mesma IA. Se um modelo
sair do ar, o hub tenta outro da mesma IA.

Limites e privacidade de cada IA: [`docs/motores-gratuitos.md`](docs/motores-gratuitos.md).

## Ferramentas e permissões

Com o hub ligado, as IAs podem:

- **ler arquivos** (Word, Excel, PDF, texto, CSV);
- **olhar pastas**;
- **salvar arquivos** (.docx e .xlsx de verdade, ou texto);
- **consultar planilhas com SQL**, sem mandar o arquivo inteiro para a IA;
- **buscar na web** pela Tavily: com a sua conta grátis (recomendada no primeiro uso) ou, sem
  configurar nada, no modo sem conta da Tavily, com o DuckDuckGo de reserva. Só o texto da busca
  sai do computador;
- **ler páginas**;
- **programar**, nas partes de código: numa pasta marcada como **projeto de código**, a IA lê, busca e edita
  código com diff, roda testes no terminal e usa git. Comandos perigosos são bloqueados, os
  desconhecidos perguntam, e **o commit sempre pede aprovação, mostrando o diff**. Push e merge
  ficam com você.

Elas só pedem: quem confere e executa é o hub. Endereços da rede local e do próprio
computador nunca são abertos.

Na página **Ferramentas**, autorize as pastas de trabalho e diga se as IAs podem salvar nelas.

| Situação | O que acontece |
|---|---|
| Ler, olhar e criar dentro das pastas autorizadas | sem perguntar |
| Substituir um arquivo, sair das pastas, arquivos `.env` | a IA pede, na conversa: Permitir, Sempre nesta pasta ou Negar |
| Senhas e chaves (.ssh, .gnupg, .aws...), o cofre do hub, arquivos do sistema | nunca |

**Integrações** (também em Ferramentas):

- **E-mail.** Pela sua conta: entrando com o Google (o cliente OAuth é criado uma vez,
  [`docs/google-oauth.md`](docs/google-oauth.md)) ou por SMTP (no Gmail, com uma senha de app). Todo envio pede a sua
  confirmação: quando o pedido diz "envie para…", o resultado mostra "Confirme o envio", com o
  assunto e o anexo, e só sai depois do clique. Sem a conta, dá para conectar ali mesmo.
- **GitHub.** Com um token seu: as IAs leem repositórios, issues e PRs; abrir issue,
  comentar e abrir PR pedem aprovação.
- **Servidores MCP de fora.** Por comando ou endereço. As IAs usam as ferramentas deles,
  pedindo permissão a cada uso (ou não, se você marcar o servidor como confiável). O Notion e o
  Slack oficiais entram com login. O Notion entra em um clique. O Slack pede um app interno seu,
  com o MCP aprovado pelo administrador. Qualquer servidor que peça login mostra "Entrar". O
  acesso fica no cofre do sistema e se renova sozinho (D81).

Cada uso aparece na linha da parte na conversa ("Leu pedidos.csv", "Salvou resumo.docx").

## Resultados viram arquivos

Cada bloco de **Saída** tem um formato. A parte que alimenta a saída recebe, no pedido da etapa,
como entregar, e o hub transforma a entrega em arquivo:

| Formato | A IA entrega | Arquivos |
|---|---|---|
| Planilha | uma tabela (Markdown ou CSV) | `.xlsx` com cabeçalho, filtro e números de verdade (R$, datas, %), e `.csv` |
| Documento | texto com `#` títulos, listas e **negrito** | `.docx` e `.md` |
| E-mail | `Para:` / `Assunto:` / corpo, separados por `---` | um `.eml` por e-mail (abre como rascunho) |
| Texto | livre | `.txt` |

No painel, o cartão de execução concluída mostra a prévia (a planilha como tabela, os e-mails com
"Abrir no e-mail") e os botões de baixar. Com o hub ligado, toda execução concluída também é salva em
`~/Documentos/hubagentes/<tarefa>/<data> - execução N/` (muda com `HUBAGENTES_SAIDAS`), e a IA recebe
os caminhos.

## Conectar uma IA (MCP)

O hub expõe as mesmas ferramentas de dois jeitos:
- **stdio:** a IA inicia o processo. Comando: `node <pasta>/pacotes/servidor/bin/hubagentes.mjs mcp`.
- **HTTP:** com o hub ligado, em `http://localhost:4321/mcp`.

Os dois usam o mesmo arquivo de dados. Use o caminho **completo** do `node`, que você vê com `which node`,
porque o programa da IA pode não enxergar o `node` do nvm.

**Claude Code**
```bash
claude mcp add -s user hubagentes -- $(which node) $PWD/pacotes/servidor/bin/hubagentes.mjs mcp
# ou, com o hub ligado:
claude mcp add -s user -t http hubagentes http://localhost:4321/mcp
```

**Gemini CLI** (`~/.gemini/settings.json`), **Claude Desktop** (`claude_desktop_config.json`)
```json
{ "mcpServers": { "hubagentes": { "command": "/caminho/do/node", "args": ["/caminho/do/hubagentes/pacotes/servidor/bin/hubagentes.mjs", "mcp"] } } }
```

**VS Code** (`.vscode/mcp.json`)
```json
{ "servers": { "hubagentes": { "type": "stdio", "command": "/caminho/do/node", "args": ["/caminho/do/hubagentes/pacotes/servidor/bin/hubagentes.mjs", "mcp"] } } }
```

| Ferramenta | Para quê |
|---|---|
| `listar_tarefas`, `ver_tarefa` | Ver tarefas, partes, material de entrada e problemas |
| `iniciar_execucao`, `enviar_material` | Começar uma execução e entregar o material de entrada |
| `proxima_etapa`, `entregar_etapa` | Receber a etapa (as instruções da parte montadas) e entregar o trabalho |
| `decidir_aprovacao` | Registrar a decisão **do usuário** numa aprovação |
| `usar_skill` | Carregar o passo a passo de uma skill instalada |
| `cancelar_execucao`, `anotar`, `ver_registro`, `abrir_hud` | O resto da conversa |

Segurança: o hub só escuta em 127.0.0.1, recusa Host e Origem de fora (contra páginas maliciosas)
e só chama as IAs que você conectou, na sua conta.

## O núcleo

O núcleo não tem tela e não chama IA. Ele sabe:

| Peça | Arquivo | O que faz |
|---|---|---|
| Esquemas | `pacotes/nucleo/src/esquema.ts` | Preferências (caderno), parte, fluxo, tarefa, espaço, agendamento, execução e registro (Zod) |
| Receitas | `agentes-nativos/<tipo>/` | Os 8 tipos de trabalho como pacotes HPS internos (manifesto + `agent/agent.yaml`): missão, perguntas, o que entregar e as ferramentas. O planejador usa; a tela não mostra |
| Partes | `pacotes/nucleo/src/receitas.ts` | O título e as instruções de cada parte, e o nome de cada tipo de trabalho |
| Migração | `pacotes/nucleo/src/migracao.ts` | Converte os dados de antes (com agentes) para partes e Preferências |
| Modelos | `pacotes/nucleo/src/modelos.ts` | Os modelos de tarefa prontos, mais o "em branco" e o pedido direto |
| Montador | `pacotes/nucleo/src/montador.ts` | Junta receita → empresa → preferências → limites → tarefa num texto de instruções |
| Compilador | `pacotes/nucleo/src/compilador.ts` | Confere o fluxo e calcula a ordem de execução |
| Execução | `pacotes/nucleo/src/execucao.ts` | Uma etapa por vez (ou várias ao mesmo tempo), aprovações, ajustes e cancelamento |
| Vida da tarefa | `pacotes/nucleo/src/vida.ts` | A conversa e o registro de cada execução (a mesma lógica no HUD e no MCP) |
| Agendamento | `pacotes/nucleo/src/agendamento.ts` | Próximos horários, horários vencidos e a frase em português |
| Formatos | `pacotes/nucleo/src/formatos.ts`, `xlsx.ts`, `docx.ts` | O que pedir à IA e como a entrega vira .xlsx, .docx, .eml |

Exemplo completo: `pacotes/nucleo/exemplos/papelaria.json` (3 partes, 2 ramos, 1 aprovação, 2 saídas).

## Como rodar

Tudo no **terminal**, na pasta do projeto (`cd ~/hubagentes`):

```bash
npm install          # instala as dependências (só na primeira vez)
npm run hub          # gera o HUD e liga o hub (painel + MCP por HTTP + agendador)
npm run hud          # só o HUD, em modo de desenvolvimento (sem hub)
npm test             # roda os testes de todos os pacotes
npm run tipos        # confere os tipos do TypeScript
npm run build        # gera a versão de produção do HUD em pacotes/hud/dist
npm run demo         # roda o exemplo da papelaria no terminal, sem IA
npm run demo -- --completo   # idem, mostrando as instruções de todas as partes
```

## Camadas das instruções

```
receita      → o tipo de trabalho (missão, o que entregar), interno
empresa      → as Preferências da empresa: sobre, pontos-chave, regras, glossário
preferências → o tom e as respostas às perguntas de cada tipo de trabalho
limites      → todos os "nunca" + os limites do hub; nada os derruba
tarefa       → as instruções da parte, com o material recebido e o que as outras entregaram
```

Em conflito, vale a camada mais específica. A exceção são os limites.

## Extensões (HPS)

O formato HPS (Hub Package Specification) traz extensões: um `manifest.json` (quem publica,
versão, compatibilidade, permissões) e o conteúdo. Os contratos e o validador ficam em
`pacotes/contratos`, sem depender do núcleo nem da interface.

- **Skills** (um passo a passo em `SKILL.md`) e **ferramentas** (código que roda isolado) se
  instalam na página Extensões.
- **Pacotes de agente** não se instalam mais (D82): o hub avisa e explica como transformar o que o
  agente sabia numa skill ou numa ferramenta.
- Conferir pacotes: `node pacotes/servidor/bin/hubagentes.mjs validar [pasta]`.
- Criar e testar uma extensão com o SDK (`pacotes/sdk`): `npm run hubagentes -- criar tool
  meu-pacote`, depois `testar` e `empacotar`. O passo a passo está em [`docs/sdk.md`](docs/sdk.md);
  o formato, em [`docs/hps.md`](docs/hps.md).

## Documentação e próximos passos

- [`docs/plano-v0.5.md`](docs/plano-v0.5.md): a direção atual (D82): o hub sem agentes,
  coordenando as IAs, e as etapas 32 a 40. As arquiteturas v0.2, v0.3 e v0.4 (em `docs/`) ficam
  como histórico.
- [`docs/hps.md`](docs/hps.md): o formato dos pacotes, para quem for criar um.
- [`docs/sdk.md`](docs/sdk.md): como criar, testar, assinar e instalar uma extensão com o SDK.
- [`docs/roteiro.md`](docs/roteiro.md): o que já foi feito e as próximas etapas: depois do app
  desktop e da conexão fluida, as etapas 10 a 14 (pacotes, skills, gerenciador, código isolado, SDK).
- [`docs/decisoes.md`](docs/decisoes.md): registro das decisões, com o porquê de cada uma.
- [`LICENSE`](LICENSE): todos os direitos reservados (beta fechado, D47). Quem participa do beta
  usa os instaladores nos [termos do beta](docs/termos-do-beta.md); a
  [política de privacidade](docs/privacidade.md) diz o que fica no computador e o que sai. As duas
  estão publicadas em https://gabriellduarte-hash.github.io/hubagentes/.
- [`CHANGELOG.md`](CHANGELOG.md): o que muda em cada versão (beta: `0.2.0-beta.N`; `hubagentes versao` mostra a sua).
- [`docs/roteiro-conectores-v0.2.md`](docs/roteiro-conectores-v0.2.md): o roteiro do Connectors
  Hub (v0.2), a referência para as conexões (D44); a parte sobre agentes ficou como histórico.
- [`docs/windows.md`](docs/windows.md): o app no Windows: gerar o instalador, testar do zero,
  desenvolver e continuar o projeto numa máquina nova.
- [`docs/motores-gratuitos.md`](docs/motores-gratuitos.md): pesquisa dos planos gratuitos e
  dos conectores, com data, fontes e o teste no navegador.
