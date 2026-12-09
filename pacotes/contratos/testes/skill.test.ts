/** Etapa 11: o pacote de skill (SKILL.md no formato Agent Skills) e as skills da equipe. */
import { describe, expect, it } from "vitest";
import { MAXIMO_DO_TEXTO_DA_SKILL, validarManifesto, validarPacoteDeSkill, validarSkillsDaEquipe } from "../src/index";

const manifesto = (mudar: Record<string, unknown> = {}) => ({
  schema_version: "1.0",
  id: "com.acme.skill.funil-de-vendas",
  name: "Funil de vendas",
  version: "1.1.0",
  type: "skill",
  publisher: { id: "com.acme", name: "Acme" },
  compatibility: { hub: ">=0.1.0 <1.0.0" },
  entrypoint: { skill: "SKILL.md" },
  ...mudar,
});
const cabecalho = (mudar: Record<string, unknown> = {}) => ({ name: "funil-de-vendas", description: "Ler o funil e achar o gargalo. Use em análises de vendas.", ...mudar });
const TEXTO = "# Funil\n\n1. Liste as etapas.\n2. Compare as taxas.";

describe("o pacote de skill", () => {
  it("aceita uma skill de fora, declarativa, com nome igual ao fim do id", () => {
    const r = validarPacoteDeSkill(manifesto(), cabecalho(), TEXTO, { existe: () => true });
    expect(r.problemas).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.valor?.cabecalho.name).toBe("funil-de-vendas");
    expect(r.valor?.texto).toBe(TEXTO);
  });

  it("o manifesto de skill não gera aviso; tool pede runtime node (Etapa 13); fluxo ainda não se instala", () => {
    expect(validarManifesto(manifesto()).avisos).toEqual([]);
    const tool = validarManifesto(manifesto({ type: "tool", id: "com.acme.tool.x", entrypoint: { definition: "x.yaml" } }));
    expect(tool.problemas.join("\n")).toMatch(/use "node"/);
    const node = validarManifesto(manifesto({ type: "tool", id: "com.acme.tool.x", entrypoint: { definition: "x.yaml" }, runtime: { type: "node" } }));
    expect(node.problemas).toEqual([]);
    const fluxo = validarManifesto(manifesto({ type: "workflow", id: "com.acme.workflow.x", entrypoint: { definition: "x.yaml" } }));
    expect(fluxo.avisos[0]).toMatch(/ainda não instala fluxos/);
  });

  it("recusa nome diferente do id, nome fora do formato, descrição vazia e texto vazio", () => {
    expect(validarPacoteDeSkill(manifesto(), cabecalho({ name: "funil" }), TEXTO).problemas.join("\n")).toMatch(/precisa ser igual ao fim do id do pacote \("funil-de-vendas"\)/);
    expect(validarPacoteDeSkill(manifesto(), cabecalho({ name: "Funil_De" }), TEXTO).problemas.join("\n")).toMatch(/minúsculas, números e hífen/);
    expect(validarPacoteDeSkill(manifesto(), cabecalho({ name: "funil--de" }), TEXTO).ok).toBe(false);
    expect(validarPacoteDeSkill(manifesto(), cabecalho({ description: "  " }), TEXTO).problemas.join("\n")).toMatch(/description: não pode ficar vazia/);
    expect(validarPacoteDeSkill(manifesto(), cabecalho(), "   ").problemas.join("\n")).toMatch(/falta o passo a passo/);
    expect(validarPacoteDeSkill(manifesto(), cabecalho(), "x".repeat(MAXIMO_DO_TEXTO_DA_SKILL + 1)).problemas.join("\n")).toMatch(/o máximo é 20000/);
    // Campo fora do formato Agent Skills.
    expect(validarPacoteDeSkill(manifesto(), cabecalho({ autor: "eu" }), TEXTO).ok).toBe(false);
  });

  it("uma skill não pede permissões: avisa", () => {
    const r = validarPacoteDeSkill(manifesto({ permissions: ["network.web"] }), cabecalho(), TEXTO);
    expect(r.ok).toBe(true);
    expect(r.avisos.join("\n")).toMatch(/uma skill não pede permissões/);
  });

  it("recusa um pacote que não é skill e o publicador dos nativos", () => {
    expect(validarPacoteDeSkill(manifesto({ type: "agent", id: "com.acme.agent.x", entrypoint: { definition: "a.yaml" } }), cabecalho(), TEXTO).problemas.join("\n")).toMatch(/esperado "skill"/);
    expect(validarPacoteDeSkill(manifesto({ id: "com.hubagentes.skill.funil-de-vendas", publisher: { id: "com.hubagentes", name: "x" } }), cabecalho(), TEXTO).ok).toBe(false);
  });
});

describe("as skills da equipe", () => {
  const skills = [
    { id: "com.acme.skill.funil-de-vendas", nome: "funil-de-vendas", versao: "1.1.0" },
    { id: "com.hubagentes.skill.resumo-executivo", nome: "resumo-executivo", versao: "1.0.0" },
  ];

  it("cada skill pedida existe numa versão que serve", () => {
    expect(validarSkillsDaEquipe([{ pacote: "a", skills: { "com.acme.skill.funil-de-vendas": "^1.0.0" } }], skills).ok).toBe(true);
    const faltando = validarSkillsDaEquipe([{ pacote: "com.acme.agent.x", skills: { "com.acme.skill.outra": "^1.0.0" } }], skills);
    expect(faltando.problemas).toEqual(["com.acme.agent.x: pede a skill com.acme.skill.outra, que não está instalada."]);
    const velha = validarSkillsDaEquipe([{ pacote: "b", skills: { "com.acme.skill.funil-de-vendas": "^2.0.0" } }], skills);
    expect(velha.problemas[0]).toMatch(/na faixa "\^2\.0\.0", e a instalada é a 1\.1\.0/);
  });

  it("o nome de cada skill é único", () => {
    const r = validarSkillsDaEquipe([], [...skills, { id: "com.outra.skill.resumo-executivo", nome: "resumo-executivo", versao: "1.0.0" }]);
    expect(r.problemas).toEqual(['com.outra.skill.resumo-executivo: o nome de skill "resumo-executivo" já é de com.hubagentes.skill.resumo-executivo.']);
  });
});
