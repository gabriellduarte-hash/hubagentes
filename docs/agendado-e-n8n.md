# Agendado: o hub continua o motor, ou o n8n passa a ser?

Análise feita em 2026-12-21, a pedido do Gabriel (D135). Continua o mapeamento da D121
([agendado-e-agentes.md](agendado-e-agentes.md)), que comparou o hub com o Duet, os dots e as rotinas
do Claude Code.

**A pergunta:** os eventos agendados seguem só no hub, com as IAs fazendo o trabalho, ou o n8n,
instalado no computador, passa a ser o gerenciador dos eventos e o motor deles dentro do hub?

## A resposta curta

**Recomendação: o hub continua o motor; o n8n entra como opção, para quem já usa (caminho C).**

Pôr o n8n como motor de todos os eventos traz três problemas que o hub não tem hoje:
1. **Instalar fica pesado.** O n8n 3.0 não sai mais pelo npm. O jeito recomendado agora pede o
   Docker, ou o WSL no Windows. O hub teria de instalar e manter isso no computador de cada pessoa,
   inclusive de quem nunca abriu um terminal.
2. **A licença do n8n não deixa.** Ela permite usar o n8n por trás de um produto, mas não deixa as
   pessoas montarem os próprios fluxos pelo produto (por uma tela, pela API, pelo MCP ou por uma IA).
   É justamente o que o EQUINOX faria: cada pessoa cria os próprios agendamentos. Para isso, o n8n
   pede um contrato à parte. Com o EQUINOX fechado e talvez vendido no futuro, esse risco importa.
3. **Não resolve o "computador desligado".** O trabalho de IA continua nos programas da pessoa
   (Codex, Claude Code...), no computador dela. Um n8n num servidor também não alcança o hub, que só
   atende o próprio computador.

O que o n8n tem de melhor são os gatilhos de outros serviços: uma linha nova numa planilha, um
formulário enviado, um evento num CRM. Isso o EQUINOX já aproveita pelo webhook (D124) e pelos fluxos
em Ferramentas (D129). O caminho C deixa essa ligação mais fácil, sem tornar o n8n obrigatório.

## Como o hub faz hoje

O hub confere a cada 30 segundos, sem gastar IA, e só chama uma IA quando algo acontece:
- um horário;
- um arquivo novo ou mudado numa pasta, incluindo as subpastas (D122);
- um commit;
- o fim de outra conversa;
- um e-mail que bate com o filtro (a cada 2 minutos, D124);
- uma chamada de outro programa deste computador, pelo webhook com chave (D124);
- falhas de IA demais em 24 horas.

Ele roda o plano já aprovado, com as IAs escolhidas em cada etapa. O que sai do computador continua
esperando a sua confirmação. Se um horário passou com o hub fechado, ele roda uma vez quando volta e
avisa quantos horários perdeu. No menu da bandeja, "Abrir junto com o computador" deixa o hub ligado
desde que o computador liga.

**O limite:** o computador precisa estar ligado, com o app aberto ou na bandeja.

## As opções lado a lado

| | A. Só o hub (hoje) | B. O n8n como motor | C. O hub, mais o n8n como opção |
|---|---|---|---|
| Quem confere os horários e os eventos | o hub | o n8n | o hub; o n8n só para quem já usa |
| O que precisa instalar | nada além do EQUINOX | o n8n e o Docker (ou o WSL no Windows), ou o Node 20.19–24 para o n8n 2.x pelo npm | nada; o n8n é opcional |
| Gatilhos de outros serviços (planilha, formulário, CRM) | só e-mail e webhook | os do n8n | os do n8n, pelo webhook do hub |
| Horário perdido com o computador desligado | roda uma vez quando volta, e avisa | o padrão do n8n descarta; dá para escolher uma vez | como no A |
| Quem faz o trabalho de IA | as IAs da pessoa, pelo hub | o n8n chama o hub, que chama as IAs | as IAs da pessoa, pelo hub |
| Computador desligado | não | não, com o n8n no computador | não |
| Licença | só a do EQUINOX | a do n8n não permite sem um contrato à parte | a pessoa usa o n8n dela, nas regras do n8n |
| Onde a pessoa acompanha | na página Agendado | em duas telas, a do hub e a do n8n | no hub; o n8n mostra o lado dele |
| Peças que podem falhar | uma | três: o hub, o n8n e o Docker | uma; duas quando a pessoa liga o n8n |

**E as IAs criarem os próprios agentes?** Codex, Claude Code e Grok Build não têm um jeito documentado
de outro programa criar um agendamento neles e ler o resultado. As automações do Codex e as tarefas
agendadas do Claude Code existem, mas dentro dos apps deles, cada uma com uma IA só:
- as do Codex rodam com o app aberto e o projeto no disco;
- as locais do Claude Code rodam com o app aberto e o computador acordado;
- as rotinas do Claude Code, que rodam na nuvem, só trabalham com repositórios do GitHub (D121).

Servem para quem usa uma IA só; não substituem o Agendado do hub, que mistura IAs na mesma tarefa.

## O que é cada caminho, na prática

### A. Só o hub, com melhorias

