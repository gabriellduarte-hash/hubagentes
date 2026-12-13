import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, type Evento, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { buscarNoHistorico } from "../src/historico";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { criarProjeto } from "../src/projetos";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

function ambiente() {
  const casa = pastaTemporaria();
  const pasta = join(casa, "loja");
  mkdirSync(pasta, { recursive: true });
  const permissoes = criarPermissoes(join(casa, ".dados-hub"), casa);
  const armazem = armazemDeTeste();
  const projeto = criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
  return { casa, pasta, permissoes, armazem, projeto };
}

const ev = (id: string, tipo: Evento["tipo"], autor: string, texto: string, extra: Partial<Evento> = {}): Evento => ({ id, em: `2026-12-01T10:00:0${id.length}.000Z`, tipo, autor, texto, ...extra });

/** Duas tarefas (uma no projeto) com pedido, entrega e nota. */
function comTarefas(armazem: Armazem) {
  const r = armazem.retrato();
  const outra: Tarefa = { ...TAREFA, id: "outra", nome: "Outra coisa" };
  armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [{ ...TAREFA, projeto: "loja" }, outra] }]);
  const vidas = {
    [TAREFA.id]: {
      ...vidaNova(),
      rodadas: [{ id: "e1", numero: 1, gatilho: "manual" as const, iniciada_em: "2026-12-01T10:00:00.000Z", estado: "concluida" as const }],
      eventos: [
        ev("p1", "entrada", "voce", "Revise o catálogo de produtos", { execucao_id: "e1" }),
        ev("p0", "etapa", "assistente-geral", "Começou", { execucao_id: "e1", no_id: "triagem", dados: { titulo: "Revisar o catálogo" } }),
        ev("p2", "entrega", "assistente-geral", "Catálogo revisado: os preços estão em reais.", { execucao_id: "e1", no_id: "triagem", dados: { registro: { pendencias: "fotografar a vitrine" } } }),
        ev("p3", "nota", "voce", "Lembrar do fornecedor Papelaria Central"),
        ev("p4", "nota", "sistema", "Agendamento salvo."),
      ],
    },
    outra: { ...vidaNova(), eventos: [ev("o1", "entrega", "assistente-geral", "Catálogo de outra loja, fora do projeto.")] },
  };
  armazem.transacao(() => ({ vidas: vidas as never, resultado: undefined }));
}

describe("o histórico pesquisável", () => {
  it("acha entregas, pedidos, notas e documentos, sem ligar para acento, e pelo começo da palavra", () => {
    const { armazem, pasta } = ambiente();
    comTarefas(armazem);
    writeFileSync(join(pasta, ".hubagentes", "decisoes", "2026-11-20-banco.md"), "---\ntipo: decisao\n---\n\n# Banco de dados\n\nDecidimos usar Postgres no catálogo.\n");

    const doc = buscarNoHistorico(armazem, "postgres");
    expect(doc).toEqual([expect.objectContaining({ tipo: "documento", titulo: "Banco de dados (decisoes/2026-11-20-banco.md)", projeto: "loja", ref: join(pasta, ".hubagentes", "decisoes", "2026-11-20-banco.md") })]);
    expect(doc[0]!.trecho).toContain("«Postgres»");

    // "catalogo" sem acento e "catal" pela metade acham "catálogo"; o filtro do projeto tira a outra tarefa.
    expect(buscarNoHistorico(armazem, "catalogo").length).toBeGreaterThanOrEqual(3);
    const doProjeto = buscarNoHistorico(armazem, "catal", { projeto: "loja" });
    expect(doProjeto.map((a) => a.tipo).sort()).toEqual(["documento", "entrega", "pedido"]);
    expect(doProjeto.find((a) => a.tipo === "entrega")).toMatchObject({ titulo: "E-mails do dia · execução #1 · Revisar o catálogo", tarefa_id: TAREFA.id, ref: "e1" });

    // A pendência do registro também entra no texto da entrega.
    expect(buscarNoHistorico(armazem, "vitrine").map((a) => a.tipo)).toEqual(["entrega"]);
    // Só as notas da pessoa: as do sistema ficam de fora.
    expect(buscarNoHistorico(armazem, "fornecedor central").map((a) => a.tipo)).toEqual(["nota"]);
    expect(buscarNoHistorico(armazem, "agendamento salvo")).toEqual([]);
    expect(buscarNoHistorico(armazem, "   ")).toEqual([]);
    expect(buscarNoHistorico(armazem, 'aspas " e (parênteses)')).toEqual([]);
  });

  it("documento mudado ou apagado e tarefa excluída saem do índice", () => {
    const { armazem, pasta } = ambiente();
    comTarefas(armazem);
    const arquivo = join(pasta, ".hubagentes", "CONVENCOES.md");
    expect(buscarNoHistorico(armazem, "girassol")).toEqual([]);
    writeFileSync(arquivo, "# Convenções\n\n- A marca usa o girassol como símbolo e mais texto.\n");
    expect(buscarNoHistorico(armazem, "girassol").map((a) => a.tipo)).toEqual(["documento"]);

    const r = armazem.retrato();
    armazem.aplicar([
      { secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: r.espaco.tarefas.filter((t) => t.id !== "outra") },
      { secao: "vidas/outra", base: r.revisoes["vidas/outra"] ?? 0, valor: null },
    ]);
    expect(buscarNoHistorico(armazem, "outra loja")).toEqual([]);
  });

  it("sem FTS5 no SQLite, a busca vira LIKE e responde igual", () => {
    const { armazem } = ambiente();
    comTarefas(armazem);
    armazem.db.exec("DROP TABLE historico; DELETE FROM historico_fontes;");
    armazem.db.exec("CREATE TABLE historico (titulo TEXT, texto TEXT, chave TEXT, tipo TEXT, tarefa_id TEXT, projeto TEXT, ref TEXT, em TEXT)");
    const achados = buscarNoHistorico(armazem, "fornecedor", { projeto: undefined });
    expect(achados.map((a) => a.tipo)).toEqual(["nota"]);
    expect(achados[0]!.trecho).toContain("fornecedor");
  });
});

