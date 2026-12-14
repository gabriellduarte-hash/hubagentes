/**
 * Etapa 38, pronto quando: a tarefa do exemplo roda quatro segundas seguidas (no teste, com o
 * relógio adiantado) sem pedir nada depois da primeira. Cada execução segue o plano aprovado,
 * guardado na tarefa (o modelo).
 */
import { fluxoDoModelo, modeloDoRoteiro, planoDoPedido, receitaDoRoteiro, type Tarefa } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { conferirAgendas } from "../src/agendador";
import { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { catalogo, pastaTemporaria, planta } from "./apoio";

const EXEMPLO =
  "Puxe os dados da minha planilha de vendas toda segunda-feira, atualize os gráficos dos reports semanais e gere uma apresentação em PDF com os dados e os insights.";
const PEDIDO = `${EXEMPLO}\n\nResposta: a planilha está em ~/vendas.xlsx\nResposta: faça um arquivo novo a cada semana\nResposta: às 08:00`;
const DOMINGO = new Date(Date.UTC(2026, 11, 13, 12));
const segunda = (semana: number) => new Date(Date.UTC(2026, 11, 14 + 7 * semana, 8, 1));

/** A tarefa como o HUD guarda ao clicar em "Agendar" (agendarDoRoteiro), no fuso UTC do teste. */
function tarefaDoExemplo(): Tarefa {
  const plano = planoDoPedido(PEDIDO, [], DOMINGO);
  expect(plano.perguntas ?? []).toEqual([]); // respondido: nada mais a perguntar
  const modelo = modeloDoRoteiro(plano, receitaDoRoteiro(plano) ?? "analista-dados", PEDIDO, { planoNaTarefa: true });
  return {
    id: "vendas",
    nome: plano.titulo,
    descricao: plano.quando.descricao,
    agendamento: modelo.agendamento,
    fuso: "UTC",
    ativa: true,
    criada_em: DOMINGO.toISOString(),
    fluxo: fluxoDoModelo(modelo),
    plano,
  };
}

/** Uma IA de mentira que guarda cada pedido (a mensagem da pessoa) que recebe. */
function iaFalsa() {
  const pedidos: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as { model: string; messages: { role: string; content: unknown }[]; tools?: unknown[] };
    if (!corpo.tools) return Response.json({ model: corpo.model, choices: [{ message: { content: "pronto" } }] });
    pedidos.push(String(corpo.messages.find((m) => m.role === "user")?.content));
    return Response.json({ model: corpo.model, choices: [{ message: { content: `Relatório da semana ${pedidos.length}: vendas subiram 4%.` } }] });
  }) as typeof fetch;
  return { buscar, pedidos };
}

describe("Etapa 38: a tarefa do exemplo roda sozinha", () => {
  it("quatro segundas seguidas, cada uma seguindo o plano aprovado, sem pedir nada", async () => {
    const tarefa = tarefaDoExemplo();
    expect(tarefa.agendamento).toEqual({ tipo: "semanal", dias: ["seg"], hora: "08:00" });
    const armazem = new Armazem(pastaTemporaria());
    armazem.substituir({ versao: 2, caderno: { ...planta.caderno, motor_padrao: { provedor: "groq", modelo: "openai/gpt-oss-120b" } }, tarefas: [tarefa] });
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    cofre.guardar("groq", "gsk_x");
    const { buscar, pedidos } = iaFalsa();
    const ia = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
    const vida = () => armazem.retrato().vidas.vendas!;
    try {
      for (let semana = 0; semana < 4; semana++) {
        expect(conferirAgendas(armazem, catalogo, segunda(semana))).toEqual([tarefa.nome]);
        for (let i = 0; i < 500 && vida().rodadas.at(-1)?.estado !== "concluida"; i++) {
          await Promise.all(ia.rodar());
          await new Promise((p) => setTimeout(p, 5));
        }
        expect(vida().rodadas.at(-1)).toMatchObject({ numero: semana + 1, gatilho: "agendamento", estado: "concluida" });
      }
      // Nada foi pedido à pessoa: nem material, nem aprovação, nem horário perdido.
      expect(vida().eventos.filter((e) => ["pedido_entrada", "aprovacao_pedida", "perdida", "pulada", "erro"].includes(e.tipo))).toEqual([]);
      // Cada execução recebeu o plano aprovado, com as etapas do §3.
      expect(pedidos).toHaveLength(4);
      for (const p of pedidos) {
        expect(p).toContain("Roteiro do pedido");
        expect(p).toContain('1. Ler a planilha "vendas.xlsx" (no computador)');
        expect(p).toContain("5. Montar a apresentação em PDF");
      }
    } finally {
      ia.parar();
    }
  }, 30_000);
});
