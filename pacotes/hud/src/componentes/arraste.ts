/**
 * Arrastar da barra lateral para o canvas (HTML drag and drop).
 * O que está sendo arrastado viaja como JSON num tipo MIME próprio.
 */
import type { DragEvent } from "react";
import type { BlocoSimples } from "../estado/loja";

export type Arraste =
  | { tipo: "cargo"; id: string }
  | { tipo: "agente"; id: string }
  | { tipo: "bloco"; bloco: BlocoSimples };

const MIME = "application/x-hubagentes";

export function iniciarArraste(evento: DragEvent, dado: Arraste) {
  evento.dataTransfer.setData(MIME, JSON.stringify(dado));
  evento.dataTransfer.effectAllowed = "copy";
}

export function lerArraste(evento: DragEvent): Arraste | null {
  try {
    const texto = evento.dataTransfer.getData(MIME);
    return texto ? (JSON.parse(texto) as Arraste) : null;
  } catch {
    return null;
  }
}

export const temArraste = (evento: DragEvent) => evento.dataTransfer.types.includes(MIME);
