/**
 * Gerador mínimo de documento .docx (abre no Word, LibreOffice, Google Docs) a partir de
 * texto em estilo Markdown: títulos (#, ##, ###), listas (-, *), **negrito**, tabelas (|).
 * Como o .xlsx, um .docx é um zip com XML dentro.
 */
import { strToU8, zipSync } from "fflate";

const xml = (s: string) =>
  s
    // biome-ignore lint/suspicious/noControlCharactersInRegex: é justamente para removê-los
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Trechos com **negrito** viram "runs" separados. */
function runs(texto: string): string {
  return texto
    .split(/(\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((parte) => {
      const negrito = /^\*\*[^*]+\*\*$/.test(parte);
      const t = negrito ? parte.slice(2, -2) : parte;
      return `<w:r>${negrito ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
    })
    .join("");
}

const paragrafo = (texto: string, estilo?: string, recuo = false) =>
  `<w:p>${estilo || recuo ? `<w:pPr>${estilo ? `<w:pStyle w:val="${estilo}"/>` : ""}${recuo ? '<w:ind w:left="360" w:hanging="360"/>' : ""}</w:pPr>` : ""}${runs(texto)}</w:p>`;

const celulasDaLinha = (linha: string) =>
  linha
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

function tabela(linhas: string[]): string {
  const dados = linhas.filter((l) => !/^\|?\s*:?-{2,}/.test(l.trim())).map(celulasDaLinha);
  const largura = Math.max(...dados.map((l) => l.length));
  const borda = (lado: string) => `<w:${lado} w:val="single" w:sz="4" w:space="0" w:color="BFC5CC"/>`;
  const linhasXml = dados
    .map(
      (l, i) =>
        `<w:tr>${Array.from({ length: largura }, (_, c) => {
          const texto = l[c] ?? "";
          return `<w:tc><w:p>${i === 0 ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${xml(texto)}</w:t></w:r>` : runs(texto)}</w:p></w:tc>`;
        }).join("")}</w:tr>`,
    )
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(borda).join("")}</w:tblBorders></w:tblPr>${linhasXml}</w:tbl><w:p/>`;
}

function corpo(texto: string): string {
  const linhas = texto.replace(/\r\n/g, "\n").split("\n");
  const partes: string[] = [];
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i]!;
    const t = linha.trim();
    if (t.startsWith("|")) {
      const bloco: string[] = [];
      while (i < linhas.length && linhas[i]!.trim().startsWith("|")) bloco.push(linhas[i++]!);
      i--;
      partes.push(tabela(bloco));
      continue;
    }
    let m: RegExpExecArray | null;
    // D87: o Word ainda não leva o gráfico (SVG): fica o nome dele e onde está o arquivo.
    if ((m = /^!\[([^\]]*)\]\(<?([^)>]+)>?\)$/.exec(t))) {
      const nome = m[1]!.trim() || "Gráfico";
      partes.push(`<w:p><w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">${xml(`[${nome}: ${m[2]!.trim()}]`)}</w:t></w:r></w:p>`);
    } else if ((m = /^(#{1,3})\s+(.*)$/.exec(t))) partes.push(paragrafo(m[2]!, `Titulo${m[1]!.length}`));
    else if ((m = /^[-*•]\s+(.*)$/.exec(t))) partes.push(paragrafo(`•\t${m[1]}`, undefined, true));
    else if (/^\d+[.)]\s+/.test(t)) partes.push(paragrafo(t, undefined, true));
    else if (t) partes.push(paragrafo(t));
  }
  return partes.join("");
}

const ESTILOS = [
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
  '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault>',
  '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>',
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>',
  ...[1, 2, 3].map(
    (n) =>
      `<w:style w:type="paragraph" w:styleId="Titulo${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${n === 1 ? 240 : 200}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${[36, 28, 24][n - 1]}"/></w:rPr></w:style>`,
  ),
  "</w:styles>",
].join("");

export function gerarDocx(texto: string): Uint8Array {
  const documento = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>',
    corpo(texto) || "<w:p/>",
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>',
    "</w:body></w:document>",
  ].join("");
  return zipSync(
    {
      "[Content_Types].xml": strToU8(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
      ),
      "_rels/.rels": strToU8(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      ),
      "word/_rels/document.xml.rels": strToU8(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      ),
      "word/document.xml": strToU8(documento),
      "word/styles.xml": strToU8(ESTILOS),
    },
    { level: 6 },
  );
}
