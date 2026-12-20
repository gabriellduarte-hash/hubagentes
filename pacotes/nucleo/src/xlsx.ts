/**
 * Gerador mínimo de planilha .xlsx (abre no Excel, LibreOffice, Google Planilhas).
 *
 * Um .xlsx é um zip com alguns XML dentro. Aqui escrevemos só o necessário: abas,
 * cabeçalho em negrito congelado com filtro, larguras de coluna e números de verdade.
 *
 * Valores brasileiros viram número (para somar e ordenar), com o formato certo:
 *   "R$ 1.840,00" → moeda · "1.234,5" → decimal · "12%" → percentual · "20/11/2026" → data
 * O que for ambíguo continua texto: melhor um texto que um número errado.
 */
import { strToU8, zipSync } from "fflate";

export interface Aba {
  nome: string;
  linhas: string[][];
  /** A primeira linha é cabeçalho (negrito, congelada, com filtro). */
  cabecalho?: boolean;
}

export type ValorCelula =
  | { tipo: "texto"; texto: string }
  | { tipo: "numero"; numero: number; estilo: "geral" | "moeda" | "decimal" | "percentual" | "data" };

const ESTILO = { padrao: 0, cabecalho: 1, moeda: 2, decimal: 3, percentual: 4, data: 5, geral: 0 } as const;

/** Dias desde 30/12/1899: é assim que planilhas guardam datas. */
function serialDeData(dia: number, mes: number, ano: number): number | undefined {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return undefined;
  return (d.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000;
}

export function valorDaCelula(bruto: string): ValorCelula {
  const t = bruto.trim().replace(/ /g, " ");
  let m: RegExpExecArray | null;

  if ((m = /^(-?)\s*R\$\s*(-?)\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(t))) {
    const sinal = m[1] || m[2] ? -1 : 1;
    return { tipo: "numero", estilo: "moeda", numero: sinal * Number(`${m[3]!.replaceAll(".", "")}.${m[4] ?? "0"}`) };
  }
  if (/^-?\d{1,3}(?:\.\d{3})+,\d+$/.test(t) || /^-?\d+,\d+$/.test(t)) {
    return { tipo: "numero", estilo: "decimal", numero: Number(t.replaceAll(".", "").replace(",", ".")) };
  }
  // Milhar com ponto e sem decimais ("1.840") é inteiro no Brasil.
  if (/^-?\d{1,3}(?:\.\d{3})+$/.test(t)) return { tipo: "numero", estilo: "geral", numero: Number(t.replaceAll(".", "")) };
  // Inteiro simples. Zero à esquerda (CEP, código) fica texto.
  if (/^-?(?:0|[1-9]\d{0,14})$/.test(t)) return { tipo: "numero", estilo: "geral", numero: Number(t) };
  if ((m = /^(-?\d+(?:,\d+)?)\s*%$/.exec(t))) {
    return { tipo: "numero", estilo: "percentual", numero: Number(m[1]!.replace(",", ".")) / 100 };
  }
  if ((m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t))) {
    const serial = serialDeData(Number(m[1]), Number(m[2]), Number(m[3]));
    if (serial !== undefined) return { tipo: "numero", estilo: "data", numero: serial };
  }
  return { tipo: "texto", texto: bruto.trim() };
}

/** "1234.56", "0.5", "1234.5678": ponto decimal sem dúvida (um milhar com ponto tem sempre 3 casas). */
const PONTO_DECIMAL = /^-?(?:\d+\.(?:\d{1,2}|\d{4,})|0\d*\.\d+|\d{4,}\.\d+)$/;
const SO_PONTO = /^-?\d+(?:\.\d+)?$/;
const AMERICANO = /^-?\d{1,3}(?:,\d{3})*(?:\.\d+)?$/;

/**
 * D115: como ler os números de uma coluna, olhando a coluna inteira. Um script grava 1234.56 (ponto
 * decimal); a pessoa, 1.234,56. Um valor sozinho como "12.345" não diz qual é: os vizinhos dizem.
 * `ambigua`: nenhum vizinho tira a dúvida (fica a leitura brasileira, milhar).
 */
export function leitorDaColuna(valores: readonly string[]): { ler: (bruto: string) => ValorCelula; ambigua: boolean } {
  const cheios = valores.map((v) => v.trim()).filter(Boolean);
  const ponto = cheios.some((v) => PONTO_DECIMAL.test(v)) && cheios.every((v) => SO_PONTO.test(v));
  const americano = !ponto && cheios.some((v) => /,\d{3}/.test(v) && /\.\d+$/.test(v)) && cheios.every((v) => AMERICANO.test(v) || SO_PONTO.test(v));
  if (ponto || americano) {
    return {
      ambigua: false,
      ler: (bruto) => {
        const t = bruto.trim();
        return t ? { tipo: "numero", estilo: "geral", numero: Number(t.replaceAll(",", "")) } : { tipo: "texto", texto: "" };
      },
    };
  }
  const milhares = cheios.filter((v) => /^-?\d{1,3}\.\d{3}$/.test(v));
  return { ler: valorDaCelula, ambigua: milhares.length > 0 && cheios.every((v) => /^-?\d{1,3}(?:\.\d{3})?$/.test(v)) };
}

