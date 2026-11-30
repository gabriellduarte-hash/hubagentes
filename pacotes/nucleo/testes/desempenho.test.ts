import { describe, expect, it } from "vitest";
import { type Desempenho, type Evento, numerosDaConversa, politicaDe, sugestoesDeDesempenho, type Vida } from "../src/index";

const DESDE = "2026-11-22T00:00:00.000Z";
const ev = (tipo: Evento["tipo"], autor: string, texto = "x", dados?: Record<string, unknown>, em = "2026-11-28T10:00:00.000Z"): Evento => ({
  id: `${tipo}-${autor}-${Math.random()}`,
  em,
  tipo,
  autor,
  texto,
  ...(dados ? { dados } : {}),
});

const vazio = (): Desempenho => ({
  desde: DESDE,
  dias: 7,
  total: { etapas: 0, falhas: 0, ms_medio: 0, tokens: 0, ferramentas: 0 },
  por_agente: [],
  por_ia: [],
  por_dia: [],
  conversa: { por_agente: {}, revisoes: { total: 0, com_ajuste: 0 }, execucoes: 0 },
});
const ctx = { nomes: (id: string) => ({ dot: "Dot", byte: "Byte", hex: "Hex" })[id] ?? id, ias: (p: string) => ({ groq: "Groq", ollama: "Ollama" })[p] ?? p };

describe("desempenho: os números da conversa (D40)", () => {
  it("conta entregas, etapas refeitas, avisos do hub e as revisões do Hex que pediram ajuste", () => {
    const vida: Vida = {
      rodadas: [],
      eventos: [
        ev("execucao_iniciada", "voce"),
        ev("entrega", "byte", "planilha v1"),
        ev("etapa", "byte", "refaça", { tentativa: 2 }),
        ev("entrega", "byte", "planilha v2"),
        ev("entrega", "dot", "resumo", { aviso: "A etapa 3 do roteiro não foi feita" }),
        ev("entrega", "hex", "PRECISA DE AJUSTE: o total não confere"),
        ev("entrega", "hex", "Versão final"),
        ev("entrega", "byte", "antiga", undefined, "2026-11-01T10:00:00.000Z"), // fora do período
      ],
    };
    const n = numerosDaConversa({ t: vida }, [{ id: "byte", arquetipo: "analista-dados" }, { id: "dot", arquetipo: "assistente-geral" }, { id: "hex", arquetipo: "revisor-qualidade" }], DESDE);
    expect(n.por_agente.byte).toEqual({ entregas: 2, refeitas: 1, avisos: 0 });
    expect(n.por_agente.dot).toEqual({ entregas: 1, refeitas: 0, avisos: 1 });
    expect(n.revisoes).toEqual({ total: 2, com_ajuste: 1 });
    expect(n.execucoes).toBe(1);
  });
});

describe("desempenho: as regras simples (D40)", () => {
  it("sem dados, diz que ainda não há o que mostrar", () => {
    expect(sugestoesDeDesempenho(vazio(), ctx)).toEqual([expect.objectContaining({ nivel: "dica", texto: expect.stringContaining("Ainda sem dados") })]);
  });

  it("IA que falha muito, Ollama lento, retrabalho e avisos viram sugestões com o número e o que fazer", () => {
    const d = vazio();
    d.total = { etapas: 12, falhas: 4, ms_medio: 90_000, tokens: 9000, ferramentas: 3 };
    d.por_ia = [
      { provedor: "groq", modelo: "openai/gpt-oss-120b", etapas: 6, falhas: 3, ms_medio: 4000, tokens: 5000, ferramentas: 1 },
      { provedor: "ollama", modelo: "qwen3:8b", etapas: 6, falhas: 1, ms_medio: 240_000, tokens: 4000, ferramentas: 2 },
    ];
    d.conversa.por_agente = { byte: { entregas: 4, refeitas: 2, avisos: 0 }, dot: { entregas: 3, refeitas: 0, avisos: 2 } };
    d.conversa.revisoes = { total: 2, com_ajuste: 2 };
    d.conversa.execucoes = 5;
    const s = sugestoesDeDesempenho(d, ctx).map((x) => x.texto);
    expect(s).toEqual([
      expect.stringContaining("Groq (openai/gpt-oss-120b) falhou em 50% das chamadas (3 de 6)"),
      expect.stringContaining("No Ollama, cada chamada levou em média 4,0 min"),
      expect.stringContaining("Você pediu ajuste em 50% das entregas de Byte"),
      expect.stringContaining("Dot entregou 2 vezes com aviso do hub"),
      expect.stringContaining("O Hex pediu ajuste em 2 de 2 revisões"),
    ]);
    // Com a reserva desligada, a sugestão manda ligar.
    const semReserva = sugestoesDeDesempenho(d, { ...ctx, politica: politicaDe({ politica: { reserva: false } as never }) });
    expect(semReserva[0]?.texto).toContain("ligue a reserva em Avançado");
  });

  it("tudo no Ollama, uma por vez: sugere subir para 2 se o computador aguentar; tudo certo vira um elogio", () => {
    const d = vazio();
    d.total = { etapas: 8, falhas: 0, ms_medio: 20_000, tokens: 1000, ferramentas: 0 };
    d.por_ia = [{ provedor: "ollama", modelo: "qwen3:4b", etapas: 8, falhas: 0, ms_medio: 20_000, tokens: 1000, ferramentas: 0 }];
    expect(sugestoesDeDesempenho(d, ctx).map((x) => x.texto)).toEqual([expect.stringContaining("dá para subir para 2")]);
    d.por_ia = [{ provedor: "groq", modelo: "m", etapas: 8, falhas: 0, ms_medio: 2000, tokens: 1000, ferramentas: 0 }];
    expect(sugestoesDeDesempenho(d, ctx).map((x) => x.texto)).toEqual(["Tudo certo: 100% das chamadas deram certo neste período, sem retrabalho fora do comum."]);
  });
});
