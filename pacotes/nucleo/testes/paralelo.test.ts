import { describe, expect, it } from "vitest";
import {
  comecarRodada,
  type ContextoVida,
  entregar,
  entregarEtapa,
  etapaAtual,
  etapasAtuais,
  etapasEmAndamento,
  iniciarExecucao,
  paralelasDaPlanta,
  politicaDe,
  proximaEtapa,
  receberEntrada,
  type Tarefa,
  vidaNova,
} from "../src/index";
import { agente, catalogo, entrada, papelaria, planta, saida } from "./apoio";

const FIXO = { id: "teste", agora: "2026-11-29T12:00:00.000Z" };

/** e → a, e → b, e → c; os três → s. Três ramos independentes. */
const tresRamos = planta(
  [entrada("e"), agente("a", "ana"), agente("b", "beto"), agente("c", "ana"), saida("s")],
  [["e", "a"], ["e", "b"], ["e", "c"], ["a", "s"], ["b", "s"], ["c", "s"]],
);

const emAndamento = (ex: Parameters<typeof etapasEmAndamento>[0]) => etapasEmAndamento(ex, catalogo).map((e) => e.no_id);

describe("etapas em paralelo (D38)", () => {
  it("sem limite na execução, é uma de cada vez, como sempre", () => {
    let ex = iniciarExecucao(tresRamos, { e: "material" }, catalogo, FIXO);
    ex = proximaEtapa(ex, catalogo).execucao;
    expect(emAndamento(ex)).toEqual(["a"]);
    expect(ex.paralelas).toBeUndefined();
  });

  it("com limite 2, dois ramos começam juntos; o terceiro entra quando um termina", () => {
    let ex = iniciarExecucao(tresRamos, { e: "material" }, catalogo, { ...FIXO, paralelas: 2 });
    const r = proximaEtapa(ex, catalogo);
    ex = r.execucao;
    expect(r.resposta.tipo === "etapa" && r.resposta.etapa.no_id).toBe("a");
    expect(emAndamento(ex)).toEqual(["a", "b"]);

    // Pedir de novo não começa mais nada: as vagas estão ocupadas.
    expect(emAndamento(proximaEtapa(ex, catalogo).execucao)).toEqual(["a", "b"]);

    // O segundo termina antes do primeiro: tudo bem, cada etapa é entregue pelo id.
    ex = entregar(ex, "b", "parte do Beto");
    ex = proximaEtapa(ex, catalogo).execucao;
    expect(emAndamento(ex)).toEqual(["a", "c"]);
    ex = entregar(ex, "c", "parte C");
    ex = entregar(ex, "a", "parte A");
    const fim = proximaEtapa(ex, catalogo);
    expect(fim.resposta.tipo).toBe("concluida");
    expect(fim.resposta.tipo === "concluida" && fim.resposta.saidas[0]?.conteudo).toContain("parte do Beto");
  });

  it("uma etapa que depende de outra espera, mesmo com vaga sobrando", () => {
    const p = planta(
      [entrada("e"), agente("a", "ana"), agente("b", "beto"), saida("s")],
      [["e", "a"], ["a", "b"], ["b", "s"]],
    );
    let ex = iniciarExecucao(p, { e: "material" }, catalogo, { ...FIXO, paralelas: 3 });
    ex = proximaEtapa(ex, catalogo).execucao;
    expect(emAndamento(ex)).toEqual(["a"]);
  });
});

describe("paralelo na vida da tarefa (D38)", () => {
  const tarefa: Tarefa = {
    id: "papelaria",
    nome: papelaria.nome,
    descricao: "",
    agendamento: { tipo: "manual" },
    fuso: "America/Sao_Paulo",
    ativa: true,
    criada_em: new Date(2026, 10, 20, 9, 0).toISOString(),
    fluxo: structuredClone(papelaria.fluxo),
  };
  const nuvem = { ...papelaria.caderno, motor_padrao: { provedor: "groq" as const, modelo: "m" } };
  const ctx = (extra: Partial<ContextoVida> = {}): ContextoVida => {
    let n = 0;
    return { agora: new Date(2026, 10, 29, 10, 0), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: nuvem, agentes: papelaria.agentes, ...extra };
  };

  it("o limite vem da política e da IA dos agentes: nuvem 3, computador 1, sem IA 1", () => {
    expect(paralelasDaPlanta(papelaria, { caderno: nuvem, agentes: papelaria.agentes })).toBe(3);
    const local = { ...papelaria.caderno, motor_padrao: { provedor: "ollama" as const, modelo: "qwen3:4b" } };
    expect(paralelasDaPlanta(papelaria, { caderno: local, agentes: papelaria.agentes })).toBe(1);
    expect(paralelasDaPlanta(papelaria, { caderno: papelaria.caderno, agentes: papelaria.agentes })).toBe(1);
    const ajustada = { ...nuvem, politica: politicaDe({ politica: { simultaneas: { local: 1, nuvem: 5, assinatura: 1 } } as never }) };
    // D44: no máximo 4 agentes ao mesmo tempo por tarefa (o perfil inicial); ajustável.
    expect(paralelasDaPlanta(papelaria, { caderno: ajustada, agentes: papelaria.agentes })).toBe(4);
    const solta = { ...nuvem, politica: politicaDe({ politica: { simultaneas: { local: 1, nuvem: 5, assinatura: 1 }, agentes_por_tarefa: 8 } } as never) };
    expect(paralelasDaPlanta(papelaria, { caderno: solta, agentes: papelaria.agentes })).toBe(5);
  });

  it("com o executor do hub, os ramos independentes da papelaria começam juntos", () => {
    const c = ctx({ paralelo: true });
    const vida = receberEntrada(comecarRodada(vidaNova(), c), c, "e-mails do dia");
    expect(vida.execucao?.paralelas).toBe(3);
    const atuais = etapasAtuais(vida, catalogo).map((e) => e.no_id);
    expect(atuais.length).toBeGreaterThan(1);
    expect(atuais).toContain("triagem");
    // Um evento "etapa" para cada agente que começou.
    expect(vida.eventos.filter((e) => e.tipo === "etapa").map((e) => e.no_id)).toEqual(atuais);

    // Entrega a segunda pelo id: a primeira continua em andamento.
    const segunda = atuais[1]!;
    const depois = entregarEtapa(vida, c, "feito", {}, segunda);
    expect(depois.eventos.find((e) => e.tipo === "entrega")?.no_id).toBe(segunda);
    expect(etapaAtual(depois, catalogo)?.no_id).toBe("triagem");
  });

  it("com uma IA conectada por MCP (via), continua uma de cada vez", () => {
    const c = ctx({ paralelo: true, via: "Claude Code" });
    const vida = receberEntrada(comecarRodada(vidaNova(), c), c, "e-mails do dia");
    expect(vida.execucao?.paralelas).toBeUndefined();
    expect(etapasAtuais(vida, catalogo)).toHaveLength(1);
  });
});
