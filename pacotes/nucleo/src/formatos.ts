/**
 * Formatos de saída: o que pedir ao agente e como transformar a entrega em arquivo.
 *
 *   planilha  → o agente entrega uma tabela; vira .xlsx (e .csv)
 *   documento → o agente entrega texto com títulos; vira .docx (e .md)
 *   email     → o agente entrega Para/Assunto/corpo; vira .eml (abre como rascunho)
 *   texto     → livre; vira .txt
 *
 * A leitura é tolerante: aceita tabela em Markdown ou CSV (com ; , ou tabulação), porque
 * cada IA escreve um pouco diferente. O que não for tabela vira "Observações".
 */
import { strToU8 } from "fflate";
import { gerarDocx } from "./docx";
import { markdownParaHtml, markdownParaTexto, tituloDoMarkdown } from "./markdown";
import { type Aba, gerarXlsx } from "./xlsx";

export type Formato = "texto" | "email" | "planilha" | "documento";

/** Vai no pedido da etapa cujo resultado chega a uma saída desse formato. */
export const INSTRUCAO_DE_FORMATO: Record<Formato, string | null> = {
  planilha:
    "Esta entrega vira uma planilha. Entregue só uma tabela em Markdown: a primeira linha com os nomes das colunas e uma linha por item. Valores em dinheiro como R$ 1.234,56 e datas como dd/mm/aaaa. Observações vão numa coluna própria, não fora da tabela.",
  documento:
    "Esta entrega vira um documento. Use um título com # na primeira linha, seções com ##, listas com - e destaque com **negrito**.",
  email:
    "Esta entrega vira e-mail(s). Para cada e-mail, escreva uma linha \"Para: ...\", uma linha \"Assunto: ...\", uma linha em branco e o corpo. Separe um e-mail do outro com uma linha contendo só ---.",
  texto: null,
};

export interface Tabela {
  titulo?: string | undefined;
  colunas: string[];
  linhas: string[][];
}

const limparCelula = (c: string) =>
  c
    .trim()
    .replace(/^\*\*(.*)\*\*$/, "$1")
    .replace(/^`(.*)`$/, "$1")
    .trim();

/** Divide uma linha delimitada respeitando aspas ("a;b" fica numa célula só). */
function dividir(linha: string, delimitador: string): string[] {
  const celulas: string[] = [];
  let atual = "";
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i]!;
    if (ch === '"') {
      if (aspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else aspas = !aspas;
    } else if (ch === delimitador && !aspas) {
      celulas.push(atual);
      atual = "";
    } else atual += ch;
  }
  celulas.push(atual);
  return celulas.map(limparCelula);
}

function tabelaMarkdown(linhas: string[]): { tabela?: Tabela; notas: string[] } {
  const ehTabela = (l: string) => l.trim().startsWith("|");
  const inicio = linhas.findIndex(ehTabela);
  if (inicio < 0) return { notas: linhas };
  let fim = inicio;
  while (fim < linhas.length && ehTabela(linhas[fim]!)) fim++;
  const linhasTabela = linhas
    .slice(inicio, fim)
    .filter((l) => !/^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-*:?\s*\|?$/.test(l.trim()))
    .map((l) =>
      l
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map(limparCelula),
    );
  const [colunas = [], ...corpo] = linhasTabela;
  return { tabela: { colunas, linhas: corpo }, notas: [...linhas.slice(0, inicio), ...linhas.slice(fim)] };
}

