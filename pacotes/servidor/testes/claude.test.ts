import Anthropic from "@anthropic-ai/sdk";
import { ErroMotor, type Ferramenta } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { erroDoClaude, motorClaude } from "../src/motores";

/** Um bloco da resposta do Claude: texto (em pedaços) ou uma ferramenta (com a entrada em JSON). */
type Bloco = { texto: string[] } | { ferramenta: string; id: string; json: string[] };

/** A resposta em SSE, do jeito do streaming da API de Mensagens. */
function sse(blocos: Bloco[], parada: string, tokens = { entrada: 12, saida: 7 }): string {
  const ev = (tipo: string, dados: unknown) => `event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`;
  let s = ev("message_start", {
    type: "message_start",
    message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: tokens.entrada, output_tokens: 1 } },
  });
  blocos.forEach((b, index) => {
    if ("texto" in b) {
      s += ev("content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } });
      for (const t of b.texto) s += ev("content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: t } });
    } else {
      s += ev("content_block_start", { type: "content_block_start", index, content_block: { type: "tool_use", id: b.id, name: b.ferramenta, input: {} } });
      for (const j of b.json) s += ev("content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: j } });
    }
    s += ev("content_block_stop", { type: "content_block_stop", index });
  });
  s += ev("message_delta", { type: "message_delta", delta: { stop_reason: parada, stop_sequence: null }, usage: { output_tokens: tokens.saida } });
  s += ev("message_stop", { type: "message_stop" });
  return s;
}

/** Uma API de mentira: cada chamada devolve a próxima resposta e guarda o corpo pedido. */
function apiFalsa(respostas: (Response | (() => Response))[]) {
  const pedidos: Record<string, unknown>[] = [];
  const fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    pedidos.push(JSON.parse(String(init?.body)));
    const r = respostas.shift();
    if (!r) throw new Error("chamada a mais");
    return typeof r === "function" ? r() : r;
  }) as typeof globalThis.fetch;
  const criar = (chave: string) => new Anthropic({ apiKey: chave, fetch, maxRetries: 0 });
  return { pedidos, criar };
}

const ok = (corpo: string) => new Response(corpo, { status: 200, headers: { "content-type": "text/event-stream" } });

const ECO: Ferramenta = { id: "eco", nome: "Eco", descricao: "Devolve o texto.", acesso: "ler", entrada: z.object({ texto: z.string() }) };

describe("Claude pela API, pelo SDK oficial (D39)", () => {
  it("usa a ferramenta do hub, devolve o resultado ao Claude e entrega o texto (com streaming)", async () => {
    const api = apiFalsa([
      ok(sse([{ texto: ["Vou conferir."] }, { ferramenta: "eco", id: "toolu_1", json: ['{"tex', 'to": "ok"}'] }], "tool_use", { entrada: 30, saida: 10 })),
      ok(sse([{ texto: ["pron", "to"] }], "end_turn", { entrada: 50, saida: 3 })),
    ]);
    const pedacos: string[] = [];
    const eventos: string[] = [];
    const chamadas: Record<string, unknown>[] = [];
    const r = await motorClaude(api.criar).rodar({
      provedor: "claude",
      chave: "sk-ant-teste",
      modelo: "claude-opus-5-5",
      instrucoes: "Você faz uma parte de uma tarefa.",
      pedido: "Responda apenas com a palavra: pronto",
      ferramentas: [ECO],
      executar: async (_id, a) => {
        chamadas.push(a);
        return "ok";
      },
      sinal: new AbortController().signal,
      aoEvento: (ev) => {
        if (ev.tipo === "texto") pedacos.push(ev.pedaco);
        else eventos.push(ev.tipo === "ferramenta_pedida" || ev.tipo === "ferramenta_feita" ? `${ev.tipo}:${ev.ferramenta}` : ev.tipo);
      },
    });
    expect(r).toMatchObject({ texto: "pronto", modelo: "claude-opus-5-5", tokens: { entrada: 80, saida: 13, chamadas: 2 } });
    // Etapa 23: os eventos na lista única, na ordem em que aconteceram.
    expect(eventos).toEqual(["pensando", "ferramenta_pedida:eco", "ferramenta_feita:eco", "pensando", "uso", "fim"]);
    expect(r.usos).toEqual([{ ferramenta: "eco", argumentos: { texto: "ok" }, resultado: "ok", ok: true }]);
    expect(chamadas).toEqual([{ texto: "ok" }]);
    expect(pedacos.join("")).toContain("pronto");
    // O pedido: o modelo, as instruções como system, a ferramenta no formato do Claude.
    expect(api.pedidos[0]).toMatchObject({ model: "claude-opus-5-5", system: "Você faz uma parte de uma tarefa.", stream: true });
    expect((api.pedidos[0]!.tools as Anthropic.Tool[])[0]).toMatchObject({ name: "eco", eager_input_streaming: true, input_schema: { type: "object" } });
    // A segunda volta leva o resultado da ferramenta.
    const ultima = (api.pedidos[1]!.messages as Anthropic.MessageParam[]).at(-1)!;
    expect(ultima.content).toEqual([{ type: "tool_result", tool_use_id: "toolu_1", content: "ok" }]);
  });

  it("entrada da ferramenta que não confere não roda: volta como erro para o Claude", async () => {
    const api = apiFalsa([
      ok(sse([{ ferramenta: "eco", id: "toolu_1", json: ['{"outra": 1}'] }], "tool_use")),
      ok(sse([{ texto: ["feito"] }], "end_turn")),
    ]);
    let rodou = false;
    const r = await motorClaude(api.criar).rodar({
      provedor: "claude",
      chave: "k",
      modelo: "claude-haiku-5-5",
      instrucoes: "x",
      pedido: "y",
      ferramentas: [ECO],
      executar: async () => {
        rodou = true;
        return "";
      },
      sinal: new AbortController().signal,
    });
    expect(rodou).toBe(false);
    expect(r.usos[0]).toMatchObject({ ferramenta: "eco", ok: false });
    expect((api.pedidos[1]!.messages as Anthropic.MessageParam[]).at(-1)!.content).toEqual([
      { type: "tool_result", tool_use_id: "toolu_1", content: expect.stringContaining("INVALID_JSON"), is_error: true },
    ]);
  });

  it("resposta cortada no meio de uma ferramenta (max_tokens): nada roda", async () => {
    const api = apiFalsa([ok(sse([{ ferramenta: "eco", id: "toolu_1", json: ['{"texto": "o'] }], "max_tokens"))]);
    let rodou = false;
    await expect(
      motorClaude(api.criar).rodar({
        provedor: "claude",
        chave: "k",
        modelo: "claude-opus-5-5",
        instrucoes: "x",
        pedido: "y",
        ferramentas: [ECO],
        executar: async () => {
          rodou = true;
          return "";
        },
        sinal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ tipo: "resposta" });
    expect(rodou).toBe(false);
  });

  it("os erros do SDK viram erros do hub, com o que fazer", async () => {
    const recusada = apiFalsa([
      new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), { status: 401, headers: { "content-type": "application/json" } }),
    ]);
    const erro = await motorClaude(recusada.criar)
      .rodar({ provedor: "claude", chave: "k", modelo: "claude-opus-5-5", instrucoes: "x", pedido: "y", ferramentas: [], executar: async () => "", sinal: new AbortController().signal })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroMotor);
    expect(erro).toMatchObject({ tipo: "chave", status: 401, ajuda: { link: "https://platform.claude.com/settings/keys" } });
    const cheia = apiFalsa([
      new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "slow down" } }), { status: 429, headers: { "content-type": "application/json" } }),
    ]);
    await expect(
      motorClaude(cheia.criar).rodar({ provedor: "claude", chave: "k", modelo: "m", instrucoes: "x", pedido: "y", ferramentas: [], executar: async () => "", sinal: new AbortController().signal }),
    ).rejects.toMatchObject({ tipo: "cota", status: 429 });
    expect(erroDoClaude(new Error("outro"))).toBeInstanceOf(Error);
  });
});

