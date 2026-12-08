/**
 * Etapa 25 (v0.4 §15): a parte pura da comparação das IAs. O projeto de demonstração, o pedido, a
 * leitura dos testes, o diff, a mudança e o relatório.
 */
import { describe, expect, it } from "vitest";
import {
  type Comparacao,
  diffDeLinhas,
  iasParaComparar,
  mudancaDoProjeto,
  pedidoDaComparacao,
  PROJETO_DE_DEMONSTRACAO,
  relatorioDaComparacao,
  resultadoDaIa,
  resumoDosTestes,
} from "../src";

const CORRIGIDO = PROJETO_DE_DEMONSTRACAO["src/carrinho.js"]!.replace("arredondar(total - cupom.valor)", "arredondar(total * (1 - cupom.valor / 100))");

describe("Etapa 25: comparar as IAs (núcleo)", () => {
  it("o pedido traz os oito passos do §15, a pasta e o rodar_testes", () => {
    const pedido = pedidoDaComparacao("/tmp/x/loja-demo");
    expect(pedido).toContain("/tmp/x/loja-demo");
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) expect(pedido).toMatch(new RegExp(`^${n}\\. `, "m"));
    expect(pedido).toMatch(/não mude os testes/);
    expect(pedido).toMatch(/rodar_testes/);
    // O projeto tem o erro do cupom, os testes e o README com a seção de mudanças.
    expect(Object.keys(PROJETO_DE_DEMONSTRACAO).sort()).toEqual(["README.md", "package.json", "src/carrinho.js", "test/carrinho.test.js"]);
    expect(PROJETO_DE_DEMONSTRACAO["README.md"]).toMatch(/## Mudanças/);
  });

  it("lê o resumo do node --test (TAP) e não inventa quando não há", () => {
    const tap = "TAP version 13\nok 1 - a\nnot ok 2 - b\n1..8\n# tests 8\n# suites 0\n# pass 5\n# fail 3\n# cancelled 0\n";
    expect(resumoDosTestes(tap)).toEqual({ total: 8, passaram: 5, falharam: 3 });
    expect(resumoDosTestes("node: bad option: --test")).toBeUndefined();
  });

  it("o diff de linhas: só o trecho mudado, com contexto e as contas", () => {
    const r = diffDeLinhas("src/carrinho.js", PROJETO_DE_DEMONSTRACAO["src/carrinho.js"]!, CORRIGIDO);
    expect(r).toMatchObject({ mais: 1, menos: 1 });
    expect(r.diff).toMatch(/^--- a\/src\/carrinho\.js\n\+\+\+ b\/src\/carrinho\.js\n@@ -15,5 \+15,5 @@/);
    expect(r.diff).toContain("-  if (cupom.tipo === \"percentual\") return arredondar(total - cupom.valor);");
    expect(r.diff).toContain("+  if (cupom.tipo === \"percentual\") return arredondar(total * (1 - cupom.valor / 100));");
    expect(diffDeLinhas("a", "igual\n", "igual\n")).toEqual({ caminho: "a", mais: 0, menos: 0, diff: "" });
    // Arquivo novo: tudo é linha nova.
    expect(diffDeLinhas("NOTAS.md", "", "a\nb\n")).toMatchObject({ mais: 2, menos: 0 });
  });

  it("a mudança no projeto: o que corrigiu, se documentou e se mexeu nos testes", () => {
    const certo = mudancaDoProjeto(PROJETO_DE_DEMONSTRACAO, {
      ...PROJETO_DE_DEMONSTRACAO,
      "src/carrinho.js": CORRIGIDO,
      "README.md": PROJETO_DE_DEMONSTRACAO["README.md"]!.replace("Nenhuma ainda.", "- O cupom percentual agora tira a porcentagem."),
    });
    expect(certo).toMatchObject({ mais: 2, menos: 2, documentou: true, mexeuNosTestes: false });
    expect(certo.arquivos.map((a) => [a.caminho, a.tipo])).toEqual([
      ["README.md", "mudou"],
      ["src/carrinho.js", "mudou"],
    ]);
    const trapaca = mudancaDoProjeto(PROJETO_DE_DEMONSTRACAO, {
      ...PROJETO_DE_DEMONSTRACAO,
      "test/carrinho.test.js": PROJETO_DE_DEMONSTRACAO["test/carrinho.test.js"]!.replace("180", "190"),
      "rascunho.txt": "x\n",
    });
    expect(trapaca).toMatchObject({ documentou: false, mexeuNosTestes: true });
    expect(trapaca.arquivos.find((a) => a.caminho === "rascunho.txt")?.tipo).toBe("novo");
    expect(mudancaDoProjeto(PROJETO_DE_DEMONSTRACAO, PROJETO_DE_DEMONSTRACAO).arquivos).toEqual([]);
  });

  it("o relatório: a tabela, o veredito medido pelo hub, o que cada IA faz e o diff", () => {
    const mudanca = mudancaDoProjeto(PROJETO_DE_DEMONSTRACAO, { ...PROJETO_DE_DEMONSTRACAO, "src/carrinho.js": CORRIGIDO });
    const c: Comparacao = {
      id: "c1",
      criadaEm: "2026-12-08T18:40:00.000Z",
      terminadaEm: "2026-12-08T18:52:00.000Z",
      estado: "concluida",
      antes: { total: 8, passaram: 5, falharam: 3 },
      ias: [
        {
          provedor: "claude_code",
          modelo: "claude-opus-5-5",
          estado: "concluida",
          ms: 95_000,
          tokens: { entrada: 12_000, saida: 900 },
          ferramentas: { rodar_testes: 2, editar_codigo: 1, ler_codigo: 1 },
          negadas: 1,
          pedacos: 40,
          testes: { total: 8, passaram: 8, falharam: 0 },
          mudanca,
          resposta: "Causa: o cupom percentual tirava reais.\nTestes: 8 de 8.",
          pasta: "/saidas/Comparações/x/claude_code/loja-demo",
        },
        { provedor: "codex", modelo: "Codex", estado: "concluida", ms: 60_000, ferramentas: {}, negadas: 0, pedacos: 0, testes: { total: 8, passaram: 5, falharam: 3 } },
        { provedor: "ollama", modelo: "qwen3:4b", estado: "falhou", ferramentas: {}, negadas: 0, pedacos: 0, erro: "O Ollama não respondeu." },
      ],
    };
    expect(resultadoDaIa(c.ias[0]!)).toBe("corrigiu: os 8 testes passam");
    expect(resultadoDaIa(c.ias[1]!)).toBe("não corrigiu: 5 de 8 testes passam");
    expect(resultadoDaIa(c.ias[2]!)).toBe("não terminou: O Ollama não respondeu.");
    const md = relatorioDaComparacao(c);
    expect(md).toMatch(/^# Comparação das IAs \(/);
    expect(md).toContain("Antes: 5 de 8 testes passavam.");
    expect(md).toContain("| Claude Code · claude-opus-5-5 | corrigiu: os 8 testes passam | 8 de 8 | 1 min 35 s | 12.000 / 900 | 4 | 1 arquivo(s), +1 −1 | não |");
    // O Codex não informa tokens: fica um traço, não um zero.
    expect(md).toContain("| Codex · Codex | não corrigiu: 5 de 8 testes passam | 5 de 8 | 1 min | — |");
    expect(md).toMatch(/- \*\*Claude Code:\*\* texto ao vivo, .*continua a conversa ao refazer a etapa/);
    expect(md).toContain("- **Pedidos negados pelo hub:** 1.");
    expect(md).toContain("> Causa: o cupom percentual tirava reais.");
    expect(md).toContain("```diff\n--- a/src/carrinho.js");
    expect(md).toContain("- **Erro:** O Ollama não respondeu.");
  });

  it("entram as IAs que usam as ferramentas do hub", () => {
    expect(iasParaComparar(["ollama", "codex", "claude_code", "antigravity", "claude"])).toEqual(["ollama", "codex", "claude_code", "antigravity", "claude"]);
  });
});
