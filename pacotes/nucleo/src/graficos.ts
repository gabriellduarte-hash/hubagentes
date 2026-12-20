/**
 * Etapa 35: gráficos do hub em SVG (barras, linhas e pizza), a partir de uma tabela. Os números vêm
 * dos dados (a consulta à planilha), nunca da IA: o mesmo pedido dá sempre o mesmo desenho.
 *
 * Feito para o PDF (impresso, fundo branco, sem passar o mouse): a paleta de categorias numa ordem
 * fixa (validada para daltonismo nos pares vizinhos), barras finas com a ponta arredondada, linhas
 * de 2px, grade clara, legenda a partir de duas séries, e números só onde ajudam (no topo de cada
 * coluna numa série só, no fim de cada linha). A tabela com todos os números vai junto no relatório.
 */
import { extrairTabelas } from "./formatos";
import { leitorDaColuna } from "./xlsx";

export type TipoDeGrafico = "barras" | "linhas" | "pizza";

export interface SerieDoGrafico {
  nome: string;
  valores: (number | null)[];
}

export interface DadosDoGrafico {
  rotulos: string[];
  series: SerieDoGrafico[];
}

/** A paleta de categorias, nesta ordem (a ordem é o que mantém vizinhas distinguíveis no daltonismo). */
export const CORES_DO_GRAFICO = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"] as const;

const TINTA = "#191919";
const TINTA_2 = "#666666";
const GRADE = "#e7e7e7";
const BASE = "#c2c2c2";
const FUNDO = "#ffffff";
const FONTE = 'system-ui, -apple-system, "Segoe UI", "Noto Sans", sans-serif';

const LARGURA = 960;
const ALTURA = 540;

/** Os limites: acima disso, o gráfico não se lê (o hub pede para agrupar). */
export const LIMITES_DO_GRAFICO = { barras: 40, linhas: 240, pizza: 6, series: CORES_DO_GRAFICO.length };

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Um número como no Brasil: 1.234,5. `compacto`: 5 mil, 1,2 mi (os eixos que passam de 10 mil, todos iguais). */
export function numeroDoGrafico(n: number, compacto = false): string {
  if (compacto && Math.abs(n) >= 1000) {
    return new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  }
  const casas = Math.abs(n) >= 100 || Number.isInteger(n) ? 0 : 2;
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: 0 }).format(n);
}

/** Largura aproximada de um texto (sem medir na tela): o bastante para não encavalar. */
const larguraDoTexto = (t: string, tamanho: number) => t.length * tamanho * 0.56;

const cortar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

/** O número de uma célula (aceita "R$ 1.234,56", "12%", 3.5) ou null. `ler`: como ler os textos da coluna. */
function numeroDe(v: unknown, ler: ReturnType<typeof leitorDaColuna>["ler"]): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "bigint") return Number(v);
  if (typeof v !== "string" || !v.trim()) return null;
  const c = ler(v.trim());
  return c.tipo === "numero" ? c.numero : null;
}

/**
 * Os dados a partir das linhas de uma consulta (ou de uma tabela): a primeira coluna dá os rótulos,
 * as outras colunas de números viram as séries. Colunas de texto (fora a primeira) ficam de fora.
 */
export function dadosDasLinhas(colunas: readonly string[], linhas: readonly (readonly unknown[])[]): DadosDoGrafico {
  if (colunas.length < 2) throw new Error("O gráfico precisa de duas colunas pelo menos: a primeira com os nomes e outra com os números.");
  if (!linhas.length) throw new Error("A consulta não trouxe nenhuma linha: não há o que desenhar.");
  const rotulos = linhas.map((l) => {
    const v = l[0];
    return v === null || v === undefined || v === "" ? "(vazio)" : typeof v === "number" ? numeroDoGrafico(v) : String(v);
  });
  const series: SerieDoGrafico[] = [];
  for (let j = 1; j < colunas.length; j++) {
    const { ler } = leitorDaColuna(linhas.flatMap((l) => (typeof l[j] === "string" ? [l[j] as string] : [])));
    const valores = linhas.map((l) => numeroDe(l[j], ler));
    const preenchidos = linhas.filter((l) => l[j] !== null && l[j] !== undefined && String(l[j]).trim() !== "");
    // Uma coluna é de números quando todo valor preenchido é número.
    if (preenchidos.length && valores.filter((v) => v !== null).length === preenchidos.length) series.push({ nome: colunas[j]!, valores });
  }
  if (!series.length) throw new Error(`Nenhuma coluna de números depois de "${colunas[0]}". Na consulta, a primeira coluna são os nomes e as outras, os números.`);
  return { rotulos, series };
}

