/**
 * Do espaço de trabalho para uma execução: a Planta de uma tarefa é o caderno da empresa,
 * os agentes que aparecem no fluxo dela e o próprio fluxo.
 */
import type { Agente, Caderno, Planta, Tarefa } from "./esquema";

/** Só os agentes que a tarefa usa, na ordem da equipe. */
export function agentesDaTarefa(agentes: readonly Agente[], tarefa: Pick<Tarefa, "fluxo">): Agente[] {
  const usados = new Set(tarefa.fluxo.nos.flatMap((n) => (n.tipo === "agente" ? [n.agente_id] : [])));
  return agentes.filter((a) => usados.has(a.id));
}

export function plantaDaTarefa(
  espaco: { caderno: Caderno; agentes: readonly Agente[] },
  tarefa: Pick<Tarefa, "nome" | "fluxo">,
): Planta {
  return {
    versao: 1,
    nome: tarefa.nome,
    caderno: espaco.caderno,
    agentes: agentesDaTarefa(espaco.agentes, tarefa),
    fluxo: tarefa.fluxo,
  };
}
