/**
 * Do espaço de trabalho para uma execução: a Planta de uma tarefa é o caderno da empresa e o
 * fluxo dela (D82: sem agentes).
 */
import type { Caderno, Planta, Tarefa } from "./esquema";

export function plantaDaTarefa(espaco: { caderno: Caderno }, tarefa: Pick<Tarefa, "nome" | "fluxo">): Planta {
  return {
    versao: 2,
    nome: tarefa.nome,
    caderno: espaco.caderno,
    fluxo: tarefa.fluxo,
  };
}
