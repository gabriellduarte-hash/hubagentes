import type { Agente } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { Armazem } from "../src/armazem";
import { fixarEquipeDoHub } from "../src/equipe";
import { catalogo, pastaTemporaria, planta, TAREFA } from "./apoio";

describe("equipe fixa no hub", () => {
  it("dados da equipe antiga (D22): cargos de hoje, repetidos juntados, blocos e tarefa de pedidos arrumados", () => {
    const armazem = new Armazem(pastaTemporaria());
    const antigos: Agente[] = [
      { id: "ana", arquetipo: "assistente-executivo", nome: "Ana", tom: {}, respostas: { assinatura: "Equipe X" }, regras: [] },
      { id: "beto", arquetipo: "atendimento-cliente", nome: "Beto", tom: {}, respostas: { politicas: "troca em 7 dias" }, regras: [] },
      { id: "caio", arquetipo: "analista-financeiro", nome: "Caio", tom: {}, respostas: {}, regras: [] },
      { id: "dot", arquetipo: "revisor-qualidade", nome: "Dot", tom: {}, respostas: {}, regras: [] },
    ];
    const fluxo = {
      ...TAREFA.fluxo,
      nos: TAREFA.fluxo.nos.map((n) =>
        n.tipo !== "agente" ? n : { ...n, agente_id: n.id === "triagem" ? "ana" : n.id === "respostas" ? "beto" : "caio" },
      ),
    };
    const pedidos = {
      ...TAREFA,
      id: "pedidos",
      nome: "Pedidos para Dot",
      modelo: "pedidos-revisor-qualidade",
      fluxo: { nos: [{ id: "t", tipo: "agente" as const, agente_id: "dot", tarefa: "" }], ligacoes: [] },
    };
    armazem.substituir({ versao: 2, caderno: planta.caderno, agentes: antigos, tarefas: [{ ...TAREFA, fluxo }, pedidos] });

    expect(fixarEquipeDoHub(armazem, catalogo)).toBe(1);
    const r = armazem.retrato();
    expect(r.espaco.agentes.map((a) => [a.id, a.arquetipo, a.nome])).toEqual([
      ["ana", "assistente-geral", "Dot"],
      ["caio", "analista-dados", "Byte"],
      ["dot", "revisor-qualidade", "Hex"],
    ]);
    // O atendimento se juntou ao assistente: os blocos dele passam para quem ficou, e nada se perde.
    const agentesNoFluxo = r.espaco.tarefas[0]!.fluxo.nos.flatMap((n) => (n.tipo === "agente" ? [n.agente_id] : []));
    expect(agentesNoFluxo).toEqual(["ana", "ana", "caio"]);
    expect(r.espaco.agentes[0]!.respostas).toEqual({ assinatura: "Equipe X", politicas: "troca em 7 dias" });
    expect(r.espaco.tarefas[1]).toMatchObject({ nome: "Pedidos para Hex", modelo: "pedidos-revisor-qualidade" });

    // Segunda vez: nada a fazer, nada gravado.
    const revisao = armazem.revisao();
    expect(fixarEquipeDoHub(armazem, catalogo)).toBeNull();
    expect(armazem.revisao()).toBe(revisao);
  });
});
