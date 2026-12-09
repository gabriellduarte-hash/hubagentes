# Aviso por webhook

Integração de exemplo para o hubagentes (Etapa 13): os agentes mandam avisos curtos para um
canal por webhook, como o Incoming Webhook do Slack.

Ela foi feita como alguém de fora faria, só com o formato em [`docs/hps.md`](../../docs/hps.md):
não importa nada do hub nem de outras bibliotecas.

| Arquivo | O que é |
|---|---|
| `manifest.json` | O pacote: tipo `integration`, runtime `node` e as permissões `code.run`, `network.web` e `credentials.use` |
| `codigo.yaml` | O que o hub roda (`servidor.mjs`), as duas ferramentas, os limites, a rede (`hooks.slack.com`) e a credencial |
| `servidor.mjs` | Um servidor MCP por stdio, escrito à mão (JSON-RPC, uma mensagem por linha) |

As ferramentas:

- **Enviar um aviso** (`enviar`): o hub pergunta a cada uso, mostrando o texto.
- **Ver o webhook** (`ler`): diz para qual endereço os avisos vão, sem a parte secreta.

## Testar no seu hub

1. **Terminal:** confira o pacote.

   ```bash
   node pacotes/servidor/bin/hubagentes.mjs validar exemplos/aviso-webhook
   ```

2. **Navegador (hub):** em **Extensões**, cole o caminho completo desta pasta em "Ou uma pasta" e
   clique em **Conferir**. Leia o que o código pede, marque **Confio** e instale.
3. **Navegador (hub):** no cartão do pacote, marque quem usa as ferramentas e cole o endereço do
   webhook em **Endereço do webhook**. Ele vai para o cofre do sistema.
4. **Navegador (hub):** numa tarefa, peça a um desses agentes para avisar a equipe. O hub pergunta
   antes de enviar.

Para outro serviço, troque `rede` no `codigo.yaml` (e o corpo que o `servidor.mjs` manda) e
use **Recarregar a pasta** no cartão do pacote.
