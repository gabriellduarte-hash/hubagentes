/**
 * Diagnóstico do rascunho de uma tarefa, organizado para a tela: por bloco.
 * A regra (campos vazios + validação do fluxo) mora no núcleo, em diagnosticarPlanta.
 */
import { type Catalogo, diagnosticarPlanta, type Problema } from "@hubagentes/nucleo";
import { paraPlanta } from "./conversao";
import type { Rascunho } from "./tipos";

export interface Diagnostico {
  problemas: Problema[];
  porNo: ReadonlyMap<string, Problema[]>;
  erros: number;
  avisos: number;
}

export function diagnosticar(r: Rascunho, catalogo: Catalogo): Diagnostico {
  const problemas = diagnosticarPlanta(paraPlanta(r), catalogo);
  const porNo = new Map<string, Problema[]>();
  for (const p of problemas) {
    if (p.no_id) porNo.set(p.no_id, [...(porNo.get(p.no_id) ?? []), p]);
  }
  const erros = problemas.filter((p) => p.nivel === "erro").length;
  return { problemas, porNo, erros, avisos: problemas.length - erros };
}

/** Problemas que um bloco deve mostrar. */
export function problemasDoBloco(d: Diagnostico, noId: string): Problema[] {
  return d.porNo.get(noId) ?? [];
}
