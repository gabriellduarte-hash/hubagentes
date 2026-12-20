/**
 * Consultar dados (etapa 6, arquitetura §8 e §12): a planilha ou o CSV vira um banco SQLite na
 * memória, e o agente pergunta com SQL. Só o resultado vai para o modelo, nunca o arquivo
 * inteiro ("evitar enviar documentos inteiros ao contexto do LLM").
 *
 * SQLite em memória (o do próprio Node) no lugar do DuckDB: nenhuma dependência nativa, e o SQL
 * que importa para análise (SUM, AVG, GROUP BY, janelas) está lá (D29).
 */
import { DatabaseSync } from "node:sqlite";
import { extname } from "node:path";
import { extrairTabelas, type Tabela, textoDoXlsx, leitorDaColuna } from "@hubagentes/nucleo";

const LIMITE_LINHAS = 200;

/** Nome que dá para usar em SQL sem aspas: minúsculas, sem acento, com sublinhado. */
function nomeSql(texto: string, usados: Set<string>, reserva: string): string {
  let base =
    texto
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || reserva;
  if (/^\d/.test(base)) base = `c_${base}`;
  let nome = base;
  for (let n = 2; usados.has(nome); n++) nome = `${base}_${n}`;
  usados.add(nome);
  return nome;
}

/** As tabelas do arquivo: abas da planilha, ou a tabela do CSV/Markdown, ou uma lista JSON. */
export function tabelasDoArquivo(nome: string, bytes: Uint8Array): Tabela[] {
  const ext = extname(nome).toLowerCase();
  if (ext === ".json") {
    const dados = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    const lista = Array.isArray(dados) ? dados : [];
    const objetos = lista.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
    const colunas = [...new Set(objetos.flatMap((o) => Object.keys(o)))];
    return colunas.length ? [{ titulo: "dados", colunas, linhas: objetos.map((o) => colunas.map((c) => (o[c] == null ? "" : String(o[c])))) }] : [];
  }
  const texto = ext === ".xlsx" ? textoDoXlsx(bytes, { virgula: true }) : new TextDecoder().decode(bytes).replace(/^\uFEFF/, "");
  return extrairTabelas(texto).tabelas;
}

export interface BancoDeDados {
  db: DatabaseSync;
  descricao: string;
}

/** Monta o banco na memória, com o tipo de cada coluna (número quando todos os valores são números). */
export function montarBanco(tabelas: Tabela[]): BancoDeDados {
  const db = new DatabaseSync(":memory:");
  const nomesTabela = new Set<string>();
  const partes: string[] = [];
  for (const [i, t] of tabelas.entries()) {
    const tabela = nomeSql(t.titulo ?? "", nomesTabela, tabelas.length === 1 ? "dados" : `tabela_${i + 1}`);
    const nomesColuna = new Set<string>();
    const colunas = t.colunas.map((c, j) => nomeSql(c, nomesColuna, `coluna_${j + 1}`));
    // D115: a coluna inteira diz se 12.345 é doze mil (no Brasil) ou doze e pouco (de um script).
    const leitores = colunas.map((_, j) => leitorDaColuna(t.linhas.map((l) => l[j] ?? "")));
    const numericas = colunas.map((_, j) => {
      const valores = t.linhas.map((l) => (l[j] ?? "").trim()).filter(Boolean);
      return valores.length > 0 && valores.every((v) => leitores[j]!.ler(v).tipo === "numero");
    });
    db.exec(`CREATE TABLE "${tabela}" (${colunas.map((c, j) => `"${c}" ${numericas[j] ? "REAL" : "TEXT"}`).join(", ")})`);
    const inserir = db.prepare(`INSERT INTO "${tabela}" VALUES (${colunas.map(() => "?").join(", ")})`);
    for (const linha of t.linhas) {
      inserir.run(
        ...colunas.map((_, j) => {
          const bruto = (linha[j] ?? "").trim();
          if (!bruto) return null;
          if (numericas[j]) {
            const v = leitores[j]!.ler(bruto);
            return v.tipo === "numero" ? v.numero : null;
          }
          return bruto;
        }),
      );
    }
    const exemplos = db.prepare(`SELECT * FROM "${tabela}" LIMIT 5`).all() as Record<string, unknown>[];
    partes.push(
      `Tabela "${tabela}"${t.titulo ? ` (aba ${t.titulo})` : ""}: ${t.linhas.length} linhas.\n` +
        `Colunas: ${colunas.map((c, j) => `${c} (${numericas[j] ? `número${leitores[j]!.ambigua ? ", lido como milhar: 12.345 vale 12345; confira" : ""}` : "texto"}${c !== t.colunas[j] ? `, era "${t.colunas[j]}"` : ""})`).join(", ")}.\n` +
        `Primeiras linhas:\n${tabelaMarkdown(exemplos)}`,
    );
  }
  return { db, descricao: partes.join("\n\n") };
}

