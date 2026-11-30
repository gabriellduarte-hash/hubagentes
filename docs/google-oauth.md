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