function tabelaDelimitada(linhas: string[]): { tabela?: Tabela; notas: string[] } {
  let melhor: { delimitador: string; consistentes: number[]; colunas: number } | undefined;
  for (const delimitador of [";", "\t", ","]) {
    const contagens = linhas.map((l) => (l.trim() ? dividir(l, delimitador).length : 0));
    const frequencia = new Map<number, number>();
    for (const n of contagens) if (n >= 2) frequencia.set(n, (frequencia.get(n) ?? 0) + 1);
    const [colunas, vezes] = [...frequencia.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [0, 0];
    if (vezes < 2) continue;
    const consistentes = contagens.flatMap((n, i) => (n === colunas ? [i] : []));
    if (!melhor || consistentes.length > melhor.consistentes.length) melhor = { delimitador, consistentes, colunas };
  }
  if (!melhor) return { notas: linhas };
  const usadas = new Set(melhor.consistentes);
  const [colunas = [], ...corpo] = melhor.consistentes.map((i) => dividir(linhas[i]!, melhor.delimitador));
  return { tabela: { colunas, linhas: corpo }, notas: linhas.filter((_, i) => !usadas.has(i)) };
}

/**
 * Acha as tabelas de uma entrega. Uma saída que junta vários agentes vem com
 * "### Nome do agente" antes de cada parte: cada parte vira uma tabela com esse título.
 */
export function extrairTabelas(texto: string): { tabelas: Tabela[]; notas: string[] } {
  const partes: { titulo?: string; linhas: string[] }[] = [{ linhas: [] }];
  for (const linha of texto.replace(/\r\n/g, "\n").split("\n")) {
    const titulo = /^###\s+(.+)$/.exec(linha.trim());
    if (titulo) partes.push({ titulo: titulo[1]!.trim(), linhas: [] });
    else partes.at(-1)!.linhas.push(linha);
  }
  const tabelas: Tabela[] = [];
  const notas: string[] = [];
  for (const parte of partes) {
    if (!parte.linhas.some((l) => l.trim())) continue;
    const md = tabelaMarkdown(parte.linhas);
    const r = md.tabela ? md : tabelaDelimitada(parte.linhas);
    if (r.tabela?.colunas.length) tabelas.push({ ...r.tabela, titulo: parte.titulo });
    notas.push(...r.notas.map((n) => n.trim()).filter(Boolean));
  }
  return { tabelas, notas };
}

export interface Email {
  para: string;
  assunto: string;
  /** Texto puro (sem marcação). */
  corpo: string;
  /** A mesma mensagem com formatação (negrito, listas), quando houver. */
  html?: string | undefined;
}

/** Lê e-mails no formato "Para: / Assunto: / corpo", separados por "---". */
export function extrairEmails(texto: string): Email[] {
  return texto
    .replace(/\r\n/g, "\n")
    .split(/\n\s*-{3,}\s*\n/)
    .map((bloco) => {
      const linhas = bloco.trim().split("\n");
      let para = "";
      let assunto = "";
      let i = 0;
      for (; i < linhas.length; i++) {
        const m = /^\s*\**\s*(para|to|assunto|subject)\s*\**\s*:\s*\**\s*(.*?)\s*\**\s*$/i.exec(linhas[i]!);
        if (!m) break;
        if (/^(para|to)$/i.test(m[1]!)) para = m[2]!;
        else assunto = m[2]!;
      }
      return { para, assunto, corpo: linhas.slice(i).join("\n").trim() };
    })
    .filter((e) => e.assunto && e.corpo);
}

export interface Arquivo {
  nome: string;
  tipo: string;
  dados: Uint8Array;
}

/** Nome de arquivo seguro em qualquer sistema, mantendo acentos. */
export function nomeDeArquivo(rotulo: string): string {
  return (
    rotulo
      // biome-ignore lint/suspicious/noControlCharactersInRegex: caracteres de controle não podem ir no nome
      .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "resultado"
  );
}

/** CSV com ; e marca UTF-8: é o que o Excel brasileiro abre direto, com acentos. */
export function gerarCsv(linhas: readonly string[][]): Uint8Array {
  const celula = (c: string) => (/[;"\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return strToU8(`﻿${linhas.map((l) => l.map(celula).join(";")).join("\r\n")}\r\n`);
}

function base64(bytes: Uint8Array): string {
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario);
}

/** E-mail .eml marcado como rascunho (o Outlook abre pronto para enviar). */
export function gerarEml(email: Email): Uint8Array {
  const cabecalhos = [
    ...(email.para ? [`To: ${email.para}`] : []),
    `Subject: =?UTF-8?B?${base64(strToU8(email.assunto))}?=`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "X-Unsent: 1",
  ];
  return strToU8(`${cabecalhos.join("\r\n")}\r\n\r\n${email.corpo.replace(/\r?\n/g, "\r\n")}\r\n`);
}

const TIPO = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv;charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown;charset=utf-8",
  eml: "message/rfc822",
  txt: "text/plain;charset=utf-8",
};

/** Nome de anexo nos dois jeitos: ASCII simples e o completo em UTF-8 (RFC 2231). */
function nomeDoAnexo(nome: string): string {
  const ascii = nome.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "") || "arquivo";
  return `filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}

const linhas76 = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n");

/**
 * E-mail .eml com arquivos anexados, marcado como rascunho: abrir o arquivo no Outlook,
 * Thunderbird ou Apple Mail mostra o e-mail pronto, com o anexo, para revisar e enviar.
 */
export function gerarEmlComAnexos(email: Email, anexos: readonly Arquivo[]): Uint8Array {
  if (!anexos.length) return gerarEml(email);
  const fronteira = "----hubagentes-anexos-7f3a";
  const partes = [
    [
      `--${fronteira}`,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      email.corpo.replace(/\r?\n/g, "\r\n"),
    ].join("\r\n"),
    ...anexos.map((a) =>
      [
        `--${fronteira}`,
        `Content-Type: ${a.tipo.split(";")[0]}`,
        `Content-Disposition: attachment; ${nomeDoAnexo(a.nome)}`,
        "Content-Transfer-Encoding: base64",
        "",
        linhas76(base64(a.dados)),
      ].join("\r\n"),
    ),
  ];
  const cabecalhos = [
    ...(email.para ? [`To: ${email.para}`] : []),
    `Subject: =?UTF-8?B?${base64(strToU8(email.assunto))}?=`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${fronteira}"`,
    "X-Unsent: 1",
  ];
  return strToU8(`${cabecalhos.join("\r\n")}\r\n\r\n${partes.join("\r\n")}\r\n--${fronteira}--\r\n`);
}

