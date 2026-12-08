/**
 * Etapa 29: "Equipe e IAs" por tarefa. O modo da tarefa, o pedido que vai direto para um agente
 * ("@Patch ...") e a troca de IA de uma etapa com a execução em andamento.
 */
import { describe, expect, it } from "vitest";
import {
  comecarRodada,
  type ContextoVida,
  entregarEtapa,
  etapasAtuais,
  fluxoDireto,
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
      { id: "dados", tipo: "agente", agente_id: "byte", tarefa: "Monte a tabela." },
      { id: "texto", tipo: "agente", agente_id: "glitch", tarefa: "Escreva o texto com a tabela.", motor: { provedor: "groq", modelo: "llama" } },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "dados" },
      { de: "dados", para: "texto" },
      { de: "texto", para: "resultado" },
    ],
  },
};

const AGENTES = [
  { id: "byte", arquetipo: "analista-dados", nome: "Byte", tom: {}, respostas: {}, regras: [] },
  { id: "glitch", arquetipo: "criador-conteudo", nome: "Glitch", tom: {}, respostas: {}, regras: [] },
  { id: "nix", arquetipo: "assistente-executivo", nome: "Nix", tom: {}, respostas: {}, regras: [] },
];

function contexto(): ContextoVida {
  let n = 0;
  return {
    agora: AGORA,
    novoId: () => `id-${++n}`,
    catalogo,
    tarefa: TAREFA,
    caderno: { empresa: "", sobre: "", pontos_chave: [], regras: [], glossario: [], documentos: [] },
    agentes: AGENTES,
  };
}

describe("Etapa 29: o modo da tarefa", () => {
  it("é opcional (as tarefas de antes continuam valendo) e só aceita os três modos", () => {
    expect(Tarefa.parse(TAREFA).modo).toBeUndefined();
    expect(Tarefa.parse({ ...TAREFA, modo: "assistido" }).modo).toBe("assistido");
    expect(Tarefa.safeParse({ ...TAREFA, modo: "outro" }).success).toBe(false);
  });
});

describe("Etapa 29: o pedido direto para um agente", () => {
  it("o fluxo fica com o material, o bloco do agente (com a IA dele) e a resposta", () => {
    const direto = fluxoDireto(TAREFA.fluxo, AGENTES[1]!);
    expect(direto.nos.map((n) => n.id)).toEqual(["pedido", "texto", "resposta"]);
    expect(direto.nos[1]).toMatchObject({ agente_id: "glitch", motor: { provedor: "groq" } });
    expect(direto.ligacoes).toEqual([
      { de: "pedido", para: "texto" },
      { de: "texto", para: "resposta" },
    ]);
    // Um agente da equipe que não está no fluxo ganha um bloco novo.
    expect(fluxoDireto(TAREFA.fluxo, AGENTES[2]!).nos[1]).toMatchObject({ id: "direto", agente_id: "nix" });
  });

  it("'@Glitch ...' roda só com o Glitch, e a próxima execução volta à equipe inteira", () => {
    const ctx = contexto();
    let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Deixe o título mais curto.", [], undefined, "glitch");
    const entrada = vida.eventos.find((e) => e.tipo === "entrada");
    expect(entrada?.dados).toMatchObject({ para: "glitch", para_nome: "Glitch" });
    expect(vida.execucao?.planta.fluxo.nos.filter((n) => n.tipo === "agente").map((n) => n.id)).toEqual(["texto"]);
    const [etapa] = etapasAtuais(vida, catalogo);
    expect(etapa?.agente.nome).toBe("Glitch");
    expect(etapa?.pedido.texto).toContain("veio direto para você (@Glitch)");
    vida = entregarEtapa(vida, ctx, "Relógio Azul: leve e resistente.");
    expect(vida.rodadas.at(-1)?.estado).toBe("concluida");

    vida = receberEntrada(comecarRodada(vida, ctx), ctx, "Agora o relatório completo.");
    expect(vida.execucao?.planta.fluxo.nos.filter((n) => n.tipo === "agente").map((n) => n.id)).toEqual(["dados", "texto"]);
  });

  it("um agente que não é da equipe não recebe pedidos", () => {
    const ctx = contexto();
    expect(() => receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Oi", [], undefined, "quark")).toThrow("não está na equipe");
  });
});

describe("Etapa 29: trocar a IA de uma etapa no meio da execução", () => {
  it("vale para a etapa que ainda não começou e a conversa diz o que muda", () => {
    const ctx = contexto();
    let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Vendas de novembro.");
    // O Byte está fazendo a dele; a do Glitch ainda não começou.
    vida = trocarIaDaEtapa(vida, ctx, "texto", { provedor: "gemini", modelo: "gemini-x" }, "Gemini");
    expect(vida.execucao?.planta.fluxo.nos.find((n) => n.id === "texto")).toMatchObject({ motor: { provedor: "gemini" } });
    expect(vida.eventos.at(-1)).toMatchObject({ tipo: "nota", no_id: "texto" });
    expect(vida.eventos.at(-1)?.texto).toContain("Você trocou a IA da etapa de Glitch para Gemini");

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
