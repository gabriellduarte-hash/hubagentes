# Hub Package Specification (HPS) 1.0

Como criar um pacote de agente para o hubagentes. Vale para os agentes nativos e para os de
fora: o mesmo formato, o mesmo validador (D34).

Nesta versão, o hub lê pacotes de **agente declarativo**: sem código, só dados e instruções.
Skills, ferramentas com código, integrações, fluxos e o arquivo `.hubpkg` vêm nas próximas
etapas (ver [`roteiro.md`](roteiro.md)).

## Estrutura

```text
analista-vendas/
├── manifest.json      o pacote: quem publica, versão, compatibilidade, permissões
├── agent/
│   └── agent.yaml     o agente: papel, personagem, instruções, limites, perguntas
└── README.md          opcional, apontado por "readme"
```

Exemplos completos: os 8 nativos em [`agentes-nativos/`](../agentes-nativos/).

## manifest.json

```json
{
  "$schema": "caminho/para/manifest.schema.json",
  "schema_version": "1.0",
  "id": "com.acme.agent.analista-vendas",
  "name": "Analista de Vendas",
  "version": "1.0.0",
  "type": "agent",
  "description": "Analisa vendas por canal e período.",
  "publisher": { "id": "com.acme", "name": "Acme" },
  "compatibility": { "hub": ">=0.1.0 <1.0.0", "sdk": "^0.1.0" },
  "entrypoint": { "definition": "agent/agent.yaml" },
  "dependencies": { "skills": {}, "tools": {}, "integrations": {}, "agents": {} },
  "runtime": { "type": "declarative" },
  "permissions": ["files.read", "data.query"],
  "readme": "README.md"
}
```

| Campo | Regra |
|---|---|
| `$schema` | Opcional: aponta para [`manifest.schema.json`](../pacotes/contratos/esquemas/manifest.schema.json) e o editor passa a autocompletar. O hub ignora |
| `schema_version` | `"1.0"` (versiona o formato, não o pacote) |
| `id` | `<publisher.id>.<type>.<nome>`, minúsculas, números e hífen. Nunca muda entre versões. No agente, `<nome>` é o papel |
| `version` | Semantic Versioning (`1.0.0`, `1.1.0-beta.1`) |
| `type` | `agent` (nesta versão, o único que o hub instala) |
| `publisher.id` | Domínio invertido (`com.acme`). `com.hubagentes` é só dos nativos |
| `compatibility.hub` | Faixa de versão do hub: `>=`, `>`, `<=`, `<`, `^`, `~`, `*`, `\|\|` |
| `entrypoint.definition` | Caminho do `agent.yaml` |
| `dependencies` | Mapas `id → faixa` (`{"com.acme.skill.x": "^1.0.0"}`) |
| `runtime.type` | `declarative` (código chega na etapa 13) |
| `permissions` | Pedidos, não concessões. Veja a tabela abaixo |

Caminhos são sempre relativos e dentro do pacote: sem `/` no começo, `..`, `\` ou letra de
disco. Links simbólicos para fora do pacote são ignorados.

## agent/agent.yaml

O formato dos cargos do hub. Os campos principais:

| Campo | O que é |
|---|---|
| `id` | O papel. Igual ao fim do id do pacote, e único na equipe |
| `nome`, `descricao`, `icone` | Como aparece na galeria |
| `personagem` | `nome` (único na equipe) e `lema` |
| `tarefa_padrao` | O trabalho de sempre, quando o bloco não traz instrução |
| `personalidade`, `missao` | Tom, formalidade e propósito |
| `sabe_fazer`, `recebe`, `entrega` | O que faz, o que recebe e o que entrega |
| `nunca` | Limites que nenhuma instrução derruba |
| `checklist` | O que o agente confere antes de entregar |
| `perguntas` | O que o hub pergunta ao usuário, em vez de pedir um prompt |
| `capacidades` | A especialidade (`area.acao`). Pelo menos uma, e nenhuma pode ser de outro agente |
| `perfil_modelo` | `economico`, `equilibrado`, `raciocinio`, `codigo`, `visao` ou `local` |
| `ferramentas` | Ferramentas do hub que o agente pode pedir |

Esquema completo: [`pacotes/contratos/esquemas/agent.schema.json`](../pacotes/contratos/esquemas/agent.schema.json).

## Permissões

Cada ferramenta exige uma permissão, e o manifesto precisa pedir a de cada ferramenta que o
agente usa. Quem concede é o motor de permissões do hub.

| Permissão | Ferramentas |
|---|---|
| `files.read` | `ler_arquivo`, `listar_pasta`, `ler_codigo`, `buscar_codigo` |
| `files.write` | `salvar_arquivo`, `editar_codigo` |
| `data.query` | `consultar_dados` |
| `network.web` | `buscar_web`, `ler_pagina` |
| `commands.run` | `terminal` |
| `git.use` | `git` |
| `email.send` | `enviar_email` |
| `github.api` | `github` |
| `python.run` | `python` (prevista) |
| `artifacts.create`, `agents.delegate` | Básicas: todo agente cria resultados e pode pedir ajuda a um colega |
| `mcp.external`, `credentials.use` | Reservadas para as próximas etapas |

## Agentes únicos

O hub recusa um agente que:
- repete o papel de outro;
- repete o nome do personagem de outro (sem diferença de maiúsculas);
- oferece uma capacidade que já é de outro;
- usa um nome reservado ao hub: Loop, Bloop, Echo, Flux, Wisp, Rune, Mote.

Para dois agentes usarem o mesmo jeito de fazer algo, a saída é uma skill compartilhada
(etapa 11), não uma capacidade repetida.

## Validar

```bash
node pacotes/servidor/bin/hubagentes.mjs validar caminho/do/pacote
```

Sem pasta, o comando confere os 8 nativos. Com pasta, confere o pacote e a equipe com ele
dentro. Sai com código 1 e uma linha por problema quando algo falha.
