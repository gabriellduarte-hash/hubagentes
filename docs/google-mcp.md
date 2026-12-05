# Google pelos servidores MCP oficiais, com o cliente da própria pessoa (D63, em teste)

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

## O que o hub vai precisar (depois do teste)

- **A conexão "Google (o seu projeto)":**
  - o Client ID e o segredo no cofre (o campo de cliente próprio já existe, D45);
  - o login PKCE com as permissões novas e o acesso offline;
  - a renovação do token.
- **Um cliente MCP para os servidores do Google,** com o token no cabeçalho.
  - As ferramentas entram com a categoria de cada uma (leitura, escrita, envio) e passam pela
    caixa de permissão e pela autonomia (Etapa 18).
- **O formulário de aprovação do Google** (elicitation, no endereço `/mcp/v1`) vira a caixa de
  aprovação do hub. Antes disso, o hub pode começar pelo `/mcp/v1self`: leitura, rascunho e
  organização, sem enviar.
- **O `enviar_email` de quem usa Google** passa pelo `send_message` do Gmail MCP, antes de
  1/02/2027.
- **Em Conexões,** cada serviço com o estado, o teste e desconectar (que revoga).