/** Os dados de uma tabela em Markdown (a primeira que aparecer no texto). */
export function dadosDaTabela(markdown: string): DadosDoGrafico {
  const tabela = extrairTabelas(markdown).tabelas[0];
  if (!tabela) throw new Error("Não achei uma tabela em Markdown (| coluna | coluna |) no texto.");
  return dadosDasLinhas(tabela.colunas, tabela.linhas);
}

/** Marcas "redondas" para o eixo (0, 250, 500...), cobrindo o mínimo e o máximo. */
function marcasDoEixo(min: number, max: number): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (lo === hi) return [0, 1];
  const bruto = (hi - lo) / 5;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? 10 * potencia;
  const inicio = Math.floor(lo / passo) * passo;
  const marcas: number[] = [];
  for (let v = inicio; v <= hi + passo * 1e-9; v += passo) marcas.push(Math.round(v / passo) * passo);
  if (marcas.at(-1)! < hi) marcas.push(marcas.at(-1)! + passo);
  return marcas;
}

/** Um retângulo com os cantos arredondados só na ponta (a base fica reta, na linha do zero). */
function barra(x: number, y0: number, y1: number, largura: number, cor: string): string {
  const cima = y1 < y0;
  const altura = Math.abs(y1 - y0);
  if (altura < 0.5) return "";
  const raio = Math.min(4, altura, largura / 2);
  const [base, ponta] = [y0, y1];
  const d = cima
    ? `M${r1(x)},${r1(base)} V${r1(ponta + raio)} Q${r1(x)},${r1(ponta)} ${r1(x + raio)},${r1(ponta)} H${r1(x + largura - raio)} Q${r1(x + largura)},${r1(ponta)} ${r1(x + largura)},${r1(ponta + raio)} V${r1(base)} Z`
    : `M${r1(x)},${r1(base)} V${r1(ponta - raio)} Q${r1(x)},${r1(ponta)} ${r1(x + raio)},${r1(ponta)} H${r1(x + largura - raio)} Q${r1(x + largura)},${r1(ponta)} ${r1(x + largura)},${r1(ponta - raio)} V${r1(base)} Z`;
  return `<path d="${d}" fill="${cor}"/>`;
}

const texto = (x: number, y: number, t: string, attrs: string) => `<text x="${r1(x)}" y="${r1(y)}" ${attrs}>${escapar(t)}</text>`;

/** A legenda (a partir de duas séries): um quadrado da cor e o nome, em linha, abaixo do título. */
function legenda(nomes: readonly string[], y: number): { svg: string; altura: number } {
  if (nomes.length < 2) return { svg: "", altura: 0 };
  let x = 24;
  let linha = 0;
  const partes: string[] = [];
  nomes.forEach((nome, i) => {
    const t = cortar(nome, 40);
    const w = 18 + larguraDoTexto(t, 13) + 20;
    if (x + w > LARGURA - 24 && x > 24) {
      x = 24;
      linha++;
    }
    const yy = y + linha * 20;
    partes.push(`<rect x="${x}" y="${yy - 9}" width="10" height="10" rx="2" fill="${CORES_DO_GRAFICO[i]}"/>`);
    partes.push(texto(x + 16, yy, t, `font-size="13" fill="${TINTA_2}"`));
    x += w;
  });
  return { svg: partes.join(""), altura: (linha + 1) * 20 + 6 };
}

