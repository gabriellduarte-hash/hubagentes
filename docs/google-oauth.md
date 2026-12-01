# Entrar com o Google: criar o cliente OAuth (uma vez)

Para a equipe enviar e-mails pelo Gmail sem senha de app, o hub usa o login do Google (OAuth,
D45). Quem cuida do hub cria, uma vez, um projeto no Google Cloud com um **cliente OAuth do tipo
"App para computador"**. Depois, qualquer pessoa entra com o Google no próprio hub.

Leva uns 10 minutos e é grátis. Os nomes dos menus podem mudar um pouco: na dúvida, use a busca
do console.

## 1. Criar o projeto e ligar a API do Gmail

1. **Navegador:** abra https://console.cloud.google.com e entre com a sua conta Google.
2. No seletor de projetos (no topo), clique em **Novo projeto**. Dê o nome `hubagentes` e crie.
3. Com o projeto selecionado, vá em **APIs e serviços › Biblioteca**. Procure **Gmail API** e
   clique em **Ativar**.

## 2. Configurar a tela de login (Google Auth Platform)

1. Procure **Google Auth Platform** na busca do console. Pode aparecer como "Tela de permissão
   OAuth" em APIs e serviços. Clique em **Começar**.
2. **Informações do app:** nome `hubagentes` e o seu e-mail de suporte.
3. **Público:** **Externo**.
4. **Dados de contato:** o seu e-mail. Aceite a política e crie.
5. Em **Público**, o status fica **Em teste**. Em **Usuários de teste**, adicione o seu Gmail e o
   de quem mais for testar (até 100).
6. Em **Acesso a dados**, clique em **Adicionar ou remover escopos** e marque:
   - `.../auth/gmail.send`: enviar e-mail em seu nome;
   - `openid`;
   - `.../auth/userinfo.email`.

   Salve.

O hub só pede isso: enviar e-mails e saber qual é a conta. Ele não lê a caixa de entrada.

## 3. Criar o cliente OAuth

1. Em **Clientes**, clique em **Criar cliente**.
2. **Tipo de aplicativo:** **App para computador** (Desktop app). Nome: `hubagentes`.
3. Crie e **copie agora**:
   - o **ID do cliente** (termina em `.apps.googleusercontent.com`);
   - o **segredo do cliente**: o Google pode não mostrar de novo.

O hub usa o retorno pelo próprio computador (`http://127.0.0.1:4321/oauth/google`), que é o que o
Google recomenda para apps de computador. Por isso não precisa cadastrar nenhum endereço de
retorno.

## 4. No hub

1. **Navegador:** no hubagentes, abra **Ferramentas › E-mail**. Também dá pelo primeiro uso, ou
   por "Conectar o e-mail" num resultado.
2. Cole o **ID do cliente** e o **segredo** e clique em **Salvar**.
3. Clique em **Entrar com o Google** e escolha a conta.
   - Enquanto o app estiver em teste, o Google mostra **"O Google não verificou este app"**.
     Clique em **Continuar**: o app é seu.
   - Marque a permissão de **enviar e-mails em seu nome** e continue.
4. A página diz **"Pronto"**. Volte ao hubagentes: o e-mail aparece conectado.

**Onde fica cada coisa:**

- **o ID do cliente:** na configuração do hub (`config.json`, na pasta de dados);
- **o segredo e o acesso da conta:** no cofre do sistema (no Windows, o Gerenciador de
  Credenciais).

Desconectar avisa o Google para cancelar o acesso.

## Limites do modo de teste

- **Só entram os usuários de teste** que você cadastrou (até 100).
- **O acesso dura 7 dias.** Depois, o hub pede para entrar com o Google de novo; é só clicar em
  "Entrar com o Google".
- **Para distribuir o app,** é preciso publicá-lo e passar pela **verificação do Google**.
  - O `gmail.send` é uma permissão "sensível", não "restrita": não precisa da auditoria de
    segurança.
  - Pede página inicial, política de privacidade, domínio verificado e um vídeo mostrando o uso.
  - Verificado, o aviso some, o limite de 100 cai e o acesso não expira em 7 dias.

**Fontes:**

- https://developers.google.com/identity/protocols/oauth2/native-app
- https://developers.google.com/workspace/gmail/api/auth/scopes

## Para qualquer pessoa só clicar em "Entrar com o Google" (D51)

Os passos acima são para quem cuida do hub, uma vez. Para quem instala o app não ver nada disso,
o cliente OAuth vai dentro do app.

### 1. Pôr o cliente no GitHub (uma vez)

O ID e o segredo nunca entram no código: o repositório é público. O GitHub avisa quando um
segredo do Google aparece num repositório público, e o Google pode cancelá-lo. Eles ficam nas
configurações do repositório, e o workflow do instalador os coloca dentro do app.

**Terminal:**

```
cd ~/hubagentes
gh variable set GOOGLE_CLIENTE_ID --body "SEU-ID.apps.googleusercontent.com"
gh secret set GOOGLE_CLIENTE_SEGREDO
```

O segundo comando pede o segredo: cole e dê Enter. Ele não aparece na tela nem no histórico.

A partir da próxima versão publicada, o app já vem com o login do Google pronto. No `npm run hub`
(desenvolvimento), dá para usar as mesmas variáveis no terminal
(`HUBAGENTES_GOOGLE_CLIENTE_ID` e `HUBAGENTES_GOOGLE_CLIENTE_SEGREDO`), ou configurar à mão em
Ferramentas, como antes.

### 2. Abrir o app para qualquer conta Google

Em **Google Auth Platform › Público**, clique em **Publicar app**. O status muda de **Em teste**
para **Em produção**:

- não precisa mais cadastrar cada usuário de teste: qualquer conta Google entra;
- o Google continua mostrando "O Google não verificou este app" (a pessoa clica em
  **Continuar**);
- sem a verificação, o limite é de 100 pessoas no total, para sempre, neste projeto.

A expiração de 7 dias é documentada só para o modo de teste.

### 3. Tirar o aviso e o limite (verificação do Google)

Em **Google Auth Platform › Central de verificação**, o Google pede:

- **a página inicial e a política de privacidade:** já existem
  (https://gabriellduarte-hash.github.io/hubagentes/ e …/privacidade.html);
- **o domínio verificado:** o `gabriellduarte-hash.github.io`, pelo Google Search Console. O
  Search Console dá um arquivo `google….html`, que precisa ficar na raiz do endereço
  (`https://gabriellduarte-hash.github.io/google….html`). O site do hub fica em `/hubagentes/`, então
  a raiz pede um repositório `gabriellduarte-hash.github.io` (grátis) só com esse arquivo e um
  link para o site do hub;
- **o motivo do `gmail.send`:** "enviar, pela conta da pessoa, os e-mails que ela mesma confirma
  no app";
- **um vídeo curto (YouTube, pode ser não listado)** mostrando o login, a tela de permissão e um
  envio confirmado.

O `gmail.send` é uma permissão "sensível", e não "restrita": não precisa da auditoria de
segurança paga. A análise costuma levar alguns dias.
