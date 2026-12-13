/**
 * Etapa 29: as IAs por tarefa. O modo da tarefa e a troca de IA de uma etapa com a execução em
 * andamento. (O pedido direto para um agente, "@Patch ...", saiu com a D82.)
 */
import { describe, expect, it } from "vitest";
import {
  Caderno,
  comecarRodada,
  type ContextoVida,
  receberEntrada,
  Tarefa,
  trocarIaDaEtapa,
  vidaNova,
} from "../src/index";
import { catalogo } from "./apoio";

const AGORA = new Date(2026, 11, 8, 10, 0);
const TAREFA: Tarefa = {
  id: "t",
  nome: "Relatório",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: AGORA.toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "dados", tipo: "parte", receita: "analista-dados", instrucoes: "Monte a tabela." },
      { id: "texto", tipo: "parte", receita: "criador-conteudo", instrucoes: "Escreva o texto com a tabela.", motor: { provedor: "groq", modelo: "llama" } },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "dados" },
      { de: "dados", para: "texto" },
      { de: "texto", para: "resultado" },
    ],
  },
};

function contexto(): ContextoVida {
  let n = 0;
  return {
    agora: AGORA,
    novoId: () => `id-${++n}`,
    catalogo,
    tarefa: TAREFA,
    caderno: Caderno.parse({}),
  };
}

describe("Etapa 29: o modo da tarefa", () => {
  it("é opcional (as tarefas de antes continuam valendo) e só aceita os três modos", () => {
    expect(Tarefa.parse(TAREFA).modo).toBeUndefined();
    expect(Tarefa.parse({ ...TAREFA, modo: "assistido" }).modo).toBe("assistido");
    expect(Tarefa.safeParse({ ...TAREFA, modo: "outro" }).success).toBe(false);
  });
});

describe("Etapa 29: trocar a IA de uma etapa no meio da execução", () => {
  it("vale para a etapa que ainda não começou e a conversa diz o que muda", () => {
    const ctx = contexto();
    let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Vendas de novembro.");
    // A parte dos dados está em andamento; a do texto ainda não começou.
    vida = trocarIaDaEtapa(vida, ctx, "texto", { provedor: "gemini", modelo: "gemini-x" }, "Gemini");
    expect(vida.execucao?.planta.fluxo.nos.find((n) => n.id === "texto")).toMatchObject({ motor: { provedor: "gemini" } });
    expect(vida.eventos.at(-1)).toMatchObject({ tipo: "nota", no_id: "texto" });
    expect(vida.eventos.at(-1)?.texto).toContain('Você trocou a IA da etapa "Escreva o texto com a tabela" para Gemini');

    // Voltar para a escolha do hub tira a IA do bloco.
    vida = trocarIaDaEtapa(vida, ctx, "texto", undefined, "a IA escolhida pelo hub");
    expect(vida.execucao?.planta.fluxo.nos.find((n) => n.id === "texto")).not.toHaveProperty("motor");
  });

  it("a etapa que já começou segue com a IA de antes; a troca fica para a próxima execução", () => {
    const ctx = contexto();
    const vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Vendas de novembro.");
    const depois = trocarIaDaEtapa(vida, ctx, "dados", { provedor: "gemini", modelo: "gemini-x" }, "Gemini");
    expect(depois.execucao?.planta.fluxo.nos.find((n) => n.id === "dados")).not.toHaveProperty("motor");
    expect(depois.eventos.at(-1)?.texto).toContain("já começou e segue com a IA de antes");
    // Sem execução aberta, nada muda.
    expect(trocarIaDaEtapa(vidaNova(), ctx, "dados", undefined, "x")).toEqual(vidaNova());
  });
});
