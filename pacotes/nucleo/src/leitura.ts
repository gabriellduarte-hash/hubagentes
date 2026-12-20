/**
 * Arquivos como material (D18): o texto de um documento que a pessoa anexa ou solta na
 * conversa. Tudo é lido no próprio aparelho; nada é enviado para fora para converter.
 *
 * Word (.docx) e Excel (.xlsx) são ZIP com XML dentro: abrimos com o fflate (o mesmo que
 * gera esses arquivos) e tiramos o texto. PDF fica com o painel (pdf.js), que roda no
 * navegador; aqui ele volta como "não suportado".
 */
import { strFromU8, unzipSync } from "fflate";

export interface Leitura {
  /** O texto do arquivo, pronto para virar material. */
  texto: string;
  /** Algo que a pessoa deve saber (cortado por tamanho, planilha sem dados...). */
  aviso?: string;
}

/** Acima disso o texto é cortado: material gigante estoura o limite das IAs gratuitas. */
export const LIMITE_DE_TEXTO = 120_000;

const ENTIDADES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  middot: "·",
  ordm: "º",
  ordf: "ª",
  deg: "°",
  copy: "©",
  reg: "®",
  euro: "€",
};
/** Acentos em entidades de páginas antigas (&atilde;, &Eacute;, &ccedil;), mantendo maiúsculas. */
const ACENTOS: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303", cedil: "\u0327", uml: "\u0308" };

function decodificar(xml: string): string {
  return xml.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteiro, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(n) ? String.fromCodePoint(n) : inteiro;
    }
    const acento = /^([a-z])(acute|grave|circ|tilde|cedil|uml)$/i.exec(e);
    if (acento) return `${acento[1]}${ACENTOS[acento[2]!.toLowerCase()]}`.normalize("NFC");
    return ENTIDADES[e] ?? ENTIDADES[e.toLowerCase()] ?? inteiro;
  });
}

function extensao(nome: string): string {
  const i = nome.lastIndexOf(".");
  return i >= 0 ? nome.slice(i + 1).toLowerCase() : "";
}

/** O texto de um trecho de XML do Word: textos, tabulações e quebras de linha. */
function textoDoTrecho(xml: string): string {
  let texto = "";
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g)) {
    if (m[1] !== undefined) texto += decodificar(m[1]);
    else texto += m[0] === "<w:tab/>" ? "\t" : "\n";
  }
  return texto;
}

