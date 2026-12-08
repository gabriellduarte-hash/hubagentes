import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type AprovacaoPrevia, comecarRodada, type ContextoVida, type Evento, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarAprendiz } from "../src/autonomia";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const AGENDADA: Tarefa = { ...TAREFA, agendamento: { tipo: "semanal", dias: ["seg"], hora: "09:00" } };

/** O modelo pede uma ferramenta e entrega; guarda as ferramentas oferecidas. */
function modelo(passo?: { nome: string; argumentos: Record<string, unknown> }) {
  const oferecidas: string[][] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as { messages: { role: string; content: string | null }[]; tools?: { function: { name: string } }[] };
    if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    oferecidas.push(corpo.tools.map((t) => t.function.name));
    const feitos = corpo.messages.filter((m) => m.role === "tool").length;
    const mensagem =
      passo && !feitos
        ? { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: passo.nome, arguments: JSON.stringify(passo.argumentos) } }] }
        : { content: "Feito." };
    return Response.json({ model: "m", choices: [{ message: mensagem }] });
  }) as typeof fetch;
  return { buscar, oferecidas };
}

function montar(
  m: ReturnType<typeof modelo>,
  opcoes: { tarefa?: Tarefa; aprovacoes?: AprovacaoPrevia[]; autonomia?: "reativo" | "coordenado"; politica?: Record<string, unknown>; dot?: Record<string, unknown> } = {},
) {
  const armazem = armazemDeTeste();
  const casa = pastaTemporaria();
  const pasta = join(casa, "Trabalho");
  mkdirSync(pasta);
  writeFileSync(join(pasta, "resumo.md"), "antigo");
  const permissoes = criarPermissoes(join(casa, ".dados"), casa);
  permissoes.autorizar(pasta, true);
  const r = armazem.retrato();
  armazem.aplicar([
    { secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [opcoes.tarefa ?? AGENDADA] },
    { secao: "agentes", base: r.revisoes.agentes ?? 0, valor: r.espaco.agentes.map((a) => (a.id === "dot" ? { ...a, ...(opcoes.autonomia ? { autonomia: opcoes.autonomia } : {}), ...opcoes.dot } : a)) },
    ...(opcoes.politica ? [{ secao: "caderno", base: r.revisoes.caderno ?? 0, valor: { ...r.espaco.caderno, politica: opcoes.politica } }] : []),
  ]);
  const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes, pastaSaidas: pastaTemporaria(), buscar: m.buscar, esperas: [0, 0] });
  return { armazem, ia, pasta };
}

/** Abre a execução (do agendamento, com o "disparo", ou manual), com as aprovações já na vida. */
function abrir(armazem: Armazem, op: { agendamento: boolean; aprovacoes?: AprovacaoPrevia[]; iniciadaHa?: number }) {
  let n = 0;
  armazem.transacao((r) => {
    const tarefa = r.espaco.tarefas[0]!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno, agentes: r.espaco.agentes };
    let vida = receberEntrada(comecarRodada({ ...vidaNova(), aprovacoes: op.aprovacoes ?? [] }, ctx), ctx, "Atualize o resumo.md.");
    const execucao = vida.execucao!;
    if (op.iniciadaHa) vida = { ...vida, execucao: { ...execucao, iniciada_em: new Date(Date.now() - op.iniciadaHa * 60_000).toISOString() } };
    if (op.agendamento) vida = { ...vida, eventos: [...vida.eventos, { id: "disparo-1", em: new Date().toISOString(), tipo: "disparo", autor: "sistema", texto: "No horário.", execucao_id: execucao.id }] };
    return { vidas: { [tarefa.id]: vida }, resultado: undefined };
  });
}

const usos = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.tipo === "ferramenta");

