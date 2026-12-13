/**
 * Etapa 14: os modelos prontos do `hubagentes criar`. Cada modelo sai válido (passa no
 * `hubagentes validar` e no `hubagentes testar`) e com textos de exemplo para trocar.
 *
 * D82: sem o modelo de agente (o HUD de Criação não tem agentes).
 *
 * - skill: manifest.json, SKILL.md e README.md;
 * - tool: manifest.json, codigo.yaml, servidor.mjs, o ajudante hubagentes-mcp.mjs (com os
 *   tipos), testes/exemplos.json e README.md. Sem rede e sem credenciais;
 * - integration: o mesmo, com um endereço de rede e uma credencial (o token da API).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PUBLICADOR_NATIVO, VERSAO_HPS } from "@hubagentes/contratos";
import { ErroHub } from "@hubagentes/nucleo";

export const TIPOS_DE_MODELO = ["skill", "tool", "integration"] as const;
export type TipoDeModelo = (typeof TIPOS_DE_MODELO)[number];

export interface OpcoesDeCriar {
  tipo: TipoDeModelo;
  /** O nome curto do pacote (minúsculas, números e hífen): vira o fim do id. */
  nome: string;
  /** A pasta onde o pacote é criado (padrão: a atual). O pacote fica em <pasta>/<nome>. */
  pasta?: string;
  /** O publicador, em domínio invertido (padrão: dev.local). */
  publicador?: string;
  nomeDoPublicador?: string;
}

export interface PacoteCriado {
  id: string;
  pasta: string;
  arquivos: string[];
}

export const PUBLICADOR_PADRAO = "dev.local";
const NOME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PUBLICADOR = /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/;