/**
 * O resultado de uma saída pronto para mandar por e-mail: assunto, texto do corpo e o
 * arquivo principal anexado (Word para documento, Excel para planilha). Texto curto vai no
 * corpo. Saída que já é e-mail não entra (ela já são os e-mails).
 */
export function emailDaSaida(
  saida: { rotulo: string; formato: Formato; conteudo: string; enviar_para?: string | undefined },
  tarefa: string,
  para = saida.enviar_para ?? "",
  /** O pedido da pessoa: o assunto vem dele quando o resultado não tem título (D44). */
  pedido?: string,
  /** D53: o anexo pronto, no lugar do gerado aqui (o PDF que o app imprime). */
  opcoes: { anexo?: Arquivo | undefined } = {},
): { email: Email; anexos: Arquivo[]; arquivo: Arquivo } | undefined {
  if (saida.formato === "email") return undefined;
  // D44: "planilha" sem nenhuma tabela (uma mensagem, um erro) vai como texto, sem anexo inventado.
  if (saida.formato === "planilha" && !extrairTabelas(saida.conteudo).tabelas.length) {
    return emailDaSaida({ ...saida, formato: "texto" }, tarefa, para, pedido, opcoes);
  }
  const anexos = opcoes.anexo ? [opcoes.anexo] : saida.formato === "texto" ? [] : arquivosDaSaida(saida).slice(0, 1);
  const assunto = assuntoDaSaida(saida, pedido);
  // D36: o e-mail é só o resultado, formatado; nada sobre a tarefa, o fluxo ou os agentes.
  // D53: com anexo, uma mensagem de verdade (o que segue e um trecho), não só "Segue em anexo: x".
  const email: Email = anexos.length
    ? mensagemDoAnexo(para, assunto, anexos[0]!.nome, saida.formato === "planilha" ? "a planilha" : "o documento", saida.conteudo)
    : { para, assunto, corpo: markdownParaTexto(saida.conteudo), html: markdownParaHtml(saida.conteudo) };
  return {
    email,
    anexos,
    arquivo: { nome: `${nomeDeArquivo(saida.rotulo)} - e-mail.eml`, tipo: TIPO.eml, dados: gerarEmlComAnexos(email, anexos) },
  };
}

/** D53: o assunto do e-mail de um resultado: o título dele ou, sem título, o pedido (D44). */
export const assuntoDaSaida = (saida: { rotulo: string; conteudo: string }, pedido?: string) =>
  tituloDoMarkdown(saida.conteudo) ?? (pedido ? assuntoDoPedido(pedido) : undefined) ?? saida.rotulo;

