# Criar uma extensão para o hubagentes (SDK, Etapa 14)

Este guia leva do zero a uma extensão instalada no hub: um **agente**, uma **skill**, uma
**ferramenta** (`tool`) ou uma **integração** (`integration`, quando fala com um serviço de fora e
precisa de credencial). O formato dos pacotes está em [hps.md](hps.md); aqui fica o como fazer.

Tudo o que este guia usa vem do SDK (`pacotes/sdk`, o `@hubagentes/sdk`) e da linha de comando
`hubagentes`. Nenhum comando daqui mexe nos dados do seu hub.

## O que você precisa

- **Node.js 24** ou mais novo.
- **O repositório do hubagentes**, com as dependências instaladas. O SDK ainda não está no npm: vai
  junto com o catálogo remoto (D32).

```bash
git clone <endereço do repositório> hubagentes
cd hubagentes
npm install
```

Os comandos têm dois jeitos de rodar:
- **Dentro da pasta do repositório** (ou de uma subpasta): `npm run hubagentes -- <comando>`. As
  pastas valem a partir de onde você está.
- **Em qualquer pasta:** `node <repositório>/pacotes/servidor/bin/hubagentes.mjs <comando>`. Vale
  criar um apelido no terminal:
  `alias hubagentes="node ~/hubagentes/pacotes/servidor/bin/hubagentes.mjs"`.

No resto do guia, `hubagentes` quer dizer um desses dois jeitos.

## Em cinco passos

```bash
hubagentes criar tool contador --publicador com.suaempresa --nome-publicador "Sua Empresa"
# troque os textos de exemplo (veja abaixo o que cada arquivo faz)
hubagentes validar contador
hubagentes testar contador
hubagentes empacotar contador
```

No hub: **Extensões > Instalar de um arquivo**, escolha o `.hubpkg`, confira as permissões e o
que o código pode fazer, e instale.

- `criar` faz a pasta pelo modelo pronto. O pacote sai válido e com textos de exemplo para trocar.
- `validar` confere o pacote como o hub confere ao instalar: o manifesto, a definição, as
  permissões, a equipe com os agentes nativos e as skills pedidas.
