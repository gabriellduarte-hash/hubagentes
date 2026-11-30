/**
 * Web (etapa 6, D41): buscar e ler páginas.
 *
 * - buscar_web (D41, revisto em D42/D44): a Tavily é a busca principal.
 *   1. com a conta da pessoa (a chave, 1.000 buscas grátis por mês), se ela conectou;
 *   2. sem conta, no modo sem chave da Tavily (cabeçalho X-Tavily-Access-Mode: keyless, com
 *      limite que a Tavily não publica); HUBAGENTES_TAVILY_SEM_CHAVE=0 desliga;
 *   3. de reserva, o DuckDuckGo (a versão em HTML simples), daqui do computador.
 *   Só o texto da busca sai do computador.
 *   Para não pesar no DuckDuckGo: uma busca por vez, com um intervalo, e a mesma consulta
 *   repetida em poucos minutos sai da memória.
 * - ler_pagina abre a página daqui mesmo (sem serviço de terceiro) e tira o texto. Endereços da
 *   rede local e do próprio computador são recusados (para uma página não usar o agente de
 *   ponte até o roteador, o hub ou outro serviço interno).
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { LIMITE_DE_TEXTO, textoDoHtml } from "@hubagentes/nucleo";

export const BASE_TAVILY = process.env.HUBAGENTES_BUSCA_URL ?? "https://api.tavily.com";
/** A busca aberta (D41). Nos testes, o endereço muda com HUBAGENTES_BUSCA_ABERTA_URL. */
export const BASE_BUSCA_ABERTA = process.env.HUBAGENTES_BUSCA_ABERTA_URL ?? "https://html.duckduckgo.com";

type Buscar = typeof fetch;
type Resolver = (host: string) => Promise<{ address: string }[]>;

const resolverPadrao: Resolver = (host) => lookup(host, { all: true });

/** Endereço da rede local, do próprio computador ou reservado. */
export function enderecoInterno(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v6 = ip.toLowerCase();
    if (v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80")) return true;
    const v4 = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6)?.[1];
    return v4 ? enderecoInterno(v4) : false;
  }
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function conferirEndereco(url: URL, resolver: Resolver) {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Só endereços http ou https.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) throw new Error("Endereços do próprio computador ou da rede local não são abertos.");
  const enderecos = isIP(host) ? [{ address: host }] : await resolver(host).catch(() => []);
  if (!enderecos.length) throw new Error(`Não achei o endereço ${host}.`);
  if (enderecos.some((e) => enderecoInterno(e.address))) throw new Error("Endereços do próprio computador ou da rede local não são abertos.");
}

/** Abre a página, seguindo até 3 redirecionamentos (cada um conferido), e devolve o texto. */
export async function lerPagina(endereco: string, op: { buscar?: Buscar; resolver?: Resolver } = {}): Promise<{ texto: string; url: string }> {
  const buscar = op.buscar ?? fetch;
  const resolver = op.resolver ?? resolverPadrao;
  let url = new URL(endereco);
  for (let pulo = 0; pulo <= 3; pulo++) {
    await conferirEndereco(url, resolver);
    const resposta = await buscar(url, {
      redirect: "manual",
      headers: { "User-Agent": "hubagentes (agente de pesquisa)", Accept: "text/html,text/plain,application/json;q=0.9,*/*;q=0.5" },
      signal: AbortSignal.timeout(20_000),
    });
    if (resposta.status >= 300 && resposta.status < 400 && resposta.headers.get("location")) {
      url = new URL(resposta.headers.get("location")!, url);
      continue;
    }
    if (!resposta.ok) throw new Error(`A página respondeu ${resposta.status}.`);
    const tipo = resposta.headers.get("content-type") ?? "";
    if (!/text\/|json|xml/.test(tipo)) throw new Error(`Essa página não é texto (${tipo || "tipo desconhecido"}).`);
    const corpo = (await resposta.text()).slice(0, 3_000_000);
    const texto = /html/.test(tipo) ? textoDoHtml(corpo) : corpo;
    return { texto: texto.slice(0, LIMITE_DE_TEXTO), url: url.toString() };
  }
  throw new Error("A página redirecionou vezes demais.");
}

