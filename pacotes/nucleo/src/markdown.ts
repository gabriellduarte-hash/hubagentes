/**
 * Markdown das entregas para e-mail (D36): os agentes escrevem em Markdown (**negrito**, listas,
 * títulos), e um e-mail não pode chegar com asteriscos. Daqui saem o texto limpo (a parte
 * "texto" do e-mail e o rascunho .eml) e o HTML (negrito, listas e títulos de verdade).
 *
 * Também: os endereços de e-mail que a pessoa escreveu no pedido (para conferir o destino) e o
 * detector de "disse que enviou um e-mail" (para o hub avisar quando o agente inventa o envio).
 */

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** D115: o alvo de um link, com espaços e um nível de parênteses (`C:\\Vendas (b9757f)\\log.txt`). */
const ALVO = String.raw`((?:[^()\n]|\([^()\n]*\))+)`;
const IMAGEM = new RegExp(String.raw`!\[([^\]]*)\]\(${ALVO}\)`, "g");
const LINK = new RegExp(String.raw`\[([^\]]+)\]\(${ALVO}\)`, "g");

/** O caminho de um link para um arquivo, sem o `<…>`, o título e o file:// (undefined: não é um arquivo). */
function arquivoDoLink(alvo: string): string | undefined {
  let t = alvo.trim().replace(/\s+"[^"]*"$/, "").replace(/^<|>$/g, "").trim();
  if (/^file:\/\//i.test(t)) t = t.replace(/^file:\/\/(?:localhost)?/i, "").replace(/^\/(?=[A-Za-z]:)/, "");
  else if (/^[a-z][a-z0-9+.-]+:/i.test(t) || t.startsWith("#") || t.startsWith("//")) return undefined;
  if (/%[0-9a-f]{2}/i.test(t)) {
    try {
      t = decodeURIComponent(t);
    } catch {
      // Um % de verdade no nome: fica como veio.
    }
  }
  // "arquivo.ts#L12" e "arquivo.ts:12": o arquivo é o mesmo.
  return t.replace(/#L?\d+(?:-L?\d+)?$/i, "").replace(/(\.\w+):\d+(?::\d+)?$/, "$1") || undefined;
}

/** D115: os arquivos da conversa, pelo nome escrito (para o painel abrir com um clique). */
export type ArquivosConhecidos = ReadonlyMap<string, string>;
let arquivos: ArquivosConhecidos | undefined;
let nomes: RegExp | undefined;

/** Acha os nomes conhecidos num texto: inteiros (não "vendas.csv" dentro de "novas_vendas.csv"). */
function padraoDosNomes(conhecidos: ArquivosConhecidos | undefined): RegExp | undefined {
  const lista = [...(conhecidos?.keys() ?? [])].filter((n) => /\.\w{1,8}$/.test(n)).sort((a, b) => b.length - a.length).slice(0, 400);
  if (!lista.length) return undefined;
  return new RegExp(String.raw`(?<![\p{L}\p{N}_./\\-])(?:${lista.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\p{L}\p{N}_-]|[.\\/][\p{L}\p{N}])`, "gu");
}

/** Um texto simples em pedaços: os nomes de arquivos da conversa vêm com o caminho. */
export function separarArquivos(texto: string, conhecidos: ArquivosConhecidos): { texto: string; arquivo?: string | undefined }[] {
  const padrao = padraoDosNomes(conhecidos);
  if (!padrao) return [{ texto }];
  const partes: { texto: string; arquivo?: string | undefined }[] = [];
  let fim = 0;
  for (const m of texto.matchAll(padrao)) {
    if (m.index > fim) partes.push({ texto: texto.slice(fim, m.index) });
    partes.push({ texto: m[0], arquivo: conhecidos.get(m[0]) });
    fim = m.index + m[0].length;
  }
  if (fim < texto.length) partes.push({ texto: texto.slice(fim) });
  return partes;
}

/** Os links e as imagens de um trecho só com o rótulo ("[o painel](C:\\...)" → "o painel"). */
export const soOsRotulos = (s: string) => s.replace(IMAGEM, "$1").replace(LINK, "$1");

/**
 * Negrito, itálico, código e links numa linha, já escapada. D53: no painel (sem estilo de e-mail),
 * também imagens (![texto](https://…)), endereços soltos viram link e os links abrem em outra aba.
 * D115: no painel, um link para um arquivo vira um botão (`data-arquivo`), que o painel abre; no
 * e-mail, fica só o nome (um caminho do computador não serve para quem recebe).
 */
function emLinha(s: string): string {
  const alvo = comEstilo ? "" : ' target="_blank" rel="noopener noreferrer"';
  // O que já está pronto (código, links) sai do caminho do negrito e do itálico: um arquivo
  // chamado log__final__.txt não perde os sublinhados.
  const prontos: string[] = [];
  const guardar = (html: string) => `\u0001${prontos.push(html) - 1}\u0002`;
  const botao = (caminho: string, rotulo: string) => `<button type="button" class="link-arquivo" data-arquivo="${escapar(caminho)}" title="Abrir ${escapar(caminho)}">${rotulo}</button>`;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: são as marcas de "pronto", que não existem no texto
  let t = s.trim().replace(/[\u0001\u0002]/g, "");
  t = t.replace(/`([^`]+)`/g, (_, c: string) => {
    const arquivo = arquivos?.get(c.trim());
    return guardar(arquivo ? `<code>${botao(arquivo, escapar(c))}</code>` : `<code>${escapar(c)}</code>`);
  });
  t = t.replace(IMAGEM, (todo, nome: string, para: string) => {
    if (comEstilo) return todo;
    if (/^https?:\/\/\S+$/.test(para)) return guardar(`<img src="${escapar(para)}" alt="${escapar(nome)}" loading="lazy" referrerpolicy="no-referrer">`);
    const arquivo = arquivoDoLink(para);
    return arquivo ? guardar(botao(arquivo, escapar(nome || arquivo))) : todo;
  });
  t = t.replace(LINK, (todo, rotulo: string, para: string) => {
    if (/^(?:https?:\/\/|mailto:)\S+$/.test(para)) return `${guardar(`<a href="${escapar(para)}"${alvo}>`)}${rotulo}${guardar("</a>")}`;
    const arquivo = arquivoDoLink(para);
    if (!arquivo) return todo;
    if (comEstilo) return rotulo;
    // Um código dentro do rótulo entra só com o texto (um botão não pode ter outro dentro).
    // biome-ignore lint/suspicious/noControlCharactersInRegex: idem
    const dentro = escapar(rotulo.replace(/\*\*/g, "")).replace(/\u0001(\d+)\u0002/g, (_, n: string) => `<code>${(prontos[Number(n)] ?? "").replace(/<[^>]+>/g, "")}</code>`);
    return guardar(botao(arquivo, dentro));
  });
  if (!comEstilo) t = t.replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, (_, antes: string, url: string) => `${antes}${guardar(`<a href="${escapar(url)}"${alvo}>${escapar(url)}</a>`)}`);
  // D115: um arquivo da conversa citado pelo nome, sem marca nenhuma.
  if (arquivos && nomes) t = t.replace(nomes, (nome) => guardar(botao(arquivos?.get(nome) ?? nome, escapar(nome))));
  let html = escapar(t)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w])__([^_]+(?:_[^_]+)*)__(?![\w])/g, "$1<strong>$2</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>");
  // De trás para a frente: o rótulo de um link pode ter um código dentro.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: idem
  for (let i = 0; i < 3 && html.includes("\u0001"); i++) html = html.replace(/\u0001(\d+)\u0002/g, (_, n: string) => prontos[Number(n)] ?? "");
  return html;
}

/** O mesmo, sem marcação nenhuma: para o texto puro. */
const limparLinha = (s: string) =>
  s
    .replace(LINK, (todo, rotulo: string, para: string) => (/\s/.test(para) && arquivoDoLink(para) ? rotulo : todo))
    .replace(/!\[([^\]]*)\]\(([^\s)]+)\)/g, "$1 ($2)")
    .replace(/\[([^\]]+)\]\(([^\s)]+)\)/g, "$1 ($2)")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/\s+$/, "");

const ITEM = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;
const TITULO = /^(#{1,6})\s+(.*)$/;
const REGUA = /^(-{3,}|\*{3,}|_{3,})$/;

interface Item {
  nivel: number;
  ordenada: boolean;
  texto: string;
}

/** Com estilos embutidos (e-mail) ou só as marcas (painel, que estiliza pelo CSS e pelo tema). */
let comEstilo = true;
const estilo = (css: string) => (comEstilo ? ` style="${css}"` : "");

/** Itens de lista (com subitens pelo recuo) em <ol>/<ul> aninhados. */
function listaHtml(itens: readonly Item[]): string {
  let html = "";
  const pilha: { nivel: number; tag: string }[] = [];
  for (const it of itens) {
    const tag = it.ordenada ? "ol" : "ul";
    const topo = pilha.at(-1);
    if (!topo || it.nivel > topo.nivel) {
      html += `<${tag}${estilo("margin:4px 0 8px;padding-left:22px")}>`;
      pilha.push({ nivel: it.nivel, tag });
    } else {
      while (pilha.length > 1 && it.nivel < pilha.at(-1)!.nivel) html += `</li></${pilha.pop()!.tag}>`;
      html += "</li>";
    }
    html += `<li${estilo("margin:2px 0")}>${emLinha(it.texto)}`;
  }
  while (pilha.length) html += `</li></${pilha.pop()!.tag}>`;
  return html;
}

const celulas = (linha: string) =>
  linha
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

function tabelaHtml(linhas: readonly string[]): string {
  const dados = linhas.filter((l) => !/^\|?\s*:?-{2,}/.test(l.trim())).map(celulas);
  const borda = "border:1px solid #d9d4cb;padding:6px 10px;text-align:left";
  return `<table${estilo("border-collapse:collapse;margin:8px 0")}>${dados
    .map((l, i) => `<tr>${l.map((c) => (i === 0 ? `<th${estilo(`${borda};background:#f1efea`)}>${emLinha(c)}</th>` : `<td${estilo(borda)}>${emLinha(c)}</td>`)).join("")}</tr>`)
    .join("")}</table>`;
}

/**
 * O HTML a partir do Markdown da entrega. Para e-mail (padrão), com estilos embutidos; com
 * `{ email: false }`, só as marcas, para o painel estilizar no tema dele. `arquivos`: os da conversa,
 * pelo nome: citados no texto ou em `código`, viram um botão que abre (D115).
 */
export function markdownParaHtml(md: string, opcoes: { email?: boolean; arquivos?: ArquivosConhecidos | undefined } = {}): string {
  comEstilo = opcoes.email !== false;
  arquivos = comEstilo ? undefined : opcoes.arquivos;
  nomes = padraoDosNomes(arquivos);
  const linhas = md.replace(/\r\n/g, "\n").split("\n");
  const partes: string[] = [];
  let i = 0;
  const especial = (l: string) => {
    const t = l.trim();
    return !t || TITULO.test(t) || ITEM.test(l) || t.startsWith("|") || t.startsWith("```") || REGUA.test(t) || t.startsWith(">");
  };
  while (i < linhas.length) {
    const linha = linhas[i]!;
    const t = linha.trim();
    if (!t) {
      i++;
      continue;
    }
    if (t.startsWith("```")) {
      const bloco: string[] = [];
      i++;
      while (i < linhas.length && !linhas[i]!.trim().startsWith("```")) bloco.push(linhas[i++]!);
      i++;
      partes.push(`<pre${estilo("background:#f1efea;padding:10px;border-radius:6px;white-space:pre-wrap")}>${escapar(bloco.join("\n"))}</pre>`);
      continue;
    }
    const titulo = TITULO.exec(t);
    if (titulo) {
      const n = Math.min(titulo[1]!.length + 1, 4);
      partes.push(`<h${n}${estilo("margin:16px 0 6px")}>${emLinha(titulo[2]!)}</h${n}>`);
      i++;
      continue;
    }
    if (REGUA.test(t)) {
      partes.push(`<hr${estilo("border:0;border-top:1px solid #e3dfd8;margin:14px 0")}>`);
      i++;
      continue;
    }
    // D53: citação ("> texto"), como as copies dos posts.
    if (t.startsWith(">")) {
      const citadas: string[] = [];
      while (i < linhas.length && linhas[i]!.trim().startsWith(">")) citadas.push(emLinha(linhas[i++]!.trim().replace(/^>\s?/, "")));
      partes.push(`<blockquote${estilo("margin:6px 0 10px;padding:4px 12px;border-left:3px solid #d6d4cc;color:#3c3b38")}>${citadas.join("<br>")}</blockquote>`);
      continue;
    }
    if (t.startsWith("|")) {
      const bloco: string[] = [];
      while (i < linhas.length && linhas[i]!.trim().startsWith("|")) bloco.push(linhas[i++]!);
      partes.push(tabelaHtml(bloco));
      continue;
    }
    if (ITEM.test(linha)) {
      const itens: Item[] = [];
      while (i < linhas.length) {
        const m = ITEM.exec(linhas[i]!);
        if (m) {
          itens.push({ nivel: m[1]!.replace(/\t/g, "  ").length, ordenada: /\d/.test(m[2]!), texto: m[3]! });
          i++;
        } else if (linhas[i]!.trim() && /^\s{2,}/.test(linhas[i]!) && itens.length) {
          itens.at(-1)!.texto += ` ${linhas[i++]!.trim()}`;
        } else if (!linhas[i]!.trim() && ITEM.test(linhas[i + 1] ?? "")) {
          i++;
        } else break;
      }
      partes.push(listaHtml(itens));
      continue;
    }
    const paragrafo: string[] = [];
    while (i < linhas.length && !especial(linhas[i]!)) paragrafo.push(emLinha(linhas[i++]!));
    partes.push(`<p${estilo("margin:0 0 10px")}>${paragrafo.join("<br>")}</p>`);
  }
  const corpo = partes.join("\n");
  return comEstilo ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#1d1c1a">${corpo}</div>` : corpo;
}

