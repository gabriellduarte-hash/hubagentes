/**
 * D82: os dados de antes, com agentes, no formato sem agentes. Trabalha no JSON cru, antes do
 * zod: o formato antigo não passa mais pelos esquemas.
 *
 * O que muda:
 * - o bloco `{ tipo: "agente", agente_id, tarefa }` vira `{ tipo: "parte", receita, instrucoes }`.
 *   A receita é o cargo do agente; a IA do agente (se a pessoa escolheu uma) vai para a parte,
 *   quando a parte não tinha a dela;
 * - os ajustes de cada agente vão para o caderno: o tom (o primeiro que a pessoa escolheu), as
 *   regras (todas, sem repetir; uma regra "nunca" de um agente passa a valer para tudo) e as
 *   respostas (por receita);
 * - `politica.agentes_por_tarefa` vira `partes_por_tarefa`;
 * - a execução guardada perde a lista de agentes (versão 2), e a coleta perde o "@Agente";
 * - a autonomia de um agente vai para as tarefas em que ele trabalha (a mais cuidadosa, quando são
 *   vários, e só se a tarefa não tinha a dela). Os serviços e as skills por agente saem: valem os
 *   da tarefa e os da receita.
 *
 * Nada é apagado das conversas: os eventos de cada agente passam a ter a receita dele como autor.
 */
import { cargoAtual } from "./receitas";

type Json = Record<string, unknown>;

/** Um agente como era guardado antes de D82 (só o que a migração usa). */
export interface AgenteAntigo {
  id: string;
  arquetipo: string;
  motor?: unknown;
  tom?: { formalidade?: string; observacao?: string };
  respostas?: Record<string, string>;
  regras?: { tipo?: string; texto: string }[];
  autonomia?: string;
}

/** Da mais cuidadosa para a mais solta. */
const AUTONOMIAS = ["reativo", "assistido", "coordenado", "autonomo"];

const ehObjeto = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** A receita de antes para um agente: o cargo dele (o de hoje), ou o id, se não está na lista. */
function receitaDe(agenteId: string, agentes: readonly AgenteAntigo[]): string {
  const a = agentes.find((x) => x.id === agenteId);
  return cargoAtual(a?.arquetipo ?? agenteId);
}

/** Lê a lista de agentes de um JSON antigo, sem confiar no formato. */
export function agentesAntigos(bruto: unknown): AgenteAntigo[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((a) => (ehObjeto(a) && typeof a.id === "string" && typeof a.arquetipo === "string" ? [a as unknown as AgenteAntigo] : []));
}

/** Um bloco de agente vira uma parte; os outros blocos ficam como estão. */
export function migrarNo(no: unknown, agentes: readonly AgenteAntigo[]): unknown {
  if (!ehObjeto(no) || no.tipo !== "agente") return no;
  const { agente_id, tarefa, tipo: _tipo, ...resto } = no;
  const id = typeof agente_id === "string" ? agente_id : "";
  const agente = agentes.find((a) => a.id === id);
  const motorDoAgente = ehObjeto(agente?.motor) ? agente.motor : undefined;
  return {
    ...resto,
    tipo: "parte",
    receita: receitaDe(id, agentes),
    instrucoes: typeof tarefa === "string" ? tarefa : "",
    ...(resto.motor === undefined && motorDoAgente ? { motor: motorDoAgente } : {}),
  };
}

export function migrarFluxo(fluxo: unknown, agentes: readonly AgenteAntigo[]): unknown {
  if (!ehObjeto(fluxo) || !Array.isArray(fluxo.nos)) return fluxo;
  return { ...fluxo, nos: fluxo.nos.map((n) => migrarNo(n, agentes)) };
}

const mesmaRegra = (a: { tipo?: string; texto: string }, b: { tipo?: string; texto: string }) =>
  (a.tipo ?? "regra") === (b.tipo ?? "regra") && a.texto.trim().toLowerCase() === b.texto.trim().toLowerCase();