describe("a aprovação prévia na execução", () => {
  const SALVAR = { nome: "salvar_arquivo", argumentos: { caminho: "resumo.md", conteudo: "novo" } };
  const aprovado = (pasta: string): AprovacaoPrevia => ({ ferramenta: "salvar_arquivo", acao: "escrever", alvo: join(pasta, "resumo.md"), em: "2026-12-01", origem: "primeira_execucao" });

  it("assistido, no horário: o que já foi aprovado segue sem perguntar", async () => {
    const { armazem, ia, pasta } = montar(modelo(SALVAR));
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: true, aprovacoes: [aprovado(pasta)] });
    await Promise.all(ia.rodar());
    expect(Object.keys(ia.estado().pedidos)).toEqual([]);
    expect(readFileSync(join(pasta, "resumo.md"), "utf8")).toBe("novo");
    expect(usos(armazem)[0]?.dados?.permissao).toMatchObject({ ferramenta: "salvar_arquivo", acao: "escrever", caminho: join(pasta, "resumo.md"), resposta: "antes" });
  });

  it("assistido, fora do horário (execução manual): pergunta, e a resposta fica no evento", async () => {
    const { armazem, ia, pasta } = montar(modelo(SALVAR));
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false, aprovacoes: [aprovado(pasta)] });
    const [promessa] = ia.rodar();
    let pedido: { id: string } | undefined;
    for (let i = 0; i < 200 && !pedido; i++) {
      pedido = Object.values(ia.estado().pedidos)[0];
      if (!pedido) await new Promise((r) => setTimeout(r, 10));
    }
    expect(pedido).toBeDefined();
    ia.responder(TAREFA.id, pedido!.id, false);
    await promessa;
    expect(readFileSync(join(pasta, "resumo.md"), "utf8")).toBe("antigo");
    expect(usos(armazem)[0]?.dados).toMatchObject({ ok: false, permissao: { resposta: false } });
  });

  it("coordenado: o que já foi aprovado segue também na execução manual", async () => {
    const { armazem, ia, pasta } = montar(modelo(SALVAR), { autonomia: "coordenado" });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false, aprovacoes: [aprovado(pasta)] });
    await Promise.all(ia.rodar());
    expect(readFileSync(join(pasta, "resumo.md"), "utf8")).toBe("novo");
    expect(usos(armazem)[0]?.dados?.permissao).toMatchObject({ resposta: "antes" });
  });

  it("reativo: não recebe a ferramenta de pedir ajuda", async () => {
    const m = modelo();
    const { armazem, ia } = montar(m, { autonomia: "reativo" });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false });
    await Promise.all(ia.rodar());
    expect(m.oferecidas[0]).not.toContain("pedir_ajuda");
    const outro = modelo();
    const assistido = montar(outro);
    await assistido.ia.conectar("groq", "gsk_x");
    abrir(assistido.armazem, { agendamento: false });
    await Promise.all(assistido.ia.rodar());
    expect(outro.oferecidas[0]).toContain("pedir_ajuda");
  });
});

describe("os limites da política", () => {
  it("passou do tempo por execução: a etapa não começa e diz o porquê", async () => {
    const m = modelo();
    const { armazem, ia } = montar(m, { politica: { tempo_execucao: 30 } });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false, iniciadaHa: 45 });
    expect(ia.rodar()).toHaveLength(0);
    expect(Object.values(ia.estado().falhas)[0]).toMatchObject({ tipo: "cota", mensagem: expect.stringContaining("passou de 30 minutos") });
    expect(m.oferecidas).toEqual([]);
  });
});

/** Uma execução terminada, montada à mão: os usos de ferramenta (com a permissão) e o fim. */
function terminada(armazem: Armazem, execucaoId: string, eventos: Omit<Evento, "id" | "em" | "execucao_id">[]) {
  armazem.transacao((r) => {
    const v = r.vidas[TAREFA.id] ?? vidaNova();
    const novos = eventos.map((e, i) => ({ ...e, id: `${execucaoId}-${i}`, em: new Date().toISOString(), execucao_id: execucaoId }) as Evento);
    return {
      vidas: { [TAREFA.id]: { ...v, rodadas: [...v.rodadas, { id: execucaoId, numero: v.rodadas.length + 1, gatilho: "agendamento", iniciada_em: new Date().toISOString(), estado: "concluida" }], eventos: [...v.eventos, ...novos] } },
      resultado: undefined,
    };
  });
}