/** O texto puro de um e-mail: sem asteriscos, cerquilhas nem crases; listas com "•". */
export function markdownParaTexto(md: string): string {
  const saida: string[] = [];
  for (const bruta of md.replace(/\r\n/g, "\n").split("\n")) {
    const linha = bruta.replace(/\s+$/, "");
    const t = linha.trim();
    if (t.startsWith("```")) continue;
    const titulo = TITULO.exec(t);
    if (titulo) saida.push(limparLinha(titulo[2]!));
    else if (REGUA.test(t)) saida.push("");
    else {
      const m = /^(\s*)[-*•]\s+(.*)$/.exec(linha);
      saida.push(m ? `${m[1]}• ${limparLinha(m[2]!)}` : limparLinha(linha));
    }
  }
  return saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Um assunto a partir da entrega: o título, o trecho em negrito do começo, a primeira linha ou a
 * primeira frase (cortada numa palavra, se for longa). Nunca o nome da tarefa (D36).
 */
export function tituloDoMarkdown(md: string): string | undefined {
  // D44: linha de tabela, separador e cerca de código não são título ("| Data | Valor |" não é assunto).
  const primeira = md.split("\n").find((l) => l.trim() && !/^\s*(\||[-*_=]{3,}\s*$|```)/.test(l));
  if (!primeira) return undefined;
  const negrito = /^\s*(?:#{1,6}\s+)?\*\*([^*]{3,120}?)\*\*/.exec(primeira);
  const limpa = (t: string) => limparLinha(t.replace(/^\s*#{1,6}\s+/, "")).replace(/[:.]\s*$/, "").trim();
  const candidatos = [negrito?.[1], primeira, primeira.split(/(?<=[.!?])\s/)[0]].filter((c): c is string => !!c).map(limpa);
  const cabe = candidatos.find((c) => c.length >= 3 && c.length <= 120);
  if (cabe) return cabe;
  const longa = candidatos[candidatos.length - 1] ?? "";
  if (longa.length < 3) return undefined;
  const corte = longa.slice(0, 90);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), 40)).trim()}…`;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

/** Os endereços de e-mail de um texto, em minúsculas, sem repetir. */
export function emailsNoTexto(texto: string): string[] {
  return [...new Set((texto.match(EMAIL) ?? []).map((e) => e.toLowerCase().replace(/[.]+$/, "")))];
}

/**
 * Os endereços que a PESSOA escreveu no pedido: só o texto dela, sem o conteúdo dos arquivos
 * anexados (um contrato anexado tem e-mails que não são destino de nada).
 */
export function emailsDoPedido(material: string): string[] {
  const corte = material.search(/^### Arquivo( anexado)?:/m);
  return emailsNoTexto(corte >= 0 ? material.slice(0, corte) : material);
}

/**
 * O texto diz que um e-mail foi enviado? ("E-mail enviado para…", "enviei o e-mail", "o e-mail
 * foi enviado"). O hub confere contra o uso de verdade da ferramenta.
 */
export function dizQueEnviouEmail(texto: string): boolean {
  const padroes = [
    /\be-?mails?\b[^.\n]{0,80}?\b(foi |foram )?(enviad[oa]s?|disparad[oa]s?)\b/gi,
    /\b(enviei|mandei|disparei|foi enviado|foram enviados)\b[^.\n]{0,60}?\be-?mails?\b/gi,
  ];
  // "não foi enviado", "a ser enviado", "rascunho do e-mail para enviar" não contam.
  const ressalva = /\bn[ãa]o\b|\bser enviad|\bserá enviad|\bpara enviar\b|\brascunho\b|\bprecisa\b|\bpode\b/i;
  return padroes.some((p) => [...texto.matchAll(p)].some((m) => !ressalva.test(m[0])));
}

/** Etapa 35: como imprimir. */
export interface OpcoesDeImpressao {
  /** "apresentacao": A4 deitado, um slide por título (# ou ##) ou por linha "---". */
  formato?: "documento" | "apresentacao" | undefined;
  /**
   * A imagem do texto (`![nome](caminho)`), pronta: o SVG de um gráfico ou, desde a D115, um <img>
   * com os dados. O hub devolve só as da pasta da conversa. Sem nada, fica o nome da imagem.
   */
  figura?: ((caminho: string, nome: string) => string | undefined) | undefined;
}

const MARCA_DE_FIGURA = (n: number) => `§§FIGURA${n}§§`;

/** Troca as imagens do texto por marcas (cada uma num parágrafo só dela) e guarda os SVGs. */
function separarFiguras(md: string, figura: OpcoesDeImpressao["figura"]): { md: string; svgs: { svg: string; nome: string }[] } {
  const svgs: { svg: string; nome: string }[] = [];
  const trocado = md.replace(IMAGEM, (todo, nome: string, bruto: string) => {
    if (/^https?:\/\//i.test(bruto)) return todo;
    const caminho = arquivoDoLink(bruto) ?? bruto;
    const svg = figura?.(caminho, nome);
    if (!svg) return nome ? `*${nome}*` : "";
    svgs.push({ svg, nome });
    return `\n\n${MARCA_DE_FIGURA(svgs.length - 1)}\n\n`;
  });
  return { md: trocado, svgs };
}

function porFiguras(html: string, svgs: readonly { svg: string; nome: string }[]): string {
  return svgs.reduce((h, f, n) => {
    const figura = `<figure class="grafico">${f.svg}</figure>`;
    return h.replace(`<p>${MARCA_DE_FIGURA(n)}</p>`, figura).replace(MARCA_DE_FIGURA(n), figura);
  }, html);
}

/** Os slides de uma apresentação: separados por "---", ou um por título (# ou ##). */
export function slidesDoMarkdown(md: string): string[] {
  const linhas = md.replace(/\r\n/g, "\n").split("\n");
  const porRegua = linhas.some((l) => REGUA.test(l.trim()));
  const slides: string[][] = [[]];
  let naCerca = false;
  for (const l of linhas) {
    if (l.trim().startsWith("```")) naCerca = !naCerca;
    if (!naCerca && porRegua && REGUA.test(l.trim())) {
      slides.push([]);
      continue;
    }
    if (!naCerca && !porRegua && /^#{1,2}\s/.test(l) && slides.at(-1)!.some((x) => x.trim())) slides.push([]);
    slides.at(-1)!.push(l);
  }
  return slides.map((s) => s.join("\n").trim()).filter(Boolean);
}

/**
 * D53: o Markdown como uma página pronta para imprimir em PDF (A4, margens, tabelas com borda).
 * O app desktop imprime com o próprio Chromium (acentos e emojis do sistema). Etapa 35: com os
 * gráficos do hub no lugar das imagens, e o formato de apresentação.
 */
export function htmlParaImprimir(md: string, titulo: string, opcoes: OpcoesDeImpressao = {}): string {
  const escaparTitulo = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
  const { md: texto, svgs } = separarFiguras(md, opcoes.figura);
  const apresentacao = opcoes.formato === "apresentacao";
  const corpo = apresentacao
    ? slidesDoMarkdown(texto)
        .map((s) => `<section class="slide">\n${markdownParaHtml(s, { email: false })}\n</section>`)
        .join("\n")
    : markdownParaHtml(texto, { email: false });
  const estilo = apresentacao
    ? `
  @page { size: A4 landscape; margin: 14mm 18mm; }
  body { margin: 0; color: #1d1d1b; font: 15pt/1.45 "Segoe UI", system-ui, -apple-system, "Noto Sans", sans-serif; }
  .slide { break-after: page; page-break-after: always; }
  .slide:last-child { break-after: auto; page-break-after: auto; }
  .slide > :first-child { margin-top: 0; }
  /* O Markdown desce um nível: # vira h2, ## vira h3. */
  .slide h2 { font-size: 30pt; margin: 0 0 6mm; line-height: 1.15; }
  .slide h3 { font-size: 24pt; margin: 0 0 5mm; line-height: 1.2; }
  .slide h4 { font-size: 18pt; margin: 4mm 0 3mm; }
  figure.grafico { margin: 2mm 0; break-inside: avoid; text-align: center; }
  figure.grafico svg, figure.grafico img { width: auto; max-width: 100%; height: 128mm; object-fit: contain; }
  table { font-size: 12pt; }`
    : `
  @page { size: A4; margin: 18mm 16mm; }
  body { margin: 0; color: #1d1d1b; font: 11pt/1.55 "Segoe UI", system-ui, -apple-system, "Noto Sans", sans-serif; }
  figure.grafico { margin: 10px 0 14px; break-inside: avoid; page-break-inside: avoid; }
  figure.grafico svg { width: 100%; height: auto; max-height: 120mm; }
  figure.grafico img { display: block; margin: 0 auto; max-width: 100%; max-height: 150mm; }`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${escaparTitulo(titulo)}</title>
<style>${estilo}
  h1, h2, h3, h4 { line-height: 1.25; page-break-after: avoid; break-after: avoid; }
  table { border-collapse: collapse; width: 100%; margin: 8px 0; page-break-inside: auto; }
  th, td { border: 1px solid #d6d4cc; padding: 5px 8px; text-align: left; vertical-align: top; }
  th { background: #f2f1ec; }
  tr { page-break-inside: avoid; }
  blockquote { margin: 6px 0; padding: 4px 12px; border-left: 3px solid #d6d4cc; color: #3c3b38; }
  a { color: inherit; }
</style>
</head>
<body>
${porFiguras(corpo, svgs)}
</body>
</html>
`;
}
