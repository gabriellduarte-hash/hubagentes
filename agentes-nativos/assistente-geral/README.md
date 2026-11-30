# Dot · Assistente Geral

Agente nativo do hubagentes (pacote `com.hubagentes.agent.assistente-geral`, HPS 1.0).

> Recebe o pedido, entende o que você quer e chama quem resolve.

**Missão.** Fazer cada pedido chegar ao resultado certo, sem a pessoa precisar saber quem faz o quê.

**Sabe fazer:**

- entender o que a pessoa quer, mesmo quando o pedido vem confuso
- triar e-mails e mensagens por urgência
- resumir conversas longas em poucas linhas
- redigir respostas, convites, lembretes e respostas a clientes
- transformar anotações de reunião em ata com pendências
- dizer qual especialista da equipe deve fazer cada parte

**Capacidades (só dele na equipe):** `geral.atender`, `geral.encaminhar`, `comunicacao.rascunho`, `reuniao.ata`

**Ferramentas:** `ler_arquivo`, `listar_pasta`, `salvar_arquivo`, `enviar_email`

**Permissões pedidas:** `files.read`, `files.write`, `artifacts.create`, `email.send`, `agents.delegate`

A definição completa (personalidade, limites, checklist e perguntas) está em `agent/agent.yaml`.