/** Os ajustes dos agentes entram no caderno; a política troca o nome do limite de partes. */
export function migrarCaderno(caderno: unknown, agentes: readonly AgenteAntigo[]): unknown {
  if (!ehObjeto(caderno)) return caderno;
  const novo: Json = { ...caderno };
  // O tom: o que já estiver no caderno vence; senão, o primeiro que a pessoa escolheu num agente.
  const tom: Json = ehObjeto(caderno.tom) ? { ...caderno.tom } : {};
  for (const a of agentes) {
    if (tom.formalidade === undefined && a.tom?.formalidade) tom.formalidade = a.tom.formalidade;
    if (tom.observacao === undefined && a.tom?.observacao?.trim()) tom.observacao = a.tom.observacao.trim();
  }
  if (Object.keys(tom).length || caderno.tom !== undefined) novo.tom = tom;
  // As regras: todas, sem repetir.
  const regras = Array.isArray(caderno.regras) ? [...(caderno.regras as { tipo?: string; texto: string }[])] : [];
  for (const a of agentes) for (const r of a.regras ?? []) if (r.texto?.trim() && !regras.some((x) => mesmaRegra(x, r))) regras.push(r);
  if (regras.length || caderno.regras !== undefined) novo.regras = regras;
  // As respostas, por receita: a primeira resposta de cada pergunta vale.
  const respostas: Record<string, Record<string, string>> = ehObjeto(caderno.respostas) ? (structuredClone(caderno.respostas) as Record<string, Record<string, string>>) : {};
  for (const a of agentes) {
    const receita = cargoAtual(a.arquetipo);
    for (const [pergunta, resposta] of Object.entries(a.respostas ?? {})) {
      if (typeof resposta !== "string" || !resposta.trim()) continue;
      const daReceita = (respostas[receita] ??= {});
      if (!daReceita[pergunta]?.trim()) daReceita[pergunta] = resposta;
    }
  }
  if (Object.keys(respostas).length || caderno.respostas !== undefined) novo.respostas = respostas;
  if (ehObjeto(caderno.politica) && "agentes_por_tarefa" in caderno.politica) {
    const { agentes_por_tarefa, ...politica } = caderno.politica;
    novo.politica = { ...politica, ...(politica.partes_por_tarefa === undefined ? { partes_por_tarefa: agentes_por_tarefa } : {}) };
  }
  return novo;
}

export function migrarTarefa(tarefa: unknown, agentes: readonly AgenteAntigo[]): unknown {
  if (!ehObjeto(tarefa)) return tarefa;
  const nova: Json = { ...tarefa, fluxo: migrarFluxo(tarefa.fluxo, agentes) };
  // A autonomia que a pessoa deu aos agentes desta tarefa: a mais cuidadosa entre eles.
  if (tarefa.autonomia === undefined && ehObjeto(tarefa.fluxo) && Array.isArray(tarefa.fluxo.nos)) {
    const usados = new Set(tarefa.fluxo.nos.flatMap((n) => (ehObjeto(n) && n.tipo === "agente" && typeof n.agente_id === "string" ? [n.agente_id] : [])));
    const niveis = agentes.filter((a) => usados.has(a.id) && a.autonomia && AUTONOMIAS.includes(a.autonomia)).map((a) => AUTONOMIAS.indexOf(a.autonomia!));
    if (niveis.length) nova.autonomia = AUTONOMIAS[Math.min(...niveis)];
  }
  return nova;
}

/**
 * Uma planta de antes (versão 1, com a lista de agentes): sem a lista, com as partes e o caderno
 * com os ajustes dos agentes (versão 2). Os agentes da própria planta valem primeiro (a cópia do
 * momento), depois os da equipe.
 */
