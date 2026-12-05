# Google pelos servidores MCP oficiais, com o cliente da própria pessoa (D63, D64)

## Por quê

- **Ler e-mail, criar rascunhos e ler o Drive** são permissões restritas do Google.
  - Pelo cliente que vem no app (D51), elas exigem a verificação do Google e a avaliação de
    segurança paga (D51, D55, D62).
  - A Agenda é sensível e também pede verificação.
- **Os servidores MCP do Google Workspace** (oficiais, liberados em 24/11/2026) cobrem Gmail,
  Drive e Agenda.
  - Têm uma configuração rápida para uso pessoal. Nela, cada pessoa cria o próprio cliente OAuth,
    que "funciona só para a sua conta" e "não precisa de verificação do app".
  - O uso é grátis dentro das cotas. A cobrança (nível "Scaled") começa em 1/04/2027 e só vale
    acima delas.
- **A regra nova do Google:** a partir de 1/02/2027, "agentes de IA ou ferramentas parecidas"
  precisam acessar os dados pelos servidores MCP ou pelo CLI do Workspace, não pela API REST. O
  envio pelo Gmail que o hub faz hoje (D45) é pela API REST, então o caminho dos agentes precisa
  mudar até lá.

## O teste (antes de implementar)

`scripts/testar-google-mcp.mjs` faz o mesmo caminho que o hub vai fazer:
1. o login com o cliente "Desktop app" da pessoa (PKCE, retorno em `http://127.0.0.1`);
2. as permissões que o Google deu;
3. as ferramentas de cada servidor;
4. uma leitura no Gmail, na Agenda e no Drive. Com `--rascunho`, cria um rascunho para a própria
   pessoa.

No fim, revoga o acesso, e nada fica guardado.

O que o teste precisa responder:
- uma conta @gmail.com comum funciona (a documentação não diz);
- o cliente Desktop aceita o retorno em `127.0.0.1` sem configuração;
- o Google dá as permissões restritas sem a tela de "app não verificado".

## O passo a passo do usuário final (proposta)

Uma vez por computador e conta, uns 5 minutos:

1. **No hub,** em Conexões › Google, clicar em "Conectar o Google". O hub mostra os três passos e
   um botão que abre a configuração do Google.
2. **No navegador, na página do Google:**
   1. escolher ou criar um projeto (sugestão de nome: hubagentes);
   2. dar um nome ao cliente;
   3. deixar marcado "Use this client for an AI-powered agent";
   4. aceitar a política e clicar em Continue;
   5. copiar o Client ID e o Client Secret.
3. **No hub,** colar os dois e clicar em "Entrar com o Google". Na tela do Google, permitir o
   Gmail, o Drive e a Agenda.
4. **Pronto:** Conexões mostra Gmail, Agenda e Drive conectados, com as ferramentas de cada um.
   - Ler e criar rascunho seguem a regra de sempre.
   - Enviar, encaminhar e apagar pedem a sua aprovação: o formulário do Google aparece na caixa de
     aprovação do hub.

## O resultado do teste (D63, 5/12/2026)

Testado com uma conta @gmail.com comum:
- o login com o cliente Desktop voltou em `127.0.0.1` sem configuração, com o refresh token;
- o Google deu as permissões restritas (`gmail.readonly`, `gmail.compose`, `drive.readonly`);
- a busca no Gmail, os eventos da Agenda e os arquivos recentes do Drive responderam, e o
  rascunho foi criado.

Na busca, o endereço sem formulário (`/mcp/v1self`) deixou 3 conversas de fora. É o que o guia
diz: nesse endereço, a busca traz só o que dá para ler sem aprovação. Por isso o hub usa o
endereço completo (`/mcp/v1`), com o formulário de aprovação do Google. O que uma regra de
proteção de dados filtra (`omittedContent`) não volta com aprovação nenhuma; a ferramenta avisa o
agente para ele dizer isso à pessoa.

## O que foi feito (D64)

- **A conexão "Google (o seu projeto)"** (`servidor/src/google-mcp.ts`):
  - o Client ID na configuração, e o segredo e o refresh token no cofre;
  - o login PKCE com as permissões de Gmail, Agenda e Drive e o acesso offline;
  - a renovação do token, e um cliente MCP por serviço, com o token no cabeçalho.
- **As ferramentas:** uma seleção de 16 entre as do Google, que entram pelo cargo.
  - **Quem recebe:** Gmail e Agenda para quem cuida de e-mail, Drive para quem lê arquivos.
  - **A categoria:** vem das anotações do Google. Ler é livre e escrever na própria conta
    (rascunho, evento, arquivo) também. Enviar (`send_message`, `reply`) pergunta na caixa do hub,
    com a prévia e o aviso de destinatário fora do pedido, e vale a aprovação prévia da Etapa 18.
- **A aprovação do Google** (o "input_required" do guia de elicitation do Google):
  - **se a pessoa já aprovou o envio no hub,** o hub responde "permitir uma vez" ao Google por
    ela;
  - **se não,** o pedido do Google aparece na caixa de aprovação do hub, com "Permitir",
    "Permitir sempre (o Google lembra)" e "Negar".
- **O `enviar_email` some** quando o Google está ligado e não há a conta de e-mail de antes
  (SMTP ou o login da D45). O agente envia pelo Gmail, com a mesma aprovação.
- **Em Conexões:**
  - os três passos de "Conectar o Google": abrir a configuração rápida, colar o Client ID e o
    Client Secret, entrar com o Google;
  - o cartão do Google, com o estado, as permissões, quem usa, "Testar" (renova o acesso e
    conta as ferramentas) e "Desconectar" (revoga no Google).
- **O teste** (`scripts/testar-google-mcp.mjs`) mostra só quantos itens vieram, nunca o
  conteúdo.

## O que falta

- **O teste de verdade no hub,** com uma conta: ler, criar rascunho e enviar com a aprovação do
  Google. O formato do formulário do Google foi tirado do guia, e não de uma resposta real.
- **O "Enviar por e-mail" que a pessoa usa no resultado** continua pelo caminho da D45 (o envio
  pela API, com o cliente que vem no app). Pela regra do Google, um recurso que não é de agente
  pode ficar num cliente separado. Se valer a pena, ele passa pelo Gmail MCP quando o Google
  estiver ligado.
- **O atalho pelo Zapier,** para quem não quer abrir o Google Cloud. É opcional e ainda não foi
  feito.
