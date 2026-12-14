/**
 * Etapa 38, parte 3: o aviso de pronto. Só as execuções que começaram sozinhas, terminaram bem
 * há pouco e ainda não foram avisadas; o texto leva a entrega (a primeira linha ou os arquivos).
 */
import type { Vida } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { JANELA_DO_AVISO_MS, prontasNovas, textoDoAviso } from "../src/estado/avisoDePronto";

const AGORA = Date.parse("2026-12-14T11:05:00.000Z");
const antes = (ms: number) => new Date(AGORA - ms).toISOString();

type Rodada = Vida["rodadas"][number];
const rodada = (id: string, numero: number, gatilho: Rodada["gatilho"], terminada_em: string, estado: Rodada["estado"] = "concluida"): Rodada => ({
  id,
  numero,
  gatilho,
  iniciada_em: antes(10 * 60_000),
  terminada_em,
  estado,
});
const fim = (execucao_id: string, dados: Record<string, unknown>): Vida["eventos"][number] => ({
  id: `fim-${execucao_id}`,
  em: AGORA.toString(),
  tipo: "concluida",
  autor: "sistema",
  texto: "",
  execucao_id,
  dados,
});

const tarefas = [
  { id: "t1", nome: "Relatório de vendas" },
  { id: "t2", nome: "Resumo do dia" },
];
const vidas: Record<string, Pick<Vida, "eventos" | "rodadas">> = {
  t1: {
    rodadas: [
      rodada("antiga", 1, "agendamento", antes(JANELA_DO_AVISO_MS + 1000)),
      rodada("nova", 2, "agendamento", antes(30_000)),
      rodada("minha", 3, "manual", antes(10_000)),
    ],
    eventos: [fim("nova", { saidas: [{ conteudo: "# Vendas subiram 12%\n\ndetalhes" }] }), fim("minha", { saidas: [{ conteudo: "ok" }] })],
  },
  t2: {
    rodadas: [rodada("gatilho", 1, "operacao", antes(5_000)), rodada("parou", 2, "agendamento", antes(1_000), "cancelada")],
    eventos: [fim("gatilho", { saidas: [], arquivos: ["/saidas/Resumo do dia/resumo.pdf"] })],
  },
};

describe("Etapa 38: o aviso de pronto", () => {
  it("avisa só as que começaram sozinhas, terminaram bem há pouco e ainda não foram vistas", () => {
    const novas = prontasNovas(tarefas, vidas, new Set(), AGORA);
    expect(novas.map((p) => [p.tarefa.id, p.execucao_id])).toEqual([
      ["t1", "nova"],
      ["t2", "gatilho"],
    ]);
    expect(prontasNovas(tarefas, vidas, new Set(["nova", "gatilho"]), AGORA)).toEqual([]);
    // Ao abrir o HUD bem depois, nada vira aviso.
    expect(prontasNovas(tarefas, vidas, new Set(), AGORA + JANELA_DO_AVISO_MS + 60_000)).toEqual([]);
  });

  it("o texto leva a entrega: a primeira linha do resultado, ou os arquivos", () => {
    const [vendas, resumo] = prontasNovas(tarefas, vidas, new Set(), AGORA);
    expect(textoDoAviso(vendas!)).toEqual({ titulo: '"Relatório de vendas" ficou pronta', corpo: "Vendas subiram 12%" });
    expect(textoDoAviso(resumo!)).toEqual({ titulo: '"Resumo do dia" ficou pronta', corpo: "Arquivo: resumo.pdf" });
  });
});
