/**
 * Etapa 16 (D54, D57): o estado do projeto, a entrega estruturada e o checkpoint. Tudo calculado
 * do que o hub já registra (as tarefas, as execuções, os eventos): nenhum número vem da IA, e o
 * raciocínio dela nunca é guardado.
 *
 * - O registro da etapa: no fim da entrega, o agente de uma tarefa de projeto escreve uma seção
 *   curta ("## Registro da etapa": o que mudou, arquivos, testes, pendências). O hub tira essa
 *   seção do resultado e guarda à parte, no evento da entrega.
 * - O checkpoint: o que a etapa já fez antes de parar (as ferramentas que deram certo, pelo
 *   registro do hub). Quando ela recomeça (o app fechou, a IA falhou), o agente recebe essa lista
 *   e continua de onde parou, sem repetir um envio.
 * - O andamento do projeto: as tarefas feitas sobre o total, com um peso opcional por tarefa.
 */
import type { Evento, Rodada, Tarefa, Vida } from "./esquema";

// ───────────────────────────── o registro da etapa ─────────────────────────────

export interface RegistroDaEtapa {
  mudou?: string;
  arquivos?: string;
  testes?: string;
  pendencias?: string;
}

const CAMPOS: [keyof RegistroDaEtapa, RegExp][] = [
  ["mudou", /^(o que )?mud(ou|an[cç]as?)$/],
  ["arquivos", /^arquivos?$/],
  ["testes", /^(testes?|verifica[cç](ao|oes))$/],
  ["pendencias", /^(pend[eê]ncias?|pr[oó]ximos passos|limites?)$/],
];

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O pedido do registro, nas instruções das etapas de projeto. */
export const PEDIDO_DE_REGISTRO = [
  "No fim da entrega, acrescente esta seção curta (o hub tira do resultado e guarda no histórico do projeto):",
  "## Registro da etapa",
  "- Mudou: o que mudou, em uma frase",
  "- Arquivos: os arquivos criados ou mudados (ou: nenhum)",
  "- Testes: o que foi conferido (ou: nenhum)",
  "- Pendências: o que ficou para depois (ou: nenhuma)",
].join("\n");

/**
 * Separa a seção "Registro da etapa" do fim da entrega. Sem ela (ou sem nenhum campo
 * reconhecido), a entrega fica como veio.
 */
