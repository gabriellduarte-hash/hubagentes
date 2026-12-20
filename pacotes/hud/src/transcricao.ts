/**
 * D114: a conversa como num CLI. Os eventos da conversa viram blocos na ordem em que aconteceram:
 * o que a pessoa pediu, a resposta da IA, o plano, e cada execução com as etapas dela (as ações, os
 * arquivos mudados, os pedidos de confirmação e a entrega). Puro: os testes usam.
 */
import {
  comandoLimpo,
  type EstadoDaEtapa,
  type EstadoDaExecucao,
  type EventoDaSessao,
  type EventoDaSessaoDe,
  execucoesDaSessao,
  type MudancasDaEtapa,
  mudancasDaEtapa,
  type OndeResolver,
  type PlanoDaSessao,
  planosDaSessao,
  type Provedor,
  resumoDoComando,
  soOsRotulos,
} from "@hubagentes/nucleo";
import { nomeDaIa } from "./ias";

/**
 * Aonde a pessoa vai resolver: as IAs ou as ferramentas. As conversas de antes da D117 só conhecem
 * "conectar": a falta de um conector (e-mail, GitHub, Google, MCP) aparece no texto.
 */
export const ondeResolver = (ir: OndeResolver | undefined, texto: string): OndeResolver | undefined =>
  ir === "conectar" && !/\bem IAs\b/.test(texto) && /e-?mail|github(?! models)|google|\bmcp\b/i.test(texto) ? "ferramentas" : ir;

/** A resposta da pessoa a um pedido ("tudo": Permitir tudo nesta conversa). */
export type Resposta = boolean | "tudo" | undefined;

export type LinhaDaEtapa =
  | {
      tipo: "acao";
      id: string;
      verbo: string;
      /** Uma linha só; `mais`: quantas ficaram de fora (o comando inteiro está no `detalhe`). */
      resto: string;
      mais?: number | undefined;
      ok: boolean;
      detalhe?: string | undefined;
      saida?: string | undefined;
      /** O arquivo que a ação usou (abre com um clique). */
      arquivo?: string | undefined;
    }
  | { tipo: "arquivo"; id: string; verbo: string; caminho: string; mais?: number | undefined; menos?: number | undefined }
  | { tipo: "pedido"; id: string; pedido: EventoDaSessaoDe<"pedido">; resposta?: Resposta }
  | { tipo: "nota"; id: string; texto: string; mudancas?: MudancasDaEtapa | undefined; ir?: OndeResolver | undefined }
  /** A etapa não terminou: o que faltou, o que a IA escreveu e o que ela já tinha mudado. */
  | { tipo: "falha"; id: string; texto: string; parcial?: string | undefined; mudancas?: MudancasDaEtapa | undefined; ir?: OndeResolver | undefined }
  | { tipo: "de_novo"; id: string; texto: string };

export interface EtapaNaTela {
  tipo: "etapa";
  id: string;
  etapa: string;
  n: number;
  titulo: string;
  provedor?: Provedor | undefined;
  modelo?: string | undefined;
  linhas: LinhaDaEtapa[];
  afazeres?: EventoDaSessaoDe<"afazeres">["itens"] | undefined;
}

export type ParteDaExecucao =
  | EtapaNaTela
  | { tipo: "recado"; id: string; texto: string }
  | { tipo: "pedido"; id: string; pedido: EventoDaSessaoDe<"pedido">; resposta?: Resposta }
  | { tipo: "nota"; id: string; texto: string };

export type BlocoDaConversa =
  | { tipo: "voce"; id: string; texto: string; arquivos: string[] }
  | { tipo: "ia"; id: string; texto: string; provedor: Provedor; modelo: string; erro?: string | undefined }
  | { tipo: "plano"; id: string; plano: PlanoDaSessao; ativo: boolean }
  | { tipo: "execucao"; id: string; execucao: EstadoDaExecucao; partes: ParteDaExecucao[] }
  | { tipo: "pedido"; id: string; pedido: EventoDaSessaoDe<"pedido">; resposta?: Resposta }
  | { tipo: "nota"; id: string; texto: string; desfeito?: boolean | undefined; ir?: OndeResolver | undefined };

/** As ferramentas que mudam um arquivo: viram a linha "Criou/Editou caminho +n −m". */
const DE_ARQUIVO = new Set(["salvar_arquivo", "editar_codigo", "editar_arquivo", "apagar_arquivo"]);

