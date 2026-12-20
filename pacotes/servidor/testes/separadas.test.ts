/**
 * D127 (Etapa 52): a pasta separada (worktree) das etapas que rodam juntas num repositório Git. Os
 * testes usam o Git de verdade, num repositório temporário (sem rede).
 */
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execucoesDaSessao } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarSeparadas } from "../src/separadas";
import { type AmbienteDeTeste, ambienteDeTeste, ate, motorFalso, pastaTemporaria } from "./apoio";

const ID = { GIT_AUTHOR_NAME: "Teste", GIT_AUTHOR_EMAIL: "teste@exemplo.com", GIT_COMMITTER_NAME: "Teste", GIT_COMMITTER_EMAIL: "teste@exemplo.com" };
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, env: { ...process.env, ...ID }, encoding: "utf8" });

/** Um repositório com um commit, um arquivo mudado sem commit e um arquivo novo. */
function repositorio(): string {
  const pasta = pastaTemporaria();
  git(pasta, "init", "-q");
  git(pasta, "config", "core.autocrlf", "false");
  writeFileSync(join(pasta, "a.txt"), "a\n");
  writeFileSync(join(pasta, "b.txt"), "b\n");
  writeFileSync(join(pasta, "comum.txt"), "base\n");
  writeFileSync(join(pasta, ".gitignore"), "*.log\n");
  git(pasta, "add", "-A");
  git(pasta, "commit", "-qm", "início");
  writeFileSync(join(pasta, "a.txt"), "a, sem commit\n");
  writeFileSync(join(pasta, "novo.txt"), "novo\n");
  writeFileSync(join(pasta, "ignorado.log"), "fica fora\n");
  return pasta;
}

const ambientes: AmbienteDeTeste[] = [];
afterEach(() => {
  for (const a of ambientes.splice(0)) a.banco.fechar();
});

