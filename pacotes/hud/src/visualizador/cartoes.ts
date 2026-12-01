/**
 * D53: uma lista de itens com imagens e links vira cartões no visualizador (como uma vitrine de
 * referências: título, imagem, um trecho e os links). Os agentes escrevem isso de três jeitos:
 * uma tabela com links ou imagens, seções com título (## Post 1) ou uma lista (- **Post 1** …).
 * Vale o jeito que dá mais itens com link ou imagem; com menos de dois, não há cartões.
 */
import { extrairTabelas } from "@hubagentes/nucleo";

export interface Cartao {
  titulo: string;
  imagem?: string | undefined;
  texto?: string | undefined;
  links: { rotulo: string; url: string }[];
}

const IMAGEM_MD = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g;
const LINK_MD = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
const URL_SOLTA = /(^|[\s(<])(https?:\/\/[^\s<>)]+[^\s<>.,;:!?)])/g;
const EH_IMAGEM = /\.(png|jpe?g|gif|webp|avif|svg)(\?[^\s]*)?$/i;

/** O domínio do endereço, para rotular um link sem texto ("instagram.com"). */
export const dominio = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** O texto sem a marcação do Markdown (para o título e o trecho do cartão). */
const limpar = (s: string) =>
  s
    .replace(IMAGEM_MD, "")
    .replace(LINK_MD, "$1")
    .replace(URL_SOLTA, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$)/g, "$1$2")
    .replace(/^\s*(>|[-*•]|\d+[.)])\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();

/** Monta o cartão de um pedaço de Markdown (o título pode vir de fora: o da seção). */
function cartaoDe(bloco: string, tituloDado?: string): Cartao | undefined {
  const imagens: string[] = [];
  const links: { rotulo: string; url: string }[] = [];
  for (const m of bloco.matchAll(IMAGEM_MD)) imagens.push(m[2]!);
  const semImagens = bloco.replace(IMAGEM_MD, "");
  for (const m of semImagens.matchAll(LINK_MD)) {
    if (EH_IMAGEM.test(m[2]!)) imagens.push(m[2]!);
    else links.push({ rotulo: limpar(m[1]!), url: m[2]! });
  }
  for (const m of semImagens.replace(LINK_MD, "").matchAll(URL_SOLTA)) {
    const url = m[2]!;
    if (EH_IMAGEM.test(url)) imagens.push(url);
    else if (!links.some((l) => l.url === url)) links.push({ rotulo: dominio(url), url });
  }
  const linhas = bloco.split("\n").map((l) => l.trim()).filter(Boolean);
  // O título: o dado (seção), o primeiro negrito ou a primeira linha até ":" / " - ".
  const negrito = /\*\*([^*]+)\*\*/.exec(bloco)?.[1];
  const primeira = limpar(linhas[0] ?? "");
  const titulo = (tituloDado ?? (negrito ? limpar(negrito) : primeira.split(/:\s| [-–—] /)[0]) ?? "").trim().slice(0, 120);
  const corpo = limpar(tituloDado ? bloco : bloco.replace(negrito ? `**${negrito}**` : (linhas[0] ?? ""), ""))
    .replace(/^[:\-–—\s]+/, "")
    .trim();
  if (!titulo && !corpo) return undefined;
  return {
    titulo: titulo || corpo.slice(0, 60),
    imagem: imagens[0],
    texto: corpo ? (corpo.length > 280 ? `${corpo.slice(0, 280).replace(/\s+\S*$/, "")}…` : corpo) : undefined,
    links: links.slice(0, 4),
  };
}

/** Seções com título de nível 2 ou 3 (o nível mais usado). */
function porSecoes(md: string): Cartao[] {
  const titulos = [...md.matchAll(/^(#{2,3})\s+(.+)$/gm)];
  if (titulos.length < 2) return [];
  const nivel = titulos.filter((t) => t[1] === "##").length >= 2 ? "##" : "###";
  const deste = titulos.filter((t) => t[1] === nivel);
  return deste.flatMap((t, i) => {
    const inicio = t.index! + t[0].length;
    const fim = deste[i + 1]?.index ?? md.length;
    const c = cartaoDe(md.slice(inicio, fim), limpar(t[2]!));
    return c ? [c] : [];
  });
}

/** Itens de lista do primeiro nível (com as linhas de baixo que pertencem a eles). */
function porLista(md: string): Cartao[] {
  const itens: string[] = [];
  for (const linha of md.split("\n")) {
    if (/^([-*•]|\d+[.)])\s+/.test(linha)) itens.push(linha);
    else if (itens.length && (/^\s+\S/.test(linha) || (linha.trim() && !/^#|^\|/.test(linha.trim()) && itens.at(-1)!.endsWith("  ")))) itens[itens.length - 1] += `\n${linha}`;
    else if (itens.length && /^\s+([-*•]|\d+[.)])\s+/.test(linha)) itens[itens.length - 1] += `\n${linha}`;
  }
  return itens.flatMap((b) => {
    const c = cartaoDe(b);
    return c ? [c] : [];
  });
}

/** Linhas de tabela: a primeira coluna é o título; as outras, trecho, links e imagens. */
function porTabela(md: string): Cartao[] {
  const { tabelas } = extrairTabelas(md);
  return tabelas.flatMap((t) =>
    t.linhas.flatMap((linha) => {
      const [primeira = "", ...resto] = linha;
      const c = cartaoDe(resto.map((v, i) => (v ? `${t.colunas[i + 1] ?? ""}: ${v}` : "")).filter(Boolean).join("\n"), limpar(primeira));
      return c ? [c] : [];
    }),
  );
}

const comMidia = (cs: readonly Cartao[]) => cs.filter((c) => c.imagem || c.links.length).length;

/** Os cartões do conteúdo, ou [] quando ele não é uma lista de itens com imagens ou links. */
export function cartoesDoConteudo(md: string): Cartao[] {
  const opcoes = [porTabela(md), porSecoes(md), porLista(md)];
  const melhor = opcoes.reduce((a, b) => (comMidia(b) > comMidia(a) ? b : a), [] as Cartao[]);
  return melhor.length >= 2 && comMidia(melhor) >= 2 && comMidia(melhor) * 2 >= melhor.length ? melhor : [];
}