/** "Leu vendas.xlsx (1.204 caracteres)" → o verbo e o resto. */
export function separarVerbo(resumo: string): { verbo: string; resto: string } {
  const m = /^(\S+)\s+([\s\S]*)$/.exec(resumo.trim());
  return m ? { verbo: m[1]!, resto: m[2]! } : { verbo: resumo.trim(), resto: "" };
}

export function linhaDaAcao(e: EventoDaSessaoDe<"acao">): LinhaDaEtapa {
  if (e.ok && DE_ARQUIVO.has(e.equivalente) && e.alvo) {
    const verbo = e.mais !== undefined ? (e.equivalente === "salvar_arquivo" && !e.menos ? "Criou" : "Editou") : separarVerbo(e.resumo).verbo;
    return { tipo: "arquivo", id: e.id, verbo, caminho: e.alvo, mais: e.mais, menos: e.menos };
  }
  const saida = /^saiu com o código 0$/.test(e.saida?.trim() ?? "") ? undefined : e.saida;
  const { verbo, resto } = separarVerbo(e.resumo);
  // D115: um comando numa linha, sem o terminal em volta (os de antes da D115 ainda vêm com ele).
  if (DE_TERMINAL.has(e.equivalente) && verbo === "Rodou") {
    const m = /^`([\s\S]*?)`(?:\s+\(\+(\d+) linhas?\))?$/.exec(resto);
    const escrito = m?.[1] ?? resto.replace(/^`|`$/g, "");
    if (e.detalhe || m?.[2]) return { tipo: "acao", id: e.id, verbo, resto: escrito, mais: Number(m?.[2]) || undefined, ok: e.ok, detalhe: e.detalhe, saida };
    const { linha, mais } = resumoDoComando(escrito);
    const limpo = comandoLimpo(escrito);
    return { tipo: "acao", id: e.id, verbo, resto: linha, mais: mais || undefined, ok: e.ok, ...(limpo !== linha ? { detalhe: limpo } : {}), saida };
  }
  const [primeira = "", ...outras] = resto.split("\n");
  return {
    tipo: "acao",
    id: e.id,
    verbo,
    resto: primeira.replace(/`/g, ""),
    ok: e.ok,
    detalhe: e.detalhe ?? (outras.some((l) => l.trim()) ? outras.join("\n").trim() : undefined),
    saida,
    ...(e.ok && e.alvo && USAM_ARQUIVO.has(e.equivalente) ? { arquivo: e.alvo } : {}),
  };
}

/** As ferramentas que leem ou fazem um arquivo (a linha abre ele). */
const USAM_ARQUIVO = new Set(["ler_arquivo", "ler_codigo", "consultar_dados", "fazer_grafico"]);
const DE_TERMINAL = new Set(["terminal", "git"]);
/** As que escrevem: o que elas salvaram pode abrir mesmo fora da pasta da conversa. */
const ESCREVEM = new Set(["salvar_arquivo", "editar_codigo", "fazer_grafico"]);

/** As cópias já desfeitas. */
/** D126: um arquivo desfeito sozinho entra no mesmo conjunto das cópias desfeitas, com esta chave. */
export const chaveDoDesfeito = (copia: string, caminho: string) => `${copia}\u0000${caminho}`;
/** As cópias desfeitas inteiras (o id) e os arquivos desfeitos um por um (chaveDoDesfeito). */
export const copiasDesfeitas = (eventos: readonly EventoDaSessao[]) =>
  new Set(eventos.flatMap((e) => (e.tipo === "desfeito" ? (e.arquivos ? e.arquivos.map((a) => chaveDoDesfeito(e.copia, a)) : [e.copia]) : [])));

/**
 * D115: os arquivos que a conversa fez, por cada jeito de escrever o nome (o caminho inteiro, a
 * partir da pasta, ou só o nome, quando não se repete): o painel acha eles no texto das IAs.
 */
export function arquivosDaConversa(eventos: readonly EventoDaSessao[], pasta = ""): Map<string, string> {
  const desfeitas = copiasDesfeitas(eventos);
  const caminhos = new Set<string>();
  for (const e of eventos) {
    if (e.tipo === "acao" && e.ok && e.alvo && ESCREVEM.has(e.equivalente)) caminhos.add(e.alvo);
    if ((e.tipo === "entrega" || e.tipo === "falha" || e.tipo === "nota") && e.mudancas) {
      for (const a of e.mudancas.arquivos) {
        const desfeito = desfeitas.has(e.mudancas.copia) || desfeitas.has(chaveDoDesfeito(e.mudancas.copia, a.caminho));
        if (a.tipo === "apagado" || (a.tipo === "criado" && desfeito)) caminhos.delete(a.caminho);
        else caminhos.add(a.caminho);
      }
    }
  }
  const nomes = new Map<string, string>();
  const repetidos = new Set<string>();
  const barra = pasta.includes("\\") ? "\\" : "/";
  const iguais = (a: string, b: string) => a.replace(/\\/g, "/") === b.replace(/\\/g, "/");
  for (const c of caminhos) {
    for (const forma of [c, c.replace(/\\/g, "/"), c.replace(/\//g, "\\")]) nomes.set(forma, c);
    if (pasta && !/^(?:~|[A-Za-z]:|[\\/])/.test(c)) {
      const inteiro = `${pasta}${barra}${c}`;
      for (const forma of [inteiro.replace(/\\/g, "/"), inteiro.replace(/\//g, barra)]) nomes.set(forma, c);
    }
    const nome = c.split(/[\\/]/).at(-1) ?? c;
    const ja = nomes.get(nome);
    if (ja !== undefined && !iguais(ja, c)) repetidos.add(nome);
    else nomes.set(nome, c);
  }
  // Dois arquivos com o mesmo nome em pastas diferentes: só o caminho diz qual é.
  for (const n of repetidos) if (![...caminhos].some((c) => c === n)) nomes.delete(n);
  return nomes;
}

/** Os blocos da conversa, na ordem. Um plano aparece uma vez (no lugar do primeiro evento), na versão mais nova. */
export function blocosDaConversa(eventos: readonly EventoDaSessao[]): BlocoDaConversa[] {
  const planos = planosDaSessao(eventos);
  const ultimoPlano = [...planos.values()].at(-1);
  const execucoes = new Map(execucoesDaSessao(eventos).map((x) => [x.id, x]));
  const respostas = new Map<string, boolean | "tudo">();
  for (const e of eventos) if (e.tipo === "decisao") respostas.set(e.pedido, e.permitiu && e.tudo ? "tudo" : e.permitiu);

  const blocos: BlocoDaConversa[] = [];
  const planosVistos = new Set<string>();
  const blocoDaExecucao = new Map<string, Extract<BlocoDaConversa, { tipo: "execucao" }>>();
  const etapaNaTela = new Map<string, EtapaNaTela>();
  /** As execuções com um recado que ainda não chegou a nenhuma etapa. */
  const recados = new Set<string>();

  const parteDaEtapa = (b: Extract<BlocoDaConversa, { tipo: "execucao" }>, etapa: string): EtapaNaTela => {
    const chave = `${b.id}/${etapa}`;
    let p = etapaNaTela.get(chave);
    if (!p) {
      const doPlano = b.execucao.plano?.etapas.findIndex((x) => x.id === etapa) ?? -1;
      p = {
        tipo: "etapa",
        id: chave,
        etapa,
        n: doPlano >= 0 ? doPlano + 1 : b.partes.filter((x) => x.tipo === "etapa").length + 1,
        titulo: b.execucao.etapas.find((x) => x.id === etapa)?.titulo ?? etapa,
        linhas: [],
      };
      etapaNaTela.set(chave, p);
      b.partes.push(p);
    }
    return p;
  };

  for (const e of eventos) {
    switch (e.tipo) {
      case "voce":
        blocos.push({ tipo: "voce", id: e.id, texto: e.texto, arquivos: (e.arquivos ?? []).map((a) => a.nome) });
        continue;
      case "ia":
        blocos.push({ tipo: "ia", id: e.id, texto: e.texto, provedor: e.provedor, modelo: e.modelo, erro: e.erro });
        continue;
      case "plano":
        if (planosVistos.has(e.plano.id)) continue;
        planosVistos.add(e.plano.id);
        {
          const atual = planos.get(e.plano.id) ?? e.plano;
          blocos.push({ tipo: "plano", id: e.id, plano: atual, ativo: atual.estado === "proposto" && ultimoPlano?.id === atual.id });
        }
        continue;
      case "execucao": {
        const execucao = execucoes.get(e.execucao);
        if (!execucao) continue;
        const b = { tipo: "execucao" as const, id: e.execucao, execucao, partes: [] as ParteDaExecucao[] };
        blocoDaExecucao.set(e.execucao, b);
        blocos.push(b);
        continue;
      }
      case "desfeito":
        blocos.push({ tipo: "nota", id: e.id, texto: e.texto, desfeito: true });
        continue;
      case "decisao":
        continue;
    }
    const b = "execucao" in e && e.execucao ? blocoDaExecucao.get(e.execucao) : undefined;
    if (!b) {
      if (e.tipo === "pedido") blocos.push({ tipo: "pedido", id: e.id, pedido: e, resposta: respostas.get(e.pedido) });
      else if (e.tipo === "nota") blocos.push({ tipo: "nota", id: e.id, texto: e.texto, ir: ondeResolver(e.ir, e.texto) });
      continue;
    }
    switch (e.tipo) {
      case "etapa": {
        const ja = etapaNaTela.has(`${b.id}/${e.etapa}`);
        const p = parteDaEtapa(b, e.etapa);
        if (ja) {
          p.linhas.push({
            tipo: "de_novo",
            id: e.id,
            texto: e.retomada ? (recados.has(e.execucao) ? "Continuou com o seu recado" : "Continuou de onde estava") : `De novo, em ${nomeDaIa(e.provedor)}${e.modelo ? ` · ${e.modelo}` : ""}`,
          });
        }
        recados.delete(e.execucao);
        p.provedor = e.provedor;
        p.modelo = e.modelo;
        break;
      }
      case "acao":
        parteDaEtapa(b, e.etapa).linhas.push(linhaDaAcao(e));
        break;
      case "afazeres":
        parteDaEtapa(b, e.etapa).afazeres = e.itens;
        break;
      case "pedido":
        if (e.etapa) parteDaEtapa(b, e.etapa).linhas.push({ tipo: "pedido", id: e.id, pedido: e, resposta: respostas.get(e.pedido) });
        else b.partes.push({ tipo: "pedido", id: e.id, pedido: e, resposta: respostas.get(e.pedido) });
        break;
      case "recado":
        recados.add(e.execucao);
        b.partes.push({ tipo: "recado", id: e.id, texto: e.texto });
        break;
      case "nota":
        if (e.etapa) parteDaEtapa(b, e.etapa).linhas.push({ tipo: "nota", id: e.id, texto: e.texto, mudancas: e.mudancas, ir: ondeResolver(e.ir, e.texto) });
        else b.partes.push({ tipo: "nota", id: e.id, texto: e.texto });
        break;
      case "entrega":
        parteDaEtapa(b, e.etapa);
        break;
      case "falha":
        parteDaEtapa(b, e.etapa).linhas.push({ tipo: "falha", id: e.id, texto: e.mensagem, parcial: e.texto, mudancas: e.mudancas, ir: ondeResolver(e.ir, e.mensagem) });
        break;
    }
  }
  return blocos;
}

/** A última execução (a que o cabeçalho mostra). */
export const ultimaExecucao = (eventos: readonly EventoDaSessao[]) => execucoesDaSessao(eventos).at(-1);

/**
 * D117: "junto com a 3", "junto com a 2 e a 4": as etapas que rodam ao mesmo tempo que esta (as do
 * mesmo nível). Vazio quando ela roda sozinha.
 */
export function juntoCom(etapas: readonly { id: string; depois_de: readonly string[] }[], id: string): string {
  const nivel = niveisDasEtapas(etapas);
  const outras = etapas.flatMap((e, i) => (e.id !== id && nivel.get(e.id) === nivel.get(id) ? [`a ${i + 1}`] : []));
  return outras.length ? `junto com ${new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(outras)}` : "";
}

/** O nível de cada etapa: 0 começa logo; as do mesmo nível rodam juntas. */
function niveisDasEtapas(etapas: readonly { id: string; depois_de: readonly string[] }[]): Map<string, number> {
  const nivel = new Map<string, number>();
  for (const e of etapas) nivel.set(e.id, e.depois_de.length ? Math.max(...e.depois_de.map((d) => nivel.get(d) ?? 0)) + 1 : 0);
  return nivel;
}

/** D117: as etapas que dão o resultado (nenhuma outra depende delas): a entrega delas fecha a conversa. */
export function etapasFinais(x: EstadoDaExecucao): EstadoDaEtapa[] {
  const usadas = new Set((x.plano?.etapas ?? []).flatMap((e) => e.depois_de));
  const finais = x.etapas.filter((e) => !usadas.has(e.id));
  return (x.plano ? finais : x.etapas.slice(-1)).filter((e) => e.entrega);
}

/** D116: quem fez o quê: "Codex: etapas 1, 3 e 4 · Claude Code: etapa 2". Vazio com uma etapa só. */
export function quemFez(etapas: readonly Pick<EstadoDaEtapa, "provedor">[]): string {
  if (etapas.length < 2) return "";
  const porIa = new Map<Provedor, string[]>();
  etapas.forEach((e, i) => {
    if (e.provedor) porIa.set(e.provedor, [...(porIa.get(e.provedor) ?? []), String(i + 1)]);
  });
  const lista = new Intl.ListFormat("pt-BR", { type: "conjunction" });
  return [...porIa].map(([p, n]) => `${nomeDaIa(p)}: ${n.length === 1 ? "etapa" : "etapas"} ${lista.format(n)}`).join(" · ");
}

/**
 * Quantos arquivos a execução mudou (o rodapé do terminal), cada um uma vez: etapas que rodam juntas
 * na mesma pasta veem as mudanças umas das outras. As desfeitas não contam.
 */
export function arquivosMudados(x: EstadoDaExecucao, desfeitas: ReadonlySet<string> = new Set()): number {
  const caminhos = new Set<string>();
  let semLista = 0;
  for (const m of x.etapas.flatMap(mudancasDaEtapa)) {
    if (desfeitas.has(m.copia)) continue;
    for (const a of m.arquivos) if (!desfeitas.has(chaveDoDesfeito(m.copia, a.caminho))) caminhos.add(a.caminho);
    semLista += Math.max(0, m.total - m.arquivos.length);
  }
  return caminhos.size + semLista;
}

/** Os documentos primeiro; os scripts que a IA fez no caminho, depois. */
const DOCUMENTOS = ["pdf", "xlsx", "docx", "pptx", "html", "csv", "md", "svg", "png", "jpg", "jpeg", "txt", "json"];
const ordemDoArquivo = (c: string) => {
  const i = DOCUMENTOS.indexOf(/\.(\w+)$/.exec(c)?.[1]?.toLowerCase() ?? "");
  return i < 0 ? DOCUMENTOS.length : i;
};

/** D115: os arquivos que a execução deixou na pasta, para abrir no fim (sem os desfeitos e apagados). */
export function arquivosDaExecucao(x: EstadoDaExecucao, desfeitas: ReadonlySet<string> = new Set()): string[] {
  const caminhos = new Set<string>();
  for (const m of x.etapas.flatMap(mudancasDaEtapa)) {
    if (desfeitas.has(m.copia)) continue;
    for (const a of m.arquivos) {
      if (desfeitas.has(chaveDoDesfeito(m.copia, a.caminho))) continue;
      if (a.tipo === "apagado") caminhos.delete(a.caminho);
      else caminhos.add(a.caminho);
    }
  }
  return [...caminhos].sort((a, b) => ordemDoArquivo(a) - ordemDoArquivo(b));
}

/** "41 s", "2 min 05 s", "1 h 02 min". */
export function duracao(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${String(s % 60).padStart(2, "0")} s`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Um rótulo curto da etapa para as pílulas do cabeçalho ("Calcular os totais da semana" → "Calcular os totais"). */
export function rotuloCurto(titulo: string): string {
  const palavras = titulo.trim().split(/\s+/);
  let saida = "";
  for (const p of palavras) {
    if ((saida + " " + p).trim().length > 24) break;
    saida = (saida + " " + p).trim();
  }
  // Cortado no meio, não termina numa palavra de ligação ("Comparar preços e").
  if (saida.length < titulo.trim().length) saida = saida.replace(/(?:\s+(?:a|à|ao|aos|as|às|o|os|e|ou|um|uma|de|do|da|dos|das|em|no|na|nos|nas|para|pra|por|pelo|pela|com|sem|que))+$/i, "");
  return saida || titulo.slice(0, 24);
}

/** A primeira frase (ou linha) de um texto, sem marcas de Markdown (os nomes de arquivo ficam inteiros). */
export function primeiraFrase(texto: string, limite = 160): string {
  const linha =
    texto
      .split("\n")
      .map((l) =>
        soOsRotulos(l)
          .replace(/^[#>*\-\s|]+/, "")
          .replace(/[*`]/g, "")
          .replace(/(^|[^\w])_{1,2}([^_\s](?:[^_]*[^_\s])?)_{1,2}(?!\w)/g, "$1$2")
          .trim(),
      )
      .find((l) => l.length > 0) ?? "";
  const frase = /^(.+?[.!?])(\s|$)/.exec(linha)?.[1] ?? linha;
  return frase.length > limite ? `${frase.slice(0, limite - 1).trimEnd()}…` : frase;
}
