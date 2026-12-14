import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  CORES_DO_GRAFICO,
  dadosDaTabela,
  dadosDasLinhas,
  gerarDocx,
  graficoSvg,
  htmlParaImprimir,
  numeroDoGrafico,
  slidesDoMarkdown,
  tabelaDoGrafico,
} from "../src";

const SEMANAS = dadosDasLinhas(
  ["semana", "vendas"],
  [
    ["S1", 12450.5],
    ["S2", 13980],
    ["S3", 21040],
  ],
);

describe("Etapa 35: os gráficos do hub", () => {
  it("os dados: a primeira coluna dá os nomes; as colunas de números, as séries", () => {
    expect(SEMANAS).toEqual({ rotulos: ["S1", "S2", "S3"], series: [{ nome: "vendas", valores: [12450.5, 13980, 21040] }] });
    // Colunas de texto (fora a primeira) ficam de fora; "R$ 1.234,56" e vazio viram número e null.
    expect(
      dadosDasLinhas(
        ["mês", "loja", "vendas", "meta"],
        [
          ["jan", "Centro", "R$ 1.234,56", 1000],
          ["fev", "Centro", "", 1100],
        ],
      ),
    ).toEqual({
      rotulos: ["jan", "fev"],
      series: [
        { nome: "vendas", valores: [1234.56, null] },
        { nome: "meta", valores: [1000, 1100] },
      ],
    });
    expect(dadosDaTabela("Antes\n\n| semana | total |\n|---|---|\n| S1 | 10 |\n| S2 | 20,5 |")).toEqual({ rotulos: ["S1", "S2"], series: [{ nome: "total", valores: [10, 20.5] }] });
    expect(() => dadosDasLinhas(["só"], [["a"]])).toThrow(/duas colunas/);
    expect(() => dadosDasLinhas(["a", "b"], [])).toThrow(/nenhuma linha/);
    expect(() => dadosDasLinhas(["a", "b"], [["x", "texto"]])).toThrow(/Nenhuma coluna de números/);
    expect(() => dadosDaTabela("sem tabela")).toThrow(/tabela em Markdown/);
  });

  it("os números como no Brasil, e os eixos com um estilo só", () => {
    expect(numeroDoGrafico(12450.5)).toBe("12.451");
    expect(numeroDoGrafico(7.25)).toBe("7,25");
    expect(numeroDoGrafico(-2.3)).toBe("-2,3");
    // Com espaço que não quebra entre o número e o "mil".
    expect(numeroDoGrafico(5000, true)).toBe("5\u00a0mil");
    expect(numeroDoGrafico(25000, true)).toBe("25\u00a0mil");
    expect(numeroDoGrafico(1_200_000, true)).toBe("1,2\u00a0mi");
    expect(numeroDoGrafico(500, true)).toBe("500");
  });

  it("barras: o SVG tem título, descrição com os números, marcas redondas no eixo e o valor no topo", () => {
    const svg = graficoSvg("barras", "Vendas por semana <R$>", SEMANAS);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 960 540"/);
    expect(svg).toContain("<title>Vendas por semana &lt;R$&gt;</title>");
    expect(svg).toContain("<desc>vendas: S1 = 12.451; S2 = 13.980; S3 = 21.040</desc>");
    for (const marca of ["0", "5\u00a0mil", "10\u00a0mil", "15\u00a0mil", "20\u00a0mil", "25\u00a0mil"]) expect(svg).toContain(`>${marca}</text>`);
    // Uma série só: sem legenda, com o valor no topo de cada coluna, na cor do texto.
    expect(svg).toContain(">21.040</text>");
    expect(svg.match(/fill="#257de0"/g)).toHaveLength(3);
    expect(svg).not.toContain(CORES_DO_GRAFICO[1]);
  });

  it("duas séries: legenda, cores na ordem fixa e sem número em toda barra", () => {
    const dados = dadosDasLinhas(
      ["loja", "Outubro", "Novembro"],
      [
        ["Centro", 52000, 61000],
        ["Online", 23000, 31000],
      ],
    );
    const svg = graficoSvg("barras", "Por loja", dados);
    expect(svg).toContain(">Outubro</text>");
    expect(svg).toContain(">Novembro</text>");
    expect(svg).toContain(CORES_DO_GRAFICO[0]);
    expect(svg).toContain(CORES_DO_GRAFICO[1]);
    expect(svg).not.toContain(">61.000</text>");
  });

  it("linhas: a falta de um valor interrompe a linha, e o fim de cada uma leva o número", () => {
    const dados = dadosDasLinhas(
      ["dia", "Loja", "Online"],
      [
        ["1", 100, 50],
        ["2", 120, null],
        ["3", 140, 90],
      ],
    );
    const svg = graficoSvg("linhas", "Vendas", dados);
    const caminhos = [...svg.matchAll(/<path d="([^"]+)" fill="none"/g)].map((m) => m[1]!);
    expect(caminhos).toHaveLength(2);
    expect(caminhos[1]!.match(/M/g)).toHaveLength(2); // a linha do Online recomeça depois do vazio
    expect(svg).toContain(">140</text>");
    expect(svg).toContain(">90</text>");
  });

  it("pizza: até 6 fatias (o resto vira Outros), com o valor e a parte na legenda", () => {
    const dados = dadosDasLinhas(
      ["categoria", "total"],
      ["A", "B", "C", "D", "E", "F", "G", "H"].map((c, i) => [c, 80 - i * 10]),
    );
    const svg = graficoSvg("pizza", "Por categoria", dados);
    expect(svg.match(/<path d="M300,300/g)).toHaveLength(6);
    expect(svg).toContain(">Outros</text>");
    expect(svg).toContain(">60 · 16,7%</text>"); // F + G + H, as menores
    expect(() => graficoSvg("pizza", "x", dadosDasLinhas(["a", "b"], [["x", -1], ["y", 2]]))).toThrow(/negativa/);
  });

  it("os limites: muitas séries ou barras pedem para agrupar", () => {
    const muitas = dadosDasLinhas(["x", ...Array.from({ length: 9 }, (_, i) => `s${i}`)], [["a", ...Array.from({ length: 9 }, () => 1)]]);
    expect(() => graficoSvg("barras", "x", muitas)).toThrow(/9 séries/);
    const barras = dadosDasLinhas(["x", "y"], Array.from({ length: 41 }, (_, i) => [`d${i}`, i]));
    expect(() => graficoSvg("barras", "x", barras)).toThrow(/41 barras/);
    expect(() => graficoSvg("linhas", "x", barras)).not.toThrow();
  });

  it("a tabela dos números, para o relatório e para a IA", () => {
    expect(tabelaDoGrafico(SEMANAS, "semana")).toBe("| semana | vendas |\n| --- | --- |\n| S1 | 12.451 |\n| S2 | 13.980 |\n| S3 | 21.040 |");
  });
});

describe("Etapa 35: o PDF com gráficos e a apresentação", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><title>G</title></svg>';
  const figura = (c: string) => (c === "Resultados/graficos/g.svg" ? svg : undefined);

  it("os slides: por linha --- quando houver; senão, um por título # ou ##", () => {
    expect(slidesDoMarkdown("# Capa\nTexto\n## Um\na\n## Dois\nb")).toEqual(["# Capa\nTexto", "## Um\na", "## Dois\nb"]);
    expect(slidesDoMarkdown("# Capa\n## Sub\n---\nSegundo\n\n---\n\n")).toEqual(["# Capa\n## Sub", "Segundo"]);
    // Um título de nível 3 não quebra; um --- dentro de código também não.
    expect(slidesDoMarkdown("## A\n### a1\n```\n## não\n```")).toHaveLength(1);
  });

  it("a imagem de um gráfico vira o SVG; a que o hub não conhece fica só o nome; links de fora ficam", () => {
    const html = htmlParaImprimir("# R\n\n![Vendas](Resultados/graficos/g.svg)\n\nTexto ![Outra](/etc/x.svg) aqui.", "R", { figura });
    expect(html).toContain(`<figure class="grafico">${svg}</figure>`);
    expect(html).not.toContain("§§");
    expect(html).toContain("<em>Outra</em>");
    expect(html).toContain("size: A4;");
    const apresentacao = htmlParaImprimir("# Capa\n## Gráfico\n![Vendas](Resultados/graficos/g.svg)", "R", { formato: "apresentacao", figura });
    expect(apresentacao).toContain("size: A4 landscape");
    expect(apresentacao.match(/<section class="slide">/g)).toHaveLength(2);
    expect(apresentacao).toContain(`<figure class="grafico">${svg}</figure>`);
    // Sem opções, como antes (D53).
    expect(htmlParaImprimir("# Oi", "T")).toContain("<h2>Oi</h2>");
  });
});

describe("D87: o gráfico no Word", () => {
  it("fica o nome do gráfico e onde está o arquivo, não a linha crua", () => {
    const doc = strFromU8(unzipSync(gerarDocx("# Report\n\n![Vendas por semana](Resultados/graficos/vendas.svg)\n\nFim."))["word/document.xml"]!);
    expect(doc).toContain("<w:i/>");
    expect(doc).toContain("[Vendas por semana: Resultados/graficos/vendas.svg]");
    expect(doc).not.toContain("![");
  });
});
