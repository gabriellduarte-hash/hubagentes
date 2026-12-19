# Hub Package Specification (HPS) 1.0

> **Histórico.** Os pacotes HPS (agentes, skills e ferramentas) saíram do hub na D114 ([plano-v1.md](plano-v1.md)). Este texto fica como registro.

O formato dos pacotes do HUD de Criação (nome técnico: hubagentes): o mesmo formato e o mesmo
validador para os pacotes nativos e para os de fora (D34).

Desde a D82 o hub não tem agentes. O que se instala pela página **Extensões** (de uma pasta ou de
um arquivo `.hubpkg`, Etapa 12):
- **skill** (Etapa 11): um passo a passo, sem código;
- **ferramenta** (`tool`) e **integração** (`integration`): código em Node.js, que o hub roda num
  processo separado, com limites (Etapa 13, veja [Código](#código-etapa-13)).

O tipo `agent` continua no formato, mas só para as **receitas internas** (os 8 tipos de trabalho
em [`agentes-nativos/`](../agentes-nativos/), que o planejador usa para montar as instruções e
escolher a IA). Um pacote `agent` de fora não se instala: o hub avisa e explica como transformar o
que ele sabia numa skill ou numa ferramenta.

**Para começar um pacote**, use o SDK (Etapa 14): `hubagentes criar` faz a pasta pelo modelo
pronto e `hubagentes testar` simula o hub. O passo a passo está em [`sdk.md`](sdk.md).

## Estrutura

```text
checklist-de-envio/
├── manifest.json      o pacote: quem publica, versão, compatibilidade, permissões
├── SKILL.md           o conteúdo (numa skill); numa tool, codigo.yaml e o código
└── README.md          opcional, apontado por "readme"
```

Exemplos completos: as skills nativas em [`skills-nativas/`](../skills-nativas/) e a integração
em [`exemplos/aviso-webhook/`](../exemplos/aviso-webhook/).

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
| `id` | `<publisher.id>.<type>.<nome>`, minúsculas, números e hífen. Nunca muda entre versões. Na receita, `<nome>` é o tipo de trabalho |
| `version` | Semantic Versioning (`1.0.0`, `1.1.0-beta.1`) |
| `type` | `agent`, `skill`, `tool` ou `integration` (`workflow` ainda não se instala) |
| `publisher.id` | Domínio invertido (`com.acme`). `com.hubagentes` é só dos nativos |
| `compatibility.hub` | Faixa de versão do hub: `>=`, `>`, `<=`, `<`, `^`, `~`, `*`, `\|\|` |
| `entrypoint.definition` | Caminho do `agent.yaml` (na receita interna) ou da definição do código (na tool e na integração) |
| `entrypoint.skill` | Caminho do `SKILL.md` (na skill) |
| `dependencies` | Mapas `id → faixa` (`{"com.acme.skill.x": "^1.0.0"}`) |
| `runtime.type` | `declarative` (receita e skill) ou `node` (tool e integração). `python` e `mcp` ainda não |
| `permissions` | Pedidos, não concessões. Veja a tabela abaixo |

Caminhos são sempre relativos e dentro do pacote: sem `/` no começo, `..`, `\` ou letra de
disco. Links simbólicos para fora do pacote são ignorados.

## agent/agent.yaml (receitas internas)

O formato das receitas, os tipos de trabalho do hub. Só os pacotes nativos usam. Os campos
principais:

| Campo | O que é |
|---|---|
| `id` | O tipo de trabalho. Igual ao fim do id do pacote, e único |
| `nome`, `descricao`, `icone` | Nomes internos (a tela mostra o nome do tipo de trabalho: Geral, Pesquisa...) |
| `personagem` | Campo antigo, mantido no formato; a tela não mostra |
| `tarefa_padrao` | O trabalho de sempre, quando a parte não traz instrução |
| `personalidade`, `missao` | Tom, formalidade e propósito |
| `sabe_fazer`, `recebe`, `entrega` | O que faz, o que recebe e o que entrega |
| `nunca` | Limites que nenhuma instrução derruba |
| `checklist` | O que a IA confere antes de entregar |
| `perguntas` | O que o hub pergunta ao usuário (nas Preferências), em vez de pedir um prompt |
| `capacidades` | A especialidade (`area.acao`). Pelo menos uma, e nenhuma se repete entre receitas |
| `perfil_modelo` | `economico`, `equilibrado`, `raciocinio`, `codigo`, `visao` ou `local` |
| `ferramentas` | Ferramentas do hub que a parte pode pedir |

Esquema completo: [`pacotes/contratos/esquemas/agent.schema.json`](../pacotes/contratos/esquemas/agent.schema.json).

## Permissões

Cada ferramenta exige uma permissão, e o manifesto precisa pedir a de cada ferramenta que a
receita usa. Quem concede é o motor de permissões do hub.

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
| `artifacts.create`, `agents.delegate` | Básicas: toda parte cria resultados e pode pedir ajuda a outro tipo de trabalho |
| `code.run` | Tool e integração: o código do pacote roda num processo separado, com limites (Etapa 13) |
| `network.web` | Também na tool e na integração que declaram `rede` |
| `credentials.use` | Integração que declara `credenciais` |
| `mcp.external` | Reservada |

## Receitas únicas

O validador recusa uma receita que repete o tipo de trabalho, o nome antigo do personagem ou uma
capacidade de outra. Para dois tipos de trabalho usarem o mesmo jeito de fazer algo, a saída é uma
skill compartilhada (abaixo), não uma capacidade repetida.

## Skills (Etapa 11)

Uma skill diz **como** fazer uma classe de atividade: pesquisar com fontes, conferir números,
escrever um e-mail de trabalho. É declarativa (não executa nada, não pede permissão) e serve a
todas as partes. O formato é o Agent Skills: um `SKILL.md` com um cabeçalho YAML e o
passo a passo em Markdown.

```text
funil-de-vendas/
├── manifest.json      type "skill", entrypoint.skill = "SKILL.md"
├── SKILL.md           o cabeçalho (name, description) e o passo a passo
└── referencias/       opcional: modelos e referências em .md, .txt, .csv, .json ou .yaml
    └── etapas.md
```

```markdown
---
name: funil-de-vendas
description: Ler o funil de vendas e achar o gargalo. Use em análises de vendas por etapa.
---

# Funil de vendas

1. Liste as etapas do funil com o volume de cada uma.
2. ...
```

| Campo do cabeçalho | Regra |
|---|---|
| `name` | Igual ao fim do id do pacote. Minúsculas, números e hífen, até 64 |
| `description` | O que a skill faz **e quando usar**, até 1024. É só o que a IA vê antes de carregar |
| `license`, `compatibility`, `metadata`, `allowed-tools` | Opcionais, do formato Agent Skills. O hub ignora `allowed-tools`: as ferramentas são as da parte |

- **O passo a passo** tem até 20.000 caracteres. O que passar disso vai para arquivos de apoio
  (até 20, de até 100.000 caracteres cada, só texto).
- **Quem recebe:** cada receita nativa pede as skills dela no manifesto, com uma faixa de versão
  (`"dependencies": { "skills": { "com.hubagentes.skill.pesquisa-com-fontes": "^1.0.0" } }`). As
  skills que a pessoa instala valem para todas as partes. O nome de cada skill é único.
- **Na etapa,** as instruções da parte listam o nome e a descrição de cada skill. Quando a etapa
  combina, a IA chama a ferramenta `usar_skill` (com `nome` e, se quiser, `arquivo`) e recebe o
  texto. Uma IA que trabalha pelo MCP do hub tem a mesma ferramenta.

As 6 nativas ficam em [`skills-nativas/`](../skills-nativas/).

## Validar

```bash
node pacotes/servidor/bin/hubagentes.mjs validar caminho/do/pacote
```

Sem pasta, o comando confere as 8 receitas e as 6 skills nativas. Com pasta (de skill,
ferramenta ou integração), confere o pacote, junto com os nativos, e se cada dependência está
instalada. Sai com código 1 e uma linha por problema quando algo falha.

Para ver o pacote funcionando sem instalar, use `hubagentes testar` (Etapa 14): mostra as
o que a skill entrega (skill) ou roda o código com as
barreiras do hub e os casos de `testes/*.json` (ferramenta e integração). Ver [`sdk.md`](sdk.md#testar).

## Empacotar (Etapa 12)

```bash
node pacotes/servidor/bin/hubagentes.mjs empacotar caminho/do/pacote [--saida arquivo.hubpkg] [--chave chave.pem]
```

O comando confere o pacote (como o `validar`) e gera `<id>-<versão>.hubpkg`. Com `--chave`, o
arquivo sai assinado. Para criar uma chave Ed25519 (Etapa 14; também serve a do
`openssl genpkey -algorithm ed25519`):

```bash
node pacotes/servidor/bin/hubagentes.mjs chave --saida chave.pem
```

Guarde a chave: as versões seguintes do pacote precisam ser assinadas com ela (veja abaixo).

### O arquivo `.hubpkg`

É um zip comum com:

- **os arquivos do pacote,** com o `manifest.json` na raiz;
- **`hubpkg.json`,** a lista de integridade:

  ```json
  {
    "format": 1,
    "package": "com.empresa.agent.analista-vendas",
    "version": "1.0.0",
    "algorithm": "sha256",
    "files": { "manifest.json": "<sha256>", "agent/agent.yaml": "<sha256>" }
  }
  ```

- **`hubpkg.sig`** (opcional), a assinatura Ed25519 dos bytes exatos do `hubpkg.json`:

  ```json
  { "algorithm": "ed25519", "public_key": "<32 bytes em base64>", "signature": "<64 bytes em base64>" }
  ```

O empacotador é reproduzível: a mesma pasta dá sempre os mesmos bytes (arquivos em ordem, data
fixa, mesma compressão). Ficam de fora os arquivos ocultos e outros `.hubpkg`.

O hub recusa o arquivo quando:

- um caminho não é relativo ou sai do pacote (`/`, `..`, `\`, letra de disco);
- há link simbólico, criptografia, zip64 ou nome repetido (também só por maiúsculas);
- passa de 300 arquivos, 5 MB por arquivo ou 25 MB no total, conferidos no que sai da
  descompactação (uma bomba de zip para no limite);
- um arquivo não está na lista de integridade, está com o hash errado, ou falta;
- a assinatura existe e não confere;
- o `package` e a `version` do `hubpkg.json` não batem com o manifesto.

## Instalar (Etapa 12)

Na página **Extensões** do hub:

- **De um arquivo `.hubpkg`** (distribuição): o hub confere e extrai em
  `<dados>/pacotes/<id>/<versão>`. Ele guarda a versão atual e as duas anteriores, para voltar.
- **De uma pasta** (para quem está criando): o hub lê a pasta onde ela está. Depois de mudar algo,
  use **Recarregar a pasta**. Uma pasta não é confiável só por estar no computador: as permissões
  e as regras são as mesmas.

**Antes de instalar,** a tela de consentimento mostra:

- o pacote, a versão e quem publica;
- o que a skill ensina ou que ferramentas o código traz;
- as permissões pedidas, com as novas marcadas;
- as dependências e a versão instalada de cada uma;
- a assinatura;
- e o que impede a instalação, se algo impede.

Nada fica ativo sem a aprovação. O manifesto só pede: quem decide cada uso continua sendo o hub
(pastas, envios e comandos seguem as regras de Ferramentas e Conexões).

**Regras do gerenciador:**

- **Dependências por faixa de versão.** O pacote só entra se o que ele pede está instalado
  (nativo ou não) e ativo numa versão que serve. Um pacote pode depender de uma tool ou
  integração (`dependencies.tools`, `dependencies.integrations`).
- **Nomes únicos.** O nome de uma skill não repete o de outra, nativa ou não.
- **Atualizar** pede só o que é novo. Uma versão (ou uma pasta relida) que pede mais fica parada
  até a pessoa aprovar. A mesma versão com outro conteúdo não entra por cima. Uma versão mais
  antiga também não: para isso existe **Voltar à versão anterior**.
- **Assinatura.** Se a versão instalada veio assinada, as próximas precisam da mesma chave. Uma
  versão sem assinatura, ou com outra chave, é recusada. Para trocar de chave, remova o pacote e
  instale de novo.
- **Desativar, remover ou voltar** não pode quebrar quem depende. O hub diz quem deixaria de
  funcionar.
- **Remover** apaga os arquivos que o hub extraiu e as permissões aprovadas. A pasta de
  desenvolvimento nunca é apagada, e o trabalho fica: tarefas, resultados e histórico. Instalado
  de novo, o pacote volta como estava.
- **Os nativos** não se desativam nem se removem.
- **Um pacote com defeito não derruba o hub.** Se um arquivo extraído muda depois de instalado
  (os hashes são conferidos a cada início), ou se a pasta some, o pacote fica marcado "com
  problema" com o motivo. O resto carrega.

O que acontece com cada pacote (instalou, aprovou, atualizou, voltou, desativou, removeu) fica no
banco, e a página mostra os últimos eventos.


## Código (Etapa 13)

Uma **ferramenta** (`tool`) ou **integração** (`integration`, quando fala com uma conta ou
serviço de fora e precisa de credencial) traz código. O código é um **servidor MCP por stdio**
em Node.js, sem nada do hub: qualquer servidor MCP serve, inclusive um escrito à mão (JSON-RPC,
uma mensagem por linha). Exemplo completo, com as duas ferramentas e a credencial:
[`exemplos/aviso-webhook/`](../exemplos/aviso-webhook/). O `hubagentes criar tool` e o
`hubagentes criar integration` (Etapa 14) trazem o ajudante do SDK (`hubagentes-mcp.mjs`), que cuida
do protocolo e confere a entrada; veja [`sdk.md`](sdk.md#escrever-o-código).

```text
aviso-webhook/
├── manifest.json   type "integration", runtime "node", entrypoint.definition "codigo.yaml"
├── codigo.yaml     o que o hub roda e tudo o que o código pode fazer
└── servidor.mjs    o servidor MCP
```

```yaml
principal: servidor.mjs        # o arquivo que o hub roda (.mjs, .cjs ou .js, dentro do pacote)
ferramentas:                   # o que as IAs recebem; outras que o servidor tiver ficam de fora
  - nome: enviar_aviso         # o nome da ferramenta no servidor MCP
    titulo: Enviar um aviso
    descricao: Manda uma mensagem curta para o canal do webhook.
    acesso: enviar             # ler | escrever | enviar
limites:                       # opcional
  tempo_s: 15                  # por chamada (padrão 20, até 120)
  memoria_mb: 64               # (padrão 128, até 1024)
rede:                          # os endereços que o código usa (nome, ou *.dominio); sem a lista, sem rede
  - hooks.slack.com
credenciais:                   # só na integração
  - id: webhook
    rotulo: Endereço do webhook
    variavel: AVISO_WEBHOOK_URL   # a variável de ambiente que o código lê
```

O manifesto pede `code.run`; com `rede`, também `network.web`; com `credenciais`, também
`credentials.use`. O validador recusa o que falta e avisa o que sobra.

**Como o hub roda o código.** Cada pacote ativo é um processo Node separado:

| Limite | Como |
|---|---|
| Arquivos | O modelo de permissões do Node (`--permission`): lê só a pasta do pacote e a pasta de dados dele (`<dados>/pacotes/<id>/.dados`, que é o `HOME` do processo); escreve só nesta. Sem outros programas, workers ou módulos nativos. Sem esse modelo no Node do hub, o código não roda |
| Tempo | Cada chamada tem o limite da definição; passou, o processo é morto (a próxima chamada liga de novo) |
| Memória | `--max-old-space-size`; passou, o processo para e o hub diz por quê |
| Rede | Sem `rede`, no Linux o sistema corta a rede do processo (`unshare -rn`). Em todo lugar, uma guarda carregada antes do código só deixa conectar (TCP, TLS, `fetch`, DNS) nos endereços declarados. A guarda roda dentro do processo do pacote: é uma barreira do Node, não do sistema, e a tela diz qual das duas vale |
| Ambiente | Nada do ambiente do hub. Só `HOME`, as pastas temporárias, `HUBAGENTES_PACOTE`, `HUBAGENTES_REDE` (a lista declarada) e as credenciais que a pessoa deu, cada uma na variável declarada |

**O que a pessoa decide.**

- **Confiança.** Instalar (ou ativar) um pacote com código pede, além das permissões, a caixa
  "Confio neste pacote". Vale para as versões seguintes, até remover.
- **Quem usa.** No cartão do pacote, a pessoa marca que tipos de trabalho recebem as ferramentas.
- **Credenciais.** A pessoa digita no cartão do pacote; o valor vai para o cofre do sistema (o
  mesmo das chaves das IAs) e só este pacote recebe. Remover o pacote apaga as credenciais dele.
- **Cada uso.** `ler` roda sozinha. `escrever` e `enviar` perguntam a cada uso, mostrando o que
  vai sair. Com o serviço "Outros servidores MCP" em manual numa tarefa, toda ferramenta de
  extensão pergunta; bloqueado, nenhuma chega à IA.

Para as IAs, a ferramenta aparece como `ext__<pacote>__<ferramenta>`, com o título e a
descrição da definição (os que a pessoa viu ao instalar), não os do servidor. Um pacote que não
liga não segura a etapa: fica de fora, com o problema marcado na página Extensões.