function validar(tipo: TipoDeGrafico, dados: DadosDoGrafico) {
  if (!dados.rotulos.length) throw new Error("Não há linhas para desenhar.");
  if (dados.series.length > LIMITES_DO_GRAFICO.series) {
    throw new Error(`São ${dados.series.length} séries: o gráfico fica ilegível com mais de ${LIMITES_DO_GRAFICO.series}. Junte algumas ou faça mais de um gráfico.`);
  }
  if (tipo === "barras" && dados.rotulos.length > LIMITES_DO_GRAFICO.barras) {
    throw new Error(`São ${dados.rotulos.length} barras: com mais de ${LIMITES_DO_GRAFICO.barras}, agrupe (por semana, por mês) ou use um gráfico de linhas.`);
  }
  if (tipo === "linhas" && dados.rotulos.length > LIMITES_DO_GRAFICO.linhas) {
    throw new Error(`São ${dados.rotulos.length} pontos: com mais de ${LIMITES_DO_GRAFICO.linhas}, agrupe por semana ou por mês.`);
  }
}

/** O SVG do gráfico (960 × 540, fundo branco), com título e descrição para leitores de tela. */
export function graficoSvg(tipo: TipoDeGrafico, titulo: string, dados: DadosDoGrafico): string {
  validar(tipo, dados);
  const corpo = tipo === "pizza" ? pizza(dados) : eixos(tipo, dados);
  const descricao = descreverDados(tipo === "pizza" ? { rotulos: dados.rotulos, series: dados.series.slice(0, 1) } : dados);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LARGURA} ${ALTURA}" width="${LARGURA}" height="${ALTURA}" role="img" font-family='${FONTE}'>`,
    `<title>${escapar(titulo)}</title>`,
    `<desc>${escapar(descricao)}</desc>`,
    `<rect width="${LARGURA}" height="${ALTURA}" fill="${FUNDO}"/>`,
    texto(24, 38, cortar(titulo, 80), `font-size="20" font-weight="600" fill="${TINTA}"`),
    corpo,
    "</svg>",
  ].join("");
}

/** Os números em palavras (a descrição do SVG e o que volta para a IA). */
export function descreverDados(dados: DadosDoGrafico): string {
  return dados.series
    .map((s) => `${s.nome}: ${dados.rotulos.map((r, i) => `${r} = ${s.valores[i] === null ? "sem valor" : numeroDoGrafico(s.valores[i]!)}`).join("; ")}`)
    .join(". ");
}

/** A tabela dos números do gráfico, em Markdown (para o relatório e para a IA escrever sobre). */
export function tabelaDoGrafico(dados: DadosDoGrafico, primeira = "Item"): string {
  const cab = `| ${[primeira, ...dados.series.map((s) => s.nome)].join(" | ")} |`;
  const sep = `|${" --- |".repeat(dados.series.length + 1)}`;
  const linhas = dados.rotulos.map((r, i) => `| ${[r, ...dados.series.map((s) => (s.valores[i] === null ? "" : numeroDoGrafico(s.valores[i]!)))].join(" | ")} |`);
  return [cab, sep, ...linhas].join("\n");
}

