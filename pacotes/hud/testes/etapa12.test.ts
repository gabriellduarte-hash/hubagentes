/**
 * Etapa 12: o painel monta a mesma equipe que o hub, com os pacotes que a pessoa instalou. As
 * listas que os componentes já importaram (catalogo, cargos, skills) mudam no lugar; um pacote
 * que não fecha deixa só a equipe nativa.
 */
import { afterEach, describe, expect, it } from "vitest";
import { aplicarExtensoes, cargoDeFora, cargos, catalogo, pacotesDeAgente, skillsInstaladas } from "../src/dados/catalogo";

const COMPAT = { hub: ">=0.1.0 <1.0.0" };

const skill = {
  id: "com.exemplo.skill.funil-de-vendas",
  tipo: "skill" as const,
  arquivos: {
    "manifest.json": JSON.stringify({
      schema_version: "1.0",
      id: "com.exemplo.skill.funil-de-vendas",
      name: "Funil de vendas",
      version: "1.0.0",
      type: "skill",
      publisher: { id: "com.exemplo", name: "Exemplo" },
      compatibility: COMPAT,
      entrypoint: { skill: "SKILL.md" },
    }),
    "SKILL.md": "---\nname: funil-de-vendas\ndescription: Analisar um funil de vendas.\n---\n\n# Funil\n\nPasso a passo.\n",
  },
};

const agente = (nome = "Vega") => ({
  id: "com.exemplo.agent.analista-vendas",
  tipo: "agent" as const,
  arquivos: {
    "manifest.json": JSON.stringify({
      schema_version: "1.0",
      id: "com.exemplo.agent.analista-vendas",
      name: "Analista de Vendas",
      version: "1.0.0",
      type: "agent",
      publisher: { id: "com.exemplo", name: "Exemplo" },
      compatibility: COMPAT,
      entrypoint: { definition: "agent/agent.yaml" },
      dependencies: { skills: { "com.exemplo.skill.funil-de-vendas": "^1.0.0" } },
      permissions: ["files.read", "artifacts.create"],
    }),
    "agent/agent.yaml": `id: analista-vendas
nome: Analista de Vendas
personagem:
  nome: ${nome}
  lema: Acha onde a venda escapa.
icone: grafico
descricao: Lê o funil e as vendas.
tarefa_padrao: Analise o funil.
personalidade:
  tom: direto
  formalidade: media
missao: Mostrar onde a venda se perde.
sabe_fazer:
  - analisar funil
entrega:
  - análise
nunca:
  - inventar número
checklist:
  - Cada número veio do material?
perguntas:
  - id: produto
    pergunta: Qual produto vende mais?
capacidades:
  - vendas.funil
ferramentas:
  - ler_arquivo
`,
  },
});

afterEach(() => {
  aplicarExtensoes([]);
});

describe("Etapa 12: a equipe do painel com os pacotes instalados", () => {
  it("o agente e a skill de fora entram nas listas que os componentes já têm", () => {
    const listaDeCargos = cargos;
    expect(aplicarExtensoes([skill, agente()])).toEqual({ ok: true });
    expect(catalogo.get("analista-vendas")?.personagem.nome).toBe("Vega");
    expect(listaDeCargos.map((c) => c.id)).toContain("analista-vendas");
    expect(listaDeCargos[0]?.id).toBe("assistente-geral");
    expect(skillsInstaladas.map((s) => s.nome)).toContain("funil-de-vendas");
    expect(catalogo.skills?.get("funil-de-vendas")?.cargos).toEqual(["analista-vendas"]);
    expect(pacotesDeAgente.find((p) => p.agente.id === "analista-vendas")?.nativo).toBe(false);
    expect(cargoDeFora("analista-vendas")).toBe(true);
    expect(cargoDeFora("analista-dados")).toBe(false);

    // Removido no hub: volta à equipe nativa.
    aplicarExtensoes([]);
    expect(catalogo.has("analista-vendas")).toBe(false);
    expect(listaDeCargos).toHaveLength(8);
    expect(skillsInstaladas.map((s) => s.nome)).not.toContain("funil-de-vendas");
  });

  it("um pacote que não fecha com a equipe deixa só os nativos", () => {
    const r = aplicarExtensoes([skill, agente("Byte")]);
    expect(r.ok).toBe(false);
    expect(r.erro).toMatch(/Byte/);
    expect(catalogo.has("analista-vendas")).toBe(false);
    expect(cargos).toHaveLength(8);
  });
});
