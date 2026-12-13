import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type Arquetipo,
  caminhoSeguro,
  faixaValida,
  gerarEsquemas,
  satisfaz,
  validarDefinicaoDeAgente,
  validarEquipe,
  validarManifesto,
  validarPacoteDeAgente,
  versaoValida,
} from "../src/index";

/** Um pacote de agente de fora, válido, para cada teste mudar um pedaço. */
const manifesto = (mudar: Record<string, unknown> = {}) => ({
  schema_version: "1.0",
  id: "com.acme.agent.analista-vendas",
  name: "Analista de Vendas",
  version: "1.2.0",
  type: "agent",
  publisher: { id: "com.acme", name: "Acme" },
  compatibility: { hub: ">=0.1.0 <1.0.0" },
  entrypoint: { definition: "agent/agent.yaml" },
  permissions: ["files.read", "data.query"],
  ...mudar,
});

const agente = (mudar: Partial<Arquetipo> = {}) => ({
  id: "analista-vendas",
  nome: "Analista de Vendas",
  personagem: { nome: "Vega", lema: "Lê o funil e acha o gargalo." },
  icone: "grafico",
  descricao: "Analisa vendas por canal e período.",
  tarefa_padrao: "Analise as vendas do material e aponte o que mudou.",
  personalidade: { tom: "objetivo", formalidade: "media" },
  missao: "Mostrar onde as vendas ganham e perdem.",
  sabe_fazer: ["comparar períodos"],
  entrega: ["tabela por canal"],
  nunca: ["inventar número"],
  checklist: ["Os totais batem?"],
  perguntas: [{ id: "canais", pergunta: "Quais canais de venda?" }],
  capacidades: ["vendas.analise"],
  ferramentas: ["ler_arquivo", "consultar_dados"],
  ...mudar,
});

const problemas = (r: { problemas: string[] }) => r.problemas.join("\n");

describe("faixas de versão (semver)", () => {
  it("lê versões e compara como o Semantic Versioning", () => {
    expect(versaoValida("1.0.0")).toBe(true);
    expect(versaoValida("1.0.0-beta.2+build.5")).toBe(true);
    expect(versaoValida("1.0")).toBe(false);
    expect(versaoValida("01.0.0")).toBe(false);
    expect(satisfaz("1.0.0-beta.2", "<1.0.0")).toBe(true);
    expect(satisfaz("1.0.0-beta.2", ">1.0.0-beta.1")).toBe(true);
    expect(satisfaz("1.0.0-alpha", "<1.0.0-1")).toBe(false); // números vêm antes de texto
  });

  it("entende >=, <, ^, ~, * e ||", () => {
    expect(satisfaz("0.1.0", ">=0.1.0 <1.0.0")).toBe(true);
    expect(satisfaz("1.0.0", ">=0.1.0 <1.0.0")).toBe(false);
    expect(satisfaz("1.9.3", "^1.2.0")).toBe(true);
    expect(satisfaz("2.0.0", "^1.2.0")).toBe(false);
    expect(satisfaz("0.2.9", "^0.2.1")).toBe(true);
    expect(satisfaz("0.3.0", "^0.2.1")).toBe(false);
    expect(satisfaz("1.2.9", "~1.2.0")).toBe(true);
    expect(satisfaz("1.3.0", "~1.2.0")).toBe(false);
    expect(satisfaz("3.0.0", "^1.0.0 || ^3.0.0")).toBe(true);
    expect(satisfaz("5.0.0", "*")).toBe(true);
    expect(faixaValida(">=1.0")).toBe(false);
    expect(faixaValida("^1.0.0 ||")).toBe(false);
  });
});

describe("manifesto (HPS 1.0)", () => {
  it("aceita um pacote de agente bem formado e confere os arquivos", () => {
    const r = validarManifesto(manifesto(), { existe: (c) => c === "agent/agent.yaml" });
    expect(problemas(r)).toBe("");
    expect(r.valor?.dependencies).toEqual({ skills: {}, tools: {}, integrations: {}, agents: {} });
    expect(r.valor?.runtime).toEqual({ type: "declarative" });
  });

  it("caminhos ficam presos no pacote", () => {
    for (const ruim of ["/etc/passwd", "../fora.yaml", "agent/../../x", "C:/x", "agent\\x", "./agent.yaml", "a//b", ""]) {
      expect(caminhoSeguro(ruim), ruim).toBe(false);
    }
    expect(caminhoSeguro("agent/agent.yaml")).toBe(true);
    const r = validarManifesto(manifesto({ entrypoint: { definition: "../segredo.yaml" } }));
    expect(problemas(r)).toMatch(/entrypoint\.definition: use um caminho relativo/);
  });

  it("o id é publicador.tipo.nome e não pode fingir outro publicador ou tipo", () => {
    expect(problemas(validarManifesto(manifesto({ id: "com.outro.agent.analista-vendas" })))).toMatch(/precisa ser com\.acme\.agent\.<nome>/);
    expect(problemas(validarManifesto(manifesto({ id: "com.acme.skill.analista-vendas" })))).toMatch(/precisa ser com\.acme\.agent\.<nome>/);
    expect(problemas(validarManifesto(manifesto({ id: "analista" })))).toMatch(/publicador\.tipo\.nome/);
  });

  it("recusa formato, versão, permissão e runtime desconhecidos", () => {
    expect(problemas(validarManifesto(manifesto({ schema_version: "2.0" })))).toMatch(/schema_version/);
    expect(problemas(validarManifesto(manifesto({ version: "1.2" })))).toMatch(/versão semântica/);
    expect(problemas(validarManifesto(manifesto({ permissions: ["root.everything"] })))).toMatch(/permissions/);
    expect(problemas(validarManifesto(manifesto({ permissions: ["files.read", "files.read"] })))).toMatch(/repetidas/);
    expect(problemas(validarManifesto(manifesto({ extra: true })))).toMatch(/extra/);
    expect(problemas(validarManifesto(manifesto({ entrypoint: {} })))).toMatch(/precisa de entrypoint\.definition/);
    expect(problemas(validarManifesto(manifesto({ runtime: { type: "node" } })))).toMatch(/pacotes agent são declarativos/);
  });

  it("confere a compatibilidade com a versão do hub", () => {
    const r = validarManifesto(manifesto({ compatibility: { hub: ">=2.0.0" } }));
    expect(problemas(r)).toMatch(/pede o hub ">=2\.0\.0", e este hub é a versão 0\.1\.0/);
    expect(validarManifesto(manifesto({ compatibility: { hub: ">=2.0.0" } }), { versaoHub: "2.1.0" }).ok).toBe(true);
  });

  it("ninguém se passa por nativo, e nativo é sempre do hub", () => {
    const falso = manifesto({ id: "com.hubagentes.agent.analista-vendas", publisher: { id: "com.hubagentes", name: "hubagentes" } });
    expect(problemas(validarManifesto(falso))).toMatch(/reservado aos pacotes nativos/);
    expect(validarManifesto(falso, { nativo: true }).ok).toBe(true);
    expect(problemas(validarManifesto(manifesto(), { nativo: true }))).toMatch(/nativa precisa ser publicada por com\.hubagentes/);
  });
});