/** Um modelo de mentira que segue um roteiro de ferramentas (o teste de conexão responde "pronto"). */
function modelo(roteiro: { nome: string; argumentos: Record<string, unknown> }[], final: string) {
  const sistemas: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as { messages: { role: string; content: string | null }[]; tools?: { function: { name: string } }[] };
    if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    sistemas.push(String(corpo.messages[0]?.content));
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    const passo = roteiro[resultados.length];
    const mensagem = passo
      ? { content: null, tool_calls: [{ id: `c${resultados.length}`, type: "function", function: { name: passo.nome, arguments: JSON.stringify(passo.argumentos) } }] }
      : { content: `${final}${resultados.length ? `\n\n(viu: ${resultados.join(" | ")})` : ""}` };
    return Response.json({ model: "m", choices: [{ message: mensagem }] });
  }) as typeof fetch;
  return { buscar, sistemas };
}

async function rodarEtapa(armazem: Armazem, permissoes: ReturnType<typeof criarPermissoes>, m: ReturnType<typeof modelo>, antes?: (ctx: ContextoVida) => void) {
  const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes, pastaSaidas: pastaTemporaria(), buscar: m.buscar, esperas: [0, 0] });
  await ia.conectar("groq", "gsk_x");
  let n = 0;
  armazem.transacao((r) => {
    const tarefa = r.espaco.tarefas.find((t) => t.id === TAREFA.id)!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno };
    antes?.(ctx);
    return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Organize os pedidos.") }, resultado: undefined };
  });
  return ia;
}

describe("a etapa com checkpoint, registro e busca", () => {
  it("a entrega perde o 'Registro da etapa', que fica no evento", async () => {
    const { armazem, permissoes } = ambiente();
    const m = modelo([], "Pedidos organizados.\n\n## Registro da etapa\n- Mudou: pedidos em ordem\n- Arquivos: nenhum\n- Pendências: confirmar entregas");
    const ia = await rodarEtapa(armazem, permissoes, m);
    await Promise.all(ia.rodar());
    const entrega = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega")!;
    expect(entrega.texto).toBe("Pedidos organizados.");
    expect(entrega.dados?.registro).toEqual({ mudou: "pedidos em ordem", arquivos: "nenhum", pendencias: "confirmar entregas" });
  });

  it("a etapa que parou no meio recomeça sabendo o que já fez", async () => {
    const { armazem, permissoes } = ambiente();
    const m = modelo([], "Continuei de onde parei.");
    const ia = await rodarEtapa(armazem, permissoes, m);
    // O app fechou depois de a parte salvar um arquivo e mandar um e-mail (o registro do hub ficou).
    armazem.transacao((r) => {
      const v = r.vidas[TAREFA.id]!;
      const exec = v.execucao!.id;
      const feito = (id: string, texto: string, ferramenta: string): Evento => ({ id, em: new Date().toISOString(), tipo: "ferramenta", autor: "assistente-geral", texto, execucao_id: exec, no_id: "triagem", dados: { ferramenta, ok: true } });
      return { vidas: { [TAREFA.id]: { ...v, eventos: [...v.eventos, feito("f1", "Salvou ~/resumo.docx", "salvar_arquivo"), feito("f2", "Enviou o e-mail para ana@loja.com", "enviar_email")] } }, resultado: undefined };
    });
    await Promise.all(ia.rodar());
    expect(m.sistemas[0]).toContain("## Retomando esta etapa");
    expect(m.sistemas[0]).toContain("- Enviou o e-mail para ana@loja.com (já saiu: NÃO envie de novo)");
    const eventos = armazem.retrato().vidas[TAREFA.id]!.eventos;
    expect(eventos.find((e) => e.dados?.retomada)).toMatchObject({ tipo: "nota", no_id: "triagem", texto: 'Retomando "Separar e resumir os e-mails" de onde parou (2 ações já feitas).' });
  });

  it("numa tarefa de projeto, a IA da parte busca no histórico do projeto", async () => {
    const { armazem, permissoes, pasta } = ambiente();
    writeFileSync(join(pasta, ".hubagentes", "decisoes", "2026-11-20-frete.md"), "# Frete\n\nFrete grátis acima de R$ 200.\n");
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [{ ...TAREFA, projeto: "loja" }] }]);
    const m = modelo([{ nome: "buscar_no_projeto", argumentos: { consulta: "frete" } }], "Usei a decisão do frete.");
    const ia = await rodarEtapa(armazem, permissoes, m);
    await Promise.all(ia.rodar());
    const entrega = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega")!;
    expect(entrega.texto).toContain('Achados no histórico do projeto "Loja" para "frete"');
    expect(entrega.texto).toContain("[documento] Frete (decisoes/2026-11-20-frete.md)");
    expect(m.sistemas[0]).toContain("## Registro da etapa");
    const uso = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "ferramenta")!;
    expect(uso.texto).toBe('Buscou "frete" no projeto (1 achado)');
  });
});
