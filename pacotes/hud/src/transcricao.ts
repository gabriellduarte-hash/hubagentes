/**
 * D114: a conversa como num CLI. Os eventos da conversa viram blocos na ordem em que aconteceram:
 * o que a pessoa pediu, a resposta da IA, o plano, e cada execução com as etapas dela (as ações, os
 * arquivos mudados, os pedidos de confirmação e a entrega). Puro: os testes usam.
 */
import {
  type EstadoDaExecucao,
  type EventoDaSessao,
  type EventoDaSessaoDe,
  execucoesDaSessao,
  type PlanoDaSessao,
  planosDaSessao,
  type Provedor,
} from "@hubagentes/nucleo";

export type LinhaDaEtapa =
  | { tipo: "acao"; id: string; verbo: string; resto: string; ok: boolean; saida?: string | undefined }
  | { tipo: "arquivo"; id: string; verbo: string; caminho: string; mais?: number | undefined; menos?: number | undefined }
  | { tipo: "pedido"; id: string; pedido: EventoDaSessaoDe<"pedido">; resposta?: boolean | undefined }
  | { tipo: "nota"; id: string; texto: string }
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
  | { tipo: "pedido"; id: string; pedido: EventoDaSessaoDe<"pedido">; resposta?: boolean | undefined }
  | { tipo: "nota"; id: string; texto: string };

export type BlocoDaConversa =
  | { tipo: "voce"; id: string; texto: string; arquivos: string[] }
  | { tipo: "ia"; id: string; texto: string; provedor: Provedor; modelo: string; erro?: string | undefined }
  | { tipo: "plano"; id: string; plano: PlanoDaSessao; ativo: boolean }
  | { tipo: "execucao"; id: string; execucao: EstadoDaExecucao; partes: ParteDaExecucao[] }
  | { tipo: "pedido"; id: string; pedido: EventoDaSessaoDe<"pedido">; resposta?: boolean | undefined }
  | { tipo: "nota"; id: string; texto: string; desfeito?: boolean | undefined };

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
  const { verbo, resto } = separarVerbo(e.resumo);
  return { tipo: "acao", id: e.id, verbo, resto, ok: e.ok, saida: e.saida };
}

/** Os blocos da conversa, na ordem. Um plano aparece uma vez (no lugar do primeiro evento), na versão mais nova. */
export function blocosDaConversa(eventos: readonly EventoDaSessao[]): BlocoDaConversa[] {
  const planos = planosDaSessao(eventos);
  const ultimoPlano = [...planos.values()].at(-1);
  const execucoes = new Map(execucoesDaSessao(eventos).map((x) => [x.id, x]));
  const respostas = new Map<string, boolean>();
  for (const e of eventos) if (e.tipo === "decisao") respostas.set(e.pedido, e.permitiu);

  const blocos: BlocoDaConversa[] = [];
  const planosVistos = new Set<string>();
  const blocoDaExecucao = new Map<string, Extract<BlocoDaConversa, { tipo: "execucao" }>>();
  const etapaNaTela = new Map<string, EtapaNaTela>();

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
      else if (e.tipo === "nota") blocos.push({ tipo: "nota", id: e.id, texto: e.texto });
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
            texto: e.retomada ? "Continuou com o seu recado" : `De novo, em ${nomeCurto(e.provedor)}${e.modelo ? ` · ${e.modelo}` : ""}`,
          });
        }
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
        b.partes.push({ tipo: "recado", id: e.id, texto: e.texto });
        break;
      case "nota":
        if (e.etapa) parteDaEtapa(b, e.etapa).linhas.push({ tipo: "nota", id: e.id, texto: e.texto });
        else b.partes.push({ tipo: "nota", id: e.id, texto: e.texto });
        break;
      case "entrega":
      case "falha":
        parteDaEtapa(b, e.etapa);
        break;
    }
  }
  return blocos;
}

const NOMES: Partial<Record<Provedor, string>> = { codex: "Codex", claude_code: "Claude Code", antigravity: "Antigravity", acp: "Agente ACP", ollama: "Ollama" };
const nomeCurto = (p: Provedor) => NOMES[p] ?? p;

/** A última execução (a que o cabeçalho e a vista Etapas mostram). */
export const ultimaExecucao = (eventos: readonly EventoDaSessao[]) => execucoesDaSessao(eventos).at(-1);

/**
 * Quantos arquivos a execução mudou (o rodapé do terminal), cada um uma vez: etapas que rodam juntas
 * na mesma pasta veem as mudanças umas das outras. As desfeitas não contam.
 */
export function arquivosMudados(x: EstadoDaExecucao, desfeitas: ReadonlySet<string> = new Set()): number {
  const caminhos = new Set<string>();
  let semLista = 0;
  for (const e of x.etapas) {
    if (!e.mudancas || desfeitas.has(e.mudancas.copia)) continue;
    for (const a of e.mudancas.arquivos) caminhos.add(a.caminho);
    semLista += Math.max(0, e.mudancas.total - e.mudancas.arquivos.length);
  }
  return caminhos.size + semLista;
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
    if ((saida + " " + p).trim().length > 20) break;
    saida = (saida + " " + p).trim();
  }
  return saida || titulo.slice(0, 20);
}

/** A primeira frase (ou linha) de um texto, sem marcas de Markdown. */
export function primeiraFrase(texto: string, limite = 160): string {
  const linha =
    texto
      .split("\n")
      .map((l) => l.replace(/^[#>*\-\s|]+/, "").replace(/[*_`]/g, "").trim())
      .find((l) => l.length > 0) ?? "";
  const frase = /^(.+?[.!?])(\s|$)/.exec(linha)?.[1] ?? linha;
  return frase.length > limite ? `${frase.slice(0, limite - 1).trimEnd()}…` : frase;
}