export interface ResultadoBusca {
  titulo: string;
  url: string;
  trecho: string;
}

/** Quem fez a busca: aparece na conversa ("Buscou na web pela Tavily"). */
export type FonteDaBusca = "Tavily" | "Tavily (sem conta)" | "DuckDuckGo";

/** O modo sem chave da Tavily está ligado (D44)? */
const semChaveLigado = () => process.env.HUBAGENTES_TAVILY_SEM_CHAVE !== "0";

export interface Busca {
  fonte: FonteDaBusca;
  resposta?: string;
  resultados: ResultadoBusca[];
  /** A Tavily falhou e a busca foi pelo DuckDuckGo: o motivo, para a conversa. */
  aviso?: string;
}

/**
 * Busca na Tavily. Com a chave, pela conta da pessoa; sem chave (D44), no modo sem chave da
 * Tavily. Erros dizem o que fazer (chave, cota).
 */
export async function buscarNaTavily(consulta: string, chave: string | undefined, buscar: Buscar = fetch): Promise<Omit<Busca, "fonte">> {
  let resposta: Response;
  try {
    resposta = await buscar(`${BASE_TAVILY}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(chave ? { Authorization: `Bearer ${chave}` } : { "X-Tavily-Access-Mode": "keyless" }) },
      body: JSON.stringify({ query: consulta, max_results: 5, search_depth: "basic", include_answer: true }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error("A busca não respondeu: confira a internet.");
  }
  if (resposta.status === 401 || resposta.status === 403) throw new Error("A Tavily não aceitou a chave: confira em Ferramentas.");
  if (resposta.status === 429 || resposta.status === 432) throw new Error(chave ? "As buscas grátis da Tavily acabaram por agora." : "A Tavily sem conta chegou ao limite por agora.");
  if (!resposta.ok) throw new Error(`A busca falhou (${resposta.status}).`);
  let dados: { answer?: string; results?: { title?: string; url?: string; content?: string }[] };
  try {
    dados = (await resposta.json()) as typeof dados;
  } catch {
    throw new Error("A Tavily respondeu algo que não é uma busca.");
  }
  if (!Array.isArray(dados.results)) throw new Error("A Tavily não devolveu resultados.");
  return {
    ...(dados.answer ? { resposta: dados.answer } : {}),
    resultados: (dados.results ?? []).map((r) => ({ titulo: r.title ?? r.url ?? "", url: r.url ?? "", trecho: (r.content ?? "").slice(0, 600) })),
  };
}

/** O DuckDuckGo pediu uma pausa (buscas demais seguidas, ou bloqueio momentâneo). */
export class BuscaRecusada extends Error {}

/** O endereço de verdade de um resultado (o DuckDuckGo às vezes embrulha em /l/?uddg=). */
function enderecoDoResultado(href: string): string | undefined {
  const bruto = href.replace(/&amp;/g, "&");
  try {
    const url = new URL(bruto, "https://duckduckgo.com");
    const destino = url.searchParams.get("uddg");
    if (destino) return destino;
    if (url.hostname.endsWith("duckduckgo.com")) return undefined; // anúncio (y.js) ou página interna
    return url.toString();
  } catch {
    return undefined;
  }
}

/** Os resultados da página de busca em HTML simples, sem os anúncios. */
export function resultadosDoDuckDuckGo(html: string, limite = 6): ResultadoBusca[] {
  const resultados: ResultadoBusca[] = [];
  const blocos = html.split(/<div[^>]+class="result results_links/).slice(1);
  for (const bloco of blocos) {
    if (/^[^>]*result--ad/.test(bloco)) continue;
    const link = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(bloco);
    if (!link) continue;
    const url = enderecoDoResultado(link[1]!);
    if (!url || resultados.some((r) => r.url === url)) continue;
    const trecho = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(bloco)?.[1] ?? "";
    resultados.push({ titulo: textoDoHtml(link[2]!), url, trecho: textoDoHtml(trecho).slice(0, 600) });
    if (resultados.length >= limite) break;
  }
  return resultados;
}

// Uma busca por vez, com um intervalo, e a memória das últimas (D41).
const INTERVALO_MS = Number(process.env.HUBAGENTES_BUSCA_INTERVALO_MS ?? 1500);
const MEMORIA_MS = 10 * 60_000;
let fila: Promise<unknown> = Promise.resolve();
let ultimaBusca = 0;
const memoria = new Map<string, { em: number; resultados: ResultadoBusca[] }>();

/** Busca aberta: o DuckDuckGo, sem conta e sem chave. */
export async function buscarNoDuckDuckGo(consulta: string, buscar: Buscar = fetch): Promise<ResultadoBusca[]> {
  const chaveDaMemoria = consulta.trim().toLowerCase().replace(/\s+/g, " ");
  const lembrada = memoria.get(chaveDaMemoria);
  if (lembrada && Date.now() - lembrada.em < MEMORIA_MS) return lembrada.resultados;
  const vez = fila.then(async () => {
    const espera = ultimaBusca + INTERVALO_MS - Date.now();
    if (espera > 0) await new Promise((pronto) => setTimeout(pronto, espera));
    ultimaBusca = Date.now();
    let resposta: Response;
    try {
      resposta = await buscar(`${BASE_BUSCA_ABERTA}/html/`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "hubagentes (agente de pesquisa)", Accept: "text/html" },
        body: new URLSearchParams({ q: consulta, kl: "br-pt" }).toString(),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new Error("A busca não respondeu: confira a internet.");
    }
    if (resposta.status === 202 || resposta.status === 403 || resposta.status === 429) throw new BuscaRecusada("o DuckDuckGo pediu uma pausa");
    if (!resposta.ok) throw new Error(`A busca falhou (${resposta.status}).`);
    const html = await resposta.text();
    const resultados = resultadosDoDuckDuckGo(html);
    // Página sem resultados e sem o aviso de "nada encontrado": é a tela de bloqueio.
    if (!resultados.length && !/no-results|Nenhum resultado|No results/i.test(html) && /anomaly|captcha|challenge/i.test(html)) {
      throw new BuscaRecusada("o DuckDuckGo pediu uma pausa");
    }
    return resultados;
  });
  fila = vez.catch(() => undefined);
  const resultados = await vez;
  memoria.set(chaveDaMemoria, { em: Date.now(), resultados });
  if (memoria.size > 50) memoria.delete(memoria.keys().next().value!);
  return resultados;
}

/** Esquece as buscas lembradas (para os testes). */
export function esquecerBuscas() {
  memoria.clear();
  ultimaBusca = 0;
}

/**
 * Busca na web (D41, D44): a Tavily com a conta da pessoa; sem conta, a Tavily sem chave; se ela
 * falhar, o DuckDuckGo. Sem nenhuma configuração, funciona.
 */
export async function buscarNaWeb(consulta: string, op: { chave?: string | undefined; buscar?: Buscar } = {}): Promise<Busca> {
  let aviso: string | undefined;
  if (op.chave || semChaveLigado()) {
    try {
      return { fonte: op.chave ? "Tavily" : "Tavily (sem conta)", ...(await buscarNaTavily(consulta, op.chave, op.buscar)) };
    } catch (erro) {
      aviso = `a Tavily falhou (${erro instanceof Error ? erro.message.replace(/\.$/, "") : String(erro)}), e a busca foi pelo DuckDuckGo`;
    }
  }
  try {
    return { fonte: "DuckDuckGo", resultados: await buscarNoDuckDuckGo(consulta, op.buscar), ...(aviso ? { aviso } : {}) };
  } catch (erro) {
    if (erro instanceof BuscaRecusada) {
      throw new Error(
        op.chave
          ? "A busca não deu certo agora: a Tavily falhou e o DuckDuckGo pediu uma pausa. Tente de novo em alguns minutos."
          : "O DuckDuckGo pediu uma pausa (muitas buscas seguidas). Tente de novo em alguns minutos. Se a equipe busca muito, dá para ligar a Tavily (opcional, grátis) em Ferramentas > Busca na web.",
      );
    }
    throw erro;
  }
}
