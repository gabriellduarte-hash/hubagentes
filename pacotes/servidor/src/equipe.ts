/**
 * Equipe fixa no arquivo do hub: um agente por cargo, com o nome do personagem (Dot, Nix...).
 * Cargos de antes da equipe nova (D22) vão para os de hoje, e as tarefas "Pedidos para X" ganham o
 * nome do personagem de hoje.
 * Dados de antes (nomes livres, dois assistentes...) são arrumados uma vez, ao subir o hub ou
 * ao importar. Passa pelo mesmo caminho das mudanças do HUD (aplicar), com revisão e trava.
 */
import { type Catalogo, fixarEquipe, tarefaNaEquipeNova, trocarAgentes } from "@hubagentes/nucleo";
import type { Armazem, Mudanca } from "./armazem";

/** Devolve quantos agentes repetidos foram juntados (0 também quando só mudou nome), ou null se nada mudou. */
export function fixarEquipeDoHub(armazem: Armazem, catalogo: Catalogo): number | null {
  const r = armazem.retrato();
  const { agentes, troca, mudou } = fixarEquipe(r.espaco.agentes, catalogo);
  const tarefas = r.espaco.tarefas.map((t) => {
    const fluxo = trocarAgentes(t.fluxo, troca);
    const nova = tarefaNaEquipeNova(t, catalogo);
    return fluxo === t.fluxo ? nova : { ...nova, fluxo };
  });
  const tarefasMudaram = tarefas.some((t, i) => t !== r.espaco.tarefas[i]);
  if (!mudou && !tarefasMudaram) return null;
  const mudancas: Mudanca[] = mudou ? [{ secao: "agentes", base: r.revisoes.agentes ?? 0, valor: agentes }] : [];
  if (tarefasMudaram) {
    mudancas.push({ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: tarefas });
  }
  const { conflitos } = armazem.aplicar(mudancas);
  // Alguém gravou no meio: o próximo início arruma. Nada se perde.
  if (conflitos.length) return null;
  return Object.keys(troca).length;
}
