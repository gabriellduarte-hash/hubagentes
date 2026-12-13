/**
 * Etapa 12: o painel monta o mesmo catálogo que o hub, com as skills que a pessoa instalou. As
 * listas que os componentes já importaram (catalogo, receitas, skills) mudam no lugar; um pacote
 * que não fecha deixa só os nativos. D82: pacote de agente (de um hub antigo) é ignorado.
 */
import { afterEach, describe, expect, it } from "vitest";
import { aplicarExtensoes, catalogo, receitas, skillsInstaladas } from "../src/dados/catalogo";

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

describe("Etapa 12: o catálogo do painel com os pacotes instalados", () => {
  it("a skill de fora entra nas listas que os componentes já têm; o pacote de agente fica de fora", () => {
    const lista = receitas;
    expect(aplicarExtensoes([skill, agente()])).toEqual({ ok: true });
    expect(catalogo.has("analista-vendas")).toBe(false);
    expect(lista).toHaveLength(8);
    expect(lista[0]?.id).toBe("assistente-geral");
    expect(skillsInstaladas.map((s) => s.nome)).toContain("funil-de-vendas");
    expect(catalogo.skills?.has("funil-de-vendas")).toBe(true);

    // Removida no hub: voltam só os nativos.
    aplicarExtensoes([]);
    expect(skillsInstaladas.map((s) => s.nome)).not.toContain("funil-de-vendas");
  });

  it("uma skill que não fecha deixa só os nativos", () => {
    const quebrada = { ...skill, arquivos: { ...skill.arquivos, "SKILL.md": "sem cabeçalho" } };
    const r = aplicarExtensoes([quebrada]);
    expect(r.ok).toBe(false);
    expect(skillsInstaladas.map((s) => s.nome)).not.toContain("funil-de-vendas");
    expect(receitas).toHaveLength(8);
  });
});
