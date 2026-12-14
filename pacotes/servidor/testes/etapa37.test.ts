/**
 * Etapa 37 (§5.4): a tarefa sem projeto também tem contexto. No trabalho dividido, a parte que vem
 * depois recebe, nas instruções, o pedido e o que as outras partes já entregaram. É o mesmo caminho
 * da nota do projeto, que chega também às IAs com ferramentas próprias.
 */
import { comecarRodada, type ContextoVida, notaDaTarefa, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

/** Uma IA de mentira que guarda as instruções (a mensagem de sistema) de cada chamada. */
function iaFalsa() {
  const sistemas: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as { model: string; messages: { role: string; content: unknown }[]; tools?: unknown[] };
    if (!corpo.tools) return Response.json({ model: corpo.model, choices: [{ message: { content: "pronto" } }] });
    sistemas.push(String(corpo.messages[0]?.content));
    return Response.json({ model: corpo.model, choices: [{ message: { content: `Feito: parte ${sistemas.length}.` } }] });
  }) as typeof fetch;
  return { buscar, sistemas };
}

function montar(buscar: typeof fetch) {
  const armazem = armazemDeTeste();
  const cofre = criarCofre(pastaTemporaria(), "arquivo");
  cofre.guardar("groq", "gsk_x");
  const r = armazem.retrato();
  armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, motor_padrao: { provedor: "groq", modelo: "openai/gpt-oss-120b" } } }]);
  const ia = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
  let n = 0;
  armazem.transacao((atual) => {
    const tarefa = atual.espaco.tarefas[0]!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: atual.espaco.caderno };
    return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes pedindo orçamento") }, resultado: undefined };
  });
  return { armazem, ia };
}

const entregaDe = (armazem: Armazem, noId: string) => armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega" && e.no_id === noId);

describe("Etapa 37 (§5.4): o contexto de uma tarefa sem projeto", () => {
  it("a nota: o pedido (sem os anexos) e as entregas das outras partes, curtas; sem entrega de outra parte, nada", () => {
    expect(notaDaTarefa({ nome: "Relatório", pedido: "Faça o relatório.", entregas: [] })).toBeUndefined();
    const nota = notaDaTarefa({
      nome: "Relatório",
      pedido: "Faça o relatório da semana.\n\n### Arquivo anexado: vendas.csv\nmes,total\njan,10",
      entregas: [{ parte: "Calcular os totais", texto: `Total: R$ 10.\n\n${"detalhe ".repeat(100)}` }],
    })!;
    expect(nota).toContain("## A tarefa: Relatório");
    expect(nota).toContain("### O pedido\n\nFaça o relatório da semana.");
    expect(nota).not.toContain("vendas.csv");
    expect(nota).toMatch(/- Calcular os totais: Total: R\$ 10\. detalhe .*…$/);
    expect(nota.length).toBeLessThan(1000);
  });

  it("no trabalho dividido, a parte de depois recebe o pedido e o que as outras já entregaram, nas instruções", async () => {
    const { buscar, sistemas } = iaFalsa();
    const { armazem, ia } = montar(buscar);
    try {
      for (let i = 0; i < 500 && !entregaDe(armazem, "respostas"); i++) {
        await Promise.all(ia.rodar());
        await new Promise((p) => setTimeout(p, 10));
      }
      expect(entregaDe(armazem, "respostas")).toBeDefined();
      // A primeira parte não tem entrega de outra antes: o pedido já é o material dela.
      expect(sistemas[0]).not.toContain("## A tarefa:");
      const comNota = sistemas.filter((s) => s.includes("## A tarefa: E-mails do dia"));
      expect(comNota.length).toBeGreaterThan(0);
      const ultima = comNota.at(-1)!;
      expect(ultima).toContain("3 e-mails de clientes pedindo orçamento");
      expect(ultima).toMatch(/- Separar e resumir os e-mails: Feito: parte \d\./);
    } finally {
      ia.parar();
    }
  });
});