- `testar` simula o hub (veja [Testar](#testar)).
- `empacotar` confere de novo e gera o `<id>-<versão>.hubpkg`.

O publicador é o seu domínio ao contrário, em minúsculas (`com.suaempresa`). Sem
`--publicador`, fica `dev.local`, que serve para testar. `com.hubagentes` é só dos pacotes nativos.

## Os quatro modelos

| `hubagentes criar ...` | O que sai | Para quê |
|---|---|---|
| `agent <nome> [--personagem Nome]` | `manifest.json`, `agent/agent.yaml`, `README.md` | Um agente novo na equipe, com papel, personagem e capacidades só dele |
| `skill <nome>` | `manifest.json`, `SKILL.md`, `README.md` | Um passo a passo que os agentes carregam quando a etapa combina |
| `tool <nome>` | `manifest.json`, `codigo.yaml`, `servidor.mjs`, `hubagentes-mcp.mjs`, `testes/exemplos.json`, `README.md` | Ferramentas com código, sem rede e sem credencial |
| `integration <nome>` | os mesmos da tool, com rede e uma credencial | Ferramentas que falam com um serviço de fora, com o token da pessoa |

O nome usa minúsculas, números e hífen (`analista-de-vendas`). Ele vira o fim do id do pacote
(`com.suaempresa.agent.analista-de-vendas`) e, no agente, o papel.

### Agente

Troque os textos do `agent/agent.yaml`. Três regras que o `validar` confere:
- **O personagem tem nome único** na equipe. Nix, Patch, Glitch, Byte, Nova, Hex, Quark e Dot já
  existem.
- **Cada capacidade tem um dono só.** O Dot delega por elas (`area.acao`, como `vendas.funil`).
  Para compartilhar um jeito de fazer, use uma skill.
- **Cada ferramenta pede a permissão dela** no `manifest.json`. Por exemplo, `ler_arquivo` pede
  `files.read`. A lista completa está em [hps.md](hps.md#permissões).

Para o agente usar uma skill por padrão, ponha no `manifest.json` dele:

```json
"dependencies": { "skills": { "com.suaempresa.skill.checklist-de-envio": "^0.1.0" } }
```

### Skill

O `SKILL.md` tem um cabeçalho com o nome e a descrição, e depois o passo a passo (até 20 mil
caracteres). Antes de carregar, o agente vê só o nome e a descrição. Escreva a descrição dizendo
quando usar. Arquivos de apoio (`.md`, `.txt`, `.csv`, `.json`, `.yaml`) na pasta vão junto, e o
agente pede cada um pelo nome.

### Ferramenta e integração

- `codigo.yaml`: o que o hub roda e tudo o que o código pode fazer. Só as ferramentas declaradas
  aqui chegam aos agentes, com este título e esta descrição. O formato completo está em
  [hps.md](hps.md#código-etapa-13).
- `servidor.mjs`: o código, um servidor MCP por stdio em Node.js.
- `hubagentes-mcp.mjs`: o ajudante do SDK, um arquivo só e sem dependências (não precisa mexer).
  O `hubagentes-mcp.d.mts` ao lado dá os tipos para o editor.

## Escrever o código

O modelo já vem pronto. Uma ferramenta tem a descrição, o esquema da entrada e a função
`executar`:

```js
import { ErroDaFerramenta, servir } from "./hubagentes-mcp.mjs";

servir({
  nome: "contador",
  versao: "0.1.0",
  ferramentas: {
    contar_palavras: {
      descricao: "Conta as palavras de um texto.",
      entrada: {
        type: "object",
        properties: { texto: { type: "string", maxLength: 100000 } },
        required: ["texto"],
        additionalProperties: false,
      },
      executar({ texto }, contexto) {
        if (!texto.trim()) throw new ErroDaFerramenta("O texto está vazio.");
        return `${texto.split(/\s+/).filter(Boolean).length} palavra(s).`;
      },
    },
  },
});
```

- **A entrada é conferida antes de chamar.** Campo faltando ou do tipo errado volta para o
  agente como erro, por exemplo: `Entrada inválida: texto: obrigatório`. O ajudante entende
  `type`, `properties`, `required`, `additionalProperties`, `enum`, `minLength`, `maxLength`,
  `minimum`, `maximum`, `items`, `minItems` e `maxItems`.
- **O que `executar` devolve** vira a resposta: um texto, ou um objeto, que vira JSON.
- **Erros:** `throw new ErroDaFerramenta("...")` para uma mensagem que a pessoa vai ler. Qualquer
  outro erro vira `Falhou: <mensagem>`.
- **O `contexto` da chamada:**

| Campo | O que é |
|---|---|
| `contexto.pasta` | A pasta de dados do pacote, o único lugar onde o código pode escrever |
| `contexto.credencial("VARIAVEL")` | O valor da credencial declarada no codigo.yaml. Sem valor, a chamada para e diz onde guardar |
| `contexto.sinal` | Um `AbortSignal`, cancelado quando o hub cancela a chamada ou fecha a conversa. Passe para o `fetch` |
| `contexto.rede` | Os endereços declarados no codigo.yaml |
| `contexto.progresso(feito, total, mensagem)` | Avisa o andamento, quando o hub pede |
| `contexto.log(...)` | Escreve na saída de erro |

**O que o código não pode fazer.** O hub roda o código num processo separado:
- lê só a pasta do pacote e escreve só em `contexto.pasta`;
- não roda outros programas, workers nem módulos nativos;
- tem limite de tempo por chamada e de memória;
- só acessa a rede nos endereços da lista `rede`;
- não recebe nada do ambiente do hub. O detalhe está em [hps.md](hps.md#código-etapa-13).

Por isso:
- **Sem `node_modules`.** O código não instala pacotes do npm. Se precisar de uma biblioteca,
  junte tudo num arquivo só com um empacotador (esbuild, rollup) e aponte o `principal` para ele.
- **TypeScript:** compile para `.mjs` e aponte o `principal` para o arquivo compilado.
- **A saída padrão é o canal do protocolo.** O ajudante manda o `console.log` para a saída de
  erro, mas escreva com `contexto.log`.
- **Qualquer servidor MCP por stdio serve.** O ajudante é só um atalho. O
  [exemplo aviso-webhook](../exemplos/aviso-webhook/) é escrito à mão, sem ele.

## Testar

```bash
hubagentes testar <pasta> [outras pastas] [--credencial id=valor] [--rede endereço]
```

O `testar` primeiro confere tudo como o `validar`. Depois, pelo tipo do pacote:
- **Agente:** monta a equipe com ele dentro e mostra as instruções que a IA recebe, do jeito que
  o hub monta. Ficam de fora as regras da empresa e a tarefa.
- **Skill:** mostra o que o agente vê antes de carregar e o que a ferramenta `usar_skill`
  devolve.
- **Ferramenta e integração:** roda o código com as **mesmas barreiras do hub**, numa pasta de
  dados temporária. Confere que o servidor tem cada ferramenta declarada e roda os casos de
  `testes/*.json`.

Com outras pastas, elas entram junto, como um agente e a skill que ele pede:
`hubagentes testar analista-de-vendas checklist-de-envio`.

**Os casos.** Cada arquivo em `testes/` tem um caso ou uma lista:

```json
[
  { "nome": "conta as palavras", "ferramenta": "contar_palavras", "entrada": { "texto": "um dois três" }, "espera": { "contem": "3 palavra" } },
  { "nome": "recusa entrada vazia", "ferramenta": "contar_palavras", "entrada": {}, "espera": { "erro": true, "contem": "obrigatório" } }
]
```

`espera` aceita estas opções:
- `contem`: um texto ou uma lista, sem diferença de maiúsculas;
- `nao_contem`;
- `erro`: a chamada deve terminar em erro. O padrão é não.

O comando sai com código 1 se algum caso ou conferência falhar, então serve para um CI.

**Credenciais no teste.** Nunca ponha a credencial num arquivo do pacote. Dois jeitos:
- `--credencial token=valor`: fica no histórico do terminal;
- `--credencial token`, sem valor: lê da variável que o codigo.yaml declara. Por exemplo,
  `MINHA_API_TOKEN=... hubagentes testar minha-api --credencial token`.

**Um serviço de mentira.** `--rede 127.0.0.1` libera um endereço só no teste, sem mudar o
codigo.yaml. Serve para testar contra um servidor no seu computador.

## Assinar

```bash
hubagentes chave --saida chave.pem
hubagentes empacotar contador --chave chave.pem
```

A chave é Ed25519, e o comando mostra a impressão que o hub exibe em "Assinado por". Guarde a
chave fora da pasta do pacote e não compartilhe. As próximas versões precisam da mesma chave: o hub
recusa uma atualização assinada com outra. Uma chave do `openssl genpkey -algorithm ed25519`
também serve.

## Instalar e usar no hub

1. **Extensões > Instalar de um arquivo**, com o `.hubpkg`. Durante o desenvolvimento, também dá
   para instalar da pasta.
2. **Confira o consentimento:** as permissões, as ferramentas, os limites, a rede e as
   credenciais. Para código, marque "Confio neste pacote".
3. **Integração:** no cartão do pacote, digite a credencial. Ela vai para o cofre do sistema e só
   este pacote recebe.
4. **Quem usa:** por padrão, os agentes que dependem do pacote. No cartão, marque quem mais recebe
   as ferramentas.
5. **Use:** os agentes chamam as ferramentas. `ler` roda sozinha; `escrever` e `enviar` perguntam
   a cada uso.

Para mudar uma versão instalada, suba a `version` no manifest.json e instale de novo. O hub
atualiza e guarda a versão anterior para voltar.

## Python

O hub ainda não roda código Python de pacote. O Python não tem um modelo de permissões como o do
Node, e o código de pacote só roda com as barreiras da Etapa 13. Ver a D80 em
[decisoes.md](decisoes.md).

Quem escreve em Python usa o **SDK oficial do MCP para Python** e liga o servidor ao hub como um
servidor MCP de fora:

1. Escreva o servidor seguindo o início rápido oficial: <https://py.sdk.modelcontextprotocol.io/>.
   - Use o transporte stdio.
   - Escreva o log na saída de erro.
   - Na versão 2, a classe `FastMCP` passou a se chamar `MCPServer`. Siga o import da versão que
     você instalar.
2. No hub: **Ferramentas > Integrações > Servidores MCP de fora**.
   - Escolha "Comando" e digite o comando que roda o servidor, como
     `python3 /caminho/do/servidor.py`.
   - Esse servidor roda como um programa seu, sem as barreiras dos pacotes. Por isso, cada uso
     pergunta, a não ser que você marque "Confiável".

## O SDK no seu código

Para testar pacotes no seu próprio CI, ou montar outras ferramentas, o `@hubagentes/sdk` exporta o
que a linha de comando usa:

| Função | Para quê |
|---|---|
| `criarPacote({ tipo, nome, pasta, publicador })` | Os modelos prontos |
| `validarPastas([pasta, ...])` | A validação, com a equipe nativa |
| `testarPacote(pasta, { credenciais, redeExtra, casos })` | O simulador; devolve as linhas, os casos e as instruções |
| `empacotar(pasta, { chavePrivada })`, `lerHubpkg(bytes)`, `gerarChave()` | O `.hubpkg` e a assinatura |
| `criarCodigoDasExtensoes(...)` | Como o hub roda o código (o mesmo do simulador) |
| Os contratos da HPS | Os esquemas e os validadores (`Manifesto`, `DefinicaoDeCodigo`, `validarPacoteDeCodigo`...) |

O ajudante do servidor também sai como `@hubagentes/sdk/servidor`. O SDK não depende do painel e
não dá acesso ao banco, ao cofre nem aos arquivos do hub.

## Problemas comuns

| A mensagem | O que fazer |
|---|---|
| `o código não ligou: ...` | O servidor quebrou ao começar. A linha mostra o erro; rode `node servidor.mjs` na pasta para ver inteiro |
| `Access to this API has been restricted` | O código tentou ler ou escrever fora da pasta permitida, ou rodar outro programa. Use `contexto.pasta` |
| `o pacote não declarou a rede para X` | Ponha o endereço em `rede` no codigo.yaml e peça `network.web` no manifest.json |
| `passou do limite de tempo (N s)` | Suba `limites.tempo_s` (até 120) ou faça menos por chamada |
| `passou do limite de memória` | Suba `limites.memoria_mb` (até 1024) |
| `o codigo.yaml declara, mas o servidor não tem` | O nome da ferramenta no `servidor.mjs` não bate com o `nome` no codigo.yaml |
| `o nome X já é de ...` / `a capacidade X já é de ...` | Agente: escolha outro personagem ou outra capacidade |
