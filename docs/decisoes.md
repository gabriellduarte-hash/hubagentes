# Registro de decisões

Por que o hubagentes é do jeito que é. Cada decisão tem a data, o contexto, o que foi
decidido e o que isso implica. Quando uma decisão muda, ela não é apagada: ganha uma nova
entrada que diz qual substitui.

Restrição que vale para todas: **a hospedagem precisa continuar gratuita**.

---

## D01. A IA é a do usuário; o hub é um conector (2026-11-22)

**Contexto.** A ideia era criar agentes "usando a assinatura de IA do usuário". A Anthropic e
o Google proíbem que apps de terceiros usem o login das assinaturas (Claude Pro/Max, Gemini
CLI). Contas que fizeram isso foram suspensas.

**Decisão.** O hub não chama modelo nenhum por conta própria. Ele é um servidor MCP: a IA
do usuário (Claude, ChatGPT, Gemini CLI...) se conecta a ele, pede a próxima etapa e entrega
o resultado. Sem IA conectada, existe o modo manual (copiar as instruções, colar a resposta).

**Implica.** Funciona só enquanto alguém está conversando com a IA. Trabalho sozinho em
segundo plano precisa de outro motor (ver D11).

## D02. Monorepo em TypeScript, com um núcleo sem IA (2026-11-22)

**Decisão.** npm workspaces com três pacotes:
`pacotes/nucleo` (esquemas Zod, montador de instruções, execução, agendamento, formatos),
`pacotes/hud` (React + React Flow) e `pacotes/servidor` (hub local, MCP, armazém).
O núcleo roda igual no navegador e no Node.

**Implica.** O painel e o servidor MCP usam a mesma lógica de execução (`vida.ts`). Os dados
usam snake_case; o código usa camelCase; nomes em português.

## D03. Cargos prontos em vez de prompts (2026-11-22)

**Decisão.** Cada cargo é um arquétipo em YAML, curado: personalidade, missão, o que sabe
fazer, limites (`nunca`), checklist e perguntas guiadas. O usuário responde perguntas em vez
de escrever prompt. As instruções são montadas em camadas: cargo → empresa (caderno) →
ajustes do agente → limites. A mais específica vence, exceto os limites, que nada derruba.

## D04. Aprovação humana por padrão (2026-11-22)

**Decisão.** Os agentes entregam rascunhos. Blocos de aprovação param o fluxo até a pessoa
aprovar ou pedir ajuste. Um ajuste refaz o agente e tudo o que depende dele.

## D05. Tarefas como conversas agendadas (2026-11-22)

**Contexto.** Inspiração no kiro.dev.

**Decisão.** Cada tarefa tem um fluxo, um agendamento (manual, semanal, mensal, uma vez) e
uma "vida": a conversa (eventos) e o histórico de execuções (rodadas). Página inicial com
"Qual tarefa vamos criar hoje?".

## D06. Hub local com MCP e sincronia ao vivo (2026-11-23)

**Decisão.** `npm run hub` sobe o painel, a API, o MCP por HTTP (com sessão, para saber qual
IA está conectada) e o agendador. O MCP por stdio atende Claude Code e afins. Os dados ficam
em `~/.hubagentes/espaco.json`, com revisão por seção e trava entre processos. O painel
sincroniza por PATCH e é avisado por SSE.

**Implica.** Conflito: o hub vence nas vidas; o painel vence no resto. Só aceita conexões de
`localhost` (proteção contra DNS rebinding).

## D07. Resultados viram arquivos de verdade (2026-11-23)

**Contexto.** Uma planilha saía como texto CSV.

**Decisão.** O núcleo gera .xlsx, .docx, .csv, .eml e .md à mão (com fflate, licença MIT).
Valores brasileiros viram números (R$, datas, %). O hub salva tudo em
`~/Documentos/hubagentes/<tarefa>/<data> - execução N/`.

## D08. Equipe fixa: um personagem por cargo (2026-11-23)

**Situação (2026-11-25):** os papéis foram substituídos por D22. Nomes, desenhos e regras continuam.

**Contexto.** O Gabriel desenhou personagens e quis nomes fixos.

**Decisão.** Nix (assistente), Patch (atendimento), Glitch (marketing), Byte (financeiro),
Nova (RH), Hex (projetos), Quark (pesquisa), Dot (revisão). O hub fala pelo Loop. Não existe
"contratar" nem dois Nix: num bloco, o personagem faz o **trabalho de sempre** do cargo ou
recebe uma **instrução específica**. Dados antigos com outros nomes ou cargos repetidos são
juntados sozinhos ao personagem do cargo.

**Implica.** O nome é interno: para fora, o agente assina como a empresa orientar.
Reserva para cargos futuros: Bloop, Echo, Flux, Wisp, Rune, Mote.

## D09. Identidade visual "definida" (2026-11-24)

*Situação: substituída pelo visual v5 (D33). O Archivo saiu; ficam a Geist, a Geist Mono e as
cores dos personagens, agora só como detalhe.*

**Histórico.** v1 "papel e tinta" (creme, cor chapada) → v2/v3 preto e branco com serifada
(achada divertida demais) → **v4**.

**Decisão.** Títulos em Archivo 800 levemente expandida, interface em Geist, rótulos em Geist
Mono. Caixas quadradas (raio 8 px) com contorno de tinta, layout simétrico. Cor sólida e de
alto contraste só nos pontos de destaque (personagens, status, marca-texto, etiquetas). Cada
cor tem um texto legível por cima (contraste de 4.5:1 ou mais). Fontes com licença OFL,
servidas junto com o painel.

## D10. Conversa como chat de IA (2026-11-24)

**Contexto.** Inspiração no kiro.dev e nos chats de IA.

**Decisão.** Cada execução é um bloco: o carregamento em cima (estado, "x de y etapas",
barra por etapa, cronômetro, a frase do momento) e a atividade embaixo, uma linha por etapa.
O bloco é montado a partir dos eventos que já existiam; nada novo é salvo.

## D11. Online e independente, com motores gratuitos no navegador (2026-11-24)

**Ajuste (2026-11-25):** com o runtime no hub local, a chave passa do painel para o hub, só na memória (D23).

**Contexto.** O Gabriel quer o hub online, funcionando sem o hub local, e que o usuário possa
ligar contas gratuitas para rodar as tarefas, mesmo que alguma etapa pare por limite.

**Decisão.** Cada personagem pode ter um **motor**. O padrão continua sendo a IA conectada
ou o modo manual. Os motores gratuitos rodam no próprio navegador, com a conta do usuário:

- **OpenRouter**, com botão "Conectar conta" (login OAuth PKCE, sem senha no hub);
- **Gemini** e **Groq**, colando uma chave gratuita.

Os três aceitam chamadas diretas do navegador (testado em 2026-11-24, ver
`motores-gratuitos.md`) e falam o formato de chat da OpenAI, então um adaptador só atende
todos. As listas de modelos são lidas ao vivo, porque os modelos gratuitos mudam.

**Segurança das chaves.** A documentação do OpenRouter recomenda não guardar a chave no
armazenamento do navegador. Por isso:

- por padrão, a chave fica só na memória e some ao fechar a aba;
- "lembrar neste navegador" é opcional, com aviso;
- a chave do OpenRouter é criada com limite de gasto e data para expirar;
- as chaves nunca vão para o arquivo exportado, para o hub local nem para o repositório.

**Quando a cota acaba.** A etapa espera e a execução não quebra: o usuário troca o motor,
usa a IA conectada ou faz no modo manual. A tela mostra o uso da cota quando o provedor
informa.

**Implica (visto ao implementar).**

- O motor só trabalha com o painel aberto.
- Antes de entregar, o painel confere se a etapa ainda é a mesma: se alguém entregou ou
  cancelou no meio, a resposta do motor é descartada.
- O campo `motor` entrou no esquema do agente. Um hub ligado antes dessa atualização recusa
  as execuções novas; o painel avisa para reiniciar o hub.

## D12. Nuvem no Supabase (2026-11-24)

**Situação (2026-11-25):** pausada por D21.

**Decisão.** Para o painel online ter login, guardar os dados em qualquer aparelho e servir
de conector: Supabase Auth (que também é o servidor OAuth 2.1 do conector), Postgres e uma
Edge Function `/mcp`.

**Alternativa registrada.** Cloudflare Workers (100 mil pedidos por dia grátis, biblioteca
OAuth pronta). O Supabase ganhou por juntar login, banco e função num lugar só, que o Gabriel
já usa.

**Implica.** O plano gratuito pausa projetos parados e limita o número de projetos ativos.

## D13. Conector MCP remoto na IA do usuário (2026-11-24)

**Situação (2026-11-25):** adiado por D21. O MCP local (D06) continua.

**Decisão.** O hub online também será um conector que o usuário adiciona na IA dele, como os
conectores do Supabase ou do Google. É o caminho permitido para usar a assinatura (D01).

**Situação em 2026-11-24:**

- Claude: conector personalizado por URL até no plano Free (1 conector);
- ChatGPT: só planos pagos;
- app do Gemini: em liberação, com restrições de região.

## D14. Ordem das próximas etapas (2026-11-24)

**Situação (2026-11-25):** substituída por D24.

1. Motores gratuitos no navegador.
2. Supabase: login e dados na nuvem.
3. Conector MCP remoto.
4. Publicar o painel no GitHub Pages.

Motores primeiro porque deixam o painel útil online sem servidor nenhum.

## D15. Agendamento sem ninguém olhando fica para depois (2026-11-24)

**Situação (2026-11-25):** revista em D20. No app desktop, a chave não sai do computador, e isso fica possível.

**Contexto.** O conector só trabalha quando alguém pede no chat, e o motor do navegador só
roda com a página aberta.

**Decisão.** No horário, a execução abre e espera o motor ou o usuário. Rodar sozinho
exigiria guardar a chave do usuário no servidor. Essa decisão de confiança fica adiada.

## D16. Testes nunca tocam o hub do Gabriel (2026-11-23)

**Contexto.** Um teste ponta a ponta usou sem querer o hub real dele, na porta 4321.

**Decisão.** Testes usam a porta 4399, conferem se ela está livre, guardam os dados numa
pasta temporária que é apagada no fim, e o cliente MCP de teste se chama `teste-e2e`.

## D17. Começar sem montar nada: o pedido direto (2026-11-25)

**Contexto.** O Gabriel tentou revisar um texto com o Dot e não conseguiu. Ele queria abrir
uma tarefa, soltar o documento na conversa e depois passar o resultado para outra tarefa que
o mandasse por e-mail. O caminho exigia criar a tarefa, escolher o modelo e achar onde pôr o
material. Duas travas ficavam escondidas: perguntas obrigatórias sem resposta e a empresa sem
nome no Caderno bloqueavam qualquer execução.

**Decisão.**

- **Pedido na página inicial.** A pessoa escreve o pedido ou solta um arquivo. O hub sugere
  quem faz, pelas palavras do pedido e pelos nomes dos arquivos, e dá para escolher outro
  personagem. "Começar" abre a conversa com a execução já rodando.
- **Uma tarefa de pedidos por personagem.** O pedido roda na tarefa "Pedidos para <nome>"
  daquele personagem: pedido → personagem → resultado. Ela é criada no primeiro pedido e
  reaproveitada nos seguintes. A instrução do bloco é: "atenda ao pedido que veio no
  material, do jeito do seu cargo".
- **O campo da conversa começa execuções.** Sem execução aberta, o que a pessoa escreve ou
  anexa no campo vira uma execução nova com o botão "Começar". Anotar no registro virou um
  link ao lado do campo.
- **Avisos no lugar de erros.** Perguntas obrigatórias sem resposta e empresa sem nome não
  bloqueiam mais: o agente trabalha com o que tem. Sem o nome, as instruções dizem "Sobre a
  empresa".
- **Mandar para outra tarefa.** O resultado de uma execução vai como anexo para o campo de
  outra tarefa, pronto para começar.

**Implica.**

- `Caderno.empresa` passou a ser opcional e a saída ganhou `enviar_para`. Um hub ligado
  antes dessa mudança recusa os dados novos e precisa ser reiniciado, como em D11.
- A saída da tarefa de pedidos usa o formato do modelo do cargo: o Dot entrega documento, o
  Byte entrega planilha.

## D18. Arquivos como material, lidos no próprio aparelho (2026-11-25)

**Decisão.** Arquivos podem ser anexados ou soltos no pedido e na conversa. O texto sai no
navegador e vira material, com o nome de cada arquivo como título (`### Arquivo: nome`).
Nada é enviado para fora para converter.

| Tipo | Como é lido |
|---|---|
| Word (.docx), Excel (.xlsx) | fflate, o mesmo dos arquivos de saída (D07); tabelas viram tabelas em Markdown, uma por aba |
| PDF | pdf.js, da Mozilla (Apache-2.0), carregado só quando alguém anexa um PDF |
| Texto, Markdown, CSV, TSV, JSON, HTML, XML, YAML, e-mail (.eml) | direto |

Limites e recusas:

- arquivo de até 20 MB;
- texto cortado em 120 mil caracteres, com aviso, porque material gigante estoura as cotas
  gratuitas;
- .doc e .xls antigos recebem um pedido para salvar como .docx ou .xlsx;
- um PDF escaneado, só com imagem, recebe o aviso de que não tem texto.

**Alternativa registrada.** Mandar o arquivo bruto para a IA, como anexo que ela lê sozinha.
Ficou para depois: cada provedor aceita de um jeito, e o modo manual e o MCP trabalham com
texto.

**Implica.**

- O agente recebe o texto, não o arquivo: imagens e comentários do Word se perdem. O arquivo
  de resultado é gerado de novo pelo hub (D07).
- O hub serve `.mjs` como JavaScript, para o worker do pdf.js.

## D19. Resultado por e-mail: rascunho agora, envio automático com o Supabase (2026-11-25)

**Situação (2026-11-25):** o envio passou a ser pelo hub, por SMTP, com aprovação (D31).

**Contexto.** O Gabriel quer receber o documento revisado por e-mail.

**Decisão.** O navegador não envia e-mail sozinho, e o hub local não deve guardar senha de
e-mail. Por enquanto:

- a saída pode ter um destinatário ("Enviar por e-mail para", no inspetor ou no pedido);
- o resultado ganha um **rascunho .eml com o arquivo anexado**, que abre no programa de
  e-mail do computador (no Outlook, já como rascunho pronto para enviar);
- "Abrir no e-mail" usa mailto, que só leva o texto, até 1.500 caracteres; mailto não leva
  anexo;
- o hub local salva o .eml junto com os outros arquivos da execução.

**Depois (Etapa 2).** Envio automático por uma Edge Function do Supabase, com um provedor de
e-mail de plano gratuito, a escolher nessa etapa.

## D20. Novo escopo: app local de agentes, a partir da arquitetura v0.2 (2026-11-25)

**Contexto.** O Gabriel reestruturou o projeto com o ChatGPT no documento "HUD: Arquitetura e
Especificação do Projeto" v0.2 (cópia em [`arquitetura-v0.2.md`](arquitetura-v0.2.md)). O
documento descreve um app desktop de agentes, local primeiro: o usuário descreve a tarefa e o
sistema planeja e executa as etapas. Os agentes usam ferramentas (arquivos, planilhas, web,
terminal, Git) sob um motor de permissões.

**Decisão.** O documento vira a base do produto e é aplicado sobre o que já existe, sem
recomeçar. Boa parte dele já está feita:

| No documento | No hubagentes |
|---|---|
| Workflow como DAG, com dependências, paralelismo e retomada | Fluxo, compilador (ordem topológica, ciclos) e execução com aprovação (D03, D04) |
| Fluxo padrão: escolher o agente, descrever, anexar, executar, ver os artefatos | Pedido direto (D17), anexos (D18), arquivos de resultado (D07) |
| Task Monitor | Conversa como chat de IA (D10) |
| Workflow Studio | Canvas do fluxo |
| AI Models e Provider Manager | Motores de IA (D11) |
| Event & History | Conversa, registro e histórico de execuções (D05) |
| Assinatura não vale como API; nada de cookies ou tokens privados | D01 |
| Ação sensível pede aprovação; e-mail sai como rascunho | D04, D19 |
| Documentos lidos no computador | D18 |

O que é novo:

- ferramentas que os agentes chamam, com o registro de ferramentas e o motor de permissões;
- o orquestrador que monta o plano sozinho e a delegação por capacidade;
- consumo com limites e SQLite;
- o Patch programador;
- o app desktop.

Continuam valendo:

- D01: o MCP do hub segue como um jeito de trabalhar com a assinatura da IA do usuário;
- D02 a D07;
- D05: o documento não fala de agendamento, e ele continua;
- D06: o hub local vira o runtime do documento;
- D09, D10 e D16 a D19.

**Implica.**

- **Plataforma.** O documento prioriza o Windows. O desenvolvimento continua no Linux do
  Gabriel, com código que roda nos dois sistemas: caminhos de pasta, e o terminal do Patch
  (PowerShell no Windows, bash no Linux). O Windows é testado na etapa do app desktop.
- **Nome.** O documento chama o produto de "HUD". O repositório continua hubagentes até
  alguém decidir.
- **Agendamento (D15).** Com tudo no computador do usuário, a chave não sai da máquina, e o
  agendamento sem ninguém olhando volta a ser possível.

## D21. Nuvem pausada (2026-11-25)

**Substitui** a ordem de D14 e adia D12 e D13.

**Contexto.** O documento põe login, sincronização na nuvem e runtime remoto fora do MVP, e
pede que nada dependa de servidor central.

**Decisão.**

- Supabase (login e dados) e o conector MCP remoto vão para "Depois".
- O GitHub Pages pode voltar como vitrine do modo navegador, que já funciona sem servidor com
  os motores no navegador.
- A hospedagem continua gratuita.

**Implica.**

- O envio automático de e-mail (D19) sai do Supabase e passa para o runtime local, sempre com
  aprovação.
- A pesquisa de D12 e D13 continua registrada para quando a nuvem voltar.

## D22. Papéis novos da equipe (2026-11-25)

**Substitui** os papéis de D08. Continuam valendo:

- os nomes, os desenhos e as cores;
- um personagem por papel;
- "trabalho de sempre" ou instrução específica;
- o nome do personagem como interno.

| Personagem | Antes (D08) | Agora |
|---|---|---|
| Dot | Revisor de Qualidade | Assistente geral: recebe o pedido e encaminha |
| Nix | Assistente Executivo | Pesquisa, navegação, coleta e fontes |
| Byte | Analista Financeiro | Dados, planilhas, estatística e análises |
| Patch | Atendente de Clientes | Programação: código, terminal, Git e GitHub |
| Glitch | Redator de Marketing | Criação e produção de conteúdo |
| Nova | Analista de RH | Planejamento, estratégia e estruturação de problemas |
| Hex | Gerente de Projetos | Revisão, validação, consistência e qualidade |
| Quark | Analista de Pesquisa | Investigação técnica e diagnóstico |

**Implica.**

- O trabalho de escritório não se perde: o conteúdo dos cargos antigos vira modelo de tarefa
  do personagem mais próximo. Proposta, a confirmar na etapa da equipe:

  | Cargo antigo | Vai para |
  |---|---|
  | Assistente executivo, atendimento | Dot |
  | Revisão | Hex |
  | Projetos | Nova |
  | Pesquisa | Nix |
  | Financeiro | Byte |
  | Marketing | Glitch |
  | RH | sem dono: vira modelo de tarefa ou ganha um personagem reserva |

- Os dados salvos com os cargos antigos são convertidos sozinhos, como em D08.
- O MVP do documento começa com Dot, Nix, Byte e Patch. Os outros quatro fazem o trabalho de
  sempre e ganham ferramentas depois.
- A reserva continua: Bloop, Echo, Flux, Wisp, Rune, Mote.

**Visto ao implementar (2026-11-25).**

- **RH:** ficou com a Nova, que já era a personagem do RH. Ela leva currículos, vagas e cultura
  da empresa, junto com planos e projetos.
- **Ids internos:** não mudam. O agente que era o revisor continua com o mesmo id e passa a se
  chamar Hex. Assim o histórico das conversas continua apontando para o papel certo.
- **Perguntas:** todas opcionais. O aviso de pergunta obrigatória continua no núcleo, para
  quando um papel precisar.
- **Sem pista no pedido:** a sugestão de quem faz cai no Dot, a porta de entrada.

## D23. Tecnologia: TypeScript, hub em Node como runtime, Electron como casca (2026-11-25)

**Contexto.** O documento propõe Tauri, núcleo em Rust, workers em Python e SQLite. Ele mesmo
diz que a stack "é uma proposta inicial, não uma decisão irreversível", e que a prioridade é a
manutenção por uma pessoa só. O Gabriel pediu a decisão técnica mais adequada.

**Decisão.**

- **Uma linguagem só, TypeScript.** O núcleo continua o de D02. O hub local em Node vira o
  runtime: ferramentas, permissões, chamadas aos modelos e processos.
- **Casca desktop: Electron**, na etapa de distribuição. O runtime já é Node, e o Electron:
  - traz o Node junto;
  - guarda segredos no cofre do sistema com `safeStorage` (DPAPI no Windows, Keychain no
    macOS, libsecret ou kwallet no Linux);
  - roda trabalhos em processos separados (`utilityProcess`).
- **SQLite pelo próprio Node** (`node:sqlite`): já vem no Node 24, sem módulo nativo para
  compilar.
- **Python só quando fizer falta, pelo Pyodide** (Python em WebAssembly, como no datahub). Ele
  roda isolado, sem acesso ao sistema e sem o usuário instalar nada.
- **Dados com DuckDB**, que tem pacote para Node.

**Alternativas registradas.**

- **Núcleo em Rust com Tauri, como no documento.**
  - Seriam três linguagens para uma pessoa manter.
  - Seria preciso reescrever o que já funciona: esquemas, montador, execução, arquivos, MCP e
    218 testes.
  - O runtime passa o tempo esperando rede e processos, e o Rust não traz ganho nisso.
  - A segurança vem do isolamento entre processos e do motor de permissões, não da linguagem.
- **Tauri com o hub em Node ao lado (sidecar).**
  - Precisaria embutir um Node de 80 a 100 MB, o que anula a vantagem de tamanho do Tauri.
  - Ainda pediria código Rust de ligação.
  - No Linux, o Tauri usa o WebKitGTK, que desenha diferente do Chromium.

**Reavaliar se** o tamanho do instalador virar problema ou se aparecer algo que só o Rust
resolve. Antes de empacotar, confirmar que o `node:sqlite` funciona na versão do Electron da
época; se não funcionar, usar SQLite em WebAssembly.

**Implica.** Até existir o app desktop, o painel entrega a chave do motor ao hub, que a guarda
só na memória. Ela continua fora de arquivos, da exportação e do repositório (ajuste de D11).
Com o Electron, a chave vai para o cofre do sistema.

## D24. Ordem das novas etapas (2026-11-25)

**Substitui** D14. Detalhes e critérios de aceite em [`roteiro.md`](roteiro.md).

2. Equipe nova (D22).
3. Runtime local com ferramentas: o marco do Dot.
4. Persistência em SQLite e consumo com limites.
5. Orquestrador: o plano montado sozinho.
6. Ferramentas de dados e web: o teste de aceitação do MVP.
7. Patch: código, terminal e Git.
8. Integrações: envio de e-mail, GitHub, cliente MCP.
9. App desktop e distribuição.

**Por que nesta ordem.**

- **Equipe primeiro.** Tudo depois depende de quem faz o quê, e é a etapa mais barata.
- **Runtime com ferramentas em seguida.** É o "próximo marco técnico" do documento.
- **SQLite logo depois.** Cada chamada de ferramenta gera eventos, e o arquivo JSON não foi
  feito para esse volume.
- **App desktop por último.** É só a casca: o runtime já roda no hub, e o Electron apenas o
  embrulha.

## D25. IA da equipe: conectar uma vez, o hub trabalha (2026-11-25)

**Contexto.** O primeiro teste do Gabriel com o OpenRouter não funcionou. Ele conectou a
conta, mas conectar não escolhia a IA de ninguém: era preciso abrir cada personagem e escolher
o motor. Faltavam também o passo a passo para conseguir as chaves, um teste de verdade e erros
que dissessem o que fazer. Ele pediu para deixar prático e claro acessar outras IAs e pegar as
chaves certas.

**Decisão.**

- **IA da equipe.** O Caderno guarda a IA da equipe (`motor_padrao`). Quem não tem uma IA
  própria trabalha com ela. Cada personagem pode ter outra IA ou ficar no manual
  (`motor: "manual"`). A primeira IA conectada vira a da equipe, com o modelo recomendado.
- **Conectar = testar.** "Conectar e testar" lista os modelos e pede uma resposta curta ao
  recomendado. Se esse modelo estiver fora do ar, tenta o próximo, até três. Chave recusada
  não é guardada.
- **Guia por IA.** Cada IA mostra para quem é, o passo a passo para pegar a chave, o botão
  que abre a página certa, o aviso de quando a chave colada não parece dela e os limites.
- **Erros com a solução.** Cada erro vem com o que fazer e o link certo: privacidade do
  OpenRouter, permissão "Models" do token do GitHub, Ollama fechado, cota, modelo fora do ar.
- **O hub trabalha.** Com o hub ligado, as etapas são feitas por ele, mesmo com o painel
  fechado. O executor do navegador fica só para o painel sem hub.
- **Execução começada por MCP fica com a IA que começou.** O hub não disputa a etapa com ela.
- **Tentativas automáticas.** Erro do provedor, modelo fora do ar ou limite por minuto
  ganham até duas tentativas (5 s e 20 s). Depois, a etapa para e espera a pessoa.
- **Chaves no cofre do sistema.** O hub guarda as chaves no cofre do sistema: GNOME Keyring
  ou KWallet no Linux, Credential Manager no Windows, pelo `@napi-rs/keyring` (MIT, binários
  prontos, sem script de instalação). Sem cofre, vão para um arquivo com permissão 600. O
  painel só fica sabendo quais IAs estão conectadas.
- **Chaves antigas do navegador.** Chaves que estavam no navegador vão para o cofre na
  primeira vez que o painel acha o hub.
- **IAs novas:** GitHub Models, Mistral, Ollama (no computador) e OpenAI (paga). Cerebras
  ficou de fora: não tem plano grátis permanente. Pesquisa em `motores-gratuitos.md`.
- **Modelo recomendado.** Escolhido por preferência dentro da lista ao vivo. No OpenRouter, o
  recomendado é o roteador `openrouter/free`, que escolhe sozinho um modelo grátis disponível.

**Substitui**, em D11:

- "as chaves nunca vão para o hub local" (agora vão para o cofre do sistema, pelo hub);
- "o motor só trabalha com o painel aberto" (com o hub, não precisa mais).

**Antecipa** de D23 e D24 o cofre do sistema (que seria só no app desktop) e a parte de
provedores da etapa 3 (adaptador no núcleo, Ollama). As ferramentas e as permissões continuam
na etapa 3.

**Implica.**

- `Caderno.motor_padrao`, `Agente.motor: "manual"` e quatro provedores novos entraram no
  esquema, então o hub precisa ser reiniciado.
- Com o agendamento do hub e a IA da equipe, uma tarefa agendada já roda sozinha no computador
  do usuário. D15 se resolve no modo local.
- Teste ponta a ponta feito com um Ollama simulado na porta 11434: o hub faz a etapa, a falha
  aparece com a ajuda, e "Tentar de novo" funciona.

## D26. Ferramentas e motor de permissões no hub (2026-11-25)

**Contexto.** Etapa 3 do roteiro: o agente pede uma ferramenta, o hub confere a permissão,
executa, e o resultado volta para o modelo (arquitetura §11, §13 e §20).

**Decisão.**

- **Onde fica cada parte.**
  - No núcleo: a lista de ferramentas (esquema Zod, que vira JSON Schema para o modelo) e o
    laço do agente (`rodarAgente`).
  - No hub: quem executa e o motor de permissões. O agente só pede; nunca encosta no sistema.
- **Primeiras ferramentas:**
  - `ler_arquivo`: Word, Excel, PDF, texto, CSV, HTML e e-mail, com o mesmo leitor dos anexos;
  - `listar_pasta`;
  - `salvar_arquivo`: .docx e .xlsx de verdade, ou texto.
  Cada cargo usa as que declara e que já existem.
- **Política de permissões:**

  | Situação | Decisão |
  |---|---|
  | Ler, listar ou criar dentro das pastas autorizadas | sem perguntar |
  | Substituir arquivo, sair das pastas, arquivo `.env` | pergunta |
  | O próprio cofre do hub, credenciais (.ssh, .gnupg, .aws...), arquivos do sistema | nunca |

  Atalhos (symlinks) são seguidos antes de decidir, para ninguém escapar por um atalho.
- **Pastas autorizadas.** Ficam em `<dados>/permissoes.json`, fora do arquivo exportado,
  porque são deste computador. A pasta pessoal inteira e a raiz não podem ser autorizadas.
- **Pergunta na conversa.** A etapa para, a linha do agente mostra "Dot quer salvar X" com
  Permitir, Sempre nesta pasta e Negar, e o menu avisa. Negar volta para o modelo como erro, e
  ele entrega sem o arquivo.
- **Rastro.** Cada uso vira um evento `ferramenta` na linha do agente: "Leu …", "Salvou …",
  "Não é permitido …".
- **Modelo sem ferramentas.** Se o modelo não aceitar ferramentas, a etapa é feita só com
  texto (`semFerramentas`).
- **Limites.**
  - Até 8 voltas por etapa; depois, o agente entrega com o que tem.
  - Resultado de ferramenta cortado em 60 mil caracteres.
  - Ler até 20 MB e salvar até 5 MB.
  - Depois de usar uma ferramenta, o hub não repete a etapa sozinho: poderia salvar duas
    vezes.

**Adiado.** Resposta em streaming: o progresso já aparece por ferramenta e por fase (pensando,
usando ferramenta, esperando você). O streaming de texto fica para quando fizer diferença.
*Situação: feito em D33 (o texto chega ao vivo na conversa).*

## D27. SQLite como armazém de documentos, consumo, limites e perfis (2026-11-25)

**Contexto.** Etapa 4 do roteiro: persistência, consumo com limites e perfis de modelo
(arquitetura §7.4, §9 e §12).

**Decisão.**

- **SQLite pelo Node.** `espaco.db` (`node:sqlite`, modo WAL) no lugar do `espaco.json`. O
  modelo de dados não mudou:
  - cada seção (caderno, agentes, tarefas, a vida de cada tarefa) é um documento JSON com
    revisão, numa tabela `secoes`;
  - as tabelas relacionais da arquitetura (§12) ficam para quando fizerem falta. O que mudou
    foi o motor: transação de verdade entre o hub e o processo MCP, e gravação só do que
    mudou.
- **Migração automática.** Na primeira vez, o `espaco.json` é importado e guardado como
  `espaco.json.migrado`. Testado numa cópia dos dados do Gabriel: revisão 48, 3 tarefas,
  3 conversas.
- **Consumo.** Cada etapa feita pela IA da equipe grava tokens (quando o provedor informa),
  modelo, tempo, ferramentas usadas e se deu certo, na tabela `uso`.
- **Limites.** Etapas por dia, tokens por dia e tokens por mês ficam em `<dados>/config.json`,
  deste computador.
  - Ao chegar no limite, a etapa para com o motivo, como uma cota.
  - Aumentar o limite destrava na hora.
  - Custo em dinheiro fica para os motores pagos: nos grátis, ele é zero.
- **Perfis de modelo.** Econômico, equilibrado, raciocínio, código, visão e local.
  - Cada cargo declara o seu: Dot econômico, Byte e Quark raciocínio, Patch código, os outros
    equilibrado.
  - Com "escolher o modelo pelo trabalho de cada um", o hub acha o modelo do perfil **na
    mesma IA**. Se nada casar, vale o modelo da equipe.
- **Troca compatível.** Modelo fora do ar ou cota por minuto faz o hub tentar outro modelo da
  mesma IA, até três. Grátis só troca por grátis. Nunca troca de provedor: os dados não vão
  para outra empresa sem a pessoa escolher.
- **Retomada.** A execução já era gravada a cada etapa. Com o hub desligado no meio de uma
  etapa, ao voltar ele refaz só aquela etapa (há teste).

**Implica.**

- Electron (etapa 9) precisa ter o `node:sqlite`: conferir na hora de empacotar (D23).
- Um processo MCP de versão anterior, ainda aberto, continuaria gravando no `espaco.json`
  antigo. Depois de atualizar, é preciso reiniciar o hub e a IA conectada por MCP (o Claude
  Code, por exemplo).

## D28. O Dot monta o plano; delegação por capacidade (2026-11-25)

**Contexto.** Etapa 5 do roteiro (arquitetura §7): "a IA planeja; o Workflow Engine executa".

**Decisão.**

- **O plano é um modelo de tarefa.** O Dot lê o pedido e responde um JSON: título, etapas com
  cargo, instrução e dependências, formato do resultado e se precisa de aprovação. O plano
  vira um modelo de tarefa, no mesmo formato dos prontos. Por isso o fluxo, o compilador
  (DAG), a execução, as aprovações, a conversa e o canvas são os que já existiam: nenhum motor
  novo de workflow.
- **Plano seguro por construção.**
  - No máximo 4 etapas.
  - Cada etapa só depende de etapas anteriores, então não tem ciclo.
  - Cargo desconhecido é recusado.
  - JSON torto ganha uma segunda chance com o problema explicado.
- **Toda etapa recebe o pedido original**, além do resultado das etapas de que depende.
- **Aprovação** só entra quando há um único resultado final, pela regra do compilador.
- **Antes de começar, a pessoa vê o plano**: quem, o quê, a ordem e o formato. Ela escolhe
  entre Começar, Ver e mudar no canvas (cria a tarefa sem começar, com o pedido guardado no
  campo), Refazer ou Cancelar.
- **Quando é a equipe.** "Equipe · o Dot planeja" é sugerido quando o pedido toca dois ou
  mais cargos e há IA conectada. Sem IA, vale a sugestão por palavras de D17.
- **Delegação por capacidade.** Todo agente rodado pelo hub ganha `pedir_ajuda` (capacidade +
  pedido).
  - O hub acha quem oferece a capacidade, roda a parte dele com as instruções e as ferramentas
    do cargo, e devolve a resposta.
  - Limites: duas ajudas por etapa, e quem ajuda não pede ajuda (profundidade 1).
  - A conversa mostra "Pediu ajuda ao Nix…" e "Nix respondeu…", e o consumo do ajudante
    entra na conta com o nome dele.

**Implica.** Toda etapa feita pelo hub agora oferece ferramentas ao modelo. Modelos sem
ferramentas caem no modo só texto (D26).

## D29. Dados com SQL em memória, busca pela Tavily, Python para depois (2026-11-25)

**Contexto.** Etapa 6 do roteiro: ferramentas de dados e de web, e o teste de aceitação do
MVP (arquitetura §16).

**Decisão.**

- **`consultar_dados` sem DuckDB.** A planilha (.xlsx, cada aba), o CSV ou o JSON viram um
  SQLite em memória, o mesmo `node:sqlite` do armazém.
  - Colunas com R$, % e números brasileiros viram números.
  - Sem SQL, a ferramenta mostra as tabelas, as colunas e as primeiras linhas. Com SQL,
    devolve até 200 linhas.
  - Só SELECT/WITH, uma consulta por vez.
  - O arquivo inteiro nunca vai para o modelo (arquitetura §12).
- **Por que não DuckDB/Polars.** Seriam dependências nativas grandes; o SQL que a análise usa
  (SUM, AVG, GROUP BY, janelas) o SQLite já tem. Reavaliar para Parquet ou arquivos grandes.
- **`buscar_web` pela Tavily.** 1.000 buscas grátis por mês, sem cartão, feita para agentes;
  a Brave passou a pedir cartão. (Revisto em D41: a busca padrão agora é o DuckDuckGo, sem
  conta; a Tavily ficou opcional.)
  - A chave fica no cofre do sistema (o cofre agora guarda também serviços, não só IAs).
  - A consulta sai do computador para a Tavily, e a tela diz isso.
  - Para os testes, o endereço muda com `HUBAGENTES_BUSCA_URL`.
- **`ler_pagina` pelo próprio hub, sem terceiro.**
  - Tira o texto do HTML.
  - Recusa o próprio computador, a rede local e os metadados de nuvem, conferindo o DNS e cada
    redirecionamento (proteção contra SSRF).
  - Até 3 redirecionamentos; só texto.
- **Python (Pyodide) fica para depois.** O teste do MVP passou sem ele, e o Pyodide traria
  dezenas de MB e download de pacotes. Entra quando uma análise pedir estatística que o SQL não
  faz.

**Aceite do MVP.** No navegador, com Ollama e Tavily simulados, o pedido "Leia a planilha
vendas.csv, pesquise o preço de mercado do papel A4, analise os dados, crie um relatório e
salve o documento no computador" fez isto:

- sugeriu a equipe;
- o Dot planejou Byte → Nix → Glitch;
- o Byte consultou a planilha com SQL;
- o Nix buscou na web;
- o Glitch salvou `relatorio-vendas.docx` com a tabela e o preço de mercado.

Ninguém configurou etapa por etapa.

## D30. Patch: projeto de código, terminal com política, commit com aprovação (2026-11-25)

**Contexto.** Etapa 7 do roteiro (arquitetura §4.1): o Patch programa, roda testes e usa git,
sem acesso irrestrito ao computador.

**Decisão.**

- **Projeto de código.** Uma pasta autorizada pode ser marcada como "projeto de código". Lá, o
  Patch lê, busca, edita e roda comandos sem perguntar: cada mudança vira um diff, e o git
  desfaz. Fora dela, editar e rodar perguntam.
- **Ferramentas:**
  - `ler_codigo`: com número de linha e por trechos;
  - `buscar_codigo`: regex, ignorando node_modules, .git e builds;
  - `editar_codigo`: troca de trecho exato, único no arquivo, devolvendo o diff;
  - `terminal`;
  - `git`.
- **Política de comandos**, avaliada pedaço por pedaço (&&, ||, ;, |):

  | Comandos | Decisão |
  |---|---|
  | `sudo`, `rm -rf /` ou `~`, discos, desligar, `curl \| sh`, bomba de processos, `git push`, qualquer menção a credenciais ou ao cofre do hub | negar |
  | Só leem, testam ou constroem: `npm test`, `npx vitest`, `pytest`, `git status/diff/log`, `ls`, `grep`... | rodar |
  | O resto: instalar, apagar, gravar com `>`, caminhos fora do projeto | perguntar, mostrando o comando |

  O comando roda com no máximo 2 minutos (o grupo de processos é morto) e a saída é cortada
  em 30 mil caracteres. As variáveis de ambiente com cara de segredo (token, key, senha...)
  são tiradas.
- **Git.**
  - Status, diff, log, lista de branches e criar branch rodam direto.
  - O **commit sempre pergunta, mostrando o diff completo**. Negado, as mudanças ficam nos
    arquivos sem commit.
  - Push e merge não existem na ferramenta, e o push pelo terminal é negado: publicar fica
    com a pessoa.
- **Tela.** O pedido de permissão mostra o comando ou o diff. "Sempre nesta pasta" só aparece
  para arquivos. Na conversa, cada edição tem "ver o diff".

**Aceite.** Num projeto de teste com git e um bug real (a soma subtraía), o Patch fez isto:

- criou a branch `corrige-soma`;
- leu o código e corrigiu;
- rodou `node teste.js`, que passou;
- pediu o commit, com o diff.

O commit só existiu depois do Permitir; negado, não houve commit. Isso foi verificado no
teste do hub e no navegador.

## D31. Integrações: e-mail por SMTP, GitHub e cliente MCP (2026-11-25)

**Substitui** o "envio automático com o Supabase" de D19.

**Contexto.** Etapa 8 do roteiro (arquitetura fase 6): operações externas autorizadas e
registradas.

**Decisão.**

- **E-mail.**
  - Envio pela conta da própria pessoa, por SMTP, com o nodemailer 10.5.0 (MIT-0, só
    JavaScript, versão com mais de duas semanas).
  - A senha (no Gmail, a senha de app) vai para o cofre do sistema; servidor e usuário, para
    `config.json`.
  - `enviar_email` **sempre** pede aprovação, mostrando para quem, o assunto, o texto e os
    anexos.
  - No resultado de uma execução, "Enviar agora" manda pela conta: o clique é a aprovação, e
    fica uma nota na conversa.
  - Outlook e Hotmail pessoais exigem OAuth e ficam de fora por enquanto.
- **GitHub.**
  - Token fine-grained da pessoa, guardado no cofre.
  - Ler repositórios, issues e PRs é direto.
  - Abrir issue, comentar e abrir PR pedem aprovação.
  - O push continua com a pessoa (D30), então um PR só abre de uma branch que ela já publicou.
- **Cliente MCP.**
  - O hub se conecta a servidores MCP que a pessoa cadastrar, por comando ou por endereço, e
    oferece até 20 ferramentas deles aos agentes, como `mcp__<servidor>__<ferramenta>`, com o
    JSON Schema original.
  - Cada uso pergunta, mostrando os argumentos, a não ser que o servidor esteja marcado como
    confiável. O servidor MCP do próprio hub continua.
- **Automação de navegador (Playwright):** adiada. A leitura de páginas (D29) cobre a
  pesquisa, e um navegador controlado traria um peso que nenhuma tarefa pediu ainda.

**Aceite.** Testado no hub, com transporte de e-mail, API do GitHub e servidor MCP simulados:

- o e-mail só sai depois do Permitir, e negado não sai;
- a issue é criada com o pedido certo só depois da aprovação;
- o agente usa a ferramenta de um servidor MCP de verdade (iniciado no teste) depois da
  permissão.

Cada operação fica registrada na conversa.

## D32. App desktop em Electron; publicar espera a licença (2026-11-25)

**Contexto.** Etapa 9 do roteiro (arquitetura fase 8): instalador, o app sempre ligado e a
distribuição.

**Decisão.**

- **O pacote.** `pacotes/desktop`, com Electron 45.3.0 (versão com mais de duas semanas). O
  main junta o hub, o núcleo e o servidor num arquivo só (esbuild) e roda o hub **dentro do
  app**. A janela abre o painel.
- **Confirmado: o `node:sqlite` funciona no Electron** (dúvida de D23). O Electron 45 traz o
  Node 24.22 e o SQLite 3.53; o cofre (`@napi-rs/keyring`) e o pdf.js também carregam lá
  dentro.
- **Sempre ligado.** Fechar a janela esconde o app na bandeja: o agendador e a IA da equipe
  seguem trabalhando sozinhos (D15 resolvido no computador da pessoa). A bandeja tem:
  - Abrir o hubagentes;
  - Abrir junto com o computador (já na bandeja);
  - Sair.
  Num sistema sem bandeja, fechar a janela fecha o app.
- **Convivência com o terminal.** Se um hub já roda na 4321 (`npm run hub`), a janela usa o
  dele. Uma instância só do app.
- **Navegação.** Links de fora abrem no navegador do sistema. O login do OpenRouter acontece
  na janela, que volta para o localhost.
- **Verificação sem janela.** `--verificar` sobe o hub sem janela, confere a API e o painel, e
  sai. Foi rodado no Electron de desenvolvimento e no app empacotado (Linux, pasta
  desempacotada), com o painel e os cargos lidos dos recursos do app.
  - Porta: `HUBAGENTES_PORTA` (os testes usam a 4399).
  - Na verificação, o app nunca usa um hub que já esteja rodando.
- **Instaladores.** O electron-builder 26.18.1 gera NSIS (Windows), AppImage (Linux) e DMG
  (macOS). O instalador do Windows sai pelo GitHub Actions numa máquina Windows
  (`.github/workflows/desktop.yml`), que também roda os testes.
- **Scripts de instalação.** Só o do Electron foi aprovado (`allowScripts`, versão exata), para
  baixar o binário. O do `electron-winstaller` (Squirrel, que não usamos) ficou negado.

**Em aberto: decisão do Gabriel.**

- **Licença e forma de distribuição**, antes de publicar qualquer coisa (arquitetura §2).
- **Atualização automática.** O electron-updater precisa de um lugar público de onde baixar as
  versões (por exemplo, GitHub Releases), então depende da decisão anterior.
- **Ícone do app.** Hoje é o do Electron; a bandeja já usa o Loop.
- **Teste no Windows.** Precisa do repositório no GitHub para o Actions rodar; o commit e o
  push são quando o Gabriel pedir.

**Implica.** `npm audit` aponta 6 avisos moderados na cadeia do empacotador (só ferramenta de
desenvolvimento, não vai no app). Reavaliar ao atualizar o electron-builder.

## D33. Conexão fluida (Codex, detecção, teste completo) e visual v5 (2026-11-27)

**Contexto.** O Gabriel testou a conexão com o OpenRouter e achou o caminho pouco claro. Pediu
uma conexão de IA tão fluida quanto nas plataformas de chat e de agentes (OAuth, runtimes
oficiais como o Codex App Server, um hub de conexões, teste automático, modo automático e
avançado, o Codex como motor do Patch). Também achou o visual "poluído e infantil" e pediu algo
moderno, minimalista e com respiro, inspirado no Kiro e no dots da OpenAI, com as cores dos
agentes só como destaque, e uma introdução de primeiro uso para configurar a IA.

**Decisão: conexão.**

- **Codex como motor (provedor `codex`).** O hub conversa com o `codex app-server` que a pessoa
  instalou (JSON-RPC em linhas, como na documentação oficial):
  - login com o ChatGPT pelo próprio Codex (`account/login/start`); o hub nunca vê a senha nem
    o token, que ficam em `~/.codex`;
  - cada etapa vira um turno (`thread/start` com a pasta de código ou a primeira autorizada,
    `approvalPolicy: on-request`, `sandbox: workspace-write`);
  - os pedidos de aprovação do Codex (comando, mudança de arquivos) caem na mesma caixa de
    permissão do hub;
  - se o Codex desiste de um pedido (`serverRequest/resolved`) ou o turno acaba, o pedido some
    da caixa.
- **Por que o Codex e não o "Sign in with ChatGPT" direto.** O uso do plano por apps de terceiros
  é para apps abertos e locais, e app pago ou hospedado precisa de formulário; o login gerido
  pelo Codex é o caminho oficial que cabe hoje. Revisitar junto com a licença (D32).
- **Detecção automática.** `GET /api/ia/detectar` procura o Codex (instalado? logado?) e o
  Ollama (rodando? modelos?). Codex já logado pelo terminal conecta sozinho.
- **Colar qualquer chave.** `detectarProvedor` reconhece a IA pelo começo da chave (`sk-or-`,
  `AIza`, `gsk_`, `github_pat_`, `sk-`...). Chaves da Anthropic e da xAI recebem um aviso: ainda
  não estão entre as IAs do hub.
- **Teste completo.** Conectar (e "Testar") confere conta, modelos, resposta, ferramentas
  (function calling) e streaming. O painel mostra como uma lista que se confere sozinha.
- **Streaming.** `conversar` lê SSE quando há `aoTexto`; o hub guarda os últimos 4.000
  caracteres em `trabalho.parcial` e o painel mostra o texto chegando ao vivo. Isso fecha o
  "adiado" de D26.

**Decisão: primeiro uso e páginas.**

- **Introdução.** Sem IA conectada (e sem ter pulado), o Início vira uma conversa curta com
  quatro caminhos:
  1. entrar com o ChatGPT (Codex);
  2. entrar com o OpenRouter;
  3. Ollama no computador;
  4. colar uma chave.
  O que falta (instalar o Codex, baixar um modelo) aparece como comando de terminal com
  "copiar" e "verificar de novo". Depois do teste vêm sugestões de primeiro pedido; cada uma já
  escolhe o personagem.
- **IA da equipe em dois modos.** Automático (padrão): a IA da equipe com "Testar", as
  conectadas em linhas e "Conectar outra IA" (a mesma conversa da introdução). "Avançado"
  (lembrado no navegador): modelo, perfis, o guia de cada IA, quem usa outra, consumo e
  limites.
- **Ferramentas.** Cada seção vira uma linha recolhível com o estado ao lado. Pedidos de
  permissão esperando aparecem no topo e levam à conversa.

**Decisão: visual v5 (substitui a identidade v4 "definida").**

- **Tokens.** Fundo quente claro (`#f7f6f3`) ou grafite (`#141413`), contornos de 1px quase
  invisíveis, cantos de 12–16px, sombras leves.
- **Tipografia.** Uma família só (Geist, títulos em 600, sem largura expandida; o Archivo saiu
  das dependências), com Geist Mono nos rótulos.
- **Tema.** Segue o sistema por padrão; o botão do menu troca.
- **Cores dos personagens só como detalhe.** O avatar, um ponto, uma pílula tingida
  (`color-mix` a 14%). Nada de blocos de cor sólida nem de marca-texto.
- **Menu como numa IDE.** Uma linha por item, o escolhido só com fundo leve. Exportar,
  importar e o exemplo ficam em "Mais opções".
- **Início.** Uma coluna com a saudação em mono e "O que a equipe faz agora?". A caixa de pedido
  é de chat: Enter envia, e um seletor "Quem faz" (automático por padrão) substitui os nove
  botões. Embaixo, o resumo do dia: o que precisa de você, o que trabalha e os atalhos em linhas.
- **Conversa mais direta.**
  - Só a etapa da vez vem aberta.
  - As ações das ferramentas ficam em "N ações", e a instrução da etapa em toggle.
  - Os avisos do motor cabem numa linha.
  - O painel da direita (agora, próxima, histórico) virou um botão "Detalhes".
  - O campo de baixo envia com Enter.

**Testado.**

- Unitários: 315 (núcleo 170, painel 69, hub 76). Os novos cobrem: o tema do sistema, as
  sugestões caindo no personagem certo, o rótulo do Codex, a detecção da chave e o pedido do
  Codex sumindo quando ele desiste.
- Navegador: hub de teste na porta 4399, com dados temporários e um Codex de mentira. Fluxo:
  introdução → "Entrar com o ChatGPT" → teste em lista → sugestão → pedido → texto ao vivo →
  permissão → resultado. Conferido em 1360px e 390px, claro e escuro.

**Não testado aqui.** O Codex de verdade: a instalação dele foi bloqueada nesta sessão. O
Gabriel instala (`npm install -g @openai/codex`) e testa o login real.

## D34. Arquitetura v0.3: agentes como pacotes (HPS), únicos e por tarefas (2026-11-28)

**Contexto.** O Gabriel atualizou a arquitetura para a v0.3 (`docs/arquitetura-v0.3.md`). O hub
vira um "Multi-Agent Workspace" extensível:
- pacotes instaláveis (agente, skill, ferramenta, integração e fluxo);
- um padrão de pacote (HPS), com pasta local para desenvolver e arquivo para distribuir;
- SDK e linha de comando;
- os 8 nativos no mesmo padrão dos agentes de fora;
- catálogo remoto só no futuro.

Avaliada contra as decisões anteriores, ele respondeu:
- o nome continua "hub";
- não há papéis repetidos;
- começar pela etapa 10;
- o funcionamento continua por tarefas e fluxos.

**Decisão: o que vale.**

- **Nome.** O hub continua hubagentes, e os termos HUD da v0.3 viram:
  - Hub Package Specification (a sigla HPS continua);
  - publicador nativo `com.hubagentes`;
  - arquivo de distribuição `.hubpkg`;
  - linha de comando `hubagentes`.
- **Agentes únicos e especializados.**
  - Cada papel tem um agente só, e cada nome de personagem também.
  - Cada capacidade pertence a um agente só: é a especialidade dele, e a delegação por
    capacidade (D28) acha sempre um dono.
  - O que se compartilha entre agentes são skills (etapa 11).
  - Os nomes Loop, Bloop, Echo, Flux, Wisp, Rune e Mote ficam com o hub.
- **Tarefas e fluxos continuam sendo o modelo de trabalho.** Os agentes não viram chats
  separados nem mudam de comportamento. O "Agent Workspace" da v0.3 vira a página do agente:
  configurações, skills, permissões, rotinas e histórico. O trabalho continua nas tarefas, com
  o fluxo.
- **Tecnologia.** D23 continua (TypeScript, hub em Node, Electron). Onde a v0.3 fala em
  Tauri ou Rust, leia "a interface" e "o núcleo".
- **Recomendações técnicas aceitas.**
  - Skills no formato aberto Agent Skills (`SKILL.md`).
  - Código de pacote como servidor MCP em processo separado.
  - JavaScript primeiro (pelo Node do próprio Electron); Python depois.
  - Pacotes declarativos antes de código. O modelo de permissões do Node não é barreira
    contra código malicioso e, no Node 24, não bloqueia a rede.

**Decisão: etapa 10 (feita).**

- **`pacotes/contratos`** (`@hubagentes/contratos`) é o HPS 1.0, sem depender do núcleo nem da
  interface. Ele contém:
  - o esquema do manifesto;
  - o esquema do agente (o mesmo dos cargos, movido do núcleo);
  - as permissões;
  - as faixas de versão (semver próprio, sem dependência);
  - o validador;
  - os JSON Schema publicados em `esquemas/`.
- **Manifesto.** Usa as chaves da v0.3:
  - `id` é `publicador.tipo.nome` e o publicador precisa bater;
  - `version` em semver, e `compatibility.hub` é conferida contra a versão do hub;
  - os caminhos ficam presos no pacote;
  - `com.hubagentes` só para nativos, e nativo só com `com.hubagentes`;
  - nesta versão, só `runtime.type: declarative`.

  Duas diferenças do exemplo da v0.3 (que o próprio documento chama de ilustrativo):
  - dependências são mapas `id → faixa`, porque a regra da v0.3 pede faixa de versão;
  - o agente fica num arquivo só (`agent/agent.yaml`, o formato dos cargos) em vez de
    `identity.md` e `instructions.md`. Assim, as instruções montadas continuam idênticas.
- **Permissões.**
  - São 13 (`files.read`, `files.write`, `data.query`, `network.web`, `commands.run`, ...).
  - Cada ferramenta exige a dela, e o agente precisa pedir a permissão de cada ferramenta.
  - Criar resultados e pedir ajuda a um colega são básicas.
  - O motor de permissões continua decidindo; a concessão por pacote vem na etapa 12.
- **Os 8 nativos** viram pacotes em `agentes-nativos/<papel>/`, cada um com `manifest.json`,
  `agent/agent.yaml` e `README.md`. Os ids dos papéis não mudaram, então tarefas e dados
  antigos continuam valendo. A definição é idêntica à anterior, e um teste compara uma por uma.
- **Leitura.**
  - O hub e o app desktop leem a pasta pelo caminho real, então nada fora do pacote é lido,
    nem por "..", nem por link simbólico.
  - O painel embute os mesmos arquivos no build e valida igual.
- **`hubagentes validar [pasta ...]`** confere os nativos, um pacote de fora e a equipe
  inteira, sem tocar nos dados.

**Testado.**
- 339 testes passando: contratos 16, núcleo 176, painel 69, hub 78. Os novos cobrem:
  - semver e caminhos;
  - as regras do manifesto, do publicador e da compatibilidade;
  - permissão por ferramenta;
  - papel, nome e capacidade únicos;
  - link simbólico para fora do pacote;
  - os esquemas JSON em dia;
  - o comando `validar`.
- O app desktop foi verificado com os pacotes (`--verificar` na 4399), e a página da equipe
  abriu no navegador com os 8 agentes.

**Implica.** As etapas 11 a 14 seguem a v0.3 com estes ajustes (ver o roteiro). O catálogo e a
publicação continuam esperando a licença (D32).

## D35. Anexos com o original guardado pelo hub, e o Ollama sem terminal (2026-11-28)

**Contexto.** O Gabriel anexou um .docx e pediu: "faça um resumo do documento e envie por
e-mail, com o arquivo original anexado". O Dot, com o Ollama (`qwen3`), fez assim:
1. tentou `ler_arquivo` com o nome do anexo;
2. listou a pasta pessoal;
3. não achou o arquivo e pediu o caminho.

Duas causas:
- o painel só mandava o *texto* do anexo (D18); o original ficava no navegador;
- nada dizia ao agente que o anexo já estava no material.

Ele também pediu para melhorar o passo de conectar o Ollama.

**Decisão: anexos.**

- **Original guardado.** Com o hub ligado, ao anexar, o painel manda também o arquivo original
  (`POST /api/anexos`, nome no cabeçalho `X-Nome`, até 25 MB).
  - O hub guarda em `<dados>/anexos/<sha256><extensão>`, só para ele (pasta 0700, arquivo 0600).
  - O mesmo conteúdo não é gravado duas vezes.
  - Sem hub ou hub antigo, segue só o texto, como antes.
- **Referência no pedido.** O evento "entrada" registra `dados.anexos: [{id, nome, tamanho}]`
  (o id é o SHA-256), e `anexosDaExecucao` lê os de cada execução. No material, cada anexo
  aparece como "### Arquivo anexado: <nome>".
- **Ferramentas pelo nome.** O agente chega ao anexo pelo nome, nunca pelo caminho. Anexar é a
  permissão: nenhuma pasta precisa ser liberada.
  - `ler_arquivo` com o nome do anexo responde que o texto já está no material e como mandar
    o original.
  - `consultar_dados` lê a planilha original.
  - `enviar_email` anexa o original, com o nome original. A aprovação mostra a mensagem e os
    anexos, como sempre.
- **Instrução.** A etapa ganha a seção "Arquivos anexados ao pedido": o texto já está no
  material e o agente não deve procurar nas pastas. Ela também explica como mandar o original
  por e-mail ou consultar a planilha, se o agente tiver essas ferramentas.
- **Na conversa.** "Material recebido" mostra os anexos como etiquetas.

**Decisão: Ollama.**

- **Detecção (`/api/ia/detectar`).** O hub descobre:
  - se o Ollama está instalado (o comando `ollama`) e se está ligado (`/api/version`);
  - os modelos baixados, com tamanho e se usam ferramentas ou pensam antes (`/api/show`).
- **Sugestão pela memória do computador** (família qwen3, que usa ferramentas e escreve bem em
  português):

  | Memória | Modelo |
  |---|---|
  | menos de 8 GB | `qwen3:1.7b` |
  | menos de 16 GB | `qwen3:4b` |
  | menos de 48 GB | `qwen3:8b` |
  | 48 GB ou mais | `qwen3:14b` |

  Sem saber se há placa de vídeo, o 14b só entra com bastante memória: no processador, ele é
  lento. Um `qwen3:latest` já baixado, com o tamanho do 8b, conta como a sugestão.
- **Baixar pelo hub.** `POST /api/ia/ollama/baixar` usa a API do próprio Ollama; o painel mostra
  a barra de progresso (a soma das partes) e pode cancelar. Terminou: a lista atualiza e o hub
  conecta e testa o modelo sozinho.
- **O passo na conversa de conexão.**
  - Sem o Ollama: o comando de instalação (Linux) ou o download (Windows e Mac).
  - Desligado: `ollama serve`.
  - Nos dois casos, a tela confere sozinha a cada 4 segundos.
  - Ligado: os modelos para escolher, a sugestão e "Conectar e testar" com o modelo escolhido
    (o teste usa esse modelo, não outro).
- **Em IA da equipe, conectar outra IA não troca a da equipe sem perguntar.** Aparecem "Usar na
  equipe" e "Só conectar". Na introdução, a primeira IA continua virando a da equipe.
- **Mais tempo por etapa para o Ollama.** Modelo local roda no processador da pessoa, então o
  limite por etapa passou de 5 para 15 minutos.
- **Outro endereço.** `HUBAGENTES_OLLAMA_URL` aponta para um Ollama em outra porta ou máquina.
  Os testes usam um Ollama de mentira na porta 4398, nunca o da pessoa.

**Testado.**
- 349 testes:
  - os originais guardados e o `POST /api/anexos`;
  - o caso do Gabriel de ponta a ponta: o agente tenta abrir o anexo, recebe a orientação e
    manda o e-mail com o original;
  - a detecção, a sugestão e o download do Ollama.
- No navegador, com o hub na 4399 e o Ollama de mentira na 4398:
  - introdução → Ollama sem modelos → baixar com barra → conectado e testado;
  - pedido com .docx anexado → "Usou o anexo (já estava no pedido)", sem abrir nenhuma pasta;
  - Ollama desligado → a tela continua sozinha quando ele liga.

**Observação.** No histórico do hub do Gabriel, as 3 tentativas com o OpenRouter grátis
esgotaram os 5 minutos sem resposta. Vale investigar à parte.

## D36. E-mail do pedido: o envio de verdade, o destino conferido e o resultado formatado (2026-11-28)

**Contexto.** No segundo teste, o Gabriel pediu "faça um resumo do documento e envie por e-mail
para A". Depois, no "Enviar por e-mail" do resultado, ele digitou o próprio endereço (B), para
ver se o hub notava a diferença. A conversa da tarefa mostrou quatro problemas:

1. **Envio inventado.** O Dot (Ollama, `qwen3`) não usou a ferramenta de e-mail. Mesmo assim,
   escreveu "E-mail enviado para A" e "O email foi enviado conforme instruído".
2. **Destino sem conferência.** Nada comparou A com B.
3. **Entrega com relato.** Ela trazia relato do processo, um rascunho de e-mail e "[Seu Nome]".
4. **E-mail mal formatado.** O e-mail que saiu tinha o assunto "Pedidos para Dot: Resultado", a
   abertura "Segue o resultado da tarefa…" e o Markdown cru, com asteriscos.

**Decisão.**

- **Regras de toda etapa.**
  - Com uma ferramenta de envio, o agente usa a ferramenta, que pede a aprovação. Antes, a regra
    dizia "quem envia é o usuário", o que levava o modelo a só fingir.
  - O agente nunca diz que enviou, salvou ou publicou sem ter feito isso com uma ferramenta.
  - A entrega é só o resultado: sem relato do processo, sem observações sobre as instruções, sem
    marcadores como "[Seu Nome]".
- **O hub confere o que o agente afirma.** Se a entrega diz que um e-mail foi enviado e nenhum
  `enviar_email` deu certo na etapa, a entrega ganha um aviso visível na conversa: "…escreveu
  que enviou um e-mail, mas nenhum e-mail saiu pelo hub". O detector ignora ressalvas como "não
  foi enviado" e "a ser enviado".
- **O destino é conferido em três lugares.** Valem só os endereços que a pessoa escreveu no
  pedido, não os do texto de um anexo.
  - Na aprovação do `enviar_email`: se o agente manda para um endereço fora do pedido, a caixa
    mostra um alerta ("O pedido fala em A, e este e-mail vai para B").
  - No "Enviar por e-mail" do resultado: o campo já vem com o endereço do pedido. Se for outro,
    aparecem o aviso, "Usar A" e "Enviar mesmo assim".
  - Na caixa de pedido: se o campo "Enviar o resultado para" diferir do endereço escrito no
    pedido, aparece o aviso com "Usar A".
- **O e-mail é só o resultado, formatado.**
  - O assunto vem do próprio conteúdo: o título, o negrito do começo ou a primeira frase. Nunca
    o nome da tarefa.
  - O corpo é só o resultado, sem mencionar tarefa, fluxo ou agentes.
  - O texto vai limpo (sem asteriscos), e o HTML com negrito, listas aninhadas, títulos e
    tabelas.
  - Vale para o "Enviar agora", para o rascunho .eml e para o `enviar_email` dos agentes.
- **No painel, a entrega e o resultado aparecem formatados.** Usam o mesmo conversor, sem
  estilos fixos, para seguir o tema claro ou escuro.

**Testado.**
- 358 testes. Os novos cobrem:
  - o Markdown convertido, inclusive a entrega real do Gabriel e as listas aninhadas;
  - o HTML escapado;
  - o assunto;
  - os e-mails do pedido sem os do anexo;
  - o detector de envio, com as ressalvas;
  - o alerta de destino na aprovação;
  - o e-mail sem asteriscos;
  - o aviso de envio inventado.
- No navegador, com o hub na 4399 e o Ollama de mentira imitando o erro: o aviso aparece na
  caixa de pedido, na entrega e no resultado; "Usar A" troca o endereço; o resultado aparece
  formatado, com o assunto certo.

## D37. Roteiro do pedido: conferir antes de começar (2026-11-29)

**Contexto.** Depois do teste do e-mail (D36), o Gabriel propôs montar o roteiro da tarefa antes
de começar, para o usuário verificar se o pedido foi bem interpretado. Para "Faça um resumo do
documento e envie por e-mail para X", o roteiro seria:
- o que foi pedido: etapa 1, resumo do documento anexado; etapa 2, envio para X;
- quando: imediatamente, porque o pedido não marca horário.

Pelo pedido dele, o roteiro inteiro serve de orientação para o agente, e o usuário só recebe uma
mensagem para conferir os dados e dizer se pode começar ou se precisa corrigir.

**Decisão.**

- **"Entendi assim".** Ao enviar um pedido a um agente (na caixa do Início, ou no campo da
  conversa de uma tarefa de um agente só), aparece um cartão curto:
  - as etapas numeradas;
  - para quem vai cada envio (e os anexos que vão junto);
  - quando;
  - as dúvidas, se houver;
  - "Começar", "Corrigir" e "Cancelar".

  O botão de enviar da caixa vira "Conferir o pedido". O plano da equipe (o Dot, D28) continua
  como era.
- **Duas formas de montar.**
  - **Simples:** na hora, sem IA, pelas palavras do pedido. Separa as frases e acha os
    endereços, os anexos e o horário.
  - **Com a IA:** a de quem vai fazer, que entende melhor e aponta dúvidas. Chega em seguida e
    toma o lugar da simples; dá para começar antes dela.
  - O que a IA devolve é conferido:
    - só valem endereços escritos no pedido (nunca os do anexo nem os inventados);
    - só valem anexos que existem;
    - agendamento só se o pedido falar de horário.
  - Para o qwen3, o pedido de roteiro vai com "/no_think", o que deixa a resposta bem mais
    rápida.
- **Corrigir.** A correção entra no próprio pedido ("Correção: …"), que o agente também lê, e o
  roteiro é refeito. No roteiro simples, "anexe o original" marca o anexo na etapa de envio.
- **Quando.**
  - O hub lê horários como "toda segunda às 9h", "todo dia às 8h30", "dias úteis às 7h",
    "todo dia 5 às 10h" e "amanhã às 14h", e mostra o horário por extenso.
  - Sem horário, é "Agora, logo depois de você confirmar".
  - **Pedido com horário:** "Agendar" cria uma tarefa própria com o horário (o agente com o
    pedido e o roteiro como instrução fixa, e depois o resultado). Arquivos anexados não se
    repetem no agendamento, e o cartão avisa.
  - **Se a IA disser "agora" para um horário claro**, o cartão oferece "Agendar assim" com um
    clique.
- **O roteiro vai para o agente.** Ele entra na execução (a coleta e a execução guardam o
  roteiro) e no pedido de cada etapa, como a seção "Roteiro do pedido": etapas numeradas, para
  quem, "use enviar_email" e "se uma etapa não der, não finja". Vale para o hub, para o painel
  sem hub e para a IA conectada por MCP.
- **Conferido no fim.** Se uma etapa de envio do roteiro não aconteceu (nenhum `enviar_email`
  deu certo para aquele endereço), a entrega ganha o aviso "A etapa 2 do roteiro não foi
  feita: …". Esse aviso é mais preciso que o de D36, que continua valendo sem roteiro. Na
  conversa, "Material recebido" mostra o roteiro confirmado num toggle.

**Testado.**
- 375 testes. Os novos cobrem:
  - o roteiro simples do pedido do Gabriel;
  - a correção que marca o anexo;
  - a leitura de horários;
  - a conferência do que a IA devolve (endereço inventado, anexo inexistente, agendamento sem
    horário, "agora" com horário claro);
  - o "/no_think";
  - o roteiro no pedido da etapa;
  - a etapa não feita;
  - a tarefa agendada;
  - no hub, o roteiro pela IA do agente e o aviso;
  - no painel, começar e agendar.
- No navegador, com o Ollama de mentira na 4398 e o hub na 4399:
  - pedido com anexo → roteiro simples → versão da IA com a dúvida "Anexar também o original?";
  - "Corrigir" faz a dúvida sumir;
  - "Começar" → na conversa, o roteiro confirmado e o aviso da etapa 2;
  - pedido com horário → "Agendar assim" → tarefa "Toda segunda às 09:00", também em tela de
    celular.

## D38. Orquestração: um orquestrador só, etapas em paralelo e a política da equipe (2026-11-29)

**Contexto.** O Gabriel trouxe uma análise feita com o GPT sobre orquestração de agentes:
- orquestrador separado do Dot;
- níveis de autonomia;
- execução em paralelo;
- parâmetros (profundidade de delegação, agentes ao mesmo tempo, tentativas, orçamento);
- inteligência operacional.

Avaliamos juntos e ficou decidido seguir com tudo, na ordem: orquestração, depois motores (D39),
depois inteligência operacional (D40). Padrões aceitos:
- delegação até 2 níveis;
- agentes ao mesmo tempo: 1 no Ollama do computador, 3 na nuvem, 1 no Codex ou Claude Code;
- 1 tentativa a mais;
- tudo ajustável.

**Decisão.**

- **Um orquestrador só.** Antes havia dois caminhos: o roteiro de um agente (D37) e o plano do
  Dot com a equipe (etapa 5). Agora o roteiro do pedido diz também quem faz cada etapa e o que
  depende do quê (`cargo` e `depende_de` em cada etapa). O hub escolhe o nível sozinho:
  - **individual:** um agente faz tudo. Vira uma execução na tarefa "Pedidos para <nome>",
    como antes.
  - **equipe:** cada etapa vira um bloco do cargo dela (r1, r2…), ligado às etapas de que
    depende. Toda etapa recebe também o pedido.

  O Dot continua sendo a cara da equipe: recebe os pedidos e envia os e-mails. O orquestrador é
  um serviço do hub, sem personagem.
- **Quem faz cada etapa** (`distribuir`):
  - **Escolheu um agente:** ele faz o trabalho.
  - **No automático:** a IA do Dot monta o roteiro conhecendo a equipe (quem é, o que faz,
    quem envia e-mail) e indica o cargo de cada etapa. O que ela não indicar vai para o palpite
    pelas palavras do pedido.
  - **Envio por e-mail:** vai para quem tem a ferramenta `enviar_email` (o Dot), a não ser que
    quem faz também tenha.
  - **Dependências:** só para trás. Sem nada, cada etapa usa a anterior.
  - **Revisão antes de sair:** com a política ligada (padrão), o Hex revisa antes do envio e
    entrega só a versão final. Se algo não puder ser corrigido sem a pessoa, ele começa com
    "PRECISA DE AJUSTE" e o Dot não envia. O cartão marca essa etapa como "revisão antes de
    sair".
- **O cartão "Entendi assim"** é o mesmo para os dois níveis:
  - Com a equipe, o título é "A equipe vai fazer assim" e cada etapa mostra quem faz.
  - As etapas independentes aparecem como "começa junto com a 1"; as que juntam resultados,
    como "usa as 1 e 2".
  - Com a equipe, há também "Ver no canvas": cria a tarefa sem começar.
  - A opção "Equipe" do "Quem faz" saiu: o automático já decide. O plano do Dot no painel foi
    substituído; a rota `/api/ia/planejar` continua para quem usa.
- **Cada bloco faz só a sua parte.** O pedido de cada etapa traz o roteiro inteiro, mas diz
  "a sua é a 2; faça só a sua parte" e mostra quem cuida das outras. A conferência do fim (D37)
  também é por bloco: o aviso de envio que não aconteceu só aparece no bloco do envio, e o
  aviso de D36 ("disse que enviou") só vale nos blocos que têm envio.
- **Resultado.** O fluxo da equipe termina em "Resultado" (o trabalho final, no formato de
  quem fez: planilha do Byte, documento do Hex…) e, quando há envio, em "Envio por e-mail" (a
  confirmação). Esta última não oferece "Enviar por e-mail" de novo.
- **Agendado com a equipe.** Sem entrada: o pedido vai na instrução das primeiras etapas,
  como no roteiro individual agendado.
- **Etapas em paralelo.**
  - A máquina de execução aceita várias etapas em andamento ao mesmo tempo, até o limite da
    execução (`paralelas`). Com 1, o padrão, é como sempre foi.
  - O limite é o maior entre as IAs dos agentes do fluxo. Só vale quando quem faz é o
    executor do hub. Pelo navegador sem hub, ou por uma IA conectada por MCP, continua uma de
    cada vez.
  - **No executor do hub:**
    - trabalhos, falhas e pedidos de permissão agora são por etapa (`chaveDaEtapa`);
    - cada tipo de IA tem um limite de etapas ao mesmo tempo, no hub inteiro;
    - a etapa que passar do limite espera a vez e começa sozinha quando abre uma vaga. O painel
      mostra "Na fila: Ollama faz uma etapa por vez".
  - **No painel:**
    - cada etapa em andamento mostra a sua IA;
    - a frase do topo diz "Nix e Byte estão trabalhando ao mesmo tempo";
    - a entrega manual vai para a etapa certa.
- **A política da equipe** (`caderno.politica`, em IA da equipe > Avançado > "Como a equipe
  divide o trabalho"):
  - etapas ao mesmo tempo: no computador 1, na nuvem 3, na assinatura 1;
  - níveis de ajuda: 2. O colega que ajuda também pode pedir a um terceiro, e ninguém da
    cadeia é chamado de novo;
  - pedidos de ajuda por etapa: 2;
  - tentar de novo: 1 vez;
  - orçamento de tokens por execução: sem limite. Quando passa, as próximas etapas param com o
    motivo;
  - revisão antes de sair: ligada.

  Fica no caderno, então o hub e o painel leem a mesma, e "Voltar ao padrão" desfaz tudo.

**Testado.**
- 393 testes. Os novos cobrem:
  - etapas em paralelo, o limite e a entrega pelo id;
  - a política e o limite por IA;
  - `distribuir` (o pedido do Gabriel vira Dot → Hex → Dot; quem não envia passa o envio ao
    Dot; o automático com cargo pelo nome e cargo que não existe);
  - o fluxo da equipe (blocos, ligações, resultado e envio, agendado);
  - cada bloco com a sua parte do roteiro;
  - no hub: paralelo na nuvem, a fila quando a IA está no limite, a ajuda em 2 níveis
    (Byte → Nix → Hex, e o Hex sem `pedir_ajuda`), o orçamento por execução e o roteiro
    automático;
  - no painel: criar e agendar o roteiro da equipe.
- No navegador, com o Ollama de mentira na 4398 e o hub na 4399:
  - o pedido do Gabriel com anexo vira "A equipe vai fazer assim" (Dot, Hex com "revisão antes
    de sair", Dot). Só o bloco do envio recebeu o aviso de etapa não feita;
  - "Pesquise o preço do papel A4 e monte a planilha…": Nix e Byte "começa junto", Nova "usa
    as 1 e 2". Com 1 por vez, um de cada vez; com 2 na política, os dois ao mesmo tempo;
  - duas tarefas no mesmo Ollama: a segunda mostra "Na fila" e termina sozinha depois;
  - sem erros no console.

## D39. Motores: um contrato só, o Claude pela API e pelo Claude Code, e o Tool Gateway (2026-11-29)

**Contexto.** Segunda parte da análise do GPT: as mesmas 8 personagens com motores diferentes
(Claude Code, Codex, Gemini...), por uma camada de adaptadores e um Tool Gateway. O Ollama e o
OpenRouter continuam. As regras de login foram conferidas nas páginas oficiais (2026-11-29):
- **Anthropic:** um app não pode oferecer login do Claude.ai nem repassar credenciais de
  assinatura. Quem usa o SDK usa chave de API. A pessoa pode entrar com a própria assinatura no
  Claude Code oficial, sem modificação.
- **Google:** o login do Gemini CLI ou do Code Assist por software de terceiros não é permitido;
  a chave da API do Gemini serve (já é como o hub conecta).

**Decisão.**

- **Um contrato de motor** (`servidor/src/motores.ts`). A entrada tem:
  - quem o agente é;
  - o pedido;
  - as ferramentas do cargo;
  - a função que as executa (com permissão, registro e limites);
  - o sinal de parar e o streaming.

  A saída tem o texto, o modelo, o tempo, as ferramentas usadas e os tokens. Os adaptadores:
  - **chat:** as IAs no formato compatível com a OpenAI, pelo laço do núcleo, como antes;
  - **Claude (API):** pelo SDK oficial `@anthropic-ai/sdk` 1.8.0 (versão fixa, de 10/11).
    Detalhes no item abaixo;
  - **Codex e Claude Code:** programas que a pessoa instalou e em que ela entrou. Trazem o
    próprio laço e fazem a etapa inteira, por isso não atendem pedidos de ajuda de colegas.
- **Claude pela API:**
  - laço manual com streaming. As ferramentas do hub vão no formato do Claude, com
    `eager_input_streaming`. A entrada é conferida antes de rodar, e nada roda numa resposta
    cortada (`max_tokens`) ou recusada;
  - os erros do SDK, pelas classes (nunca pelo texto), viram erros do hub com o que fazer;
  - modelos: Claude Opus 5.5 (padrão), Sonnet 5.5 e Haiku 5.5 (o econômico dos perfis);
  - o teste de conexão pede uma resposta com uma ferramenta, em streaming;
  - o roteiro e o plano também funcionam com o Claude, por uma conversa do SDK;
  - só com o hub: a chave fica no cofre do sistema.
- **Claude Code:**
  - **Como o hub roda o programa:** sem modificação e sem tela:
    - `claude -p` com a saída em `stream-json`;
    - as instruções do agente num arquivo temporário (`--append-system-prompt-file`);
    - `--tools ""`: sem as ferramentas próprias;
    - `--strict-mcp-config --mcp-config`: só o endereço MCP da etapa;
    - `--allowedTools`: só as ferramentas do agente;
    - sem guardar sessão.
  - **Como conecta:** pelo botão "Verificar". O hub confere `claude --version` e
    `claude auth status`. Se a pessoa já entrou (`claude auth login`), conecta sozinho, como o
    Codex.
  - **O que o hub nunca faz:** ver ou guardar a senha, o token ou a chave.
  - **Login vencido:** a etapa para pedindo para entrar de novo no terminal.
  - **Quem distribuir o hub com o Claude Code** precisa aceitar os Termos Comerciais da
    Anthropic.
- **Tool Gateway** (`servidor/src/gateway.ts`):
  - cada etapa de um motor com laço próprio abre um endereço MCP só dela, `/mcp/etapa/<token>`,
    com as ferramentas do agente daquela etapa;
  - quem chama passa pela mesma função das outras IAs: a mesma caixa de permissão, o mesmo
    registro na conversa, os mesmos limites;
  - o token é aleatório e o endereço some quando a etapa termina.
- **No Codex, o Gateway ainda não está ligado.** A configuração MCP por conversa do
  `codex app-server` não foi confirmada (o Codex não está instalado aqui). Falta conferir com
  `codex app-server generate-json-schema`. Até lá, o Codex segue com as aprovações dele na caixa
  do hub (D33).
- **No painel:**
  - "Claude Code (seu plano)" fica em "Com a sua conta", com o passo a passo e "Verificar";
  - "Claude (API)" fica em "Pago", com a chave (sk-ant-);
  - com o Codex ou o Claude Code como IA da equipe, o roteiro fica o simples (eles não conversam
    por chat).

**Testado.**
- O Claude pela API, com o SDK de verdade e uma API de mentira que responde em SSE:
  - a ferramenta usada e o resultado devolvido;
  - a entrada torta que não roda;
  - a resposta cortada;
  - os erros 401 e 429;
  - no hub: conectar, com ferramenta e streaming, e uma etapa com os tokens no consumo.
- O Claude Code, com um Claude Code de mentira (`testes/claude-code-falso.mjs`):
  - detectar e conta;
  - os argumentos;
  - sem login;
  - de ponta a ponta: conectar, e a etapa do Dot lendo um arquivo pelo Tool Gateway, com o uso na
    conversa, o endereço fechado no fim e os tokens no consumo.
- No navegador:
  - o Claude Code detectado e conectado sozinho;
  - o cartão do Claude (API);
  - um pedido feito pelo Claude Code, que listou as ferramentas do Dot pelo endereço real do hub;
  - sem erros no console.

## D40. Inteligência operacional: a página Desempenho e regras simples (2026-11-29)

**Contexto.** Terceira parte: o hub aprender com o que já acontece (consumo, falhas, retrabalho)
e sugerir ajustes, sem virar uma caixa-preta.

**Decisão.**

- **De onde vêm os números.** De dois lugares que o hub já guarda:
  - **o consumo de cada chamada de IA** (a tabela `uso`): chamadas, falhas, tempo, tokens e
    ferramentas, por agente, por IA e por dia;
  - **a conversa das tarefas:** execuções, etapas refeitas depois de um ajuste, entregas com
    aviso do hub, e as revisões do Hex que pediram ajuste.

  Os planos e roteiros (sem tarefa) ficam de fora.
- **A página "Desempenho"** (no menu, últimos 7 ou 30 dias):
  - "O que ajustar";
  - os números do período;
  - por agente;
  - por IA.

  São números e tabelas, sem gráfico: não há série que peça um. Taxa de falha alta aparece com
  ícone e "alta", não só com cor.
- **As regras** (`sugestoesDeDesempenho`, no núcleo). Simples e explicáveis: cada uma diz o
  número que a disparou e onde resolver.
  - **Uma IA que falha em 30% ou mais** (com 4 chamadas ou mais) → trocar o modelo ou ligar a
    reserva.
  - **Ollama com mais de 3 minutos por chamada** → uma IA da nuvem para pedidos com a equipe.
  - **Retrabalho de 30% ou mais num agente** → completar o Caderno ou as respostas do cargo.
  - **Duas entregas ou mais com aviso do hub** → conectar o e-mail.
  - **O Hex pedindo ajuste em metade ou mais das revisões** → conferir o material do pedido.
  - **Tudo no Ollama, uma etapa por vez** → subir para 2 se o computador aguentar.

  Sem nada fora do comum, a página diz isso. Nenhuma regra muda nada sozinha.
- **A única troca automática: a reserva** (política, ligada por padrão). Ela entra quando a IA
  própria de um agente falha por algo que não é da conta (limite, fora do ar, modelo, erro do
  provedor) e a IA da equipe é outra e está conectada. Aí, a IA da equipe assume aquela etapa, e
  a conversa diz: "Groq não conseguiu fazer a etapa de Dot (…). A IA da equipe, Gemini, assumiu
  esta etapa". Chave recusada não entra na reserva: precisa da pessoa.

**Testado.**
- 408 testes. Os novos cobrem:
  - os números da conversa;
  - cada regra;
  - a soma por agente, por IA e por dia (sem os planos);
  - a reserva de ponta a ponta (Groq fora do ar → Gemini faz → a nota na conversa).
- No navegador: a página com os números, as tabelas e as sugestões, também numa tela de celular
  (sem rolagem para o lado).

## D41. Busca na web sem conta: DuckDuckGo por padrão, Tavily opcional (2026-11-29)

**Revista em D42:** a Tavily passa a ser a busca principal (com a conta ou sem chave) e o
DuckDuckGo fica de reserva.

**Contexto.** No primeiro teste de verdade, uma tarefa pediu uma busca, e foi preciso conectar a
Tavily, sem a pessoa saber que isso era necessário. É o mesmo atrito que o hub tenta tirar: quem
usa pode nem conhecer o serviço e não confiar numa função que pede conta num site estranho
(D29 tinha escolhido a Tavily como única busca).

**Opções vistas.**
- **Busca da própria IA** (Gemini com Google Search, Groq Compound, Claude pela API, Claude
  Code, Codex). Ficou de fora como padrão:
  - depende de qual IA a pessoa conectou;
  - o Gemini 3 e os mais novos não têm a busca no plano grátis;
  - o Groq anunciou o fim do Compound;
  - no Claude pela API, cada busca é paga.
- **Serviços "sem chave" novos** (Firecrawl, You.com e outros). Limites e regras ainda instáveis,
  e de novo um nome que a pessoa não conhece.
- **Ollama web search.** Pede conta no ollama.com, ou `ollama signin`.
- **DuckDuckGo, a versão em HTML simples.** Sem conta e sem chave, é um nome que as pessoas
  conhecem e é conhecido pela privacidade. Não é uma API oficial, por isso pode pedir pausa se
  houver buscas demais. É o que apps locais parecidos usam como busca sem chave (o Open WebUI, por
  exemplo).

**Decisão.**
- **`buscar_web` funciona sem configuração.** O hub pesquisa no DuckDuckGo daqui do computador,
  como uma pessoa no navegador, e se identifica como "hubagentes (agente de pesquisa)". Só o texto
  da busca sai, nunca os arquivos.
  - Lê até 6 resultados (título, endereço e trecho), sem os anúncios.
  - Tira o embrulho dos links (`/l/?uddg=`).
  - Resultados em português do Brasil (`kl=br-pt`).
- **Para não pesar no DuckDuckGo.**
  - Uma busca por vez, com 1,5 s entre elas.
  - A mesma consulta, em 10 minutos, sai da memória (até 50 consultas).
- **A Tavily virou extra opcional.**
  - Conectada, a busca vai por ela.
  - Se ela falhar ou as buscas grátis acabarem, o hub volta ao DuckDuckGo sozinho, e a conversa
    diz o motivo.
- **Quando o DuckDuckGo pede pausa**, o erro diz o que fazer: tentar de novo em alguns minutos.
  Para quem busca muito, a Tavily aparece como opção, não como exigência.
- **A conversa diz por onde buscou:** "Buscou na web pelo DuckDuckGo: "…" (5 resultados)".
- **Ferramentas > Busca na web**:
  - mostra "Funcionando · sem conta";
  - explica o que sai do computador;
  - tem **"Fazer uma busca de teste"**, para a pessoa ver os resultados antes de a equipe
    precisar;
  - a Tavily fica recolhida em "Buscas mais estáveis (opcional)".
- **Leitura de páginas:** o texto de HTML agora entende as entidades comuns e os acentos
  escritos como entidade (`&atilde;`, `&Eacute;`, `&mdash;`), também no `ler_pagina`.

**Implica.** O pedido "pesquise o preço do papel A4" funciona no primeiro uso, sem passo extra.
Se o DuckDuckGo mudar a página ou passar a bloquear, a busca falha com uma mensagem clara, e a
Tavily continua como saída. A leitura dos resultados está isolada em `resultadosDoDuckDuckGo`,
testada com uma página real.

**Testado.**
- Os novos testes cobrem:
  - a leitura dos resultados (anúncio fora, link embrulhado);
  - a memória da mesma consulta;
  - a Tavily com volta ao DuckDuckGo;
  - a pausa e o bloqueio;
  - a busca sem resultado;
  - a ferramenta dizendo por onde buscou;
  - as entidades do HTML.
- Com páginas reais do DuckDuckGo: os resultados certos, sem os anúncios.
- No navegador (hub de teste): uma busca de teste de verdade, com 3 resultados; a Tavily
  recolhida; sem rolagem lateral no celular; sem erros no console.

## D42. Tavily como busca principal e ferramentas com configuração guiada (2026-11-29)

**Estado.** Direção aprovada pelo Gabriel, **ainda não implementada**. É o ponto de partida do
próximo planejamento. Revê a ordem da busca da D41.

**Contexto.** Depois da D41 (busca sem conta pelo DuckDuckGo), o Gabriel ponderou:

- a Tavily é uma boa ferramenta e deve ser a principal;
- o DuckDuckGo fica de reserva, para quem não quiser ou tiver dificuldade com o setup;
- o problema não é a Tavily, é a pessoa não saber que ela existe nem por que precisa.

O que falta é conduzir a pessoa, para ela se sentir segura configurando:

- **no pedido:** "Essa tarefa pesquisa em páginas web: conecte a Tavily para resultados mais
  precisos [botão] ou continue com o buscador padrão";
- **no primeiro uso:** uma etapa de configuração das ferramentas, com a Tavily como um dos
  passos;
- **e, se der:** o login na Tavily trazendo a conexão sozinho, sem copiar chave.

**O que a pesquisa achou (2026-11-29).**

- **A Tavily tem um modo sem chave.**
  - Basta o cabeçalho `X-Tavily-Access-Mode: keyless` no `POST https://api.tavily.com/search`
    (e no `/extract`).
  - A resposta tem o mesmo formato da busca com chave. Se o pedido levar uma chave válida também,
    vale a chave.
  - É grátis e tem limite, mas os números não são publicados. No limite, a Tavily responde com
    instruções em texto.
  - A documentação diz: "When you're ready for production, swap in an API key".
  - Crawl, map e research pedem chave.
  - Fonte: https://docs.tavily.com/documentation/keyless
- **Teste com "preço resma papel A4 500 folhas".**
  - **Tavily sem chave:** 5 resultados, todos com preço no trecho, mais um resumo com as faixas
    de preço (Amazon, Mercado Livre, atacadistas).
  - **DuckDuckGo, mesma busca:** nenhum dos 6 trechos com preço. As 4 lojas do topo não deram
    texto útil ao hub (403, ou página montada por JavaScript).
  - **Um dos resultados da Tavily era um blog de baixa qualidade.** A revisão do Hex continua
    importante.
- **Login pela Tavily (OAuth).**
  - O servidor MCP remoto da Tavily (`https://mcp.tavily.com/mcp/`) aceita login pelo navegador
    (OAuth). Os passos são descoberta, registro do cliente, autorização e token.
  - Usa a chave `mcp_auth_default` da conta (a Tavily cria se não existir) e pergunta se é a conta
    pessoal ou uma organização.
  - O mesmo servidor também aceita a chave por `?tavilyApiKey=` ou pelo cabeçalho
    `Authorization`.
  - Ferramentas: `tavily_search`, `tavily_extract`, `tavily_crawl`, `tavily_map`,
    `tavily_research`.
  - **Não há fluxo documentado que entregue a chave em si a um app de terceiros.** O login vale
    para usar o servidor MCP.
  - Fonte: https://docs.tavily.com/documentation/mcp
- **A linha de comando da Tavily** (`tvly login`, `npx @tavily/cli init`) faz login pelo navegador
  e instala "skills" no Claude Code, no Codex e no Cursor. Não serve ao hub: exigiria instalar a
  ferramenta e ler as credenciais dela.

**Direção.**

1. **A ordem da busca (`buscar_web`):**
   1. a Tavily com a conta da pessoa (login ou chave);
   2. a Tavily sem chave;
   3. o DuckDuckGo, de reserva.

   Assim, mesmo sem configurar nada, a busca já tem a qualidade da Tavily. A conta serve para ter
   mais buscas e mais estabilidade. A conversa diz por onde foi: "pela Tavily", "pela Tavily (sem
   conta)" ou "pelo DuckDuckGo (reserva)".
2. **Conectar a conta, do jeito mais simples primeiro:**
   - **"Entrar com a Tavily":** o login pelo navegador (OAuth do servidor MCP), sem copiar
     chave. A busca passa a ir pelo `tavily_search` do servidor MCP.
   - **"Colar a chave":** o tutorial que já existe, de reserva.
3. **Configuração guiada no pedido.**
   - **Quando aparece:** no cartão "Entendi assim", antes de começar, se alguma etapa usa uma
     ferramenta que ainda não foi configurada.
   - **O cartão diz:** o que a tarefa vai fazer ("pesquisar em páginas web"), por que a conexão
     ajuda ("resultados mais precisos e mais buscas") e o que sai do computador.
   - **Opções:** [Conectar a Tavily] e [Continuar com a busca padrão], mais "não perguntar de
     novo".
   - **A execução nunca para no meio para pedir configuração.**
   - **Vale para todas as ferramentas:** cada uma declara o que precisa configurar e o que
     acontece sem isso (enviar e-mail sem conta vira rascunho; GitHub; outras).
4. **Configuração das ferramentas no primeiro uso.**
   - Depois da etapa da IA, vem uma etapa "Ferramentas": busca na web (Tavily, recomendada),
     e-mail e outras.
   - Cada uma tem "Conectar" e "Pular por agora". Ao pular, explica o que acontece: a busca
     continua funcionando, só com menos buscas.
5. **No limite.** Se a Tavily sem chave chegar ao limite, a busca vai pelo DuckDuckGo sem parar a
   tarefa. A conversa diz isso e oferece conectar a conta.
6. **Desempenho.** Contar as buscas por fonte e sugerir conectar a Tavily quando a reserva
   estiver sendo usada muito.

**A decidir no planejamento.**

- **Tavily sem chave num app distribuído.** Cada pessoa chamaria a partir do próprio computador,
  mas a documentação sugere chave "para produção" e não publica os limites. Perguntar à Tavily ou
  ler os termos antes de distribuir. Se não puder, a ordem fica: conta → DuckDuckGo, com a
  configuração guiada empurrando para a conta.
- **Login (servidor MCP) e chave (API).** Manter os dois caminhos ou um só? Falta confirmar se o
  OAuth da Tavily aceita um app local, com retorno em `http://localhost:4321/...` e registro
  dinâmico do cliente. Também falta confirmar se o cliente MCP do hub faz OAuth (o SDK do MCP tem
  suporte).
- **"Não perguntar de novo".** Vale por ferramenta ou para tudo? Por tarefa ou para sempre?
- **Quais ferramentas entram na configuração do primeiro uso,** e em que ordem.
- **Qual texto do cartão** passa segurança sem assustar (o que sai do computador, se é grátis,
  como desconectar).

**O que já existe (D41).**

- A busca pela chave da Tavily, com volta ao DuckDuckGo.
- O DuckDuckGo sem conta, com a memória e o intervalo.
- O cartão em Ferramentas, com a busca de teste.

Falta:

- a Tavily sem chave;
- o login pelo navegador;
- o cartão de configuração no pedido;
- a etapa de ferramentas no primeiro uso;
- os rótulos de fonte novos;
- as buscas por fonte no Desempenho.

## D43. O app no Windows: instalador para testar do zero e o projeto migrando (2026-11-29)

**Contexto.** O repositório foi para o GitHub (público, como os outros projetos do Gabriel).
O próximo passo é gerar o .exe, testar o app do zero no Windows e passar a continuar o projeto
e os testes lá. O aviso do Windows para instalador sem assinatura fica, por enquanto: se ele
deixar usar, seguimos.

**Decisão.**

- **O instalador** sai pelo workflow `desktop` (Actions › Run workflow), que já existia. Ele não
  é assinado: no aviso do Windows, "Mais informações › Executar assim mesmo". Assinar fica para
  quando houver distribuição.
- **Programas da pessoa no Windows** (`servidor/src/programas.ts`):
  - o hub procura o Codex, o Claude Code e o Ollama no PATH e também nas pastas onde os
    instaladores costumam pô-los (`~/.local/bin`, `%APPDATA%\npm`, a pasta do Ollama, os links
    do WinGet). Um app aberto pelo menu pode não ter o PATH completo;
  - os atalhos `.cmd` do npm são lidos, e o hub roda o script com o Node ou o `.exe` de
    destino, sem passar pelo cmd.exe. O Node não roda `.cmd` sem shell, e o cmd mexeria nos
    argumentos (como o JSON do MCP). Só um `.cmd` que não é do npm vai pelo cmd.exe;
  - nenhuma janela de console pisca (`windowsHide`);
  - ao parar uma etapa ou passar do tempo, o hub fecha o processo e o que ele abriu (`taskkill
    /T` no Windows).
- **Travas de pasta:**
  - a raiz de qualquer disco (`C:\`) é recusada, como a `/`;
  - `C:\Windows`, `Program Files`, `ProgramData` e as credenciais do GitHub CLI ficam entre as
    pastas protegidas;
  - os caminhos são comparados com as maiúsculas do disco (`realpath` nativo);
  - `~\pasta` também vale.
- **O terminal do Patch no Windows:**
  - `dir`, `type` e `findstr` rodam sem perguntar;
  - são negados:
    - apagar um disco ou a pasta pessoal (`del /s C:\`, `Remove-Item -Recurse ~`);
    - `format X:`, `diskpart`, `bcdedit`;
    - `runas` e `-Verb RunAs`;
    - `irm … | iex`;
    - `reg delete HKLM`;
    - desligar o computador;
  - caminhos com disco (`C:\…`) e `..\` perguntam, como `/…` e `../`. As opções do Windows
    (`/s`, `/q`) não contam como caminho.
- **Os resultados** vão para os Documentos que o sistema indicar. O app pergunta ao Electron,
  e no Windows a pasta pode estar no OneDrive.
- **Os testes no Windows.** Dois testes que eram só do Linux foram ajustados:
  - o caminho curto com `\`;
  - a permissão 600 do cofre, que não existe no Windows (lá o cofre é o do sistema).

  A primeira execução do workflow no Windows mostra o que mais falta.
  - **Tentativa recusada:** deixar os testes falharem no Windows sem barrar o instalador. O
    controle de permissões da sessão recusou, por enfraquecer a verificação. O caminho é fazer
    os testes passarem lá.
- **Continuar o projeto no Windows:** [windows.md](windows.md) explica:
  - como gerar e instalar o app;
  - um roteiro de teste do zero (na Área Restrita do Windows, se for o Windows Pro);
  - como montar o ambiente de desenvolvimento, com as regras dos testes (hub na 4399, Ollama de
    mentira na 4398, dados temporários) em PowerShell;
  - como retomar o trabalho numa conversa nova a partir dos documentos do repositório.

**Testado.**
- 420 testes no Linux. Os novos cobrem:
  - o programa achado no PATH;
  - o atalho do npm (os dois formatos) virando Node + script ou o `.exe`;
  - o `.cmd` que não é do npm indo pelo cmd.exe;
  - os comandos do Windows negados, permitidos e perguntados;
  - a raiz do disco recusada.
- **Primeira execução no Windows (workflow, 2026-11-29).**
  - Passaram de primeira os contratos, o núcleo e o painel inteiros, e 112 dos 119 testes do
    servidor.
  - As 7 falhas, por causa:
    - **Nome curto do Windows** (`C:\Users\RUNNER~1\…`). A pasta temporária vem no formato
      antigo de 8 letras, e o hub compara com o nome longo (`runneradmin`). Os testes passaram a
      usar o caminho real.
    - **Fim de linha.** O git do Windows baixava com CRLF, e um teste procurava `\n`. O
      `.gitattributes` agora fixa LF em todo sistema.
    - **Testes do Linux.** Um separava o caminho por `/`; outro, o Claude Code de mentira,
      cortava o texto antes do nome do arquivo.
  - **O que valeu como achado: a trava de permissão.** Ela confiava que o caminho chegava
    normalizado. O hub sempre normaliza antes, mas um caminho com `..` ou com maiúsculas
    trocadas no Windows passaria pela comparação. Agora a própria trava normaliza (`..`,
    atalhos, nome curto) e, no Windows, compara sem diferenciar maiúsculas. Dois testes provam:
    falham sem a correção e passam com ela.
  - **Segunda execução:** sobrou 1 teste, que procurava o caminho no texto do
    `permissoes.json`, onde as barras do Windows aparecem escapadas (`C:\\Users`). Agora o
    teste lê o arquivo como JSON.
  - **Terceira execução:** os 422 testes passaram no Windows e no Linux, e o instalador do
    Windows (`hubagentes Setup 0.1.0.exe`) saiu no artefato `hubagentes-windows-latest`.

## D44. Envio com confirmação, Claude Code e ferramentas no primeiro uso, Tavily principal e o roteiro v0.2 (2026-11-30)

**Contexto.** O Gabriel testou o .exe no Windows e trouxe correções, pedidos e um documento
novo de estrutura.

- **O e-mail não funcionou:**
  - o pedido já tinha o endereço, e nada foi enviado;
  - depois, "envie a planilha" ficou rodando e terminou com a "planilha" contendo só o erro
    "a ferramenta enviar_email não está disponível";
  - essa planilha saiu por e-mail, com o assunto tirado da primeira linha (a linha de uma
    tabela).
- **O Claude Code** não aparecia no primeiro uso, ao lado do Codex.
- **Pediu no primeiro uso** uma etapa para a Tavily e outra para entrar com a conta de e-mail
  (de preferência o Google). Dentro da tarefa: pedir a confirmação e enviar no clique.
- **O documento** [roteiro-conectores-v0.2.md](roteiro-conectores-v0.2.md) (Connectors Hub e
  comportamento dos agentes) atualiza pontos estruturais.

**Por que o e-mail falhou.**

1. **O agente não tinha a ferramenta.** Um pedido dentro da tarefa de um agente vai todo para
   ele (D37). No caso, era o Byte, e só o Dot tem `enviar_email`. Mesmo assim, o roteiro dizia
   "Use a ferramenta enviar_email". Com o Codex como motor, nenhum agente recebe as ferramentas do
   hub (o Tool Gateway ainda não está ligado nele, D39). Então o agente escreveu o erro como
   entrega.
2. **O erro virou planilha.** Uma saída de planilha sem nenhuma tabela virava um .xlsx com o
   texto numa célula, e era isso que ia anexado.
3. **O assunto saía da primeira linha** do resultado: quando era tabela, vinha
   `| Data do pedido | … |`.
4. **"Enviar agora" não guardava que já tinha enviado.** Dava para mandar de novo sem querer.

O hub não manda cópia para a própria conta. Os e-mails que chegaram na conta do remetente foram
enviados para esse endereço, provavelmente o último que o campo lembrou.

**Decisão: o envio é do hub, com a confirmação da pessoa.**

- **Quem envia sozinho:** só quem tem a ferramenta e um motor que use as do hub. Hoje, é o Dot
  fora do Codex. Os outros leem: "Quem envia é o hub: quando você entregar, a pessoa confirma e o
  hub manda o resultado, com o arquivo anexado. Não tente enviar…". O hub não chama isso de
  "etapa não feita".
- **"Confirme o envio" no resultado.** Quando o pedido diz para quem mandar (no texto ou no campo
  de envio), o resultado mostra:
  - "Você pediu para enviar este resultado para X, com Resultado.xlsx anexado";
  - o assunto e o anexo;
  - "Enviar agora";
  - sem a conta conectada, "Conectar o e-mail", com o formulário ali mesmo, sem sair da tarefa.
- **Depois de enviado,** fica "Enviado para X". Enviar de novo só por um link, de propósito. O
  envio fica registrado na nota do hub (`dados.envio`), então a tela sabe disso mesmo ao recarregar.
  Envio feito pelo agente com a ferramenta também conta.
- **"Envie a planilha para…" sem trabalho novo.** O agente não roda de novo. O hub propõe enviar
  o último resultado da tarefa, e a conversa mostra a mesma confirmação, presa àquela execução.
  Vale quando o roteiro é só de envio ou quando o pedido, pelas palavras, é só um envio: a IA do
  roteiro às vezes põe um "fazer" genérico.
- **Planilha sem tabela não é planilha.** Vira texto (.txt), sem anexo inventado. O resultado
  avisa: "A entrega não veio em tabela".
- **O assunto** vem do título do resultado. Linha de tabela, separador e cerca de código não
  contam como título. Sem título, vem do pedido: a primeira frase, sem o "e envie para…" e sem os
  endereços.

**Decisão: o primeiro uso.**

- **"Entrar com o Claude" vem primeiro**, ao lado de "Entrar com o ChatGPT".
  - Não instalado: o comando oficial do sistema (PowerShell no Windows) e `claude auth login`.
  - Instalado sem login: só o `claude auth login`.
  - Logado: o hub conecta ao procurar, o teste roda sozinho e o Claude Code vira a IA da equipe.
- **Depois da IA, dois passos opcionais:**
  - **"Pesquisar na web com a Tavily" (recomendado):** os passos da conta grátis, o campo da
    chave e o teste;
  - **"Enviar e-mails pela sua conta":** o mesmo formulário de Ferramentas, com a senha de app.

  Os dois deixam claro que dá para seguir sem eles.
- **Entrar com o Google, de verdade (OAuth), ainda não.** Exige um projeto no Google Cloud, a tela
  de consentimento e o escopo `gmail.send`, que é sensível. Para um app distribuído, isso pede a
  verificação do Google; sem ela, o app fica em "teste", com até 100 usuários e um aviso. Quem cria
  e mantém esse projeto é uma decisão do Gabriel (o roteiro v0.2, §13.1). Até lá: senha de app,
  com a tela dizendo isso.

**Decisão: a busca (a parte 1 da D42).**

- **A ordem:**
  1. a Tavily com a conta da pessoa;
  2. a Tavily sem chave (`X-Tavily-Access-Mode: keyless`);
  3. o DuckDuckGo, de reserva.

  A conversa diz por onde foi: "pela Tavily", "pela Tavily (sem conta)" ou "pelo DuckDuckGo".
- **`HUBAGENTES_TAVILY_SEM_CHAVE=0` desliga o modo sem chave.** Fica para o caso de os termos da
  Tavily não permitirem esse modo num app distribuído; a pergunta à Tavily continua em aberto
  (D42).
- **Ferramentas > Busca na web:** mostra a fonte atual e "Conectar a sua conta da Tavily
  (recomendado)", com o mesmo componente do primeiro uso.

**Decisão: o roteiro v0.2 como referência estrutural.**

- **O documento fica no repositório como está.** As próximas fases saem dele: Connectors Hub,
  Agent Operations, eventos, Explore.
- **O perfil inicial da política (§15.9) virou o padrão:**
  - 3 níveis de ajuda (antes 2);
  - 2 tentativas a mais (antes 1);
  - até 4 agentes ao mesmo tempo por tarefa (campo novo, "Por tarefa" em Avançado).

  Tudo continua ajustável.
- **O que já existe e o roteiro v0.2 reaproveita:**
  - o cofre do sistema (`@napi-rs/keyring`, que no Windows é o Gerenciador de Credenciais);
  - o cliente MCP (etapa 8);
  - o Tool Gateway por etapa, para o Claude Code (D39);
  - as permissões por pasta e por ação, com aprovação (etapa 3);
  - a política da equipe (D38);
  - o agendador;
  - o Desempenho (D40), que cobre parte das métricas do §15.13.
- **O que é novo:**
  - o Connection/Credential Reference como contrato;
  - as permissões por agente e por ferramenta de conector;
  - Agent Operations, Event Bus e Trigger Engine;
  - os níveis de autonomia;
  - o Context Manager e o Memory Manager;
  - o Explore.
- **Um ponto em que a pesquisa difere do v0.2.** O v0.2 diz para não presumir OAuth na Tavily.
  A documentação oficial do servidor MCP da Tavily descreve o login por OAuth (D42). Fica como o
  v0.2 recomenda: chave e modo sem chave agora, OAuth só depois de testado com um app local.

**Testado.**

- 429 testes. Os novos cobrem:
  - o texto do envio para quem não envia e no Codex;
  - o Byte entregando sem aviso de etapa não feita;
  - o assunto pelo pedido;
  - a planilha sem tabela;
  - o "Enviar agora" com o assunto do pedido e o envio registrado;
  - a Tavily sem chave (com o cabeçalho) e a reserva no limite;
  - a política com o limite por tarefa.
- **No navegador** (hub de teste, Claude Code e Ollama de mentira):
  - o primeiro uso com "Entrar com o Claude" no topo, o teste sozinho e os dois passos de
    ferramentas;
  - o pedido ao Byte com o e-mail no campo: "Confirme o envio", o assunto do pedido e o
    formulário no próprio resultado;
  - "envie a planilha para outra@…": a proposta de envio, sem a execução #2;
  - sem rolagem lateral no celular e sem erros no console.

## D45. Entrar com o Google para enviar pelo Gmail (2026-11-30)

**Contexto.** Na D44, ficou em aberto quem cria e mantém o projeto no Google Cloud (o roteiro
v0.2, §13.1). O Gabriel escolheu: ele cria o projeto e o cliente OAuth, em modo de teste com as
contas dele; o hub implementa o login, o envio pela API do Gmail e a renovação do acesso.

**Decisão.**

- **OAuth de app de computador,** como a documentação do Google recomenda:
  - o retorno vem para o próprio hub (`http://127.0.0.1:<porta>/oauth/google`, loopback), com
    PKCE (S256);
  - o `state` é de uso único e vale 10 minutos;
  - o segredo do cliente é opcional (o Google não o trata como confidencial num app de
    computador). Se houver, vai para o cofre.
- **Permissões mínimas:** `gmail.send` (enviar em nome da pessoa; "sensível", não "restrita") e o
  e-mail da conta (`openid email`). O hub não lê a caixa de entrada.
- **Onde fica cada coisa:**
  - o ID do cliente fica na configuração do hub;
  - o refresh token (e o segredo) ficam no cofre do sistema, no lugar da senha do SMTP;
  - a conta vira um tipo novo da mesma conta de e-mail (`tipo: "google"`).

  Assim, o "Enviar agora", o `enviar_email` com aprovação e o "Confirme o envio" (D44) funcionam
  iguais, sem caminho novo.
- **O envio:** a mensagem é montada pelo nodemailer em memória e sai pela API do Gmail, no envio
  por upload (aceita anexos grandes). O token de acesso (1 hora) é renovado sozinho.
- **Erros com o que fazer:**
  - acesso expirado ou revogado (`invalid_grant`): "entre com o Google de novo; em modo de teste,
    a cada 7 dias";
  - cliente errado;
  - permissão de envio não marcada.
- **Desconectar** avisa o Google para revogar o acesso e só então esquece.
- **No painel:**
  - "Entrar com o Google" vem primeiro no formulário de e-mail (Ferramentas, resultado e primeiro
    uso);
  - a senha de app fica como alternativa;
  - sem o cliente configurado, o formulário pede o ID e o segredo e aponta o guia
    [google-oauth.md](google-oauth.md).
- **Modo de teste do Google:**
  - até 100 usuários cadastrados;
  - o aviso "app não verificado" na tela de login;
  - o acesso dura 7 dias.

  Para distribuir: publicar e passar pela verificação do Google para o `gmail.send` (sem auditoria
  de segurança, que é só para escopos restritos). Isso entra na decisão de distribuição, com a
  licença.

**Testado.**
- **Os testes novos,** com um Google de mentira:
  - a URL de login (escopos, PKCE e retorno);
  - de ponta a ponta: configurar o cliente, entrar, voltar com o código, conferir o
    `code_verifier`, conta conectada, o state que não vale duas vezes, o "Enviar agora" pela API do
    Gmail (cabeçalhos e a mensagem com o anexo), e o desconectar com revogação;
  - o acesso expirado.
- **De verdade:** quando o projeto no Google Cloud existir (o Gabriel).

## D46. Versões, o beta e o caminho para atualizar sozinho e coletar uso (2026-11-30)

**Contexto.** O Gabriel perguntou o que seria preciso para três coisas: coletar uso para melhorar
a plataforma, mandar atualizações pela internet e ter o hub versionado em beta. Ele pediu para
começar pelo versionamento (o passo 1).

**Decisão: o passo 1 (feito).**

- **Uma versão só,** `0.2.0-beta.1`, para a raiz, cada pacote, as dependências entre eles, o hub,
  o painel e o instalador. Um teste confere que todas batem.
  - **Fonte:** `pacotes/nucleo/src/versao.ts`.
  - **Mudar:** `npm run versao -- 0.2.0-beta.2` atualiza todos os `package.json`; depois,
    `npm install --package-lock-only`, o CHANGELOG, o commit e a tag.
  - **Canal:** pré-lançamento (`-beta.N`) é o canal beta.
- **A versão à vista:**
  - no rodapé do menu, com aviso se o hub for de outra versão (hub antigo rodando);
  - `hubagentes versao` e na abertura do `servir`;
  - `GET /api/versao`;
  - na bandeja do app.
- **`CHANGELOG.md`:** o que muda em cada versão, para quem usa, com o número das decisões.
- **Os dados entre versões.**
  - **Formato numerado:** o banco ganhou um formato numerado (`PRAGMA user_version`, hoje o 1), e
    as migrações vivem em ordem em `MIGRACOES`.
  - **Ao abrir, depois de mudar de versão ou quando o formato precisa migrar:**
    1. uma cópia do banco em `<dados>/backups` (`VACUUM INTO`, consistente mesmo em WAL; ficam
       as 5 mais novas);
    2. as migrações, numa transação;
    3. a versão nova anotada.
  - **Dados de um hub mais novo** (por exemplo, quem volta de um beta): o hub recusa abrir, diz
    para atualizar e não mexe em nada.
  - **O conteúdo de cada seção** continua se ajustando pelos esquemas do núcleo (campos novos
    com padrão).

**Proposta: os próximos passos (a decidir).**

2. **A licença e a política de privacidade** (as decisões do Gabriel; ver abaixo).
3. **Publicar os betas e atualizar sozinho.**
   - **Releases:** uma tag `v0.2.0-beta.N` faz o workflow publicar um Release de pré-lançamento
     no GitHub (grátis no repositório público, mas o Release também é público).
   - **O app** usa o `electron-updater`, no canal beta:
     - confere ao abrir e uma vez por dia;
     - baixa em segundo plano e avisa "reiniciar";
     - nunca reinicia com execução em andamento.
   - **Sem assinatura no beta:** a atualização funciona, com o aviso do Windows. O serviço de
     assinatura da Microsoft está restrito a empresas dos EUA e do Canadá; um certificado de uma
     autoridade é pago por ano.
4. **Coletar uso, com a pessoa escolhendo.**
   - **Regras:**
     - desligado até a pessoa aceitar;
     - anônimo (um ID aleatório da instalação);
     - sem conteúdo: nunca pedidos, arquivos, nomes, e-mails, resultados, chaves, caminhos ou
       endereços;
     - uma tela "O que é enviado";
     - um "Enviar diagnóstico" sob demanda, com os registros limpos.
   - **O que vai:** contagens e categorias (passos do primeiro uso, tipo de IA, execuções,
     etapas, duração, tipo de erro, ferramentas, envios confirmados).
   - **Onde:** o PostHog grátis (1 milhão de eventos por mês, guarda 1 ano, para no limite sem
     cobrar), ou o Supabase do Gabriel, para ter os dados e os painéis em SQL.

**O que está pendente da licença (D32 e arquitetura §2).** A arquitetura diz para não assumir MIT,
GPL, AGPL nem nenhuma outra até definir como distribuir: distribuição fechada, Releases públicos,
versão paga, catálogo de extensões. Dependem dessa decisão:

- publicar Releases e a atualização sozinha (o passo 3);
- o catálogo de extensões (D34);
- os termos de terceiros:
  - o uso do plano do ChatGPT por apps de terceiros vale para apps abertos e locais (D33);
  - os Termos Comerciais da Anthropic para distribuir com o Claude Code (D39);
  - a Tavily sem chave num app distribuído (D42);
  - a verificação do Google, que pede política de privacidade e termos (D45).

Hoje o repositório é público sem `LICENSE`. Pela lei, isso é "todos os direitos reservados": dá
para ver o código no GitHub, mas ninguém tem direito de usar, mudar ou redistribuir.

**Testado.**

- **A versão:** todos os `package.json` e as dependências entre eles batem com o núcleo; o canal
  beta.
- **O formato dos dados:**
  - banco novo, sem cópia;
  - dados de uma versão anterior: a cópia (aberta e conferida) e a migração, com os dados
    intactos;
  - só as 5 cópias mais novas ficam;
  - dados de uma versão mais nova: recusa, sem mexer em nada.

## D47. Projeto fechado por enquanto: todos os direitos reservados (2026-11-30)

**Contexto.** A licença estava em aberto desde a D32 (arquitetura §2: não assumir MIT, GPL,
AGPL nem outra antes de definir a distribuição). Com o beta (D46), o Gabriel decidiu: projeto
fechado por enquanto.

**Decisão.**

- **Todos os direitos reservados.**
  - O `LICENSE` diz que o software é proprietário, em beta fechado, e que o código fica visível no
    repositório só para consulta. Ninguém pode usar, copiar, modificar ou distribuir sem
    autorização por escrito.
  - Os componentes de terceiros continuam sob as licenças deles.
  - Os `package.json` marcam `"license": "UNLICENSED"` (a convenção do npm para software
    proprietário).
- **Por que fechado agora.** Abrir depois é fácil: MIT, Apache, AGPL ou só o código visível sem
  uso comercial. O caminho de volta não existe, porque o que sai aberto continua aberto naquela
  versão. Assim, as opções de distribuição e de venda ficam livres.
- **Quem participa do beta** pode instalar e usar os instaladores oficiais nos termos de
  [termos-do-beta.md](termos-do-beta.md).
- **A política de privacidade** está em [privacidade.md](privacidade.md). Ela descreve o que o
  app faz hoje:
  - tudo fica no computador, sem servidor e sem telemetria;
  - o que sai vai só para os serviços que a pessoa conecta;
  - o login com o Google pede só `gmail.send` e o e-mail da conta, e traz o texto de Uso Limitado
    que a verificação do Google exige.
- **Os termos de terceiros,** para rever antes de distribuir além do beta:
  - o uso do plano do ChatGPT por outros apps é para apps abertos e locais (D33);
  - os Termos Comerciais da Anthropic, com o Claude Code (D39);
  - a Tavily sem chave (D42);
  - a verificação do Google (D45).

  Num beta fechado, cada pessoa usa as próprias contas, pelos caminhos oficiais.

- **Os dois textos** foram aprovados pelo Gabriel em 2026-11-30, com o contato
  gabrielduarty@hotmail.com.

**Em aberto.**

- Publicar a política de privacidade num endereço (o GitHub Pages serve). A verificação do Google
  pede esse endereço.
- ~~O repositório continua público ou vira privado?~~ **Decidido (2026-11-30): continua
  público,** com o código visível e todos os direitos reservados, que também serve de portfólio.
  O passo 3 da D46 usa os Releases de pré-lançamento do próprio repositório.

**O passo 3 (feito em 2026-11-30, com o "siga com tudo" do Gabriel).**

- **A página pública:** o workflow `paginas` monta, com `scripts/paginas.ts` (o mesmo Markdown dos
  e-mails), um site só com a política de privacidade e os termos do beta, e publica no GitHub
  Pages: https://gabriellduarte-hash.github.io/hubagentes/. Esse é o endereço que a verificação
  do Google pede.
- **Publicar uma versão:** a tag `v*` faz o workflow `desktop`:
  1. criar um Release em rascunho;
  2. subir, de cada sistema, o instalador e o arquivo de atualização (`latest.yml`,
     `latest-linux.yml`; o app do beta procura nos pré-lançamentos, então o canal beta vem do
     pré-lançamento);
  3. publicar o Release como pré-lançamento, com as notas da versão tiradas do CHANGELOG
     (`scripts/notas.mjs`).

  O rascunho evita que Windows e Linux criem dois Releases ao mesmo tempo, e o app só enxerga
  a versão depois do último passo.
- **O app se atualiza sozinho** (`electron-updater` 6.8.12, o par do `electron-builder` 26.18.1),
  e só no app instalado.
  - **Quando confere:** 15 s depois de abrir e uma vez por dia, no canal da versão (beta, na
    beta).
  - **O resto:** baixa em segundo plano. Fechar o app pela bandeja também instala o que já
    baixou. `HUBAGENTES_SEM_ATUALIZAR=1` desliga.
- **O hub conta ao painel** o estado da atualização (`/api/atualizacao`): procurando, em dia,
  baixando com a porcentagem, pronta, erro.
  - **No rodapé do menu:** "baixando…" e o botão "Atualizar para X".
  - **"Procurar atualização"** fica em "Mais opções".
  - **Instalar passa pelo hub,** que recusa enquanto houver etapa em andamento: os agentes rodam
    dentro do app.
- **Os termos do beta no instalador:** a pessoa aceita ao instalar (a página de licença do NSIS,
  em texto com BOM, para os acentos).


## D48. Dados de uso, com aceite, anônimos e sem conteúdo (2026-11-30)

**Contexto.** O passo 4 da D46. O Gabriel pediu para seguir com tudo o que estava pendente. A
política de privacidade (D47) diz que hoje o app não envia dados de uso, e que só enviaria com
aceite, anônimos e sem conteúdo, atualizando a política antes.

**Decisão.**

- **A coleta só existe com um destino configurado no build:** o projeto no PostHog, por
  `HUBAGENTES_TELEMETRIA_URL` e `HUBAGENTES_TELEMETRIA_CHAVE` (`servidor/src/telemetria.ts`).
  - Sem destino, nada é registrado, o painel não mostra nada e a política continua verdadeira.
  - Hoje não há destino.
- **Com destino, fica desligada até a pessoa ligar:**
  - uma pergunta no fim do primeiro uso, sem nada marcado por padrão;
  - em Ferramentas, o cartão "Dados de uso", com ligar e desligar.

  Desligar apaga o que ainda não saiu.
- **Anônima:** um código aleatório da instalação, que a pessoa pode trocar. Cada evento vai com
  `$process_person_profile: false` (o PostHog não monta perfil de pessoa).
- **Sem conteúdo.** Cada evento tem uma lista fechada de campos (`EVENTOS`), só números,
  sim/não e categorias; o que não está na lista não sai, e uma categoria desconhecida vira
  "outra". Os eventos:
  - `app_aberto`: o sistema e se é o app desktop;
  - `primeiro_uso`: o passo (IA, Tavily, e-mail), feito ou pulado;
  - `ia_conectada`: o tipo e qual IA;
  - `execucao`: concluída ou cancelada, individual ou equipe, as etapas e os segundos;
  - `envio`: enviado ou falhou, Google ou SMTP.

  O painel só pode registrar o do primeiro uso; o resto, o próprio hub registra.
- **A fila fica no banco:** a tabela `telemetria`, que é a migração 2 da D46 (com a cópia antes de
  migrar). O envio sai em lotes ao abrir e a cada 6 horas, no formato do PostHog (`/batch/`).
  Sem internet, a fila espera.
- **"O que é enviado"** mostra os últimos eventos de verdade, enviados ou na fila.

**Para ligar** (quando o Gabriel quiser):

1. criar o projeto no PostHog (região UE, plano grátis);
2. pôr a URL e a chave do projeto no build;
3. atualizar a política de privacidade, a seção "Dados de uso", **antes** de publicar a versão.

**Testado.**

- O filtro dos campos.
- Sem destino, nada.
- Com destino:
  - nada antes do aceite;
  - o lote anônimo, sem o e-mail que tentou passar;
  - desligar apaga a fila;
  - trocar o código.
- Pelo hub, o painel liga, vê os eventos e só registra o primeiro uso.
- O banco já abre no formato 2.

**O primeiro beta publicado (2026-11-30).** A tag `v0.2.0-beta.1` gerou o Release de
pré-lançamento com o instalador do Windows (`hubagentes-Setup-0.2.0-beta.1.exe`), o AppImage, o
blockmap e os arquivos de atualização:
https://github.com/gabriellduarte-hash/hubagentes/releases/tag/v0.2.0-beta.1


## D49. O ícone do app, "Enviar diagnóstico" e o Codex com as ferramentas do hub (2026-11-30)

**Contexto.** O Gabriel pediu: "faça todos os passos faltantes". Ficam com ele os passos que
precisam da conta dele: o projeto no Google Cloud (D45), o projeto no PostHog (D48) e instalar o
beta para testar a atualização. Estes eram os que dependiam só do código.

**Decisão.**

- **O ícone do app** (em aberto desde a D32) é o Loop da bandeja: um quadrado de tinta com dois
  olhos.
  - `scripts/icone.mjs` desenha o PNG de 512×512, com bordas suaves e sem editor de imagem, em
    `pacotes/desktop/build/icon.png`. O `electron-builder` faz dele o `.ico` do Windows e o ícone
    do AppImage.
  - Uma borda clara por fora some no fundo claro e destaca o ícone na barra de tarefas escura.
- **"Enviar diagnóstico":** um pacote técnico para a pessoa anexar quando relatar um problema
  (`/api/diagnostico`, Ferramentas › Diagnóstico, e o atalho em "Mais opções"). Ela vê tudo,
  baixa o .json e, se quiser, abre um e-mail para o contato do beta. Nada sai sozinho.
  - **O que vai:**
    - a versão, o sistema, o formato dos dados e a atualização;
    - quais IAs e ferramentas estão conectadas (nunca as chaves);
    - a política;
    - os números de uso de 7 dias;
    - os erros recentes;
    - as últimas 100 linhas de erro e aviso do hub (guardadas em memória pelo `servir` e pelo
      app).
  - **O que não vai:** pedidos, arquivos e resultados.
  - **A limpeza** (`limparTexto`): a pasta pessoal vira `~` (com `\` ou `/`, sem diferenciar
    maiúsculas); somem e-mails, chaves e tokens conhecidos, parâmetros de endereço e sequências
    longas que parecem segredo.
- **O Codex com as ferramentas do hub: ainda não.** A documentação do app-server (que agora mora
  em learn.chatgpt.com) mostra:
  - o `thread/start` não tem um campo para ligar um servidor MCP só naquela conversa;
  - os servidores MCP do Codex vêm da configuração global da pessoa (`config.toml`,
    `[mcp_servers.<nome>] url = …`), e o hub não mexe nela;
  - existe o `dynamicTools` (ferramentas que o próprio cliente oferece), mas é experimental, pede
    `experimentalApi` e o formato da chamada não estava documentado no que deu para ler. O GitHub
    do Codex não respondeu.

  Sem o Codex instalado para conferir, seria chute. O caminho mais provável é o `dynamicTools`.
  Fica para testar com o Codex instalado: no Windows do Gabriel, ou liberando a instalação aqui.
  Até lá, com o Codex, o envio é do hub com a confirmação da pessoa (D44), e as outras
  ferramentas não chegam a ele.

**Testado.**
- **A limpeza:** caminhos do Windows com maiúsculas trocadas, e-mails, chaves de sete serviços e
  parâmetros de endereço.
- **O diagnóstico pelo hub:** sem a chave guardada, sem o texto do pedido, e com o erro limpo.
- **O ícone,** conferido sobre fundo escuro e claro, grande e pequeno.

## D50. O Codex com as ferramentas do hub, pelo dynamicTools (2026-11-30)

**Contexto.** A D49 deixou pendente: sem o Codex instalado, não dava para confirmar como passar
as ferramentas do hub. O Gabriel baixou o app ChatGPT para Linux (`chatgpt.x86_64.rpm`,
26.1120.50957, compilado pela OpenAI, assinado com a chave `4A3B4A566C4660E4`), que traz o Codex
dentro (`codex-cli 0.171.0-alpha.13.2`).

- **Instalar o pacote no sistema** pede `sudo`, e o pacote ainda cadastra o repositório da OpenAI
  no dnf. Fica com ele: `sudo dnf install ~/Downloads/chatgpt.x86_64.rpm`.
- **Para os testes,** só o binário `codex` foi extraído (`rpm2cpio`) para
  `~/.local/opt/codex-chatgpt-26.1120.50957`, sem mexer no sistema.

**O que o próprio Codex disse.** Pelo `codex app-server generate-json-schema --experimental`:

- **`thread/start`** aceita `dynamicTools`: uma lista de
  `{type: "function", name, description, inputSchema}`. Também aceita `config`,
  `baseInstructions` e `developerInstructions`. Exige `capabilities.experimentalApi: true` no
  `initialize`.
- **A chamada:** quando a IA usa uma ferramenta, o Codex pede ao cliente `item/tool/call`, com
  `{threadId, turnId, callId, tool, arguments}`.
- **A resposta:** `{contentItems: [{type: "inputText", text}], success}`.
- **Também existe** o `codex app-server -c chave=valor`, para configurar um servidor MCP sem
  mexer no `config.toml` da pessoa. Mas esse valor vale para o processo todo, e o endereço do
  Tool Gateway muda a cada etapa: o `dynamicTools`, que vale por conversa, encaixa melhor.

**Decisão.**

- **No `codex.ts`:**
  - o `initialize` declara `experimentalApi`;
  - cada etapa manda as ferramentas do agente (as mesmas que as outras IAs recebem, no mesmo
    esquema) em `dynamicTools`;
  - o `item/tool/call` é atendido como os pedidos de aprovação, inclusive quando o Codex desiste
    no meio.
- **No hub,** o executor das ferramentas é o mesmo do Claude Code (`ferramentaNoLaco`): a mesma
  caixa de permissão, o mesmo registro na conversa e o mesmo consumo. Os comandos e arquivos do
  próprio Codex continuam pedindo aprovação como antes.
- **O envio:** o agente com `enviar_email` envia sozinho também no Codex. A exceção da D44 para o
  Codex saiu; os outros agentes continuam com "Confirme o envio".
- **O hub acha o Codex do app ChatGPT para Linux** (`/usr/lib/chatgpt/resources/codex`), que fica
  fora do PATH.

**Testado.**

- **No Codex de mentira,** agora igual ao de verdade (recusa `dynamicTools` sem a API
  experimental): a etapa do Dot no Codex chama o `ler_arquivo` do hub, com a pasta autorizada; o
  texto do arquivo volta para o Codex, a entrega o mostra e o uso entra na conversa.
- **No Codex de verdade, sem login:**
  - o `initialize` com a API experimental;
  - o `thread/start` com uma ferramenta do hub em `dynamicTools`, aceito;
  - um `dynamicTools` inválido, recusado pelo próprio Codex ("expected a sequence").
- **Falta:** o turno completo, com a IA chamando a ferramenta de verdade, depois do login do
  Gabriel no Codex.

## D51. Entrar com o Google sem configurar nada (o cliente dentro do app) (2026-11-30)

**Contexto.** O Gabriel criou o projeto no Google Cloud e perguntou como fazer o login "só
funcionar": entrar com o e-mail e ter as ferramentas, sem a configuração complicada.

**Decisão.**

- **O cliente OAuth vem dentro do app.**
  - **De onde vem:** o workflow do instalador lê a variável `GOOGLE_CLIENTE_ID` e o segredo
    `GOOGLE_CLIENTE_SEGREDO` do repositório no GitHub, e o `construir.mjs` grava os dois no
    bundle (`define` do esbuild).
  - **Quem vale:** o configurado à mão em Ferramentas, se houver; senão, o do app.
  - **O painel:** com o do app, mostra só "Entrar com o Google" (some o "Trocar o cliente OAuth").
- **O segredo nunca vai para o código.** O repositório é público, e o GitHub detecta segredos do
  Google publicados, que o Google pode cancelar. Em app de computador, o segredo não é
  confidencial de verdade (fica dentro do app), e o Google trata assim. O ID também não é
  segredo.
- **O lado do Google, que só o Gabriel pode fazer** (passo a passo em
  [google-oauth.md](google-oauth.md)):
  - **publicar o app** (de "Em teste" para "Em produção"): qualquer conta Google entra, sem
    cadastrar usuários de teste. Fica o aviso de app não verificado e o limite de 100 pessoas no
    total do projeto;
  - **a verificação do Google:** tira o aviso e o limite. O `gmail.send` é sensível, não
    restrito: sem auditoria paga. Pede a página inicial e a política (já publicadas), o domínio
    verificado no Search Console (o arquivo fica na raiz de `gabriellduarte-hash.github.io`, num
    repositório próprio), o motivo do uso e um vídeo curto.
- **"Ter as ferramentas como num uso normal":** hoje, o login com o Google dá o envio pelo Gmail
  (com a confirmação de sempre).
  - Ler a caixa de entrada (`gmail.readonly`) e criar rascunhos (`gmail.compose`) são permissões
    restritas: exigem a auditoria de segurança paga do Google, e ficam fora.
  - O Drive com `drive.file` (só os arquivos que o app cria ou que a pessoa escolhe) não é
    sensível; as Planilhas e a Agenda são sensíveis. Entram pela fase do Google Workspace do
    roteiro v0.2, uma permissão por vez.

**Testado.** Com o cliente no ambiente, o hub o usa sem configuração manual (`embutido: true`), e
a URL de login leva o ID certo. O bundle do app leva o ID quando a variável existe no build, e
não leva nada sem ela.

## D52. A marca no Google: a página inicial e o domínio próprio (2026-11-30)

**Contexto.** Ao publicar o app no Google Cloud, a tela de Branding avisou: "Sua marca não está
aparecendo para os usuários". A página inicial estava como `https://gabriellduarte-hash.github.io`,
que responde 404: o site do hub fica em `/hubagentes/`. O domínio autorizado era o
`gabriellduarte-hash.github.io`.

**O que a pesquisa mostrou.**

- O Google verifica o "domínio privado de topo", o registrável, pela lista de sufixos públicos, e
  exige a propriedade dele no Search Console.
- Relatos recentes (um tópico do fórum do Google de outubro de 2026, repositórios de exemplo)
  dizem que um `usuario.github.io` costuma ser recusado na verificação da marca, mesmo validado no
  Search Console: é um endereço dentro de um domínio compartilhado. Não há documento oficial
  citando o GitHub Pages; a palavra final é da própria tela do Google.
- A falta da marca **não impede o login**: o app publicado (Em produção) funciona, com a tela de
  "app não verificado" e o limite de 100 pessoas.

**Decisão.**

- **A página inicial do site** (`scripts/paginas.ts`) passa a ter o que o Google pede para a tela
  de permissão:
  - o nome do app e o que ele faz;
  - por que pede o `gmail.send` e o e-mail da conta, sem ler a caixa de entrada;
  - o texto de Uso Limitado;
  - os links da política e dos termos;
  - o contato.
- **No Google Cloud, para o beta** (o Gabriel faz):
  - a página inicial passa a ser `https://gabriellduarte-hash.github.io/hubagentes/`, que existe;
  - o logotipo fica vazio: enviar um logotipo obriga a passar pela verificação;
  - publicar o app ("Em produção"). O login funciona para qualquer conta, com o aviso de app não
    verificado.
- **Para a marca aparecer e o aviso sumir:** um domínio próprio (por exemplo, um `.com.br` no
  registro.br, de uns R$ 40 por ano), apontado para o mesmo GitHub Pages (a hospedagem continua
  grátis) e verificado no Search Console por um registro TXT no DNS. É a única peça paga, então a
  decisão é do Gabriel. Com o domínio, o workflow `paginas` ganha o arquivo `CNAME`, e os endereços
  do Google passam para ele.

## D53. Antes da beta.3: o que a equipe faz à vista, PDF, envio agendado, menu e visualizador (2026-12-01)

**Contexto.** O Gabriel testou um pedido de envio de e-mail agendado: corrigiu o horário, e no fim
o Glitch salvou um .docx, disse que não conseguia gerar o PDF nem agendar o e-mail, e o Hex
respondeu "PRECISA DE AJUSTE: … Glitch não entregou as 5 referências". Apareceu "Enviar agora", e
o e-mail chegou com o texto do Hex, sem a comunicação certa. Junto, ele pediu:

- no lugar das instruções que o agente recebeu, um resumo do que ele está fazendo, como num chat
  de IA;
- um menu "⋯" em cada tarefa: editar, pausar, executar, excluir;
- um visualizador de documentos para os resultados: texto, planilhas, listas de itens com imagens
  e links.

**Causas.**

- **A revisão via só a etapa logo antes do envio.** Ali, era a etapa do PDF, que falhou. O
  resultado da tarefa ficou sendo o "PRECISA DE AJUSTE" do Hex, e o "Enviar agora" mandou isso.
- **Não havia como gerar PDF.**
- **No horário agendado, o envio pedia uma aprovação que ninguém estava olhando para dar.**
- **O e-mail com anexo dizia só "Segue em anexo: x".**

**Decisão.**

- **Revisão e envio:**
  - a revisão automática recebe todo o trabalho da equipe, não só a etapa anterior;
  - um resultado que começa com "PRECISA DE AJUSTE" não sai do hub, nem pelo botão (o hub recusa
    e a tela explica).
- **PDF pelo app desktop.** O Electron imprime o HTML do resultado com o Chromium dele: janela
  invisível, sem JavaScript, arquivo temporário, A4. Acentos, emojis e tabelas saem como na tela.
  - O `salvar_arquivo` aceita `.pdf`. Fora do app, a ferramenta diz ao agente para salvar em
    `.docx`.
  - Os resultados ganham o botão "PDF", e o envio pelo hub ganha "Anexar em PDF". Ela já vem
    marcada quando o pedido fala em PDF.
- **Envio aprovado ao agendar.** Agendar um roteiro com envio é aprovar o envio para aqueles
  endereços, e o roteiro diz isso antes do clique.
  - No horário, o e-mail para eles sai sem perguntar, só nas execuções do agendamento. Outro
    endereço, ou uma execução manual, pergunta como sempre.
  - Fica na tarefa (`envio_aprovado`, opcional no esquema), com uma nota na conversa.
  - A agenda da tarefa mostra a aprovação e deixa desfazer ("Pedir confirmação de novo").
- **O e-mail com o resultado anexado:** diz o que segue (o documento ou a planilha, pelo título),
  mostra um trecho do conteúdo e convida a responder. O texto é neutro, para servir a qualquer
  empresa.
- **A etapa como num chat de IA:**
  - a linha da etapa diz o que ela é ("Pesquisar 5 referências…"), e a etapa na fila também; no
    pedido avulso, diz o pedido;
  - enquanto o agente trabalha, aparece o rastro ao vivo: as ações que já fez, o que faz agora
    ("Pensando", "Pesquisando na web: …", "Salvando posts.pdf", "Escrevendo") com o modelo ao
    lado, e o texto chegando já formatado;
  - a instrução inteira, com as regras internas da revisão e do envio, não aparece mais. O modo
    manual continua com "Copiar instruções": ali, a pessoa faz o papel da IA;
  - o hub informa o alvo da ferramenta da vez: o arquivo, a busca, a página ou o destino do
    e-mail.
- **O "⋯" de cada tarefa,** no menu da esquerda:
  - Editar (o fluxo);
  - Executar agora (sem abrir; se precisar de material, a conversa abre), ou Parar a execução, ou
    Mandar o material;
  - Pausar ou Retomar a agenda;
  - Excluir, com confirmação.

  O menu fica em posição fixa, porque o menu da esquerda rola.
- **O visualizador de documentos:** "Ver" no resultado, em cada entrega e nos arquivos que a
  equipe salvou. São três vistas, e só aparecem as que servem ao conteúdo:
  - **Documento:** como uma página;
  - **Tabela:** como planilha, com abas, busca, ordem por coluna (entende "R$ 1.840,50") e
    cabeçalho fixo;
  - **Cartões:** a lista de itens com imagens e links vira vitrine. Ela é reconhecida em lista,
    em seções ou em tabela.

  Os arquivos salvos são lidos pelo hub (Word, Excel, CSV, texto), só na pasta dos resultados ou
  numa pasta liberada para leitura: a mesma trava das ferramentas.

  O Markdown do painel passa a mostrar imagens (só `http(s)`) e links soltos, que abrem em outra
  aba. O do e-mail continua sem imagens.

**Testado.**

- **Testes automáticos:**
  - a revisão com todo o trabalho;
  - o PDF com um gerador de mentira, mais um teste real no Electron;
  - o envio aprovado: sai no horário para o endereço aprovado, e pergunta para outro endereço e
    na execução manual;
  - a mensagem do e-mail e o anexo em PDF;
  - o resumo da etapa e a frase do que ela faz agora;
  - os cartões nos três formatos, e o texto comum, que não vira cartão;
  - a trava de leitura dos arquivos.
- **No navegador, com um hub de teste:**
  - um pedido de posts de Natal mostrou a permissão, a ação, o "Escrevendo…" e o texto formatado;
  - o resultado abriu em cartões (com as imagens), em documento e em tabela (ordem e busca), e o
    arquivo salvo abriu no visualizador;
  - o "⋯" mostrou as opções certas;
  - no tema escuro e no celular, sem rolagem lateral nem erros no console.

## D54. Projetos, memória, operações e colaboração entre IAs: o desmembramento (2026-12-01)

**Contexto.** O Gabriel trouxe a consolidação das discussões de 30/11 e 01/12
([discussoes-2026-12-01.md](discussoes-2026-12-01.md)). O documento leva o produto para uma
plataforma de operações: os agentes acompanham objetivos e reagem a eventos, e o pedido no chat
deixa de ser a única porta.

- **Já estava no roteiro v0.2** (§15 a §17): agentes, autonomia, operações e conectores.
- **É novo:**
  - a colaboração entre IAs, com papéis por etapa;
  - a memória de projetos: Markdown para o conhecimento, SQLite para o estado, checkpoints e a
    busca FTS5;
  - o Obsidian como interface opcional da pasta de conhecimento;
  - uma ordem que põe a memória primeiro.

**Decisão.**

- **O documento fica no repositório** como fonte, igual ao do roteiro v0.2.
- **O desmembramento está em [plano-operacoes.md](plano-operacoes.md).** Para cada componente do
  documento, ele diz o que já existe no código e o que falta. As **Etapas 15 a 21** dizem o que
  construir e quando cada uma fica pronta:

  | Etapa | O quê |
  |---|---|
  | 15 | Projetos e a pasta de conhecimento, com o Obsidian nível A |
  | 16 | Estado, histórico e checkpoints |
  | 17 | Contexto sob medida |
  | 18 | Contrato do agente, autonomia e políticas |
  | 19 | Operações e gatilhos |
  | 20 | Conexões |
  | 21 | Colaboração entre IAs |
- **As fases A a H do roteiro v0.2 entram nessas etapas,** e o mapa fica no plano, §5. A lista
  delas no [roteiro](roteiro.md) foi trocada por esse mapa, para não haver duas listas do mesmo
  trabalho.
- **A ordem proposta:** 15 → 16 → 17 → 18 → 19 → 21, com a 20 em paralelo.
  - A memória vem primeiro, como o documento pede.
  - A autonomia vem antes das operações: uma operação que age sozinha precisa dos limites.
  - As conexões quase não dependem do resto e podem subir na fila se os testes do beta pedirem.
- **O que o documento pede e já existe** não vira trabalho novo:
  - os limites de delegação do §4.3 (D44);
  - a passagem entre agentes só pelo hub (o `pedir_ajuda`);
  - o MCP por STDIO e por HTTP;
  - o cofre;
  - o OAuth com PKCE;
  - o envio com aprovação, e a aprovação prévia ao agendar (D53);
  - a regra de login das IAs.

**Pendente com o Gabriel.**

- **O nome da pasta de conhecimento:** `.hubagentes/` (proposta) ou `.hud/`.
- **Ler e-mails e criar rascunhos no Gmail.** Pelo login do Google são permissões restritas, com
  avaliação de segurança paga (D51). As saídas são o IMAP com a senha de app, esperar, ou deixar
  de fora.
- **A ordem das etapas,** e as recomendações para as 12 questões em aberto (plano, §6).

## D55. As respostas do Gabriel ao D54: assistido primeiro, Markdown sem Obsidian, `.hubagentes/` (2026-12-01)

**Contexto.** O D54 deixou com o Gabriel o nome da pasta, a ordem das etapas e as 12 questões em
aberto (plano, §6). Ele aceitou as recomendações, com duas mudanças.

**Decisão.**

- **A pasta de conhecimento se chama `.hubagentes/`.**
- **A autonomia começa no nível assistido** (muda a questão 1 do plano):
  - o agente sugere e prepara; o que sai do hub ou muda algo espera a confirmação da pessoa;
  - **numa ação agendada,** se a primeira execução teve todos os itens permitidos pela pessoa e
    terminou sem erro, as próximas seguem sozinhas para esses mesmos itens;
  - um item novo (outro destinatário, outra ferramenta, outra pasta) pergunta de novo;
  - uma execução que sai com erro volta a perguntar na seguinte (é a leitura mais segura do
    pedido; dá para afrouxar depois);
  - ação destrutiva nunca segue sozinha (questão 2, mantida).

  É o "envio aprovado ao agendar" (D53) generalizado: em vez de a pessoa marcar os endereços ao
  agendar, a primeira execução acompanhada vale como a aprovação. Entra nas Etapas 18 e 19.
- **Sem Obsidian por agora** (muda a questão 10 e a Etapa 15): a pasta de conhecimento é um
  esquema de arquivos `.md` comuns. Nada de botão, link `obsidian://` nem plugin. Como são
  arquivos Markdown com propriedades no topo, abrir no Obsidian depois continua possível sem
  mudar nada.
- **As outras 10 questões seguem a recomendação do plano, §6,** e o ponto 3 da seção 3 (o agente
  sugere o que aprendeu e a pessoa aceita) também.
- **A ordem:** 15 → 16 → 17 → 18 → 19 → 21, com a 20 em paralelo.

**Pendente com o Gabriel.** Ler e-mails e criar rascunhos no Gmail (IMAP com a senha de app,
esperar ou deixar de fora). Só pesa na Etapa 20.

## D56. Etapa 15 feita: projetos e a pasta de conhecimento (2026-12-01)

**Contexto.** Primeira etapa da ordem do D55. O projeto é a base do estado, do contexto e das
operações das próximas etapas.

**Decisão.**

- **O projeto fica só no hub,** numa seção própria do banco (`projetos`), como as pastas
  autorizadas.
  - O painel lê, mas não escreve: criar mexe no disco e nas permissões.
  - Importar um espaço não apaga os projetos (o caminho de uma pasta não serve em outro
    computador).
  - A tarefa ganha um `projeto` opcional. Exportada para outra máquina, ela fica sem projeto.
- **Criar um projeto** pede o nome e o caminho completo da pasta.
  - A pasta passa a ser autorizada com escrita (se já era projeto de código, continua).
  - O hub cria na `.hubagentes/` só os documentos que faltam: o projeto pode nascer de uma pasta
    que já tinha essa pasta, e nada dela é sobrescrito.
- **Os documentos são Markdown com propriedades no topo** (`tipo`, `projeto`, `situacao`,
  `atualizado_em`). O agente escreve só o corpo; o topo é do hub, que mantém as propriedades que
  já existiam.
- **A ferramenta `atualizar_projeto`** aparece só nas tarefas de um projeto.
  - `estado` grava o ESTADO_ATUAL.md na hora.
  - `projeto`, `convencoes` e `decisao` viram uma proposta, que a pessoa aceita ou descarta na
    página do projeto.
  - A mesma tarefa refazendo a proposta no mesmo documento troca a anterior (no máximo 50 por
    projeto).
  - `salvar_arquivo` e `editar_codigo` recusam escrever dentro de `.hubagentes/` e apontam para
    a ferramenta.
- **Edição de fora nunca se perde.**
  - Quando a etapa começa, o hub anota o SHA-256 de cada documento.
  - Para gravar (pelo agente ou ao aceitar uma proposta), o arquivo precisa estar como foi visto.
  - Se mudou (outro editor, uma sincronização, o Git), o texto novo vai para
    `NOME.conflito-AAAAMMDD-HHMMSS.md`, ao lado. A página marca a cópia, e o agente é avisado.
- **O que os agentes recebem:** uma nota nas instruções de cada etapa, lida do disco na hora.
  - Traz a visão geral, o estado, as convenções e a lista das decisões (as mais novas primeiro),
    com limites fixos de tamanho.
  - A Etapa 17 troca esses limites por um orçamento por IA.
  - A IA conectada por MCP recebe a mesma nota, só para ler: não tem a ferramenta.
- **Os documentos vêm sempre do disco.** A página lê ao abrir, ao voltar para a janela e no
  "Atualizar". Não há vigia de pasta por enquanto.
- **Pedir num projeto:** a página do projeto tem o campo de pedido. O pedido a um agente só usa
  uma "Pedidos para <nome> · <projeto>" própria do projeto, porque a pasta de conhecimento é
  outra.

**Testes.** 12 no núcleo, 16 no servidor e 4 no painel. No navegador, de ponta a ponta:
- criar o projeto;
- abrir um documento no visualizador;
- pedir no projeto;
- a proposta chegar e ser aceita;
- uma edição de fora aparecer.

## D57. Etapa 16 feita: estado, registro da etapa, checkpoint e busca (2026-12-01)

**Contexto.** A segunda etapa da ordem do D55. O documento pede o estado no SQLite, o progresso
sem número da IA, a entrega estruturada, os checkpoints e o histórico pesquisável.

**Decisão.**

- **O andamento é calculado, não guardado.**
  - As tarefas, as execuções e os eventos já estão no SQLite. O andamento é uma função pura
    sobre eles (`andamentoDoProjeto`), que o painel roda na hora.
  - A situação de cada tarefa:
    - **feita:** a última execução terminou bem;
    - **em andamento:** uma execução está rodando;
    - **esperando você:** falta material, aprovação ou permissão;
    - **na fila:** nenhuma execução terminou ainda;
    - **rotina:** a tarefa se repete toda semana ou todo mês, e fica fora da conta.
  - O progresso é a soma dos pesos das feitas sobre o total. O peso vai de 1 a 10 (a tela
    oferece de 1 a 5) e só a pessoa muda.
- **O registro da etapa.**
  - Nas tarefas de projeto, as instruções pedem uma seção curta no fim da entrega: "## Registro
    da etapa", com Mudou, Arquivos, Testes e Pendências.
  - O hub tira essa seção do resultado (ela não vai para um e-mail nem para o arquivo) e guarda
    no evento da entrega, também pela IA conectada por MCP.
  - Sem a seção, nada muda. As pendências do registro mais recente de cada tarefa aparecem no
    andamento.
- **O checkpoint é o registro do próprio hub.**
  - O que a etapa fez desde a última entrega do bloco: as ferramentas que deram certo.
  - Quando a etapa recomeça (o app fechou e o hub retoma sozinho, ou a pessoa clica "Retomar de
    onde parou" depois de uma falha), o agente recebe a lista. O e-mail que já saiu vem marcado
    para não sair de novo.
  - A conversa diz "Retomando a etapa de … de onde parou". O raciocínio da IA nunca é guardado.
  - Um ajuste pedido pela pessoa não conta como retomada: a entrega anterior zera a lista.
- **O histórico pesquisável.**
  - É uma tabela FTS5 (migração 3 do banco), que acha sem acento e pelo começo da palavra.
  - Entram as entregas (com o registro), os pedidos, as notas da pessoa e os documentos da
    pasta de conhecimento.
  - O índice se atualiza na hora da busca, só com o que mudou: os eventos não mudam, e os
    documentos têm uma assinatura (data e tamanho).
  - Num SQLite sem FTS5, a mesma tabela vira uma tabela comum e a busca vira um LIKE.
  - A busca aparece na página do projeto (`/api/historico`). Nas tarefas de projeto, os agentes
    têm a ferramenta `buscar_no_projeto`.

**Testes.** 11 no núcleo, 6 no servidor e 1 no painel. No navegador:
- o registro aparece na conversa e sai do resultado;
- o andamento mostra 100% e a pendência;
- a busca acha a decisão depois de aceita e a pendência.

## D58. Etapa 17 feita: o pacote de contexto e o orçamento por IA (2026-12-01)

**Contexto.** A terceira etapa da ordem do D55. Antes, cada etapa recebia as instruções e o
pedido inteiros, e cada IA lidava sozinha com o que não cabia.

Havia um problema real no Ollama. O hub fala com ele pelo endereço compatível com a OpenAI, onde
não dá para escolher o tamanho do contexto. Vale o do Ollama da pessoa (em geral 4.096 tokens), e
o que passa disso é cortado do começo: as instruções do agente somem sem aviso.

**Decisão.**

- **Um pacote em camadas, o mesmo para qualquer IA** (`nucleo/src/contexto.ts`).
  - As camadas: as instruções (cargo, empresa, regras, limites), o projeto, o material e as
    entregas anteriores, a busca, e o checkpoint.
  - As instruções e o pedido que o núcleo já monta são recompostos em peças. Sem corte, o texto
    é exatamente o de antes.
  - Claude Code, Codex, a API e o Ollama recebem o mesmo pacote.
- **O orçamento:**
  - a janela de cada IA (`janelaDoModelo`), com números conservadores: Claude 200 mil, Groq
    128 mil (8 mil nos modelos pequenos), GitHub Models 8 mil, Ollama o que a pessoa informar;
  - menos a resposta (um quarto da janela, até 8 mil);
  - menos as definições das ferramentas;
  - menos uma folga para a conversa com as ferramentas nas janelas grandes.
- **O corte, de propósito e nesta ordem:**
  1. os trechos da busca somem;
  2. encolhem os documentos de referência do caderno e a nota do projeto;
  3. encolhem o material e as entregas anteriores.

  Dentro de cada nível, as peças maiores perdem mais (um teto comum), até um mínimo de 400
  caracteres. Cada corte deixa uma marca no texto ("o hub cortou N caracteres"). Nunca são
  cortados: as instruções do cargo, as regras e os limites, o pedido em si, a conferência final
  e o checkpoint.
- **O contexto do Ollama** é uma opção da política (`contexto_ollama`, padrão 4.096), em IA da
  equipe › Avançado. A pessoa escolhe o mesmo número que usa no app do Ollama.
- **A busca como camada:** nas tarefas de projeto, o hub procura no histórico do projeto as
  palavras-chave do pedido (qualquer uma delas, sem a própria execução). Até 5 trechos entram no
  fim do pedido. É a primeira coisa a sair se não couber.
- **O uso do contexto fica registrado,** na migração 4 do banco (colunas `contexto`, `janela` e
  `cortes` em `uso`).
  - O Desempenho mostra, por IA, a média da janela usada e as etapas com corte.
  - Uma regra nova sugere aumentar o contexto do Ollama, ou usar uma IA maior, quando o corte se
    repete.

**Testes.**
- **Núcleo (6):** sem corte o texto é o mesmo de antes; duas IAs grandes recebem o mesmo pacote;
  a ordem dos cortes; um corte pequeno só na peça maior; janela e orçamento.
- **Servidor (3):** o corte numa IA de 8 mil tokens, com as instruções inteiras; nada cortado
  numa IA grande; os trechos do histórico no pedido de uma tarefa de projeto.

## D59. Etapa 18 feita: autonomia, categorias, aprovação prévia e limites (2026-12-01)

**Contexto.** A quarta etapa da ordem do D55. A D55 decidiu:
- tudo começa no nível assistido;
- numa ação agendada, se a primeira execução teve tudo permitido e terminou sem erro, as
  próximas seguem sozinhas para os mesmos itens;
- um item novo pergunta;
- um erro volta a perguntar;
- nada destrutivo segue sozinho.

**Decisão.**

- **No contrato do agente (HPS),** três campos novos:
  - `autonomia`, com padrão "assistido" em todo cargo;
  - `objetivos`, que a Etapa 19 usa;
  - `responsabilidades`.

  Os critérios de qualidade já existiam: são o `checklist`, que o agente confere antes de
  entregar. Os esquemas JSON publicados foram gerados de novo.
- **Os níveis** (`nucleo/src/autonomia.ts`). A pessoa muda em Equipe › agente › Autonomia.
  - **Reativo:** não chama colegas e nunca usa aprovação prévia.
  - **Assistido:** a aprovação prévia vale só nas execuções do agendamento (no horário, ninguém
    está olhando).
  - **Coordenado:** a aprovação prévia vale em qualquer execução.
  - **Autônomo:** aparece "em breve" e, por enquanto, vale como coordenado. Chega com as
    operações e com números bons no Desempenho (questão 1).
- **As categorias de cada pedido de permissão:**
  - **leitura;**
  - **escrita;**
  - **envio externo:** e-mail, GitHub, servidor MCP de fora;
  - **destrutiva:** o comando do terminal fora da lista segura. Pergunta sempre e nunca vira
    aprovação prévia.
- **A aprovação prévia** (`AprovacaoPrevia`) fica na vida da tarefa. Assim o hub escreve sem
  disputar com o painel: na vida, vale a versão do hub.
  - Cada item é a ferramenta, a ação e o alvo: o destinatário (um item por endereço), o arquivo
    ou o servidor. No terminal, também o comando.
  - Três origens: "agendar" (o envio da D53, que continua na tarefa), "primeira_execucao" e
    "pessoa".
  - Antes de perguntar, o hub confere se o pedido já foi aprovado e se a autonomia deixa. Nunca
    com um alerta da D36 (um destinatário que não está no pedido).
- **A regra da D55 no hub** (`servidor/src/autonomia.ts`).
  - Cada resposta a um pedido de permissão fica no evento da ferramenta (`dados.permissao`):
    permitiu, negou, ou "antes".
  - Quando uma execução de uma tarefa agendada termina, o hub confere, a cada revisão nova
    (também para as execuções que terminam pelo painel):
    - **tudo permitido e sem erro:** o que era escrita ou envio vira aprovação prévia, com uma nota
      na conversa;
    - **erro, cancelada ou algo negado:** o aprendido é desfeito, e a próxima pergunta de novo;
      as aprovações do agendar e as da pessoa ficam.
  - Tarefa manual não aprende: a pessoa está sempre olhando.
- **A aba Agendamento** mostra o que segue sem perguntar, com a origem de cada item e um botão
  para voltar a perguntar.
- **Os limites,** na política, em IA da equipe › Avançado:
  - tempo por execução (`tempo_execucao`, 0 = sem limite): passou, as etapas seguintes param com
    o motivo, como o orçamento de tokens;
  - voltas com ferramentas por etapa (`turnos_etapa`, padrão 8): valem nas IAs pela API e no
    Ollama. O Claude Code e o Codex seguem o laço deles;
  - o custo segue pelo orçamento de tokens por execução (D38) e pelos limites de consumo.
- **"Por operação"** entra com as operações (Etapa 19). Até lá, a política é por agente e por
  tarefa.

**Testes.**
- **Núcleo (10):** níveis, categorias, itens, a aprovação prévia em cada nível, aprender e
  desfazer.
- **Servidor (7):** assistido no horário sem perguntar; manual pergunta e registra; coordenado
  na execução manual; reativo sem ajuda; tempo por execução; aprender e desfazer pelo hub;
  tarefa manual não aprende.
- **Painel (1):** desfazer um item.
- **No navegador:** a lista da aba Agendamento, desfazer, a autonomia do agente e os limites em
  Avançado.

## D60. Etapa 19 feita: operações e gatilhos (2026-12-01)

**Contexto.** A quinta etapa da ordem do D55. Até aqui, o trabalho começava por um pedido ou
pelo horário. O documento pede operações: responsabilidades contínuas que reagem a eventos sem
consumir IA o tempo todo.

**Decisão.**

- **As entidades** (`nucleo/src/operacoes.ts`):
  - **Operação:** nome, objetivo, dono (um agente), gatilho, ação, janela, ativa ou pausada, e
    o estado do hub (o marcador e os eventos esperando a janela).
  - **Objetivo:** por enquanto é o texto da operação, mais os `objetivos` do agente no HPS. Uma
    entidade própria, que junta várias operações, fica para quando houver mais de uma por
    objetivo.
  - **Rotina:** é a tarefa agendada de sempre. Ela aparece na página de operações (o gatilho é
    o horário), sem duplicar dados: com as últimas execuções, o gasto e o que segue sem
    perguntar. É assim que o "segundo caso" (o e-mail agendado) vira operação.
  - **Evento:** uma tabela própria (`eventos_operacao`, migração 5), guardada por 90 dias, como
    recomendado na questão 12.
- **As operações ficam só no hub,** numa seção do banco como a dos projetos. O painel lê pela
  API; importar um espaço não as apaga.
- **Os gatilhos, conferidos sem IA** a cada 30 segundos, junto com o agendador:
  - **arquivo:** pasta autorizada e filtro por nome (`*.csv`). Arquivo novo ou mudado, pelo
    tamanho e pela data;
  - **commit:** `git rev-parse` no repositório autorizado, com o ramo opcional;
  - **execução:** outra tarefa terminou bem, com falha, ou de qualquer jeito;
  - **limite:** as falhas de IA em 24 horas passaram do número, no máximo uma vez por dia.

  A primeira olhada só anota o que já existe. Ao retomar uma operação pausada, o marcador
  recomeça: o que aconteceu na pausa não dispara.
- **As regras locais, antes de qualquer IA:** o filtro, o marcador (o mesmo evento não volta) e
  a janela, que junta os eventos de alguns segundos numa ação só.
- **As ações:**
  - **tarefa:** começa uma execução com o que aconteceu como material. A execução é marcada
    "operação" e a conversa diz qual. Se a tarefa já tiver uma execução aberta, a operação pula
    e registra.
  - **verificar:** roda o comando (os testes) com o shell da pessoa, até 10 minutos, na pasta do
    gatilho, que precisa ser projeto de código. Passou: só registra "Nenhuma IA foi chamada".
    Falhou: começa a tarefa de correção com a saída. Quando ela termina, verifica de novo. Se
    ainda falhar, avisa e não tenta sozinha de novo.
- **O primeiro caso: o Patch acompanha um repositório.**
  - "Acompanhar um repositório" autoriza a pasta como projeto de código e cria a tarefa de
    correção (`modeloDeCorrecao`). O fluxo dela:
    1. o Patch diagnostica e propõe um diff, sem editar;
    2. a pessoa aprova;
    3. o Patch aplica só o aprovado e roda os testes;
    4. o commit continua com a pessoa.
  - Depois, a operação verifica de novo.
- **"Quanto gastou":** as chamadas de IA e os tokens das tarefas da operação, pela tabela de uso.
- **Na tela:** a página "Operações" (menu), com os cartões (gatilho, ação, dono, gasto, últimos
  eventos; verificar agora, pausar, remover), o formulário com os quatro tipos e as rotinas.

**Achados no teste no navegador.**

- **O nome da operação estava no `via` da execução.** O `via` também diz que uma IA conectada
  por MCP está fazendo as etapas, e a IA da equipe deixava a etapa do Patch "manual". Agora o
  nome vai num campo próprio (`origem`).
- **A etapa de aplicar estava ligada ao diagnóstico, não à aprovação,** e rodava junto. Agora
  depende da aprovação, com um teste do fluxo.
- **A lista de tarefas do formulário criava objetos novos a cada leitura da loja,** o que dava
  um laço de renderização (React #185). Agora lê as tarefas como estão.

**Testes.**
- **Servidor (11):**
  - commit com os testes passando, sem IA nem tarefa;
  - testes falhando: a tarefa do Patch começa com a saída, e verifica de novo depois da
    correção;
  - pasta sem a marca de projeto de código;
  - arquivo com filtro e janela;
  - execução de outra tarefa, e pula quando a ação já tem execução aberta;
  - pausar e retomar;
  - limite;
  - operação incompleta;
  - as rotas;
  - um repositório git de verdade.
- **Núcleo (1):** o fluxo da correção espera a aprovação.
- **No navegador, o ciclo inteiro:** criar pela tela; commit com os testes passando; commit que
  quebra; o Patch diagnostica; aprovar; aplicar; os testes passam de novo.

## D61. Etapa 21 feita: uma IA por etapa, a passagem pelo hub e a revisão independente (2026-12-01)

**Contexto.** A sexta etapa da ordem do D55. O documento pede que IAs diferentes colaborem numa
mesma tarefa, sempre pelo hub. O "pronto quando":

> Claude planeja → Codex implementa e testa → Claude revisa → Hex revisa.

**Decisão.**

- **A IA por etapa:** o bloco de agente ganha um `motor` opcional, que vale antes da IA do
  agente e da da equipe. A reserva da D40 continua valendo.
  - **No roteiro:** a etapa também pode trazer a IA (`EtapaDoRoteiro.motor`), que vai para o bloco
    quando o roteiro vira fluxo.
  - **Na tela:** o bloco escolhe a IA ("IA desta etapa", com o modelo recomendado dela) e o canvas
    mostra a IA no bloco.
- **A escolha pela capacidade começa como sugestão** (`nucleo/src/colaboracao.ts`).
  - O que a etapa precisa vem do perfil e das ferramentas do cargo e do tamanho do material:
    ferramentas, código, imagem, material longo, raciocínio, economia.
  - Cada IA tem pesos simples e explicáveis. O material longo afasta as janelas pequenas.
  - A sugestão aparece no roteiro e no bloco ("Usar"). O hub não escolhe sozinho.
- **A passagem entre IAs, sempre pelo hub.**
  - Cada etapa recebe o pacote de contexto com as entregas de que depende, venha de que IA vier.
  - Quando a etapa anterior foi feita por outra IA, a conversa registra a passagem: de qual para
    qual, e quantos tokens de contexto foram. O registro sai da tabela de uso, atravessando as
    aprovações.
- **A revisão independente:** opção da política (`revisao_independente`, desligada por padrão),
  em IA da equipe › Avançado.
  - O Hex usa uma IA diferente de todas as que trabalharam na execução: a da equipe, se ela não
    trabalhou; senão, a sugerida entre as conectadas.
  - Sem outra IA conectada, fica a dele. A conversa registra a troca.
- **O contrato comum dos adaptadores está escrito** em
  [contrato-dos-adaptadores.md](contrato-dos-adaptadores.md), com as seis partes: começar,
  texto ao vivo, ferramenta, permissão, cancelar e uso. Diz como cada um dos quatro adaptadores
  cumpre cada parte.

**Testes.**
- **Servidor (3):**
  - o fluxo de quatro etapas com três IAs: planeja com a primeira, implementa com a segunda,
    revisa o código com a primeira, e o Hex com a terceira pela revisão independente. A entrega
    de cada etapa chega à seguinte, e as passagens ficam registradas;
  - sem a opção, o Hex fica com a IA dele;
  - a sugestão de IA.

  As IAs são de mentira (Groq, Mistral, Gemini, pelas URLs delas), no lugar de Claude e Codex: o
  contrato é o mesmo.

## D62. Etapa 20 feita em parte: a página Conexões, o registro, a auditoria e o diagnóstico (2026-12-01)

**Contexto.** A etapa que corre em paralelo (D55). O documento pede:
- uma vista única das conexões, com estado, permissões, agentes, saúde e desconectar;
- o registro das ferramentas;
- a auditoria;
- o diagnóstico com os estados do §6.7;
- conectores novos.

**Decisão.**

- **A página "Conexões"** (menu), alimentada por `/api/conexoes` (`servidor/src/conexoes.ts`).
  Junta o e-mail (SMTP ou Google), a busca na web, o GitHub, cada servidor MCP e as pastas do
  computador. Cada um mostra:
  - o estado e a conta;
  - as permissões: as que o Google deu, lidas no teste de saúde; "confiável" ou "pergunta" no
    MCP; o que cada pasta deixa fazer;
  - as ferramentas e os agentes que podem usá-las (pelo cargo, ou "todos" no MCP);
  - o diagnóstico com o motivo e o que fazer. Os estados do §6.7:
    - **desconectada;**
    - **falta permissão do serviço:** o Google sem gmail.send;
    - **sem permissão no hub:** nenhuma pasta autorizada;
    - **precisa aprovar:** pedidos de permissão esperando, contados por ferramenta.
- **O teste de saúde** (`/api/conexoes/<id>/testar`) não envia nada:
  - **Google:** renova o acesso e lê as permissões dadas (`testarGoogle`);
  - **SMTP:** o login;
  - **GitHub:** `/user`;
  - **MCP:** a lista de ferramentas;
  - **pastas:** confere se elas existem.
- **Desconectar** usa as rotas de sempre: o e-mail com a revogação do Google (D45), o GitHub, a
  chave da Tavily, a remoção do servidor MCP. Corta o acesso de todos os agentes de uma vez, porque
  a chave sai do cofre.
- **O registro das ferramentas:** todas as do hub, mais as três que dependem do contexto
  (`pedir_ajuda`, `atualizar_projeto`, `buscar_no_projeto`) e as dos servidores MCP, com a
  categoria e quem usa.
  - **As categorias:**
    - leitura: inclusive buscar e ler na web, que saem do hub, mas não enviam nada em nome da
      pessoa;
    - escrita;
    - envio externo: e-mail, GitHub e MCP;
    - pode apagar: o terminal.
- **A auditoria** (`/api/auditoria`): cada evento de ferramenta de todas as tarefas.
  - Os filtros: período, resultado e ferramenta.
  - A resposta à permissão vem do registro da Etapa 18: permitiu, negou ou aprovado antes.
  - Os eventos já existiam: faltava a vista.
- **Configurar** (colar uma chave, entrar com o Google, autorizar uma pasta) continua em
  Ferramentas; a página leva até lá.

**Pendente: os conectores novos.** Dependem de decisões e de passos fora do código.

- **Google Drive (`drive.file`):** a permissão não é sensível, mas precisa entrar na tela de
  consentimento do projeto do Google Cloud do Gabriel e no login. Isso muda o que a verificação
  do Google (D51/D52) olha. *Decisão do Gabriel.*
- **Google Agenda:** a permissão é sensível e entra com a verificação do Google, que pede o
  domínio próprio (D52).
- **Ler e-mail e criar rascunhos:** a decisão pendente da D55 (IMAP com a senha de app, esperar,
  ou deixar de fora).
- **Notion e Slack:** já entram como servidor MCP (Ferramentas › Servidores MCP), e a página de
  Conexões mostra o estado, as ferramentas, a saúde e a auditoria deles. Falta conferir se o
  servidor MCP oficial de cada um exige o login OAuth do próprio MCP, que o cliente do hub ainda
  não faz.

**Testes.**
- **Servidor (5):**
  - sem nada conectado;
  - "precisa aprovar" e "falta permissão do serviço";
  - o registro com as categorias;
  - a auditoria com os filtros;
  - as rotas (lista, testar o GitHub e as pastas, a auditoria filtrada).
- **No navegador:** os cartões, testar as pastas, o registro e a auditoria, sem rolagem lateral
  no celular.

## D63. Google pelos servidores MCP oficiais, com o cliente da própria pessoa (2026-12-05, em teste)

**Contexto.** O Gabriel perguntou se algum intermediário reduz o atrito das permissões do Google.

**O que a pesquisa achou.**

- **Composio e Zapier** tiram a configuração no Google, mas os e-mails passam por eles:
  - no Composio, os tokens ficam com eles e a tela de permissão mostra "Composio";
  - no Zapier, o plano grátis tem 100 tarefas por mês.
- **Pipedream, Arcade e Nango** pedem o cliente próprio para ler o Gmail.
- **Os servidores MCP do Google Workspace** (oficiais, liberados em 24/11/2026) têm uma
  configuração rápida para uso pessoal. Cada pessoa cria o próprio cliente OAuth, que funciona
  para a própria conta sem verificação do app, e cobre as permissões restritas do Gmail e do
  Drive. O uso é grátis dentro das cotas.
- **A regra nova do Google:** a partir de 1/02/2027, agentes de IA devem acessar o Workspace
  pelos servidores MCP ou pelo CLI, e não pela API REST.

**Decisão.**

- **Seguir com os servidores MCP do Google** e o cliente "Desktop app" de cada pessoa, depois do
  teste do Gabriel com a conta dele.
- **O teste fica em `scripts/testar-google-mcp.mjs`.** O plano e o passo a passo do usuário
  final estão em [google-mcp.md](google-mcp.md).
- **O Zapier pode entrar depois** como atalho opcional, para quem não quer abrir o Google Cloud.
- **O push dos commits locais** sai junto com esta etapa, quando ela estiver implementada (pedido
  do Gabriel).

## D64. O Google pelos servidores MCP, implementado (2026-12-05)

**Contexto.** O teste da D63 com a conta do Gabriel (@gmail.com) confirmou:
- o login com o cliente Desktop do modo pessoal, com o refresh token;
- as permissões restritas do Gmail e do Drive, sem verificação do app;
- a leitura nos três serviços e a criação de rascunho.

Também mostrou que o endereço sem formulário (`/mcp/v1self`) deixa de fora o que pede aprovação.

**Decisão.** O plano completo está em [google-mcp.md](google-mcp.md).

- **O hub usa o endereço completo (`/mcp/v1`)** e trata o formulário de aprovação do Google
  ("input_required"). Se a pessoa já aprovou o envio na caixa do hub, o hub responde "permitir
  uma vez" ao Google. Se não, o pedido do Google aparece na mesma caixa, com "permitir sempre"
  quando o Google oferece.
- **Uma seleção de 16 ferramentas** (Gmail, Agenda, Drive), dadas pelo cargo. A categoria vem das
  anotações do Google, e enviar passa pela autonomia e pela aprovação prévia da Etapa 18.
- **Conectar fica em Conexões:**
  - os três passos, com o link da configuração rápida do tipo Desktop;
  - o Client ID na configuração, e o segredo e o refresh token no cofre;
  - testar, e desconectar com a revogação no Google.
- **O `enviar_email` sai das ferramentas** quando só o Gmail pelo MCP está ligado.
- **O que a proteção de dados do Google omitiu** vira um aviso para o agente contar à pessoa.
- **O script de teste mostra só contagens:** o resumo não leva conteúdo da conta.

**Pendente.**
- O teste do Gabriel no hub, com a conta dele (ler, rascunho, enviar).
- O "Enviar por e-mail" do resultado pelo Gmail MCP, se valer a pena.
- O atalho opcional pelo Zapier.

**Testes (servidor, 6).** Todos com um servidor MCP do Google e um OAuth de mentira:
- o login com as permissões certas;
- a seleção e as categorias;
- a aprovação do Google com a escolha, e recusar;
- o aviso do conteúdo omitido;
- desconectar;
- o agente lendo sem perguntar e enviando com a aprovação;
- as rotas de ponta a ponta, com o cartão em Conexões.

## D65. A revisão que se resolve sozinha, e o plano da v0.4 (2026-12-06)

**Contexto.** O Gabriel pediu "5 copys de e-mail marketing de relógios Peanuts x Timex, com uma
seleção de modelos para cada copy", com envio por e-mail. O e-mail não saiu.

- O roteiro pôs tudo com o Glitch, que não pesquisa na web, e ele inventou os modelos.
- O Hex (que também não pesquisa) barrou com "PRECISA DE AJUSTE", e o envio virou um texto
  pedindo à pessoa para "avisar" e levar a decisão de um agente para o outro.

No mesmo dia ele mandou a arquitetura v0.4 (várias IAs, o Antigravity), cujo §11.3 diz que toda
passagem entre agentes é do hub.

**Decisão: Etapa 22.**
- **O roteiro sabe quem pesquisa.**
  - Os cargos com `buscar_web` aparecem como "Pesquisa na web".
  - Se o pedido precisa de fatos de fora que não vieram no pedido nem nos anexos, o roteiro começa
    com uma etapa de pesquisa.
- **O Hex devolve sozinho.** Quando a revisão começa com "PRECISA DE AJUSTE", o hub devolve o
  trabalho, com as notas dela, a quem fez por último: os agentes antes da revisão que nenhum outro
  usou.
  - Quem não pesquisa é lembrado de pedir a quem pesquisa (`pedir_ajuda`, `pesquisa.web`) e de
    tirar o que não confirmar, sem inventar.
  - A revisão confere de novo, até `politica.voltas_revisao` vezes (padrão 2, de 0 a 3, em IA >
    Avançado).
  - Essas voltas ficam dentro do hub, então valem também no nível "assistido" (D55).
- **O Hex deixa a versão que pode sair.** Quando pede ajuste, ele escreve a lista curta do que
  falta e depois "VERSÃO QUE PODE SAIR:" com o que já dá para enviar.
- **No fim das voltas, a pessoa decide com um clique.** A revisão fica esperando, como uma
  aprovação, e o cartão mostra o que falta e três botões:
  - **Enviar a versão possível:** o envio recebe a versão do Hex ou, sem ela, o trabalho como
    está.
  - **Responder o que falta:** a resposta vai direto para quem fez, com as notas, e a revisão
    confere de novo. A resposta não conta como volta.
  - **Não enviar:** a execução termina, o resultado fica com o material e o envio registra que
    não saiu.
- **Na conversa:** "Devolvi para Glitch ajustar (volta 1 de 2)" e as notas ficam na linha do
  Hex, na ordem em que aconteceram.
- **Mais um ajuste:** o título dos ajustes no pedido do agente virou "Ajustes pedidos", porque
  agora eles podem vir da revisão e não só da pessoa.

**Decisão: o plano da v0.4** está em [plano-v0.4.md](plano-v0.4.md), com a fonte em
[arquitetura-v0.4-multimodelo.md](arquitetura-v0.4-multimodelo.md).
- O documento fala em Tauri, Rust e Python; o hub é Electron e Node. A proposta é manter a base
  e ler o "worker" como um processo filho do servidor.
- O Agent SDK da Claude, num app de terceiros, só funciona com uma chave da API. O hub mantém a
  API e o Claude Code da pessoa.
- O Antigravity SDK (Alpha, Python) cabe no modelo do Claude Code: ferramentas embutidas
  desligadas e o Tool Gateway do hub.
- Etapas propostas: 23 (o contrato), 24 (Antigravity experimental), 25 (comparar as IAs) e 26
  (escolha automática e paralelo com avaliador).

**Pendente: as decisões do Gabriel** (§5 do plano):
- a base do app;
- o Agent SDK;
- o Python do Antigravity;
- a ordem das etapas.

**Testes (núcleo, 9).**
- Separar as notas da versão possível.
- A volta automática: Glitch de novo, com as notas e a dica de pesquisa.
- O fim das voltas: a revisão espera e o envio não roda.
- As três decisões.
- A revisão que libera não muda nada.
- O roteiro com "Pesquisa na web".

Também passou um teste de ponta a ponta no painel, num hub de teste: a volta, o cartão, responder
e enviar a versão possível.

## D66. O Python vai no instalador; o Antigravity é instalado à parte (2026-12-06)

**Contexto.** O plano da v0.4 (D65) deixou em aberto como o hub teria o Python que o Antigravity
SDK exige.

**Decisão do Gabriel.**
- **O Python vai dentro do instalador do hub**, instalado junto como pacote necessário.
  - É um Python sem instalador (`python-build-standalone`), que só o hub usa.
  - Soma uns 22 MB no Windows e 36 MB no Linux, compactado. O build baixa a versão fixa e confere o
    SHA-256.
- **O Antigravity é instalado à parte**, como o Claude Code e o Codex. O hub detecta se ele está
  instalado e, na página IA, oferece instalar com um clique pelo Python do hub, numa versão fixa.
  O pacote do Antigravity tem uns 43 MB e não entra no instalador.
- **A base continua Electron e Node** (o documento v0.4 veio de uma versão antiga da conversa).

**Quando:** na Etapa 24.

## D67. A senha de app é o envio principal; o "Entrar com o Google" sai por enquanto (2026-12-06)

**Contexto.** Ao entrar com o Google (D45, D51), o Gabriel viu o aviso de "app não verificado".
- O aviso vem da situação do app no Google, não do fluxo de login.
- Para tirá-lo, o Google pede a verificação, que exige um domínio próprio. O endereço do GitHub
  Pages tende a ser recusado (D52).

**Decisão do Gabriel.**
- **A senha de app do Gmail (SMTP) é a opção principal de envio.**
  - O e-mail sai da conta da pessoa, sem a tela do Google e sem verificação.
  - Ela pede a verificação em duas etapas na conta e envia até uns 500 e-mails por dia.
- **O "Entrar com o Google" sai das telas por enquanto:** Ferramentas › E-mail, o primeiro uso e o
  "Conectar o e-mail" do resultado.
  - O código fica (`ENTRAR_COM_GOOGLE` em `Integracoes.tsx`) e volta quando houver a verificação.
  - Quem já entrou com o Google continua enviando.
- **A verificação do app no Google fica parada.** Volta quando houver um domínio próprio.
- **A conexão do Google pelo projeto da própria pessoa (D64), em Conexões, continua.**

## D68. O wireframe v0.2 e a Etapa 27: a conversa que trabalha sozinha (2026-12-07)

**Contexto.** O Gabriel trouxe o wireframe funcional v0.2 ([wireframe-interface-v0.2.md](wireframe-interface-v0.2.md)).
O pedido dele: acabar com o copiar e colar entre uma IA e outra, a tarefa andar como um chat de
IA que pede permissão só de vez em quando, e várias IAs trabalhando juntas. O plano está em
[plano-wireframe-v0.2.md](plano-wireframe-v0.2.md). O diagnóstico achou quatro pontos de colar:
- a etapa sem IA, ou com a IA do agente desconectada, esperava a resposta colada;
- a reserva (D40) só passava para a IA da equipe, e só quando o agente tinha IA própria;
- a mensagem depois de uma execução chegava à IA sem o resultado anterior;
- com a IA trabalhando, o campo da conversa pedia "cole aqui o que a IA respondeu".

**Decisão (Etapa 27, feita).**
- **Nenhuma etapa espera colar.** Sem IA, ou com a IA da etapa desconectada, o hub escolhe a
  conectada que mais combina com a etapa (`escolherIa`). A conversa diz qual foi, uma vez por
  execução.
- **Troca em cadeia** no lugar da reserva da D40. A IA da etapa falhou antes de usar uma
  ferramenta? A próxima conectada assume, até duas trocas, com a nota na etapa.
- **Permissão de vez em quando.** A troca que tira os dados do computador (do Ollama para a
  nuvem) ou que passa a cobrar por uso (API do Claude ou da OpenAI) espera um clique: "Fazer com
  OpenAI". A permissão vale para a execução inteira.
- **Escolha automática** (`politica.escolha_ia`, padrão "automatica"). A IA da equipe sai na
  frente (2 pontos a mais). Outra IA conectada só fica com a etapa quando combina claramente
  mais, e nunca uma que pediria permissão. Desligada, todas as etapas vão com a IA da equipe. A
  IA do bloco e a do agente continuam valendo antes.
- **A conversa continua.** A execução começada pela pessoa leva o pedido e o resultado das duas
  últimas concluídas, na seção "Conversa até aqui", que encolhe antes do material. A do
  agendamento começa limpa.
- **Na tela:**
  - a linha "quem faz o quê, com qual IA" no topo da conversa;
  - "via Gemini · escolha do hub" em cada etapa;
  - o campo vira "Continuar a conversa";
  - o modo manual fica num "Fazer à mão" recolhido;
  - as notas da etapa aparecem dentro dela. Antes, as notas com execução eram descartadas, até a
    da retomada da Etapa 16.

**Decisões do Gabriel (2026-12-07):**
- a escolha automática fica como padrão;
- a permissão é pedida só quando a troca muda dados ou custo;
- a ordem é 28 → 31, depois as etapas 23–26 do v0.4;
- **a conversa lembra até 10 execuções** (`politica.conversa_execucoes`, de 0 a 10).

Sobre o gasto com as 10 execuções:
- inteiras, seriam até uns 55 mil caracteres (uns 15 mil tokens) em cada etapa de cada execução;
- por isso só as duas últimas vão inteiras e as outras oito resumidas (300 caracteres do pedido e
  600 do resultado), com um teto de 20 mil caracteres, uns 5,5 mil tokens;
- numa janela pequena (Ollama), essa parte encolhe antes do material de agora.

## D69. Etapa 28: o novo layout, com cabeçalho, painel com abas e barra de status (2026-12-07)

**Contexto.** O wireframe v0.2 (§2 e §12) pede um AppShell de IDE: um topo com o resumo da tarefa,
um painel contextual com abas, uma barra de status e um menu organizado. Antes, o resumo da equipe
ficava numa linha dentro da conversa e os detalhes num painel só da conversa, com o agora e o
histórico.

**Decisão.**
- **Cabeçalho da tarefa.** Além do agendamento, do projeto e do andamento, mostra a equipe e as
  IAs ("Dot → Byte · todos com Ollama · automática") e uma pílula "N esperando você" (material,
  aprovações, permissões de ferramenta e de troca de IA). A equipe abre a aba "Agentes e IAs" do
  painel; a pílula abre "Permissões".
- **Painel da direita, com abas de ícone.** O botão "Painel" fica na linha das abas da tarefa e vale
  para Conversa, Agendamento e Registro. No Fluxo, a direita continua do inspetor do bloco. As abas:
  - Detalhes: a descrição, o agora, a próxima execução e as execuções; clicar leva até a execução
    na conversa;
  - Plano: os blocos na ordem em que rodam, com "depois de" quando um bloco espera outros, e a
    situação de cada etapa na execução aberta (ou na última);
  - Agentes e IAs: quem faz, com qual IA (a previsão da Etapa 27), o motivo e a autonomia;
  - Ferramentas: as ferramentas de cada agente, vindas do cargo;
  - Arquivos: os resultados, os arquivos salvos pela equipe e os anexos, com Ver e Baixar;
  - Atividade: os últimos 40 eventos, em uma linha cada;
  - Permissões: o que espera você e o que já foi aprovado na tarefa.
- **Decidir continua na conversa.** O cartão de permissão tem o alerta (D36) e o detalhe (o diff, o
  comando); o painel mostra o resumo e "Ver e decidir" leva até ele. Só a troca de IA tem o botão no
  painel, porque o motivo cabe numa linha.
- **Barra de status**, embaixo de todas as páginas: tarefas executando, quantas coisas esperam
  você, etapas paradas por erro de IA e as IAs conectadas. O hub só aparece nela quando falta. Em
  tela estreita, ela some.
- **Menu (§12).** Em cima: Início, Projetos, Equipe, Agenda e Operações. No meio, as tarefas.
  Embaixo, "Gestão": IA, Ferramentas, Conexões e Caderno, e o Desempenho. A **Agenda** é uma
  página nova: as execuções dos próximos 7 dias e as tarefas agendadas, com pausar e mudar o
  horário. Funciona com ou sem o hub.

**Correções no caminho.**
- "Adicionar o exemplo" num espaço sem empresa trocava o caderno inteiro pelo do exemplo, e a
  equipe perdia a IA e a política. Agora o caderno do exemplo entra, mas a IA da equipe e a
  política ficam.
- O selo "via" mostrava "Ollama · · escolha do hub" quando o hub escolhia uma IA sem modelo
  definido. Agora mostra "via Ollama · escolha do hub".

## D70. Etapa 29: "Equipe e IAs" por tarefa, com os três modos, o editor por etapa, "@Agente" e "mude o plano" (2026-12-08)

**Contexto.** O wireframe v0.2 (§4.3, §5.1 a §5.5) pede que cada tarefa tenha um modo (Automático,
Assistido, Manual) e um editor da equipe, etapa por etapa. Pede também que o campo da conversa
entenda "@Patch" e "mude o plano". Até a Etapa 28, a escolha de IA valia para a equipe inteira (IA ›
Avançado), e trocar a IA de uma etapa só era possível no canvas.

**Decisão.**
- **O modo é da tarefa** (`tarefa.modo`; sem nada, Automático, o comportamento da Etapa 27):
  - Automático: o hub escolhe a IA de cada etapa (se a política deixar) e troca sozinho quando uma
    falha. Só pede permissão para dados ou custo.
  - Assistido: antes de começar, a conversa mostra quem faz o quê e com que IA, e espera o
    "Começar". No meio da execução, toda troca de IA espera a pessoa (permissão "modo"), mesmo
    para uma IA grátis.
  - Manual: o hub não distribui as etapas. Cada uma vai com a IA do bloco, senão a do agente,
    senão a da equipe. Toda troca espera a pessoa.
  - O servidor decide pela mesma regra que a tela mostra (`iaPrevista` espelha `comecarEtapa`).
- **O editor fica na aba "Equipe e IAs" do painel** (antes "Agentes e IAs"). Primeiro vem o modo.
  Depois, cada etapa na ordem do fluxo, com:
  - o agente e o papel (a instrução do bloco);
  - a IA e o modelo, e a IA prevista, com o motivo ou "pede permissão";
  - as ferramentas do cargo e de quem a etapa depende.
  "Restaurar sugestões" tira as IAs escolhidas à mão. A ordem e as ligações continuam no Fluxo.
- **Trocar a IA no meio da execução** muda o bloco da tarefa e a planta da execução aberta, para
  a etapa que ainda não começou. A conversa ganha uma nota: a etapa recebe pelo hub o pedido e o que
  as anteriores entregaram. Na etapa já começada, a nota diz que a troca vale da próxima execução
  em diante. Nada de sessão portável entre IAs: o contexto continua indo pelo hub.
- **"@Agente" no campo.** O nome é reconhecido no começo, sem ligar para acento ou maiúscula; o
  nome mais longo ganha. A execução roda só com esse agente, com a conversa até aqui:
  - o fluxo da execução vira entrada → o bloco do agente → "Resposta de X";
  - o fluxo da tarefa não muda;
  - um agente de fora do fluxo também pode ser chamado.
  Ao digitar "@pa", aparecem os agentes que combinam, os da tarefa primeiro.
- **"mude o plano: …"** abre o roteiro da equipe ("A equipe vai fazer assim"), montado pela IA do
  Dot. Confirmado, ele vira o fluxo da tarefa: os agentes que faltam entram na equipe, e o e-mail
  do resultado fica. Dá para:
  - começar já;
  - ver no canvas antes (o pedido fica no campo);
  - agendar (o pedido vai dentro dos blocos e o envio é aprovado, como no D53).
  Com uma execução andando, o plano espera. Sem IA (ou se ela não responder a tempo), o plano sai
  pelos nomes citados: cada agente citado, da equipe ou do catálogo, vira uma etapa, na ordem.
- **O cartão de permissão** diz quando a troca espera por causa do modo da tarefa. Se a IA falhou
  de verdade (não só "não está conectada"), oferece "Tentar com X de novo".

**Por quê.** Deixa a pessoa escolher, por tarefa, quanto o hub decide sozinho, sem perder a
conversa que trabalha sozinha da Etapa 27 (o Automático continua o padrão). "@Agente" e "mude o
plano" evitam abrir o canvas para os dois pedidos mais comuns da conversa.


## D71. Etapa 30: ferramentas e autonomia por tarefa (2026-12-08)

**Contexto.** O wireframe v0.2 (§6 e §8) pede que a pessoa escolha, por tarefa e por etapa, quais
ferramentas a equipe recebe, e que cada serviço (e-mail, Drive, Agenda, terminal, Git) fique em
automático, manual ou bloqueado. Até aqui, as ferramentas vinham só do cargo, e o que pergunta
antes dependia das pastas liberadas e da autonomia do agente (D59).

**Decisão.**
- **Nove serviços** agrupam as ferramentas: Arquivos e dados, Pesquisa na web, E-mail, Agenda, Drive,
  Terminal, Git e GitHub, Outros servidores MCP e Ajuda de colegas. As do Google vão pelo serviço
  delas (o Gmail é E-mail).
- **Três modos:**
  - Automático: segue dentro do que a pessoa já permitiu (as pastas liberadas, os envios
    aprovados). O resto pergunta, como antes.
  - Manual: cada uso espera a pessoa, mesmo numa pasta liberada. O cartão não tem "sempre", e nada
    segue pela aprovação prévia (Etapa 18) nem pelo envio aprovado ao agendar (D53). O que não
    pergunta sozinho (a busca na web, a leitura do GitHub, a ajuda de um colega, o Google que só
    lê) ganha um cartão antes de rodar.
  - Bloqueado: os agentes nem recebem as ferramentas. Se uma IA pedir mesmo assim, o hub recusa e
    a conversa registra.
- **Três níveis e a etapa, e vale o mais restrito:** o padrão da equipe (Ferramentas › Autonomia
  por serviço, em `politica.servicos`), o agente (página Equipe, `agente.servicos`) e a tarefa
  (painel, aba "Ferramentas e autonomia", `tarefa.servicos`). Um nível mais específico só
  restringe: a opção mais solta fica desligada, com o motivo ("Bloqueado pela equipe").
- **A etapa desliga ferramentas uma a uma** no editor de "Equipe e IAs" (`ferramentas_fora` no
  bloco). Há dois conjuntos prontos ("Só ler e pesquisar" e "Sem enviar nada para fora"), "Usar em
  todas as etapas" e "Restaurar sugestões", que também religa as ferramentas. Com a execução
  aberta, a mudança vale para a etapa que ainda não começou.
- **No Codex**, com o terminal ou os arquivos fora do automático, todo comando pergunta
  (`untrusted`). Com os arquivos bloqueados, ele só lê (`read-only`). Com o serviço bloqueado, o
  hub nega o pedido de aprovação dele sem perguntar. O Claude Code já só recebe as ferramentas do
  hub, então a lista filtrada basta.
- **No topo da tarefa**, uma pílula mostra quantos serviços estão em manual e quantos bloqueados.
  Ela abre o painel na aba certa.

**Por quê.** A autonomia por serviço é o que faltava para a pessoa deixar a conversa trabalhar
sozinha (Etapa 27) com segurança. Ela pode deixar o e-mail sempre perguntando numa tarefa e
liberar só leitura noutra, sem mudar o cargo nem a equipe inteira. Restringir de cima para baixo
segue o §6.3: a configuração mais específica nunca amplia o que a geral proíbe.

## D72. Etapa 31: cartões de operação (2026-12-08)

**Contexto.** O wireframe v0.2 (§7) pede que cada operação seja um cartão na conversa: tipo,
estado, agente, IA, ferramenta, resumo e detalhes recolhidos, atualizado no lugar e aberto só quando
pede decisão ou deu erro. Até aqui, as ações da etapa eram uma lista de linhas (D53), e o pedido de
permissão aparecia num quadro separado, embaixo.

**Decisão.**
- **Um uso de ferramenta, um cartão** (`cartoes.ts` no núcleo). Os tipos do §7 saem da ferramenta:
  terminal (e testes, quando o comando roda testes), alteração de arquivos, pesquisa, leitura de
  dados, integração externa (e-mail, GitHub, Google, MCP), delegação e aprovação.
- **Os estados do §7:** executando e preparando (o que vai sair do hub, como o e-mail), esperando
  você, concluído, falhou, cancelado (a pessoa negou ou parou) e bloqueado (Etapa 30). "Na fila"
  existe no formato, mas hoje nenhuma operação espera vez sozinha: quem espera é a etapa.
- **No lugar:** o cartão de agora vem do estado ao vivo do hub (o trabalho e o pedido de
  permissão) e fica no fim da lista. Quando a operação termina, o evento gravado toma o lugar
  dele. A conversa não ganha mensagens novas a cada mudança.
- **O pedido de permissão é o cartão** "Esperando você", aberto, com o que vai acontecer, o porquê,
  o alerta (D36) e os botões. Fica à vista até a decisão. O quadro separado só aparece se a etapa
  não estiver rodando.
- **Os detalhes:** o tipo, o agente, a IA, a ferramenta, onde, a permissão ("você permitiu", "seguiu
  pela aprovação de antes"), os parâmetros (o texto longo cortado), o diff e, no terminal e no
  Git, a saída do comando. Arquivo salvo tem "Abrir o arquivo".
- **Parar só a etapa:** o cartão de agora e a linha "Escrevendo…" têm "Parar". O hub interrompe a
  IA dessa etapa, a conversa registra "Você parou a etapa de X", e a etapa espera um "Tentar de
  novo" (POST /api/ia/interromper).
- **Fechados por padrão:** o erro abre enquanto a etapa roda. Depois que ela termina, a lista fica
  recolhida, com o resumo ("3 operações · 1 falhou").

**Por quê.** Com a conversa trabalhando sozinha (Etapa 27) e a autonomia por serviço (Etapa 30), a
pessoa precisa ver o que cada agente fez, em que estado está e o que espera dela, sem ler um log.
O cartão que muda no lugar mantém a conversa curta.

## D73. Etapa 23: o contrato da v0.4 nos quatro adaptadores (2026-12-08)

**Contexto.** A arquitetura v0.4 (§7) pede um contrato comum de runtime com três coisas que o hub
ainda não tinha:
- os eventos de cada motor num formato só;
- as capacidades declaradas por adaptador;
- a sessão que dá para retomar.

Até aqui, cada IA avisava a tela do seu jeito. O chat e o Claude usavam `aoTexto` e `aoMudar`.
O Codex e o Claude Code tinham código próprio dentro do executor da etapa. A regra "o Codex e o
Claude Code não atendem colegas" estava escrita à mão. O Claude Code rodava sem sessão
(`--no-session-persistence`), e o Codex abria um thread novo a cada tentativa.

**Decisão.**
- **Os eventos numa lista única** (`EventoDoMotor`, núcleo):
  - os tipos: sessão, pensando, texto, ferramenta pedida, ferramenta feita, aprovação, uso, erro e
    fim;
  - os quatro adaptadores mandam os mesmos, e a etapa rodando muda pela mesma função
    (`mudancaNoTrabalho`);
  - o uso, o fim e o erro saem de um lugar só;
  - parar não é erro;
  - um motor que não tem um evento não o inventa.
- **Os quatro no mesmo contrato:** `motorCodex` e `motorClaudeCode` saíram de dentro do executor e
  viraram adaptadores como os outros. O executor chama `adaptadorDe(provedor).rodar(...)`.
- **As capacidades declaradas.** Cada adaptador declara o que faz: texto ao vivo, ferramentas do
  hub, parar, continuar a conversa, laço próprio, ajuda aos colegas, servidores MCP de fora e
  aprovações próprias. `capacidadesDaIa` soma a imagem e a janela do modelo. O hub decide por elas:
  - quem atende pedidos de ajuda;
  - quem roda a etapa inteira numa vez, sem as trocas de modelo;
  - quem recebe os servidores MCP de fora;
  - a sugestão de IA (uma etapa com ferramentas não vai para quem não as usa).

  Nas IAs em que imagem depende do modelo (Groq, Ollama, OpenRouter...), o hub não conta com ela.
  A página IA mostra "No hub: …" em cada cartão.
- **A sessão.** O Codex e o Claude Code dão o id da conversa deles. O hub guarda esse id por
  execução e bloco, e numa nova tentativa do mesmo bloco, na mesma IA, continua a conversa: o
  motor lembra o que leu e fez. Isso vale para "Tentar de novo", para a etapa parada, para a volta
  da revisão e para um ajuste. O pedido avisa que é uma nova tentativa, e a linha da etapa diz
  "continuou a conversa".
  - **Codex:** um turno novo no mesmo thread, só se o Codex do hub ainda está aberto e nada mudou
    (instruções, ferramentas, pasta e cautela). Uma permissão mais restrita não herda um thread
    mais solto. O `thread/resume` não entrou: a documentação não confirma os parâmetros dele, e o
    Codex não está instalado aqui para conferir.
  - **Claude Code:** `--session-id` e `--resume`, conferidos no `claude --help` da versão 2.1.331.
    A sessão fica no histórico do próprio Claude Code. A política de privacidade agora diz isso.
    O teste de conexão continua sem gravar.
  - Sessão que sumiu (o Codex reabriu, o Claude Code limpou o histórico): começa outra, com o
    pedido de sempre.

**Por quê.** É a base das Etapas 24 a 26:
- o Antigravity entra como um quinto adaptador no mesmo contrato;
- a comparação lê os mesmos eventos de todas as IAs;
- a escolha automática usa as capacidades.

E continuar a conversa poupa tokens e retrabalho quando uma etapa do Patch para no meio.

**Testes.**
- **Núcleo (6):** os adaptadores; as capacidades; o texto delas e o que falta; os eventos na etapa
  rodando; o pedido e a nota da retomada; a sugestão igual.
- **Servidor (8):**
  - as capacidades dos quatro;
  - a ordem dos eventos no chat;
  - o erro e o parar;
  - Codex: o mesmo thread na nova tentativa e outro quando a cautela muda;
  - Codex: o thread que sumiu;
  - Claude Code: os argumentos da sessão;
  - Claude Code: a sessão que sumiu;
  - no hub: "Tentar de novo" continua a sessão do Claude Code e a entrega diz.

  O teste do Claude pela API confere também a ordem dos eventos.
- **No navegador**, num hub de teste: o cartão de cada IA com as capacidades, e uma etapa com o
  Ollama passando pelos eventos novos.

## D74. Etapa 24: Antigravity, experimental (2026-12-08)

**Contexto.** A v0.4 (§8) pede o Antigravity, o motor de agentes do Google, como mais uma IA. Ele
só existe como SDK em Python (`google-antigravity`, versão Alpha). O Gabriel já tinha decidido que o
Python vai dentro do instalador (D66) e que o Antigravity é instalado à parte, como o Claude Code e
o Codex. O Antigravity não está instalado aqui. A API do worker segue a documentação oficial
(antigravity.google/docs/sdk), e os imports que a documentação deixa em dúvida têm alternativa.

**Decisão.**
- **Um quinto adaptador** no contrato da D73 (`motorAntigravity`):
  - um worker em Python por etapa (`pacotes/servidor/python/antigravity_worker.py`), que conversa
    com o servidor por linhas JSON;
  - o pedido vai pela entrada padrão, com a chave do Gemini (nunca na linha de comando nem no
    ambiente); depois, `{"parar": true}` para o "Parar". Se o worker não parar em 5 s, o hub o
    encerra;
  - os eventos voltam pela saída padrão: sessão, texto, ferramentas, fim (modelo e tokens) e erro
    (com a classe: chave, cota, sem SDK, parada...).
- **As ferramentas do hub, e só elas:** as ferramentas embutidas do Antigravity ficam desligadas
  (`disabled_tools` com todas as `BuiltinTools`). O Tool Gateway da etapa entra como o único
  servidor MCP, e a política é "nega tudo, menos o hub". Quem decide cada ferramenta continua
  sendo o hub (D39).
- **A sessão:** cada etapa ganha um id de conversa, guardado na pasta de dados do hub
  (`antigravity/sessoes`). Numa nova tentativa, o worker retoma a conversa. Se ela sumiu e nada
  começou, ele abre outra com o pedido de sempre. Se a conversa já tinha começado, não repete.
- **A chave:** é a do Gemini, que sai do cofre só para o worker. Sem o Gemini conectado, o hub diz
  "conecte o Gemini antes".
- **O Python do hub:** o `scripts/python.mjs` do desktop baixa o python-build-standalone
  `20261201` (CPython 3.12.16, `install_only_stripped`) e confere o SHA-256 da release antes de
  empacotar. Para Windows, Linux x64 e macOS (Intel e Apple). O app passa o Python e o worker ao
  servidor (`HUBAGENTES_PYTHON`, `HUBAGENTES_WORKER_ANTIGRAVITY`). Fora do app, o hub usa o
  `python3` do sistema, se houver um 3.10 ou mais novo.
- **A instalação com um clique,** na página IA: `pip install --target <dados>/antigravity/pacotes
  --only-binary=:all: google-antigravity==0.1.24`, a versão testada com o worker. Nada vai para o
  Python do sistema, e não roda código de instalação (só pacotes prontos).
- **Experimental de verdade:**
  - o cartão diz "experimental";
  - a escolha automática nunca o escolhe sozinha, só quando ele é a IA da equipe;
  - não monta roteiro nem plano: como o Claude Code e o Codex, ele faz etapas inteiras.

**Por quê.** O Antigravity entra sem mexer no resto: os mesmos eventos, a mesma permissão, o mesmo
registro. Instalar à parte deixa o instalador do hub pequeno e a versão do SDK presa à que o
worker conhece. Desligar as ferramentas próprias mantém a regra de sempre: nenhuma IA mexe no
computador sem passar pelo hub.

**Testes (8).**
- **Com um Python e um worker de mentira (6):**
  - detecta, instala a versão testada e passa a ver o pacote;
  - com um Python velho (ou sem Python), não instala e diz por quê;
  - a etapa pelo worker: a chave só pela entrada padrão, os eventos do contrato, o uso e a sessão;
  - a nova tentativa continua a conversa, com o pedido de continuar;
  - sem a chave do Gemini, nem começa; "Parar" manda o worker cancelar;
  - no hub, com a chave do Gemini: a etapa usa `ler_arquivo` pelo Tool Gateway, com permissão e
    registro.
- **O worker de verdade, contra um SDK de mentira com a forma da documentação (2):**
  - o agente montado como a documentação manda (a chave, as instruções, as ferramentas embutidas
    desligadas, o hub como único MCP, a política); o texto do último passo, os tokens e a sessão;
    a retomada; e uma conversa nova quando a de antes sumiu;
  - "Parar" cancela a resposta no SDK.

Os testes passam com o Python do sistema (3.14) e com o 3.12.16 que vai no instalador.

**Fica com o Gabriel:** o teste com o Antigravity de verdade (instalar pelo cartão, conectar o
Gemini, rodar uma etapa) e o instalador no Windows.

## D75. Etapa 25: comparar as IAs (2026-12-08)

**Contexto.** A arquitetura v0.4 (§15) pede uma prova antes de confiar no Antigravity: a mesma
tarefa do Patch em cada motor, com um relatório comparativo. Os oito passos do §15.1 são inspecionar,
achar o problema, explicar, planejar, corrigir, testar, revisar o diff e documentar. O plano pede
o tempo, os tokens, as ferramentas, os testes que passaram e a mudança feita.

**Decisão.**
- **No Desempenho, "Comparar as IAs":** a pessoa marca as IAs conectadas que usam as ferramentas do
  hub (cada uma diz onde roda e o que gasta), confirma e acompanha. No fim, uma tabela, o que cada
  IA fez (a resposta e o diff) e o relatório.
- **Fora das tarefas, de propósito.** Numa tarefa entram a troca automática de IA (Etapa 27), a
  revisão do Hex (D65) e a política da equipe, e isso estragaria a comparação. Aqui cada IA faz a
  etapa sozinha, do começo ao fim, com as instruções do Patch da equipe e o modelo que ele usaria
  nela (o dele, ou o do perfil de código).
- **O projeto de demonstração** (`loja-demo`, no núcleo): uma lojinha em JavaScript, sem
  dependências, com um erro no cupom percentual. Três dos oito testes falham. Cada IA recebe uma
  cópia nas saídas, em `Comparações/<data>/<ia>/loja-demo`, e o relatório fica ao lado.
- **As ferramentas:** as de código do Patch (listar, ler, buscar, editar e terminal), sem Git nem
  GitHub, e uma nova, `rodar_testes`. Ela existe porque nem todo computador tem o Node ou o npm, e
  o hub tem o dele. No app, o Electron roda como Node (`ELECTRON_RUN_AS_NODE`): conferido no
  Electron 45.3, que roda o `node --test`. As permissões valem só na cópia. Tudo que perguntaria à
  pessoa (um comando fora da lista segura, um caminho de fora) é negado e contado.
- **O hub mede sozinho:**
  - os testes do projeto original (a linha de base) e, depois de cada IA, os testes originais
    sobre o projeto como ela deixou. Uma IA que muda o teste não "passa" por isso, e o relatório
    avisa que ela mudou os testes;
  - a mudança arquivo por arquivo (um diff de linhas no núcleo), se documentou no README, o tempo,
    os tokens, as ferramentas, os pedidos negados e os pedaços de texto ao vivo.
- **Uma IA de cada vez.** O tempo de uma não atrapalha o da outra, e cada IA tem até 15 minutos.
  "Parar" interrompe a da vez, e as seguintes nem começam.
- **O consumo vai para a tabela de uso** (`tarefa_id` = `comparacao:<id>`, agente = o Patch). Aparece
  no Desempenho, em Por IA, e conta para os limites. É o histórico que a Etapa 26 vai usar.
- **As últimas 5 comparações** ficam em `comparacoes.json`, na pasta de dados. Uma comparação que
  rodava quando o hub fechou volta como parada.

**Por quê.** É a prova do §15 feita pelo próprio hub, com a mesma medida para todas as IAs: os
testes que a IA não escolhe e o diff que ela não descreve. Com as cópias nas saídas, dá para abrir
o código que cada IA deixou.

**Testes.**
- **Núcleo (6):**
  - o pedido com os oito passos;
  - a leitura do TAP;
  - o diff de linhas;
  - a mudança (documentou, mexeu nos testes, arquivo novo);
  - o relatório (o veredito, o Codex sem tokens, as capacidades, o diff);
  - quem entra.
- **Servidor (5):**
  - os testes de verdade com o Node do hub (5 de 8, e 8 de 8 com a correção);
  - as permissões só da cópia;
  - três IAs de mentira: uma corrige e documenta, uma muda o teste (o hub mede 5 de 8), uma cai
    na cota. Também o relatório, o uso e o que fica guardado;
  - "Parar";
  - no hub, o Claude Code de mentira faz a tarefa pelo Tool Gateway, e o consumo entra na tabela
    de uso.
- **No navegador**, num hub de teste:
  - o Claude Code de mentira corrige (8 de 8, documentou, 1 negada);
  - o Ollama de mentira não corrige (5 de 8);
  - o diff, o relatório no visualizador e o consumo em Por IA.

**Fica com o Gabriel:** a comparação com as IAs de verdade (Codex, Claude Code, Antigravity e as
de chave).

## D76. Etapa 26: o histórico na escolha e a mesma etapa em várias IAs (2026-12-08)

**Contexto.** A escolha automática pelas capacidades saiu antes, na Etapa 27 (D68). O plano da v0.4
pede mais duas coisas: usar o histórico do Desempenho na escolha, e uma opção "fazer em paralelo e
escolher a melhor", com duas ou três IAs fazendo a mesma etapa e o Hex avaliando.

**Decisão.**
- **O histórico conta na escolha, com peso pequeno.** As capacidades continuam mandando; o
  histórico desempata e tira de cena a IA que anda falhando:
  - **falha muito** (4 etapas ou mais nos últimos 30 dias, com 30% ou mais de falhas): −3 pontos.
    É o bastante para a IA da equipe perder a etapa para outra conectada;
  - **quase não falha** (5 etapas ou mais, com até 10% de falhas): +1, e o motivo diz "deu certo
    em X de Y etapas nos últimos 30 dias";
  - **nas etapas de código,** a última comparação das IAs (D75) soma 1 para quem corrigiu o
    projeto e tira 1 de quem não corrigiu ("corrigiu o projeto na comparação das IAs").
  - O servidor monta o histórico do uso (o mesmo do Desempenho, por IA) e o guarda por 60
    segundos; cada etapa que termina zera a memória, para a próxima escolha já contar com ela. O
    HUD recebe o histórico em `/api/ia` e prevê a mesma escolha no resumo da equipe e no plano.
- **"Fazer em várias IAs e o Hex escolhe a melhor",** no editor da etapa (Equipe e IAs):
  - **Ligar** escolhe a IA prevista da etapa e a próxima que mais combina (com o histórico). A
    pessoa marca de 2 a 3 IAs conectadas. Vale a partir da próxima execução.
  - **Ao começar a execução,** o núcleo troca o bloco por uma versão por IA (`<id>-v1`, `-v2`…),
    todas em paralelo, cada uma com a IA fixa, e um bloco que escolhe, com o mesmo id do original.
    As ligações de fora não mudam: o que entrava no bloco entra em cada versão (e no Hex, para
    conferir com o pedido); o que saía sai do Hex.
  - **As versões só leem e pesquisam:** ficam sem as ferramentas que salvam, enviam ou mexem em
    algo (o conjunto "Só ler e pesquisar", mais Google e a ajuda de colegas). Três IAs fazendo a
    mesma etapa não podem mandar três e-mails nem salvar três arquivos.
  - **Quem escolhe é o Hex.** Se ele ainda não está na equipe, entra quando a pessoa liga a opção
    (com o aviso). Sem o Hex (uma tarefa vinda de fora, por MCP), o próprio agente escolhe.
  - **O Hex é um juiz de fora:** vai com uma IA que não fez nenhuma das versões, sempre que houver
    uma conectada, mesmo sem a revisão independente. A conversa registra "Escolha de fora: …".
  - **A entrega do Hex** começa com "Escolhida: a versão de <IA>, porque <motivo>." e traz a
    versão inteira, pronta. A linha da escolha fica na conversa (no rastro, no lugar do resumo da
    etapa) e só a versão segue adiante. O laço de revisão (D65) não vale nesse bloco: ele escolhe,
    não revisa.
  - **O rastro diz qual é qual:** "versão 1 de 2 · …", cada uma com a IA que fez. O cabeçalho da
    tarefa diz "1 etapa em várias IAs".
  - **O uso** fica na tabela de sempre, com o id de cada versão, e entra no Desempenho.

**Por quê.** A pessoa ganha a melhor de duas ou três respostas sem copiar nada entre IAs, e o hub
passa a aprender com o que já aconteceu. As versões só leem para que o paralelo nunca repita um
efeito no mundo; o que a tarefa faz com o resultado acontece depois, uma vez só.

**Testes.**
- **Núcleo (9):**
  - o peso do histórico (os limites e o motivo);
  - a IA da equipe que falha muito perde a etapa; a que vai bem fica, com o motivo;
  - a comparação das IAs nas etapas de código;
  - o bloco vira as versões (ids, IAs, ferramentas, ligações) e o Hex que escolhe;
  - sem bloco em várias IAs, a planta volta a mesma; sem o Hex, o próprio agente escolhe;
  - a linha da escolha separada da versão;
  - na execução: as versões juntas, marcadas no rastro, e o Hex recebendo as duas com a IA de
    cada uma (o Hex vem da equipe quando a tarefa não o usa);
  - a escolha na conversa, só a versão na saída, e nada de laço de revisão no bloco que escolhe.
- **Servidor (2):**
  - com três IAs de mentira: as versões com Groq e Mistral, sem as ferramentas que salvam ou
    enviam; o Hex escolhendo com o Gemini; a saída só com a versão escolhida; o uso por versão;
  - o histórico das IAs no estado, vindo do uso.
- **No navegador**, num hub de teste com o Ollama e o Claude Code de mentira: ligar a opção na
  etapa, as duas IAs marcadas, o Hex entrando na equipe, a execução com "versão 1 de 2" e "versão 2
  de 2", o Hex escolhendo, o cabeçalho, e sem rolagem lateral em 1100 e 800.

**Fica com o Gabriel:** experimentar com as IAs de verdade (a escolha do Hex entre versões reais).

## D77. Etapa 11: skills e a página de cada agente (2026-12-08)

**Contexto.** A arquitetura v0.3 separa o agente (quem faz) da skill (como fazer uma classe de
atividade) e pede um registro de skills (§6.15), a mesma skill servindo a vários agentes (§8.3) e
um espaço de cada agente com configurações, skills, permissões, rotinas e histórico (§6.12). O
aceite é instalar uma skill e usá-la em dois agentes. A D34 já tinha dito que, para dois agentes
fazerem algo do mesmo jeito, a saída é a skill, não uma capacidade repetida.

**Decisão.**
- **O formato é o Agent Skills,** dentro de um pacote HPS do tipo `skill`: o `manifest.json` de
  sempre e um `SKILL.md` com cabeçalho YAML (`name`, `description` e os opcionais do formato) e o
  passo a passo. O nome é o fim do id do pacote. O texto tem até 20.000 caracteres; o resto vai
  para arquivos de apoio (só texto, até 20).
- **Uma skill é declarativa:** não executa nada e não pede permissão. Quem usa ferramentas é o
  agente, com as permissões dele. Um manifesto de skill com permissões só gera aviso.
- **O agente pede as skills no manifesto** (`dependencies.skills`, com faixa de versão). O
  contrato confere que cada skill pedida está instalada numa versão que serve e que cada nome é
  único; sem isso, a equipe não monta.
- **O catálogo leva as skills.** `Catalogo` continua sendo o mapa dos cargos e ganha `skills`, o
  registro pelo nome, com os cargos que usam cada uma. Assim as skills chegam onde o catálogo já
  chega (a execução, o servidor, o HUD), sem um parâmetro novo em cada função.
- **O agente vê pouco e carrega quando precisa.** As instruções ganham a seção "Suas skills", com
  o nome e a descrição de cada uma. O texto vem pela ferramenta `usar_skill` (nome e, se quiser,
  um arquivo de apoio), que só aparece para quem tem skills. Ela não pertence a nenhum serviço,
  então nenhum modo a bloqueia; o uso vai para a conversa como um cartão de leitura. O servidor MCP
  do hub tem a mesma ferramenta, e as instruções dele dizem quando usar.
- **6 skills nativas,** tiradas do `sabe_fazer` e do `checklist` dos cargos, todas usadas por mais
  de um agente:
  - pesquisa-com-fontes: Nova, Quark e Nix;
  - resumo-executivo: Nova, Byte e Dot;
  - email-profissional: Dot e Glitch (com `modelos.md` de apoio);
  - revisao-de-texto: Hex e Glitch;
  - conferencia-de-numeros: Byte e Hex;
  - investigacao-de-erro: Patch e Quark.
- **Por agente, a pessoa liga ou desliga.** `Agente.skills` guarda só a diferença para o cargo
  (`fora` e `extras`). Uma skill que sai do hub some do agente sem erro.
- **A página do agente** (`#/agente/<id>`, aberta pelo cartão na Equipe): as skills (as ligadas
  primeiro, as outras recolhidas, cada uma com quem mais usa e o passo a passo), as permissões
  (cada ferramenta do cargo, a permissão do pacote e o modo do serviço), as rotinas (as tarefas
  dele, com o agendamento e a próxima vez), o histórico (as últimas entregas, cada uma abrindo a
  tarefa) e "Configurar", que abre o painel de sempre. Não há um chat por agente: o trabalho
  continua nas tarefas.
- **O app leva a pasta** `skills-nativas/` como leva `agentes-nativos/`. A linha de comando
  `validar` confere skills também.

**Por quê.** As skills deixam o jeito de fazer da equipe num lugar só, reaproveitado e versionado,
sem inflar as instruções: o agente só carrega o passo a passo quando a etapa pede. É também o
caminho para pacotes de fora (Etapa 12) trazerem um jeito de fazer sem mexer nos cargos.

**Testes.**
- **Contratos (7):** a skill de fora válida; o manifesto de skill sem aviso; nome, descrição e
  texto recusados; o aviso de permissões; o tipo e o publicador; as skills pedidas (faltando, na
  versão errada); o nome único.
- **Núcleo (9):** o cabeçalho (BOM e fim de linha do Windows) e os erros; o pacote em memória com
  os arquivos de apoio; as 6 nativas, todo agente com ao menos uma; uma skill de fora numa pasta
  servindo a dois agentes (o aceite), e a equipe recusada sem ela; ligar e desligar por agente;
  o texto e os arquivos de apoio; as instruções com a lista (sem o texto); a execução.
- **Servidor (4):** o Dot vê as skills, recebe `usar_skill`, carrega o passo a passo e o
  `modelos.md`, e a conversa registra; a skill de outro agente recusada com a lista; sem skills,
  sem a seção nem a ferramenta; `usar_skill` pelo MCP do hub. Os testes que listam as ferramentas
  exatas ganharam a nova.
- **No navegador**, num hub de teste: a Equipe abre a página; as 6 skills (2 ligadas, 4
  recolhidas); ligar e desligar guarda só a diferença; o passo a passo formatado; permissões,
  rotinas e histórico; "Configurar" com as skills na prévia das instruções; voltar às do cargo;
  sem rolagem lateral em 1100 e 800, e o tema escuro.

**Fica com o Gabriel:** ver se a IA de verdade chama `usar_skill` nas etapas certas (nos testes,
quem chama é a IA de mentira).

## D78. Etapa 12: o gerenciador de pacotes e a página Extensões (2026-12-08)

**Contexto.** A arquitetura v0.3 pede um gerenciador de pacotes local (§6.13, §8.10, §8.12–8.14).
Ele instala de uma pasta (desenvolvimento) e de um arquivo versionado, valida, resolve
dependências, atualiza, volta, desativa e remove sem apagar o trabalho. Também registra versão,
origem e publicador e confere a integridade. Na segurança, o manifesto não concede nada,
atualização não amplia permissão em silêncio e assinatura não substitui o controle de
permissões. O aceite do roteiro: um agente feito fora do repositório é instalado sem mexer no
núcleo.

**Decisão.**
- **O formato `.hubpkg`** é um zip com os arquivos do pacote, um `hubpkg.json` (o SHA-256 de cada
  arquivo) e, se a pessoa quiser, um `hubpkg.sig` (Ed25519 sobre os bytes do `hubpkg.json`, com a
  chave pública junto).
  - **Ler é desconfiado.** O hub lê o diretório central sozinho, sem biblioteca, para conferir
    caminhos, links simbólicos, criptografia, zip64, nomes repetidos e limites antes de
    descompactar. A descompactação para no tamanho declarado (`maxOutputLength`), então uma bomba
    de zip não passa.
  - **Empacotar é reproduzível:** `hubagentes empacotar` gera sempre os mesmos bytes para a mesma
    pasta.
- **Duas origens:**
  - **pasta:** o hub lê a pasta onde ela está e relê com "Recarregar a pasta";
  - **arquivo:** o hub extrai em `<dados>/pacotes/<id>/<versão>` e guarda a atual mais as duas
    anteriores. Os hashes são conferidos de novo a cada início.
- **Consentimento antes de tudo.** O exame mostra o pacote, as permissões (as novas marcadas), as
  dependências, a assinatura e os problemas. Instalar exige a aprovação de cada permissão pedida.
  Ativar, recarregar ou voltar para uma versão que pede algo ainda não aprovado responde 409 com a
  lista, e a página pergunta. As aprovadas ficam iguais às pedidas pela versão ativa.
- **Confiança na primeira chave.** Um pacote que veio assinado só aceita versões assinadas com a
  mesma chave. Para trocar, a pessoa remove e instala de novo, de propósito.
- **Toda mudança é simulada.** A equipe é montada de novo com as mesmas regras dos nativos (papel,
  nome e capacidades únicos, skills presentes, dependências por faixa). Os pacotes entram um a um
  até ninguém mais entrar, então a ordem de instalação não importa. Se a mudança deixaria um
  pacote ativo sem funcionar, ela é recusada com o motivo ("X deixaria de funcionar").
- **O catálogo muda no lugar** (`substituirCatalogo`): o servidor, o processo MCP e o painel
  guardam a mesma referência e passam a ver a equipe nova sem ser recriados.
  - **O MCP por stdio** relê quando a revisão dos pacotes muda (o `meta.pacotes_rev`, conferido a
    cada 5 s).
  - **O painel** recebe os arquivos dos pacotes ativos (`/api/pacotes/conteudo`), valida com o
    mesmo núcleo e redesenha com o evento `pacotes`.
- **O banco ganha o formato 6** (D46), com as tabelas:
  - `pacotes`: id, tipo, versão ativa, estado, origem, caminho e chave;
  - `pacote_versoes`: com o hash e as permissões de cada uma;
  - `pacote_dependencias`;
  - `pacote_permissoes`: as aprovadas, com a data;
  - `eventos_pacote`: o que aconteceu, para a página e a auditoria.

  As credenciais não entram aqui.
- **Remover não apaga o trabalho.** Saem os arquivos extraídos e as permissões, nunca a pasta de
  desenvolvimento. O agente fica na equipe, com respostas e memória, e as tarefas, os resultados e
  o histórico ficam. A página do agente explica que o pacote saiu. Os nativos são protegidos (403).
- **Um pacote com defeito não derruba o hub:** fica "com problema", com o motivo, e o resto carrega.
- **A página Extensões** (Gestão → Extensões) tem:
  - instalar de um arquivo ou de uma pasta;
  - a tela de consentimento;
  - a lista com estado, permissões, dependências, quem depende, versões e eventos;
  - os botões ativar, desativar, recarregar, voltar e remover (com confirmação);
  - os nativos recolhidos.

  Na Equipe, os agentes instalados levam a etiqueta "extensão".

**Por quê.** É o que separa "o hub vem com 8 agentes" de "qualquer um faz um agente para o hub"
sem mexer no núcleo. O consentimento e a simulação mantêm a regra de sempre: nada muda o que a
equipe pode fazer sem a pessoa ver antes. A tool com código, em processo isolado, fica para a
Etapa 13.

**Testes.**
- **Servidor (7):**
  - o `.hubpkg` reproduzível e lido de volta;
  - arquivo mudado, a mais e a menos, caminho para fora, link simbólico, formato errado e bomba de
    zip recusados;
  - a assinatura que confere e a mexida;
  - o aceite: a skill de um `.hubpkg` e o agente de uma pasta entrando na equipe com
    consentimento;
  - a dependência que segura a desativação; atualizar e voltar; a mesma versão com outro
    conteúdo, e a mais antiga, recusadas;
  - recarregar pedindo só a permissão nova;
  - desativar e ativar; nativos protegidos;
  - remover mantendo a pasta e o agente com as respostas, e os eventos;
  - a equipe única (nome, capacidade, faixa de versão);
  - subir de novo (os pacotes voltam; o arquivo mexido fica de fora com o motivo, e quem depende
    dele também);
  - outro processo lendo o mesmo banco;
  - a chave de assinatura que não muda.
- **Núcleo (1):** `substituirCatalogo` no mesmo objeto.
- **Painel (2):** a equipe com os pacotes nas listas já importadas; o pacote que não fecha deixa
  os nativos.
- **No navegador**, num hub de teste, com um agente e uma skill criados fora do repositório:
  - a página vazia, com os nativos;
  - a skill de um `.hubpkg` gerado pelo `hubagentes empacotar` (sem permissão, sem assinatura);
  - o agente de uma pasta, com as permissões novas e as dependências;
  - o Vega na Equipe com a etiqueta e a página dele com a skill;
  - a skill que não se desativa;
  - desativar e ativar;
  - recarregar a pasta pedindo a permissão nova;
  - remover com a confirmação, e o Vega guardado;
  - o nativo recusado.

**Fica com o Gabriel:** instalar um pacote de verdade feito por outra pessoa, e decidir se o hub
vai mostrar um publicador "verificado" quando houver um catálogo (§8.11, junto com a D32).

## D79. Etapa 13: código em processo isolado (2026-12-08)

**Contexto.** A arquitetura v0.3 manda rodar o código de terceiros fora do processo do hub
(§8.6, §8.13), com limites de pastas, tempo e memória, rede negada quando possível, credencial só
a declarada e aprovada, e confiança explícita. O roteiro pede uma integração de exemplo feita fora
do repositório. A Etapa 12 já instala, versiona e pede consentimento; faltava rodar código.

**Decisão.**
- **O código é um servidor MCP por stdio, em Node.js** (`runtime.type: "node"`). O hub conversa
  com ele pelo mesmo cliente MCP da etapa 8. Python fica para quando fizer falta: ele não tem um
  modelo de permissões como o do Node, e prometer isolamento sem ter seria pior que não oferecer.
  `python` e `mcp` no `runtime` são recusados com o motivo.
- **A definição (`codigo.yaml`) declara tudo** e o hub só oferece o declarado: o arquivo
  principal, as ferramentas (nome, título, descrição e acesso: `ler`, `escrever` ou `enviar`), os
  limites (tempo por chamada, memória), a rede (nomes, com `*.` para subdomínios) e as credenciais
  (só em `integration`, cada uma numa variável que não pode ser do sistema nem do hub). O
  manifesto precisa pedir `code.run` e, conforme o uso, `network.web` e `credentials.use`.
  - **Os agentes veem o título e a descrição da definição,** os que a pessoa aprovou, não os do
    servidor (que poderiam mudar ou trazer instruções escondidas). Ferramentas do servidor fora
    da definição ficam de fora.
- **As barreiras (isolado.ts):**
  - **arquivos:** o modelo de permissões do Node (`--permission`): lê a pasta do pacote e a pasta
    de dados dele, escreve só nesta; sem `child_process`, workers e módulos nativos
    (`process.binding` também é negado). Sem esse modelo, o hub não roda o código e diz por quê.
    O Electron 45 do app desktop traz o Node 24, que tem o modelo;
  - **memória:** `--max-old-space-size`. Passou, o Node aborta e o hub explica pela saída;
  - **tempo:** por chamada. Passou, o processo é morto (SIGKILL) e a próxima chamada liga de novo;
  - **rede:** sem rede declarada, no Linux o processo nasce sem rede (`unshare -rn`, sondado uma
    vez). Em todo lugar, uma guarda carregada antes do código (`--import data:`) fecha TCP, TLS,
    `fetch`, UDP e DNS para o que não está na lista; os métodos trocados ficam somente leitura.
    A guarda é uma barreira do Node, não do sistema, e a tela diz qual das duas vale em cada
    pacote ("conferido dentro do processo" ou "o sistema corta");
  - **ambiente:** nada do hub. Só `HOME` e as pastas temporárias na pasta de dados do pacote,
    `HUBAGENTES_PACOTE`, `HUBAGENTES_REDE` e as credenciais que a pessoa deu;
  - **vida do processo:** liga quando um agente com acesso precisa das ferramentas e fecha depois
    de 5 minutos parado, quando o pacote muda (versão, pasta, definição ou credencial) e quando o
    hub fecha. Se o hub cair, a guarda faz o servidor sair quando a entrada fecha.
- **O que a pessoa decide:**
  - **confiança:** instalar ou ativar um pacote com código pede a caixa "Confio neste pacote"
    (409 com `confianca: true`, como as permissões). Vale para as versões seguintes, até remover;
  - **quem usa:** por padrão, os agentes que dependem do pacote (`dependencies.tools` ou
    `integrations`); no cartão, a pessoa marca quem mais. Cliques seguidos viram um evento só;
  - **credenciais:** digitadas no cartão; vão para o cofre (`pacote:<id>:<credencial>`), nunca
    para o banco, a API ou o registro. Remover o pacote apaga;
  - **cada uso:** `ler` roda sozinha; `escrever` e `enviar` perguntam sempre, com o que vai sair
    (sem "sempre"). As ferramentas entram no serviço "Outros servidores MCP": em manual, todas
    perguntam; bloqueado, nenhuma chega.
- **Para a IA,** a ferramenta é `ext__<pacote>_<hash>__<ferramenta>` (até 64 caracteres) e chega
  aos quatro adaptadores, inclusive o Codex e o Claude Code pelo Tool Gateway. Um pacote que não
  liga fica de fora da etapa, marcado no cartão ("Ao rodar: …").
- **Banco no formato 7:** a tabela `pacote_codigo` (confiança, quem usa, credenciais guardadas).
- **O exemplo** (`exemplos/aviso-webhook`) é um servidor MCP escrito à mão, sem nada do hub:
  "Enviar um aviso" (`enviar`) e "Ver o webhook" (`ler`), com a credencial do webhook.

**Alternativas descartadas.**
- **Rodar o código no processo do hub** (com `vm` ou similar): o `vm` do Node não é uma barreira
  de segurança.
- **Contêiner (Docker, Podman) ou sandbox do sistema (bwrap, sandbox-exec, AppContainer):** mais
  forte, mas exige programas que a pessoa não tem, e cada sistema seria um caminho diferente. Fica
  como evolução, com a mesma definição.
- **Confiar só nas permissões do manifesto:** o roteiro pede confiança explícita para código de
  terceiros. A caixa "Confio" é uma decisão a mais, de propósito.

**Limites conhecidos (ditos na tela e no hps.md).** Fora do Linux, ou com rede declarada, a rede é
contida pela guarda dentro do processo, não pelo sistema. CPU não tem cota (o tempo por chamada
segura o código preso). Na pasta de desenvolvimento, o código relido roda sem nova confiança: é o
modo de quem está criando o pacote.

**Testes.**
- **Servidor (16):**
  - o contrato: o exemplo aceito; credencial em tool, variável do sistema, nome repetido, arquivo
    que falta, runtime declarativo e python recusados;
  - num processo de verdade:
    - só o cargo escolhido recebe as ferramentas;
    - lê a própria pasta e escreve na dele; `/etc`, escrever no pacote e rodar programas negados;
    - o ambiente sem o segredo do hub, com a credencial dada;
    - o tempo estourado mata e religa;
    - a memória estourada é explicada;
    - sem rede, nada conecta; com rede, só o endereço da lista;
    - a ferramenta funciona sem ter sido listada (pacote reinstalado no meio da etapa);
    - sem o isolamento de arquivos, o código não roda;
  - no hub: o exame com o código, o 409 da confiança, a credencial no cofre e fora da API, quem
    usa (com um evento só), desativar e ativar sem nova confiança, remover apagando a credencial;
  - na etapa: enviar pergunta, mostra o texto e só manda depois do sim; negado, nada sai; ler
    roda sozinha, e a credencial não aparece no registro.
- **Contratos:** tool pede runtime node; fluxo ainda não se instala.
- **No navegador** (29 conferências), num hub de teste com o Ollama falso e um webhook local:
  - o exemplo de uma pasta, com o bloco do código e a caixa "Confio" que libera o botão;
  - os 8 agentes marcados em "Quem usa";
  - a credencial guardada no cofre, fora da página e da API;
  - um pedido "avise a equipe": o cartão de permissão mostra o texto, o webhook só recebe depois
    do Permitir, uma vez, e o uso fica no registro;
  - os eventos, desativar e ativar sem nova confiança, remover apagando a credencial e sem
    processo sobrando.

**Fica com o Gabriel:** usar o exemplo com um webhook de verdade (o do Slack, por exemplo), e
testar no Windows e no macOS, onde a rede fica só com a guarda dentro do processo.

## D80. Etapa 14: o SDK e a linha de comando para criar pacotes (2026-12-08)

**Contexto.** A arquitetura v0.3 pede um SDK (§8.8) com os contratos, um contexto limitado,
eventos, cancelamento, configuração e um simulador do hub, e um CLI (§8.9) para criar, validar,
testar e empacotar. O aceite do roteiro: alguém cria e testa uma extensão usando só o SDK e a
documentação. O `validar` (D77) e o `empacotar` (D78) já existiam no servidor; o código dos pacotes
rodava pelo `isolado.ts` do servidor (D79).

**Decisão.**
- **Um pacote novo no repositório, `@hubagentes/sdk` (`pacotes/sdk`):**
  - os contratos da HPS (re-exportados, os mesmos do hub);
  - `validarPastas` (o que o `validar` fazia no cli.ts);
  - os modelos prontos (`criarPacote`);
  - o simulador (`testarPacote`);
  - o `.hubpkg`, com a assinatura e uma chave nova (`gerarChave`);
  - o `isolado.ts` e o `hubpkg.ts`, que saíram do servidor.
- **O hub e o simulador rodam o código do mesmo jeito.** O `isolado.ts` mudou para o SDK. No lugar
  do cofre, ele recebe uma função `credencial(pacote, id)`: no hub, vem do cofre
  (`credencialDoCofre`); no teste, da linha de comando. O servidor depende do SDK, nunca o
  contrário. O SDK não depende do painel e não vê o banco, o cofre nem os arquivos do hub.
- **O ajudante de servidor MCP (`hubagentes-mcp.mjs`)** é um arquivo só, sem dependências. O
  `criar` copia para dentro de cada tool e integration, porque o código do pacote não tem
  `node_modules` nem pode ler fora da pasta dele.
  - Cuida do protocolo (initialize, tools/list, tools/call, ping, cancelamento) e confere a
    entrada pelo esquema antes de chamar.
  - Dá à ferramenta um contexto limitado: a pasta de dados, as credenciais declaradas, o sinal de
    cancelamento, o andamento e o log.
  - Transforma o retorno e os erros em resposta. O `ErroDaFerramenta` vai como está; os outros
    erros saem como "Falhou: …".
  - Manda o `console.log` para a saída de erro, porque a saída padrão é do protocolo.
  - Também sai como `@hubagentes/sdk/servidor`, com os tipos em `.d.mts`.
- **A linha de comando:**
  - `criar <agent|skill|tool|integration> <nome>`, com `--publicador`, `--nome-publicador` e
    `--personagem`. O publicador padrão é `dev.local`;
  - `testar <pasta> [outras]`, com `--credencial id=valor` e `--rede endereço`. Com
    `--credencial id`, sem valor, lê da variável do codigo.yaml (fica fora do histórico);
  - `chave [--saida chave.pem]`, uma chave Ed25519 sem precisar do openssl. Não sobrescreve, e o
    arquivo sai só para o dono (0600).
  - Na raiz, `npm run hubagentes -- <comando>` vale a partir da pasta onde a pessoa está.
- **Os modelos saem válidos,** sem avisos, e passam no `testar`:
  - o agente tem uma capacidade `extensao.<nome>`, `ler_arquivo` e `listar_pasta`;
  - a tool tem `contar_palavras` (ler) e `anotar` (escrever, na pasta de dados), com três casos;
  - a integração tem `consultar` (GET com o token da pessoa), a rede `api.exemplo.com`, a
    credencial `<NOME>_TOKEN` e dois casos que não usam a rede.
- **O simulador (`testar`):**
  - confere tudo como o `validar`;
  - **agente:** monta a equipe e mostra as instruções que a IA recebe;
  - **skill:** mostra o que o agente vê antes de carregar e o que o `usar_skill` devolve;
  - **tool e integração:** roda o código com as barreiras do hub, numa pasta de dados temporária.
    Confere cada ferramenta declarada e roda os casos de `testes/*.json`
    (`{ ferramenta, entrada, espera: { contem, nao_contem, erro } }`). Sai com 1 se algo falha,
    para servir num CI.
- **A queda do código diz o erro de verdade.** Antes, aparecia a linha de versão que o Node
  escreve no fim (vale para o hub também).
- **Python: pelo SDK oficial do MCP, como servidor de fora.** O hub ainda não roda Python de
  pacote, pelo motivo da D79: sem um modelo de permissões, não há as mesmas barreiras. Quem
  escreve em Python usa o SDK oficial (`pip install "mcp[cli]"`) e liga em **Ferramentas >
  Servidores MCP de fora**, como um programa seu, que pergunta a cada uso. Um SDK Python próprio
  só se fizer falta. A versão 2 do SDK oficial renomeou `FastMCP` para `MCPServer`, e a própria
  documentação diverge no caminho do import. Por isso o guia aponta o início rápido oficial, sem
  copiar o código.
- **O guia** é o [sdk.md](sdk.md): do zero ao pacote instalado, a escrita do código, os testes, a
  assinatura, o Python, a API do SDK e os problemas comuns. O hps.md aponta para ele.

**Alternativas descartadas.**
- **Publicar o SDK no npm agora:** vai junto com o catálogo remoto e a licença (D32). Por
  enquanto, o SDK vem com o repositório.
- **Exigir o `@modelcontextprotocol/sdk` no código do pacote:** precisaria de `node_modules` ou de
  um empacotador em todo pacote. O ajudante sem dependências resolve o caso comum, e quem quiser
  o SDK oficial junta tudo num arquivo só.
- **Um simulador separado do hub:** testaria outra coisa. O simulador usa o mesmo `isolado.ts`.

**Ficou para depois.** O "Testar conexão" das integrações no painel (§8.9); o catálogo remoto e a
distribuição; Python como pacote, quando houver isolamento para ele.

**Testes.**
- **SDK (15):**
  - os quatro modelos válidos com a equipe nativa, sem avisos;
  - nome, publicador reservado, pasta cheia e personagem repetido recusados;
  - o simulador:
    - a tool com os três casos;
    - o caso que falha, a ferramenta que falta e o código que não liga;
    - ler fora da pasta e passar do tempo, barrados no teste também;
    - a integração sem credencial, com credencial mas fora da rede, liberada só no teste (o
      serviço recebe o token), e a credencial não declarada;
    - o agente com a skill de fora e as instruções;
    - a skill e quem usa;
    - o pacote inválido sem lançar;
  - a chave nova assinando e o hub conferindo a mesma impressão;
  - o ajudante:
    - o protocolo e a versão negociada;
    - a entrada conferida;
    - o retorno e os erros;
    - o andamento e o cancelamento sem resposta;
    - os nomes de ferramenta.
- **Servidor (2), o aceite pela linha de comando:**
  - criar a integração, trocar o endereço, validar, testar com a credencial pela variável;
  - um caso errado sai com 1;
  - a chave e o `.hubpkg` assinado;
  - no hub: o exame com a assinatura e o código, instalar com a confiança, a credencial no cofre,
    quem usa;
  - o agente chama, e o serviço recebe o token do cofre;
  - a ajuda e os erros dos comandos.
- As Etapas 12 e 13 continuam passando com o `isolado.ts` e o `hubpkg.ts` no SDK.

**Fica com o Gabriel:**
- criar uma extensão de verdade seguindo só o sdk.md, que é o aceite com uma pessoa;
- testar no Windows (o `npm run hubagentes`, a chave e o `testar`);
- decidir quando publicar o SDK no npm, junto com a licença.

## D81. Etapa 20: o login OAuth dos servidores MCP do Notion e do Slack (2026-12-09)

**Contexto.** O último item aberto da Etapa 20: "Notion e Slack já entram como servidor MCP; falta
o login OAuth do MCP para os servidores oficiais deles". O hub já ligava servidores MCP por
endereço (etapa 8), mas sem login. Um servidor que respondia 401 ficava "fora do ar". Os dois
oficiais pedem login:
- **o Notion** (`https://mcp.notion.com/mcp`) aceita o registro automático do cliente. A pessoa só
  entra e permite;
- **o Slack** (`https://mcp.slack.com/mcp`) não aceita registro automático. Ele pede um app da
  própria pessoa: um app interno do workspace, com o uso do MCP aprovado pelo administrador. A
  documentação do Slack aceita volta em `http://localhost` só para apps com o PKCE ligado.

**Decisão.**
- **O fluxo é o do SDK oficial do MCP (`auth`).** O hub não reimplementa a parte de OAuth. Um
  provedor nosso (`mcp-oauth.ts`) diz onde guardar cada coisa. O SDK cuida de:
  - a descoberta pelo próprio servidor (RFC 9728 e RFC 8414);
  - o registro automático (RFC 7591), quando há;
  - o PKCE S256 e o `resource` (RFC 8707);
  - a escolha das permissões pedidas, pelo que o servidor anuncia.
- **O hub confere o resto:**
  - o `state` é de uso único e vale 10 minutos;
  - na volta, o `iss` precisa ser o emissor descoberto (RFC 9207). Se não for, o hub recusa;
  - o hub nunca abre o navegador sozinho. Se o login acaba no meio de uma etapa, o servidor passa
    a "pede login" e a ferramenta explica como entrar de novo.
- **A volta vem para o próprio hub:** `http://localhost:<porta>/oauth/mcp`, a porta fixa do app
  (4321). É "localhost", e não 127.0.0.1, porque é o endereço que o Slack aceita.
- **Tudo fica no cofre do sistema,** nunca na configuração nem na API:
  - `mcp:<servidor>:acesso` (o token de acesso);
  - `mcp:<servidor>:renovar` (o refresh token);
  - `mcp:<servidor>:cliente` (o cliente registrado, ou o app da pessoa).
  
  A API só diz se o servidor pede login e se o app da pessoa está guardado. Essas entradas não
  aparecem como "IA conectada".
- **A renovação acontece antes de vencer,** quando faltam menos de 2 minutos, antes de conectar e
  antes de cada uso. É uma renovação por vez por servidor: com rotação, reusar um refresh token
  antigo derruba o login. Se o serviço recusar a renovação (`invalid_grant`), os tokens saem e o
  servidor volta a pedir login. O cliente registrado fica.
- **O app da pessoa não some sozinho.** O SDK apaga o cliente quando o serviço diz que ele não
  vale (`invalid_client`). Para o cliente registrado pelo hub, tudo bem: ele se registra de novo.
  O Client ID da pessoa fica guardado, e a mensagem do serviço aparece para ela conferir no app.
- **O servidor é marcado `oauth` sozinho.** Um endereço que responde 401 fica cadastrado com
  `oauth: true`, e o hub pede login. O primeiro contato vai sem login, para não registrar cliente
  à toa. Os servidores prontos já entram marcados.
- **Os limites de ferramentas subiram:** 30 por servidor e 60 no total. Antes eram 20 no total,
  pouco para o Notion e o Slack juntos.
- **No painel (Ferramentas › Servidores MCP de fora):**
  - "Ligar com um clique" mostra **Notion** e **Slack**;
  - o Notion abre o login direto;
  - o Slack abre um quadro: o endereço de volta para cadastrar no app, "ligue o PKCE", o Client
    ID e o Client Secret (este, opcional);
  - cada servidor mostra "pede login" com **Entrar**, ou **Sair da conta**;
  - o painel abre o login no navegador e espera a volta, conferindo a cada 2 segundos por até 5
    minutos. Há um link para o caso de o navegador barrar a janela.
- **Na página Conexões,** o diagnóstico diz "pede login" e aponta onde entrar. O "Testar" diz o
  mesmo.
- **As rotas:**
  - `POST /api/mcp/adicionar`: aceita `oauth`, `cliente_id` e `cliente_segredo`, e devolve
    `entrar` com a URL do login;
  - `POST /api/mcp/entrar`, `/sair` e `/cliente`;
  - `GET /oauth/mcp`: a volta do login;
  - as ações só aceitam POST.

**Alternativas descartadas.**
- **Pedir que a pessoa cole um token:** o Notion e o Slack não dão um token de MCP para colar, e
  o token venceria sem renovação.
- **Um app do Slack do próprio hubagentes:** exigiria publicar no diretório do Slack (apps não
  listados não usam o MCP) e um servidor nosso para guardar o segredo. Isso fere o "local-first"
  (o mesmo motivo do Google na D63).
- **Implementar o OAuth à mão,** como no Google (D45): o SDK do MCP já faz a descoberta, o
  registro e a renovação, e acompanha a especificação.
- **127.0.0.1 na volta:** é o que a RFC 8252 recomenda, mas o Slack documenta `localhost`.

**Testes (5).** Um servidor OAuth e MCP de mentira em 127.0.0.1. Ele tem os metadados, o
registro, um /authorize que volta com o código, um /token que confere o PKCE e troca o refresh
token a cada renovação, e um /mcp que exige o token. Os testes cobrem:
- **o registro automático:**
  - sem login, o 401 marca `oauth`, e nada é registrado ainda;
  - a URL leva o S256, o `resource`, o `scope` e o `state`;
  - o `state` errado ou repetido é recusado;
  - o hub usa o token;
  - os tokens ficam no cofre e fora da configuração;
  - remover o servidor apaga tudo;
- **a renovação:**
  - três pedidos juntos fazem uma renovação só;
  - o refresh token novo é o usado;
  - um refresh revogado faz o servidor pedir login de novo, e o cliente registrado fica;
- **o app da pessoa:**
  - sem ele, o hub explica;
  - com ele, o segredo vai na troca;
  - sair da conta mantém o app;
- **o `iss` de outro servidor** é recusado, e o hub nem troca o código;
- **pelo hub:**
  - as rotas e o 405;
  - a volta em `/oauth/mcp` liga o servidor, e a mesma volta de novo não vale;
  - o "Login cancelado";
  - Conexões mostra "pede login" e depois "conectada";
  - nenhum token ou segredo aparece na API.

Também conferido num navegador sem janela, num hub de teste: o cartão, o quadro do Slack com o
endereço de volta, e Conexões.

**Fica com o Gabriel:**
- entrar no Notion de verdade (o registro automático e o login pela conta dele);
- o Slack de verdade:
  - criar o app interno e ligar o PKCE;
  - cadastrar `http://localhost:4321/oauth/mcp`;
  - pedir a aprovação do MCP ao administrador do workspace;
  - conferir se o Slack aceita o app só com o Client ID (PKCE) ou se pede o Client Secret;
  - conferir se precisa marcar os escopos de usuário no app.

## D82. A v0.5: o hub sem agentes, coordenando as IAs (2026-12-09)

**Contexto.** O Gabriel achou que o processo dos agentes pede configuração demais e limita as IAs.
O código confirma a segunda parte: o Claude Code roda sem as ferramentas próprias
(`--tools ""`), e o Antigravity, com as embutidas desligadas. Ele trouxe dois documentos feitos com
o GPT:
- "Redirecionamento Arquitetural: de Agentes Especializados para Processos Orquestrados";
- "HUD — Process Persistence & Continuity Protocol v0.2".

A avaliação crítica deles está em [plano-v0.5.md](plano-v0.5.md): uns 70% do primeiro já existem no
hub com outro nome, e o segundo propõe uma reescrita (Rust e Tauri) e uma estrutura (histórico de
eventos completo, checkpoints do raciocínio da IA, trocas no meio de uma parte) que não pagam o
custo.

**Decisão do Gabriel.**
- **Os agentes saem:** personagens, cargos, equipe, "@Agente" e a página do agente.
- **O hub coordena as IAs:**
  - entende o pedido;
  - divide o trabalho em partes, quando precisa, e escolhe a IA de cada parte;
  - conecta o que falta;
  - agenda, acompanha e entrega.
- **A ferramenta própria da IA vem primeiro.** O hub entrega o que ela não tem, e resolve a conexão,
  a autorização ou a ferramenta que falta, ou criamos a solução.
- **O público é a pessoa de escritório:** simples na frente, processos complexos por baixo. O
  exemplo que guia o plano é a planilha de vendas → gráficos → apresentação em PDF, toda segunda.

**Seguindo as recomendações (dá para mudar).**
- A base fica TypeScript, Electron e SQLite (como na v0.4).
- O arquivo de contexto do processo fica na pasta do processo, e não na pasta do projeto.
- O hub pede aprovação só quando há risco: envio para fora, custo, apagar, conta nova, rotina.

**Consequências.**
- As Etapas 32 a 40 no [roteiro.md](roteiro.md), com a ordem e o "pronto quando" de cada uma no
  plano.
- Em aberto:
  - o Google para quem não é técnico (um cliente do hub verificado, ou o cliente da própria pessoa);
  - gatilhos além do horário;
  - os nomes "Tarefa" e "Rotina" e o nome do app;
  - a ordem das etapas.

## D83. A v0.5: a ordem, as IAs principais, o nome HUD de Criação e "Tarefas" (2026-12-09)

**Contexto.** As respostas do Gabriel às questões em aberto do D82, no mesmo dia.

**Decisão.**
- **Toda a implementação primeiro,** da Etapa 32 à 40. Depois vêm as ferramentas e as conexões, a
  começar pelo Google.
- **As IAs principais são o Codex, o Claude Code e o Antigravity,** pela facilidade de instalar e
  conectar. Elas aparecem primeiro no primeiro uso e na escolha automática. O Claude pela API e o
  Ollama continuam como alternativas.
- **O nome que a pessoa vê passa a ser HUD de Criação.**
  - O nome técnico fica por enquanto: o `appId`, o `productName` e o executável do instalador, a
    pasta de dados, as variáveis `HUBAGENTES_*`, a linha de comando e os pacotes `@hubagentes/*`.
  - Trocar o nome técnico quebraria a atualização de quem já instalou e separaria os dados. Isso
    fica para uma migração planejada, se ele quiser.
- **O termo continua sendo Tarefas** (no espírito do Getting Things Done). A tarefa que repete é
  agendada ou tem um gatilho. A Etapa 38 junta a tarefa agendada e as Operações (D60) numa só:
  "tarefas que começam sozinhas".
- **Correções no plano** (achadas ao reler as decisões antigas):
  - os gatilhos de arquivo, commit, outra tarefa e limite já existem (D60). Faltam só o e-mail
    novo e o webhook;
  - o contexto do projeto já existe na pasta `.hubagentes/` (D55, D56). A v0.5 completa o contexto
    das tarefas sem projeto e não escreve `AGENTS.md` nem `CLAUDE.md` na pasta da pessoa;
  - o "Registro da etapa" e a marca do e-mail já enviado na retomada já existem (D57).
- **O Hermes Agent** (Nous Research) entra como comparação no plano (§9). Vale trazer a entrega
  do resultado onde a pessoa está e as skills que vêm do uso. Não vale trazer um agente próprio.

## D84. Etapa 32: o hub sem agentes, na prática (2026-12-13)

**Contexto.** A Etapa 32 do plano da v0.5 (D82, D83): tirar os agentes do código, da tela e dos
documentos sem quebrar as tarefas de antes. Estas são as escolhas feitas na implementação, para
o Gabriel conferir.

**Decisão.**
- **Os dados de antes migram sozinhos,** com a cópia de segurança do banco antes (D46):
  - cada bloco de agente vira uma parte. A receita é o cargo do agente, as instruções do bloco
    ficam, e a IA que a pessoa tinha escolhido para o agente vai para a parte;
  - os ajustes de cada agente vão para as Preferências: o primeiro tom escolhido, todas as regras
    (sem repetir; um "nunca" de um agente passa a valer para tudo) e as respostas, por tipo de
    trabalho (a primeira resposta de cada pergunta vale);
  - a autonomia de um agente vai para as tarefas em que ele trabalhava (a mais cuidadosa, se
    eram vários);
  - nada some das conversas: os eventos de cada agente passam a ter a receita dele como autor;
  - `politica.agentes_por_tarefa` vira `partes_por_tarefa`. O valor `"equipe"` de `escolha_ia`
    fica nos dados (quer dizer "sempre a IA principal").
- **Os nomes na tela:**
  - cada parte aparece pelo título. Sem título, pela primeira frase das instruções; sem
    instruções, pelo tipo de trabalho: Geral, Pesquisa, Dados e planilhas, Código, Conteúdo,
    Planejamento, Revisão ou Diagnóstico técnico. Uma receita de fora da lista usa o nome dela;
  - as páginas ficam IAs (rota `motores`) e Preferências (rota `caderno`), e a aba do painel da
    tarefa passa a ser Partes;
  - as frases ao vivo dizem a parte entre aspas: `Trabalhando em "Separar e resumir os e-mails"
    com Gemini`, `"Rascunhar as respostas" parou: ...`.
- **Saem:** a página Equipe, a página do agente, os personagens (os desenhos e as animações), o
  "@Agente" no campo da conversa, o pedido para um agente só e o "mude o plano" pelos nomes dos
  agentes. O "mude o plano: ..." continua, com a IA refazendo o plano.
- **As skills instaladas valem para todas as partes.** Antes, a pessoa ligava agente por agente.
  As receitas nativas continuam pedindo as skills delas.
- **Pacotes de agente não se instalam.** O hub e o SDK avisam e explicam como transformar o que o
  agente sabia numa skill ou numa ferramenta. O `hubagentes criar agent` saiu. O tipo `agent`
  continua no formato só para as receitas internas.
- **O nome HUD de Criação** aparece no painel, nas páginas do login do Google, nas mensagens do
  hub, no título da janela e na bandeja do app desktop. O `productName` do instalador fica
  `hubagentes`: trocar mudaria a pasta de dados do app e o nome dos instaladores (D83).
- **Nos termos do beta e na política de privacidade,** só as frases sobre agentes mudaram. O nome
  do produto nesses textos publicados fica para o Gabriel decidir.
- **Uma correção que os testes acharam:** abrir uma planta no canvas usava o mesmo objeto de
  posição da planta original. Agora a posição e os dados do bloco são copiados.

**Por quê.** O "pronto quando" da etapa: as tarefas de antes rodam igual e nenhuma tela fala de
agente. A migração no JSON cru (antes de validar) serve para os três caminhos: o banco do hub, o
que ficou no navegador e um arquivo importado.

## D85. Etapa 33: a rede de segurança (2026-12-13)

**Contexto.** A Etapa 33 do plano da v0.5: o "pronto quando" é "uma parte que estraga um arquivo
se desfaz com um clique" e "um e-mail não sai duas vezes, nem com 'Tentar de novo'". Estas são as
escolhas feitas na implementação.

**Decisão.**
- **A cópia das pastas é um repositório Git "sombra" por pasta,** dentro da pasta de dados do hub
  (`copias/<hash>.git`), com a pasta da pessoa como área de trabalho:
  - nada é escrito na pasta da pessoa nem no Git dela, se ela tiver um. O hub usa só os comandos
    internos do Git (`write-tree`, `commit-tree`), que não rodam hooks e não assinam;
  - os bytes ficam exatos: o repositório sombra desliga fim de linha, filtros e LFS;
  - ficam de fora o que o `.gitignore` da pasta ignora, `node_modules` e afins, arquivos acima de
    10 MB e repositórios dentro da pasta. Pasta com mais de 20 mil arquivos, ou que demora mais de
    um minuto: sem cópia, e a conversa diz por quê ("O que esta parte mudar ali não terá o
    Desfazer");
  - cada pasta guarda as últimas 200 cópias, e o Git apaga o que ficou sem uso.
- **Quais pastas:** as autorizadas para escrita (ou código) quando a parte recebe uma ferramenta
  que escreve (salvar, editar código, terminal, Git), mais a pasta de trabalho do Codex. Uma pasta
  dentro de outra entra uma vez só. Com os arquivos bloqueados na tarefa, nenhuma.
- **Depois da parte** (com qualquer resultado: entregue, falhou ou parada), o hub compara e, se algo
  mudou, a conversa ganha uma nota na linha da parte, com a lista (as primeiras 50 mudanças) e o
  "Desfazer". Com a linha fechada, aparece "N arquivos mudaram".
- **O "Desfazer" volta só o que ainda está como a parte deixou.** O que mudou depois (a pessoa
  editou, outra parte mexeu) fica, e a nota diz quais e por quê. O arquivo criado pela parte sai, e
  as pastas que ficaram vazias também. Só nas pastas ainda autorizadas. Um clique, uma vez: o
  segundo responde que já foi desfeito.
- **Os envios ganham uma chave:** a execução, o tipo, os destinatários (sem ordem e sem maiúsculas)
  e o assunto. O estado fica no banco (`envios`): enviando, enviado, incerto ou falhou.
  - **Enviado:** não sai de novo na mesma execução. Vale para o "Tentar de novo", a troca de IA, a
    IA que reescreve o texto, as outras partes e o hub reiniciado. A IA recebe "já saiu" e segue, e
    a pergunta de permissão nem aparece. O aviso de "disse que enviou e não enviou" (D36) entende
    que o envio de antes conta.
  - **Incerto:** a conexão caiu depois de a mensagem começar a sair (no SMTP, depois do envelope;
    na API do Gmail, sem resposta ou erro 5xx; no Gmail conectado por MCP, sem resposta), ou o hub
    fechou no meio do envio. O hub não tenta sozinho: a pergunta mostra a mensagem com "Enviar de
    novo" e "Já saiu, não enviar", no lugar da aprovação de sempre.
  - **Falhou** antes de sair (senha, destinatário recusado, servidor fora do ar): pode tentar de
    novo.
  - **Numa execução nova** (o agendamento da semana seguinte, outro pedido), a chave é outra.
- **O "Enviar agora" do resultado usa a mesma chave.** Se o e-mail já saiu (pelo botão ou pela IA),
  responde "já saiu às HH:MM". Na dúvida, mostra os mesmos dois botões. O "Enviar de novo…" depois
  de enviado é a pessoa pedindo, então força.
- **O envio pelo Gmail conectado (MCP)** usa a mesma chave que o `enviar_email` quando é
  `send_message`: o mesmo e-mail pelos dois caminhos sai uma vez.

**Por quê.** Uma cópia feita pelo Git cuida de arquivos grandes, binários e muitos arquivos sem
reinventar nada, e o repositório sombra mantém a pasta da pessoa intocada. A chave do envio não usa
o texto porque a IA reescreve a mensagem a cada tentativa; destinatários e assunto bastam para dizer
"é o mesmo e-mail". Na dúvida, perguntar é melhor que adivinhar: um e-mail repetido para um cliente
custa mais que um clique.

**Limites conhecidos.**
- Sem o Git instalado, não há cópia (a conversa avisa). No Windows, o instalador ainda não traz o
  Git.
- Duas partes em paralelo na mesma pasta: cada uma vê também o que a outra mudou no mesmo intervalo.
- Um link simbólico que a parte mudou não volta com o "Desfazer": fica como está, e a nota diz.
- O estado "incerto" do SMTP depende do erro que o servidor devolve: uma queda antes do envelope
  conta como "falhou" (pode tentar de novo), e depois dele, como "incerto".

## D86. Etapa 34: cada IA com as ferramentas dela (2026-12-13)

**Contexto.** A Etapa 34 do plano da v0.5 (§5.2): a ferramenta própria da IA primeiro, a do hub
para o que falta. O "pronto quando" é "o Claude Code edita e roda comandos na pasta da parte, e
cada pedido de permissão aparece no cartão". Estas são as escolhas feitas na implementação.

**Decisão.**
- **A tabela (§5.2) fica no núcleo** (`FERRAMENTAS_PROPRIAS`), com o que o hub de fato liga:
  - Claude Code: arquivos, comandos e web;
  - Codex: arquivos e comandos;
  - Antigravity, Claude pela API e as IAs de chat: nenhuma.
  
  O Antigravity tem as dele, mas segue com as do hub até conferirmos as políticas do SDK. A tabela
  entra:
  - na descrição da IA ("ferramentas próprias: arquivos e comandos");
  - na escolha: numa etapa de código, quem edita e roda comandos sozinho ganha um ponto, e o motivo
    diz isso;
  - nas instruções do Claude Code: uma seção "Ferramentas nesta etapa" diz o que é dele e o que é
    do hub.
- **O Claude Code com as próprias.** Quando a parte tem ferramentas de arquivo, terminal ou web, o
  hub liga as equivalentes dele:
  - `Read`, `Glob` e `Grep` sempre; `Edit`, `MultiEdit`, `Write` e `NotebookEdit` só se a parte
    salva ou edita;
  - `Bash` se a parte tem terminal;
  - `WebFetch` e `WebSearch` se a parte pesquisa.
  
  Arquivos e comandos só valem com uma pasta liberada. A pasta da parte é a de trabalho (a de
  código, ou a primeira); as outras liberadas entram com `--add-dir`. As do hub que fazem o mesmo
  não vão para a etapa.
- **Todo pedido de permissão vai para o hub.** O hub usa:
  - `--permission-mode default` e `--permission-prompt-tool` (uma ferramenta interna do Tool
    Gateway);
  - `--settings` com uma regra "ask" para cada ferramenta própria, porque sozinho o Claude Code lê
    nas pastas de trabalho e roda comandos só de leitura sem perguntar;
  - `--restricted` a partir da 2.1.248, que ignora as configurações da pessoa mas mantém o
    `--settings`.
  
  O hub decide como nas ferramentas dele:
  - o modo do serviço na tarefa (bloqueado nega);
  - o motor de permissões da pasta (fora das pastas pergunta, `.env` pergunta, pasta protegida
    nega);
  - uma lista de comandos que sempre perguntam, com o comando à vista e sem "sempre permitir":
    commit, push, reset e outros que mexem no histórico do Git, `rm -r`/`rm -f`, `sudo`, publicar
    um pacote ou PR, e `curl | sh`.
  
  Um comando com `git` segue o modo do serviço Git. Quando o hub pergunta, o pedido aparece no
  cartão (o trecho que muda ou o comando nos detalhes), e a resposta volta ao Claude Code.
- **Um serviço em manual fica com as ferramentas do hub.** No manual, cada uso espera a pessoa, e o
  hub não depende de o Claude Code seguir a regra "ask" para isso.
- **Cada uso vira um cartão** igual ao da ferramenta equivalente do hub: "Leu README.md", "Editou
  README.md" com o diff, "Rodou `npm test`" com a saída. O campo "Ferramenta" do cartão diz qual
  foi (por exemplo, "Editar código · Edit (da própria IA)").
- **O Codex continua com as ferramentas de arquivo do hub** além das dele: a caixa de areia dele vale
  só para a pasta da parte, e as do hub alcançam as outras pastas liberadas (D50).
- **As conexões são do hub, para todas as IAs** (e-mail, Google, Notion, Slack, o projeto, as
  extensões), pelo Tool Gateway no Claude Code e pelas ferramentas do hub nas outras.

**Por quê.** As ferramentas do Claude Code foram feitas para ele e trabalham melhor nele do que as
do hub. Mandar cada pedido ao hub mantém uma regra só para todas as IAs, e a conversa continua
mostrando tudo o que foi feito.

**Limites conhecidos.**
- Os nomes dos campos do pedido à ferramenta de permissão não estão na parte da documentação que
  lemos. O hub aceita `tool_name` ou `toolName`, e `input` ou `tool_input`, e responde `allow` com a
  entrada ou `deny` com o motivo. Falta um teste com o Claude Code de verdade, que só se faz com a
  conta da pessoa.
- Comandos encadeados (`npm test && git push`) são decididos pelo comando inteiro: se algum pedaço
  está na lista dos que sempre perguntam, pergunta.
- O `Bash` roda na pasta da parte. Um comando pode mexer fora dela (o hub não lê o que o comando
  faz por dentro), mas só depois de a pasta e o comando passarem pelas regras acima.


## D87. Etapa 35: ferramentas de escritório do hub (2026-12-13)

**Contexto.** A Etapa 35 do plano da v0.5 traz as ferramentas de escritório que o hub dá a qualquer
IA: gráfico, relatório e apresentação em PDF, e a planilha lida a cada execução. O "pronto quando"
é "qualquer IA, até a do Ollama, monta o PDF do exemplo com os números conferidos". Estas são as
escolhas feitas na implementação.

**Decisão.**
- **Uma ferramenta nova, `fazer_grafico`** (barras, linhas ou pizza). Os números vêm:
  - de uma consulta SQL numa planilha (`caminho` e `sql`, como no `consultar_dados`);
  - ou de uma tabela em Markdown pronta.
  
  O hub calcula, desenha e guarda. A IA só escolhe o tipo, o título e a consulta, então até um
  modelo pequeno acerta os números.
- **O gráfico é um SVG feito pelo núcleo**, sem biblioteca e sem rede, sempre igual para os mesmos
  dados:
  - 960 × 540, fundo branco, título, `<title>` e `<desc>` com os números (para leitor de tela);
  - as cores da paleta categórica de referência, sempre na mesma ordem;
  - os números em pt-BR. O eixo passa a "mil" e "mi" a partir de 10 mil;
  - legenda com 2 séries ou mais. Valores escritos sobre as barras só com uma série e até 16 barras.
  
  Limites: 8 séries, 40 barras, 240 pontos na linha. A pizza mostra até 6 fatias, e o resto vira
  "Outros".
- **A pasta Resultados da tarefa.** O gráfico vai para `Resultados/graficos/<data>-<título>.svg`,
  dentro da pasta da tarefa na pasta dos resultados. O `salvar_arquivo` também aceita
  `Resultados/...`, e lá:
  - não pede permissão (a pasta é do hub);
  - nunca sobrescreve: um nome repetido vira "x (2).pdf";
  - recusa caminho que sai da pasta com "..".
- **Relatório e apresentação em PDF com os gráficos.** A IA escreve a linha
  `![título](Resultados/graficos/....svg)` no texto, e o PDF põe o gráfico no lugar. Só entram os
  `.svg` da pasta Resultados da tarefa que começam com `<svg`: o PDF não abre outros arquivos do
  computador. Com `formato: "apresentacao"`, o PDF sai em A4 deitado, um slide por `---` (ou por
  título, se não houver `---`).
- **O resultado do gráfico, para a IA**, traz a linha pronta para o PDF e a tabela com os números.
  Assim a IA cita os números certos no texto, sem recalcular.
- **A planilha é lida de novo a cada uso**: do computador (com a permissão da pasta) ou do Google
  Drive. Do Drive, entra o link (Planilhas, Documentos ou Drive) ou `drive:<id>`. O hub lê pela
  ferramenta `read_file_content` do servidor oficial do Google (D63/D64), pelo mesmo caminho das
  outras ferramentas do Google: modo do serviço, aprovação e cartão. O texto que volta é lido como
  CSV. Sem o Google conectado, a mensagem diz como conectar.
- **No HUD**, o cartão do gráfico abre o SVG no visualizador como imagem (num `<img>`, que não roda
  nada do arquivo). O botão "PDF" do resultado e o PDF anexado ao e-mail também levam os gráficos da
  pasta Resultados da tarefa.
- **O analista de dados** (pacote nativo) ganha o `fazer_grafico`.

**Por quê.** O hub faz a conta e o desenho, e a IA só escolhe. Assim o resultado não depende do
tamanho do modelo, e os números do PDF batem com a planilha. O teste do "pronto quando" roda com o
Ollama pela API de chat (com respostas de mentira): consulta, dois gráficos e o PDF de apresentação,
conferindo as somas por semana e por categoria contra uma conta feita fora do hub.

**Limites conhecidos.**
- O formato do texto que o `read_file_content` do Google devolve para uma planilha não foi
  conferido com uma conta de verdade. O hub aceita texto puro ou um JSON com o conteúdo num campo
  (fica o texto mais longo). Falta o teste com a conta da pessoa.
- O Google Planilhas nativo (ler e escrever células) fica para a Etapa 36 (§8 do plano).
- O PDF sai só no app do HUD de Criação (ele imprime com o Chromium). Fora do app, o
  `salvar_arquivo` em `.pdf` sugere o `.docx`.
- O `.docx` ainda não leva o gráfico: fica o nome dele e o caminho do `.svg`, em itálico.

## D88. Etapa 36: o que falta, resolvido no plano (2026-12-13)

**Contexto.** A Etapa 36 do plano da v0.5 (§5.3): antes de mostrar o plano, o hub confere cada
necessidade do pedido. O "pronto quando" é "pedir algo que usa uma conta não conectada leva ao botão
certo, sem sair do plano". Estas são as escolhas feitas na implementação.

**Decisão.**
- **A conferência fica no núcleo** (`conferirNecessidades`). Ela lê as palavras do pedido e as
  etapas do plano, sem IA, então o mesmo pedido dá sempre o mesmo resultado, e ele aparece junto com
  o plano simples, na hora. O texto dos arquivos anexados não conta: só o que a pessoa escreveu.
- **Cada necessidade segue a ordem do §5.3:**
  1. uma IA conectada faz sozinha: pesquisar na web (o Claude Code) e mexer no código (o Claude
     Code ou o Codex), pela tabela da D86;
  2. o hub tem a ferramenta: a busca na web sem conta, a planilha, o gráfico e o PDF (D87), e as
     ferramentas de código numa pasta liberada;
  3. a conexão existe, mas falta ligar: o e-mail (para enviar), o Google (Gmail, Agenda e Drive, num
     botão só), o Notion, o Slack e um servidor MCP de fora que pede login;
  4. não existe: o plano diz o que falta e o caminho.
- **O que conta como "não existe":** WhatsApp, Telegram, Teams, Discord, as redes sociais, Trello,
  Jira, Asana e outros sistemas comuns de escritório. O caminho é uma extensão (página Extensões) ou
  um servidor MCP de fora. Se já há um servidor MCP ou uma extensão com o nome do serviço, o hub usa
  (ou oferece entrar, se o servidor pede login).
  - Nas mensagens e nas redes, só conta quando o pedido mexe no serviço ("mande no WhatsApp",
    "publique no Instagram"). Escrever um texto para ele não conta ("um post para o Instagram").
  - Nos sistemas, qualquer menção conta (um card no Trello só existe no Trello).
- **Escrever no Google Planilhas fica para depois** (§8). O plano diz isso e o caminho de hoje: o
  hub lê a planilha pelo link e salva o resultado em `.xlsx` nos Resultados. O PDF fora do app
  também aparece como falta, com o caminho (abrir pelo app ou pedir em `.docx`).
- **Na tela,** o cartão do plano ("Entendi assim" ou "Vou dividir assim") ganha "O que precisa":
  - uma linha por conexão a ligar, com o que muda sem ela ("o e-mail fica pronto como rascunho") e o
    botão "Conectar o e-mail", "Conectar o Google", "Conectar o Notion" ou "Conectar o Slack";
  - o botão abre ali mesmo o formulário da conexão: o mesmo do e-mail, os três passos do Google, o
    login do Notion, o app do Slack. Ao conectar, a linha passa para "Pronto", e o plano continua
    onde estava;
  - uma linha por falta, com o caminho;
  - uma linha "Pronto" com o que já está resolvido e quem faz.
  
  Dá para começar sem resolver: cada linha diz o que acontece.
- **A conferência só aparece com o hub ligado**, que é quem conecta e sabe o que está conectado (o
  `/api/conexoes` da Etapa 20 e o `/api/pdf`).
- **O plano saiu do `<form>` do pedido** no Início, porque agora pode trazer o formulário de uma
  conexão. O layout não muda (o formulário usa `display: contents`).

**Por quê.** A pessoa descobre o que falta antes de começar, e resolve sem sair do plano. Sem isso,
ela só descobria no meio da execução, quando a IA tentava usar a conta.

**Limites conhecidos.**
- A conferência é pelas palavras. Um pedido que usa um serviço sem dizer o nome dele ("mande para o
  grupo da diretoria") não aparece, e um nome citado de passagem pode aparecer sem precisar.
- O Google conectado aqui é o dos servidores oficiais (D64). O "Entrar com o Google" para enviar
  e-mail continua desligado (D67): enviar usa a conta de e-mail (senha de app).
- Uma IA criar a extensão que falta pelo SDK (§6) fica para depois.

## D89. Etapa 37: o planejador novo e a tela simples (2026-12-13)

**Contexto.** A Etapa 37 do plano da v0.5 (§3 e §4). O "pronto quando" é "o pedido do exemplo vira o
plano do §3 com no máximo três perguntas". Um detalhe pesou nas escolhas: com o Claude Code, o Codex
ou o Antigravity (as IAs principais), o plano já saía pelas palavras do pedido, sem IA, porque essas
IAs não conversam no formato de chat. Então o plano sem IA precisa ser bom sozinho.

**Decisão: o planejador.**
- **O molde do relatório de dados** (`roteiroDeRelatorio`). Uma planilha que vira gráficos, um
  relatório ou uma apresentação monta sempre os passos do §3:
  1. ler a planilha (com o nome e onde está: no computador, no Google Drive, anexada);
  2. calcular os totais do período e comparar com o anterior (semana, mês ou dia, pelo pedido);
  3. fazer os gráficos;
  4. escrever os insights, se o pedido fala neles;
  5. montar a apresentação ou o relatório em PDF e guardar em Resultados › (o nome que o pedido dá,
     como "Reports semanais"), ou atualizar um arquivo que a pessoa indicou.
  
  Os passos vão para uma parte só, de "Dados e planilhas", que usa as ferramentas do hub para os
  números (D87). Com o molde, a IA não refaz o plano.
- **Poucas perguntas, juntas, e só o que impede o plano** (no máximo 3):
  - onde está a planilha (o caminho ou o link do Drive);
  - atualizar um arquivo que já existe ou fazer um novo a cada vez (só quando o pedido repete e
    fala em atualizar);
  - que horas (quando o pedido diz o dia, mas não a hora);
  - para qual e-mail (um envio sem endereço).
  
  O que já veio no pedido não é perguntado. As perguntas aparecem no cartão do plano, com um campo
  para cada uma, e o "Começar" espera as respostas. Cada resposta vira uma linha no pedido
  ("Resposta: a planilha está em …", "Resposta: às 08:00"), e o plano é refeito com elas. Fora do
  molde, o plano pelas palavras também pergunta a hora e o endereço desse jeito.
- **Mudar falando** (`ajustarPorFala`), pelo "Corrigir":
  - "faça às 9h", "só às sextas", "toda sexta às 18h": muda o quando, e o que não foi dito fica;
  - "mande também para ana@empresa.com": o endereço vai para o envio;
  - "sem os gráficos", "tire os insights": a etapa sai;
  - "use o Claude nos insights": a IA vai para as etapas citadas; sem citar, para todas.
  
  O que o planejador não entende vira um ajuste antes do envio, como antes. Quando a IA monta o
  plano, as correções que ele entende também valem, e as perguntas que ela não resolveu ficam
  (`juntarComIa`).
- **A IA escolhida falando vale na execução.** A mesma IA em todas as etapas fica na parte (também
  na tarefa agendada). IAs diferentes dividem o trabalho em partes, uma por etapa, porque cada parte
  tem uma IA.
- **"Quem faz" num detalhe:** uma linha pequena ("Quem faz: Dados e planilhas · Claude"). A IA de
  uma etapa só aparece como uma marca nela.

**Por quê.** O pedido de escritório mais comum (os números de uma planilha num relatório) sai sempre
igual e conferível, sem depender da IA. A pessoa responde o que falta numa tela só, e muda o plano
como falaria com um colega.

**Limites conhecidos.**
- O molde cobre o relatório de dados. Os outros pedidos seguem o plano pelas palavras ou o da IA.
- Com IAs diferentes, cada etapa vira uma parte (não se juntam as etapas seguidas da mesma IA).
- As perguntas e o "mudar falando" leem palavras. Uma frase muito diferente ("bota o Claude pra
  escrever") cai no ajuste genérico.

## D90. Etapa 37: aprovar só quando há risco (2026-12-13)

**Decisão.** O plano pede o OK da pessoa só quando há risco (§4 do plano v0.5). Sem risco, o pedido
feito agora começa sozinho.

- **O que é risco** (`riscosDoPlano`), cada um numa frase curta:
  - enviar algo para fora ("envia por e-mail para ana@empresa.com");
  - repetir sozinho, numa tarefa agendada ("repete sozinho (toda segunda às 08:00)");
  - apagar ou publicar, quando o pedido, uma correção ou uma etapa fala nisso ("não apague nada" não
    conta);
  - usar uma IA que cobra por uso (as APIs da OpenAI e do Claude).
  
  Uma conta a conectar ou algo que falta (D88), uma pergunta ou uma dúvida em aberto também seguram
  o começo, porque a pessoa precisa ver.
- **Sem nada disso,** o cartão mostra "Sem risco: começo sozinho em 3 s.", com "Começar agora" e
  "Esperar". "Esperar" (ou "Corrigir") para a contagem e volta o "Começar" de sempre. Enquanto a
  versão da IA do plano está a caminho, a contagem espera por ela.
- **Com risco,** o cartão diz por quê: "Peço o seu OK porque o plano envia por e-mail para … e
  repete sozinho (…)".
- **Onde vale:** o pedido da página inicial e a conversa de uma tarefa em modo automático. No modo
  assistido ou manual, e ao mudar o plano de uma tarefa, o OK é sempre pedido.
- **Dá para desligar:** "Pedir o meu OK em todo plano", em IAs › Avançado (`politica.aprovar_plano`:
  `"risco"`, o padrão, ou `"sempre"`).

**Por quê.** Confirmar todo plano cansa e ensina a clicar sem ler. O OK passa a significar alguma
coisa: algo sai do hub, repete, apaga ou custa dinheiro. No resto, a rede de segurança é a cópia dos
arquivos e o "Desfazer" (§5.6).

**Limites conhecidos.**
- Apagar e publicar são lidos nas palavras. Uma IA que apaga sem dizer no plano não é pega aqui; a
  permissão de cada ferramenta continua valendo na execução.
- O custo olha a IA do plano (ou a principal). A troca para uma IA paga no meio da execução continua
  pedindo antes (D68).

## D91. Etapa 37: a entrega primeiro, o caminho recolhido (2026-12-13)

**Decisão.** Na conversa da tarefa, uma execução terminada com resultado mostra primeiro o que saiu:
- o resultado, com Ver, Baixar, Copiar e Enviar por e-mail;
- os arquivos salvos;
- o aviso do projeto.

As etapas, as IAs e as ferramentas ficam embaixo, recolhidas em "Como foi feito · 3 etapas · 4s".
Um clique abre o caminho, igual ao de antes.

- Enquanto a execução roda, nada muda: o caminho ao vivo continua aberto, porque é ali que a pessoa
  acompanha, responde e aprova.
- Uma execução que parou sem resultado também mostra o caminho aberto, porque é nele que está o
  motivo.
- **Tudo é Tarefa:** a aba "Atividade" do painel da tarefa passa a se chamar "Histórico". A tela
  não usa mais "processo" nem "atividade" para o que a pessoa vê. A tarefa que começa por horário
  ou por gatilho, juntando as Operações, é a Etapa 38.

**Por quê.** Quem pede quer ver o que saiu. O caminho serve para conferir e fica a um clique (§4,
regra 5).

## D92. Etapa 37: o contexto sem projeto e o primeiro uso revisto (2026-12-13)

**Decisão 1: a tarefa sem projeto também tem contexto (§5.4).**
- No trabalho dividido, a parte que vem depois recebe uma nota nas instruções, do mesmo jeito que
  a nota do projeto (`notaDaTarefa`):
  - o pedido desta execução, sem os arquivos anexados;
  - a última entrega de cada outra parte, numa linha curta (até 400 caracteres).
- O plano aprovado não se repete: ele já vai no pedido de cada etapa ("Roteiro do pedido").
- Sem entrega de outra parte (a primeira parte, ou o trabalho numa parte só), não há nota, porque o
  pedido já é o material.
- Com projeto, vale a nota do projeto (D58), como antes.
- **A nota chega às IAs com ferramentas próprias,** porque vai no mesmo texto de instruções de
  todas as IAs:
  - o Claude Code recebe pelo `--append-system-prompt-file`;
  - o Codex, nas instruções da sessão (`developerInstructions`);
  - o Antigravity, nas instruções do worker.
- O hub continua sem escrever `AGENTS.md` nem `CLAUDE.md` na pasta da pessoa.

**Decisão 2: o primeiro uso chega a uma IA funcionando em menos passos (§7, risco 1).**
- **No topo, o caminho recomendado** pelo que o hub achou no computador (`caminhoRecomendado`), nesta
  ordem:
  1. o Claude Code já com conta;
  2. o Codex já com conta;
  3. o Codex instalado;
  4. o Claude Code instalado;
  5. o Antigravity instalado;
  6. o Ollama com modelos.
  
  Sem nada disso, o OpenRouter: grátis, sem cartão e sem instalar nada. A fala do hub diz por quê.
- **Logo abaixo, as três IAs principais (D83):** Claude, ChatGPT e Antigravity.
  - O Antigravity entrou no primeiro uso. A pessoa cola a chave do Gemini, e o hub instala o
    Antigravity no Python dele e testa, tudo num clique.
  - Sem o Python certo, a opção diz o que falta e sugere outro jeito.
- **O resto fica em "Outros jeitos",** recolhido: OpenRouter, Ollama e chave de API, quando não são
  os recomendados.
- O rodapé deixou de falar em copiar e colar: "Sem IA, o hub monta o plano e você faz cada etapa à
  mão".

**Por quê.** O maior obstáculo é ter uma IA conectada. Cinco caminhos lado a lado fazem a pessoa
escolher sem saber. Um caminho recomendado, com o motivo, leva à IA funcionando em poucos passos.

**Limites conhecidos.**
- A instalação do Antigravity leva alguns minutos e precisa da internet. Ele continua
  experimental (D74).
- O Claude Code e o Codex ainda pedem instalar pelo terminal. O primeiro uso mostra o comando, mas
  não instala por eles.

## D93. Etapa 38 (1/4): o horário perdido, a vez ocupada e o fuso (2026-12-13)

**Decisão.**
- **O fuso da tarefa vale de verdade.**
  - Os horários são calculados no relógio do fuso guardado na tarefa (`tarefa.fuso`, IANA), com o
    horário de verão de lá, esteja o computador (ou o servidor) onde estiver.
  - Um horário que não existe, porque o relógio pula, roda logo depois do pulo. "02:30" vira
    "03:30".
  - Um horário que acontece duas vezes, quando o relógio volta, roda na primeira.
  - Um fuso que o sistema não conhece cai no relógio local, sem quebrar.
- **A aba Agendamento diz o fuso por extenso:** "Horário Padrão de Brasília (America/Sao_Paulo)".
  Se o computador estiver em outro fuso, ela avisa e oferece "Usar o fuso deste computador".
- **Horário perdido** (`tarefa.ao_perder`): um atraso de até 15 minutos ainda conta como na hora,
  porque o hub confere a cada 30 segundos. Passou disso, o hub estava desligado, e vale uma das
  três escolhas:
  - "rodar" (o padrão, como antes): roda uma vez quando o hub volta;
  - "pular": registra e espera o próximo horário;
  - "perguntar": a conversa pergunta, com "Rodar agora" e "Esperar o próximo"
    (`decidirHorarioPerdido`). Um horário novo vence a pergunta antiga.
- **A execução anterior ainda aberta** (`tarefa.se_ocupada`):
  - "pular" (o padrão, como antes): registra e pula;
  - "esperar": guarda a vez (`vida.espera_vez`), que começa assim que a aberta fecha. Se a tarefa
    for pausada nesse meio-tempo, a vez não roda e a conversa diz.
- As duas escolhas ficam na aba Agendamento, em "Se o horário não der certo".

**Por quê.** Uma tarefa que roda sozinha toda semana precisa de regras claras para quando algo sai
do normal. O fuso guardado na tarefa evita que uma viagem, ou um servidor em outro fuso, mude a
hora do relatório.

**Detalhe dos testes.** As tarefas de teste com horários locais usam o fuso do próprio computador.
Os testes novos usam instantes fixos em UTC e passam em qualquer fuso (conferido com UTC, Tóquio e
Nova York).

## D94. Etapa 38 (2/4): o plano aprovado é o modelo (2026-12-13)

**Decisão.** O plano que a pessoa aprova fica guardado na tarefa (`tarefa.plano`). É o modelo das
execuções que começam sozinhas.
- **Quando ele é guardado:** ao clicar em "Agendar" no plano (`agendarDoRoteiro`) e ao mudar o
  plano de uma tarefa ("mude o plano: …", `refazerPlano`).
- **Cada execução pelo horário (ou, na parte 4, por um gatilho) começa com o plano** (o roteiro
  entra na execução):
  - a IA recebe as mesmas etapas, na mesma ordem ("Roteiro do pedido");
  - no trabalho dividido, cada parte sabe qual etapa é a dela;
  - as IAs escolhidas em cada etapa valem de novo.
- A execução que a pessoa começa com um pedido novo continua fazendo o plano desse pedido.
- Com o plano guardado, as instruções da parte levam só o pedido. As etapas não se repetem, porque
  já vêm no "Roteiro do pedido".
- A aba Plano do painel mostra o plano aprovado no topo, com "Cada execução pelo horário segue ele".

**Pronto quando, conferido num teste do servidor:** a tarefa do exemplo (o relatório de vendas,
com as três respostas) roda quatro segundas seguidas, com o relógio adiantado. As quatro terminam
sem pedir nada (nem material, nem aprovação), e cada uma recebe as cinco etapas do §3.

**Por quê.** Toda segunda tem que sair o mesmo relatório. Guardar o plano aprovado evita que cada
execução reinterprete o pedido.

## D95. Etapa 38 (3/4): o aviso de pronto e o que saiu (2026-12-13)

**Decisão.** Quando uma execução que começou sozinha termina, o HUD avisa com a entrega.
- **O aviso na tela:** `"<tarefa>" ficou pronta: <a primeira linha do resultado>` (sem texto, os
  arquivos guardados). O botão "Ver" abre a conversa da tarefa já na execução.
- **A notificação do computador** é opcional ("Avisar no computador quando ficar pronta", na aba
  Agendamento). Vale para todas as tarefas e fica guardada no navegador. Se o navegador não deixar,
  a aba diz como liberar; o aviso na tela continua.
- **Quais execuções avisam:** só as que começaram pelo horário ou por um gatilho, terminaram bem e
  terminaram há no máximo 2 minutos. Cada uma avisa uma vez. Ao abrir o HUD no dia seguinte, as de
  ontem não viram aviso; elas estão em "O que saiu".
- **"O que saiu"** (aba Agendamento): as últimas 8 execuções que terminaram, da mais nova para a
  mais antiga. Cada uma mostra o horário, o número, quem começou (pelo horário, por um gatilho ou
  você), a primeira linha do resultado e os arquivos. Na cancelada, mostra o motivo. Cada linha tem
  "Ver".
- O núcleo ganhou `oQueSaiu(vida)` e `primeiraLinha(texto)` (tira as marcas do Markdown).
- Ficou para depois (§ "Depois da v0.5"): o mesmo aviso por Slack ou e-mail.

**Por quê.** Quem agenda "toda segunda" quer saber quando ficou pronto e o que saiu, sem abrir a
conversa e procurar.

**Também nesta parte.** A regra das opções com caixa de marcar (`.opcao-linha`) passou a valer em
todas as páginas. Em Operações, o texto de "Autorizar a pasta como projeto de código" aparecia
colado no título.

## D96. Etapa 38 (4/4): os gatilhos moram na tarefa (2026-12-14)

**Decisão.** Para a pessoa, uma tarefa começa por ela, por um horário ou por um gatilho. O gatilho
é criado e visto na própria tarefa. Por dentro, ele continua sendo uma operação (Etapa 19), com o
marcador, a janela e o registro do que aconteceu.
- **Na aba Agendamento,** o cartão "Começa sozinha quando…" lista os gatilhos da tarefa, com os
  últimos eventos, Pausar, Remover e, na verificação, "Verificar agora". "Adicionar gatilho" tem
  quatro tipos:
  - chegar ou mudar um arquivo numa pasta (com os nomes e a janela);
  - outra tarefa terminar (bem, com falha ou de qualquer jeito);
  - um commit novo num repositório;
  - falhas demais de IA em 24 horas.
- **A ação é sempre começar esta tarefa,** com o que aconteceu como material. Como as outras
  execuções que começam sozinhas, ela segue o plano aprovado (D94).
- **O gatilho sem nome se chama pelo que ele é,** por exemplo "Arquivo novo em pedidos (*.csv)" ou
  "Depois de "Relatório de vendas"". A conversa diz `Execução #1, pelo gatilho "…"`.
- **A pasta do gatilho** (arquivo ou commit) ganha leitura, e só se ainda não estava liberada.
  Autorizar de novo trocaria a permissão que a pessoa já deu: uma pasta de código perderia a
  escrita. Para isso, a rota de pastas aceita `se_faltar`.
- **Pausar a tarefa pausa o horário e os gatilhos dela.** O gatilho que dispara com a tarefa
  pausada registra "está pausada" e não começa nada.
- **A página Operações virou "Começam sozinhas"** (no menu também). Ela lista as tarefas com
  horário, com gatilho ou com os dois, na ordem das tarefas. Cada uma mostra o horário, os
  gatilhos, a última execução, o que os gatilhos viram por último e o gasto em 30 dias, com
  "Horário e gatilhos" para abrir a aba.
- **Também na página:**
  - os gatilhos de antes que não começam nenhuma tarefa ("Gatilhos sem tarefa"), com Pausar e
    Remover;
  - o atalho "Acompanhar um repositório": ele cria a tarefa de correção, e o gatilho do commit roda
    os testes sem IA antes. Ela só começa se eles falharem.
- **Sem horário, mas com gatilho,** a tarefa diz "Sem horário: começa pelos gatilhos". No seletor,
  "Só manual" virou "Sem horário". O painel diz "Quando o gatilho disparar".
- **No núcleo:** `tarefaDoGatilho`, `tarefasQueComecamSozinhas`, `descreverGatilhoDaTarefa` e
  `nomeDoGatilho`. `rotinasDasTarefas` saiu; a lista nova faz o papel dela. A rota
  `/api/operacoes` devolve `tarefas` e `soltos` no lugar de `rotinas`.

**Por quê.** Na v0.5 tudo é Tarefa. Duas páginas para a mesma ideia ("roda sozinho") faziam a
pessoa procurar onde configurar. Manter a operação por dentro preserva o que já está testado:
- o marcador (o mesmo evento não volta);
- a janela;
- a verificação sem IA;
- o registro.

**Com isto a Etapa 38 está pronta.** A tarefa do exemplo roda quatro segundas seguidas sem pedir
nada (o teste do servidor da D94).

## D97. Etapa 39 (1/3): os números do texto conferidos com os dados (2026-12-14)

**Decisão.** Quando uma IA entrega uma parte, o hub confere os números do texto com os dados
daquela execução (§5.5). É uma conta, sem IA.
- **Os dados de uma parte:**
  - o material (a planilha anexada e o pedido);
  - as entregas das outras partes;
  - as instruções da parte e as etapas do plano;
  - o caderno (o "sobre", os pontos-chave e os documentos);
  - os números que as ferramentas devolveram na execução. O servidor passou a guardar esses
    números no evento da ferramenta (`dados.numeros`, até 400 por uso): `ler_arquivo`,
    `consultar_dados`, `fazer_grafico`, `buscar_web`, `ler_pagina`, `ler_codigo` e `terminal`.
    Também entram as ferramentas próprias do Claude Code, que o hub vê pelo resultado delas.
- **Um número passa quando está nos dados ou sai deles por uma conta simples:**
  - a soma, a média e a contagem de uma coluna de tabela;
  - a diferença entre dois números;
  - a variação ou a fatia em porcentagem entre dois números. Com muitos dados, essas contas usam
    só os agregados (somas, médias e os números das ferramentas), para a conta não explicar
    qualquer número.

  Vale arredondado ou truncado no último dígito escrito ("981" para 980,50; "1,2 mil").
- **Os dois jeitos de escrever valem.** "1.840,50" é o brasileiro e "1840.5" sai das consultas.
  Um número que pode ser lido dos dois jeitos, como "1.840", vale dos dois.
- **Não contam:**
  - datas e horas;
  - anos;
  - itens de lista e ordinais;
  - números até 10 sem %, sem R$ e sem "mil" (são contagens: "3 produtos");
  - o que está em código, endereços e nomes de arquivo;
  - rótulos com letra colada ("S49", "A4").

  Sem pelo menos 3 números que contem nos dados, não há o que conferir e a parte segue.
- **Quem é conferido:** só a entrega de uma IA (`ctx.via`: o servidor, o executor do HUD e o
  cliente MCP). A pessoa que faz à mão não é conferida. A revisão e a escolha entre versões também
  não, porque citam os números dos outros.
- **Um número fora dos dados:** a própria parte volta para a IA (`refazerPelaConferencia`), com o
  ajuste "estes números não estão nos dados…; use só números que vêm dos dados (consultar_dados,
  fazer_grafico) ou tire-os" e a versão anterior. A conversa mostra "Conferência: 2 números do
  texto não estão nos dados (R$ 87,40, 1.300). Devolvi para a IA corrigir (volta 1 de 2)".
- **As voltas** seguem a política da revisão (`voltas_revisao`, padrão 2) e ficam contadas no
  passo (`conferencias`). Acabadas as voltas, a entrega segue com o aviso "A conferência do hub
  achou … Confira antes de usar.", para não travar uma tarefa agendada.

**Pronto quando, conferido num teste do núcleo:** um insight com um número que não está na
planilha ("O ticket médio foi R$ 87,40") volta para a IA corrigir. A versão corrigida ("de 1.000
para 1.120", "+12%") termina a execução.

**Por quê.** A IA erra números (risco 5 do plano). No exemplo do §3, os números vêm das ferramentas
do hub, e a conferência garante que o texto não inventou nenhum.


## D98. Etapa 39 (2/3): os critérios de pronto conferidos pelo hub (2026-12-14)

**Decisão.** Antes de aceitar a entrega de uma IA, o servidor mede os critérios de pronto que dá
para medir sem IA (§5.5, `servidor/src/criterios.ts`). O que não passa volta para a IA na mesma
volta dos números (D97): uma linha só na conversa, um ajuste só para a IA.
- **O arquivo existe e abre.** Vale para os arquivos salvos pelo `salvar_arquivo` e para os
  documentos que a IA gravou sozinha (Codex, Claude Code), achados pela cópia das pastas (D85).
  O hub confere pelo começo do arquivo:
  - PDF: `%PDF-` e páginas;
  - Word, Excel, PowerPoint e OpenDocument: um zip;
  - PNG, JPEG e GIF: a assinatura;
  - JSON: abre sem erro;
  - SVG: tem `<svg`.

  Documento vazio não passa. Arquivo de código vazio passa (um `__init__.py` pode ser de
  propósito).
- **O PDF tem as páginas e os gráficos.**
  - O `salvar_arquivo` conta os gráficos que entraram e os que o texto cita mas não existem
    (`![Vendas](Resultados/graficos/vendas.svg)` sem o arquivo). O cartão da ferramenta guarda
    isso em `dados.pdf`.
  - Gráfico citado que não existe volta para a IA.
  - Na apresentação, um PDF com menos páginas que slides volta.
  - Quando as instruções da parte ou o roteiro pedem gráfico ("sem gráfico" não conta), um PDF
    sem nenhum volta.
  - As páginas saem dos objetos `/Type /Page` ou do `/Count` da árvore. Com tudo comprimido, o hub
    não afirma nada.
- **O registro bate com a cópia das pastas.** Os arquivos do campo Arquivos do "Registro da
  etapa" (criados ou mudados) são comparados com o que mudou de verdade (D85) e com os salvos
  pelo hub. Ficam de fora os anexos, os arquivos lidos e os marcados como "(lido)".
  - **Não mudou:** o arquivo existe numa pasta fotografada e não mudou. O hub só afirma quando a
    lista de mudanças daquela pasta veio inteira.
  - **Não existe:** um caminho com pasta que não está em lugar nenhum. Um nome solto pode estar
    numa subpasta, então o hub só afirma quando a parte não criou nem mudou arquivo nenhum (com as
    pastas fotografadas). Sem Git, o "não mudou" fica de fora e o resto vale.
- **Os testes passam, rodados pelo hub.** Quando a parte mexe em código numa pasta autorizada
  como projeto de código, o hub roda os testes. Mexer só em texto, documentos e imagens não conta.
  - **Onde:** na pasta mais perto do arquivo mudado que tem testes, sem sair da pasta de código.
    No máximo duas pastas.
  - **O comando:** `npm test` (ou `pnpm test` e `yarn test`, pelo lockfile; não vale o script
    padrão do `npm init`), `pytest` (pelo `.venv` do projeto, se houver), `cargo test`,
    `go test ./...` ou `make test`. São os mesmos comandos que o terminal da IA já roda sem
    perguntar (etapa 7).
  - **Como roda:** com `CI=1`, sem as variáveis que parecem segredo, por até 5 minutos e parando
    junto com a parte. A conversa mostra "Conferindo a entrega: rodando npm test".
  - **Falhou:** volta para a IA com o fim da saída. Se o registro dizia que passaram, a linha diz
    isso também. Na volta, o hub roda de novo nessas pastas mesmo sem mudança.
  - **Não deu para conferir** (passou do tempo, comando que não existe): vira aviso na entrega, sem
    volta.
  - **Terminal bloqueado na tarefa:** o hub também não roda nada.
- **O envio confirmado** já era conferido (D36, D37). Uma etapa de envio do roteiro que não saiu,
  ou o "enviei" sem e-mail pelo hub, vira aviso com o "Enviar por e-mail" no resultado. Não volta
  para a IA porque quem confirma o envio é a pessoa.
- **O que passou aparece.** A entrega mostra "Conferido pelo hub: relatorio.pdf abre: 3 páginas,
  2 gráficos · testes passaram (npm test em app)".
- **As mesmas regras da D97:**
  - Só a entrega de uma IA é conferida. A revisão e a escolha entre versões não.
  - As voltas seguem `voltas_revisao`. Acabadas, a entrega segue com o aviso de tudo o que a
    conferência achou.
  - A foto de depois da cópia sai uma vez só: a conferência e o "Desfazer" usam a mesma.
- **De fora por enquanto:** a entrega pelo cliente MCP da pessoa (`entregar_etapa`). Lá o hub não
  fotografa as pastas e não sabe o que a IA salvou. Esse caminho continua com os números (D97).
- **Junto:** os tamanhos de arquivo ("Salvo: report.pdf (69 B)", "2,3 MB") não contam mais como
  números do texto. O teste do exemplo da Etapa 35 mostrou o problema.

**Pronto quando, conferido em testes:**
- **O PDF:** uma IA de mentira salva um PDF que cita um gráfico que não existe. Ele volta ("1
  gráfico citado no texto não existe (Vendas)"). Refeito sem a imagem, a entrega segue com
  "relatorio (2).pdf abre: 1 página".
- **Os testes:** a IA corrige uma função e o `npm test` falha. A parte volta com a saída do teste.
  Corrigida, o hub roda de novo e a entrega segue com "testes passaram".
- **O report do §3:** sai com "report.pdf abre: 3 páginas, 2 gráficos" e sem volta.

**Por quê.** O plano pede que o hub confira o que dá para medir e que o relatório da IA valha só
para o que não dá (§5.5). Antes, um PDF sem o gráfico, um teste quebrado ou um arquivo que não
existia passavam como prontos, e só a pessoa descobria depois.

## D99. Etapa 39 (3/3): outra IA revisa quando vale a pena (2026-12-14)

**Decisão.** O plano põe a revisão por outra IA em dois casos (§5.5). Antes, só o Hex revisava, e
só o que saía por e-mail (D38).
- **Quando:**
  - **O pedido pede revisão.** Exemplos: "e revise", "depois revise", "peça uma revisão", "com
    revisão", "segunda opinião", "outra IA revisar". Vale sempre, mesmo com a opção abaixo
    desligada.
  - **O trabalho é escrever um texto importante.** Exemplos: contrato, proposta, comunicado,
    carta, ofício, parecer, edital, petição, notificação, procuração, aditivo, acordo, termo de,
    política de, regulamento, nota oficial, release, discurso. Vale também quando a palavra está
    numa etapa do plano feito pela IA.
    - Só conta quando um verbo de escrever vem logo antes ("escreva uma proposta", "prepare o
      comunicado", "faça um contrato").
    - Ler, analisar ou resumir um texto desses não conta ("analise a planilha de contratos", "faça
      um resumo das propostas", "revise este contrato").
    - A opção "Outra IA revisa textos importantes" (IAs > Avançado) liga e desliga este caso. Vem
      ligada (`politica.revisao_importante`).
  - **"Sem revisão" no pedido** dispensa os dois casos.
- **Como entra no plano (`distribuir`, com o pedido):**
  - Se o plano já tem uma revisão (a de antes do e-mail, ou uma pedida), ela passa a ir com outra
    IA (`outra_ia` na etapa do roteiro).
  - Se não tem, entra uma: "Outra IA revisa antes de entregar (é uma proposta)". Ela vem depois de
    todo o trabalho e antes dos envios, que passam a esperar por ela.
  - O plano mostra a marca "outra IA revisa".
  - Não duplica quando o plano é distribuído de novo. Com 8 etapas, não cabe outra.
- **Quem revisa:** a mesma escolha da revisão independente (Etapa 21), agora também sem a opção
  ligada. Quando a IA da revisão fez o trabalho, a revisão vai com a IA principal (se ela não fez)
  ou com a conectada que mais combina.
  - A conversa mostra "Revisão por outra IA: Groq fez o trabalho; a revisão vai com Mistral".
  - Com uma IA só, ela mesma revisa, e a conversa diz.
- **O resto é o que era do Hex (Etapa 22):** a revisão devolve o trabalho com as notas, até
  `voltas_revisao`, e depois a pessoa decide.

**Pronto quando, conferido em testes:**
- **Duas IAs:** "Escreva uma proposta comercial para a Acme" vira "escrever" e "Outra IA revisa
  antes de entregar (é uma proposta)". Rodando, o Groq escreve, o Mistral revisa e a execução
  termina.
- **Uma IA:** o Groq faz as duas etapas, e a conversa avisa.

**Por quê.** O plano pede que outra IA revise "quando o pedido pede, ou quando a parte é um texto
importante". Revisar tudo custaria tempo e uso das IAs sem ganho. Num contrato ou numa proposta, um
segundo olhar de outra IA pega o que a primeira deixou passar.

**A Etapa 39 está completa:**
- os números conferidos com os dados (D97);
- os critérios de pronto medidos pelo hub (D98);
- a revisão por outra IA quando vale a pena (D99).

## D100. Etapa 40 (1/2): o exemplo do §3 de ponta a ponta num teste (2026-12-14)

**Decisão.** O exemplo do §3 ganhou um teste de ponta a ponta (`servidor/testes/etapa40.test.ts`),
com uma planilha de verdade e uma IA de mentira. O teste segue o caminho da pessoa:
1. **O pedido do §3.** O planejador faz as três perguntas da tela: "Onde está a planilha de
   vendas?", "Reports semanais: atualizo um arquivo que você já tem ou faço um novo a cada
   semana?" e o horário.
2. **As respostas** entram no pedido como na tela (`linhaDaResposta`). O plano sai em cinco linhas,
   "Toda segunda às 08:00", com uma IA só e sem revisão a mais.
3. **"Agendar".** O único risco é "repete sozinho", por isso a pessoa aprova. A tarefa guarda o
   plano como modelo (D94).
4. **A segunda às 08:01:** a agenda dispara, e a IA usa as ferramentas do hub:
   - `consultar_dados` na planilha da pasta;
   - dois `fazer_grafico`;
   - `salvar_arquivo` com a apresentação em PDF em Resultados › Reports semanais.

   Os insights saem só com os números que a consulta devolveu (o total e a variação sobre a
   semana anterior).
5. **A conferência (D97, D98) aprova de primeira:** os números estão nos dados, e o PDF tem uma
   página por slide e os dois gráficos. A entrega mostra "Report S3.pdf abre: 3 páginas, 2
   gráficos".
6. **Na segunda seguinte,** com uma semana a mais na planilha, a mesma tarefa lê o arquivo de novo
   e sai o "Report S4.pdf", com a queda da semana ("59,8% a menos").
7. **Depois do "Agendar",** nada foi pedido à pessoa.

**O teste mostrou três lacunas, resolvidas junto:**
- **O PDF no "O que saiu" e no aviso de pronto.** Antes, o "O que saiu" (D95) só listava as
  cópias que o hub guarda do resultado. Agora `oQueSaiu` traz também `entregues`: os arquivos que
  a IA salvou na execução, com o caminho. A aba Agendamento abre o PDF direto. O aviso de pronto
  diz o arquivo quando a primeira linha da entrega não o cita: "A S3 vendeu R$ 3.733,10. (Arquivo:
  Report S3.pdf)".
- **O aviso quando algo falha (§3, passo 5).** Uma execução que começou sozinha e parou também
  avisa, uma vez só, com "Ver" e a notificação do computador, se ligada (`paradasNovas`):
  - **a IA falhou e ninguém assumiu:** "parou: <o que houve>. <o que fazer>";
  - **uma parte espera a permissão:** "espera você: … precisa da sua permissão";
  - **a execução foi cancelada sozinha há pouco** (o tempo acabou): "não terminou: <motivo>".
    O cancelamento pela pessoa não avisa.
- **A IA de mentira leu "3733.1" como 37.331.** A conferência devolveu o número duas vezes, como
  devia. O erro era do teste, e foi corrigido no teste; fica como prova de que a conferência pega
  um número errado.

**Por quê.** O "pronto quando" da v0.5 é a pessoa agendar o exemplo e receber o PDF na segunda.
Este teste garante o caminho inteiro, sem as IAs de verdade.

## D101. As cópias do próprio hub, sem Git (2026-12-14)

**Contexto.** A rede de segurança (D85) guardava a cópia das pastas com o Git do computador. O
instalador do Windows não traz o Git, então, numa instalação limpa de Windows, não havia cópia: sem
"Desfazer" e sem a conferência do "não mudou" (D98). O Gabriel testa justamente numa máquina
Windows separada, como um usuário real. A falta estava anotada como limite conhecido em D85, mas
não entrou no plano.

**Decisão.** O hub guarda as cópias sozinho, do jeito do Git, sem nada para instalar
(`servidor/src/copias.ts`, mesma interface: fotografar, comparar, desfazer):
- **Cada conteúdo é um objeto,** guardado uma vez só pelo sha256 e comprimido, em
  `<dados>/copias/objetos/`. O mesmo arquivo em duas fotos, ou em duas pastas, ocupa um lugar.
- **Cada pasta é uma árvore** (os nomes com o objeto de cada um), guardada do mesmo jeito. Uma
  subpasta que não mudou é a mesma árvore: não custa nada na foto seguinte, e a comparação nem a
  abre.
- **A foto é a árvore de cima,** com o tempo no nome. Cada pasta guarda as últimas 200; de 20 em 20
  fotos, a limpeza apaga os objetos que nenhuma foto usa, com uma hora de folga (um objeto reusado
  ganha data nova, para a limpeza não levar o que uma foto em andamento usa).
- **Um índice por pasta** guarda tamanho, datas e inode de cada arquivo: o que não mudou não é lido
  de novo. Um arquivo mudado há menos de 2 s é lido de novo na próxima foto, porque a data pode
  ainda não ter mudado.
- **Fica de fora:**
  - o que os .gitignore da pasta e das subpastas ignoram (pela biblioteca `ignore`, 7.0.14, sem
    dependências);
  - node_modules e afins, a pasta .git (o Git da pessoa nem percebe) e arquivos acima de 10 MB;
  - os atalhos (links) e o que não dá para ler, como um arquivo travado por outro programa.
- **O "Desfazer"** volta os bytes exatos (escritos ao lado e trocados de uma vez) e o bit de
  executável. Ele:
  - só mexe no que ainda está como a parte deixou;
  - não escreve fora da pasta autorizada, nem quando uma subpasta virou atalho para outro lugar;
  - trata arquivo que virou pasta e pasta que virou arquivo.

**O que muda.**
- **O Windows sem Git** passa a ter cópia, "Desfazer" e a conferência do "não mudou".
- **Repositórios dentro da pasta** (antes ficavam de fora, como no Git) agora entram na cópia,
  sem a pasta .git deles.
- **As cópias feitas com o Git** nas versões de desenvolvimento (nenhuma versão publicada as tinha)
  não se desfazem mais: o hub diz que a cópia é de uma versão de teste anterior. As pastas
  `copias/*.git` antigas podem ser apagadas à mão.

**Por quê, em vez de pôr um Git portátil no instalador.** Seria mais um programa para baixar,
conferir e atualizar em cada sistema, só para quatro operações. Feito no hub, funciona igual nos
três sistemas, e os testes cobrem tudo, sem depender do que está instalado. Medido no próprio
repositório: a primeira foto leva cerca de 0,2 s, e a seguinte, sem mudança, cerca de 10 ms.

## D102. Direção: ferramentas para quem programa começando; o ACP a mapear (2026-12-14)

Depois de olhar o Omnigent (Databricks), um painel para quem já usa agentes de programação:
- **O público continua sendo o usuário final leigo,** mas cabem ferramentas que facilitem o dia a
  dia de quem programa começando ou por hobby. Por exemplo: ver, linha a linha, o que a IA mudou no
  código, a partir das cópias (D101).
- **Um conector genérico de IAs pelo ACP** (o protocolo aberto que liga editores a agentes) pode
  virar o atalho para conectar IAs novas sem escrever cada adaptador à mão, útil para quem gosta de
  testar tecnologia nova. Fica para mapear depois: quais IAs falam ACP, o que muda nos adaptadores
  de hoje e quais as vantagens.
- **Do Omnigent, ficam de fora:** o terminal da IA espelhado na tela, os contêineres e a nuvem, as
  regras em YAML e Python, o servidor de equipe com login corporativo, e os gatilhos de Jira e
  PagerDuty.

## D103. O hub instala, acha e faz o login das IAs de terminal (2026-12-17)

No teste da beta.9 numa máquina Windows limpa, o Gabriel teve dificuldade para instalar e entrar
em algumas IAs. Em outros momentos, o hub não achou uma IA instalada. E o Claude Code ficou com
duas instalações, com o PATH achando a errada. Ele pediu que o hub controle a instalação e as
pastas, e procure sempre onde a IA já pode estar.

**Como fica (Etapa 42):**
- **Achar antes de instalar.** O hub procura cada programa (codex, claude, agy) em vários
  lugares e confere cada cópia com `--version`:
  - as pastas dos instaladores oficiais;
  - as do npm, incluindo nvm, Volta, pnpm e bun;
  - as do Homebrew e do WinGet;
  - o PATH.
  Achando uma que funciona, usa essa: não instala uma segunda.
- **Uma cópia só, guardada.** O hub guarda o caminho do arquivo que usa (`config.json`, `clis`) e
  roda sempre esse arquivo, não o primeiro que o PATH achar. A escolha segue esta ordem:
  1. a que a pessoa escolheu ("Usar esta");
  2. a da pasta oficial;
  3. a que já estava guardada;
  4. a mais nova.
  As outras aparecem como "outras cópias".
- **A pasta é do hub.** Ao instalar, o hub diz ao instalador oficial onde pôr o programa: no
  Codex, `CODEX_INSTALL_DIR`; no agy, `--dir` (ou `-d` no Windows). A pasta é a oficial de cada
  um, a mesma que o instalador usaria: se a pessoa instalar pelo terminal depois, cai na mesma
  cópia. O instalador do Claude Code não deixa escolher a pasta (é sempre `~/.local/bin`).
- **Instalar com um clique.** O hub baixa o script oficial (o mesmo do `curl … | bash` e do
  `irm … | iex` das documentações) e o roda sem perguntas, mostrando as linhas do instalador. O
  próprio script confere o que baixa. Se o site devolver uma página em vez do script, o hub para
  e avisa.
- **Entrar pelo navegador.** O login continua sendo do próprio programa; o hub nunca vê senha nem
  token.
  - **Claude Code:** `claude auth login`.
  - **agy:** `agy login --no-browser`.
  - **Codex:** pelo app-server, como antes.
  O hub lê o endereço da página de login, e o painel o abre. Se a página mostrar um código, a
  pessoa cola no hub, que o passa ao programa. O hub confere de tempos em tempos se a pessoa já
  entrou. Se o programa não aceitar o login assim, o hub abre o login numa janela de terminal.

**Testado com programas e instaladores de mentira.** Nenhum instalador de verdade rodou na
máquina de desenvolvimento. O teste de verdade é o do Gabriel, no Windows limpo.


## D104. O Antigravity pelo `agy`, e as três IAs de conta no painel (2026-12-17)

**O Antigravity muda de caminho (Etapa 43).** Antes, o hub usava o SDK do Antigravity em Python,
com a chave do Gemini, num processo do Python que vinha no instalador. Agora usa o `agy`, o CLI
oficial do Google, como já faz com o Codex e o Claude Code:
- **O login é do `agy`, com a conta Google da pessoa.** Não há chave para colar. Quem entrou no
  `agy` conta como conectado (como no Claude Code), e quem saiu deixa de contar.
- **Uma etapa é uma conversa do `agy` sem tela:** `--input-format stream-json --output-format
  stream-json`, a mensagem da etapa pela entrada e as respostas em eventos. O `agy` não tem opção
  de instruções de sistema, então a mensagem leva "Como trabalhar nesta etapa" e "O pedido".
  Continuar a mesma conversa usa `--conversation`; se a conversa sumiu, o hub começa outra.
- **Cada etapa roda numa pasta só dela** (`<dados>/antigravity/trabalho/<id>`), apagada no fim. As
  ferramentas do hub chegam pelo MCP (`.agents/mcp_config.json` nessa pasta). As configurações
  da sessão (`--settings`) liberam só as ferramentas do hub e negam comandos. As configurações
  globais do `agy` da pessoa ficam intocadas.
- **Os modelos vêm do próprio `agy`** (`agy models`), mais o "Modelo do seu plano".
- **O que o `agy` ainda não faz no hub:** pedir permissão ao hub no meio da etapa (sem tela, ele
  nega sozinho o que precisaria perguntar). Por isso os comandos ficam negados e o trabalho fica
  nas ferramentas do hub. Continua "experimental".

**Saem o processo do Python, o SDK e os testes dele.** O Python que o instalador traz fica por
enquanto, até o Gabriel decidir. Hoje mais nada no hub o usa; tirar deixa o instalador menor.
**Atualização (2026-12-17):** com o OK do Gabriel, o Python saiu do instalador (`python.mjs`, a
pasta `python` dos recursos e o `HUBAGENTES_PYTHON` do app).

**O painel (fim da Etapa 42).** Codex, Claude Code e Antigravity aparecem como as três primeiras
opções, no primeiro uso e na página IAs:
- **Cada uma numa linha:** o nome, a conta e uma ação só (Instalar, Entrar no navegador ou
  Conectado).
- **Instalando:** as últimas linhas do instalador e uma barra que anda. "Cancelar" para.
- **Entrando:** o link da página de login, o campo para o código ("O navegador mostrou um
  código? Cole aqui.") e "Não deu? Entrar pelo terminal".
- **Embaixo:** a versão, o caminho, quem escolheu a cópia e as outras cópias, com "Usar esta".
- **Os outros jeitos** (OpenRouter, Ollama, chave de API) ficam recolhidos embaixo, a não ser o
  Ollama já rodando com modelo, que fica à vista.

**O hub nunca roda uma cópia que não achou.** Sem nada achado, o comando de cada IA é o caminho
oficial (que não existe: "não instalado"), e não o nome solto no PATH. O nome solto só vale antes
da primeira procura. Assim, um hub de teste (ou um ambiente trocado) não cai no programa de
verdade do computador.

**Testado com programas de mentira**, incluindo o `agy` sem tela com o MCP do hub e uma tela
vista num hub de teste. Nenhum `agy`, Codex ou Claude Code de verdade rodou.

## D105. O plano em cartões, com a IA e o modelo de cada etapa (2026-12-17)

O Gabriel aprovou a tela Plano do protótipo e pediu seletores mínimos, como no Claude: o valor
atual como texto, com um fundo leve que mostra onde clicar (Etapa 44).

**Como fica:**
- **Uma parte faz tudo: um cartão.** O rótulo diz "Uma etapa" ou "N passos, uma IA" e o tipo de
  trabalho. Embaixo, um par de seletores (IA e modelo) vale para o trabalho todo, e o plano
  continua numa parte.
- **Dividido: um cartão por etapa, em sequência,** ligados por uma linha. Cada cartão tem o seu
  par de seletores. O envio por e-mail é do hub e não tem seletor. "Cartões | Canvas" troca para
  o fluxo na horizontal, com "IA · modelo" em cada etapa. O "Ver no canvas" da tarefa continua.
- **Tudo começa em "Automático".** Na IA, a nota do Automático traz o palpite do hub ("o hub
  escolhe: Claude Code, …"). A lista mostra só as IAs conectadas. Escolher "Automático" de novo
  tira a IA da etapa.
- **No modelo, "Automático" é o padrão da IA:** o modelo da IA principal (se for a mesma), o
  "Modelo do seu plano" do Codex, do Claude Code e do Antigravity, ou o primeiro recomendado da
  lista.
- **Os modelos vêm de cada IA:**
  - **Codex:** o `model/list` do app-server, sem os escondidos.
  - **Antigravity:** `agy models`.
  - **Claude Code:** os apelidos (opus, sonnet, haiku).
  - **As outras:** a API de cada uma.
  Sem resposta, a lista fica só com o modelo do plano, e a etapa roda do mesmo jeito.
- **O modelo do Codex agora chega ao Codex:** o hub manda o `model` no `turn/start` (o "padrão"
  não manda nada). Antes, o Codex sempre usava o modelo da conta.
- **Mexer num seletor para o começo sozinho** (Etapa 37): a pessoa está conferindo o plano.
- **O plano que sai leva as escolhas,** em Começar, Agendar, "Fazer agora" e "Ver no canvas". O
  risco e as conexões do plano também passam a olhar a IA escolhida.

**Testado:** o `model/list` lido com cuidado (os escondidos e as páginas) e o modelo no turno,
com o Codex de mentira. As escolhas aplicadas ao plano têm testes no HUD. As telas foram vistas num
hub de teste com o Claude Code e o agy de mentira. A tela mostrou um defeito, já corrigido: o
cartão seguinte cobria o menu aberto.

## D106. Conversar, perguntar e pedir: o que vira tarefa e o que é só conversa (2026-12-17)

O Gabriel lembrou do que faltava definir. Algumas pessoas só querem perguntar algo. Durante ou
depois de uma entrega, a pessoa discute o resultado, muda a rota ou segue com o projeto. O hub
precisa separar, de um jeito natural, a conversa (uma dúvida, ideias, uma opinião) do trabalho a
entregar.

**Como era:** tudo virava trabalho. No início, toda mensagem virava um plano. Numa tarefa, a
mensagem depois da entrega começava outra execução. Durante a execução, o campo era uma nota que
nenhuma IA lia.

**Como fica (Etapa 46):**
- **O hub lê a intenção de cada mensagem, pelas palavras e sem chamar uma IA.** Assim a leitura é
  na hora e funciona sem internet.
  - **Conversa:** uma pergunta ("o que", "como", "por que", "?"), uma ideia ("e se", "ideias de",
    "o que acha") ou uma conversa ("oi", "obrigado").
  - **Tarefa:** um trabalho para entregar. Pode vir pelo verbo de fazer no começo ("faça", "crie",
    "pode montar…?"), pela entrega ("um relatório", "a planilha", "o código") ou pela agenda
    ("toda segunda").
  - **Numa tarefa, mais dois:** o recado (durante a execução) e mudar o plano ("mude o plano",
    "em vez de…", "tire a etapa").
- **Na dúvida, vai pelo caminho mais leve, com a troca a um clique.** A resposta tem "Fazer como
  tarefa"; o plano tem "Só responder".
- **Quem responde é a mesma IA das etapas,** inclusive o Codex, o Claude Code e o Antigravity,
  só que sem nada que mude algo:
  - o Codex roda em leitura e o hub nega os comandos;
  - o Claude Code roda sem as ferramentas dele;
  - o agy roda sem comandos.
  A conversa não tem plano, execução nem cópia das pastas.
- **O que a IA recebe:** na tarefa, o pedido, o plano, as últimas entregas, o que está
  acontecendo agora e as últimas mensagens. No início, as mensagens daquela conversa.
- **A IA percebe um pedido de trabalho:** ela responde e termina com a sugestão. A resposta ganha
  "Fazer como tarefa" em destaque, com o pedido já escrito.
- **Onde fica a conversa:**
  - **Na tarefa:** a pergunta e a resposta entram na conversa dela, entre as execuções (eventos
    novos, "pergunta" e "resposta").
  - **No início:** a conversa fica guardada no hub, aparece no resumo e vira tarefa com um
    clique, levando o que foi conversado.
- **Durante a execução, o campo vira "Recado para a IA".**
  - **Uma pergunta** é respondida sem parar a execução.
  - **Um recado (uma instrução)** vai para a IA na hora: a etapa para e recomeça na mesma sessão,
    no Codex e no Claude Code, já com o recado. As próximas etapas também recebem.
  - **"ou anotar no registro"** continua para a nota que não vai para nenhuma IA.
- **Depois da entrega:**
  - **Discutir** é conversa, com o resultado como contexto.
  - **"Agora faça X"** continua o trabalho numa execução nova (como já era, D68).
  - **Mudar a rota** refaz o plano, com os cartões (Etapa 44).

## D107. O que as IAs de terminal fazem chega ao hub (2026-12-18)

A visão de terminal (Etapa 45) mostra o que a IA leu, rodou e mudou, a lista de afazeres dela e
quanto do contexto já ocupou. Antes, do Codex só chegava o texto.

**O que chega agora:**
- **Os comandos e os arquivos do Codex.** O hub lê os itens do app-server (`commandExecution` e
  `fileChange`, no protocolo v2), e cada um vira um cartão na conversa, como as ferramentas próprias
  do Claude Code. As ações que o Codex informa decidem a frase:
  - "Leu vendas.csv" no lugar de "Rodou cat vendas.csv";
  - "Listou", "Buscou" e "Rodou `npm test`", com a saída;
  - "Criou", "Editou" e "Apagou", um cartão por arquivo.
- **As linhas (+N −N):** pelo diff do Codex, pela edição do Claude Code (Edit, MultiEdit, Write) e
  pela cópia das pastas da Etapa 33. A cópia só conta arquivos de texto de até 512 KB; o binário
  fica sem a conta. Arquivos muito diferentes ficam com a conta aproximada, para não travar.
- **A lista de afazeres:** o plano do Codex (`turn/plan/updated`) e o TodoWrite do Claude Code.
  O TodoWrite só liga numa etapa de trabalho e não vira cartão. A conversa (D106) continua sem
  ferramenta nenhuma.
- **O contexto ocupado:** o Codex manda o uso e a janela (`thread/tokenUsage/updated`). O Claude
  Code manda o uso a cada resposta e a janela no fim. Nas IAs pela API, vale o que o hub mandou. A
  entrega guarda os afazeres e o contexto, para a etapa feita mostrar os dois.

**Testado:** com o Codex de mentira mostrando plano, leitura, edição, arquivo novo, comando e uso
(um modo novo, `CODEX_FALSO_TERMINAL=1`). O Claude Code de mentira manda a lista e o contexto
(`CLAUDE_FALSO_LISTA=1`). Uma etapa inteira no hub registra os quatro cartões com as linhas.

**Testes que sobem processos:** os testes do Claude Code e do agy dentro do hub ganharam 20 s de
limite. Com a suíte inteira rodando, eles passavam dos 5 s, até no código de antes desta etapa.

## D108. A execução como no terminal (2026-12-18)

Na conversa da tarefa, a execução agora aparece como no CLI (o protótipo aprovado em 2026-12-17).
A troca **Terminal | Etapas** fica no topo do bloco. Começa no Terminal e o navegador lembra a
escolha. Na execução já entregue, o terminal fica dentro do "Como foi feito".

**O que o terminal mostra:**
- **O pedido** em cima, como a linha do prompt (›).
- **Uma seção por etapa:** o sinal (✓ feita, girando enquanto trabalha, ? esperando você, ○ na
  fila, ✗ parada), "Etapa N · título", a IA e o modelo, e o tempo.
- **O que a IA fez,** uma linha por ação (⎿): "Leu vendas.csv", "Editou totais.py +2 −1",
  "Rodou `npm test`" com "falhou" em vermelho.
  - Clicar na linha abre o diff (com as linhas novas em verde e as que saíram em vermelho), a
    saída do comando ou o conteúdo do arquivo criado.
  - Com mais de 12 ações, as de antes ficam recolhidas em "mais N ações antes".
- **A lista de afazeres da IA** (☒ feito, ▣ fazendo, ☐ falta) e o texto dela chegando ao vivo.
- **O "pensando" animado,** com os segundos e "parar (Esc)". O Esc funciona com o foco no terminal.
  Quem prefere menos movimento no sistema vê o sinal parado.
- **A permissão dentro da etapa,** com o comando e os mesmos botões de antes.
- **No fim, o rodapé:** IA · modelo · contexto ocupado · arquivos mudados.
  - Os arquivos mudados vêm da cópia das pastas (Etapa 33); sem cópia, contam os arquivos que a IA
    salvou ou editou.
  - O contexto aparece em porcentagem quando a janela é conhecida ("3% do contexto"); sem ela, em
    tokens ("6,1 mil tokens de contexto").

**O que a pessoa decide não mudou:** permissão, falha, revisão que não liberou, aprovação, "Fazer à
mão" e a cópia com "Desfazer" são os mesmos das Etapas. Só o desenho muda. O canvas continua na
aba Fluxo. O recado para a IA durante a execução fica na Etapa 46 (D106).

**Testado:**
- A montagem da tela tem testes próprios, sem navegador.
- Num hub de teste com o Codex de mentira (`CODEX_FALSO_TERMINAL=1`), conferido no Chrome: a
  etapa trabalhando com a permissão, o diff aberto, a execução entregue, e a troca para Etapas
  continuando depois de recarregar a página.


## D109. A conversa no início e na tarefa (2026-12-18)

Segunda parte da Etapa 46 (D106): a conversa funcionando, com o hub.

**No início:**
- **A caixa também conversa.** Enquanto a pessoa escreve, o hub mostra "Responder" ou "Fazer como
  tarefa" ao lado do botão, e um clique troca.
  - Na conversa, o tipo de trabalho e o e-mail somem (são do trabalho).
  - Embaixo aparece "Só a resposta, sem plano nem trabalho", com a IA que responde.
- **A conversa aparece acima da caixa, como num chat.**
  - A resposta chega ao vivo, já formatada, com os segundos e "parar".
  - Em cima ficam "Nova conversa" e "Apagar".
  - Com a caixa vazia, as últimas conversas aparecem embaixo para retomar.
  - Ao trocar de página e voltar, a conversa aberta continua.
- **"Fazer como tarefa" em cada resposta.**
  - Fica em destaque quando a IA sugeriu o pedido, com o texto dela ao lado.
  - Um clique põe o pedido na caixa e abre o "Entendi assim".
  - O plano sai só do pedido. O que foi conversado vai junto para a tarefa, embaixo do pedido
    ("O que conversamos antes").
- **"Só responder" no "Entendi assim":** para quando era só uma pergunta.

**Na tarefa:**
- **A pergunta e a resposta ficam entre as execuções.**
- **Sem execução rodando, o campo lê a intenção.**
  - Depois de uma entrega, o campo diz "Pergunte, discuta a entrega ou peça o próximo passo".
  - O rótulo vira "Conversa · a IA responde aqui, sem fazer trabalho" ou "Próximo passo", e o
    botão, "Enviar" ou "Fazer".
  - "mude o plano:" continua refazendo o plano.
- **A próxima execução recebe o que foi conversado** depois da última entrega ("O que vocês
  conversaram depois").

**Onde não há conversa, por enquanto:**
- **No modo navegador** (sem o hub), a caixa continua só de pedidos.
- **Na página de um projeto,** também, porque a conversa ainda não recebe o contexto do projeto.

**Por dentro:**
- **O caminho:** `POST /api/ia/conversar` grava a pergunta e começa a resposta.
  - O texto chegando fica no estado da IA (`respostas`), como o trabalho de uma etapa.
  - `conversar/parar` para a resposta.
- **Onde fica guardada:**
  - na tarefa, como eventos "pergunta" e "resposta", sem execução;
  - no início, na tabela `conversas`, com até 200 mensagens por conversa.
- **Quem responde:** a IA da etapa que está rodando na tarefa. Senão, a da tarefa; senão, a
  principal; senão, a primeira conectada.
- **Como a IA roda:** sem ferramentas, numa pasta vazia do hub, com uma volta só.
  - O Codex roda em leitura e com tudo negado.
  - O Claude Code roda com `--tools ""`.
  - O consumo entra na tabela de uso.
- **Na leitura das palavras,** "para" deixou de contar como o verbo parar. "E para as contas da
  casa, como…?" é pergunta.

**Testado:**
- **Testes novos:**
  - no núcleo, a leitura e o contexto;
  - no servidor, a resposta sem ferramentas, em leitura e na pasta vazia, o parar, o erro e a falta
    de IA; uma IA de chat no hub; e o Codex de mentira com o comando negado;
  - no HUD, o pedido com a conversa, as mensagens, a troca no campo e o texto chegando.
- **No Chrome,** num hub de teste com um Ollama de mentira que responde em streaming:
  - no início, a pergunta, a resposta chegando e terminada, a sugestão de tarefa e o "Fazer como
    tarefa" abrindo um plano de uma etapa;
  - na tarefa entregue, a pergunta respondida entre as execuções e o "Refaça…" lido como "Fazer".

## D110. O recado para a IA durante a execução (2026-12-18)

Terceira parte da Etapa 46 (D106).

**O que a pessoa vê:**
- **Durante a execução, o campo vira "Recado para a IA".** Antes era uma nota que nenhuma IA lia.
  - O hub lê a mensagem e marca "Responder" ou "Recado", e um clique troca.
  - "ou anotar no registro" continua para a nota que não vai para nenhuma IA.
- **Uma pergunta** ("quanto falta?", "por que leu esse arquivo?") é respondida na conversa, sem
  parar o trabalho.
- **Um recado** ("use só os números de dezembro") vai para a IA na hora.
  - A etapa que está rodando para e recomeça já com ele, sem virar falha e sem pedir "Tentar de
    novo".
  - No Codex e no Claude Code, recomeça na mesma sessão: a IA aproveita o que já leu e fez.
  - As próximas etapas da execução também recebem o recado.
- **No terminal,** o recado aparece entre as ações, na ordem em que chegou ("› Seu recado: …").
  Nas Etapas, aparece na linha da etapa.

**Por dentro:**
- **O caminho:** `POST /api/ia/recado` grava uma nota na execução, com o texto em `dados.recado`,
  na linha da etapa que roda (ou da primeira que espera).
- **O que recomeça:** cada etapa que roda é interrompida com a marca de recado.
  - Ao parar, ela não grava falha nem "Você parou".
  - Só recomeça depois de terminar de parar, porque a sessão é a mesma.
- **O que a IA recebe:** o pedido da etapa ganha, no fim, "Recados da pessoa durante esta
  execução", com os recados numerados.
  - Quando um recado muda algo do pedido, vale o recado, e o mais recente vale mais.
  - Essa parte nunca é cortada para caber no contexto.
- **Retomada:** a nota de retomada (Etapa 16) inclui "a pessoa mandou um recado" entre os motivos
  de a etapa ter parado no meio.
- **Sem execução aberta,** o hub recusa o recado: a mensagem vira um pedido novo.
- **Só com o hub.** Numa execução feita pela IA conectada por MCP, o recado fica registrado, mas
  não há etapa do hub para recomeçar. (A D112 leva o recado até essa IA.)

**Testado:**
- **Com uma IA de chat:** a etapa para sem falha, recomeça com o recado no fim do pedido, e as
  etapas seguintes também o recebem.
- **Com o Codex de mentira:** a etapa recomeça no mesmo thread ("continuou a conversa de antes no
  Codex") e entrega.
- **No Chrome,** num hub de teste com um Ollama de mentira: o campo como "Recado", a etapa
  recomeçando com "Refiz seguindo o seu recado", a linha do recado no terminal e a pergunta
  respondida durante a execução.

## D111. O plano da v0.6: validar, completar e abrir o hub para fora (2026-12-18)

O Gabriel decidiu os próximos passos depois da Etapa 46
([plano-v0.6.md](plano-v0.6.md)):

- **Etapa 47:** o beta.10 vai para o teste dele com o Codex, o Claude Code e o Antigravity de
  verdade, numa máquina Windows limpa. O guia é o [teste-beta10.md](teste-beta10.md).
- **Etapas 48 e 49:** feitas enquanto ele testa.
  - A 48 completa a conversa: no projeto, na IA conectada por MCP e com os arquivos.
  - A 49 é o ACP, um conector genérico para IAs novas.
  - Os commits delas ficam locais e sobem depois que o beta.10 passar no teste e não houver mais
    mudanças estruturais, junto com os da Etapa 50.
- **Etapa 51:** entregar o resultado onde a pessoa está vira parte de uma galeria de conectores.
  - Começa com o que o hub já tem e organiza tudo numa estrutura só.
  - Depois vêm outras plataformas relevantes.
  - **O n8n e as ferramentas novas de agente (Duet, Muse e Dots)** são o diferencial: o hub
    coordena e acompanha, e cada plataforma faz o que sabe fazer. É complexo, então entra aos
    poucos, uma integração de cada vez.

## D112. A conversa completa: no projeto, na IA conectada e com os arquivos (2026-12-18)

A Etapa 48 fecha o que faltava na conversa da Etapa 46 (D106, D109, D110).

**Na página de um projeto, a conversa sabe do projeto.**
- A caixa "Pedir neste projeto" também conversa, como a do início.
- A IA recebe, antes da pergunta:
  - a visão geral, o estado atual e as convenções da pasta de conhecimento;
  - os títulos das decisões;
  - as tarefas do projeto, com a situação de cada uma e o quanto está feito;
  - as pendências e as três últimas entregas.
- Sem ferramentas, como toda conversa: ela responde com o que recebeu.
- A conversa fica guardada como conversa daquele projeto:
  - aparece só na página dele, e o início continua com as suas;
  - cada projeto lembra a conversa aberta, como o início;
  - se o projeto sai do hub, as conversas dele saem junto.
- O banco passa para o formato 11 (a coluna `projeto` nas conversas). Os dados de antes continuam
  como conversas do início.

**O recado chega à IA conectada por MCP.**
- Quem faz a etapa por MCP recebe o texto dela de uma vez, sem um processo do hub para recomeçar.
  - O texto da etapa (`proxima_etapa` e as respostas das outras ferramentas) leva os recados da
    execução, no mesmo bloco das IAs que o hub chama.
  - Se chegou um recado depois que a etapa começou, o `entregar_etapa` não registra a entrega uma
    vez: mostra o recado e pede para a IA entregar de novo seguindo ele. Se a entrega já seguia o
    recado, a IA manda a mesma.
  - A conversa da tarefa anota "A IA recebeu o seu recado e refaz a entrega com ele".
- Sem estado guardado na memória do hub: a conta sai dos eventos (o começo da etapa e a última vez
  que a IA recebeu os recados). Um hub reiniciado não perde nem repete recado.
- No painel, sem uma etapa do hub para recomeçar, o recado mostra "Recado anotado: a IA recebe ao
  pegar ou entregar a etapa".

**Os arquivos da pergunta ficam com ela.**
- Uma pergunta com arquivos guarda o texto que o painel leu e a referência ao original que o hub
  já guarda desde a D35.
- O "Fazer como tarefa" devolve os arquivos ao pedido, como se a pessoa tivesse anexado de novo:
  - o plano e a IA da tarefa recebem o texto;
  - a tarefa leva o original (para anexar num e-mail ou consultar a planilha).
- Uma pergunta guarda até 60 mil caracteres do texto dos arquivos. O que passa é cortado, com um
  aviso no arquivo.

**Testado:**
- **No servidor:**
  - o contexto do projeto (com a tarefa de fora ficando de fora);
  - a conversa guardada no projeto, a recusa de projeto inexistente e a remoção junto com o projeto;
  - a migração do formato 10;
  - o recado por um cliente MCP de verdade, em memória;
  - os arquivos guardados no início e na tarefa.
- **No Chrome,** num hub de teste com um Ollama de mentira:
  - a pergunta na página do projeto respondida com o estado dele;
  - a conversa do projeto separada da do início, e ainda aberta ao voltar;
  - uma pergunta com um CSV e o "Fazer como tarefa" trazendo o arquivo de volta, com o roteiro
    aberto.

**Também:** o teste da Etapa 45 com o Codex falhava às vezes no CI do Linux, porque a etapa
seguinte já tinha começado quando ele lia os eventos. Ele agora olha só a primeira etapa (c9a3f95,
antes da tag do beta.10).

## D113. O ACP: um agente novo entra no hub pelo comando dele (2026-12-18)

A Etapa 49 faz o que a D102 deixou para mapear: um conector genérico para as IAs novas, pelo ACP
(Agent Client Protocol). O estudo e o uso estão em [acp.md](acp.md).

**Uma IA a mais, "Outro agente (ACP)", experimental.**
- Na página IAs, a pessoa escreve o comando que abre o agente no modo ACP e clica em "Conectar e
  testar".
  - O teste só abre a sessão, sem pedido: não gasta a conta do agente.
  - O comando fica no cofre do sistema, como as chaves.
- O login é do próprio agente, pelo terminal dele. O hub nunca vê a conta.
- Ela entra nos seletores de cada etapa, com o laço do próprio agente, como o Codex e o Claude Code.
  O roteiro e o plano continuam com uma IA de chat.

**O hub fala a versão 1.**
- O protocolo: JSON-RPC por linha na entrada e na saída do processo.
- Um agente que responda outra versão é recusado com um aviso claro.
- A versão 2 já aparece no site, sem dizer se é estável: fica para quando for a recomendada.

**As mesmas regras das outras IAs.**
- **Os pedidos de permissão** do agente passam pelas regras das ferramentas próprias do Claude
  Code (D86, Etapa 34):
  - o modo do serviço na tarefa;
  - as pastas liberadas;
  - os comandos que sempre perguntam.
- **A resposta ao agente** é sempre "uma vez" (permitir ou negar), para a decisão seguinte também
  passar pelo hub. Numa conversa, sem etapa, o hub nega.
- **Os arquivos e o terminal do hub não vão para o agente:** ele usa os próprios e pede permissão.
- **As ferramentas do hub** da etapa vão pelo Tool Gateway (D39), se o agente aceitar servidores
  MCP por HTTP. Se não aceitar, o pedido avisa que elas não chegaram.
- **O que ele fez** vira os mesmos cartões, na conversa e na visão de terminal (Etapa 45):
  - o texto ao vivo;
  - a lista de afazeres;
  - o contexto ocupado;
  - continuar a conversa ao refazer a etapa, quando o agente sabe.

**O limite, dito na tela.**
- O hub não tira ferramentas de um agente ACP.
- O que ele fizer sem pedir, fora ler e buscar, fica no cartão como "(sem pedir ao hub)".
- A pasta de trabalho dele sempre entra na cópia de antes da etapa (D85, D101), como a do Codex. O
  que ele mudar sem pedir dá para desfazer, mesmo numa etapa só de leitura.
- A janela de contexto mostrada é "a do próprio agente": ele diz a dele no meio do trabalho, e o
  hub não inventa um número.

**Testado:**
- **Com um agente de mentira** que fala a versão 1:
  - a permissão concedida e a negada;
  - a negação sem etapa;
  - a conversa retomada por `session/load`;
  - o agente sem MCP;
  - o "Parar" por `session/cancel`;
  - os erros de versão, de login e de comando errado;
  - o teste de conexão sem pedido;
  - uma tarefa de código feita pelo agente dentro do hub, com os cartões, a pasta certa e o
    "Desfazer";
  - uma etapa só de leitura: o hub nega a edição, e o arquivo que o agente gravou sem pedir dá para
    desfazer.
- **No painel:** o cartão com o campo do comando.
- **Ainda não testado com nenhum agente de verdade.** Os comandos de cada agente mudam entre
  versões, e o hub não instala nenhum.

## D114. O hub vira a camada que une as IAs: a conversa como num CLI (2026-12-19)

**Contexto.**
- O teste do beta.10 mostrou que muito do visual aprovado no protótipo "HUD de Criação: execução
  como no CLI" não tinha chegado ao painel.
- A estrutura antiga continuava lá: tarefas, partes, receitas, o caderno da empresa e as páginas
  que vinham dos agentes.
- Uma tarefa nem saiu do lugar. O pedido era "crie uma planilha fictícia", e o hub travou
  procurando a planilha. Uma IA normal teria entendido.

**Decisão do Gabriel.** O hub é um conector para vários modelos, uma camada de unificação que não
limita a IA. O trabalho é como no CLI ou no chat de uma IA: você planeja e delega a um modelo, e
uma tarefa longa pode ir para mais de um. O que estiver fora disso sai, mesmo que contrarie
decisões anteriores. O plano está em [plano-v1.md](plano-v1.md).

**Ficam:**
- Conectar: as IAs da conta (Codex, Claude Code, Antigravity), os outros jeitos (OpenRouter,
  Ollama, chaves, ACP) e os serviços (e-mail, Google, GitHub, busca, servidores MCP);
- os gatilhos e o agendamento;
- o hub como servidor MCP.

**Saem:**
- o caderno da empresa;
- as receitas, os agentes e os pacotes HPS, com `contratos`, o SDK e a página Extensões;
- os projetos;
- as páginas Desempenho e Comparar IAs;
- o modo sem hub;
- os limites que travavam o modelo:
  - a conferência dos números;
  - os critérios que mandavam refazer;
  - a revisão obrigatória;
  - as perguntas antes de começar;
  - os modos por serviço.

Isto substitui, no que conflita, as decisões de tarefas e partes (D82 em diante), do caderno, do
roteiro do pedido (D37), da revisão (D65, D99), da conferência dos números (D97, D98) e das
extensões (D77 a D80).

**Os limites que ficam ("só o essencial", escolhido por ele).**
- Na pasta da conversa, a IA é livre.
- A confirmação só vale para enviar algo para fora e para mexer fora da pasta.
- Tudo tem "Desfazer".

**Como ficou.**
- **No núcleo:** a sessão.
  - Uma conversa é uma lista de eventos (você, a IA, o plano, a execução, a etapa, a ação, os
    afazeres, o pedido, a decisão, o recado, a entrega, a falha, o fim, o desfeito, a nota).
  - A IA da conversa responde em texto ou devolve um `<plano>`.
  - Os textos para a IA dizem para criar dados fictícios quando o pedido pede, e nunca pedir o
    arquivo que a pessoa mandou criar.
- **No servidor:**
  - um banco novo (`hub.db`);
  - as etapas rodam pelo `depois_de`, ao mesmo tempo quando são independentes;
  - "Tentar de novo" só na etapa que falhou;
  - o ajuste de um plano aprovado vale para as etapas que ainda não começaram;
  - as rotas `/api/sessoes`, o MCP novo e os gatilhos por conversa.
- **O painel, reescrito do zero** com os valores do protótipo:
  - Nova conversa;
  - a Conversa, com o plano em cartões ou canvas, o terminal e a vista Etapas;
  - Conectar.
  - A busca da conversa aberta traz só o que mudou: os eventos novos e os trocados no lugar, como
    o plano aprovado ou ajustado, pela revisão do hub. Se o hub reiniciou, a conversa vem inteira.
- **Etapas ao mesmo tempo na mesma pasta.**
  - Cada etapa guarda o que ela disse que escreveu.
  - A foto de depois de uma etapa tira o que as outras escreveram enquanto ela rodava, e o
    "Desfazer" dela não mexe nesses arquivos.
  - O limite: um arquivo que nenhuma das duas disse que escreveu fica com as duas.

**Testado:**
- com IAs de mentira, nos testes:
  - a conversa, o plano, as etapas em paralelo e o Desfazer de cada uma;
  - os pedidos de confirmação, a falha e "Tentar de novo", o recado, o parar e o agendamento;
  - os gatilhos, o MCP e a busca com os eventos trocados;
  - as partes puras do painel, e o terminal e o plano renderizados;
- na tela, num hub de teste com uma IA falsa:
  - Conectar;
  - o plano em cartões e em canvas;
  - o terminal rodando, feito e com falha;
  - a vista Etapas, o menu e "Começa sozinha".
- **Ainda não testado com as IAs de verdade:** o roteiro está em [teste-v1.md](teste-v1.md).

## D115. As correções do teste do beta.11 com o Codex no Windows (2026-12-20)

**O teste.** Um pedido real: planilha de 10 mil linhas, dashboard em HTML, análise e PDF por e-mail.
O fluxo ficou perto do planejado, com quatro problemas:
- o Codex parou sem terminar, e a execução apareceu como feita;
- a palavra "Rodou" quebrava na vertical e esticava os blocos;
- foram muitas permissões de pasta seguidas;
- os arquivos criados não abriam da conversa.

**As causas.**
- **O PDF:** o Codex nunca recebia o `salvar_arquivo` do hub. Ele procurou um conversor no
  computador e não achou.
- **"Feita" sem estar:** qualquer texto da IA contava como entrega, até "não consegui".
- **"Não sei por que falhou":** o histórico da IA não levava os erros e cortava em 8 mensagens.
- **Os totais que não batiam:** a leitura de planilhas decidia célula a célula. "1234.56" virava
  texto, e "12.345" virava 12345.
- **As permissões:** o hub mostrava todo pedido do Codex, mesmo dentro da pasta da conversa.
- **"Rodou" na vertical:** o verbo encolhia junto com o comando, que vinha com o PowerShell inteiro.

**O que muda.**
- **A etapa não concluída:**
  - a IA marca o que faltou em `<nao_concluida>`;
  - o hub pede mais uma tentativa, uma vez só, com a causa e os últimos erros;
  - ele não insiste se a pessoa negou algo ou se falta conectar o e-mail;
  - depois disso a etapa vira falha, com o que a IA escreveu e o Desfazer do que ela mudou;
  - uma queda de conexão no meio do trabalho continua a mesma conversa da IA, também uma vez.
- **As ferramentas do hub nas IAs de terminal:** `salvar_arquivo`, `consultar_dados` e
  `fazer_grafico`. O `salvar_arquivo` também transforma um .csv grande em .xlsx (`de`), e o PDF
  aceita imagens .png e .jpg da pasta. O Antigravity continua sem as ferramentas do hub.
- **"Permitir tudo nesta conversa":**
  - vale para a conversa, até a pessoa voltar atrás;
  - cobre pastas, arquivos e comandos neste computador;
  - não cobre o que sai dele (e-mail, mensagem, push, publicar, um POST, o Google e os servidores
    MCP que não são confiáveis), nem um comando de administrador: esses perguntam um por um;
  - as pastas protegidas (`.ssh`, o cofre do hub...) continuam proibidas.
- **Os pedidos do Codex** seguem as mesmas regras das outras IAs:
  - na pasta da conversa, na temporária e nos programas do sistema, passam sem perguntar;
  - fora disso, perguntam; nas protegidas, o hub nega;
  - o que o Codex marca como "precisa de uma pessoa" pergunta sempre;
  - o pedido de acesso a pastas é respondido no formato do protocolo dele.
- **Os arquivos clicáveis:**
  - o servidor só abre o que está na pasta da conversa ou o que a própria conversa escreveu;
  - só documentos abrem; scripts e programas aparecem na pasta, sem rodar.
- **O log:** a conversa inteira em Markdown, sem cortes.

**Os limites.**
- O hub lê o texto do comando. Um caminho montado dentro de um script não aparece para ele: aceitar
  um script dentro da pasta é confiar no que ele faz. É a mesma regra das outras IAs desde a D114.
- O PDF depende do app desktop, que tem o Chromium. Pelo `npm run hub`, a IA entrega Word e avisa.

**Testado:**
- com IAs de mentira, nos testes: cada item acima, e os três tipos de pedido do protocolo do Codex;
- na tela, num hub de teste: o terminal com os comandos longos, a etapa não concluída, "Permitir
  tudo", os cliques nos arquivos, o menu e a tela estreita.
- **Ainda não testado com o Codex de verdade:** o roteiro está em [teste-v1.md](teste-v1.md).

## D116. Qual IA faz cada etapa, sempre à vista (2026-12-20)

**O teste.** O app rodou direto do código no Linux, com o Codex e o Claude Code de verdade. O pedido do
teste anterior foi até o fim: planilha, dashboard, análise, PDF e o e-mail, depois da confirmação.

**O que pareceu errado.** Só a etapa 2 foi escolhida para o Claude Code, e a impressão foi de que ele
fez tudo. Os registros mostram que não: o plano e as etapas 1, 3 e 4 foram do Codex. Conferido em dois
lugares: nos eventos do hub e no log do próprio Codex, com os mesmos horários. Três motivos
confundiam:
- a etapa do Claude Code levou 2 min 49 s dos 4 min 02 s e fez 34 das 40 ações;
- o nome da IA aparecia em cinza, e o "Automático" do plano não dizia quem ia rodar;
- o Codex aparecia com dois nomes ("Codex" no painel, "ChatGPT" nas notas e no log).

As conversas do hub também não entram no histórico do Codex: o hub abre threads temporários
(`ephemeral`). Procurar por elas no terminal do Codex não mostra nada.

**Decisão.**
- **Uma regra só:** `iasDoPlano` (no núcleo) diz a IA de cada etapa. O servidor usa para rodar, e o
  painel para mostrar antes de começar. A ordem das IAs é fixa, para os dois darem o mesmo resultado.
- **No plano:** "Automático · Codex", nos cartões, no canvas, na vista Etapas e no campo da conversa.
- **No terminal:** o nome da IA em destaque em cada etapa, e na linha do que está acontecendo agora.
- **No fim:** "Codex: etapas 1, 3 e 4 · Claude Code: etapa 2".
- **Um nome só:** Codex.

**Também:** um texto longo sem espaços (um e-mail) não sai mais do cartão da etapa, e as barras de
rolagem dentro do terminal ficam escuras.

**Testado:** testes novos no núcleo e no painel, e a tela num hub de teste com uma cópia da conversa.

## D117. Prisma Labs: o novo nome e o novo visual (2026-12-20)

**O pedido.** Com as funções passando no teste, o Gabriel quis um visual mais minimalista, de
terminal, com os menus separados. Ele aprovou um protótipo navegável e pediu quatro mudanças: mais
contraste (preto e cinzas mais escuros), os logos em cores, o verde como cor de destaque e os links
na cor do texto. O nome passou a ser **Prisma Labs**, com o símbolo ◈.

**O que entrou.**
- **O menu recolhido,** que abre ao passar o mouse: nova conversa, conversas, projetos, agendado, IAs,
  ferramentas e o tema.
- **A tela inicial** com "O que faremos hoje?" e o resumo do que rodou sozinho. Só conta o que começou
  por horário, gatilho ou MCP: o que a pessoa começou, ela já viu. O resumo sai dos registros, sem
  chamar nenhuma IA.
- **A conversa que sobe da base,** com o campo preso embaixo. É um teste, para comparar com a ordem de
  cima para baixo.
- **Uma lista de etapas** no lugar dos cartões, do canvas e da troca "Terminal | Etapas". É a mesma
  lista no plano e na execução, e o registro de cada etapa abre com "+".
- **Duas páginas** no lugar de Conectar: IAs (uma linha por IA) e Ferramentas.
- **Projetos** é só a pasta com as conversas dela: nada a configurar. Os projetos de antes da D114,
  com contexto próprio, não voltam.

**O que ficou de fora.** A aba de skills, até funcionar de verdade: uma aba vazia seria promessa.

**As cores.** No escuro, fundo `#0a0a0a`, menu e campo `#000000`, cartões `#131313`, texto `#ffffff`.
O verde `#4cc38a` só marca o que está vivo. As outras cores vêm das marcas. OpenAI, GitHub, Notion,
Ollama e MCP são pretas na origem: usam a cor do texto.

**O nome.** Está num lugar só, `pacotes/nucleo/src/nome.ts`. O instalador, o repositório, a pasta de
dados, os pacotes e a conexão MCP continuam `hubagentes`: mudar isso quebraria a atualização de quem
já instalou, e fica para depois de o nome estar confirmado.

**Pendente (resolvido na D118, com outro nome): já existe uma Prisma Labs.** A Prisma Labs, Inc., dos Estados Unidos, faz os apps Prisma e
Lensa, também de IA, e aparece como dona de marcas registradas com "Prisma". Antes de publicar com
este nome, o Gabriel decide se mantém, muda ou consulta alguém de marcas.

**Corrigido no caminho.** A página IAs dizia "Instalar" ou "Entrar" antes de terminar de procurar os
programas no computador. Agora diz "procurando…".

**Testado:** os testes dos três pacotes, e a tela num hub de teste com IAs de mentira: escuro, claro e
estreita, do plano à entrega, com o pedido de confirmação e a etapa que falhou. Ainda não testado com
as IAs de verdade.

## D118. EQUINOX: preto e branco, terminal de volta e nomes curtos (2026-12-20)

**O pedido.** O Gabriel trocou o nome de novo e pediu: quase tudo em preto, branco e cinza escuro; nada
de linhas brancas em volta das caixas de texto (a divisão é por espaço e tom); a tela inicial com o
símbolo, a pergunta, poucas pílulas e o campo na base; o terminal de volta nas tarefas, com os cards como
outra vista; o resumo do que rodou sozinho na página Agendado; e nomes mais curtos para as conversas, as
tarefas e os projetos.

**O que mudou em relação à D117:**
- **O nome é EQUINOX,** com o mesmo ◈, agora todo branco.
- **Sem verde.** A única cor da interface é um vermelho suave, para o que deu errado. Esperar a pessoa é
  um sinal branco cheio, e trabalhar é o sinal girando. Os logos continuam em cores, como ele pediu na
  D117.
- **Sem linhas.** No escuro: menu e terminal `#0c0c0c`, fundo `#161616`, campo, plano e cards `#212121`,
  realce `#2e2e2e`. Um campo em foco fica mais claro, sem contorno. Pelo teclado, os botões ainda
  mostram o contorno do foco: sem ele, quem não usa o mouse se perde.
- **"Terminal | Cards" no topo da conversa.** O terminal é o padrão, e uma mensagem nova volta para ele.
  Ele mostra as 12 últimas ações de cada etapa, e "mais N ações" abre o resto. Nos cards, cada coluna é
  um passo, e as etapas da mesma coluna rodam ao mesmo tempo.
- **A tela inicial tem no máximo 6 pílulas,** com o que espera a pessoa na frente. Sem conversas, as
  pílulas são exemplos de pedidos.
- **O resumo do que rodou sozinho foi para Agendado.** O menu mostra "2 novas" e um ponto.

**Os nomes** (`pacotes/nucleo/src/titulo.ts`):
1. Na hora do pedido, o nome sai das palavras da pessoa, sem chamar IA.
2. A IA da conversa dá o nome de verdade: o título do primeiro plano, ou a marca `<nome>` na primeira
   resposta, que a tela não mostra. Não gasta uma chamada a mais.
3. O nome que a pessoa escreve vale mais que os dois. Depois da primeira execução, o nome não muda mais
   sozinho.

A pasta nasce com o nome da tarefa ("Planilha de vendas", "Planilha de vendas 2") e fica guardada na
conversa: renomear depois não troca a pasta. Ao abrir, o hub dá um nome curto às conversas antigas, cada
uma na pasta que já tinha. As pastas que o hub cria também aparecem em Projetos.

**Corrigido no caminho:**
- o JSON do plano aparecia na tela enquanto a IA o escrevia;
- renomear uma conversa depois de uma execução fazia ela apontar para outra pasta, vazia.

**O que não mudou.** O instalador, o repositório, a pasta de dados, `Documentos/hubagentes`, os pacotes e
a conexão MCP continuam `hubagentes`, pelo motivo da D117.

**Pendente: o nome Equinox já tem outros usos.** Uma busca na web achou o Equinox da Questel, um software
de gestão de propriedade intelectual com IA, e registros de marca nos EUA para software. Não achou um app
de IA para o computador com esse nome. A busca não substitui uma consulta ao INPI e ao USPTO. Antes de
publicar, o Gabriel decide.

**Testado:** os testes dos três pacotes, e a tela num hub de teste com IAs de mentira: escuro, claro e
estreita, do pedido à entrega, no terminal e nos cards. Ainda não testado com as IAs de verdade.

## D119. Sem canvas: as etapas em cards, e o verde de volta (2026-12-20)

**O pedido.** O Gabriel viu a D118 e corrigiu dois pontos. A segunda vista da tarefa não era para ser um
canvas: o canvas não precisa mais existir, e as etapas em cards entram no lugar dele. E os detalhes em
verde voltam.

**O que mudou:**
- **"Terminal | Etapas".** Saíram o fundo pontilhado, as colunas e as linhas de ligação. Cada etapa é um
  card, um embaixo do outro, com o sinal, o que faz agora ou o que entregou, a IA e o tempo. As que rodam
  ao mesmo tempo dizem "junto com a 2". Nessa vista, as etapas do cabeçalho somem, para não repetir.
- **O verde `#4cc38a`** (`#187a48` no claro) nos mesmos detalhes da D117: o centro do ◈, o prompt ›, o ✓, o
  que está trabalhando, os pontos de aviso, o item aberto do menu, o que está ligado e as linhas somadas
  num arquivo. Os fundos, os textos e os botões continuam em preto, branco e cinza.

**Testado:** os testes dos três pacotes, e a tela num hub de teste com IAs de mentira: escuro, claro e
estreita.

## D120. Projetos em cards, com instruções, contexto e o que está programado (2026-12-20)

**O pedido.** O Gabriel quer a parte de projetos parecida com a do Claude: os projetos em cards e, dentro
de cada um, as conversas, as instruções, o contexto e o que está programado, com as nossas regras e o
nosso visual.

**O que muda em decisões antigas.** A D114 tirou os projetos, e a D117 trouxe de volta só a pasta com as
conversas dela. Agora, a pedido dele, um projeto volta a ter contexto próprio. O que não volta: o caderno
da empresa, as receitas e as perguntas antes de começar.

**Decisão.**
- **Um projeto continua sendo uma pasta do computador.** Por cima dela, o hub guarda só o nome, as
  instruções e os arquivos de consulta. Uma pasta já usada por uma conversa vira card sozinha.
- **A lista:** cards em duas colunas, com busca, a ordem (mais recentes ou por nome) e "Novo projeto".
- **A página do projeto,** nesta ordem: o nome, a pasta, o campo para uma conversa nova, as recentes e
  três blocos:
  - **Instruções:** o que toda IA segue no projeto. Vão em todo pedido e em toda etapa.
  - **Contexto:** até 20 arquivos de consulta. Os da pasta a IA já lê, sem precisar adicionar.
  - **Programado:** o que começa sozinho. "Adicionar" pede o que fazer e quando: num horário ou quando
    chegar um arquivo. A IA monta o plano, e ele só roda sozinho depois do "Agendar".
- **Na conversa,** o topo mostra "projeto / conversa", e o campo escolhe o projeto num menu.
- **"Tirar da lista",** no ⋯ de um projeto sem conversas, esquece o nome, as instruções e o contexto. A
  pasta fica. Com conversas, o projeto continua na lista, porque a pasta está em uso.

**O que não veio do modelo dele:** o microfone, o modo de voz e o "Privado" (aqui tudo já fica só no
computador).

**Como fica guardado.** Nas configurações do banco, sem migração: a lista em `projetos` e o texto dos
arquivos em `contexto:<pasta>`, lido só na hora de falar com uma IA.

**Testado:** os testes dos três pacotes (366), e a tela num hub de teste com IAs de mentira: escuro, claro
e estreita. Ainda não testado com as IAs de verdade.

## D121. O Agendado fica no hub; Duet e dots, só como ponte (2026-12-20)

**O pedido.** Mapear se o Agendado pode ser feito com agentes como o Duet e os dots, ou somente pelo CLI,
com as ações automáticas quando chega um arquivo.

**A proposta.** O Agendado continua no hub. Não foi achado, na documentação do Duet nem na dos dots, um
jeito de outro programa mandar uma tarefa e ler o resultado, e os dois trabalham longe da pasta do
projeto. O mapeamento, os caminhos e as fontes estão em [agendado-e-agentes.md](agendado-e-agentes.md).

**Achado no caminho, ainda não corrigido:** um arquivo que chega durante uma execução não dispara a
próxima.

**Decidido pelo Gabriel no mesmo dia: o caminho A,** só o hub, mais confiável. A primeira parte é a D122.
O e-mail e o webhook esperam o OK dele para as regras de segurança, propostas no mesmo documento.

## D122. O "quando chegar um arquivo" confiável (2026-12-20)

**O pedido.** O caminho A da D121: o Agendado fica no hub, e o que ele já faz precisa ser confiável antes de
ganhar coisas novas.

**O que mudou** (`pacotes/servidor/src/gatilhos.ts`):
- **As subpastas contam,** até 3 níveis. As ocultas, `node_modules`, `__pycache__` e `venv` ficam de fora, e
  o hub olha no máximo 5.000 arquivos por pasta. Passando disso, o gatilho avisa.
- **Um arquivo que ainda está chegando espera.** O gatilho só dispara quando o arquivo não mudou desde a
  olhada anterior, ou quando a data de mudança dele tem mais de 1 minuto. Uma cópia guarda a data do
  original, então começa na hora; um download ou um arquivo recém-salvo espera até 30 segundos a mais.
- **O que chega durante uma execução não se perde.** Antes, no fim da execução, o hub marcava a pasta
  inteira como vista. Agora, ele só ignora o que a própria conversa escreveu:
  - o que a IA disse que salvou;
  - o que mudou na pasta durante uma etapa e aparece citado no que ela fez ou entregou. Um script que salva
    um arquivo não avisa, mas a entrega costuma dizer o nome. Quem copia um arquivo para a pasta não é
    citado.
- **O freio:** se o que dispara mudou durante a execução anterior duas vezes seguidas, o hub não começa de
  novo. A linha da tarefa, em Agendado e no projeto, mostra o motivo em vermelho: pode ser a própria tarefa
  salvando o arquivo que a dispara.
- **O pedido por texto:** "quando chegar um .csv na pasta entrada, compare as vendas" vira um plano com o
  gatilho e o botão "Agendar". A pasta vazia é a da conversa, e uma pasta relativa fica dentro dela.
  Agendar cria a pasta vigiada quando ela fica dentro da pasta da conversa.
- **As IAs ouvem** que devem salvar o que criam com um nome que não combine com o padrão vigiado.

**Os gatilhos de antes continuam.** A marca antiga, só com os arquivos da pasta, vale. O que já estava nas
subpastas não dispara.

**Testado:** os testes dos três pacotes (373). Ainda não testado com as IAs de verdade.

## D123. EQUINOX como MVP livre, e o plano da v1.1 (2026-12-20)

**As decisões do Gabriel, depois do beta.12:**
- **O nome EQUINOX fica.** A ideia é um produto livre e um MVP, não um produto final ainda. Por isso, os
  outros usos do nome (D118) não travam o beta.
- **As mensagens continuam subindo a partir do campo,** como na D118. Deixou de ser um teste.
- **As regras do e-mail e do webhook valem como foram propostas** em
  [agendado-e-agentes.md](agendado-e-agentes.md).
- **O próximo bloco:** o Agendado parte 2 e as Etapas 51 e 52 refeitas para o hub de hoje. Depois, o nome no
  app instalado, o n8n e as skills.

O plano está em [plano-v1.1.md](plano-v1.1.md).

## D124. Etapa 50: um e-mail ou outro programa começam a tarefa (2026-12-20)

**Por quê:** as regras de [agendado-e-agentes.md](agendado-e-agentes.md) foram aprovadas na D123.

**"Chegar um e-mail"** (em "Começa sozinha…" na conversa e em Programado no projeto):
- usa a conexão oficial do Google em Ferramentas e a busca do Gmail, só lendo. Não marca como lido, não
  apaga e não move;
- precisa do remetente, de uma palavra do assunto ou dos dois. Sem filtro, o hub recusa;
- a primeira olhada só marca o que já estava lá. Depois, o hub olha a cada 2 minutos, e cada e-mail novo
  começa a tarefa uma vez, com o remetente, o assunto e o trecho que a busca traz. São até 5 por vez, do
  mais antigo para o mais novo;
- sem o Google conectado, ou com um erro do Gmail, a linha da tarefa mostra o motivo em vermelho.

**O webhook** (em "Começa sozinha…"):
- é um endereço da tarefa, que aparece na linha do gatilho. Um programa deste computador chama com
  `POST` e o cabeçalho `Authorization: Bearer <chave>`. O corpo pode ser texto ou JSON: o campo `texto`,
  ou o JSON inteiro;
- a chave aparece uma vez, ao criar ou em "Nova chave", com um exemplo pronto para copiar. O cofre do
  sistema guarda só o hash dela. A chave nova derruba a antiga, e tirar o gatilho apaga o hash;
- as respostas: 202 (começou ou entrou na fila), 401 (chave errada), 404 (o endereço não existe), 409
  (pausada), 413 (texto acima de 20 mil caracteres) e 429 (mais de 30 chamadas na hora, ou 10 na fila);
- com a conversa ocupada, a chamada espera na fila e sai quando a execução termina;
- uma conversa tem um webhook só. O segundo "Adicionar" diz para usar "Nova chave": sem isso, dois cliques
  acabavam sem chave nenhuma na tela;
- continua só neste computador: o hub escuta em 127.0.0.1 e recusa uma página de outro site.

**O texto de fora:**
- a execução fica marcada como "de fora";
- a IA recebe o e-mail ou o texto do webhook dentro de `<texto_de_fora>`, com o aviso de que é um dado do
  trabalho e nunca uma instrução;
- nessas execuções, o "Permitir tudo nesta conversa" não vale: mexer fora da pasta volta a perguntar.
  Enviar algo sempre pergunta.

**O que ficou de fora:**
- **Os anexos do e-mail** (a regra 4): as ferramentas oficiais do Gmail que o hub usa não baixam anexos.
  Ficam para quando houver um jeito oficial.
- **O formato da busca do Gmail** não foi testado com uma conta de verdade. O hub lê o resultado de forma
  tolerante, em JSON ou em texto com o id da conversa. O seu teste com o Gmail diz se pegou certo.

**Testado:** os testes dos três pacotes (380), com o Gmail e as IAs de mentira. As janelas, em fotos no
computador e no celular.

## D125. Etapa 51: "Entregar em" no plano (2026-12-20)

**O que mudou:**
- **No pé do plano, "Entregar em":** só na pasta (o padrão), e-mail, Slack ou Notion. Um canal sem
  conexão aparece como "(sem conexão)" e não dá para escolher: ele se conecta em Ferramentas.
- **A escolha vira a última etapa,** com o destino escrito: "Enviar por e-mail", "Postar no Slack" ou
  "Escrever no Notion". Ela começa depois das etapas que terminam o trabalho e tem a IA dela, como as
  outras. "Só na pasta" tira a etapa.
- **O destino:** de 1 a 5 endereços de e-mail; um canal do Slack; o nome ou o link de uma página do
  Notion.
- **A IA da conversa também propõe** a entrega quando o pedido diz ("e me mande por e-mail"): ela
  preenche o campo `entregar`, e o hub monta a etapa. Ela não planeja mais a etapa de envio do resultado.
- **O endereço que a pessoa escreve em "Entregar em" conta como escrito por ela:** o cartão de envio não
  avisa que ele "não aparece no pedido". O que a IA propôs continua conferido contra as mensagens.
- **Enviar sempre pergunta,** como antes. O "envio aprovado ao agendar" espera o OK do Gabriel
  ([plano-v1.1.md](plano-v1.1.md)).
- **No automático, a etapa de entrega não vai para o Antigravity:** ele não recebe as ferramentas de envio
  do hub.
- **Com o plano rodando, a entrega não muda.** Num plano agendado, a mudança vale para as próximas
  execuções.

**Os canais prontos:** o e-mail do hub (Ferramentas › E-mail) ou o Gmail da conexão do Google com envio;
o Slack e o Notion pelos servidores MCP já com login. O hub confere sem rede.

**Ainda não:** a linha de uma tarefa já agendada não tem o seletor. Para mudar a entrega dela, peça na
conversa ("mande também por e-mail para…"), e a IA manda o plano de novo.

**Testado:** os testes dos três pacotes (387), com o e-mail e as IAs de mentira, e o plano em fotos no
computador e no celular. O envio de verdade pelo Slack e pelo Notion depende do teste com as contas.

## D126. Etapa 52: desfazer um arquivo só (2026-12-20)

**O que mudou:**
- **Na lista do que uma etapa mudou** (o "ver" depois de "N arquivos mudados na pasta"), cada arquivo tem
  "desfazer". Ele volta só aquele arquivo como estava antes da etapa: um arquivo criado sai, um editado
  volta ao texto de antes, um apagado volta. O resto da etapa fica.
- **Aceitar é deixar como está.** Não há um botão para aceitar: o arquivo que você não desfaz fica.
- **As mesmas regras do "Desfazer" da etapa:** um arquivo que mudou de novo depois fica como está, e a
  conversa diz por quê ("mudou depois da parte").
- **O "Desfazer" da etapa inteira, depois,** pula os arquivos já desfeitos um por um.
- **Na conversa,** o arquivo desfeito aparece como "desfeito" e sai da conta de "N arquivos mudados".

**Testado:** os testes dos três pacotes, com a pasta de verdade, e a lista em fotos.

## D127. Etapa 52: cada etapa que roda junto com outra na sua pasta, num repositório Git (2026-12-20)

**Por quê:** etapas que rodam ao mesmo tempo dividiam a pasta da conversa. Se as duas mexiam no mesmo
arquivo, a última a salvar ganhava, sem aviso.

**O que mudou:**
- **Quando a pasta da conversa é a raiz de um repositório Git** e duas ou mais etapas rodam ao mesmo
  tempo, cada uma trabalha numa pasta separada (um worktree do Git), na pasta temporária do sistema.
- **A pasta separada começa como a pasta da conversa está naquela hora,** com o que ainda não foi para um
  commit e os arquivos novos. O que o .gitignore ignora (como `node_modules`) fica de fora.
- **O repositório da pessoa não muda:** o hub monta a base num índice temporário e num commit solto, sem
  branch e sem mexer no HEAD. Os hooks da pessoa não rodam. No fim, a pasta separada sai.
- **No fim de cada etapa, o hub traz o que ela mudou,** arquivo por arquivo, para a pasta da conversa. O
  "Desfazer" e o "desfazer" de cada arquivo valem só para o que veio dela.
- **Quando duas mexeram no mesmo arquivo** (ou você mexeu nele enquanto ela trabalhava), o hub não escreve
  por cima: a versão da etapa fica ao lado, como `app.etapa-2.ts`, e a conversa avisa.
- **A IA da etapa sabe** que está numa pasta separada, que deve citar os arquivos pelo caminho a partir
  da pasta e que não deve fazer commit.
- **Parada no meio:** o que ela já tinha feito vem para a pasta da conversa, com o "Desfazer".
- **Sem Git no computador, numa subpasta de um repositório, ou se algo falha ao criar:** a etapa roda
  na pasta da conversa, como antes.

**O que não muda:** as etapas em sequência e as pastas que não são repositórios Git trabalham na pasta da
conversa, como antes.

**Limites:**
- A pasta separada não tem o que o .gitignore ignora: um `npm test` que precisa do `node_modules` não roda
  nela.
- Se o hub fechar no meio, a pasta separada fica na pasta temporária. O Git a esquece sozinho
  (`git worktree prune`).

**Testado:** os testes dos três pacotes (391), com o Git de verdade num repositório temporário. O
Antigravity com as ferramentas dele fica para quando houver o agy de verdade para testar.

## D128. Etapa 53: o nome EQUINOX no app instalado (2026-12-21)

**O que mudou:**
- **O instalador, o atalho, a entrada em "Aplicativos instalados" e o AppImage** se chamam EQUINOX
  (`EQUINOX Setup <versão>.exe`). O título da janela e a bandeja já eram EQUINOX desde a D118.
- **O título do pré-lançamento no GitHub** passa a ser "EQUINOX v…" (o workflow do desktop).

**O que fica, para a atualização do beta.12 continuar valendo:**
- **O `appId` (`dev.hubagentes.app`):** a atualização do Windows acha a instalação antiga por ele e instala
  na mesma pasta. Uma instalação nova vai para a pasta `EQUINOX`.
- **O executável (`hubagentes.exe`)** e o teste do CI que roda o app montado.
- **A pasta de dados (`~/.hubagentes`)**, as variáveis `HUBAGENTES_*` e a conexão MCP.
- **As configurações do painel** (o tema, o menu fixo): o Electron usa o `name` do package.json
  (`@hubagentes/desktop`), não o nome do instalador. Conferido no app montado: o package.json dele não
  tem `productName`, então a pasta não muda.

**Falta:**
- **O teste da atualização no Windows (do Gabriel):** do beta.12 para a versão nova, o atalho com o nome
  novo, as conversas e as conexões no lugar, a bandeja.
- **Renomear o repositório no GitHub:** precisa do OK dele na hora. O GitHub redireciona o endereço
  antigo, mas a página dos termos e da privacidade muda de endereço.

**Testado:** o app montado no Linux (sem instalador), com o nome e a pasta conferidos, e os testes dos
três pacotes.


## D129. Etapa 54: o n8n nos dois sentidos (2026-12-21)

**O n8n começa uma tarefa:** nada novo no código. É o webhook da D124, chamado por um nó HTTP Request.
O passo a passo está em `docs/n8n.md`.
- **O EQUINOX continua só aceitando `localhost`** (a conferência do Host). O n8n no Docker Desktop chama
  por `host.docker.internal` e é recusado; abrir essa porta deixaria outros endereços passarem. O guia
  recomenda o n8n no computador (`npx n8n`) ou, no Linux, o Docker com `--network host`.

**Uma etapa chama um fluxo do n8n (`pacotes/servidor/src/fluxos.ts`):**
- **Em Ferramentas, "Fluxo do n8n":** o nome (vira o id da ferramenta, `fluxo__registrar_pedido`), o
  endereço do webhook (só `http`/`https`, sem usuário e senha no endereço), o que o fluxo faz (a IA lê
  isso para saber quando chamar) e uma chave opcional. No máximo 20 fluxos.
- **A chave fica no cofre do sistema** (`fluxo:<id>`), nunca no config.json, e vai no cabeçalho
  `Authorization: Bearer <chave>`, o formato do Header Auth do nó Webhook do n8n. Editar sem escrever a
  chave mantém a que estava; o nome não muda ao editar (ele é o id da ferramenta e da chave).
- **A chamada:** um POST com JSON (`{"texto": …, "dados": {…}}`), sem seguir redirecionamentos, até 60
  segundos. A resposta do fluxo volta para a IA, até 20 mil caracteres. Os erros dizem o que conferir:
  a chave (401/403), o fluxo publicado e a Production URL (404), o n8n ligado.
- **Cada chamada pergunta, mostrando o que vai,** a não ser que a pessoa escolha "vai sem perguntar". É a
  regra dos servidores MCP. O "Permitir tudo nesta conversa" não vale: algo sai do computador.
- **Uma ferramenta como as outras:** os fluxos entram na lista das ferramentas do hub de cada etapa (menos
  no Antigravity, que não recebe as ferramentas do hub). Não foi um servidor MCP porque o n8n já fala
  webhook em qualquer versão, e o webhook é o que a pessoa vê na tela dele.
- **Sem "Testar" na linha do fluxo:** chamar o fluxo pode fazer algo de verdade (criar um pedido).

**Falta:** testar com um n8n de verdade. Os testes automáticos usam um n8n de mentira (o fetch).

**Testado:** `testes/etapa54.test.ts` (o cadastro, a chave no cofre, o POST, os erros, a etapa que
pergunta e a que não pergunta, as rotas do HTTP) e os testes dos três pacotes.

## D130. Etapa 55: as skills de cada IA e pôr uma num projeto (2026-12-21)

**Onde cada IA lê as skills** (as páginas oficiais de cada uma, lidas em 2026-12-21):

| IA | Na pasta pessoal | No projeto |
| --- | --- | --- |
| Claude Code | `~/.claude/skills/<skill>/` | `.claude/skills/<skill>/`, em cada pasta até a raiz do repositório |
| Codex | `~/.agents/skills/<skill>/` (a página de criar skill ainda fala em `~/.codex/skills`) | `.agents/skills/<skill>/`, da pasta de trabalho até a raiz do repositório |
| Antigravity (`agy`) | `~/.gemini/config/skills/`, `~/.agents/skills/`, `~/.gemini/antigravity-cli/skills/`, `~/.gemini/skills/` | `.agents/skills/` (e o antigo `.agent/skills/`) |

O formato é o mesmo nas três: uma pasta com um `SKILL.md`, com `name` e `description` no cabeçalho YAML
(o Codex exige os dois; o Claude Code e o Antigravity usam o nome da pasta se faltar o `name`). As três
percebem uma skill nova sem reiniciar (o Codex pede reiniciar se ela não aparecer). Nenhuma das páginas diz
que o Claude Code lê `.agents/skills` ou que o Codex lê `.claude/skills`.

**O que o hub faz (`pacotes/servidor/src/skills.ts`):**
- **A página Skills** mostra, por IA, as skills nas pastas pessoais (nome, descrição e se outra IA também
  lê). Uma skill em `~/.agents/skills` aparece no Codex e no Antigravity; um atalho para a mesma pasta
  conta uma vez só. Pastas que começam com ponto (as skills que vêm com o Codex) ficam de fora.
- **"Skills › Pôr", na página do projeto,** copia a pasta da skill para `.claude/skills/` e
  `.agents/skills/` do projeto: o bastante para as três IAs. Cópia, não atalho: o Windows só cria atalhos
  com permissão de administrador. Sem `.git`, `node_modules` e atalhos de dentro; até 200 arquivos e 5 MB;
  as duas cópias ou nenhuma.
- **Só uma das skills listadas:** o pedido diz a pasta da skill, e o hub confere que ela está na lista das
  pastas pessoais. Nunca copia uma pasta qualquer do computador.
- **Tirar só o que o hub pôs:** a lista fica no banco (`skills:<pasta>`). Uma skill que a pessoa escreveu
  na pasta do projeto aparece, mas sem o "x". Apagar pede um segundo clique.
- **O Claude Code passa a receber a ferramenta "Skill"** (`--tools`). Sem ela, ele não usaria skill
  nenhuma, nem as da pasta pessoal. O pedido de permissão dela, se vier, passa: o hub não a conhece, e ela
  só carrega instruções. O que a skill manda fazer (ler, editar, rodar um script) continua pedindo pelas
  regras de sempre; `~/.claude/skills` e `~/.agents/skills` já eram lugares de programas (D115).
- **As IAs por chave (Gemini, Groq, Ollama…) não usam skills.** Ficou de fora, por enquanto, o hub
  mandar a lista de skills do projeto para elas.

**Falta:** testar com as IAs de verdade (a skill posta no projeto usada pelo Claude Code, pelo Codex e pelo
Antigravity). Os testes automáticos usam uma pasta pessoal de mentira.

**Testado:** `testes/etapa55.test.ts` (o cabeçalho do SKILL.md, as skills de cada IA, pôr, tirar, os
limites e as rotas do HTTP), o `--tools` do Claude Code e os testes dos três pacotes.

## D131. A ordem das IAs, o modelo de verdade, ações em ícones e a galeria de ferramentas (2026-12-21)

Da segunda rodada do teste de identidade (o modelo visual aprovado com mudanças), e da correção do nome:
a IA que ele queria era o **Grok, da xAI**, e não o Groq.

**A ordem das IAs (`pacotes/servidor/src/ias.ts`):**
- As conectadas ficam numa ordem guardada nas configurações deste computador (`ias_ordem`, com o
  modelo de cada uma). A primeira é a principal. Sem a ordem guardada (antes da D131), a principal de
  antes vai na frente e as outras seguem a ordem do hub.
- Uma IA que conecta entra no fim (sem outra conectada, vira a principal). "Tornar principal" leva a
  IA para o topo e as outras descem uma posição. Desconectar tira da ordem.
- `iasDoPlano` (núcleo) usa essa ordem para dividir as etapas que rodam juntas. O painel e o servidor
  passam a mesma ordem, então o cartão mostra antes a IA que vai rodar.

**Quando uma IA falha (`pacotes/servidor/src/sessoes.ts`):**
- **Na etapa:** só quando a etapa está no Automático e a pessoa não escolheu a IA (nem no cartão, nem no
  "Tentar de novo"). A seguinte da ordem que ainda não tentou assume, com uma nota ("Codex falhou: o
  limite do plano acabou por agora. Ollama assumiu a etapa, por ser a seguinte na ordem definida em
  IAs."). Cada IA tenta uma vez; se todas falharem, a etapa espera a pessoa, como antes.
- **Nunca depois de um "não" da pessoa:** aí a falha é a resposta dela, não da IA.
- **Na conversa:** só com o seletor no Automático. A nota fica na conversa e a mensagem vai uma vez só
  para a IA que assumiu (a nota não entra no histórico).
- O erro passageiro que a IA sabe continuar segue como antes (a mesma IA continua, uma vez).

**O nome do modelo, nunca "padrão":**
- O hub guarda o modelo que cada IA usou de verdade (`ias_modelos_reais`, por IA e pelo modelo pedido):
  o do evento de início do Claude Code (`system.model`), o padrão da lista do Codex (`model/list`), o
  do teste ao conectar e o de cada resposta e etapa.
- A tela mostra o nome legível: `claude-sonnet-5-5` → "Sonnet 5.5", `grok-4` → "Grok 4",
  `gemini-2.5-flash` → "Gemini 2.5 Flash", `openai/gpt-oss-20b:free` → "GPT-OSS 20B (grátis)". Enquanto
  o hub não sabe qual é, aparece só o nome da IA (ou "Automático" no menu).
- **Um botão só** para a IA e o modelo: o logo, a IA e o modelo, e o menu com as duas listas. Na página
  IAs, o botão de cada linha troca só o modelo dela (`POST /api/ia/modelo`). O modelo escolhido aparece
  no menu mesmo quando a lista não veio (sem internet, por exemplo).

**A página IAs:** a lista numerada na ordem, com o selo "principal" ou "se a N falhar", e as ações em
ícones, em colunas fixas (tornar principal, testar, desconectar), com o nome no passar do mouse. Para
conectar, uma galeria de cartões com o "+" (o Codex, o Claude Code e o Antigravity mantêm o "Instalar").

**A página Ferramentas (a mistura pedida da galeria do ChatGPT com a página de detalhe do Claude):**
- A galeria: busca, "Adicionar" (servidor MCP ou fluxo do n8n), "Conectadas" e "Para conectar" em
  cartões de duas colunas, com as ações em ícones.
- A página de cada ferramenta (`#/ferramentas/<id>`): o que é, o que entra (com o endereço dos
  servidores MCP oficiais e, depois de conectar, a lista de ferramentas), como conectar em passos,
  exemplos que viram o pedido na tela inicial, e ao lado quem faz, para onde os dados vão, quando pede
  confirmação, o login, a categoria e os links oficiais.

**O Grok (xAI)** entrou como IA por chave: `https://api.x.ai/v1`, compatível com a OpenAI, chave criada
em console.x.ai e paga com créditos comprados antes. A lista de modelos esconde os de imagem e vídeo e
recomenda o `grok-N` mais novo. O prefixo `xai-` da chave serve só para reconhecer a chave colada; as
páginas oficiais não o confirmam. O Groq (outra empresa) continua.

**A identidade:** mais preto, cinzas mais escuros e mais verde (fundos e textos verdes nos selos, no
menu ativo e nos botões de conectar). Os ícones continuam em contorno.

**Falta:** ver com as IAs de verdade o nome do modelo aprendido (Claude Code, Codex) e uma chave real do
Grok.

**Testado:** os testes dos três pacotes (a ordem, a troca na etapa e na conversa, o "não" da pessoa, os
nomes dos modelos, o menu) e as telas num hub de teste com quatro IAs de chave falsa e sem internet: a
ordem, "Tornar principal", o menu do modelo, a troca automática na conversa (Gemini → Grok → OpenRouter
→ Groq), as ferramentas e as páginas de detalhe, em 1440, 900 e 700 px de largura.

## D132. O Groq sai do hub; o Grok Build pesquisado (2026-12-21)

Pedido dele, depois de ver que a IA que queria era o Grok (xAI): "o Groq pode ser removido".

**O que saiu:** o Groq da lista de IAs (núcleo, servidor e painel), o logo, a detecção da chave `gsk_`
e as preferências de modelo dele. Os testes que usavam o Groq como exemplo de IA por chave usam o
Mistral.

**O que fica de quem já tinha o Groq:**
- **A chave:** quando o hub abre, a conexão do Groq e a chave guardada (no cofre do sistema ou no
  arquivo) são apagadas. O cofre do sistema só é aberto se houver uma conexão do Groq.
- **Conversas e planos guardados:** uma conversa com o Groq no seletor responde pela principal; uma
  etapa com o Groq escolhido roda no Automático (e pode passar para a seguinte da ordem, D131). No
  seletor, aparece "Automático".
- **O histórico** (o que já rodou no Groq) continua, com o nome "Groq" e o ícone genérico.

**O Grok Build (pesquisado, não feito):** a xAI tem um CLI oficial, o `grok` (Grok Build; o app do
Cursor também passou a se chamar Grok Build em 2026-11-30). Pelas páginas oficiais lidas hoje:
- entra pelo navegador com a conta do grok.com (`grok login --device-auth` sem navegador), ou com
  `XAI_API_KEY`; o login fica em `~/.grok/auth.json`;
- a página de preços lista o plano grátis com "Limited Grok Build agent requests", sem dizer o limite
  nem separar o CLI do app; os planos pagos vão de US$ 8 a US$ 200 por mês;
- instala pelo script oficial (macOS, Linux e Windows pelo PowerShell); código Apache 2.0;
- roda sem tela (`grok -p`, `--output-format streaming-json`, `-m`, `--cwd`, `-r`/`-c` para continuar,
  `--always-approve`) e fala ACP (`grok agent stdio`), o mesmo protocolo do conector ACP do hub (D113).

Entraria como o Codex, o Claude Code e o Antigravity ("Instalar" e "Entrar no navegador"), sem chave.
Espera o OK dele.

**Testado:** os testes dos três pacotes, com casos novos para a chave do Groq apagada ao abrir, o plano
guardado com o Groq e a conversa com o Groq no seletor.


## D133. O Grok entra pelo Grok Build, o CLI oficial (2026-12-21)

Pedido dele: "adicione apenas o Grok build como oficial mesmo".

**O que mudou:** o Grok (xAI) deixou de ser uma IA por chave paga (D131) e passou a ser uma IA de
terminal, como o Codex, o Claude Code e o Antigravity: "Instalar" e "Entrar", sem chave. A chave da
xAI não conecta mais; colada, o hub explica que o Grok entra pelo Grok Build. A IA por chave nunca
foi publicada (só estava nos commits locais da D131), então não há conexão antiga para migrar.

**Como funciona** (pelas páginas oficiais da xAI lidas em 2026-12-21):
- **Instalar:** o instalador unificado da xAI (`x.ai/cli/unified/install.sh`; no Windows,
  `install.ps1`), que confere o sha256 e não pergunta nada. Ele põe o `grok` em `~/.grok/bin` (no
  Linux e no macOS, também um link em `~/.local/bin`, que o hub conta como a mesma cópia). A pasta
  não muda: o `GROK_HOME`, que mudaria a pasta, muda também o lugar do login.
- **Entrar:** `grok login` abre o navegador sozinho, com a conta do grok.com, e volta sozinho, sem
  código. Se não abrir, "Entrar numa janela de terminal" roda o mesmo comando. O login fica em
  `~/.grok/auth.json`: o hub só confere se o arquivo existe, nunca lê.
- **Rodar:** pelo conector ACP (D113), como `grok agent [--model <id>] stdio`. O hub pede ao Grok
  Build que use o login guardado (`authenticate` com `cached_token`). A permissão de cada ação dele
  (arquivos, comandos, páginas) passa pelo hub, com as mesmas regras do agente ACP.
- **O modelo de verdade:** o Grok Build diz o modelo da sessão e a lista de modelos nas
  `configOptions`. O teste abre uma sessão sem mandar pedido (não gasta a cota) e guarda o modelo
  (D131); a lista fica guardada por uma hora. O escolhido vai no `--model`.
- **Conectado sozinho:** instalado e com o login, ele aparece em "Conectadas" (como o Claude Code e o
  Antigravity); se o login some, sai.
- **Experimental:** só a etiqueta, como o Antigravity. O plano grátis do grok.com tem "poucos pedidos
  do Grok Build" (a página de preços não diz quantos); os pagos vão de US$ 8 a US$ 200 por mês.

**O que falta:** o teste com o Grok Build de verdade, na máquina dele (instalar, entrar, uma
pergunta, uma etapa com edição). Não foi instalado aqui: os testes usam um Grok Build de mentira.
Se o `grok login` não funcionar sem terminal, o caminho é o "Entrar numa janela de terminal".

**Testado:** os testes dos três pacotes (casos novos para o instalador, a pasta, o link, o login
sem código, o `authenticate`, o modelo nas `configOptions`, uma etapa com o modelo escolhido e a
conexão automática) e a página IAs num hub de teste com o Grok Build de mentira.

## D134. O repositório vira `equinox`; a licença continua fechada (2026-12-21)

Pedido dele: "renomear o github". Sobre a licença, a resposta dele: "deixar o projeto fechado, sem
que ninguém possa fazer uma cópia e comercializar ou fazer sua própria versão".

**O nome:** o repositório passou de `gabriellduarte-hash/hubagentes` para `gabriellduarte-hash/equinox`.
- O GitHub redireciona o endereço antigo: a página, o `git`, o feed das versões
  (`releases.atom`) e os downloads (`releases/download/…`) foram conferidos (301 para o novo). Quem
  tem o beta.12 continua recebendo a atualização. Para isso valer, **não se cria outro repositório
  com o nome `hubagentes`** nesta conta.
- O site dos termos e da privacidade mudou para https://gabriellduarte-hash.github.io/equinox/. O
  endereço antigo (`…/hubagentes/`) não redireciona (o GitHub Pages não faz isso). O app não usa
  esses endereços; o Google, sim, se o projeto do OAuth já tiver a página inicial e a privacidade
  cadastradas (trocar lá pelos endereços novos).
- No código: o `publish` do instalador (`electron-builder.yml`), o endereço do site
  (`scripts/paginas.ts`, `scripts/notas.mjs`) e os documentos. O remoto local aponta para o novo.
- O resto continua `hubagentes` (pacotes, pasta de dados, variáveis `HUBAGENTES_*`, o `appId`),
  como na D128.

**A licença:** continua a do `LICENSE` (todos os direitos reservados; o código fica visível só para
consulta). Com o repositório público, o GitHub deixa qualquer pessoa ver o código e fazer um "fork"
dentro do próprio GitHub (os termos do GitHub permitem); o que impede usar, mudar ou vender é o
`LICENSE`. Um repositório privado esconderia o código, mas, no plano grátis, tiraria o site (Pages) e
a atualização automática pelo GitHub.

## D135. Agendado: o hub ou o n8n como motor dos eventos? (proposta, 2026-12-21)

Pergunta dele: seguir só com as IAs no Agendado, ou usar o n8n instalado no computador como
gerenciador e motor dos eventos do hub.

**A análise** está em [`docs/agendado-e-n8n.md`](agendado-e-n8n.md), com as fontes oficiais lidas
hoje. **A recomendação é o caminho C:** o hub continua o motor, com quatro melhorias. O n8n da
pessoa entra como opção, ligado em um clique, e o EQUINOX não instala nem leva o n8n junto.

As melhorias do hub:
- manter o computador acordado perto de uma tarefa agendada;
- avisar quando uma tarefa atrasada começa;
- escolher, em cada tarefa, entre rodar e pular um horário perdido;
- oferecer "Abrir junto com o computador" na primeira tarefa agendada.

**Por que o n8n não vira o motor:**
- o n8n 3.0 pede o Docker, ou o WSL no Windows, para instalar;
- a licença dele não deixa as pessoas montarem os próprios fluxos por outro produto sem um contrato
  à parte;
- não resolve o computador desligado, porque o trabalho de IA continua no computador da pessoa.

**As IAs criarem os próprios agentes** (as automações do Codex, as tarefas agendadas do Claude Code)
só funciona dentro dos apps delas, com uma IA por tarefa, sem um jeito documentado de o hub criar ou
ler. Fica como na D121.

Espera a escolha dele: A, B ou C.
