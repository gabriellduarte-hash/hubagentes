# hubagentes

Painel visual para montar **tarefas de escritório feitas por uma equipe de agentes de IA**.
A equipe é fixa: um personagem por cargo. O usuário responde algumas perguntas de cada um, carrega
as regras da empresa e liga os agentes num fluxo. Quem trabalha é uma IA conectada à equipe
(o ChatGPT pelo Codex, o Claude pelo Claude Code ou pela API, OpenRouter, Gemini, Groq, Ollama...) ou a IA de chat que ele já usa, conectada por MCP.

## A equipe

| Personagem | Papel | Jeito | Trabalho de sempre |
|---|---|---|---|
| Dot | Assistente Geral | Recebe o pedido, entende o que você quer e chama quem resolve | Resolve o simples (responder, resumir, organizar) e diz quem faz o resto |
| Nix | Pesquisador | Vai atrás da informação e volta com as fontes | Comparativo com as opções, as fontes e o que não se sabe |
| Byte | Analista de Dados | Confere cada número e faz os dados contarem a história certa | Tabela organizada, somas conferidas e o que os números mostram |
| Patch | Desenvolvedor | Conserta o código sem quebrar o resto | A correção proposta como diff, com o motivo e como testar |
| Glitch | Criador de Conteúdo | Escreve o texto que faz a pessoa parar de rolar a tela | Três posts curtos a partir do material |
| Nova | Estrategista | Transforma um objetivo solto num plano com passos | Plano com etapas, prazos, riscos e próximos passos |
| Hex | Revisor de Qualidade | Põe os pingos nos is antes de qualquer coisa sair | Versão corrigida com a lista de correções |
| Quark | Investigador Técnico | Vai até o menor detalhe para achar a causa | Hipóteses, a causa provável com a evidência e como resolver |

Os papéis mudaram em 2026-11-25 (D22): a equipe deixou de ser só de escritório. O trabalho de
escritório continua nos modelos de tarefa (triagem de e-mails e respostas a clientes com o Dot,
contas com o Byte, currículos e relatórios com a Nova). Dados salvos com os papéis antigos são
convertidos sozinhos: os ids internos não mudam, o histórico continua certo.

O hub fala pelo **Loop**. Em cada bloco do fluxo, o personagem faz o **trabalho de sempre** (o
`tarefa_padrao` do papel) ou recebe uma **instrução específica** só para aquela etapa. Não existem
dois Dot: quem precisa de outra atividade dá ao mesmo Dot outra instrução. O nome do personagem é
interno; para fora, o agente assina como a empresa orientar. Cada papel declara as **capacidades**
que oferece (`dados.analise`, `codigo.editar`...) e as **ferramentas** que pode pedir, usadas a partir
da etapa 3 do roteiro.

Os desenhos ficam em `pacotes/hud/src/componentes/Personagem.tsx` (SVG) e as microanimações em
`estilos.css` (seção Personagens): os olhos piscam, cada um tem um gesto ao passar o mouse, e o
gesto fica em loop enquanto a etapa dele está em andamento. Com "reduzir movimento" no sistema,
nada se mexe.

## Como usar

**App desktop** (etapa 9): `npm run app` abre o hubagentes numa janela, com o hub dentro.
Fechar a janela deixa o app na bandeja, e as tarefas agendadas seguem rodando. Os instaladores
(Windows, Linux, macOS) saem com `npm run empacotar -w @hubagentes/desktop` ou pelo CI.

**Pelo terminal:**

```bash
npm run hub          # gera o HUD e liga o hub: painel em http://localhost:4321
```

