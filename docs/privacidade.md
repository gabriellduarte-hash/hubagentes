# Política de privacidade do hubagentes

**Versão:** beta, 30/11/2026
**Contato:** gabrielduarty@hotmail.com

## Em uma frase

O hubagentes roda no seu computador. Ele não tem servidor próprio, não pede conta e não coleta
dados de uso. O que sai do computador vai só para os serviços que você mesmo conecta, quando você
usa.

## O que fica no seu computador

- **As suas tarefas, conversas, roteiros, permissões e o consumo de cada IA:** na pasta de dados
  do hubagentes (no Windows, `%USERPROFILE%\.hubagentes`), com as cópias de segurança das versões.
- **Os resultados (planilhas, documentos):** na sua pasta Documentos, em `hubagentes`.
- **Chaves de IA, senha ou acesso do e-mail e tokens de outros serviços:** no cofre do sistema (no
  Windows, o Gerenciador de Credenciais). Nunca em arquivo de texto e nunca enviados ao autor do
  hubagentes.
- **Com o Claude Code:** cada etapa feita por ele fica também no histórico do próprio Claude Code,
  no seu computador (a pasta `.claude`, como as suas conversas com ele). É o que deixa uma etapa
  refeita continuar de onde parou. O Claude Code apaga esse histórico sozinho depois de um tempo,
  e o teste de conexão não deixa nada ali.
- **A comparação das IAs (Desempenho):** as cópias do projeto de demonstração, como cada IA
  deixou, e o relatório ficam na sua pasta de resultados, em `Comparações`. As IAs recebem só esse
  projeto de demonstração, nunca os seus arquivos.
- **Com o Antigravity (experimental):** o pacote do Google e a conversa de cada etapa ficam na
  pasta de dados do hubagentes (`antigravity`), para uma etapa refeita continuar de onde parou. A
  chave do Gemini sai do cofre só para o Antigravity, na hora da etapa.

- **As cópias das suas pastas (o "Desfazer"):** antes de cada parte que pode mudar arquivos, o
  hubagentes guarda uma cópia das pastas que você liberou para escrita, na pasta de dados
  (`copias`), feita com o Git do computador. Ficam fora o que o `.gitignore` da pasta ignora,
  `node_modules` e afins, arquivos acima de 10 MB e repositórios dentro da pasta. Cada pasta guarda
  as últimas 200 cópias. Apagar `copias` apaga as cópias e o "Desfazer" das execuções de antes.
- **Os envios:** para nada sair duas vezes, o hubagentes anota cada envio (destinatários, assunto e
  se saiu), no mesmo banco das tarefas. O texto da mensagem não entra nessa anotação.

Você apaga tudo apagando essas pastas e as credenciais "hubagentes" do cofre do sistema.

## O que sai do computador, e para onde

Só quando você conecta e usa cada serviço, e direto para ele:

- **A IA que você escolhe** (por exemplo, Claude, ChatGPT/Codex, Gemini, Groq, Grok, OpenRouter). Recebe
  o pedido, o texto dos arquivos que você anexou e o que as ferramentas leram, para fazer a
  etapa. O Ollama roda no seu computador e não envia nada. Numa etapa que você marca para fazer
  em várias IAs, cada IA marcada recebe o mesmo material, e a que escolhe recebe as versões.
- **A busca na web** (Tavily; DuckDuckGo de reserva). Recebe o texto da busca, nunca os seus
  arquivos.
- **As páginas que uma IA abre pelo hub** recebem um acesso comum, como o de um navegador.
- **O seu e-mail** (Gmail, pelo login com o Google, ou o SMTP do seu provedor). Recebe a mensagem e
  os anexos, só depois de você confirmar o envio.
- **O GitHub e os servidores MCP que você adicionar,** quando uma IA usa essas ferramentas, com
  a sua permissão.

Cada serviço trata esses dados pelas próprias regras. Vale ler a política de privacidade de cada
um.

## O login com o Google

- **O que o hubagentes pede:** só a permissão de **enviar e-mails em seu nome** (`gmail.send`) e o
  **endereço da sua conta** (para mostrar qual está conectada). Ele **não lê** a sua caixa de
  entrada.
- **Para que usa:** para enviar as mensagens que você confirma no hubagentes. Mais nada.
- **Onde fica o acesso:** no cofre do sistema, no seu computador. "Desconectar" pede ao Google para
  cancelar o acesso. Você também pode cancelar em myaccount.google.com, em Segurança.

O uso de informações recebidas das APIs do Google segue a
[Política de Dados do Usuário dos Serviços de API do Google](https://developers.google.com/terms/api-services-user-data-policy),
incluindo os requisitos de Uso Limitado.

## Dados de uso (telemetria)

Hoje o hubagentes não envia dados de uso. Se um dia enviar, para melhorar o app:

- será **só com o seu aceite**, desligado até você ligar;
- será **anônimo**;
- **nunca** levará o conteúdo dos seus pedidos, arquivos, e-mails ou resultados;
- terá uma tela mostrando o que é enviado.

Esta política será atualizada antes disso.

## Os seus direitos

Como os dados ficam com você, você mesmo vê, corrige e apaga (LGPD, art. 18). Para dúvidas sobre
esta política ou sobre dados que o autor venha a tratar, escreva para o contato acima.

## Mudanças

Mudanças nesta política aparecem neste arquivo e no CHANGELOG, com a data.