describe("definição do agente", () => {
  const m = validarManifesto(manifesto()).valor!;

  it("aceita a definição e avisa sobre permissão pedida sem uso", () => {
    const comSobra = validarManifesto(manifesto({ permissions: ["files.read", "data.query", "network.web"] })).valor!;
    const r = validarDefinicaoDeAgente(comSobra, agente());
    expect(problemas(r)).toBe("");
    expect(r.avisos.join("\n")).toMatch(/network\.web foi pedida, mas nenhuma ferramenta da receita usa/);
  });

  it("cada ferramenta precisa da permissão dela, e só ferramentas do hub", () => {
    expect(problemas(validarDefinicaoDeAgente(m, agente({ ferramentas: ["ler_arquivo", "terminal"] })))).toMatch(
      /a ferramenta terminal precisa da permissão commands\.run/,
    );
    expect(problemas(validarDefinicaoDeAgente(m, agente({ ferramentas: ["apagar_tudo"] })))).toMatch(/"apagar_tudo" não é uma ferramenta do hub/);
  });

  it("o papel é o fim do id, e todo agente tem uma especialidade (capacidade)", () => {
    expect(problemas(validarDefinicaoDeAgente(m, agente({ id: "outro" })))).toMatch(/precisa ser igual ao fim do id do pacote/);
    expect(problemas(validarDefinicaoDeAgente(m, agente({ capacidades: [] })))).toMatch(/pelo menos uma capacidade/);
  });

  it("valida o pacote inteiro de uma vez", () => {
    const r = validarPacoteDeAgente(manifesto(), agente());
    expect(r.ok).toBe(true);
    expect(r.valor?.agente.personagem.nome).toBe("Vega");
    expect(validarPacoteDeAgente(manifesto({ type: "skill", id: "com.acme.skill.x", entrypoint: { skill: "SKILL.md" } }), agente()).ok).toBe(false);
  });
});

describe("equipe: cada agente é único e especializado (D34)", () => {
  const um = (pacote: string, mudar: Partial<Arquetipo>, nativo = false) => ({
    pacote,
    nativo,
    agente: validarDefinicaoDeAgente(validarManifesto(manifesto()).valor!, agente({ ...mudar })).valor ?? (agente(mudar) as Arquetipo),
  });

  it("aceita agentes com papel, nome e capacidades próprios", () => {
    const r = validarEquipe([um("a", {}), um("b", { id: "redator-seo", personagem: { nome: "Sol", lema: "x" }, capacidades: ["seo.texto"] })]);
    expect(r.ok).toBe(true);
  });

  it("recusa papel repetido, nome repetido e capacidade de outro", () => {
    const r = validarEquipe([
      um("com.hubagentes.agent.analista-vendas", {}, true),
      um("com.acme.agent.analista-vendas", { personagem: { nome: "VEGA", lema: "x" }, capacidades: ["vendas.analise", "vendas.previsao"] }),
    ]);
    expect(problemas(r)).toMatch(/o papel "analista-vendas" já é de com\.hubagentes/);
    expect(problemas(r)).toMatch(/o nome VEGA já é de/);
    expect(problemas(r)).toMatch(/a capacidade vendas\.analise já é de .*use uma skill/);
  });

  it("os nomes reservados ficam com o hub", () => {
    expect(problemas(validarEquipe([um("x", { personagem: { nome: "Loop", lema: "x" } })]))).toMatch(/reservado ao hub/);
    expect(validarEquipe([um("x", { personagem: { nome: "Echo", lema: "x" } }, true)]).ok).toBe(true);
  });
});

describe("esquemas JSON publicados", () => {
  it("os arquivos em esquemas/ estão em dia com os contratos", () => {
    for (const [nome, esquema] of Object.entries(gerarEsquemas())) {
      const arquivo = JSON.parse(readFileSync(new URL(`../esquemas/${nome}`, import.meta.url), "utf8"));
      expect(arquivo, `${nome}: rode npm run esquemas -w @hubagentes/contratos`).toEqual(esquema);
    }
  });
});
