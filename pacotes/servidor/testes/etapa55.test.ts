/**
 * Etapa 55 (D130): as skills de cada IA e pôr uma num projeto. Tudo numa pasta pessoal de mentira:
 * nenhuma skill de verdade é lida.
 */
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Banco } from "../src/banco";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarPermissoes } from "../src/permissoes";
import { criarSkills, lerCabecalho } from "../src/skills";
import { pastaTemporaria } from "./apoio";

const abertos: { fechar(): void | Promise<void> }[] = [];
afterEach(async () => {
  for (const a of abertos.splice(0)) await a.fechar();
});

function escrever(caminho: string, texto: string) {
  mkdirSync(dirname(caminho), { recursive: true });
  writeFileSync(caminho, texto);
}

/** Uma pasta pessoal com skills nos lugares das três IAs, e um projeto. */
function montar() {
  const casa = pastaTemporaria();
  const dados = join(casa, ".hubagentes");
  const banco = new Banco(dados);
  abertos.push({ fechar: () => banco.fechar() });
  const permissoes = criarPermissoes(dados, casa);
  escrever(join(casa, ".claude/skills/relatorio/SKILL.md"), "---\nname: relatorio-semanal\ndescription: Monta o relatório semanal de vendas.\n---\n\n# Relatório\nPasso 1.\n");
  escrever(join(casa, ".claude/skills/relatorio/modelo.md"), "# Modelo");
  escrever(join(casa, ".claude/skills/relatorio/.git/HEAD"), "ref: x");
  // Sem name: vale o nome da pasta; sem description: a primeira linha de texto.
  escrever(join(casa, ".agents/skills/planilha/SKILL.md"), "---\nlicense: MIT\n---\n# Planilha\n\nArruma planilhas bagunçadas.\n");
  // As pastas com ponto são das próprias IAs (as skills que vêm com o Codex).
  escrever(join(casa, ".codex/skills/.system/criador/SKILL.md"), "---\nname: criador\ndescription: x\n---\n");
  // Sem SKILL.md não é skill.
  mkdirSync(join(casa, ".gemini/config/skills/vazia"), { recursive: true });
  // A mesma pasta por um atalho: uma skill só, para as três IAs.
  symlinkSync(join(casa, ".agents/skills/planilha"), join(casa, ".claude/skills/planilha"), "junction");
  const projeto = join(casa, "Projetos", "vendas");
  mkdirSync(projeto, { recursive: true });
  return { casa, dados, banco, permissoes, projeto, skills: criarSkills({ banco, permissoes }) };
}

describe("Etapa 55: o SKILL.md", () => {
  it("lê o name e a description numa linha, entre aspas e em bloco", () => {
    expect(lerCabecalho('---\nname: "relatório: vendas"\ndescription: \'Faz o que o pedido diz\'\n---\ncorpo')).toEqual({ name: "relatório: vendas", description: "Faz o que o pedido diz" });
    expect(lerCabecalho("---\nname: x\ndescription: >\n  Primeira linha\n  segunda linha.\nmetadata:\n  autor: y\n---\n")).toMatchObject({ name: "x", description: "Primeira linha segunda linha." });
    expect(lerCabecalho("---\ndescription: |\n  Linha 1\n  Linha 2\n---\n").description).toBe("Linha 1\nLinha 2");
    expect(lerCabecalho("---\r\nname: win\r\ndescription: com CRLF\r\n---\r\n")).toEqual({ name: "win", description: "com CRLF" });
    expect(lerCabecalho("# Sem cabeçalho\nname: nada")).toEqual({});
  });
});

