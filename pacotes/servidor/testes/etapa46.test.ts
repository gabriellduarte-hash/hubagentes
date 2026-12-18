/**
 * Etapa 46 (D106): a conversa. A mesma IA das etapas responde, sem nada que mude algo: sem as
 * ferramentas do hub, o Codex em leitura com tudo negado, numa pasta vazia do hub. A pergunta e a
 * resposta ficam na tarefa (eventos) ou numa conversa do início (guardada no hub).
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { comecarRodada, type ContextoVida, type ConversaSolta, ErroMotor, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import type { Armazem } from "../src/armazem";
import { describe, expect, it } from "vitest";
import { criarCodex } from "../src/codex";
import { criarCofre } from "../src/cofre";
import { criarConversas, type IaDaConversa } from "../src/conversa";
import { criarIa } from "../src/ia";
import type { EntradaDoMotor, MotorDeExecucao } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const AQUI = fileURLToPath(new URL(".", import.meta.url));
const CODEX = [process.execPath, join(AQUI, "codex-falso.mjs")];

/** Um motor de mentira que anota o que recebeu e responde o que o teste mandar. */
function motorQueAnota(responder: (e: EntradaDoMotor) => Promise<string> | string) {
  const entradas: EntradaDoMotor[] = [];
  const motor: MotorDeExecucao = {
    adaptador: "codex",
    capacidades: { streaming: true, ferramentas: true, parar: true, retomar: true, lacoProprio: true, ajudaColegas: false } as unknown as MotorDeExecucao["capacidades"],
    ferramentas: "nativas",
    async rodar(e) {
      entradas.push(e);
      e.aoEvento?.({ tipo: "texto", pedaco: "Pensando…" });
      const texto = await responder(e);
      return { texto, modelo: "gpt-5", ms: 5, usos: [], tokens: { entrada: 100, saida: 20, chamadas: 1 } };
    },
  };
  return { motor, entradas };
}

function conversasDeTeste(motor: MotorDeExecucao | undefined) {
  const armazem = armazemDeTeste();
  let n = 0;
  const avisos: number[] = [];
  const usos: unknown[] = [];
  const conversas = criarConversas({
    armazem,
    catalogo,
    agora: () => new Date("2026-12-18T10:00:00Z"),
    novoId: () => `id-${++n}`,
    avisar: () => avisos.push(Date.now()),
    iaDaConversa: (): IaDaConversa | undefined => (motor ? { provedor: "codex", modelo: "", chave: "", motor } : undefined),
    modelosDe: async () => [],
    agoraNaTarefa: (id) => (id === TAREFA.id ? 'a etapa "Triagem" está rodando em Codex (pensando).' : undefined),
    registrarUso: (u) => usos.push(u),
  });
  return { armazem, conversas, avisos, usos };
}

