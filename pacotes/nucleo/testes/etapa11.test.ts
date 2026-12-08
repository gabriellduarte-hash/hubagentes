/**
 * Etapa 11: as skills (SKILL.md) e o que o agente vê delas. O aceite da v0.3: uma skill instalada
 * e usada por dois agentes.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type Agente,
  ajustarSkill,
  analisarPacoteDeSkill,
  ErroHub,
  iniciarExecucao,
  montarEquipe,
  montarInstrucoes,
  proximaEtapa,
  separarCabecalho,
  skillsDoAgente,
  textoDaSkill,
} from "../src/index";
import { lerPacoteDeSkill, lerPacotesDeAgente, lerPacotesDeSkill, PASTA_AGENTES_NATIVOS, PASTA_SKILLS_NATIVAS } from "../src/node";
import { catalogo, papelaria } from "./apoio";

const agente = (arquetipo: string, skills?: Agente["skills"]): Agente => ({ id: arquetipo, arquetipo, nome: "X", tom: {}, respostas: {}, regras: [], ...(skills ? { skills } : {}) });

describe("Etapa 11: o SKILL.md", () => {
  it("separa o cabeçalho do texto (com BOM e fim de linha do Windows)", () => {
    const { cabecalho, texto } = separarCabecalho("﻿---\r\nname: a-b\r\ndescription: Faz algo.\r\n---\r\n# A\r\n\r\nPasso 1.\r\n");
    expect(cabecalho).toEqual({ name: "a-b", description: "Faz algo." });
    expect(texto).toBe("# A\n\nPasso 1.\n");
  });

  it("recusa sem cabeçalho, sem a linha que fecha e com YAML quebrado", () => {
    expect(() => separarCabecalho("# Só texto")).toThrow(/precisa começar com o cabeçalho/);
    expect(() => separarCabecalho("---\nname: a\ndescription: b\n# texto")).toThrow(/falta a linha --- que fecha/);
    expect(() => separarCabecalho("---\nname: [a\n---\ntexto")).toThrow(/não é um YAML válido/);
  });

  it("lê um pacote de skill da memória, com os arquivos de apoio (só texto)", () => {
    const arquivos: Record<string, string> = {
      "manifest.json": JSON.stringify({
        schema_version: "1.0",
        id: "com.acme.skill.funil",
        name: "Funil",
        version: "1.0.0",
        type: "skill",
        publisher: { id: "com.acme", name: "Acme" },
        compatibility: { hub: ">=0.1.0 <1.0.0" },
        entrypoint: { skill: "SKILL.md" },
      }),
      "SKILL.md": "---\nname: funil\ndescription: Ler o funil.\n---\n\nPasso a passo.",
      "referencias/etapas.md": "Topo, meio, fundo.",
      "imagem.png": "binário",
    };
    const p = analisarPacoteDeSkill({ ler: (c) => arquivos[c], listar: () => Object.keys(arquivos) }, "funil", { nativo: false });
    expect(p.cabecalho.name).toBe("funil");
    expect(p.texto).toBe("Passo a passo.");
    expect(p.arquivos).toEqual({ "referencias/etapas.md": "Topo, meio, fundo." });
  });
});

describe("Etapa 11: as skills nativas", () => {
  it("6 skills, todo agente nativo tem ao menos uma, e várias servem a mais de um agente", () => {
    const skills = catalogo.skills!;
    expect([...skills.keys()].sort()).toEqual([
      "conferencia-de-numeros",
      "email-profissional",
      "investigacao-de-erro",
      "pesquisa-com-fontes",
      "resumo-executivo",
      "revisao-de-texto",
    ]);
    for (const cargo of catalogo.keys()) expect(skillsDoAgente(catalogo, agente(cargo)).length, cargo).toBeGreaterThan(0);
    // O aceite da v0.3: a mesma skill usada por dois (ou mais) agentes.
    expect(skills.get("resumo-executivo")?.cargos).toEqual(expect.arrayContaining(["assistente-geral", "analista-dados", "estrategista"]));
    expect(skills.get("pesquisa-com-fontes")?.cargos).toHaveLength(3);
    expect(skills.get("email-profissional")?.arquivos).toHaveProperty(["modelos.md"]);
    for (const s of skills.values()) {
      expect(s.nativa).toBe(true);
      expect(s.id).toBe(`com.hubagentes.skill.${s.nome}`);
      expect(s.descricao.length).toBeGreaterThan(40);
    }
  });

  it("uma skill de fora, instalada numa pasta, entra na equipe e serve a dois agentes", async () => {
    const pasta = mkdtempSync(join(tmpdir(), "hubagentes-skill-"));
    mkdirSync(join(pasta, "funil-de-vendas"));
    writeFileSync(
      join(pasta, "funil-de-vendas", "manifest.json"),
      JSON.stringify({
        schema_version: "1.0",
        id: "com.acme.skill.funil-de-vendas",
        name: "Funil de vendas",
        version: "1.0.0",
        type: "skill",
        publisher: { id: "com.acme", name: "Acme" },
        compatibility: { hub: ">=0.1.0 <1.0.0" },
        entrypoint: { skill: "SKILL.md" },
      }),
    );
    writeFileSync(join(pasta, "funil-de-vendas", "SKILL.md"), "---\nname: funil-de-vendas\ndescription: Achar o gargalo do funil.\n---\nCompare as taxas de cada etapa.");
    const deFora = lerPacoteDeSkill(join(pasta, "funil-de-vendas"), { nativo: false });
    const agentes = await lerPacotesDeAgente(PASTA_AGENTES_NATIVOS, { nativo: true });
    const nativas = await lerPacotesDeSkill(PASTA_SKILLS_NATIVAS, { nativo: true });
    // Dois cargos pedem a skill de fora no manifesto deles.
    const pedem = agentes.map((p) =>
      ["analista-dados", "estrategista"].includes(p.agente.id)
        ? { ...p, manifesto: { ...p.manifesto, dependencies: { ...p.manifesto.dependencies, skills: { ...p.manifesto.dependencies.skills, "com.acme.skill.funil-de-vendas": "^1.0.0" } } } }
        : p,
    );
    const equipe = montarEquipe(pedem, [...nativas, deFora]);
    expect(equipe.skills?.get("funil-de-vendas")).toMatchObject({ nativa: false, cargos: ["analista-dados", "estrategista"] });
    expect(skillsDoAgente(equipe, agente("estrategista")).map((s) => s.nome)).toContain("funil-de-vendas");
    // Sem a skill instalada, a equipe não monta.
    expect(() => montarEquipe(pedem, nativas)).toThrow(ErroHub);
  });
});

describe("Etapa 11: as skills de cada agente", () => {
  it("as do cargo, menos as desligadas, mais as ligadas; o ajuste guarda só a diferença", () => {
    const nix = agente("assistente-geral");
    expect(skillsDoAgente(catalogo, nix).map((s) => s.nome)).toEqual(["email-profissional", "resumo-executivo"]);
    const semEmail = ajustarSkill(catalogo, nix, "email-profissional", false);
    expect(semEmail).toEqual({ fora: ["email-profissional"] });
    const comRevisao = ajustarSkill(catalogo, { ...nix, skills: semEmail }, "revisao-de-texto", true);
    expect(comRevisao).toEqual({ fora: ["email-profissional"], extras: ["revisao-de-texto"] });
    expect(skillsDoAgente(catalogo, { ...nix, skills: comRevisao }).map((s) => s.nome)).toEqual(["resumo-executivo", "revisao-de-texto"]);
    // Voltar ao do cargo apaga o ajuste.
    expect(ajustarSkill(catalogo, { ...nix, skills: semEmail }, "email-profissional", true)).toBeUndefined();
    // Uma skill que saiu do hub some sem erro.
    expect(skillsDoAgente(catalogo, agente("pesquisador", { extras: ["nao-existe"] })).map((s) => s.nome)).toEqual(["pesquisa-com-fontes"]);
  });

  it("o texto da skill: o passo a passo, um arquivo de apoio, e o que fazer quando o arquivo não existe", () => {
    const email = catalogo.skills!.get("email-profissional")!;
    expect(textoDaSkill(email)).toMatch(/^# Skill: email-profissional\n\n# E-mail profissional/);
    expect(textoDaSkill(email)).toMatch(/Arquivos desta skill: modelos\.md/);
    expect(textoDaSkill(email, "modelos.md")).toMatch(/^# Skill: email-profissional · modelos\.md\n\n# Modelos de e-mail/);
    expect(textoDaSkill(email, "outro.md")).toBe('A skill email-profissional não tem o arquivo "outro.md". Os arquivos dela: modelos.md.');
  });

  it("as instruções listam as skills (nome e quando usar), não o texto", () => {
    const skills = skillsDoAgente(catalogo, agente("pesquisador"));
    const m = montarInstrucoes(catalogo.get("pesquisador")!, agente("pesquisador"), papelaria.caderno, skills);
    expect(m.texto).toContain("## Suas skills");
    expect(m.texto).toContain("chame a ferramenta usar_skill com o nome");
    expect(m.texto).toContain("- pesquisa-com-fontes: Pesquisar fatos");
    expect(m.texto).not.toContain("Abra a página antes de usar a informação");
    // Sem skills, sem a seção.
    expect(montarInstrucoes(catalogo.get("pesquisador")!, agente("pesquisador"), papelaria.caderno).texto).not.toContain("Suas skills");
  });

  it("na execução, as instruções da etapa trazem as skills do agente", () => {
    let ex = iniciarExecucao(papelaria, { emails: "e-mails" }, catalogo, { id: "t", agora: "2026-12-08T10:00:00.000Z" });
    const r = proximaEtapa(ex, catalogo);
    ex = r.execucao;
    expect(r.resposta.tipo).toBe("etapa");
    if (r.resposta.tipo !== "etapa") return;
    expect(r.resposta.etapa.instrucoes.texto).toContain("## Suas skills");
    expect(r.resposta.etapa.instrucoes.texto).toMatch(/- (email-profissional|resumo-executivo):/);
  });
});