function tabelaMarkdown(linhas: Record<string, unknown>[]): string {
  if (!linhas.length) return "(nenhuma linha)";
  const colunas = Object.keys(linhas[0]!);
  const celula = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(/\|/g, "/").replace(/\n/g, " "));
  return [`| ${colunas.join(" | ")} |`, `|${" --- |".repeat(colunas.length)}`, ...linhas.map((l) => `| ${colunas.map((c) => celula(l[c])).join(" | ")} |`)].join("\n");
}

/** Só leitura: SELECT ou WITH, uma consulta só. */
export function consultaSegura(sql: string): string {
  const limpa = sql.trim().replace(/;\s*$/, "");
  if (!/^(select|with)\b/i.test(limpa)) throw new Error("Só dá para consultar (SELECT ou WITH). Nada de mudar os dados.");
  if (limpa.includes(";")) throw new Error("Mande uma consulta por vez.");
  return limpa;
}

/** Sem sql: descreve as tabelas. Com sql: o resultado em Markdown (até 200 linhas). */
export function consultarDados(banco: BancoDeDados, sql?: string): string {
  if (!sql?.trim()) return `${banco.descricao}\n\nAgora consulte com sql (SELECT ...), usando esses nomes de tabela e coluna.`;
  let linhas: Record<string, unknown>[];
  try {
    linhas = banco.db.prepare(`SELECT * FROM (${consultaSegura(sql)}) LIMIT ${LIMITE_LINHAS + 1}`).all() as Record<string, unknown>[];
  } catch (erro) {
    const motivo = erro instanceof Error ? erro.message : String(erro);
    throw new Error(`A consulta falhou: ${motivo}. As tabelas são:\n${banco.descricao}`);
  }
  const cortado = linhas.length > LIMITE_LINHAS;
  return `${tabelaMarkdown(linhas.slice(0, LIMITE_LINHAS))}${cortado ? `\n\n(mostrando ${LIMITE_LINHAS} linhas; filtre ou agrupe para ver o resto)` : ""}`;
}

/**
 * Etapa 35: as linhas de uma consulta como dados (os gráficos): as colunas na ordem do SELECT e os
 * valores como vieram do banco. Até `limite` linhas (passou: erro, para agrupar).
 */
export function linhasDaConsulta(banco: BancoDeDados, sql: string, limite = 1000): { colunas: string[]; linhas: unknown[][] } {
  let objetos: Record<string, unknown>[];
  let colunas: string[];
  try {
    const consulta = banco.db.prepare(`SELECT * FROM (${consultaSegura(sql)}) LIMIT ${limite + 1}`);
    colunas = consulta.columns().map((c) => c.name);
    objetos = consulta.all() as Record<string, unknown>[];
  } catch (erro) {
    if (erro instanceof Error && /^(Só dá|Mande)/.test(erro.message)) throw erro;
    const motivo = erro instanceof Error ? erro.message : String(erro);
    throw new Error(`A consulta falhou: ${motivo}. As tabelas são:\n${banco.descricao}`);
  }
  if (objetos.length > limite) throw new Error(`A consulta trouxe mais de ${limite} linhas: agrupe (GROUP BY) ou filtre.`);
  return { colunas, linhas: objetos.map((o) => colunas.map((c) => o[c])) };
}