describe("Etapa 46: a conversa não faz trabalho", () => {
  it("a IA vai sem ferramentas, em leitura, negando tudo, numa pasta vazia do hub", async () => {
    const { motor, entradas } = motorQueAnota(() => "Ela separa os e-mails do dia.");
    const { armazem, conversas } = conversasDeTeste(motor);
    conversas.perguntar({ tarefaId: TAREFA.id, mensagem: "O que essa tarefa faz?" });
    await conversas.terminar();
    const e = entradas[0]!;
    expect(e.ferramentas).toEqual([]);
    expect(e.cautela).toEqual({ aprovacao: "untrusted", sandbox: "read-only" });
    expect(await e.perguntar!({ tipo: "comando", cwd: "/", motivo: "", detalhe: "rm -rf /" } as never, new AbortController().signal)).toBe(false);
    expect(await e.executar("salvar_arquivo", {})).toMatch(/não há ferramentas/);
    expect(e.proprias).toBeUndefined();
    expect(e.cwd).toBe(join(armazem.pasta, "conversa"));
    expect(readdirSync(e.cwd!)).toEqual([]);
    // As instruções dizem o que a conversa é; o pedido leva a tarefa e o que acontece agora.
    expect(e.instrucoes).toContain("não faz trabalho");
    expect(e.pedido).toContain(`Tarefa: ${TAREFA.nome}`);
    expect(e.pedido).toContain('Agora: a etapa "Triagem" está rodando em Codex (pensando).');
    expect(e.pedido).toMatch(/## A mensagem agora\nO que essa tarefa faz\?$/);
  });

  it("na tarefa: a pergunta e a resposta ficam na conversa dela, fora das execuções", async () => {
    let vez = 0;
    const { motor, entradas } = motorQueAnota(() => (++vez === 1 ? "Ela separa os e-mails do dia." : "Posso, sim.\n\nTAREFA: Responda os e-mails de hoje em inglês"));
    const { armazem, conversas, usos } = conversasDeTeste(motor);
    const r = conversas.perguntar({ tarefaId: TAREFA.id, mensagem: "O que essa tarefa faz?" });
    expect(r).toMatchObject({ chave: TAREFA.id });
    // Enquanto responde: o texto chegando, e outra pergunta espera.
    expect(conversas.estado()[TAREFA.id]).toMatchObject({ pergunta: r.perguntaId, provedor: "codex", parcial: "Pensando…" });
    expect(() => conversas.perguntar({ tarefaId: TAREFA.id, mensagem: "E agora?" })).toThrow(/ainda está respondendo/);
    await conversas.terminar();
    expect(conversas.estado()).toEqual({});

    conversas.perguntar({ tarefaId: TAREFA.id, mensagem: "Dá para responder em inglês?" });
    await conversas.terminar();
    const eventos = armazem.retrato().vidas[TAREFA.id]!.eventos;
    expect(eventos.map((e) => [e.tipo, e.autor, e.texto, e.execucao_id])).toEqual([
      ["pergunta", "voce", "O que essa tarefa faz?", undefined],
      ["resposta", "ia", "Ela separa os e-mails do dia.", undefined],
      ["pergunta", "voce", "Dá para responder em inglês?", undefined],
      ["resposta", "ia", "Posso, sim.", undefined],
    ]);
    // A sugestão de tarefa sai do texto e fica nos dados (o "Fazer como tarefa").
    expect(eventos[3]!.dados).toMatchObject({ pergunta: eventos[2]!.id, via: "ChatGPT · gpt-5", tarefa: "Responda os e-mails de hoje em inglês" });
    // A segunda pergunta levou a primeira conversa.
    expect(entradas[1]!.pedido).toContain("## A conversa até aqui\nPessoa: O que essa tarefa faz?\nVocê: Ela separa os e-mails do dia.");
    expect(usos).toHaveLength(2);
    expect(usos[0]).toMatchObject({ chave: TAREFA.id, provedor: "codex", entrada: 100, saida: 20, ok: true });
  });

  it("no início: a conversa fica guardada no hub, com título, e continua pelo id", async () => {
    const { motor, entradas } = motorQueAnota((e) => (e.pedido.includes("Pessoa: O que é EBITDA?") ? "É o lucro antes de juros, impostos, depreciação e amortização, sem o financeiro." : "É um indicador de lucro."));
    const { armazem, conversas } = conversasDeTeste(motor);
    const r = conversas.perguntar({ mensagem: "O que é EBITDA?", material: "O que é EBITDA?\n\n[anexo] nada", anexos: ["nada.txt"] });
    expect(r.chave).toBe(`conversa:${r.conversaId}`);
    await conversas.terminar();
    conversas.perguntar({ conversaId: r.conversaId, mensagem: "Explique melhor" });
    await conversas.terminar();
    const c = armazem.lerConversa(r.conversaId!) as ConversaSolta;
    expect(c.titulo).toBe("O que é EBITDA?");
    expect(c.mensagens.map((m) => [m.autor, m.texto])).toEqual([
      ["voce", "O que é EBITDA?"],
      ["ia", "É um indicador de lucro."],
      ["voce", "Explique melhor"],
      ["ia", "É o lucro antes de juros, impostos, depreciação e amortização, sem o financeiro."],
    ]);
    expect(c.mensagens[0]!.anexos).toEqual(["nada.txt"]);
    // A IA recebeu o texto do anexo; o que fica guardado é o que a pessoa escreveu.
    expect(entradas[0]!.pedido).toContain("[anexo] nada");
    expect(armazem.conversas()).toEqual([expect.objectContaining({ id: r.conversaId, titulo: "O que é EBITDA?", mensagens: 4 })]);
    expect(armazem.apagarConversa(r.conversaId!)).toBe(true);
    expect(armazem.conversas()).toEqual([]);
    expect(() => conversas.perguntar({ conversaId: r.conversaId, mensagem: "oi" })).toThrow(/não existe mais/);
  });

  it("parar guarda o que já tinha chegado; sem IA, avisa; o erro da IA vira a resposta", async () => {
    let soltar: (() => void) | undefined;
    const { motor } = motorQueAnota(
      (e) =>
        new Promise((_ok, falha) => {
          soltar = () => falha(new Error("cota estourada"));
          e.sinal.addEventListener("abort", () => falha(e.sinal.reason));
        }),
    );
    const { armazem, conversas } = conversasDeTeste(motor);
    const { chave } = conversas.perguntar({ tarefaId: TAREFA.id, mensagem: "Resuma a última entrega" });
    expect(conversas.parar(chave)).toBe(true);
    await conversas.terminar();
    let ultima = armazem.retrato().vidas[TAREFA.id]!.eventos.at(-1)!;
    expect(ultima).toMatchObject({ tipo: "resposta", texto: "Pensando…", dados: { erro: "parada" } });
    expect(conversas.parar(chave)).toBe(false);

    conversas.perguntar({ tarefaId: TAREFA.id, mensagem: "De novo" });
    soltar!();
    await conversas.terminar();
    ultima = armazem.retrato().vidas[TAREFA.id]!.eventos.at(-1)!;
    expect(ultima).toMatchObject({ tipo: "resposta", texto: "Não deu para responder: cota estourada" });

    const semIa = conversasDeTeste(undefined).conversas;
    expect(() => semIa.perguntar({ mensagem: "oi" })).toThrow(ErroMotor);
    expect(() => semIa.perguntar({ mensagem: "  " })).toThrow(/Escreva a mensagem/);
  });
});

/** Uma IA de chat de mentira (pela API compatível com a OpenAI, como o Ollama). */
function chatDeMentira(resposta: (mensagens: { role: string; content: string }[]) => string) {
  const corpos: { messages: { role: string; content: string }[]; tools?: unknown[] }[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const endereco = String(url);
    if (endereco.endsWith("/models") || endereco.endsWith("/api/tags")) return Response.json({ data: [{ id: "qwen3:4b" }], models: [{ name: "qwen3:4b" }] });
    const corpo = JSON.parse(String(init?.body)) as (typeof corpos)[number];
    // O teste de conexão (com a ferramenta de eco) não conta.
    if (corpo.tools?.length) return Response.json({ model: "qwen3:4b", choices: [{ message: { content: "pronto" } }] });
    corpos.push(corpo);
    return Response.json({ model: "qwen3:4b", choices: [{ message: { content: resposta(corpo.messages) } }] });
  }) as typeof fetch;
  return { buscar, corpos };
}

