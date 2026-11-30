/**
 * A lógica de execução mora no núcleo (vida.ts) e é a mesma do servidor MCP.
 * Aqui só o que a tela precisa a partir da tarefa no formato do canvas.
 */
import type { NoEntrada } from "@hubagentes/nucleo";
import type { TarefaHud, VidaTarefa } from "./tipos";

export { aprovacoesPendentes, etapaAtual, etapasAtuais, rodadaAberta, vidaNova } from "@hubagentes/nucleo";

/** A entrada cujo material está sendo pedido agora, se houver. */
export function entradaPendente(vida: VidaTarefa, tarefa: TarefaHud): NoEntrada | undefined {
  const coleta = vida.coleta;
  if (!coleta) return undefined;
  for (const n of tarefa.nos) {
    if (n.data.tipo === "entrada" && !(n.id in coleta.valores)) return { id: n.id, ...n.data };
  }
  return undefined;
}