describe("o hub aprende no fim da execução agendada (D55)", () => {
  const envio = (resposta: boolean) => ({ tipo: "ferramenta" as const, autor: "dot", texto: "Enviou", dados: { ok: resposta, permissao: { ferramenta: "enviar_email", acao: "enviar", caminho: "ana@loja.com", resposta } } });

  it("tudo permitido: aprende, com uma nota; depois um erro desfaz", () => {
    const { armazem } = montar(modelo());
    const aprender = criarAprendiz(armazem, catalogo);
    aprender(); // o hub abriu: o que já tinha terminado não conta

    terminada(armazem, "e1", [envio(true), { tipo: "concluida", autor: "sistema", texto: "Concluída." }]);
    aprender();
    let vida = armazem.retrato().vidas[TAREFA.id]!;
    expect(vida.aprovacoes).toEqual([expect.objectContaining({ ferramenta: "enviar_email", alvo: "ana@loja.com", origem: "primeira_execucao", execucao_id: "e1" })]);
    expect(vida.eventos.at(-1)).toMatchObject({ tipo: "nota", texto: expect.stringContaining("segue sem perguntar: o envio para ana@loja.com") });

    aprender(); // a mesma execução não conta duas vezes
    expect(armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.dados?.aprovacoes)).toHaveLength(1);

    terminada(armazem, "e2", [{ tipo: "erro", autor: "sistema", texto: "A IA falhou." }, { tipo: "concluida", autor: "sistema", texto: "Concluída." }]);
    aprender();
    vida = armazem.retrato().vidas[TAREFA.id]!;
    expect(vida.aprovacoes).toEqual([]);
    expect(vida.eventos.at(-1)?.texto).toMatch(/volta a perguntar \(o envio para ana@loja.com\)/);
  });

  it("tarefa manual não aprende (a pessoa está sempre olhando)", () => {
    const { armazem } = montar(modelo(), { tarefa: TAREFA });
    const aprender = criarAprendiz(armazem, catalogo);
    aprender();
    terminada(armazem, "e1", [envio(true), { tipo: "concluida", autor: "sistema", texto: "Concluída." }]);
    aprender();
    expect(armazem.retrato().vidas[TAREFA.id]!.aprovacoes ?? []).toEqual([]);
  });
});

describe("Etapa 30: ferramentas e autonomia por tarefa", () => {
  const esperarPedido = async (ia: ReturnType<typeof montar>["ia"]) => {
    for (let i = 0; i < 200; i++) {
      const pedido = Object.values(ia.estado().pedidos)[0];
      if (pedido) return pedido;
      await new Promise((r) => setTimeout(r, 10));
    }
    return undefined;
  };

  it("serviço bloqueado na tarefa: o agente nem recebe as ferramentas dele", async () => {
    const m = modelo();
    const { armazem, ia } = montar(m, { tarefa: { ...AGENDADA, servicos: { arquivos: "bloqueado" } } });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false });
    await Promise.all(ia.rodar());
    // Etapa 11: usar_skill só lê o passo a passo das skills; nenhum serviço o bloqueia.
    expect(m.oferecidas[0]).toEqual(["enviar_email", "usar_skill", "pedir_ajuda"]);
  });

  it("a etapa desliga ferramentas uma a uma (o id ou o começo dele)", async () => {
    const m = modelo();
    const nos = AGENDADA.fluxo.nos.map((n) => (n.id === "triagem" ? { ...n, ferramentas_fora: ["enviar_email", "pedir_ajuda"] } : n));
    const { armazem, ia } = montar(m, { tarefa: { ...AGENDADA, fluxo: { ...AGENDADA.fluxo, nos } } });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false });
    await Promise.all(ia.rodar());
    expect(m.oferecidas[0]).toEqual(["ler_arquivo", "listar_pasta", "salvar_arquivo", "usar_skill"]);
  });

  it("vale o mais restrito: a equipe bloqueia o e-mail e a tarefa não consegue liberar", async () => {
    const m = modelo();
    const { armazem, ia } = montar(m, { politica: { servicos: { email: "bloqueado" } }, tarefa: { ...AGENDADA, servicos: { email: "automatico" } } });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false });
    await Promise.all(ia.rodar());
    expect(m.oferecidas[0]).not.toContain("enviar_email");
  });

  it("manual: a pasta liberada pergunta, sem o botão 'sempre', e a aprovação prévia não vale", async () => {
    // Um arquivo novo na pasta liberada: no automático, sairia sem perguntar.
    const NOVO = { nome: "salvar_arquivo", argumentos: { caminho: "novo.md", conteudo: "novo" } };
    const { armazem, ia, pasta } = montar(modelo(NOVO), { autonomia: "coordenado", tarefa: { ...AGENDADA, servicos: { arquivos: "manual" } } });
    await ia.conectar("groq", "gsk_x");
    const aprovado: AprovacaoPrevia = { ferramenta: "salvar_arquivo", acao: "escrever", alvo: join(pasta, "novo.md"), em: "2026-12-01", origem: "primeira_execucao" };
    abrir(armazem, { agendamento: true, aprovacoes: [aprovado] });
    const [promessa] = ia.rodar();
    const pedido = await esperarPedido(ia);
    expect(pedido).toMatchObject({ ferramenta: "salvar_arquivo", sempre: null, motivo: "Arquivos e dados está em manual nesta tarefa: cada uso espera você" });
    ia.responder(TAREFA.id, pedido!.id, true);
    await promessa;
    expect(readFileSync(join(pasta, "novo.md"), "utf8")).toBe("novo");
    expect(usos(armazem)[0]?.dados?.permissao).toMatchObject({ resposta: true });
  });

  it("automático: o mesmo arquivo novo na pasta liberada sai sem perguntar", async () => {
    const NOVO = { nome: "salvar_arquivo", argumentos: { caminho: "novo.md", conteudo: "novo" } };
    const { armazem, ia, pasta } = montar(modelo(NOVO));
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false });
    await Promise.all(ia.rodar());
    expect(readFileSync(join(pasta, "novo.md"), "utf8")).toBe("novo");
  });

  it("manual no agente: o que não pergunta sozinho (pedir ajuda) espera a pessoa", async () => {
    const PEDIR = { nome: "pedir_ajuda", argumentos: { capacidade: "dados.planilhas", pedido: "Some as vendas." } };
    const { armazem, ia } = montar(modelo(PEDIR), { dot: { servicos: { colegas: "manual" } } });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false });
    const [promessa] = ia.rodar();
    const pedido = await esperarPedido(ia);
    expect(pedido).toMatchObject({ ferramenta: "pedir_ajuda", verbo: "pedir ajuda a um colega:", caminho: "Some as vendas.", sempre: null });
    ia.responder(TAREFA.id, pedido!.id, false);
    await promessa;
    expect(usos(armazem)[0]).toMatchObject({ texto: "A pessoa não permitiu: pedir ajuda a um colega", dados: { ok: false, permissao: { resposta: false } } });
  });
});

