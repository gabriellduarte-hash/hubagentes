import { beforeEach, describe, expect, it } from "vitest";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, agentes: [], tarefas: [], vidas: {} }, true));

describe("equipe fixa no HUD", () => {
  it("dados da equipe antiga (D22) chegam convertidos: cargo de hoje, nome de hoje, tarefa de pedidos renomeada", () => {
    useLoja.getState().importar(
      {
      versao: 2,
      caderno: { empresa: "X" },
      agentes: [
        { id: "nix", arquetipo: "assistente-executivo", nome: "Nix", respostas: { assinatura: "Equipe X" } },
        { id: "dot", arquetipo: "revisor-qualidade", nome: "Dot" },
      ],
      tarefas: [
        {
          id: "pedidos",
          nome: "Pedidos para Dot",
          modelo: "pedidos-revisor-qualidade",
          criada_em: "2026-11-25T10:00:00.000Z",
          fluxo: { nos: [{ id: "t", tipo: "agente", agente_id: "dot" }], ligacoes: [] },
        },
      ],
      },
      "equipe-antiga.json",
    );
    const s = useLoja.getState();
    expect(s.agentes.map((a) => [a.id, a.arquetipo, a.nome])).toEqual([
      ["nix", "assistente-geral", "Dot"],
      ["dot", "revisor-qualidade", "Hex"],
    ]);
    expect(s.tarefas[0]).toMatchObject({ nome: "Pedidos para Hex", modelo: "pedidos-revisor-qualidade" });
  });

  it("chamar o mesmo cargo duas vezes não cria um segundo agente", () => {
    const a = useLoja.getState().chamar("assistente-geral");
    const b = useLoja.getState().chamar("assistente-geral");
    expect(a).toBe(b);
    expect(useLoja.getState().agentes.map((x) => [x.id, x.nome])).toEqual([["dot", "Dot"]]);
  });

  it("o exemplo se junta à equipe que já existe, sem renomear ninguém", () => {
    useLoja.getState().chamar("assistente-geral");
    useLoja.getState().atualizarAgente("dot", { respostas: { assinatura: "Minha assinatura" } });
    useLoja.getState().carregarExemplo();
    useLoja.getState().carregarExemplo();
    const s = useLoja.getState();
    expect(s.agentes.map((x) => x.nome)).toEqual(["Dot", "Byte"]);
    // A resposta que já existia fica; as que faltavam vêm do exemplo.
    expect(s.agentes[0]!.respostas.assinatura).toBe("Minha assinatura");
    expect(s.agentes[0]!.respostas.pessoas_urgentes).toContain("Márcia");
    // As duas tarefas usam os mesmos dois agentes (o Dot faz a triagem e as respostas).
    const usados = new Set(s.tarefas.flatMap((t) => t.nos.flatMap((n) => (n.data.tipo === "agente" ? [n.data.agente_id] : []))));
    expect([...usados].sort()).toEqual(["byte", "dot"]);
  });

  it("apagar ajustes mantém o personagem e os blocos dele", () => {
    useLoja.getState().carregarExemplo();
    useLoja.getState().limparAgente("dot");
    const s = useLoja.getState();
    expect(s.agentes.find((a) => a.id === "dot")).toMatchObject({ nome: "Dot", respostas: {}, regras: [], tom: {} });
    expect(s.tarefas[0]!.nos.some((n) => n.data.tipo === "agente" && n.data.agente_id === "dot")).toBe(true);
  });
});
