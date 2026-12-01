import { markdownParaHtml } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { cartoesDoConteudo } from "../src/visualizador/cartoes";

describe("D53: o visualizador de documentos", () => {
  it("lista com imagens e links vira cartões (lista, seções ou tabela)", () => {
    const lista = [
      "Referências de posts de Natal:",
      "",
      "1. **Post da ceia**: mesa posta com luzes. [Ver no Instagram](https://instagram.com/p/1) ![ceia](https://img.exemplo.com/ceia.jpg)",
      "2. **Post do presente** - caixa embrulhada. https://pinterest.com/pin/2",
      "3. **Post da árvore**: árvore com a marca. https://img.exemplo.com/arvore.png",
    ].join("\n");
    const c = cartoesDoConteudo(lista);
    expect(c.map((x) => x.titulo)).toEqual(["Post da ceia", "Post do presente", "Post da árvore"]);
    expect(c[0]).toMatchObject({ imagem: "https://img.exemplo.com/ceia.jpg", links: [{ rotulo: "Ver no Instagram", url: "https://instagram.com/p/1" }] });
    expect(c[0]!.texto).toBe("mesa posta com luzes. Ver no Instagram");
    expect(c[1]!.links).toEqual([{ rotulo: "pinterest.com", url: "https://pinterest.com/pin/2" }]);
    expect(c[2]!.imagem).toBe("https://img.exemplo.com/arvore.png");

    const secoes = "# Posts\n\n## Post 1\nCopy da ceia.\nhttps://instagram.com/p/1\n\n## Post 2\nCopy do presente.\n[Referência](https://behance.net/x)";
    expect(cartoesDoConteudo(secoes).map((x) => [x.titulo, x.links[0]?.url])).toEqual([
      ["Post 1", "https://instagram.com/p/1"],
      ["Post 2", "https://behance.net/x"],
    ]);

    const tabela = "| Post | Referência | Imagem |\n|---|---|---|\n| Ceia | https://instagram.com/p/1 | https://img.x.com/a.webp |\n| Presente | https://instagram.com/p/2 | |";
    expect(cartoesDoConteudo(tabela).map((x) => [x.titulo, x.imagem, x.links.length])).toEqual([
      ["Ceia", "https://img.x.com/a.webp", 1],
      ["Presente", undefined, 1],
    ]);
  });

  it("texto comum ou tabela de números não vira cartões", () => {
    expect(cartoesDoConteudo("# Relatório\n\nVendas subiram 10%.\n\n- Ponto um\n- Ponto dois")).toEqual([]);
    expect(cartoesDoConteudo("| Mês | Total |\n|---|---|\n| Jan | 10 |\n| Fev | 12 |")).toEqual([]);
  });

  it("no painel, o Markdown mostra imagens e links soltos, que abrem em outra aba; no e-mail, não", () => {
    const md = "Veja ![capa](https://img.x.com/a.png) e https://exemplo.com/pagina.";
    const painel = markdownParaHtml(md, { email: false });
    expect(painel).toContain('<img src="https://img.x.com/a.png" alt="capa" loading="lazy" referrerpolicy="no-referrer">');
    expect(painel).toContain('<a href="https://exemplo.com/pagina" target="_blank" rel="noopener noreferrer">https://exemplo.com/pagina</a>.');
    const email = markdownParaHtml(md);
    expect(email).not.toContain("<img");
    expect(markdownParaHtml("![x](javascript:alert(1))", { email: false })).not.toContain("<img");
  });
});