1. **Manter o computador acordado** na hora de uma tarefa agendada, como o Claude faz. O hub impede o
   descanso de tela só enquanto há algo agendado para as próximas horas; fechar a tampa do notebook
   continua suspendendo.
2. **Aviso quando uma tarefa atrasada começa** ("rodando a de 9h, que passou com o computador
   desligado"), na bandeja e no app.
3. **Escolher, em cada tarefa, o que fazer com um horário perdido:** rodar uma vez (hoje) ou pular.
4. **"Abrir junto com o computador"** oferecido na primeira tarefa agendada, não só no menu da bandeja.

### B. O n8n como motor (não recomendado)

O hub instalaria o n8n, criaria um fluxo nele para cada evento ("todo dia às 9h" → chamar o hub) e
leria as execuções pela API. Seria preciso:
- instalar o Docker (ou o WSL);
- guardar uma chave da API do n8n;
- manter as versões compatíveis;
- explicar à pessoa as duas telas.

A licença pede um contrato com o n8n para isso.

### C. O hub, mais o n8n como opção (recomendado)

As melhorias do A, e o n8n da pessoa, se ela tiver um:
1. **Conectar o n8n** em Ferramentas: o endereço e uma chave da API do n8n, guardada no cofre do
   sistema. O hub confere a versão e lista os fluxos.
2. **"Começa quando o n8n mandar" com um clique:** na tarefa, a pessoa escolhe o gatilho do n8n (uma
   planilha, um formulário...). O hub mostra o fluxo que vai criar no n8n da pessoa: o gatilho e o
   envio para o webhook da tarefa, com a chave. Só cria depois do OK dela. Hoje isso é feito à mão,
   seguindo o [guia do n8n](n8n.md).
3. **Ver no hub o que o n8n fez:** a última execução de cada fluxo ligado a uma tarefa, e o erro, se
   houver.
4. **Os fluxos como ferramentas** (D129) passam a ser escolhidos da lista, sem copiar o endereço.

O n8n continua sendo da pessoa: ela instala, atualiza e usa nas regras dele. O EQUINOX não instala o
n8n nem o leva junto. Antes de vender o EQUINOX, vale confirmar esse uso com a n8n
(license@n8n.io).

## A licença do n8n, em detalhe

O n8n usa a Sustainable Use License, uma licença "fair-code": o código é aberto, com limites de uso.
O FAQ oficial diz:
- **Permitido:** usar o n8n para o próprio negócio, em projetos pessoais e de estudo.
- **Permitido:** usar o n8n "por trás" de um produto, desde que só o servidor do produto fale com o
  n8n e as pessoas não vejam a tela do n8n nem montem os fluxos.
- **Não permitido:** deixar as pessoas montarem ou configurarem os próprios fluxos pelo produto, seja
  por uma tela própria, pela API, pelo MCP ou por uma IA que age em nome delas.
- **Não permitido:** oferecer o n8n como serviço para os clientes montarem fluxos, ou fazer um fork
  para lançar outro produto de automação.
- **Zona cinza:** "entregar o n8n aos clientes como parte de um produto pago tem condições extras".

No caminho B, o EQUINOX levaria o n8n e deixaria cada pessoa criar os próprios agendamentos por ele:
cai no "não permitido". No caminho C, cada pessoa usa o próprio n8n.

## O que o n8n tem hoje, para o caminho C

- **API:** está em todas as edições instaladas no próprio computador. Ela cria, muda, publica e
  despublica fluxos, lista as execuções e cria credenciais. A chave vai no cabeçalho
  `X-N8N-API-KEY` e é criada em Settings › n8n API. As permissões por chave existem em todos os planos
  a partir da 2.14.0.
- **MCP do n8n:** procura fluxos, roda fluxos e, desde a 2.13.0, cria e edita fluxos. Precisa ser
  ligado no n8n e em cada fluxo.
- **Horários perdidos:** desde a 2.36.0, o n8n pode rodar um horário que passou com ele desligado. O
  padrão continua sendo descartar; dá para escolher rodar o mais recente.
- **Instalação:** o n8n 3.0 não está no npm. O npm fica na última 2.x, com o Node de 20.19 a 24. O jeito
  recomendado é o Docker Compose ou o `curl -fsSL https://get.n8n.io | sh`, que pede o Docker no Linux
  ou no Mac, ou o WSL no Windows.

## Fontes

Lidas em 2026-12-21. O n8n muda rápido: confira a versão antes de construir.

- n8n: [FAQ da licença](https://docs.n8n.io/n8n-community-license/community-license/license-faq),
  [instalar pelo npm](https://docs.n8n.io/deploy/host-n8n/install-options/install-with-npm),
  [como instalar](https://docs.n8n.io/deploy/host-n8n),
  [horários perdidos](https://docs.n8n.io/deploy/host-n8n/configure-n8n/durable-scheduler),
  [a API](https://docs.n8n.io/connect/n8n-api/authentication),
  [o MCP do n8n](https://docs.n8n.io/connect/connect-to-n8n-mcp-server)
- Codex: [automações](https://developers.openai.com/codex/app/automations)
- Claude Code: [tarefas agendadas no app](https://code.claude.com/docs/en/desktop-scheduled-tasks)