/** O primeiro parágrafo de texto do resultado (sem título, tabela, lista de código ou citação). */
export function trechoDoConteudo(md: string, limite = 320): string | undefined {
  const blocos = md.split(/\n\s*\n/).map((b) => b.trim());
  const texto = blocos.find((b) => b && !/^(#|\||```|>|-{3,}|\*{3,}|PRECISA DE AJUSTE)/i.test(b));
  if (!texto) return undefined;
  const limpo = markdownParaTexto(texto).replace(/\s+/g, " ").trim();
  if (!limpo) return undefined;
  return limpo.length > limite ? `${limpo.slice(0, limite).replace(/\s+\S*$/, "")}…` : limpo;
}

/**
 * D53: o e-mail que leva um resultado anexado: diz o que segue, mostra um trecho para a pessoa
 * saber do que se trata sem abrir, e convida a responder. Neutro (serve para qualquer empresa).
 */
function mensagemDoAnexo(para: string, assunto: string, arquivo: string, oQue: string, conteudo: string): Email {
  const trecho = trechoDoConteudo(conteudo);
  const linhas = ["Olá,", `Segue em anexo ${oQue} "${assunto}" (${arquivo}).`, ...(trecho ? [trecho] : []), "Qualquer dúvida, é só responder este e-mail."];
  const html = linhas.map((l) => `<p>${l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`).join("\n");
  return { para, assunto, corpo: linhas.join("\n\n"), html };
}

/** As abas da planilha de uma entrega (uma por tabela, mais as observações). */
export function abasDaPlanilha(conteudo: string): Aba[] {
  const { tabelas, notas } = extrairTabelas(conteudo);
  if (!tabelas.length) return [{ nome: "Dados", linhas: conteudo.split("\n").map((l) => [l]) }];
  const abas: Aba[] = tabelas.map((t, i) => ({
    nome: t.titulo ?? (tabelas.length > 1 ? `Tabela ${i + 1}` : "Dados"),
    linhas: [t.colunas, ...t.linhas],
    cabecalho: true,
  }));
  if (notas.length) abas.push({ nome: "Observações", linhas: notas.map((n) => [n]) });
  return abas;
}

/**
 * O assunto pelo pedido da pessoa (D44): a primeira frase, sem o pedaço do envio e sem os
 * endereços ("Liste os pedidos não faturados e envie para x@y.com" → "Liste os pedidos não faturados").
 */
export function assuntoDoPedido(pedido: string): string | undefined {
  const corte = pedido.search(/^### Arquivo( anexado)?:/m);
  const texto = (corte >= 0 ? pedido.slice(0, corte) : pedido).replace(/\s+/g, " ").trim();
  const frase = (texto.split(/(?<=[.!?])\s/)[0] ?? "")
    .replace(/[,;]?\s*(e\s+)?(depois\s+)?(envi|mand|encaminh|dispar)\w*\b.*$/i, "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, "")
    .replace(/[\s,.;:]+$/, "")
    .trim();
  if (frase.length < 3) return undefined;
  const curto = frase.length <= 80 ? frase : `${frase.slice(0, 80).replace(/\s+\S*$/, "")}…`;
  return curto[0]!.toUpperCase() + curto.slice(1);
}

/** Os arquivos de uma saída concluída, prontos para baixar ou salvar. */
export function arquivosDaSaida(saida: { rotulo: string; formato: Formato; conteudo: string }): Arquivo[] {
  const base = nomeDeArquivo(saida.rotulo);
  switch (saida.formato) {
    case "planilha": {
      // D44: sem nenhuma tabela, não há planilha a gerar: fica o texto (uma planilha com uma
      // mensagem de erro numa célula não serve a ninguém).
      if (!extrairTabelas(saida.conteudo).tabelas.length) return [{ nome: `${base}.txt`, tipo: TIPO.txt, dados: strToU8(saida.conteudo) }];
      const abas = abasDaPlanilha(saida.conteudo);
      const primeira = abas[0]?.linhas ?? [];
      return [
        { nome: `${base}.xlsx`, tipo: TIPO.xlsx, dados: gerarXlsx(abas) },
        { nome: `${base}.csv`, tipo: TIPO.csv, dados: gerarCsv(primeira) },
      ];
    }
    case "documento":
      return [
        { nome: `${base}.docx`, tipo: TIPO.docx, dados: gerarDocx(saida.conteudo) },
        { nome: `${base}.md`, tipo: TIPO.md, dados: strToU8(saida.conteudo) },
      ];
    case "email": {
      const emails = extrairEmails(saida.conteudo);
      if (!emails.length) return [{ nome: `${base}.txt`, tipo: TIPO.txt, dados: strToU8(saida.conteudo) }];
      return emails.map((e, i) => ({
        nome: emails.length === 1 ? `${base}.eml` : `${base} ${i + 1} - ${nomeDeArquivo(e.assunto).slice(0, 40)}.eml`,
        tipo: TIPO.eml,
        dados: gerarEml(e),
      }));
    }
    case "texto":
      return [{ nome: `${base}.txt`, tipo: TIPO.txt, dados: strToU8(saida.conteudo) }];
  }
}