describe("Etapa 46: no hub", () => {
  it("uma IA de chat responde na tarefa sem receber ferramentas, e o estado mostra a resposta chegando", async () => {
    const { buscar, corpos } = chatDeMentira(() => "A tarefa faz a triagem dos e-mails.");
    const armazem = armazemDeTeste();
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0] });
    try {
      await ia.conectar("ollama", "");
      ia.conversas.perguntar({ tarefaId: TAREFA.id, mensagem: "O que essa tarefa faz?" });
      expect(Object.keys(ia.estado().respostas)).toEqual([TAREFA.id]);
      await ia.conversas.terminar();
      expect(ia.estado().respostas).toEqual({});
      const corpo = corpos.at(-1)!;
      expect(corpo.tools).toBeUndefined();
      // As instruções da conversa e o contexto da tarefa (o Ollama recebe tudo nas mensagens).
      const tudo = corpo.messages.map((m) => m.content).join("\n");
      expect(tudo).toContain("não faz trabalho");
      expect(tudo).toContain(`Tarefa: ${TAREFA.nome}`);
      expect(corpo.messages.at(-1)!.content).toContain("## A mensagem agora\nO que essa tarefa faz?");
      const resposta = armazem.retrato().vidas[TAREFA.id]!.eventos.at(-1)!;
      expect(resposta).toMatchObject({ tipo: "resposta", texto: "A tarefa faz a triagem dos e-mails.", dados: { provedor: "ollama", modelo: "qwen3:4b" } });
      // O consumo entra na tabela de uso, como o de uma etapa.
      expect(armazem.consumo("", { tarefa_id: TAREFA.id })).toEqual([expect.objectContaining({ provedor: "ollama" })]);
    } finally {
      ia.parar();
    }
  });

  it("com o Codex: o comando que ele pede é negado pelo hub, e nada é criado nas pastas da pessoa", async () => {
    const armazem = armazemDeTeste();
    const codex = criarCodex(CODEX);
    const trabalho = pastaTemporaria();
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(trabalho, true);
    const tarefa: Tarefa = { ...TAREFA, fluxo: { ...TAREFA.fluxo } };
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes, pastaSaidas: pastaTemporaria(), codex, esperas: [0] });
    try {
      await ia.entrarNoCodex();
      for (let i = 0; i < 100 && !ia.estado().conexoes.some((c) => c.provedor === "codex"); i++) await new Promise((ok) => setTimeout(ok, 20));
      ia.conversas.perguntar({ tarefaId: tarefa.id, mensagem: "Por que o teste falhou?" });
      await ia.conversas.terminar();
      const resposta = armazem.retrato().vidas[tarefa.id]!.eventos.at(-1)!;
      // O Codex de mentira pede para rodar "npm test": o hub nega sem perguntar à pessoa.
      expect(resposta).toMatchObject({ tipo: "resposta", dados: { provedor: "codex" } });
      expect(resposta.texto).toMatch(/^Feito \(decline\)/);
      expect(ia.estado().pedidos).toEqual({});
      expect(readdirSync(trabalho)).toEqual([]);
      expect(existsSync(join(armazem.pasta, "conversa"))).toBe(true);
    } finally {
      ia.parar();
      codex.fechar();
    }
  }, 20_000);
});