/** "analista-de-vendas" → "Analista de vendas". */
const titulo = (nome: string) => {
  const t = nome.replace(/-/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** O ajudante de servidor MCP (copiado para dentro do pacote: o código não usa npm). */
export function arquivosDoAjudante(): Record<string, string> {
  const ler = (nome: string) => readFileSync(new URL(`../modelo/${nome}`, import.meta.url), "utf8");
  return { "hubagentes-mcp.mjs": ler("hubagentes-mcp.mjs"), "hubagentes-mcp.d.mts": ler("hubagentes-mcp.d.mts") };
}

const json = (dados: unknown) => `${JSON.stringify(dados, null, 2)}\n`;

function manifesto(o: Required<Pick<OpcoesDeCriar, "tipo" | "nome" | "publicador" | "nomeDoPublicador">>, extra: Record<string, unknown>) {
  return json({
    schema_version: VERSAO_HPS,
    id: `${o.publicador}.${o.tipo}.${o.nome}`,
    name: titulo(o.nome),
    version: "0.1.0",
    type: o.tipo,
    description: DESCRICOES[o.tipo],
    publisher: { id: o.publicador, name: o.nomeDoPublicador },
    compatibility: { hub: ">=0.1.0 <1.0.0", sdk: "^0.1.0" },
    ...extra,
    readme: "README.md",
  });
}

const DESCRICOES: Record<TipoDeModelo, string> = {
  skill: "O passo a passo que esta skill ensina, em uma frase (troque este texto).",
  tool: "O que estas ferramentas fazem, em uma frase (troque este texto).",
  integration: "O serviço que esta integração liga ao hub, em uma frase (troque este texto).",
};

function skill(o: Required<OpcoesDeCriar>): Record<string, string> {
  return {
    "manifest.json": manifesto(o, { entrypoint: { skill: "SKILL.md" }, runtime: { type: "declarative" } }),
    "SKILL.md": `---
name: ${o.nome}
description: O que esta skill ensina e quando usar. A IA lê só esta linha antes de carregar o resto (troque este texto).
---

# ${titulo(o.nome)}

## O passo a passo
1. O primeiro passo.
2. O segundo passo.

## As regras
- Uma regra que vale sempre.
`,
    "README.md": `# ${titulo(o.nome)}

Uma skill para o HUD de Criação, criada com \`hubagentes criar skill ${o.nome}\`: um passo a passo
que as IAs carregam quando a parte combina (ferramenta \`usar_skill\`). Instalada, vale para todas
as partes.

- \`SKILL.md\`: o cabeçalho (o nome e quando usar) e o passo a passo, até 20 mil caracteres.
- Arquivos de apoio (.md, .txt, .csv, .json, .yaml) na pasta vão junto; a IA pede pelo nome.

## Testar e empacotar

\`\`\`
hubagentes validar ${o.nome}
hubagentes testar ${o.nome}
hubagentes empacotar ${o.nome}
\`\`\`
`,
  };
}

const LEIA_O_CODIGO = `## Como o hub roda o código

Num processo separado, com o Node em modo de permissões:
- lê só a pasta do pacote; escreve só na pasta de dados dele (\`contexto.pasta\`);
- sem outros programas, sem workers e sem módulos nativos;
- cada chamada tem o limite de tempo do codigo.yaml; passou, o processo é parado. A memória também;
- rede só para os endereços da lista \`rede\` (sem a lista, sem rede);
- nada do ambiente do hub: só as credenciais que a pessoa guardou, cada uma na variável declarada.

As IAs recebem só as ferramentas do codigo.yaml, com o título e a descrição de lá.
\`ler\` roda sozinho; \`escrever\` e \`enviar\` perguntam à pessoa a cada uso.

O \`servidor.mjs\` usa o \`hubagentes-mcp.mjs\` (o ajudante do SDK, sem dependências), que cuida do
protocolo MCP e confere a entrada pelo esquema. A saída padrão é do protocolo: \`console.log\` vai
para a saída de erro.`;

function codigo(o: Required<OpcoesDeCriar>, integracao: boolean): Record<string, string> {
  const variavel = `${/^[a-z]/.test(o.nome) ? "" : "API_"}${o.nome.toUpperCase().replace(/-/g, "_")}_TOKEN`;
  const definicao = integracao
    ? `# A definição do código (HPS ${VERSAO_HPS}): o arquivo que o hub roda e tudo o que o código pode fazer.
# O hub só oferece aos agentes as ferramentas declaradas aqui, com estes títulos e descrições.
principal: servidor.mjs

ferramentas:
  - nome: consultar
    titulo: Consultar a API
    descricao: Faz uma consulta (GET) na API do serviço e devolve a resposta.
    acesso: ler # ler roda sozinho; escrever e enviar perguntam à pessoa a cada uso

limites:
  tempo_s: 20 # por chamada (até 120)
  memoria_mb: 64 # (até 1024)

# Os endereços que o código usa (troque pelo do seu serviço). O resto da rede fica bloqueado.
rede:
  - api.exemplo.com

# A pessoa digita a credencial na página Extensões; o cofre do sistema guarda.
# O código lê pela variável (no servidor.mjs: contexto.credencial("${variavel}")).
credenciais:
  - id: token
    rotulo: Token da API
    variavel: ${variavel}
`
    : `# A definição do código (HPS ${VERSAO_HPS}): o arquivo que o hub roda e tudo o que o código pode fazer.
# O hub só oferece aos agentes as ferramentas declaradas aqui, com estes títulos e descrições.
principal: servidor.mjs

ferramentas:
  - nome: contar_palavras
    titulo: Contar palavras
    descricao: Conta as palavras e os caracteres de um texto.
    acesso: ler # ler roda sozinho; escrever e enviar perguntam à pessoa a cada uso
  - nome: anotar
    titulo: Anotar
    descricao: Guarda uma anotação curta na pasta de dados do pacote e diz quantas já há.
    acesso: escrever

limites:
  tempo_s: 10 # por chamada (até 120)
  memoria_mb: 64 # (até 1024)

# Sem a lista "rede", o código não acessa a internet. Para usar um serviço, declare o endereço
# (e peça a permissão network.web no manifest.json):
# rede:
#   - api.empresa.com
`;
  const servidor = integracao
    ? `// ${titulo(o.nome)}: o servidor MCP da integração. O hub roda este arquivo num processo
// separado (veja o README). A credencial chega na variável declarada no codigo.yaml.
import { ErroDaFerramenta, servir } from "./hubagentes-mcp.mjs";

const BASE = "https://api.exemplo.com";

servir({
  nome: "${o.nome}",
  versao: "0.1.0",
  ferramentas: {
    consultar: {
      descricao: "Faz uma consulta (GET) na API do serviço e devolve a resposta.",
      entrada: {
        type: "object",
        properties: { caminho: { type: "string", description: "O caminho na API, começando com /, como /v1/status.", maxLength: 500 } },
        required: ["caminho"],
        additionalProperties: false,
      },
      async executar({ caminho }, contexto) {
        if (!caminho.startsWith("/") || caminho.startsWith("//")) throw new ErroDaFerramenta("O caminho começa com uma barra, como /v1/status.");
        const token = contexto.credencial("${variavel}");
        const resposta = await fetch(new URL(caminho, BASE), {
          headers: { authorization: \`Bearer \${token}\`, accept: "application/json" },
          signal: AbortSignal.any([contexto.sinal, AbortSignal.timeout(15_000)]),
        });
        const texto = await resposta.text();
        if (!resposta.ok) throw new ErroDaFerramenta(\`A API respondeu \${resposta.status}: \${texto.slice(0, 200)}\`);
        return texto.slice(0, 10_000);
      },
    },
  },
});
`
    : `// ${titulo(o.nome)}: o servidor MCP do pacote. O hub roda este arquivo num processo separado
// (veja o README).
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { servir } from "./hubagentes-mcp.mjs";

servir({
  nome: "${o.nome}",
  versao: "0.1.0",
  ferramentas: {
    contar_palavras: {
      descricao: "Conta as palavras e os caracteres de um texto.",
      entrada: {
        type: "object",
        properties: { texto: { type: "string", description: "O texto a contar.", maxLength: 100000 } },
        required: ["texto"],
        additionalProperties: false,
      },
      executar({ texto }) {
        const palavras = texto.split(/\\s+/).filter(Boolean).length;
        return \`\${palavras} palavra(s) e \${texto.length} caractere(s).\`;
      },
    },
    anotar: {
      descricao: "Guarda uma anotação curta na pasta de dados do pacote.",
      entrada: {
        type: "object",
        properties: { nota: { type: "string", minLength: 1, maxLength: 500 } },
        required: ["nota"],
        additionalProperties: false,
      },
      executar({ nota }, contexto) {
        // A pasta de dados do pacote é o único lugar onde o código pode escrever.
        const arquivo = join(contexto.pasta, "anotacoes.txt");
        appendFileSync(arquivo, \`\${nota.replace(/\\s+/g, " ").trim()}\\n\`);
        const total = readFileSync(arquivo, "utf8").split("\\n").filter(Boolean).length;
        return \`Anotado. Já são \${total} anotação(ões).\`;
      },
    },
  },
});
`;
  const casos = integracao
    ? [
        { nome: "recusa um caminho sem barra", ferramenta: "consultar", entrada: { caminho: "v1/status" }, espera: { erro: true, contem: "barra" } },
        { nome: "confere a entrada pelo esquema", ferramenta: "consultar", entrada: {}, espera: { erro: true, contem: "caminho: obrigatório" } },
      ]
    : [
        { nome: "conta as palavras", ferramenta: "contar_palavras", entrada: { texto: "um dois três" }, espera: { contem: "3 palavra" } },
        { nome: "confere a entrada pelo esquema", ferramenta: "contar_palavras", entrada: {}, espera: { erro: true, contem: "texto: obrigatório" } },
        { nome: "anota na pasta de dados", ferramenta: "anotar", entrada: { nota: "primeira" }, espera: { contem: "1 anotação" } },
      ];
  const testar = integracao ? `hubagentes testar ${o.nome} --credencial token=SEU_TOKEN` : `hubagentes testar ${o.nome}`;
  return {
    "manifest.json": manifesto(o, {
      entrypoint: { definition: "codigo.yaml" },
      runtime: { type: "node" },
      permissions: integracao ? ["code.run", "network.web", "credentials.use"] : ["code.run"],
    }),
    "codigo.yaml": definicao,
    "servidor.mjs": servidor,
    ...arquivosDoAjudante(),
    "testes/exemplos.json": json(casos),
    "README.md": `# ${titulo(o.nome)}

${integracao ? "Uma integração" : "Uma ferramenta"} para o hubagentes, criada com \`hubagentes criar ${o.tipo} ${o.nome}\`.

- \`manifest.json\`: o id, a versão, o publicador e as permissões.
- \`codigo.yaml\`: o arquivo que o hub roda, as ferramentas, os limites${integracao ? ", a rede e a credencial" : " e a rede"}.
- \`servidor.mjs\`: o código das ferramentas.
- \`hubagentes-mcp.mjs\`: o ajudante do SDK (não precisa mexer).
- \`testes/*.json\`: os casos que o \`hubagentes testar\` roda.

## Testar e empacotar

\`\`\`
hubagentes validar ${o.nome}
${testar}
hubagentes empacotar ${o.nome} --chave chave.pem
\`\`\`

O \`testar\` roda o código com as mesmas barreiras do hub e confere cada caso de \`testes/*.json\`:
\`{ "ferramenta": "...", "entrada": { ... }, "espera": { "contem": "...", "erro": false } }\`.${integracao ? "\nA credencial do teste vai pela linha de comando; nunca ponha a credencial num arquivo do pacote." : ""}

Para assinar, crie a chave uma vez com \`hubagentes chave --saida chave.pem\` e guarde fora do pacote.
Instale o \`.hubpkg\` no hub em Extensões > Instalar de um arquivo.

${LEIA_O_CODIGO}
`,
  };
}

/** Cria a pasta do pacote com o modelo do tipo. Não sobrescreve: a pasta precisa estar vazia. */
export function criarPacote(opcoes: OpcoesDeCriar): PacoteCriado {
  const { tipo, nome } = opcoes;
  if ((tipo as string) === "agent") throw new ErroHub("Pacotes de agente não existem mais: o HUD de Criação não tem agentes. Crie uma skill (um passo a passo) ou uma ferramenta (tool).");
  if (!(TIPOS_DE_MODELO as readonly string[]).includes(tipo)) throw new ErroHub(`Tipo de pacote desconhecido: ${tipo}. Use ${TIPOS_DE_MODELO.join(", ")}.`);
  if (!NOME.test(nome) || nome.length > 40) throw new ErroHub(`O nome "${nome}" não serve: use minúsculas, números e hífen, como analista-de-vendas (até 40 caracteres).`);
  const publicador = opcoes.publicador ?? PUBLICADOR_PADRAO;
  if (!PUBLICADOR.test(publicador)) throw new ErroHub(`O publicador "${publicador}" não serve: use um domínio invertido em minúsculas, como com.empresa.`);
  if (publicador === PUBLICADOR_NATIVO || publicador.startsWith(`${PUBLICADOR_NATIVO}.`)) throw new ErroHub(`${PUBLICADOR_NATIVO} é reservado aos pacotes nativos do hub.`);
  const completas: Required<OpcoesDeCriar> = {
    tipo,
    nome,
    pasta: opcoes.pasta ?? ".",
    publicador,
    nomeDoPublicador: opcoes.nomeDoPublicador?.trim() || publicador,
  };
  const destino = resolve(completas.pasta, nome);
  if (existsSync(destino) && readdirSync(destino).length) throw new ErroHub(`A pasta ${destino} já existe e não está vazia.`);
  const arquivos = tipo === "skill" ? skill(completas) : codigo(completas, tipo === "integration");
  for (const [caminho, conteudo] of Object.entries(arquivos)) {
    const alvo = join(destino, caminho);
    mkdirSync(dirname(alvo), { recursive: true });
    writeFileSync(alvo, conteudo);
  }
  return { id: `${publicador}.${tipo}.${nome}`, pasta: destino, arquivos: Object.keys(arquivos).sort() };
}
