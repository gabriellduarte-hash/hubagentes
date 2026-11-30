/**
 * O diagnóstico da tarefa aberta é calculado uma vez por mudança e distribuído por contexto:
 * blocos do canvas, cabeçalho da tarefa e inspetor leem o mesmo resultado.
 */
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { catalogo } from "../dados/catalogo";
import { rascunhoDaTarefa } from "./conversao";
import { type Diagnostico, diagnosticar } from "./diagnostico";
import { useLoja } from "./loja";

const VAZIO: Diagnostico = { problemas: [], porNo: new Map(), porAgente: new Map(), erros: 0, avisos: 0 };

const Contexto = createContext<Diagnostico | null>(null);

export function ProvedorDiagnostico({ tarefaId, children }: { tarefaId: string; children: ReactNode }) {
  const { tarefa, caderno, agentes } = useLoja(
    useShallow((s) => ({ tarefa: s.tarefas.find((t) => t.id === tarefaId), caderno: s.caderno, agentes: s.agentes })),
  );
  const diagnostico = useMemo(
    () => (tarefa ? diagnosticar(rascunhoDaTarefa(tarefa, caderno, agentes), catalogo) : VAZIO),
    [tarefa, caderno, agentes],
  );
  return <Contexto.Provider value={diagnostico}>{children}</Contexto.Provider>;
}

export function useDiagnostico(): Diagnostico {
  return useContext(Contexto) ?? VAZIO;
}
