import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, receberEntrada, sugestoesDeDesempenho, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { criarProjeto } from "../src/projetos";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

/** Um Groq de mentira que guarda o que recebeu (sistema e pedido) e entrega um texto curto. */
function groq() {
  const recebidos: { sistema: string; pedido: string; modelo: string }[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }, { id: "llama-3.1-8b-instant" }] });
    const corpo = JSON.parse(String(init?.body)) as { model: string; messages: { role: string; content: string | null }[]; tools?: { function: { name: string } }[] };
    if (corpo.tools?.some((t) => t.function.name === "verificar") || !corpo.tools) return Response.json({ model: corpo.model, choices: [{ message: { content: "pronto" } }] });
    recebidos.push({ sistema: String(corpo.messages[0]?.content), pedido: String(corpo.messages[1]?.content), modelo: corpo.model });
    return Response.json({ model: corpo.model, choices: [{ message: { content: "Feito." } }], usage: { prompt_tokens: 900, completion_tokens: 10 } });
  }) as typeof fetch;
  return { buscar, recebidos };
}

async function rodar(armazem: Armazem, material: string, modelo?: string, permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria())) {
  const g = groq();
  const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes, pastaSaidas: pastaTemporaria(), buscar: g.buscar, esperas: [0, 0] });
  await ia.conectar("groq", "gsk_x");
  if (modelo) {
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno ?? 0, valor: { ...r.espaco.caderno, motor_padrao: { provedor: "groq", modelo } } }]);
  }
  let n = 0;
  armazem.transacao((r) => {
    const tarefa = r.espaco.tarefas.find((t) => t.id === TAREFA.id)!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno, agentes: r.espaco.agentes };
    return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, material) }, resultado: undefined };
  });
  await Promise.all(ia.rodar());
  return g.recebidos;
}

describe("o contexto sob medida no hub", () => {
  it("numa IA de janela pequena, o material encolhe e as instruções ficam inteiras", async () => {
    const armazem = armazemDeTeste();
    const material = `Pedidos do mês:\n${"Pedido 123: 10 resmas de papel A4 para o Colégio Santa Rita, entregar na segunda. ".repeat(500)}`;
    const [primeira] = await rodar(armazem, material, "llama-3.1-8b-instant");
    expect(primeira!.modelo).toBe("llama-3.1-8b-instant");
    expect(primeira!.sistema).toContain("## Seu cargo:");
    expect(primeira!.sistema).toContain("## Limites (valem sempre)");
    expect(primeira!.pedido).toContain("## Sua tarefa agora");
    expect(primeira!.pedido).toContain("[…o hub cortou");
    expect(primeira!.pedido.length).toBeLessThan(material.length);
    const uso = armazem.db.prepare("SELECT contexto, janela, cortes FROM uso WHERE agente_id = 'dot'").get() as { contexto: number; janela: number; cortes: number };
    expect(uso.janela).toBe(8_000);
    expect(uso.cortes).toBeGreaterThan(0);
    expect(uso.contexto).toBeLessThan(8_000);

    // O Desempenho mostra, e a regra sugere o que fazer depois de algumas etapas cortadas.
    const d = armazem.desempenho("2000-01-01");
    expect(d.por_ia[0]).toMatchObject({ provedor: "groq", modelo: "llama-3.1-8b-instant", janela: 8_000, com_corte: 1 });
    expect(d.por_ia[0]!.contexto_medio).toBeGreaterThan(0);
    const dobrado = { ...d, conversa: { por_agente: {}, revisoes: { total: 0, com_ajuste: 0 }, execucoes: 2 }, desde: "", dias: 7, por_ia: [{ ...d.por_ia[0]!, etapas: 4, com_corte: 3 }] };
    const s = sugestoesDeDesempenho(dobrado, { nomes: (x) => x, ias: () => "Groq" });
    expect(s.some((x) => x.texto.includes("não coube no contexto em 3 etapas"))).toBe(true);
  });

  it("numa IA grande, nada é cortado e o uso fica registrado", async () => {
    const armazem = armazemDeTeste();
    const [primeira] = await rodar(armazem, "3 e-mails de clientes");
    expect(primeira!.pedido).not.toContain("[…o hub cortou");
    const uso = armazem.db.prepare("SELECT contexto, janela, cortes FROM uso WHERE agente_id = 'dot'").get() as { contexto: number; janela: number; cortes: number };
    expect(uso).toMatchObject({ janela: 128_000, cortes: 0 });
    expect(uso.contexto).toBeGreaterThan(100);
  });

  it("na tarefa de um projeto, o pedido traz os trechos do histórico que combinam (fora a própria execução)", async () => {
    const casa = pastaTemporaria();
    const pasta = join(casa, "loja");
    mkdirSync(pasta);
    const permissoes = criarPermissoes(join(casa, ".dados"), casa);
    const armazem = armazemDeTeste();
    criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    writeFileSync(join(pasta, ".hubagentes", "decisoes", "2026-11-20-resmas.md"), "# Resmas\n\nComprar resmas sempre do fornecedor Papelaria Central.\n");
    writeFileSync(join(pasta, ".hubagentes", "decisoes", "2026-11-21-outra.md"), "# Outra\n\nAssunto que não tem nada a ver.\n");
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [{ ...TAREFA, projeto: "loja" }] }]);
    const [primeira] = await rodar(armazem, "Quantas resmas comprar este mês?", undefined, permissoes);
    expect(primeira!.pedido).toContain("## Do histórico do projeto (trechos que podem ajudar)");
    expect(primeira!.pedido).toContain("[documento] Resmas (decisoes/2026-11-20-resmas.md)");
    expect(primeira!.pedido).not.toContain("Assunto que não tem nada a ver");
    // O próprio pedido desta execução não volta como "histórico".
    expect(primeira!.pedido).not.toMatch(/\[pedido\]/);
  });
});