| Tela | O que tem |
|---|---|
| Primeiro uso | Sem IA conectada, o Início vira uma conversa curta para conectar uma: entrar com o ChatGPT (Codex), com o OpenRouter, Ollama no computador ou colar qualquer chave. O teste aparece como uma lista e termina com sugestões de primeiro pedido |
| Início | "O que a equipe faz agora?", a **caixa de pedido** (Enter envia; "Quem faz" escolhe sozinho ou você troca) e o resumo do dia: o que precisa de você, o que está trabalhando e atalhos |
| Criar tarefa | Nome, modelo pronto (um por cargo, ou em branco), quem vai trabalhar e quando rodar |
| Tarefa › Conversa | Como um chat de IA: cada execução é um bloco com o estado, a barra por etapa e o que está acontecendo agora. Só a etapa da vez vem aberta, com o texto chegando ao vivo; ações das ferramentas e instruções ficam em toggles. "Detalhes" (canto direito) mostra a próxima execução e o histórico |
| Tarefa › Fluxo | O canvas, com o painel **Peças** (caderno, blocos, equipe) e o inspetor |
| Tarefa › Agendamento | Só manual, semanal (dias e hora), mensal ou uma vez; pausar e retomar |
| Tarefa › Registro | Histórico de execuções (situação, gatilho, duração) com o rastro de cada uma |
| Equipe e Caderno | Valem para todas as tarefas |

Quem faz cada etapa:
- **Uma IA conectada por MCP** (Claude Code, Gemini CLI, VS Code...): você pede "rode a tarefa X do hubagentes"
  e ela faz as etapas como cada agente. As aprovações continuam sendo suas, na conversa da IA ou no painel.
- **Você, no modo manual:** copia as instruções do agente, cola em qualquer IA e traz a resposta.

Com o hub ligado, os dados ficam em `~/.hubagentes/espaco.db`, um banco SQLite (muda com `HUBAGENTES_DADOS`; o `espaco.json` de versões anteriores é importado sozinho), o painel
atualiza ao vivo quando a IA age, e os horários disparam pelo servidor mesmo com o navegador fechado.
Aberto sem o hub (`npm run hud`, modo de desenvolvimento), o painel funciona só no navegador.

## Pedido direto, anexos e e-mail

O jeito mais rápido de usar: na página inicial, escreva o pedido ("revise este contrato") ou
solte um arquivo na caixa. "Quem faz" fica no automático (o hub escolhe pelas palavras) ou você
troca; com **Enter**, a conversa abre já trabalhando. Cada personagem tem a sua tarefa "Pedidos para <nome>", criada
no primeiro pedido.

- **"Entendi assim" (o roteiro).** Antes de começar, o hub mostra como entendeu o pedido: as
  etapas, quem faz cada uma, para quem vai e quando. Você começa, corrige ou cancela.
- **Um agente ou a equipe (D38).** No automático, o hub decide: se um agente dá conta, vira uma
  execução na tarefa dele; se o pedido junta trabalhos de áreas diferentes, a equipe divide (cada
  etapa um bloco) e as etapas que não dependem uma da outra rodam ao mesmo tempo. O envio por
  e-mail fica com o Dot, e o Hex revisa antes de algo sair. "Ver no canvas" cria a tarefa sem
  começar. Durante o trabalho, um agente pode pedir ajuda a outro (até 2 níveis).
- **Anexos.** No pedido e no campo da conversa: Word, Excel, PDF, texto, CSV, HTML e e-mail.
  O texto é lido no próprio navegador. Com o hub ligado, o original fica guardado nele: o
  agente usa o anexo pelo nome (consultar a planilha, mandar o original por e-mail) e não
  procura nas suas pastas.
- **Campo da conversa.** Sem execução aberta, o que você escreve ou anexa começa uma execução nova.
- **Mandar para outra tarefa.** No resultado, escolha outra tarefa: o resultado entra como anexo
  no campo dela, pronto para começar.
- **E-mail.** Marque "Mandar o resultado por e-mail" no pedido, ou preencha "Enviar por e-mail
  para" no bloco de saída. O resultado ganha um rascunho `.eml` com o arquivo anexado, que abre no
  seu programa de e-mail, e "Abrir no e-mail" (só o texto). O envio automático vem com o Supabase.

Perguntas sem resposta e empresa sem nome no Caderno não travam a execução: viram avisos.

## IA da equipe

Conecte uma IA e a equipe passa a fazer as etapas sozinha. Na primeira vez, o próprio Início
guia; depois, fica em **IA da equipe** ("Conectar outra IA"). A primeira IA conectada vira a da
equipe, já com o modelo recomendado.

- **Automático.** O hub procura o que já existe no computador (o Codex logado, o Ollama
  rodando). Ao colar uma chave, ele reconhece de qual IA ela é.
- **Teste completo.** Ao conectar e em "Testar", o hub confere conta, modelos, resposta,
  ferramentas e streaming.