export function separarRegistro(texto: string): { entrega: string; registro?: RegistroDaEtapa } {
  const m = /\n[ \t]*(?:#{2,4}[ \t]*|\*\*)Registro da etapa:?(?:\*\*)?:?[ \t]*\n([\s\S]*)$/i.exec(`\n${texto}`);
  if (!m) return { entrega: texto };
  const registro: RegistroDaEtapa = {};
  for (const linha of m[1]!.split(/\r?\n/)) {
    const par = /^\s*(?:[-*•]\s*)?(?:\*\*)?([^:*]+?)(?:\*\*)?\s*:\s*(.+)$/.exec(linha);
    if (!par) continue;
    const chave = semAcento(par[1]!.trim());
    const campo = CAMPOS.find(([, re]) => re.test(chave))?.[0];
    if (campo && !registro[campo]) registro[campo] = par[2]!.trim().slice(0, 500);
  }
  if (!Object.keys(registro).length) return { entrega: texto };
  const entrega = `\n${texto}`.slice(0, m.index).trim();
  return { entrega: entrega || texto, registro };
}

/** "nenhum", "nenhuma", "-": o campo não diz nada. */
export const campoVazio = (v: string | undefined) => !v || /^(nenhuma?|n\/a|-|—|nada)\.?$/i.test(v.trim());

// ───────────────────────────── o checkpoint ─────────────────────────────

export interface AcaoFeita {
  ferramenta: string;
  resumo: string;
  em: string;
}

export interface Checkpoint {
  execucao_id: string;
  no_id: string;
  /** As ferramentas que deram certo desde a última entrega deste bloco. */
  acoes: AcaoFeita[];
  /** Os e-mails que já saíram (para o agente não mandar de novo). */
  enviados: string[];
  /** Os arquivos já gravados. */
  arquivos: string[];
}

/**
 * O que a etapa deste bloco já fez desde a última entrega dele: o material de um checkpoint.
 * Sem nada feito, undefined (a etapa começa do zero, como sempre).
 */
export function checkpointDaEtapa(vida: Pick<Vida, "eventos">, execucaoId: string, noId: string): Checkpoint | undefined {
  const doBloco = vida.eventos.filter((e) => e.execucao_id === execucaoId && e.no_id === noId);
  const ultimaEntrega = doBloco.findLastIndex((e) => e.tipo === "entrega");
  const depois = doBloco.slice(ultimaEntrega + 1).filter((e) => e.tipo === "ferramenta" && e.dados?.ok === true);
  if (!depois.length) return undefined;
  const acoes = depois.map((e) => ({ ferramenta: String(e.dados?.ferramenta ?? ""), resumo: e.texto, em: e.em }));
  return {
    execucao_id: execucaoId,
    no_id: noId,
    acoes,
    enviados: depois.filter((e) => e.dados?.ferramenta === "enviar_email").map((e) => e.texto),
    arquivos: [...new Set(depois.flatMap((e) => (typeof e.dados?.arquivo === "string" ? [e.dados.arquivo] : [])))],
  };
}

/** A nota de retomada nas instruções: o que já foi feito, para continuar sem repetir. */
export function notaDeRetomada(c: Checkpoint): string {
  const linhas = c.acoes.slice(-20).map((a) => `- ${a.resumo}${a.ferramenta === "enviar_email" ? " (já saiu: NÃO envie de novo)" : ""}`);
  const mais = c.acoes.length > 20 ? [`- …e mais ${c.acoes.length - 20} ações antes destas`] : [];
  return [
    "## Retomando esta etapa",
    "Esta etapa começou antes e parou no meio (o app fechou, a IA falhou ou a pessoa mandou um recado). Pelo registro do hub, o que já foi feito:",
    ...mais,
    ...linhas,
    "Continue de onde parou: não repita o que já foi feito (confira um arquivo só se precisar) e entregue o trabalho completo.",
  ].join("\n");
}

// ───────────────────────────── o andamento do projeto ─────────────────────────────

/**
 * - feita: a última execução terminou bem (e nenhuma está aberta);
 * - em_andamento: uma execução está rodando;
 * - esperando: uma execução espera a pessoa (material, aprovação, permissão);
 * - na_fila: ainda não terminou nenhuma execução;
 * - rotina: tarefa que se repete (toda semana, todo mês): fica fora da conta do progresso.
 */
export type SituacaoNoProjeto = "feita" | "em_andamento" | "esperando" | "na_fila" | "rotina";

export interface TarefaNoProjeto {
  id: string;
  nome: string;
  situacao: SituacaoNoProjeto;
  peso: number;
  /** Quando terminou a última execução concluída. */
  feita_em?: string | undefined;
}

export interface PendenciaDoProjeto {
  tarefa_id: string;
  tarefa: string;
  texto: string;
  em: string;
}

export interface AndamentoDoProjeto {
  tarefas: TarefaNoProjeto[];
  /** Feitas e total, pelos pesos (as rotinas não contam). */
  feitas: number;
  total: number;
  /** De 0 a 100, arredondado; null sem tarefas que contam. */
  percentual: number | null;
  por_situacao: Record<SituacaoNoProjeto, number>;
  /** As pendências dos registros mais recentes de cada tarefa (as mais novas primeiro). */
  pendencias: PendenciaDoProjeto[];
}

const recorrente = (t: Pick<Tarefa, "agendamento">) => t.agendamento.tipo === "semanal" || t.agendamento.tipo === "mensal";

export function situacaoNoProjeto(t: Pick<Tarefa, "agendamento">, vida: Vida | undefined): { situacao: SituacaoNoProjeto; feita_em?: string } {
  const rodadas = vida?.rodadas ?? [];
  const aberta = rodadas.find((r) => r.estado === "coletando" || r.estado === "em_andamento" || r.estado === "aguardando_voce");
  const concluida = rodadas.filter((r) => r.estado === "concluida").at(-1);
  if (aberta) return { situacao: aberta.estado === "em_andamento" ? "em_andamento" : "esperando" };
  if (recorrente(t)) return { situacao: "rotina", ...(concluida?.terminada_em ? { feita_em: concluida.terminada_em } : {}) };
  if (concluida) return { situacao: "feita", ...(concluida.terminada_em ? { feita_em: concluida.terminada_em } : {}) };
  return { situacao: "na_fila" };
}

/** O andamento das tarefas de um projeto, só do que o hub registrou. */
export function andamentoDoProjeto(
  tarefas: readonly Pick<Tarefa, "id" | "nome" | "agendamento" | "projeto" | "peso">[],
  vidas: Readonly<Record<string, Vida>>,
  projeto: string,
): AndamentoDoProjeto {
  const doProjeto = tarefas.filter((t) => t.projeto === projeto);
  const lista: TarefaNoProjeto[] = doProjeto.map((t) => {
    const s = situacaoNoProjeto(t, vidas[t.id]);
    return { id: t.id, nome: t.nome, situacao: s.situacao, peso: t.peso ?? 1, ...(s.feita_em ? { feita_em: s.feita_em } : {}) };
  });
  const contam = lista.filter((t) => t.situacao !== "rotina");
  const total = contam.reduce((n, t) => n + t.peso, 0);
  const feitas = contam.filter((t) => t.situacao === "feita").reduce((n, t) => n + t.peso, 0);
  const por_situacao: Record<SituacaoNoProjeto, number> = { feita: 0, em_andamento: 0, esperando: 0, na_fila: 0, rotina: 0 };
  for (const t of lista) por_situacao[t.situacao]++;

  // A pendência que vale é a do registro mais recente de cada tarefa (uma nova substitui a velha).
  const pendencias: PendenciaDoProjeto[] = [];
  for (const t of doProjeto) {
    const ultima = [...(vidas[t.id]?.eventos ?? [])].reverse().find((e: Evento) => e.tipo === "entrega" && e.dados?.registro);
    const texto = (ultima?.dados?.registro as RegistroDaEtapa | undefined)?.pendencias;
    if (ultima && !campoVazio(texto)) pendencias.push({ tarefa_id: t.id, tarefa: t.nome, texto: texto!, em: ultima.em });
  }
  pendencias.sort((a, b) => (a.em < b.em ? 1 : -1));
  return { tarefas: lista, feitas, total, percentual: total ? Math.round((100 * feitas) / total) : null, por_situacao, pendencias };
}

/**
 * Etapa 48: as últimas entregas das tarefas de um projeto (a mais nova primeiro), para a conversa
 * da página do projeto: o texto que a última execução concluída de cada tarefa deixou.
 */
export function entregasDoProjeto(
  tarefas: readonly Pick<Tarefa, "id" | "nome" | "projeto">[],
  vidas: Readonly<Record<string, Vida>>,
  projeto: string,
  limite = 3,
): { tarefa: string; texto: string; em: string }[] {
  const achadas: { tarefa: string; texto: string; em: string }[] = [];
  for (const t of tarefas) {
    if (t.projeto !== projeto) continue;
    const fim = vidas[t.id]?.eventos.findLast((e) => e.tipo === "concluida" && Array.isArray(e.dados?.saidas));
    const saidas = (fim?.dados?.saidas ?? []) as { conteudo?: unknown }[];
    const texto = saidas
      .map((x) => (typeof x.conteudo === "string" ? x.conteudo.trim() : ""))
      .filter(Boolean)
      .join("\n\n");
    if (fim && texto) achadas.push({ tarefa: t.nome, texto, em: fim.em });
  }
  return achadas.sort((a, b) => (a.em < b.em ? 1 : -1)).slice(0, limite);
}

// ───────────────────────────── o que saiu (Etapa 38) ─────────────────────────────

/** Uma execução terminada, numa linha: quando, o que saiu e os arquivos. */
export interface SaidaDaExecucao {
  execucao_id: string;
  numero: number;
  gatilho: Rodada["gatilho"];
  /** O horário previsto (do agendamento) ou o começo. */
  quando: string;
  terminada_em?: string;
  estado: "concluida" | "cancelada";
  /** A primeira linha do resultado, curta (sem as marcas do Markdown). */
  resumo?: string;
  /** Os nomes dos arquivos que o hub guardou (sem a pasta). */
  arquivos: string[];
  /**
   * Etapa 40: os arquivos que a IA entregou na execução (pelo salvar_arquivo: o PDF do report), para
   * abrir direto do "O que saiu" e para o aviso de pronto dizer qual é.
   */
  entregues: { nome: string; caminho: string }[];
  /** Por que não saiu nada (na cancelada). */
  motivo?: string;
}

/** A primeira linha com texto, sem as marcas do Markdown, até `limite` caracteres. */
export function primeiraLinha(texto: string, limite = 140): string {
  const linha =
    texto
      .split("\n")
      .map((l) =>
        l
          .replace(/^\s*(#+|[-*>]|\d+[.)])\s+/, "")
          .replace(/\*\*|__|`/g, "")
          .trim(),
      )
      .find((l) => l && !/^[-=|: ]+$/.test(l)) ?? "";
  return linha.length <= limite ? linha : `${linha.slice(0, limite).replace(/\s+\S*$/, "")}…`;
}

/**
 * Etapa 38: o histórico simples de uma tarefa ("cada segunda, o que saiu"). As execuções que
 * terminaram, da mais nova para a mais antiga, com a primeira linha do resultado e os arquivos.
 */
export function oQueSaiu(vida: Pick<Vida, "eventos" | "rodadas">, limite = 12): SaidaDaExecucao[] {
  const lista: SaidaDaExecucao[] = [];
  for (const r of [...vida.rodadas].reverse()) {
    if (lista.length >= limite) break;
    if (r.estado !== "concluida" && r.estado !== "cancelada") continue;
    const fim = vida.eventos.findLast((e) => e.execucao_id === r.id && (e.tipo === "concluida" || e.tipo === "cancelada"));
    const saidas = Array.isArray(fim?.dados?.saidas) ? (fim.dados.saidas as { conteudo?: unknown }[]) : [];
    const texto = saidas.map((x) => (typeof x.conteudo === "string" ? x.conteudo : "")).find((t) => t.trim()) ?? "";
    const arquivos = Array.isArray(fim?.dados?.arquivos)
      ? (fim.dados.arquivos as unknown[]).filter((a): a is string => typeof a === "string").map((a) => a.split(/[\\/]/).at(-1) ?? a)
      : [];
    const resumo = texto ? primeiraLinha(texto) : "";
    const entregues = new Map<string, string>();
    for (const e of vida.eventos) {
      if (e.execucao_id !== r.id || e.tipo !== "ferramenta" || e.dados?.ferramenta !== "salvar_arquivo" || e.dados?.ok !== true) continue;
      if (typeof e.dados.arquivo === "string" && e.dados.arquivo) entregues.set(e.dados.arquivo, e.dados.arquivo.split(/[\\/]/).at(-1) ?? e.dados.arquivo);
    }
    lista.push({
      execucao_id: r.id,
      numero: r.numero,
      gatilho: r.gatilho,
      quando: r.horario ?? r.iniciada_em,
      ...(r.terminada_em ? { terminada_em: r.terminada_em } : {}),
      estado: r.estado,
      ...(resumo ? { resumo } : {}),
      arquivos,
      entregues: [...entregues].slice(-6).map(([caminho, nome]) => ({ nome, caminho })),
      ...(r.estado === "cancelada" ? { motivo: r.resumo ?? "Cancelada" } : {}),
    });
  }
  return lista;
}

