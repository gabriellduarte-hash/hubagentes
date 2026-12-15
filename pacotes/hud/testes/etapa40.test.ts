/**
 * Etapa 40 (§3, passo 5): o aviso de pronto leva o arquivo que a IA entregou (o PDF do report).
 */
import { describe, expect, it } from "vitest";
import type { Vida } from "@hubagentes/nucleo";
import { JANELA_DO_AVISO_MS, paradasNovas, type ProntaNova, textoDoAviso } from "../src/estado/avisoDePronto";

const pronta = (p: Partial<ProntaNova>): ProntaNova => ({
  execucao_id: "e1",
  numero: 1,
  gatilho: "agendamento",
  quando: "2026-12-14T08:00:00.000Z",
  terminada_em: "2026-12-14T08:03:00.000Z",
  estado: "concluida",
  arquivos: ["Reports semanais.md"],
  entregues: [{ nome: "Report S3.pdf", caminho: "/saidas/Reports semanais de vendas/Reports semanais/Report S3.pdf" }],
  tarefa: { id: "report", nome: "Reports semanais de vendas" },
  ...p,
});

describe("Etapa 40: o aviso de pronto com o PDF", () => {
  it("a primeira linha da entrega e o PDF (sem repetir quando a linha já cita o arquivo)", () => {
    expect(textoDoAviso(pronta({ resumo: "A S3 vendeu R$ 3.733,10." }))).toEqual({
      titulo: '"Reports semanais de vendas" ficou pronta',
      corpo: "A S3 vendeu R$ 3.733,10. (Arquivo: Report S3.pdf)",
    });
    expect(textoDoAviso(pronta({ resumo: "Report da semana pronto: Resultados/Reports semanais/Report S3.pdf." })).corpo).toBe(
      "Report da semana pronto: Resultados/Reports semanais/Report S3.pdf.",
    );
    // Sem a linha, o PDF vem antes das cópias do hub; sem nada, a conversa.
    expect(textoDoAviso(pronta({})).corpo).toBe("Arquivo: Report S3.pdf");
    expect(textoDoAviso(pronta({ entregues: [], arquivos: [] })).corpo).toBe("A entrega está na conversa da tarefa.");
  });
});

describe("Etapa 40: o aviso quando algo falha (§3, passo 5)", () => {
  const AGORA = Date.parse("2026-12-14T08:10:00.000Z");
  const tarefas = [{ id: "report", nome: "Reports semanais de vendas" }];
  type Rodada = Vida["rodadas"][number];
  const rodada = (r: Partial<Rodada>): Rodada => ({ id: "e1", numero: 1, gatilho: "agendamento", iniciada_em: "2026-12-14T08:00:00.000Z", estado: "em_andamento", ...r }) as Rodada;
  const vidas = (r: Partial<Rodada>, eventos: Vida["eventos"] = []) => ({ report: { rodadas: [rodada(r)], eventos } });

  it("a IA falhou: o que houve e o que fazer, uma vez só por tentativa; na execução manual, não", () => {
    const falhas = { "report::r1": { noId: "r1", tentativa: 1, mensagem: "Chegou o limite do plano", ajuda: { texto: "Espere o limite voltar ou conecte outra IA." } } };
    const novas = paradasNovas(tarefas, vidas({}), falhas, {}, new Set(), AGORA);
    expect(novas).toEqual([
      {
        marca: "falha#e1#r1#1",
        tarefa: tarefas[0],
        execucao_id: "e1",
        titulo: '"Reports semanais de vendas" parou',
        corpo: "Chegou o limite do plano. Espere o limite voltar ou conecte outra IA.",
      },
    ]);
    expect(paradasNovas(tarefas, vidas({}), falhas, {}, new Set(["falha#e1#r1#1"]), AGORA)).toEqual([]);
    expect(paradasNovas(tarefas, vidas({ gatilho: "manual" }), falhas, {}, new Set(), AGORA)).toEqual([]);
    // Outra tarefa com a mesma parte não conta.
    expect(paradasNovas(tarefas, vidas({}), { "outra::r1": falhas["report::r1"] }, {}, new Set(), AGORA)).toEqual([]);
  });

  it("uma parte espera a permissão; a execução cancelada sozinha há pouco também avisa", () => {
    const pedidos = { "report::r1": { noId: "r1", parte: "Montar o report", motivo: "a pasta não está autorizada" } };
    expect(paradasNovas(tarefas, vidas({}), {}, pedidos, new Set(), AGORA).map((p) => [p.titulo, p.corpo])).toEqual([
      ['"Reports semanais de vendas" espera você', '"Montar o report" precisa da sua permissão para continuar (a pasta não está autorizada).'],
    ]);
    const terminou = new Date(AGORA - JANELA_DO_AVISO_MS / 2).toISOString();
    const cancelada = vidas({ estado: "cancelada", terminada_em: terminou, resumo: "Passou do tempo da execução (30 min)." } as Partial<Rodada>);
    expect(paradasNovas(tarefas, cancelada, {}, {}, new Set(), AGORA).map((p) => [p.titulo, p.corpo])).toEqual([
      ['"Reports semanais de vendas" não terminou', "Passou do tempo da execução (30 min)."],
    ]);
    // Cancelada por você: sem aviso.
    const porVoce = vidas({ estado: "cancelada", terminada_em: terminou, resumo: "Cancelada por você." } as Partial<Rodada>);
    expect(paradasNovas(tarefas, porVoce, {}, {}, new Set(), AGORA)).toEqual([]);
  });
});
