/**
 * Etapa 45: o que a visão de terminal precisa do núcleo: as linhas que entraram e saíram (+N −N),
 * o vocabulário dos comandos e arquivos do Codex, os afazeres e o contexto de cada etapa.
 */
import { describe, expect, it } from "vitest";
import { contarLinhas, estadoDoAfazer, linhasDe, linhasDoDiff, mudancaNoTrabalho, textoDasLinhas, usoDaPropria } from "../src/index";

describe("Etapa 45: as linhas mudadas", () => {
  it("conta como um diff: o igual no começo e no fim não conta, e a troca é uma saída e uma entrada", () => {
    expect(contarLinhas("a\nb\nc\n", "a\nb\nc\n")).toEqual({ mais: 0, menos: 0 });
    expect(contarLinhas("a\nb\nc\n", "a\nB\nc\n")).toEqual({ mais: 1, menos: 1 });
    expect(contarLinhas("a\nc\n", "a\nb\nb2\nc\n")).toEqual({ mais: 2, menos: 0 });
    expect(contarLinhas("", "x\ny")).toEqual({ mais: 2, menos: 0 });
    expect(contarLinhas("x\ny\n", "")).toEqual({ mais: 0, menos: 2 });
    // A linha que só mudou de lugar: sai de um lugar e entra no outro.
    expect(contarLinhas("1\n2\n3\n4\n", "2\n3\n4\n1\n")).toEqual({ mais: 1, menos: 1 });
    // \r\n e \n são a mesma quebra.
    expect(contarLinhas("a\r\nb\r\n", "a\nb\n")).toEqual({ mais: 0, menos: 0 });
  });

  it("arquivos grandes e muito diferentes: a conta fica aproximada, sem travar", () => {
    const antes = Array.from({ length: 6000 }, (_, i) => `a${i}`).join("\n");
    const depois = Array.from({ length: 6000 }, (_, i) => `b${i}`).join("\n");
    const inicio = Date.now();
    expect(contarLinhas(antes, depois)).toEqual({ mais: 6000, menos: 6000 });
    expect(Date.now() - inicio).toBeLessThan(5000);
  });

  it("o diff unificado, sem os cabeçalhos; e o texto curto", () => {
    expect(linhasDoDiff("--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n a\n-b\n+c\n+d\n")).toEqual({ mais: 2, menos: 1 });
    expect(linhasDe("a\nb\n")).toEqual(["a", "b"]);
    expect(textoDasLinhas({ mais: 12, menos: 3 })).toBe("+12 −3");
    expect(textoDasLinhas({ mais: 40, menos: 0 })).toBe("+40");
    expect(textoDasLinhas({ mais: 0, menos: 0 })).toBe("");
  });
});

describe("Etapa 45: o que o Codex e o Claude Code fizeram, no vocabulário do hub", () => {
  it("o comando do Codex: a leitura vira 'Leu', a busca 'Buscou', o resto 'Rodou' (com a saída)", () => {
    const ler = usoDaPropria("codex.comando", { command: "cat a.txt", acoes: [{ tipo: "ler", caminho: "/p/a.txt", nome: "a.txt" }] }, { ok: true, resultado: "conteúdo" });
    expect(ler).toMatchObject({ equivalente: "ler_arquivo", resumo: "Leu a.txt", alvo: "/p/a.txt" });
    expect(ler?.saida).toBeUndefined();
    const busca = usoDaPropria("codex.comando", { command: "rg total", acoes: [{ tipo: "buscar", busca: "total", caminho: "/p" }] }, { ok: true });
    expect(busca).toMatchObject({ equivalente: "buscar_codigo", resumo: 'Buscou "total"' });
    const teste = usoDaPropria("codex.comando", { command: "npm test", acoes: [{ tipo: "outro" }] }, { ok: false, resultado: "1 falhou" });
    expect(teste).toMatchObject({ equivalente: "terminal", resumo: "Rodou `npm test`", saida: "1 falhou" });
    const git = usoDaPropria("codex.comando", { command: "git status" }, { ok: true, resultado: "limpo" });
    expect(git).toMatchObject({ equivalente: "git", saida: "limpo" });
  });

  it("os arquivos do Codex e as edições do Claude Code trazem as linhas", () => {
    expect(usoDaPropria("codex.arquivo", { caminho: "/p/novo.md", tipo: "criado", mais: 3, menos: 0, diff: "# a" }, { ok: true })).toMatchObject({
      equivalente: "salvar_arquivo",
      resumo: "Criou novo.md\n# a",
      mais: 3,
      menos: 0,
    });
    expect(usoDaPropria("codex.arquivo", { caminho: "/p/a.py", tipo: "mudou", mais: 2, menos: 1 }, { ok: true })).toMatchObject({ equivalente: "editar_codigo", resumo: "Editou a.py", mais: 2, menos: 1 });
    expect(usoDaPropria("codex.arquivo", { caminho: "/p/v.md", tipo: "apagado" }, { ok: true })?.resumo).toBe("Apagou v.md");
    expect(usoDaPropria("Edit", { file_path: "/p/a.ts", old_string: "x\ny", new_string: "x\nz\nw" }, { ok: true })).toMatchObject({ mais: 2, menos: 1 });
    expect(usoDaPropria("Write", { file_path: "/p/n.ts", content: "1\n2\n3\n" }, { ok: true })).toMatchObject({ mais: 3, menos: 0 });
    expect(usoDaPropria("MultiEdit", { file_path: "/p/a.ts", edits: [{ old_string: "a", new_string: "b" }, { old_string: "c", new_string: "c\nd" }] }, { ok: true })).toMatchObject({ mais: 2, menos: 1 });
    // Ler não muda linha.
    expect(usoDaPropria("Read", { file_path: "/p/a.ts" }, { ok: true })?.mais).toBeUndefined();
  });

  it("os afazeres em qualquer formato, e o contexto guarda a janela que já se sabia", () => {
    expect(["completed", "in_progress", "inProgress", "pending", "qualquer"].map(estadoDoAfazer)).toEqual(["feito", "fazendo", "fazendo", "falta", "falta"]);
    expect(mudancaNoTrabalho({ tipo: "afazeres", itens: [{ texto: "a", estado: "feito" }, { texto: " ", estado: "falta" }] }, {})).toEqual({ afazeres: [{ texto: "a", estado: "feito" }] });
    expect(mudancaNoTrabalho({ tipo: "contexto", usados: 500 }, { contexto: { usados: 100, janela: 8000 } })).toEqual({ contexto: { usados: 500, janela: 8000 } });
    expect(mudancaNoTrabalho({ tipo: "contexto", usados: 900, janela: 200000 }, {})).toEqual({ contexto: { usados: 900, janela: 200000 } });
    expect(mudancaNoTrabalho({ tipo: "contexto", usados: 0 }, {})).toBeUndefined();
  });
});