describe("Etapa 55: as skills de cada IA", () => {
  it("acha as skills nos lugares de cada IA; o atalho vira uma skill só; pastas com ponto e sem SKILL.md ficam de fora", () => {
    const { skills } = montar();
    const globais = skills.globais();
    expect(globais.map((s) => s.nome)).toEqual(["planilha", "relatorio-semanal"]);
    expect(globais.find((s) => s.nome === "relatorio-semanal")).toMatchObject({ descricao: "Monta o relatório semanal de vendas.", ias: ["claude_code"], lugares: ["~/.claude/skills"] });
    expect(globais.find((s) => s.nome === "planilha")).toMatchObject({ descricao: "Arruma planilhas bagunçadas.", ias: ["claude_code", "codex", "antigravity"] });
    expect(globais.find((s) => s.nome === "planilha")!.lugares.sort()).toEqual(["~/.agents/skills", "~/.claude/skills"]);
    expect(skills.lugares()).toEqual([
      { ia: "claude_code", pastas: ["~/.claude/skills"] },
      { ia: "codex", pastas: ["~/.agents/skills", "~/.codex/skills"] },
      { ia: "antigravity", pastas: ["~/.agents/skills", "~/.gemini/config/skills", "~/.gemini/antigravity-cli/skills", "~/.gemini/skills"] },
    ]);
  });

  it("pôr copia para .claude/skills e .agents/skills (sem .git); a skill da pessoa nunca é apagada por aqui", () => {
    const { skills, projeto } = montar();
    escrever(join(projeto, ".claude/skills/minha/SKILL.md"), "---\nname: minha\ndescription: Escrita à mão.\n---\n");
    expect(skills.doProjeto(projeto)).toMatchObject([{ nome: "minha", dir: "minha", ias: ["claude_code"], lugares: [".claude/skills"] }]);
    expect(skills.doProjeto(projeto)[0]).not.toHaveProperty("do_hub");

    const origem = skills.globais().find((s) => s.nome === "relatorio-semanal")!;
    const depois = skills.por(projeto, origem.pasta);
    expect(depois.find((s) => s.nome === "relatorio-semanal")).toMatchObject({ dir: "relatorio", ias: ["claude_code", "codex", "antigravity"], do_hub: true });
    for (const d of [".claude/skills", ".agents/skills"]) {
      expect(readFileSync(join(projeto, d, "relatorio/modelo.md"), "utf8")).toBe("# Modelo");
      expect(existsSync(join(projeto, d, "relatorio/.git"))).toBe(false);
    }
    expect(() => skills.por(projeto, origem.pasta)).toThrow(/já tem uma skill na pasta \.claude\/skills\/relatorio/);
    // Só as skills que a página mostrou: nunca uma pasta qualquer.
    expect(() => skills.por(projeto, join(projeto, ".claude/skills/minha"))).toThrow(/não está mais na pasta da IA/);

    expect(() => skills.tirar(projeto, "minha")).toThrow(/não foi posta pelo EQUINOX/);
    expect(() => skills.tirar(projeto, "../minha")).toThrow(/não foi posta pelo EQUINOX/);
    expect(skills.tirar(projeto, "relatorio").map((s) => s.nome)).toEqual(["minha"]);
    expect(existsSync(join(projeto, ".claude/skills/relatorio"))).toBe(false);
    expect(existsSync(join(projeto, ".agents/skills/relatorio"))).toBe(false);
    expect(existsSync(join(projeto, ".claude/skills/minha/SKILL.md"))).toBe(true);
  });

  it("uma skill grande demais não é copiada, e nada fica pela metade", () => {
    const { skills, projeto, casa } = montar();
    escrever(join(casa, ".claude/skills/grande/SKILL.md"), "---\nname: grande\ndescription: x\n---\n");
    writeFileSync(join(casa, ".claude/skills/grande/dados.bin"), Buffer.alloc(5 * 1024 * 1024 + 1));
    const grande = skills.globais().find((s) => s.nome === "grande")!;
    expect(() => skills.por(projeto, grande.pasta)).toThrow(/5 MB/);
    expect(existsSync(join(projeto, ".claude/skills/grande"))).toBe(false);
    expect(existsSync(join(projeto, ".agents/skills/grande"))).toBe(false);
  });
});

describe("Etapa 55: /api/skills", () => {
  it("as globais, as do projeto, pôr e tirar; uma pasta que não existe volta 400", async () => {
    const { casa, dados, permissoes, projeto } = montar();
    const hub: ServidorHub = await iniciarServidor({ dados, permissoes, porta: 0, agendar: false, pastaSaidas: join(casa, "Documentos", "hubagentes") });
    abertos.push(hub);
    const post = async (caminho: string, corpo: unknown) => {
      const r = await fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
    };
    const r = (await (await fetch(`${hub.url}/api/skills`)).json()) as { globais: { nome: string; pasta: string }[]; projeto?: unknown };
    expect(r.globais.map((s) => s.nome)).toEqual(["planilha", "relatorio-semanal"]);
    expect(r).not.toHaveProperty("projeto");
    expect((await fetch(`${hub.url}/api/skills?pasta=${encodeURIComponent(join(casa, "nao-existe"))}`)).status).toBe(400);

    const planilha = r.globais.find((s) => s.nome === "planilha")!.pasta;
    const posta = await post("/api/skills/por", { pasta: projeto, skill: planilha });
    expect(posta.status).toBe(200);
    expect(posta.corpo.projeto).toMatchObject([{ nome: "planilha", do_hub: true }]);
    const comProjeto = (await (await fetch(`${hub.url}/api/skills?pasta=${encodeURIComponent(projeto)}`)).json()) as { projeto: unknown[] };
    expect(comProjeto.projeto).toHaveLength(1);
    expect((await post("/api/skills/tirar", { pasta: projeto, dir: "planilha" })).corpo).toEqual({ projeto: [] });
    expect((await post("/api/skills/tirar", { pasta: projeto, dir: "planilha" })).status).toBe(400);
  });
});
