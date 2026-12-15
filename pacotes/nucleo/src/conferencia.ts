/**
 * Etapa 39 (§5.5 do plano da v0.5): a conferência. O hub confere sozinho o que dá para medir; esta
 * parte confere **os números do texto com os dados**.
 *
 * Os números vêm dos dados, e não da IA: ler, calcular e desenhar são ferramentas do hub. Então
 * todo número que a IA escreve num texto sobre dados precisa estar nos dados (o material, as
 * entregas anteriores, o que as ferramentas devolveram) ou sair deles por uma conta simples:
 * - a soma, a média e a contagem de uma coluna;
 * - a diferença entre dois números;
 * - a variação ou a fatia em porcentagem entre dois números agregados.
 *
 * O resto volta para a IA corrigir.
 *
 * Os textos misturam o jeito brasileiro (1.840,50) e o americano (1,840.50, que sai das consultas):
 * quando um número pode ser lido dos dois jeitos, valem os dois. O que não é dado não conta: datas,
 * horas, anos, itens de lista, ordinais, números pequenos (até 10, que são contagens: "3 produtos"),
 * os de código, endereços e nomes de arquivo.
 */

export interface NumeroLido {
  /** Como aparece no texto ("R$ 1.840,50", "12%", "1,2 mil"). */
  texto: string;
  /** Os valores possíveis (um número ambíguo tem dois) e a unidade do último dígito escrito. */
  leituras: { valor: number; unidade: number }[];
  porcento: boolean;
  moeda: boolean;
}