/** Escapa texto para XML e tira caracteres que o XML não aceita. */
const xml = (s: string) =>
  s
    // biome-ignore lint/suspicious/noControlCharactersInRegex: é justamente para removê-los
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** 0 → A, 25 → Z, 26 → AA... */
function coluna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Nome de aba válido: até 31 caracteres, sem []:*?/\ e sem repetir. */
function nomesDeAba(abas: readonly Aba[]): string[] {
  const usados = new Set<string>();
  return abas.map((a, i) => {
    const base = (a.nome.replace(/[[\]:*?/\\]/g, " ").trim() || `Aba ${i + 1}`).slice(0, 31);
    let nome = base;
    for (let n = 2; usados.has(nome.toLowerCase()); n++) nome = `${base.slice(0, 28)} ${n}`;
    usados.add(nome.toLowerCase());
    return nome;
  });
}

function folha(aba: Aba): string {
  const largura = Math.max(1, ...aba.linhas.map((l) => l.length));
  const linhas = aba.linhas.map((l) => [...l, ...Array<string>(largura - l.length).fill("")]);
  const larguras = Array.from({ length: largura }, (_, c) =>
    Math.min(60, Math.max(8, ...linhas.map((l) => (l[c] ?? "").length + 2))),
  );
  const cab = aba.cabecalho === true && linhas.length > 0;
  const leitores = larguras.map((_, c) => leitorDaColuna(linhas.slice(cab ? 1 : 0).map((l) => l[c] ?? "")).ler);

  const dados = linhas
    .map((l, r) => {
      const celulas = l
        .map((bruto, c) => {
          const ref = `${coluna(c)}${r + 1}`;
          if (cab && r === 0) {
            return `<c r="${ref}" t="inlineStr" s="${ESTILO.cabecalho}"><is><t xml:space="preserve">${xml(bruto.trim())}</t></is></c>`;
          }
          const v = leitores[c]!(bruto);
          if (v.tipo === "texto") {
            return v.texto ? `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(v.texto)}</t></is></c>` : "";
          }
          return `<c r="${ref}" s="${ESTILO[v.estilo]}"><v>${v.numero}</v></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${celulas}</row>`;
    })
    .join("");

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<sheetViews><sheetView workbookViewId="0">${cab ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""}</sheetView></sheetViews>`,
    `<cols>${larguras.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`,
    `<sheetData>${dados}</sheetData>`,
    cab && linhas.length > 1 ? `<autoFilter ref="A1:${coluna(largura - 1)}${linhas.length}"/>` : "",
    "</worksheet>",
  ].join("");
}

const ESTILOS_XML = [
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
  '<numFmts count="3">',
  '<numFmt numFmtId="164" formatCode="&quot;R$ &quot;#,##0.00"/>',
  '<numFmt numFmtId="165" formatCode="#,##0.00"/>',
  '<numFmt numFmtId="166" formatCode="dd/mm/yyyy"/>',
  "</numFmts>",
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>',
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FFEEF0F3"/><bgColor indexed="64"/></patternFill></fill></fills>',
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
  '<cellXfs count="6">',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>',
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  "</cellXfs>",
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
  "</styleSheet>",
].join("");

export function gerarXlsx(abas: readonly Aba[]): Uint8Array {
  const lista = abas.length ? abas : [{ nome: "Dados", linhas: [] }];
  const nomes = nomesDeAba(lista);
  const filtros = lista
    .map((a, i) => {
      const largura = Math.max(1, ...a.linhas.map((l) => l.length));
      return a.cabecalho && a.linhas.length > 1
        ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(nomes[i]!.replace(/'/g, "''"))}'!$A$1:$${coluna(largura - 1)}$${a.linhas.length}</definedName>`
        : "";
    })
    .join("");

  const arquivos: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
        ...lista.map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        ),
        "</Types>",
      ].join(""),
    ),
    "_rels/.rels": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
    "xl/workbook.xml": strToU8(
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
        `<sheets>${nomes.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>`,
        filtros ? `<definedNames>${filtros}</definedNames>` : "",
        "</workbook>",
      ].join(""),
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
        ...lista.map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        ),
        `<Relationship Id="rId${lista.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
        "</Relationships>",
      ].join(""),
    ),
    "xl/styles.xml": strToU8(ESTILOS_XML),
  };
  lista.forEach((aba, i) => {
    arquivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(folha(aba));
  });
  return zipSync(arquivos, { level: 6 });
}