export function migrarPlanta(planta: unknown, equipe: readonly AgenteAntigo[] = []): unknown {
  if (!ehObjeto(planta) || (planta.versao !== 1 && !("agentes" in planta))) return planta;
  const { agentes: brutos, ...resto } = planta;
  const agentes = [...agentesAntigos(brutos), ...equipe];
  return { ...resto, versao: 2, caderno: migrarCaderno(resto.caderno, agentes), fluxo: migrarFluxo(resto.fluxo, agentes) };
}

/** Uma execução guardada: a planta perde a lista de agentes, os blocos viram partes (versão 2). */
export function migrarExecucao(execucao: unknown, equipe: readonly AgenteAntigo[] = []): unknown {
  if (!ehObjeto(execucao) || execucao.versao !== 1 || !ehObjeto(execucao.planta)) return execucao;
  return {
    ...execucao,
    versao: 2,
    planta: migrarPlanta(execucao.planta, equipe),
    ...(ehObjeto(execucao.roteiro) ? { roteiro: migrarRoteiro(execucao.roteiro) } : {}),
  };
}

/** O roteiro guardado: `cargo` vira `receita`. */
export function migrarRoteiro(roteiro: unknown): unknown {
  if (!ehObjeto(roteiro) || !Array.isArray(roteiro.etapas)) return roteiro;
  return {
    ...roteiro,
    etapas: roteiro.etapas.map((e) => {
      if (!ehObjeto(e) || !("cargo" in e)) return e;
      const { cargo, ...resto } = e;
      return typeof cargo === "string" && cargo ? { ...resto, receita: cargoAtual(cargo) } : resto;
    }),
  };
}

/**
 * A vida de uma tarefa: a execução aberta, o roteiro da coleta, a coleta sem o "@Agente", e o
 * autor dos eventos de cada agente vira a receita dele (como nos eventos novos).
 */
export function migrarVida(vida: unknown, equipe: readonly AgenteAntigo[] = []): unknown {
  if (!ehObjeto(vida)) return vida;
  const nova: Json = { ...vida };
  if (vida.execucao !== undefined) nova.execucao = migrarExecucao(vida.execucao, equipe);
  const ids = new Set(equipe.map((a) => a.id));
  if (Array.isArray(vida.eventos) && ids.size) {
    nova.eventos = vida.eventos.map((e) =>
      ehObjeto(e) && typeof e.autor === "string" && ids.has(e.autor) ? { ...e, autor: receitaDe(e.autor, equipe) } : e,
    );
  }
  if (ehObjeto(vida.coleta)) {
    const { para: _para, ...coleta } = vida.coleta;
    nova.coleta = ehObjeto(coleta.roteiro) ? { ...coleta, roteiro: migrarRoteiro(coleta.roteiro) } : coleta;
  }
  return nova;
}

/** Os dados precisam da migração? (Um espaço de antes tem versão 1 ou 2, ou a lista de agentes.) */
export const espacoAntigo = (bruto: unknown): boolean => ehObjeto(bruto) && (bruto.versao === 1 || bruto.versao === 2 || "agentes" in bruto);

/** O espaço de trabalho inteiro (o que o HUD exporta e importa): versão 3, sem agentes. */
export function migrarEspaco(bruto: unknown): unknown {
  if (!espacoAntigo(bruto)) return bruto;
  const e = bruto as Json;
  const agentes = agentesAntigos(e.agentes);
  const { agentes: _a, ...resto } = e;
  return {
    ...resto,
    versao: 3,
    caderno: migrarCaderno(e.caderno, agentes),
    tarefas: Array.isArray(e.tarefas) ? e.tarefas.map((t) => migrarTarefa(t, agentes)) : e.tarefas,
  };
}

/** Uma operação guardada: sem o agente dono (D82). */
export function migrarOperacao(operacao: unknown): unknown {
  if (!ehObjeto(operacao) || !("dono" in operacao)) return operacao;
  const { dono: _dono, ...resto } = operacao;
  return resto;
}