const MULTIPLICADORES: Record<string, number> = {
  mil: 1e3,
  k: 1e3,
  mi: 1e6,
  milhao: 1e6,
  milhoes: 1e6,
  bi: 1e9,
  bilhao: 1e9,
  bilhoes: 1e9,
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** As leituras de "1.840,50", "1,840.50", "1.840" (mil oitocentos e quarenta ou 1,84), "12,5". */
function leiturasDe(token: string): { valor: number; unidade: number }[] {
  const seps = token.match(/[.,]/g) ?? [];
  const grupos = token.split(/[.,]/);
  const num = (inteiro: string, decimais = "") => ({ valor: Number(`${inteiro}.${decimais || "0"}`), unidade: decimais ? 10 ** -decimais.length : 1 });
  if (!seps.length) return [num(token)];
  const iguais = seps.every((s) => s === seps[0]);
  if (iguais && seps.length > 1) {
    // "1.234.567": só milhares (com grupos de três).
    return grupos.slice(1).every((g) => g.length === 3) ? [num(grupos.join(""))] : [];
  }
  if (iguais) {
    const [a = "", b = ""] = grupos;
    // "1.840" e "1,840": milhares ou decimal; "12,5" e "12.5": só decimal.
    return b.length === 3 && a.length <= 3 ? [num(a + b), num(a, b)] : [num(a, b)];
  }
  // Os dois: o último separador é o decimal, os outros são milhares.
  const decimais = grupos.at(-1)!;
  const inteiro = grupos.slice(0, -1);
  if (!inteiro.slice(1).every((g) => g.length === 3)) return [];
  const ultimo = seps.at(-1)!;
  if (seps.slice(0, -1).some((s) => s === ultimo)) return [];
  return [num(inteiro.join(""), decimais)];
}

/** Tira do texto o que não é número de dado: código, endereços, arquivos, datas, horas, listas. */
function limparParaConferir(texto: string): string {
  return (
    texto
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`[^`\n]*`/g, " ")
      .replace(/\]\([^)]*\)/g, "] ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\bhttps?:\/\/\S+/gi, " ")
      .replace(/[\w./\\~-]+\.(xlsx|xls|csv|pdf|docx?|md|txt|json|svg|png|jpe?g|html?|pptx?|zip)\b/gi, " ")
      // Tamanhos de arquivo ("Salvo: report.pdf (69 B)", "2,3 MB"): não são dados.
      .replace(/\b\d+(?:[.,]\d+)?\s?(?:[KMGT]i?B|kB|B|bytes?)\b/g, " ")
      // Datas e horas: 14/12, 14/12/2026, 2026-12-14, 08:00, 8h, 8h30.
      .replace(/\b\d{1,4}[-/]\d{1,2}(?:[-/]\d{1,4})?(?:T[\d:.]+Z?)?\b/g, " ")
      .replace(/\b\d{1,2}(?::\d{2}(?::\d{2})?|h\d{0,2})\b/gi, " ")
      // Itens de lista, ordinais, "#3", "Q1", "T2", "S49" (rótulos com letra colada ficam fora pela regra do número).
      .replace(/^\s*\d+[.)]\s/gm, " ")
      .replace(/\b\d+\s*[ºª°]/g, " ")
      .replace(/#\d+/g, " ")
  );
}

const NUMERO =
  /(?<![\p{L}\d_.,/])(R\$|US\$|€|\$)?\s?(\d+(?:[.,]\d+)*)(?:\s?(%|por\s+cento)|\s?(mil|milh(?:ão|ao|ões|oes)|mi|bi|bilh(?:ão|ao|ões|oes)|k)(?![\p{L}]))?(?![\p{L}\d_]|[.,]\d)/gu;

/** Os números de um texto, do jeito que a IA escreveu. `entrega`: tira o que não é dado. */
export function lerNumeros(texto: string, modo: "entrega" | "dados" = "entrega"): NumeroLido[] {
  const fonte = modo === "entrega" ? limparParaConferir(texto) : texto;
  const lidos: NumeroLido[] = [];
  for (const m of fonte.matchAll(NUMERO)) {
    const [inteiro, moedaBruta, token = "", porcentoBruto, sufixo] = m;
    let leituras = leiturasDe(token);
    if (!leituras.length) continue;
    const mult = sufixo ? (MULTIPLICADORES[semAcento(sufixo)] ?? 1) : 1;
    if (mult !== 1) leituras = leituras.map((l) => ({ valor: l.valor * mult, unidade: l.unidade * mult }));
    lidos.push({ texto: inteiro.trim(), leituras, porcento: !!porcentoBruto, moeda: !!moedaBruta });
  }
  return lidos;
}

/** O que não é um número de dado: ano, contagem pequena (sem %, sem moeda, sem "mil"). */
function ignorar(n: NumeroLido): boolean {
  if (n.porcento || n.moeda) return false;
  const simples = n.leituras.length === 1 && n.leituras[0]!.unidade === 1;
  if (!simples) return false;
  const v = n.leituras[0]!.valor;
  return v <= 10 || (Number.isInteger(v) && v >= 1900 && v <= 2100 && !/[.,]/.test(n.texto));
}

// ───────────────────────────── os dados ─────────────────────────────

export interface DadosDaConferencia {
  /** Todos os valores que aparecem nos dados (as leituras possíveis de cada um). */
  valores: number[];
  /** Os agregados (somas, médias, números das ferramentas): a base das contas entre dois números. */
  agregados: number[];
}

/** As tabelas de um texto (Markdown com | ou CSV com ; ou tabulação): as colunas de números. */
function colunasDasTabelas(texto: string): number[][] {
  const colunas: number[][] = [];
  const blocos: string[][] = [];
  let atual: string[] = [];
  for (const linha of texto.split(/\r?\n/)) {
    const separada = linha.includes("|") ? linha.replace(/^\s*\||\|\s*$/g, "").split("|") : linha.includes(";") ? linha.split(";") : linha.includes("\t") ? linha.split("\t") : undefined;
    if (separada && separada.length >= 2) atual.push(linha);
    else if (atual.length) {
      blocos.push(atual);
      atual = [];
    }
  }
  if (atual.length) blocos.push(atual);
  for (const bloco of blocos) {
    const linhas = bloco
      .filter((l) => !/^\s*\|?\s*:?-{2,}/.test(l))
      .map((l) => (l.includes("|") ? l.replace(/^\s*\||\|\s*$/g, "").split("|") : l.includes(";") ? l.split(";") : l.split("\t")).map((c) => c.trim()));
    const largura = Math.max(...linhas.map((l) => l.length));
    for (let c = 0; c < largura; c++) {
      const valores = linhas.flatMap((l) => {
        const celula = (l[c] ?? "").replace(/^(R\$|US\$|€|\$)\s?/, "").replace(/\s?%$/, "");
        if (!/^-?\d+(?:[.,]\d+)*$/.test(celula)) return [];
        // Numa coluna, a leitura de milhares vale quando há separador de milhar ("1.840"); senão a primeira.
        const l0 = leiturasDe(celula.replace(/^-/, ""));
        const v = l0[0]?.valor;
        return v === undefined ? [] : [celula.startsWith("-") ? -v : v];
      });
      if (valores.length >= 2) colunas.push(valores);
    }
  }
  return colunas;
}

/** Junta os dados de uma etapa (os textos e os números que as ferramentas devolveram). */
export function dadosDaConferencia(textos: readonly string[], numerosDasFerramentas: readonly number[] = []): DadosDaConferencia {
  const valores = new Set<number>();
  const agregados = new Set<number>();
  for (const t of textos) {
    for (const n of lerNumeros(t, "dados")) for (const l of n.leituras) valores.add(l.valor);
    for (const coluna of colunasDasTabelas(t)) {
      const soma = coluna.reduce((a, b) => a + b, 0);
      agregados.add(soma);
      agregados.add(soma / coluna.length);
      valores.add(soma);
      valores.add(soma / coluna.length);
      valores.add(coluna.length);
    }
  }
  for (const v of numerosDasFerramentas) {
    valores.add(v);
    agregados.add(v);
  }
  return { valores: [...valores], agregados: [...agregados] };
}

/** Quantos números dos dados contam (sem anos e contagens pequenas): sem eles, não há o que conferir. */
export function numerosQueContam(dados: DadosDaConferencia): number {
  return dados.valores.filter((v) => Math.abs(v) > 10 && !(Number.isInteger(v) && v >= 1900 && v <= 2100)).length;
}

const perto = (a: number, b: number, tolerancia: number) => Math.abs(a - b) <= tolerancia + Math.abs(b) * 1e-9;

/** O número está nos dados, ou sai deles por uma conta simples? */
function explicado(n: NumeroLido, dados: DadosDaConferencia): boolean {
  const alvos = n.leituras.flatMap((l) => (n.porcento ? [l, { valor: l.valor / 100, unidade: l.unidade / 100 }] : [l]));
  for (const a of alvos) {
    // Com sinal ou sem (a queda de -3% escrita como "caiu 3%").
    if (dados.valores.some((v) => perto(Math.abs(a.valor), Math.abs(v), a.unidade))) return true;
  }
  // As contas entre dois números: os agregados e, com poucos dados, os próprios valores (no
  // máximo 80, para a conta não explicar qualquer número).
  const significativos = dados.valores.filter((v) => Math.abs(v) > 10);
  const base = [...new Set([...dados.agregados, ...(significativos.length <= 60 ? significativos : [])])].filter((v) => v !== 0).slice(0, 80);
  for (const l of n.leituras) {
    const tolerancia = l.unidade / 2 + 1e-9;
    for (const a of base) {
      for (const b of base) {
        if (a === b) continue;
        if (n.porcento) {
          if (perto(Math.abs(((a - b) / b) * 100), l.valor, tolerancia) || perto((a / b) * 100, l.valor, tolerancia)) return true;
        } else if (perto(Math.abs(a - b), l.valor, l.unidade)) return true;
      }
    }
  }
  return false;
}

/**
 * Os números da entrega que não estão nos dados nem saem deles (um de cada, na ordem do texto).
 * Sem dados que contem (menos de 3 números), não confere: não há com o que comparar.
 */
export function numerosForaDosDados(entrega: string, dados: DadosDaConferencia): string[] {
  if (numerosQueContam(dados) < 3) return [];
  const fora: string[] = [];
  for (const n of lerNumeros(entrega, "entrega")) {
    if (ignorar(n) || explicado(n, dados) || fora.includes(n.texto)) continue;
    fora.push(n.texto);
  }
  return fora;
}

/** Os números que vale guardar do resultado de uma ferramenta (para a conferência depois). */
export function numerosParaGuardar(texto: string, limite = 400): number[] {
  const vistos = new Set<number>();
  for (const n of lerNumeros(texto, "dados")) {
    for (const l of n.leituras) {
      if (vistos.size >= limite) break;
      vistos.add(l.valor);
    }
  }
  // As somas e médias das colunas também: "o total" pode vir de uma tabela devolvida.
  for (const coluna of colunasDasTabelas(texto)) {
    if (vistos.size >= limite) break;
    const soma = coluna.reduce((a, b) => a + b, 0);
    vistos.add(soma);
    vistos.add(soma / coluna.length);
  }
  return [...vistos];
}

/** O ajuste que volta para a IA quando há números fora dos dados. */
export function ajusteDosNumeros(fora: readonly string[]): string {
  const lista = fora.slice(0, 8).join(", ") + (fora.length > 8 ? ` e mais ${fora.length - 8}` : "");
  return [
    `Conferência do hub: ${fora.length === 1 ? "este número do seu texto não está" : "estes números do seu texto não estão"} nos dados nem nas contas feitas com eles: ${lista}.`,
    "Refaça a entrega usando só números que vêm dos dados. Para calcular (totais, médias, variações), use as ferramentas do hub (consultar_dados, fazer_grafico) quando houver; se um número não puder ser conferido, tire-o do texto.",
  ].join("\n");
}

/** Etapa 39: um critério de pronto que o hub mediu e não passou (o arquivo não abre, os testes falham…). */
export interface ProblemaDaConferencia {
  /** Uma linha curta, para a conversa. */
  texto: string;
  /** O que a IA precisa saber para corrigir. */
  detalhe?: string | undefined;
}

/** Etapa 39: o ajuste para a IA com tudo o que a conferência achou, os números e os critérios. */
export function ajusteDaConferencia(fora: readonly string[], problemas: readonly ProblemaDaConferencia[]): string {
  const partes = fora.length ? [ajusteDosNumeros(fora)] : [];
  if (problemas.length) {
    partes.push(
      ["Conferência do hub nos critérios de pronto:", ...problemas.map((p) => `- ${p.detalhe ?? p.texto}`), "Corrija e entregue de novo."].join("\n"),
    );
  }
  return partes.join("\n\n");
}

/** Etapa 39: os problemas que o servidor mandou na entrega (o que não for texto fica de fora). */
export function problemasDaConferencia(valor: unknown): ProblemaDaConferencia[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((p) =>
    p && typeof p === "object" && typeof (p as { texto?: unknown }).texto === "string" && (p as { texto: string }).texto.trim()
      ? [{ texto: (p as { texto: string }).texto.trim().slice(0, 300), ...(typeof (p as { detalhe?: unknown }).detalhe === "string" ? { detalhe: ((p as { detalhe: string }).detalhe).slice(0, 4000) } : {}) }]
      : [],
  );
}
