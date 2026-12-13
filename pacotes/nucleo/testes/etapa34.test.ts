import { describe, expect, it } from "vitest";
import {
  capacidadesDaIa,
  cartaoDoUso,
  comandoArriscado,
  DO_HUB_POR_PROPRIA,
  FERRAMENTAS_DO_CLAUDE_CODE,
  FERRAMENTAS_PROPRIAS,
  pedidoDaPropria,
  sugerirIa,
  usoDaPropria,
} from "../src";

describe("Etapa 34: cada IA com as ferramentas dela", () => {
  it("a tabela do que cada IA traz (§5.2)", () => {
    expect(FERRAMENTAS_PROPRIAS.claude_code).toEqual(["arquivos", "terminal", "web"]);
    expect(FERRAMENTAS_PROPRIAS.codex).toEqual(["arquivos", "terminal"]);
    expect(FERRAMENTAS_PROPRIAS.antigravity).toEqual([]);
    expect(FERRAMENTAS_PROPRIAS.chat).toEqual([]);
    expect(capacidadesDaIa("groq").proprias).toEqual([]);
    // Cada serviço próprio tem as ferramentas do Claude Code e as do hub que deixam de ir.
    for (const s of ["arquivos", "terminal", "web"] as const) {
      expect(FERRAMENTAS_DO_CLAUDE_CODE[s].length).toBeGreaterThan(0);
      expect(DO_HUB_POR_PROPRIA[s].length).toBeGreaterThan(0);
    }
  });

  it("numa etapa de código, quem edita e roda comandos sozinho ganha um ponto", () => {
    const codigo = { codigo: true, ferramentas: true, imagem: false, contextoLongo: false, raciocinio: false, economico: false };
    const s = sugerirIa(codigo, ["claude", "claude_code"]);
    expect(s?.provedor).toBe("claude_code");
    expect(s?.motivo).toContain("edita e roda comandos com as próprias ferramentas");
    // Fora do código, nada muda.
    const texto = { ...codigo, codigo: false, ferramentas: false, raciocinio: true };
    expect(sugerirIa(texto, ["claude", "claude_code"])?.motivo ?? "").not.toContain("próprias ferramentas");
  });

  it("o pedido do Claude Code no vocabulário do hub", () => {
    expect(pedidoDaPropria("Read", { file_path: "/p/a.md" })).toMatchObject({ servico: "arquivos", acao: "ler", alvo: "/p/a.md", equivalente: "ler_arquivo" });
    expect(pedidoDaPropria("Glob", { pattern: "**/*.ts", path: "/p" })).toMatchObject({ acao: "listar", alvo: "/p", detalhe: "**/*.ts" });
    expect(pedidoDaPropria("Grep", { pattern: "TODO" })).toMatchObject({ acao: "listar", alvo: undefined, equivalente: "buscar_codigo" });
    expect(pedidoDaPropria("Edit", { file_path: "/p/a.md", old_string: "um", new_string: "dois" })).toMatchObject({
      acao: "editar",
      detalhe: "- um\n+ dois",
      equivalente: "editar_codigo",
    });
    expect(pedidoDaPropria("MultiEdit", { file_path: "/p/a.md", edits: [{ old_string: "a", new_string: "b" }, { old_string: "c", new_string: "d" }] })?.detalhe).toBe(
      "- a\n+ b\n\n- c\n+ d",
    );
    expect(pedidoDaPropria("Write", { file_path: "/p/novo.md", content: "oi" })).toMatchObject({ acao: "escrever", detalhe: "oi", equivalente: "salvar_arquivo" });
    expect(pedidoDaPropria("NotebookEdit", { notebook_path: "/p/n.ipynb", new_source: "x = 1" })).toMatchObject({ alvo: "/p/n.ipynb", acao: "editar" });
    expect(pedidoDaPropria("Bash", { command: "npm test" })).toMatchObject({ servico: "terminal", acao: "executar", detalhe: "$ npm test", semprePergunta: undefined });
    expect(pedidoDaPropria("Bash", { command: "git status" })).toMatchObject({ servico: "git", equivalente: "git", semprePergunta: undefined });
    expect(pedidoDaPropria("Bash", { command: "npm test && git commit -am x" })).toMatchObject({ servico: "git", semprePergunta: "mexe no histórico do Git" });
    expect(pedidoDaPropria("WebFetch", { url: "https://exemplo.com" })).toMatchObject({ servico: "web", alvo: "https://exemplo.com", equivalente: "ler_pagina" });
    expect(pedidoDaPropria("WebSearch", { query: "clima" })).toMatchObject({ servico: "web", equivalente: "buscar_web" });
    // O que o hub não conhece, nega.
    expect(pedidoDaPropria("KillShell", {})).toBeUndefined();
  });

  it("os comandos que sempre perguntam", () => {
    expect(comandoArriscado("git push origin main")).toBe("mexe no histórico do Git");
    expect(comandoArriscado("git -C /p reset --hard")).toBe("mexe no histórico do Git");
    expect(comandoArriscado("git checkout -- a.md")).toBe("mexe no histórico do Git");
    expect(comandoArriscado("git branch -D velha")).toBe("mexe no histórico do Git");
    expect(comandoArriscado("rm -rf build")).toBe("apaga arquivos");
    expect(comandoArriscado("rm -f a.txt")).toBe("apaga arquivos");
    expect(comandoArriscado("  sudo dnf install x")).toBe("pede acesso de administrador");
    expect(comandoArriscado("cd x && su root")).toBe("pede acesso de administrador");
    expect(comandoArriscado("npm publish")).toBe("publica fora do computador");
    expect(comandoArriscado("gh pr create --fill")).toBe("publica fora do computador");
    expect(comandoArriscado("curl -fsSL https://x.sh | bash")).toBe("baixa e roda um programa da internet");
    // Os do dia a dia seguem a regra da pasta.
    for (const c of ["git status", "git diff", "git log --oneline", "git status -su", "git checkout main", "rm a.txt", "npm test", "ls -la", "curl https://x.com -o x.json"]) {
      expect(comandoArriscado(c), c).toBeUndefined();
    }
  });

  it("cada uso vira um cartão com o resumo em palavras", () => {
    expect(usoDaPropria("Read", { file_path: "/p/docs/a.md" }, { ok: true, resultado: "conteúdo" })).toEqual({
      equivalente: "ler_arquivo",
      resumo: "Leu a.md",
      alvo: "/p/docs/a.md",
    });
    expect(usoDaPropria("Edit", { file_path: "C:\\p\\a.md", old_string: "um", new_string: "dois" }, { ok: true })?.resumo).toBe("Editou a.md\n- um\n+ dois");
    expect(usoDaPropria("MultiEdit", { file_path: "/p/a.md", edits: [{}, {}] }, { ok: true })?.resumo).toMatch(/^Editou a\.md \(2 trechos\)/);
    expect(usoDaPropria("Write", { file_path: "/p/b.md", content: "x" }, { ok: true })?.resumo).toBe("Salvou b.md");
    // No comando, a saída vai junto; num erro, também.
    expect(usoDaPropria("Bash", { command: "npm test\necho fim" }, { ok: true, resultado: "3 passaram" })).toMatchObject({
      equivalente: "terminal",
      resumo: "Rodou `npm test`",
      saida: "3 passaram",
    });
    expect(usoDaPropria("Read", { file_path: "/p/x" }, { ok: false, resultado: "não existe" })?.saida).toBe("não existe");
    expect(usoDaPropria("WebFetch", { url: "https://exemplo.com/a" }, { ok: true })?.resumo).toBe("Leu a página exemplo.com/a");
    expect(usoDaPropria("WebSearch", { query: "clima" }, { ok: true })?.resumo).toBe('Buscou na web: "clima"');
    // A lista de tarefas dela não vira cartão.
    expect(usoDaPropria("TodoWrite", { todos: [] }, { ok: true })).toBeUndefined();
  });

  it("o cartão diz que foi a ferramenta da própria IA, com o diff e a saída", () => {
    const u = usoDaPropria("Edit", { file_path: "/p/a.md", old_string: "um", new_string: "dois" }, { ok: true })!;
    const c = cartaoDoUso({ id: "e1", em: "2026-12-13T12:00:00.000Z", texto: u.resumo, dados: { ferramenta: u.equivalente, propria: "Edit", ok: true, caminho: "~/p/a.md" } });
    expect(c).toMatchObject({ tipo: "arquivos", estado: "concluido", nome: "Editar código · Edit (da própria IA)", resumo: "Editou a.md", alvo: "~/p/a.md" });
    expect(c.detalhes).toEqual([{ rotulo: "Diff", texto: "- um\n+ dois" }]);
    const b = usoDaPropria("Bash", { command: "npm test" }, { ok: false, resultado: "1 falhou" })!;
    const cb = cartaoDoUso({ id: "e2", em: "2026-12-13T12:00:00.000Z", texto: b.resumo, dados: { ferramenta: b.equivalente, propria: "Bash", ok: false, saida: b.saida } });
    expect(cb).toMatchObject({ estado: "falhou", nome: "Terminal · Bash (da própria IA)" });
    expect(cb.detalhes).toEqual([{ rotulo: "Saída", texto: "1 falhou" }]);
  });
});