/** Abre uma execução da tarefa com um pedido (como o "Começar" do HUD). */
function abrirExecucao(armazem: Armazem, pedido = "Resuma os e-mails de hoje.") {
  let n = 0;
  armazem.transacao((r) => {
    const tarefa = r.espaco.tarefas[0]!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `ex-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno };
    return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, pedido) }, resultado: undefined };
  });
}

async function ate(condicao: () => boolean, ms = 5_000) {
  const fim = Date.now() + ms;
  while (!condicao()) {
    if (Date.now() > fim) throw new Error("não aconteceu a tempo");
    await new Promise((ok) => setTimeout(ok, 10));
  }
}

describe("Etapa 46: o recado durante a execução", () => {
  it("a etapa que roda para sem contar falha e recomeça com o recado no fim do pedido", async () => {
    const pedidos: string[] = [];
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
      const corpo = JSON.parse(String(init?.body)) as { tools?: { function: { name: string } }[]; messages: { content: unknown }[] };
      // O teste de conexão responde na hora.
      if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
      pedidos.push(corpo.messages.map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n"));
      // A primeira vez fica pensando até ser interrompida; as outras entregam.
      if (pedidos.length === 1) return new Promise<Response>((_, rejeitar) => init?.signal?.addEventListener("abort", () => rejeitar(new DOMException("parou", "AbortError"))));
      return Response.json({ model: "m", choices: [{ message: { content: "Resumo curto, como você pediu." } }] });
    }) as typeof fetch;
    const armazem = armazemDeTeste();
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0] });
    try {
      await ia.conectar("groq", "gsk_x");
      // Sem execução aberta, o recado não tem para onde ir (a mensagem vira um pedido novo).
      expect(() => ia.recado(TAREFA.id, "Faça mais curto")).toThrow(/Nenhuma execução aberta/);
      abrirExecucao(armazem);
      const [promessa] = ia.rodar();
      await ate(() => pedidos.length === 1);
      expect(() => ia.recado(TAREFA.id, "   ")).toThrow(/Escreva o recado/);
      expect(ia.recado(TAREFA.id, "Faça o resumo bem mais curto, só os urgentes")).toEqual({ recomecadas: 1 });
      await promessa;
      const vida = () => armazem.retrato().vidas[TAREFA.id]!;
      await ate(() => vida().eventos.some((e) => e.tipo === "entrega" && e.no_id === "triagem"));
      // Não virou falha, nem "Você parou".
      expect(ia.estado().falhas).toEqual({});
      expect(vida().eventos.some((e) => e.dados?.interrompida)).toBe(false);
      // O recado fica na linha da etapa, com o texto cru para a IA.
      const nota = vida().eventos.find((e) => typeof e.dados?.recado === "string");
      expect(nota).toMatchObject({ tipo: "nota", autor: "voce", no_id: "triagem", texto: "Recado para a IA: Faça o resumo bem mais curto, só os urgentes" });
      // A primeira tentativa não tinha recado; a nova (e as etapas seguintes) recebem no fim do pedido.
      expect(pedidos[0]).not.toContain("Recados da pessoa");
      expect(pedidos.length).toBeGreaterThanOrEqual(2);
      for (const p of pedidos.slice(1)) {
        expect(p).toContain("## Recados da pessoa durante esta execução");
        expect(p.trimEnd().endsWith("1. Faça o resumo bem mais curto, só os urgentes")).toBe(true);
      }
    } finally {
      ia.parar();
    }
  });

  it("com o Codex: a etapa recomeça na mesma sessão (o thread de antes) e entrega", async () => {
    const armazem = armazemDeTeste();
    const codex = criarCodex(CODEX);
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), codex, esperas: [0] });
    try {
      await ia.entrarNoCodex();
      await ate(() => ia.estado().conexoes.some((c) => c.provedor === "codex"));
      abrirExecucao(armazem);
      ia.rodar();
      // O Codex de mentira pede para rodar "npm test" e espera a pessoa: a etapa está trabalhando.
      await ate(() => Object.keys(ia.estado().pedidos).length === 1, 10_000);
      expect(ia.recado(TAREFA.id, "Não rode os testes, só leia")).toEqual({ recomecadas: 1 });
      // Recomeça sozinha, no mesmo thread, e pede de novo: agora a pessoa permite.
      await ate(() => Object.values(ia.estado().pedidos).some((p) => p.tarefaId === TAREFA.id) && Object.values(ia.estado().trabalhos).some((t) => t.sessao?.retomada), 10_000);
      const pedido = Object.values(ia.estado().pedidos)[0]!;
      ia.responder(TAREFA.id, pedido.id, true);
      const vida = () => armazem.retrato().vidas[TAREFA.id]!;
      await ate(() => vida().eventos.some((e) => e.tipo === "entrega" && e.no_id === "triagem"), 10_000);
      const entrega = vida().eventos.find((e) => e.tipo === "entrega" && e.no_id === "triagem")!;
      expect(entrega.texto).toMatch(/^Feito \(accept/);
      expect(entrega.dados?.retomada).toBe("continuou a conversa de antes no Codex");
      expect(ia.estado().falhas).toEqual({});
    } finally {
      ia.parar();
      codex.fechar();
    }
  }, 30_000);
});
