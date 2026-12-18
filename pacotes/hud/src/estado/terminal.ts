/**
 * Etapa 45: a execução como no terminal. Tudo sai do que a conversa já guarda (os usos de
 * ferramenta, as entregas, as notas da cópia) e do trabalho ao vivo de cada etapa (os afazeres, o
 * contexto). Aqui só se monta o que a tela mostra; o desenho fica em TerminalDaExecucao.
 */
import { type Afazer, cartaoDoUso, type ContextoOcupado, type Evento } from "@hubagentes/nucleo";
import { type Atividade, type BlocoExecucao, duracao } from "./atividade";

export type EstadoDaAcao = "ok" | "falhou" | "cancelado" | "bloqueado";

/** Uma linha do que a IA fez ("Leu vendas.csv", "Editou totais.py +12 −3"). */
export interface AcaoNoTerminal {
  id: string;
  texto: string;
  estado: EstadoDaAcao;
  mais?: number | undefined;
  menos?: number | undefined;
  /** A saída do comando, ou o diff, recolhidos. */
  detalhe?: { rotulo: string; texto: string } | undefined;
  /** Um arquivo para abrir no visualizador. */
  arquivo?: string | undefined;
  /** Etapa 46: o recado da pessoa, na ordem em que chegou (como a mensagem dela num CLI). */
  recado?: boolean | undefined;
}

export interface EtapaNoTerminal {
  noId: string;
  tipo: Atividade["tipo"];
  /** "Etapa 2" (só as partes contam). */
  numero?: number | undefined;
  titulo: string;
  status: Atividade["status"];
  /** "Codex · gpt-5" (de quem fez, ou de quem está fazendo). */
  via?: string | undefined;
  tempo?: string | undefined;
  acoes: AcaoNoTerminal[];
  afazeres: readonly Afazer[];
  /** O que a IA respondeu por último nesta etapa (a entrega). */
  texto?: string | undefined;
  contexto?: ContextoOcupado | undefined;
}

/** O que a tela precisa do trabalho ao vivo de uma etapa. */
export interface TrabalhoNoTerminal {
  via: string;
  afazeres?: readonly Afazer[] | undefined;
  contexto?: ContextoOcupado | undefined;
}

const ESTADOS: Record<ReturnType<typeof cartaoDoUso>["estado"], EstadoDaAcao> = {
  concluido: "ok",
  falhou: "falhou",
  cancelado: "cancelado",
  bloqueado: "bloqueado",
  // Os de agora não ficam gravados: estes não aparecem num uso gravado.
  pendente: "ok",
  preparando: "ok",
  executando: "ok",
  aguardando_aprovacao: "ok",
};

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Um uso de ferramenta gravado, como linha do terminal. */
export function acaoDoUso(e: Evento): AcaoNoTerminal {
  const c = cartaoDoUso(e);
  // A saída do comando ou o diff; num arquivo criado, o conteúdo dele.
  const bruto = c.detalhes.find((d) => d.rotulo === "Saída") ?? c.detalhes.find((d) => d.rotulo === "Diff") ?? (c.ferramenta === "salvar_arquivo" ? c.detalhes.find((d) => d.rotulo === "Mais") : undefined);
  const detalhe = bruto && { rotulo: bruto.rotulo === "Mais" ? "Conteúdo" : bruto.rotulo, texto: bruto.texto };
  return {
    id: e.id,
    texto: c.resumo,
    estado: ESTADOS[c.estado],
    mais: numero(e.dados?.mais),
    menos: numero(e.dados?.menos),
    ...(detalhe ? { detalhe } : {}),
    ...(c.arquivo ? { arquivo: c.arquivo } : {}),
  };
}

/** Etapa 46: o recado da pessoa durante a execução (uma nota com `dados.recado`). */
export const ehRecado = (e: Pick<Evento, "tipo" | "dados">) => e.tipo === "nota" && typeof e.dados?.recado === "string";

const acaoDoRecado = (e: Evento): AcaoNoTerminal => ({ id: e.id, texto: String(e.dados?.recado), estado: "ok", recado: true });

const afazeresDe = (bruto: unknown): Afazer[] =>
  Array.isArray(bruto)
    ? bruto.flatMap((a) => {
        const x = (a ?? {}) as Partial<Afazer>;
        return typeof x.texto === "string" && (x.estado === "falta" || x.estado === "fazendo" || x.estado === "feito") ? [{ texto: x.texto, estado: x.estado }] : [];
      })
    : [];