describe("Claude como IA principal no hub (D39)", () => {
  it("conecta com o teste completo (ferramenta e streaming) e faz a etapa", async () => {
    const { criarIa } = await import("../src/ia");
    const { criarCofre } = await import("../src/cofre");
    const { criarPermissoes } = await import("../src/permissoes");
    const { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } = await import("./apoio");
    const { comecarRodada, receberEntrada, vidaNova } = await import("@hubagentes/nucleo");
    const api = apiFalsa([
      // o teste de conexão: chama a ferramenta eco e responde
      ok(sse([{ ferramenta: "eco", id: "toolu_t", json: ['{"texto": "ok"}'] }], "tool_use")),
      ok(sse([{ texto: ["pronto"] }], "end_turn")),
      // a parte da triagem
      () => ok(sse([{ texto: ["Triagem: ", "Colégio Santa Rita primeiro."] }], "end_turn", { entrada: 900, saida: 40 })),
    ]);
    const armazem = armazemDeTeste();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const ia = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), criarClaude: api.criar, esperas: [0] });
    try {
      const r = await ia.conectar("claude", "sk-ant-teste");
      expect(r).toMatchObject({ daEquipe: true, teste: { modelo: "claude-opus-5-5", ferramentas: true, streaming: true } });
      expect(cofre.chave("claude")).toBe("sk-ant-teste");
      let n = 0;
      armazem.transacao((atual) => {
        const ctx = { agora: new Date(), novoId: () => `c-${++n}`, catalogo, tarefa: TAREFA, caderno: atual.espaco.caderno };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
      });
      for (let i = 0; i < 100 && !armazem.retrato().vidas[TAREFA.id]!.eventos.some((e) => e.tipo === "entrega"); i++) {
        await Promise.all(ia.rodar());
        await new Promise((p) => setTimeout(p, 10));
      }
      const entrega = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega");
      expect(entrega).toMatchObject({ texto: "Triagem: Colégio Santa Rita primeiro.", dados: { via: "Claude · claude-opus-5-5" } });
      // A etapa foi com as instruções da parte como system e as ferramentas da receita.
      expect(String(api.pedidos[2]!.system)).toContain("O seu trabalho: Assistente Geral");
      expect((api.pedidos[2]!.tools as { name: string }[]).map((t) => t.name)).toContain("ler_arquivo");
      const uso = armazem.db.prepare("SELECT provedor, tokens_entrada, tokens_saida FROM uso WHERE tarefa_id = ?").get(TAREFA.id);
      expect(uso).toMatchObject({ provedor: "claude", tokens_entrada: 900, tokens_saida: 40 });
    } finally {
      ia.parar();
    }
  });
});