/** Word: um parágrafo por linha; tabelas viram linhas com " | " entre as células. */
export function textoDoDocx(bytes: Uint8Array): string {
  const arquivos = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
  const xml = arquivos["word/document.xml"];
  if (!xml) throw new Error("Este .docx não tem o conteúdo do documento.");
  const corpo = strFromU8(xml);
  const linhas: string[] = [];
  // Tabelas e parágrafos soltos, na ordem em que aparecem.
  for (const bloco of corpo.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const trecho = bloco[0];
    if (trecho.startsWith("<w:tbl>")) {
      for (const linha of trecho.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)) {
        const celulas = [...linha[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => textoDoTrecho(c[0]).trim());
        linhas.push(`| ${celulas.join(" | ")} |`);
      }
      linhas.push("");
    } else {
      linhas.push(textoDoTrecho(trecho));
    }
  }
  return linhas.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Índice de coluna a partir da referência da célula ("C7" → 2). */
function coluna(ref: string): number {
  let n = 0;
  for (const c of ref.replace(/\d+$/, "")) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/** Os estilos da planilha que mostram uma data (pelo formato do número). */
function estilosDeData(xml: string): Set<number> {
  const formatos = new Map([...xml.matchAll(/<numFmt\b([^>]*)>/g)].map((m) => [Number(/\bnumFmtId="(\d+)"/.exec(m[1]!)?.[1]), decodificar(/\bformatCode="([^"]*)"/.exec(m[1]!)?.[1] ?? "")]));
  const deData = (id: number) => {
    if ((id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 31) || (id >= 50 && id <= 58)) return true;
    // Sem os textos entre aspas, as cores e a moeda entre colchetes: sobram as letras do formato.
    return /[dy]/i.test((formatos.get(id) ?? "").replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ""));
  };
  const usados = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? "";
  return new Set([...usados.matchAll(/<xf\b([^>]*)>/g)].flatMap((m, i) => (deData(Number(/\bnumFmtId="(\d+)"/.exec(m[1]!)?.[1] ?? 0)) ? [i] : [])));
}

/** O dia da planilha (dias desde 30/12/1899) como 2026-12-19, com a hora se houver. */
function dataDaPlanilha(serial: number): string {
  const iso = new Date(Math.round((Date.UTC(1899, 11, 30) / 86_400_000 + serial) * 86_400) * 1000).toISOString();
  return Number.isInteger(serial) ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

/**
 * Excel: cada aba vira uma tabela em Markdown (o formato que os agentes já entendem). D115: datas
 * saem como 2026-12-19 (antes, o número de dias). `virgula`: os números saem com vírgula decimal,
 * para ninguém ler 12.345 (doze e pouco) como doze mil.
 */
export function textoDoXlsx(bytes: Uint8Array, opcoes: { virgula?: boolean } = {}): string {
  const arquivos = unzipSync(bytes, { filter: (f) => f.name.startsWith("xl/") });
  const ler = (nome: string) => (arquivos[nome] ? strFromU8(arquivos[nome]!) : "");
  const compartilhados = [...ler("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((si) =>
    decodificar([...si[1]!.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((t) => t[1]).join("")),
  );
  const nomesDasAbas = [...ler("xl/workbook.xml").matchAll(/<sheet\b[^>]*\bname="([^"]*)"[^>]*\br:id="([^"]*)"/g)];
  const alvos = new Map(
    [...ler("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*\bId="([^"]*)"[^>]*\bTarget="([^"]*)"/g)].map((r) => [
      r[1]!,
      `xl/${r[2]!.replace(/^\/?xl\//, "")}`,
    ]),
  );
  const datas = estilosDeData(ler("xl/styles.xml"));
  const numero = (v: string, estilo: number) => {
    const n = Number(v);
    if (!v.trim() || !Number.isFinite(n)) return v;
    if (datas.has(estilo) && n > 0 && n < 2_958_466) return dataDaPlanilha(n);
    const t = /e/i.test(v) ? n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 15 }) : v;
    return opcoes.virgula ? t.replace(".", ",") : t;
  };
  const partes: string[] = [];
  for (const [, nome, id] of nomesDasAbas) {
    const xml = ler(alvos.get(id!) ?? "");
    const linhas: string[][] = [];
    for (const linha of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const valores: string[] = [];
      for (const c of linha[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1] ?? "";
        const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
        const tipo = /\bt="([^"]+)"/.exec(attrs)?.[1];
        const dentro = c[2] ?? "";
        const v = /<v>([^<]*)<\/v>/.exec(dentro)?.[1];
        const inline = [...dentro.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((t) => t[1]).join("");
        const valor =
          tipo === "s"
            ? (compartilhados[Number(v)] ?? "")
            : tipo === "inlineStr"
              ? decodificar(inline)
              : !tipo || tipo === "n"
                ? numero(v ?? "", Number(/\bs="(\d+)"/.exec(attrs)?.[1] ?? 0))
                : decodificar(v ?? "");
        valores[ref ? coluna(ref) : valores.length] = valor;
      }
      if (valores.some((x) => x?.trim())) linhas.push(Array.from(valores, (x) => (x ?? "").replace(/\|/g, "/")));
    }
    if (!linhas.length) continue;
    const largura = Math.max(...linhas.map((l) => l.length));
    const tabela = linhas.map((l) => `| ${Array.from({ length: largura }, (_, i) => l[i] ?? "").join(" | ")} |`);
    tabela.splice(1, 0, `|${" --- |".repeat(largura)}`);
    partes.push(`### ${decodificar(nome!)}\n${tabela.join("\n")}`);
  }
  return partes.join("\n\n");
}

/** E-mail .eml: o cabeçalho que importa (de, para, assunto) e a parte de texto. */
function textoDoEml(eml: string): string {
  const [cabeca = "", ...resto] = eml.split(/\r?\n\r?\n/);
  const campo = (nome: string) => new RegExp(`^${nome}:\\s*(.*)$`, "im").exec(cabeca)?.[1]?.trim();
  const corpo = resto.join("\n\n");
  // Se for multipart, fica com a primeira parte de texto simples.
  const texto = /Content-Type:\s*text\/plain[\s\S]*?\r?\n\r?\n([\s\S]*?)(?:\r?\n--|$)/i.exec(corpo)?.[1] ?? corpo;
  return [
    campo("From") && `De: ${campo("From")}`,
    campo("To") && `Para: ${campo("To")}`,
    campo("Subject") && `Assunto: ${campo("Subject")}`,
    "",
    texto.trim(),
  ]
    .filter((l): l is string => typeof l === "string")
    .join("\n");
}

/** HTML: só o texto, com quebras nos blocos. */
export function textoDoHtml(html: string): string {
  return decodificar(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const TEXTO_PURO = new Set(["txt", "md", "markdown", "csv", "tsv", "json", "log", "xml", "yaml", "yml"]);

/** Tipos que o núcleo lê sozinho (PDF fica com o painel). */
export const EXTENSOES_LIDAS = ["docx", "xlsx", "eml", "html", "htm", ...TEXTO_PURO] as const;

/**
 * O texto de um arquivo. Lança um erro amigável para tipos que não dá para ler aqui
 * (PDF, imagens, .doc antigo...). Corta textos enormes, com aviso.
 */
export function lerArquivo(nome: string, bytes: Uint8Array): Leitura {
  const ext = extensao(nome);
  let texto: string;
  if (ext === "docx") texto = textoDoDocx(bytes);
  else if (ext === "xlsx") texto = textoDoXlsx(bytes);
  else if (ext === "eml") texto = textoDoEml(strFromU8(bytes));
  else if (ext === "html" || ext === "htm") texto = textoDoHtml(strFromU8(bytes));
  else if (TEXTO_PURO.has(ext)) texto = strFromU8(bytes).replace(/^﻿/, "");
  else if (ext === "doc" || ext === "xls") {
    throw new Error(`"${nome}" está no formato antigo do Office. Salve como .${ext}x e anexe de novo.`);
  } else {
    throw new Error(`Ainda não dá para ler arquivos .${ext || "sem extensão"}. Use Word, Excel, PDF, texto ou CSV.`);
  }
  if (!texto.trim()) return { texto: "", aviso: `"${nome}" não tem texto que dê para ler.` };
  if (texto.length > LIMITE_DE_TEXTO) {
    return {
      texto: texto.slice(0, LIMITE_DE_TEXTO),
      aviso: `"${nome}" é grande: entraram os primeiros ${LIMITE_DE_TEXTO.toLocaleString("pt-BR")} caracteres.`,
    };
  }
  return { texto };
}