describe("Etapa 31: o cartão da operação", () => {
  it("o uso grava os parâmetros, para os detalhes do cartão", async () => {
    const NOVO = { nome: "salvar_arquivo", argumentos: { caminho: "novo.md", conteudo: "x".repeat(500) } };
    const { armazem, ia } = montar(modelo(NOVO));
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false });
    await Promise.all(ia.rodar());
    const parametros = String(usos(armazem)[0]?.dados?.parametros);
    expect(parametros).toContain('"caminho": "novo.md"');
    expect(parametros).toContain("… (500 caracteres)");
  });

  it("\"Parar esta etapa\": a IA para, a conversa registra e a etapa espera o Tentar de novo", async () => {
    // Um modelo que só responde quando é interrompido.
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
      // O teste de conexão (sem ferramentas) responde na hora.
      const corpo = JSON.parse(String(init?.body)) as { tools?: { function: { name: string } }[] };
      if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
      return new Promise<Response>((_, rejeitar) => init?.signal?.addEventListener("abort", () => rejeitar(new DOMException("parou", "AbortError"))));
    }) as typeof fetch;
    const { armazem, ia } = montar({ buscar, oferecidas: [] });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem, { agendamento: false });
    const [promessa] = ia.rodar();
    for (let i = 0; i < 100 && !Object.keys(ia.estado().trabalhos).length; i++) await new Promise((r) => setTimeout(r, 5));
    expect(ia.interromper(TAREFA.id, "triagem")).toBe(true);
    await promessa;
    expect(Object.values(ia.estado().falhas)[0]).toMatchObject({ noId: "triagem", mensagem: "Você parou esta etapa." });
    const nota = armazem.retrato().vidas[TAREFA.id]!.eventos.findLast((e) => e.tipo === "nota");
    expect(nota).toMatchObject({ texto: "Você parou a etapa de Dot.", no_id: "triagem", dados: { interrompida: true } });
    expect(ia.interromper(TAREFA.id, "triagem")).toBe(false);
    ia.parar();
  });
});
