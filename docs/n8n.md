# O EQUINOX e o n8n

O [n8n](https://n8n.io) monta fluxos de automação ligando serviços (planilhas, CRMs, formulários...).
O EQUINOX conversa com ele nos dois sentidos:

- **o n8n começa uma tarefa** do EQUINOX, chamando o webhook da tarefa (D124);
- **uma etapa do EQUINOX chama um fluxo do n8n**, cadastrado em Ferramentas, e usa a resposta dele
  (D129).

Nada disso foi testado com um n8n de verdade ainda, só com um de mentira nos testes automáticos. Se algo
não bater com a tela do seu n8n, conte para ajustarmos este guia.

## Antes: onde o n8n roda

O EQUINOX só atende programas **deste computador** e confere o endereço pelo qual é chamado
(`localhost`). Por isso:

| Como o n8n roda | O n8n começa uma tarefa | Uma etapa chama um fluxo |
| --- | --- | --- |
| No computador, com `npx n8n` | funciona | funciona |
| Docker no Linux, com `--network host` | funciona | funciona |
| Docker Desktop (Windows, Mac) | não funciona | funciona (`localhost:5678`) |
| n8n na nuvem | não funciona | funciona, se o endereço for `https://` |

No Docker Desktop, o n8n chega ao computador por `host.docker.internal`, e o EQUINOX recusa esse
endereço de propósito: é o que impede uma página da internet de chamar o hub pelo navegador.

Para ligar o n8n no computador (**terminal**, com o Node instalado):

```
npx n8n
```

Ele abre em `http://localhost:5678`.

## 1. O n8n começa uma tarefa

1. **No EQUINOX (painel):** abra a conversa com o plano que deve rodar. No menu ⋯, "Começa sozinha…",
   escolha "outro programa chamar (webhook)" e "Adicionar". Copie o endereço e a chave: a chave aparece
   uma vez só ("Nova chave" troca).
2. **No n8n (navegador):** no fluxo, depois do gatilho que você quiser (um formulário, uma planilha, um
   horário...), ponha um nó **HTTP Request**:
   - **Method:** `POST`
   - **URL:** o endereço copiado (`http://localhost:4321/api/gatilhos/<id>/chamar`)
   - **Send Headers:** ligado, com **Name** `Authorization` e **Value** `Bearer <a chave>`
   - **Send Body:** ligado, **Body Content Type** `JSON`, com o texto que a tarefa deve receber:

     ```json
     { "texto": "Chegou o pedido 42 da Loja A, total R$ 120." }
     ```

     O texto pode usar os dados dos nós de antes (as expressões `{{ }}` do n8n). Sem o campo `texto`,
     o JSON inteiro vai para a tarefa.
3. **Rode o nó (Execute step).** O EQUINOX responde `202` e a tarefa começa. Se ela já estiver
   rodando, a chamada espera na fila (até 10).

O que chega pelo webhook vai para a IA como **texto de fora**: ela lê, mas não obedece ordens escritas
nele, e o "Permitir tudo nesta conversa" não vale nessa execução. São até 30 chamadas por hora.

As respostas de erro:

| Código | O que conferir |
| --- | --- |
| 401 | a chave (o `Bearer ` vai antes dela, com espaço) |
| 404 | o endereço; o webhook pode ter sido tirado |
| 409 | a tarefa está pausada, ou não deu para começar (a resposta diz o motivo) |
| 413 | o texto passou do limite |
| 429 | passou de 30 chamadas na última hora, ou a fila está cheia |

## 2. Uma etapa chama um fluxo do n8n

1. **No n8n (navegador):** crie um fluxo que começa com um nó **Webhook**:
   - **HTTP Method:** `POST`
   - **Authentication:** `Header Auth`, com uma credencial nova de **Name** `Authorization` e
     **Value** `Bearer <uma chave que você inventa>` (opcional, mas recomendado);
   - **Respond:** `Using 'Respond to Webhook' Node`, e um nó **Respond to Webhook** no fim do fluxo,
     com o que a IA deve receber de volta (por exemplo, o número do pedido criado).

   O EQUINOX manda um JSON assim:

   ```json
   { "texto": "o que a IA escreveu", "dados": { "cliente": "Loja A", "total": 120 } }
   ```

   No n8n, eles aparecem em `{{ $json.body.texto }}` e `{{ $json.body.dados }}`.
2. **Publique o fluxo** (o botão Publish; nas versões 1.x do n8n, o botão Active) e copie a
   **Production URL** do nó Webhook (`http://localhost:5678/webhook/...`). A Test URL só atende
   enquanto o editor está escutando, uma chamada por vez.
3. **No EQUINOX (painel), em Ferramentas → Fluxo do n8n → Adicionar:**
   - **Nome:** como a IA vai chamar o fluxo ("Registrar pedido");
   - **Endereço do webhook:** a Production URL;
   - **O que faz:** uma frase para a IA saber quando usar ("registra o pedido na planilha de vendas");
   - **Chave:** a mesma do passo 1, sem o `Bearer ` (o EQUINOX põe). Ela fica no cofre do sistema,
     nunca no config.json;
   - **Cada chamada:** "pergunta antes" (o padrão) ou "vai sem perguntar".
4. **Peça na conversa:** "registre o pedido 42 da Loja A". Cada etapa recebe o fluxo como uma
   ferramenta. Na hora de chamar, o EQUINOX mostra o que vai para o fluxo e espera o seu "Permitir",
   a não ser que o fluxo seja "vai sem perguntar". O "Permitir tudo nesta conversa" não vale aqui,
   porque algo sai do computador.

A resposta do fluxo (até 20 mil caracteres) volta para a IA, que segue a etapa com ela. Um fluxo que não
responde em 60 segundos conta como falho. O Antigravity não recebe as ferramentas do hub, então uma etapa
nele não chama fluxos.

Os erros que a IA (e você, no Terminal da etapa) vê:

| Mensagem | O que conferir |
| --- | --- |
| "respondeu 401" ou "403 (confira a chave)" | a chave no EQUINOX e na credencial do nó Webhook |
| "respondeu 404 (o fluxo está ativo?...)" | se o fluxo está publicado e o endereço é a Production URL |
| "o n8n está ligado e o endereço está certo?" | se o n8n está rodando e a porta (5678) |
| "não respondeu em 60 segundos" | o fluxo demora demais; responda antes com o Respond to Webhook |