- **Avançado.** Um clique mostra o resto: modelo e perfis, o guia de cada IA, quem usa outra IA,
  consumo e limites.

| IA | Como conecta | Custo |
|---|---|---|
| ChatGPT (Codex) | "Entrar com o ChatGPT": usa o seu plano pelo Codex instalado no computador (`npm install -g @openai/codex`). O login fica no Codex | o do seu plano |
| OpenRouter | "Entrar com o OpenRouter" (entra com a conta, sem copiar chave) | grátis |
| Gemini (Google) | chave do Google AI Studio | grátis |
| Groq | chave do console do Groq | grátis |
| GitHub Models | token do GitHub com a permissão Models | grátis (limite diário baixo) |
| Mistral | chave do console da Mistral | grátis |
| Ollama | sem chave, roda no seu computador. O hub sugere o modelo pela memória do computador e baixa com barra de progresso | sem custo |
| OpenAI | chave da plataforma | pago |
| Claude Code | "Verificar": usa o seu plano do Claude pelo Claude Code que você instalou e em que você entrou (`claude auth login`). O hub só confere; o login fica no Claude Code | o do seu plano |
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
- **Personagens:** cada um usa a IA da equipe, outra IA só para ele ou o modo manual (cartão
  "IA" na Equipe).
- **Execuções começadas por MCP:** uma execução começada por uma IA conectada por MCP (Claude
  Code, por exemplo) fica com ela.
- **O que continua com você:** material de entrada e aprovações.

**Codex.** Com o ChatGPT (Codex), cada etapa vira uma conversa do Codex na pasta de código (ou
na primeira pasta autorizada). Quando o Codex quer rodar um comando ou mudar arquivos, o pedido
aparece na mesma caixa de permissão da conversa.

**Claude Code (D39).** O hub roda o Claude Code da pessoa, sem modificação, no modo sem tela.
Ele não recebe as ferramentas próprias (terminal, editar arquivos): só as do agente, por um
endereço MCP do hub aberto só durante a etapa (o Tool Gateway). Assim, cada uso passa pela mesma
caixa de permissão e entra na conversa como o das outras IAs. Quem for distribuir o hub com o
Claude Code precisa aceitar os Termos Comerciais da Anthropic; cada pessoa usa a própria conta.

**Como a equipe divide o trabalho (D38).** Em "Avançado":
- quantas etapas rodam ao mesmo tempo em cada tipo de IA (computador 1, nuvem 3, assinatura 1);
- até quantos níveis de ajuda entre agentes (2) e quantos pedidos de ajuda por etapa (2);
- quantas vezes tentar de novo (1);
- um orçamento de tokens por execução;
- a revisão antes de sair;
- a reserva: se a IA própria de um agente falhar, a IA da equipe assume a etapa.

A etapa que passar do limite espera a vez ("Na fila") e começa sozinha.

**Desempenho (D40).** No menu, "Desempenho" mostra como a equipe está indo nos últimos 7 ou 30
dias:
- execuções, chamadas de IA, quantas deram certo, tempo médio e tokens;
- os mesmos números por agente e por IA, mais as etapas refeitas e as entregas com aviso;
- "O que ajustar": regras simples. Por exemplo: uma IA que falha muito, o Ollama lento,
  retrabalho alto, avisos do hub repetidos, ou o Hex pegando erro nas revisões. Cada sugestão diz
  o número que a disparou e onde resolver.

**Consumo e limites.** Em "Avançado", veja quantas etapas e tokens a equipe gastou hoje e no
mês, e defina limites por dia e por mês. Ao chegar no limite, a etapa para e espera. Com
"escolher o modelo pelo trabalho de cada um", cada personagem usa um modelo do perfil dele
(Patch: código; Byte e Quark: raciocínio; Dot: econômico), sempre da mesma IA. Se um modelo
sair do ar, o hub tenta outro da mesma IA.

Limites e privacidade de cada IA: [`docs/motores-gratuitos.md`](docs/motores-gratuitos.md).

## Ferramentas e permissões

Com o hub ligado, os agentes podem:

- **ler arquivos** (Word, Excel, PDF, texto, CSV);
- **olhar pastas**;
- **salvar arquivos** (.docx e .xlsx de verdade, ou texto);
- **consultar planilhas com SQL**, sem mandar o arquivo inteiro para a IA;
- **buscar na web** pela Tavily: com a sua conta grátis (recomendada no primeiro uso) ou, sem
  configurar nada, no modo sem conta da Tavily, com o DuckDuckGo de reserva. Só o texto da busca
  sai do computador;
- **ler páginas**;
- **programar**, só o Patch: numa pasta marcada como **projeto de código**, ele lê, busca e edita
  código com diff, roda testes no terminal e usa git. Comandos perigosos são bloqueados, os
  desconhecidos perguntam, e **o commit sempre pede aprovação, mostrando o diff**. Push e merge
  ficam com você.

Eles só pedem: quem confere e executa é o hub. Endereços da rede local e do próprio
computador nunca são abertos.

Na página **Ferramentas**, autorize as pastas de trabalho e diga se a equipe pode salvar nelas.

| Situação | O que acontece |
|---|---|
| Ler, olhar e criar dentro das pastas autorizadas | sem perguntar |
| Substituir um arquivo, sair das pastas, arquivos `.env` | o agente pede, na conversa: Permitir, Sempre nesta pasta ou Negar |
| Senhas e chaves (.ssh, .gnupg, .aws...), o cofre do hub, arquivos do sistema | nunca |

**Integrações** (também em Ferramentas):

- **E-mail.** Pela sua conta: entrando com o Google (o cliente OAuth é criado uma vez,
  [`docs/google-oauth.md`](docs/google-oauth.md)) ou por SMTP (no Gmail, com uma senha de app). Todo envio pede a sua
  confirmação: quando o pedido diz "envie para…", o resultado mostra "Confirme o envio", com o
  assunto e o anexo, e só sai depois do clique. Sem a conta, dá para conectar ali mesmo.
- **GitHub.** Com um token seu: os agentes leem repositórios, issues e PRs; abrir issue,
  comentar e abrir PR pedem aprovação.
- **Servidores MCP de fora.** Por comando ou endereço. Os agentes usam as ferramentas deles,
  pedindo permissão a cada uso (ou não, se você marcar o servidor como confiável). O Notion e o
  Slack oficiais entram com login. O Notion entra em um clique. O Slack pede um app interno seu,
  com o MCP aprovado pelo administrador. Qualquer servidor que peça login mostra "Entrar". O
  acesso fica no cofre do sistema e se renova sozinho (D81).

Cada uso aparece na linha do agente na conversa ("Leu pedidos.csv", "Salvou resumo.docx").

## Resultados viram arquivos

Cada bloco de **Saída** tem um formato. O agente que alimenta a saída recebe, no pedido da etapa,
como entregar, e o hub transforma a entrega em arquivo:

| Formato | O agente entrega | Arquivos |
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
| `listar_tarefas`, `ver_tarefa` | Ver tarefas, etapas, material de entrada, equipe e problemas |
| `iniciar_execucao`, `enviar_material` | Começar uma execução e entregar o material de entrada |
| `proxima_etapa`, `entregar_etapa` | Receber a etapa (instruções do agente montadas) e entregar o trabalho |
| `decidir_aprovacao` | Registrar a decisão **do usuário** numa aprovação |
| `cancelar_execucao`, `anotar`, `ver_registro`, `abrir_hud` | O resto da conversa |

Segurança: o hub só escuta em 127.0.0.1, recusa Host e Origem de fora (contra páginas maliciosas)
e nunca chama um modelo de IA: quem pensa é a IA que você conectou, na sua conta.

## O núcleo

O núcleo não usa IA e não tem tela. Ele sabe:

| Peça | Arquivo | O que faz |
|---|---|---|
| Esquemas | `pacotes/nucleo/src/esquema.ts` | Cargo, caderno, agente, fluxo, tarefa, espaço, agendamento, execução e registro (Zod) |
| Equipe nativa | `agentes-nativos/<papel>/` | Os 8 agentes como pacotes HPS (manifesto + `agent/agent.yaml`), cada um com personagem e trabalho de sempre |
| Pacotes | `pacotes/nucleo/src/pacotes.ts` | Lê e valida pacotes de agente e monta a equipe (papel, nome e capacidades únicos) |
| Equipe | `pacotes/nucleo/src/equipe.ts` | Um agente por cargo, com o nome do personagem; junta repetidos |
| Modelos | `pacotes/nucleo/src/modelos.ts` | Um modelo de tarefa por cargo, mais o "em branco" |
| Montador | `pacotes/nucleo/src/montador.ts` | Junta cargo → empresa → agente → limites num texto de instruções |
| Compilador | `pacotes/nucleo/src/compilador.ts` | Confere o fluxo e calcula a ordem de execução |
| Execução | `pacotes/nucleo/src/execucao.ts` | Uma etapa por vez, aprovações, ajustes e cancelamento |
| Vida da tarefa | `pacotes/nucleo/src/vida.ts` | A conversa e o registro de cada execução (a mesma lógica no HUD e no MCP) |
| Agendamento | `pacotes/nucleo/src/agendamento.ts` | Próximos horários, horários vencidos e a frase em português |
| Formatos | `pacotes/nucleo/src/formatos.ts`, `xlsx.ts`, `docx.ts` | O que pedir ao agente e como a entrega vira .xlsx, .docx, .eml |

Exemplo completo: `pacotes/nucleo/exemplos/papelaria.json` (3 agentes, 2 ramos, 1 aprovação, 2 saídas).

## Como rodar

Tudo no **terminal**, na pasta do projeto (`cd ~/hubagentes`):

```bash
npm install          # instala as dependências (só na primeira vez)
npm run hub          # gera o HUD e liga o hub (painel + MCP por HTTP + agendador)
npm run hud          # só o HUD, em modo de desenvolvimento (sem hub)
npm test             # roda os testes (núcleo e HUD)
npm run tipos        # confere os tipos do TypeScript
npm run build        # gera a versão de produção do HUD em pacotes/hud/dist
npm run demo         # roda o exemplo da papelaria no terminal, sem IA
npm run demo -- --completo   # idem, mostrando as instruções de todos os agentes
```

## Camadas das instruções

```
cargo    → o cargo pronto (arquivo YAML)
empresa  → o caderno da empresa (vale para todos os agentes)
agente   → as respostas e regras do usuário para aquele agente
limites  → todos os "nunca" + os limites do hub; nada os derruba
tarefa   → o pedido do bloco atual, com o material recebido
```

Em conflito, vale a camada mais específica. A exceção são os limites.

## Agentes como pacotes (HPS)

Desde a etapa 10, cada agente é um pacote no formato HPS (Hub Package Specification): um
`manifest.json` (quem publica, versão, compatibilidade, permissões) e a definição em
`agent/agent.yaml`. Os 8 nativos estão em `agentes-nativos/`. Os contratos e o validador
ficam em `pacotes/contratos`, sem depender do núcleo nem da interface.

- Cada agente é único: papel, nome e capacidades não se repetem. O que se compartilha são
  skills (próxima etapa).
- Os agentes trabalham nas tarefas, seguindo o fluxo, como sempre.
- Conferir pacotes: `node pacotes/servidor/bin/hubagentes.mjs validar [pasta]`.
- Criar e testar um pacote (agente, skill, ferramenta ou integração) com o SDK
  (`pacotes/sdk`): `npm run hubagentes -- criar tool meu-pacote`, depois `testar` e
  `empacotar`. O passo a passo está em [`docs/sdk.md`](docs/sdk.md); o formato, em
  [`docs/hps.md`](docs/hps.md).

## Documentação e próximos passos

- [`docs/arquitetura-v0.3.md`](docs/arquitetura-v0.3.md): a arquitetura atual (2026-11-27), o
  hub como plataforma de agentes extensível por pacotes. A v0.2
  ([`docs/arquitetura-v0.2.md`](docs/arquitetura-v0.2.md)) fica como histórico.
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
  Hub e do comportamento dos agentes (v0.2), a referência para as próximas fases (D44).
- [`docs/windows.md`](docs/windows.md): o app no Windows: gerar o instalador, testar do zero,
  desenvolver e continuar o projeto numa máquina nova.
- [`docs/motores-gratuitos.md`](docs/motores-gratuitos.md): pesquisa dos planos gratuitos e
  dos conectores, com data, fontes e o teste no navegador.
