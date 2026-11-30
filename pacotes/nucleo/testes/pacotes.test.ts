import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { analisarArquetipo, analisarPacoteDeAgente, ErroHub, montarEquipe } from "../src/index";
import { lerPacoteDeAgente, lerPacotesDeAgente, PASTA_AGENTES_NATIVOS } from "../src/node";
import { catalogo } from "./apoio";

const pastas: string[] = [];
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

const DEFINICAO = {
  id: "analista-vendas",
  nome: "Analista de Vendas",
  personagem: { nome: "Vega", lema: "Lê o funil e acha o gargalo." },
  icone: "grafico",
  descricao: "Analisa vendas por canal e período.",
  tarefa_padrao: "Analise as vendas do material.",
  personalidade: { tom: "objetivo", formalidade: "media" },
  missao: "Mostrar onde as vendas ganham e perdem.",
  sabe_fazer: ["comparar períodos"],
  entrega: ["tabela por canal"],
  nunca: ["inventar número"],
  checklist: ["Os totais batem?"],
  perguntas: [{ id: "canais", pergunta: "Quais canais?" }],
  capacidades: ["vendas.analise"],
  ferramentas: ["ler_arquivo"],
};

const MANIFESTO = {
  schema_version: "1.0",
  id: "com.acme.agent.analista-vendas",
  name: "Analista de Vendas",
  version: "1.0.0",
  type: "agent",
  publisher: { id: "com.acme", name: "Acme" },
  compatibility: { hub: ">=0.1.0 <1.0.0" },
  entrypoint: { definition: "agent/agent.yaml" },
  permissions: ["files.read"],
};

/** Um pacote de agente de fora numa pasta temporária. */
function pacoteDeFora(mudarManifesto: Record<string, unknown> = {}, mudarDefinicao: Record<string, unknown> = {}) {
  const pasta = mkdtempSync(join(tmpdir(), "hubagentes-pacote-"));
  pastas.push(pasta);
  mkdirSync(join(pasta, "agent"));
  writeFileSync(join(pasta, "manifest.json"), JSON.stringify({ ...MANIFESTO, ...mudarManifesto }));
  writeFileSync(join(pasta, "agent/agent.yaml"), stringify({ ...DEFINICAO, ...mudarDefinicao }));
  return pasta;
}

describe("agentes como pacotes HPS (etapa 10)", () => {
  it("os 8 nativos viram pacotes sem mudar nada: a equipe é a mesma das definições", () => {
    const pacotes = readdirSync(PASTA_AGENTES_NATIVOS);
    expect(pacotes).toHaveLength(8);
    for (const papel of pacotes) {
      const definicao = analisarArquetipo(readFileSync(join(PASTA_AGENTES_NATIVOS, papel, "agent/agent.yaml"), "utf8"));
      expect(catalogo.get(papel), papel).toEqual(definicao);
    }
  });

  it("cada nativo é publicado pelo hub, declarativo e pede só o que as ferramentas usam", async () => {
    for (const p of await lerPacotesDeAgente(PASTA_AGENTES_NATIVOS, { nativo: true })) {
      expect(p.manifesto.id).toBe(`com.hubagentes.agent.${p.agente.id}`);
      expect(p.manifesto.runtime.type).toBe("declarative");
      expect(p.avisos, p.manifesto.id).toEqual([]);
    }
  });

  it("lê um agente de fora pelo mesmo caminho dos nativos", () => {
    const p = lerPacoteDeAgente(pacoteDeFora(), { nativo: false });
    expect(p.manifesto.version).toBe("1.0.0");
    expect(p.agente.personagem.nome).toBe("Vega");
    expect(p.nativo).toBe(false);
  });

  it("um link simbólico para fora do pacote não é lido", () => {
    const pasta = pacoteDeFora({ entrypoint: { definition: "agent/fora.yaml" } });
    const segredo = join(mkdtempSync(join(tmpdir(), "hubagentes-fora-")), "segredo.yaml");
    pastas.push(join(segredo, ".."));
    writeFileSync(segredo, stringify(DEFINICAO));
    symlinkSync(segredo, join(pasta, "agent/fora.yaml"));
    expect(() => lerPacoteDeAgente(pasta, { nativo: false })).toThrow(/o arquivo agent\/fora\.yaml não está no pacote/);
  });

  it("explica cada problema numa linha", () => {
    try {
      lerPacoteDeAgente(pacoteDeFora({ permissions: [] }, { ferramentas: ["ler_arquivo", "terminal"] }), { nativo: false });
      expect.unreachable();
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroHub);
      expect((erro as ErroHub).detalhes).toEqual([
        "manifest.json › permissions: a ferramenta ler_arquivo precisa da permissão files.read (ler arquivos e pastas autorizadas)",
        "manifest.json › permissions: a ferramenta terminal precisa da permissão commands.run (rodar comandos no terminal, com a política do hub)",
      ]);
    }
  });

  it("um agente de fora não entra na equipe repetindo papel, nome ou capacidade de um nativo", async () => {
    const nativos = await lerPacotesDeAgente(PASTA_AGENTES_NATIVOS, { nativo: true });
    const copia = lerPacoteDeAgente(
      pacoteDeFora(
        { id: "com.acme.agent.analista-dados" },
        { id: "analista-dados", personagem: { nome: "Byte", lema: "Outro Byte." }, capacidades: ["dados.analise"] },
      ),
      { nativo: false },
    );
    expect(() => montarEquipe([...nativos, copia])).toThrow(/papel "analista-dados" já é de com\.hubagentes\.agent\.analista-dados/);
    const especialista = lerPacoteDeAgente(pacoteDeFora(), { nativo: false });
    expect([...montarEquipe([...nativos, especialista]).keys()]).toContain("analista-vendas");
  });

  it("no navegador, o pacote vem de um mapa de arquivos já embutidos", () => {
    const arquivos = new Map([
      ["manifest.json", JSON.stringify(MANIFESTO)],
      ["agent/agent.yaml", stringify(DEFINICAO)],
    ]);
    const p = analisarPacoteDeAgente({ ler: (c) => arquivos.get(c) }, "embutido", { nativo: false });
    expect(p.agente.id).toBe("analista-vendas");
    expect(() => analisarPacoteDeAgente({ ler: () => undefined }, "vazio", { nativo: false })).toThrow(/falta o manifest\.json/);
  });
});