/** Barras (colunas agrupadas) e linhas: os dois com eixo de valores à esquerda. */
function eixos(tipo: "barras" | "linhas", dados: DadosDoGrafico): string {
  const { svg: svgLegenda, altura: altLegenda } = legenda(
    dados.series.map((s) => s.nome),
    68,
  );
  const valores = dados.series.flatMap((s) => s.valores.filter((v): v is number => v !== null));
  const marcas = marcasDoEixo(Math.min(...valores), Math.max(...valores));
  const vMin = marcas[0]!;
  const vMax = marcas.at(-1)!;
  const rotulosDasMarcas = marcas.map((m) => numeroDoGrafico(m, Math.abs(vMax) >= 10_000 || Math.abs(vMin) >= 10_000));
  const esquerda = 24 + Math.max(...rotulosDasMarcas.map((t) => larguraDoTexto(t, 12))) + 10;
  // Nas linhas, o valor do fim fica à direita do último ponto.
  const direita = tipo === "linhas" ? 24 + Math.max(...dados.series.map((s) => larguraDoTexto(numeroDoGrafico(ultimoValor(s) ?? 0), 12))) + 12 : 24;
  const topo = 64 + altLegenda + (tipo === "barras" ? 14 : 8);
  const n = dados.rotulos.length;
  const larguraUtil = LARGURA - esquerda - direita;
  const faixa = larguraUtil / n;
  // Os nomes do eixo de baixo: deitados quando cabem, inclinados quando não.
  const maiorRotulo = Math.max(...dados.rotulos.map((r) => larguraDoTexto(cortar(r, 24), 12)));
  const inclinar = maiorRotulo > faixa - 6;
  // Inclinados, um a cada ~40px (os outros ficam na tabela que vai junto).
  const passoDosRotulos = inclinar ? Math.max(1, Math.ceil(40 / faixa)) : 1;
  const embaixo = inclinar ? Math.min(140, maiorRotulo * 0.7 + 24) : 34;
  const base = ALTURA - embaixo;
  const altura = base - topo;
  const y = (v: number) => topo + ((vMax - v) / (vMax - vMin)) * altura;
  const partes: string[] = [svgLegenda];

  // A grade: linhas finas e claras; a do zero, um pouco mais escura.
  marcas.forEach((m, i) => {
    const yy = y(m);
    partes.push(`<line x1="${r1(esquerda)}" x2="${r1(LARGURA - direita)}" y1="${r1(yy)}" y2="${r1(yy)}" stroke="${m === 0 ? BASE : GRADE}" stroke-width="1"/>`);
    partes.push(texto(esquerda - 8, yy + 4, rotulosDasMarcas[i]!, `font-size="12" fill="${TINTA_2}" text-anchor="end" style="font-variant-numeric:tabular-nums"`));
  });

  const centro = (i: number) => esquerda + faixa * (i + 0.5);
  dados.rotulos.forEach((r, i) => {
    if (i % passoDosRotulos !== 0) return;
    const t = cortar(r, 24);
    partes.push(
      inclinar
        ? texto(centro(i), base + 14, t, `font-size="12" fill="${TINTA_2}" text-anchor="end" transform="rotate(-40 ${r1(centro(i))} ${r1(base + 14)})"`)
        : texto(centro(i), base + 20, t, `font-size="12" fill="${TINTA_2}" text-anchor="middle"`),
    );
  });

  const zero = y(Math.max(vMin, Math.min(0, vMax)));
  if (tipo === "barras") {
    const s = dados.series.length;
    // Barras de até 24px, com 2px de branco entre as do mesmo grupo; o resto da faixa é ar.
    const larguraBarra = Math.max(2, Math.min(24, (faixa * 0.72 - 2 * (s - 1)) / s));
    const grupo = larguraBarra * s + 2 * (s - 1);
    const comValores = s === 1 && n <= 16 && larguraDoTexto("0000,00", 11) <= faixa + 4;
    dados.series.forEach((serie, k) => {
      serie.valores.forEach((v, i) => {
        if (v === null) return;
        const x = centro(i) - grupo / 2 + k * (larguraBarra + 2);
        partes.push(barra(x, zero, y(v), larguraBarra, CORES_DO_GRAFICO[k]!));
        if (comValores) {
          const yy = v >= 0 ? y(v) - 6 : y(v) + 14;
          partes.push(texto(x + larguraBarra / 2, yy, numeroDoGrafico(v), `font-size="11" fill="${TINTA}" text-anchor="middle"`));
        }
      });
    });
  } else {
    const comPontos = n <= 24;
    const fins: { y: number; t: string }[] = [];
    dados.series.forEach((serie, k) => {
      const cor = CORES_DO_GRAFICO[k]!;
      // Sem valor, a linha interrompe (não inventa o ponto).
      let d = "";
      let caneta = false;
      serie.valores.forEach((v, i) => {
        if (v === null) {
          caneta = false;
          return;
        }
        d += `${caneta ? "L" : "M"}${r1(centro(i))},${r1(y(v))} `;
        caneta = true;
      });
      partes.push(`<path d="${d.trim()}" fill="none" stroke="${cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
      serie.valores.forEach((v, i) => {
        if (v === null) return;
        const ultimo = i === ultimoIndice(serie);
        if (comPontos || ultimo) partes.push(`<circle cx="${r1(centro(i))}" cy="${r1(y(v))}" r="4" fill="${cor}" stroke="${FUNDO}" stroke-width="2"/>`);
      });
      const u = ultimoIndice(serie);
      if (u >= 0) fins.push({ y: y(serie.valores[u]!), t: numeroDoGrafico(serie.valores[u]!) });
    });
    // O valor no fim de cada linha, se os fins não se encostam (senão, a legenda e a tabela contam).
    const ordenados = [...fins].sort((a, b) => a.y - b.y);
    const separados = ordenados.every((f, i) => i === 0 || f.y - ordenados[i - 1]!.y >= 15);
    if (separados) for (const f of fins) partes.push(texto(LARGURA - direita + 10, f.y + 4, f.t, `font-size="12" fill="${TINTA}"`));
  }
  return partes.join("");
}

const ultimoIndice = (s: SerieDoGrafico) => s.valores.reduce<number>((u, v, i) => (v === null ? u : i), -1);
const ultimoValor = (s: SerieDoGrafico) => {
  const i = ultimoIndice(s);
  return i >= 0 ? s.valores[i] : undefined;
};

/** Pizza: uma série; até 6 fatias (as menores viram "Outros"); a legenda traz o valor e a parte de cada uma. */
function pizza(dados: DadosDoGrafico): string {
  const serie = dados.series[0]!;
  let fatias = dados.rotulos.map((r, i) => ({ nome: r, valor: serie.valores[i] ?? 0 }));
  if (fatias.some((f) => f.valor < 0)) throw new Error("A pizza não tem fatia negativa: use um gráfico de barras.");
  fatias = fatias.filter((f) => f.valor > 0);
  if (!fatias.length) throw new Error("Todos os valores são zero: não há pizza para desenhar.");
  const max = LIMITES_DO_GRAFICO.pizza;
  if (fatias.length > max) {
    const maiores = [...fatias].sort((a, b) => b.valor - a.valor).slice(0, max - 1);
    const resto = fatias.filter((f) => !maiores.includes(f)).reduce((n, f) => n + f.valor, 0);
    fatias = [...fatias.filter((f) => maiores.includes(f)), { nome: "Outros", valor: resto }];
  }
  const total = fatias.reduce((n, f) => n + f.valor, 0);
  const cx = 300;
  const cy = 300;
  const raio = 190;
  const partes: string[] = [];
  let angulo = -Math.PI / 2;
  fatias.forEach((f, i) => {
    const parte = f.valor / total;
    const cor = CORES_DO_GRAFICO[i]!;
    if (parte >= 0.9999) {
      partes.push(`<circle cx="${cx}" cy="${cy}" r="${raio}" fill="${cor}"/>`);
    } else {
      const fim = angulo + parte * 2 * Math.PI;
      const [x0, y0] = [cx + raio * Math.cos(angulo), cy + raio * Math.sin(angulo)];
      const [x1, y1] = [cx + raio * Math.cos(fim), cy + raio * Math.sin(fim)];
      // A borda branca de 2px é o espaço entre as fatias.
      partes.push(
        `<path d="M${cx},${cy} L${r1(x0)},${r1(y0)} A${raio},${raio} 0 ${parte > 0.5 ? 1 : 0} 1 ${r1(x1)},${r1(y1)} Z" fill="${cor}" stroke="${FUNDO}" stroke-width="2" stroke-linejoin="round"/>`,
      );
      angulo = fim;
    }
  });
  // A legenda ao lado: o nome, o valor e a parte (o texto na cor do texto; a cor fica no quadrado).
  const x = 560;
  const yInicio = cy - (fatias.length * 44) / 2 + 16;
  fatias.forEach((f, i) => {
    const yy = yInicio + i * 44;
    const pct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 }).format(f.valor / total);
    partes.push(`<rect x="${x}" y="${yy - 11}" width="14" height="14" rx="3" fill="${CORES_DO_GRAFICO[i]}"/>`);
    partes.push(texto(x + 24, yy, cortar(f.nome, 34), `font-size="15" fill="${TINTA}"`));
    partes.push(texto(x + 24, yy + 18, `${numeroDoGrafico(f.valor)} · ${pct}`, `font-size="13" fill="${TINTA_2}"`));
  });
  return partes.join("");
}