const contextoDe = (bruto: unknown): ContextoOcupado | undefined => {
  const c = (bruto ?? {}) as Partial<ContextoOcupado>;
  const usados = numero(c.usados);
  return usados ? { usados, ...(numero(c.janela) ? { janela: c.janela } : {}) } : undefined;
};

/**
 * As etapas da execução, na ordem, como seções do terminal. `trabalhoDe`: o trabalho ao vivo da
 * etapa (com o hub), que traz a IA, os afazeres e o contexto de agora.
 */
export function etapasNoTerminal(bloco: BlocoExecucao, agora: Date, trabalhoDe: (noId: string) => TrabalhoNoTerminal | undefined): EtapaNoTerminal[] {
  let partes = 0;
  return bloco.atividades.map((a) => {
    const ehParte = a.tipo === "parte";
    if (ehParte) partes++;
    const trabalho = a.status === "trabalhando" ? trabalhoDe(a.noId) : undefined;
    const entrega = a.eventos.findLast((e) => e.tipo === "entrega");
    const tempo = a.inicio && (a.fim || a.status === "trabalhando") ? duracao(a.inicio, a.fim ?? agora) : undefined;
    return {
      noId: a.noId,
      tipo: a.tipo,
      numero: ehParte ? partes : undefined,
      titulo: a.nome,
      status: a.status,
      via: trabalho?.via ?? a.via,
      tempo,
      // O que a IA fez e os recados da pessoa, na ordem em que aconteceram.
      acoes: a.eventos.flatMap((e) => (e.tipo === "ferramenta" ? [acaoDoUso(e)] : ehRecado(e) ? [acaoDoRecado(e)] : [])),
      afazeres: trabalho?.afazeres ?? afazeresDe(entrega?.dados?.afazeres),
      texto: entrega?.texto,
      contexto: trabalho?.contexto ?? contextoDe(entrega?.dados?.contexto),
    };
  });
}

/** "23% do contexto", ou "6,1 mil tokens de contexto" quando a janela não é conhecida. */
export function textoDoContexto(c: ContextoOcupado | undefined): string | undefined {
  if (!c?.usados) return undefined;
  if (c.janela) return `${Math.max(1, Math.min(100, Math.round((c.usados / c.janela) * 100)))}% do contexto`;
  const mil = c.usados / 1000;
  return `${mil.toLocaleString("pt-BR", { maximumFractionDigits: mil < 10 ? 1 : 0 })} mil tokens de contexto`;
}

const FERRAMENTAS_QUE_MUDAM = new Set(["salvar_arquivo", "editar_codigo"]);

/**
 * Os arquivos que a execução mudou: os da cópia das pastas (o que mudou de verdade no disco) e, sem
 * cópia, os que as ferramentas salvaram ou editaram.
 */
export function arquivosMudados(bloco: BlocoExecucao): number {
  const nomes = new Set<string>();
  let daCopia = 0;
  for (const a of bloco.atividades) {
    for (const e of a.eventos) {
      const copia = e.tipo === "nota" ? (e.dados?.copia as { pastas?: { mudancas?: { arquivo?: string }[]; total?: number }[] } | undefined) : undefined;
      if (copia?.pastas) {
        for (const p of copia.pastas) daCopia += numero(p.total) ?? p.mudancas?.length ?? 0;
        continue;
      }
      if (e.tipo === "ferramenta" && e.dados?.ok !== false && FERRAMENTAS_QUE_MUDAM.has(String(e.dados?.ferramenta))) {
        const caminho = typeof e.dados?.caminho === "string" ? e.dados.caminho : e.texto.split("\n")[0]!;
        nomes.add(caminho);
      }
    }
  }
  return daCopia || nomes.size;
}

/** O rodapé: a IA da etapa de agora (ou da última), o contexto dela e os arquivos mudados. */
export function rodapeDoTerminal(bloco: BlocoExecucao, etapas: readonly EtapaNoTerminal[]): { via?: string; contexto?: string; arquivos: number } {
  const daVez = etapas.find((e) => e.status === "trabalhando" && e.via) ?? etapas.findLast((e) => e.tipo === "parte" && e.via);
  return {
    ...(daVez?.via ? { via: daVez.via } : {}),
    ...(textoDoContexto(daVez?.contexto) ? { contexto: textoDoContexto(daVez?.contexto) } : {}),
    arquivos: arquivosMudados(bloco),
  };
}