describe("D127: a pasta separada", () => {
  it("começa como a pasta está agora, sem mexer no repositório da pessoa; junta o que mudou; avisa o que as duas mudaram", async () => {
    const pasta = repositorio();
    // Um hook da pessoa não roda quando o hub cria a pasta separada.
    mkdirSync(join(pasta, ".git", "hooks"), { recursive: true });
    writeFileSync(join(pasta, ".git", "hooks", "post-checkout"), `#!/bin/sh\necho rodou > "${join(pasta, "hook-rodou.txt")}"\n`);
    chmodSync(join(pasta, ".git", "hooks", "post-checkout"), 0o755);
    const statusAntes = git(pasta, "status", "--porcelain");
    const refsAntes = git(pasta, "for-each-ref");
    const headAntes = git(pasta, "rev-parse", "HEAD");

    const separadas = criarSeparadas({ base: pastaTemporaria() });
    const s = (await separadas.criar(pasta, "etapa-2"))!;
    expect(s).toBeDefined();
    expect(readFileSync(join(s.caminho, "a.txt"), "utf8")).toBe("a, sem commit\n");
    expect(readFileSync(join(s.caminho, "novo.txt"), "utf8")).toBe("novo\n");
    expect(existsSync(join(s.caminho, "ignorado.log"))).toBe(false);
    expect(existsSync(join(pasta, "hook-rodou.txt"))).toBe(false);
    // Nada mudou no repositório da pessoa: o status, os branches e o HEAD.
    expect(git(pasta, "status", "--porcelain")).toBe(statusAntes);
    expect(git(pasta, "for-each-ref")).toBe(refsAntes);
    expect(git(pasta, "rev-parse", "HEAD")).toBe(headAntes);

    // A etapa trabalha na dela; enquanto isso, a pasta da conversa muda o "comum.txt".
    writeFileSync(join(s.caminho, "a.txt"), "a da etapa\n");
    writeFileSync(join(s.caminho, "comum.txt"), "da etapa\n");
    mkdirSync(join(s.caminho, "src"));
    writeFileSync(join(s.caminho, "src", "app.ts"), "export {};\n");
    execFileSync("git", ["rm", "-q", "b.txt"], { cwd: s.caminho });
    writeFileSync(join(pasta, "comum.txt"), "da outra\n");

    const r = await s.juntar();
    expect(r.juntados.sort()).toEqual(["a.txt", "b.txt", "src/app.ts"]);
    expect(r.conflitos).toEqual([{ arquivo: "comum.txt", versao: "comum.etapa-2.txt" }]);
    expect(readFileSync(join(pasta, "a.txt"), "utf8")).toBe("a da etapa\n");
    expect(readFileSync(join(pasta, "src", "app.ts"), "utf8")).toBe("export {};\n");
    expect(existsSync(join(pasta, "b.txt"))).toBe(false);
    // O que a outra fez fica; a versão da etapa, ao lado.
    expect(readFileSync(join(pasta, "comum.txt"), "utf8")).toBe("da outra\n");
    expect(readFileSync(join(pasta, "comum.etapa-2.txt"), "utf8")).toBe("da etapa\n");
    // Juntar de novo não faz nada.
    expect(await s.juntar()).toEqual({ juntados: [], conflitos: [] });

    await s.descartar();
    expect(existsSync(s.caminho)).toBe(false);
    expect(git(pasta, "worktree", "list").trim().split("\n")).toHaveLength(1);
    expect(git(pasta, "for-each-ref")).toBe(refsAntes);
  });

  it("fora de um repositório, ou numa subpasta dele, a etapa roda na pasta mesmo", async () => {
    const separadas = criarSeparadas({ base: pastaTemporaria() });
    expect(await separadas.criar(pastaTemporaria(), "etapa-1")).toBeUndefined();
    const pasta = repositorio();
    mkdirSync(join(pasta, "sub"));
    expect(await separadas.criar(join(pasta, "sub"), "etapa-1")).toBeUndefined();
    // Sem Git no computador.
    expect(await criarSeparadas({ git: "git-que-nao-existe", base: pastaTemporaria() }).criar(pasta, "etapa-1")).toBeUndefined();
  });

  it("duas etapas juntas numa conversa com Git: cada uma na sua pasta, tudo volta para a da conversa, e o mesmo arquivo vira um aviso", async () => {
    const pasta = repositorio();
    const PLANO = '<plano>{"titulo":"Duas partes","resumo":"Faço as duas.","quando":"","etapas":[{"titulo":"Parte A","depois_de":[]},{"titulo":"Parte B","depois_de":[]}]}</plano>';
    const cwds: string[] = [];
    let prontas = 0;
    const ia = motorFalso("codex", async (e) => {
      if (e.pedido.includes("## A mensagem nova")) return PLANO;
      const a = e.pedido.includes("## A sua etapa (1 de 2)");
      cwds.push(e.cwd!);
      expect(e.instrucoes).toContain("pasta separada");
      writeFileSync(join(e.cwd!, a ? "parte-a.txt" : "parte-b.txt"), "feito\n");
      writeFileSync(join(e.cwd!, "comum.txt"), a ? "A\n" : "B\n");
      // As duas trabalham ao mesmo tempo.
      prontas++;
      await ate(() => prontas, (n) => n === 2);
      return "Feito.";
    });
    const a = ambienteDeTeste({ codex: ia }, { separadas: criarSeparadas({ base: pastaTemporaria() }) });
    ambientes.push(a);
    const s = a.sessoes.criar({ pasta });
    a.sessoes.falar(s.id, { texto: "Faça as duas partes" });
    const ev = await ate(() => a.banco.eventos(s.id).find((x) => x.tipo === "plano"), Boolean);
    a.sessoes.comecar(s.id, ev!.tipo === "plano" ? ev!.plano.id : "");
    await ate(() => execucoesDaSessao(a.banco.eventos(s.id))[0]?.fim, Boolean);

    // Cada etapa numa pasta própria, nenhuma na da conversa.
    expect(new Set(cwds).size).toBe(2);
    expect(cwds).not.toContain(pasta);
    expect(readFileSync(join(pasta, "parte-a.txt"), "utf8")).toBe("feito\n");
    expect(readFileSync(join(pasta, "parte-b.txt"), "utf8")).toBe("feito\n");
    // O comum: a primeira a juntar ganha; a outra fica ao lado, com o aviso.
    const comum = readFileSync(join(pasta, "comum.txt"), "utf8");
    expect(["A\n", "B\n"]).toContain(comum);
    const avisos = a.banco.eventos(s.id).filter((x) => x.tipo === "nota" && x.texto.includes("mexeram ao mesmo tempo em comum.txt"));
    expect(avisos).toHaveLength(1);
    const outra = comum === "A\n" ? "comum.etapa-2.txt" : "comum.etapa-1.txt";
    expect(readFileSync(join(pasta, outra), "utf8")).toBe(comum === "A\n" ? "B\n" : "A\n");

    // Cada etapa mostra (e desfaz) só o que veio dela.
    const [e1, e2] = execucoesDaSessao(a.banco.eventos(s.id))[0]!.etapas;
    expect(e1!.mudancas!.arquivos.map((x) => x.caminho)).toContain("parte-a.txt");
    expect(e1!.mudancas!.arquivos.map((x) => x.caminho)).not.toContain("parte-b.txt");
    expect(e2!.mudancas!.arquivos.map((x) => x.caminho)).toContain("parte-b.txt");
    expect(await a.sessoes.desfazer(s.id, e1!.mudancas!.copia, "parte-a.txt")).toEqual({ desfeitos: 1, mantidos: 0 });
    expect(existsSync(join(pasta, "parte-a.txt"))).toBe(false);
    expect(existsSync(join(pasta, "parte-b.txt"))).toBe(true);
    // As pastas separadas saíram, e o repositório não ganhou branch nem worktree.
    expect(cwds.some((c) => existsSync(c))).toBe(false);
    expect(git(pasta, "worktree", "list").trim().split("\n")).toHaveLength(1);
  });
});
