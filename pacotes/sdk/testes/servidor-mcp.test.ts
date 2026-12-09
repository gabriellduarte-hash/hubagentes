/**
 * Etapa 14: o ajudante de servidor MCP (hubagentes-mcp.mjs), que o `criar` copia para o pacote.
 * Aqui, dentro do processo, pela entrada e saída de mentira; o simulador e o hub falam com ele
 * pelo cliente MCP oficial (testes do sdk.test.ts e do servidor).
 */
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { ErroDaFerramenta, servir, validarEntrada } from "../modelo/hubagentes-mcp.mjs";

type Mensagem = { id?: number | string | null; method?: string; result?: any; error?: { code: number; message: string }; params?: any };

const abertos: { fechar(): void }[] = [];
afterEach(() => {
  while (abertos.length) abertos.pop()!.fechar();
});

function ligar(ferramentas: Parameters<typeof servir>[0]["ferramentas"]) {
  const entrada = new PassThrough();
  const saida = new PassThrough();
  const recebidas: Mensagem[] = [];
  let resto = "";
  saida.on("data", (d: Buffer) => {
    resto += d.toString("utf8");
    let i: number;
    while ((i = resto.indexOf("\n")) >= 0) {
      recebidas.push(JSON.parse(resto.slice(0, i)));
      resto = resto.slice(i + 1);
    }
  });
  abertos.push(servir({ nome: "teste", versao: "1.2.3", ferramentas, entrada, saida, instrucoes: "Só para teste." }));
  const enviar = (m: Mensagem | string) => entrada.write(`${typeof m === "string" ? m : JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  const esperar = async (achar: (m: Mensagem) => boolean, ms = 2000): Promise<Mensagem> => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const m = recebidas.find(achar);
      if (m) return m;
      await new Promise((pronto) => setTimeout(pronto, 5));
    }
    throw new Error("a resposta não chegou");
  };
  const pedir = async (id: number, method: string, params?: unknown) => {
    enviar({ id, method, params });
    return esperar((m) => m.id === id);
  };
  return { enviar, esperar, pedir, recebidas };
}

describe("Etapa 14: o ajudante de servidor MCP", () => {
  it("fala o protocolo: initialize, tools/list, ping, método desconhecido e JSON quebrado", async () => {
    const s = ligar({ somar: { titulo: "Somar", descricao: "Soma dois números.", entrada: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } }, required: ["a", "b"] }, executar: ({ a, b }) => a + b } });
    const init = await s.pedir(1, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "hub", version: "1" } });
    expect(init.result).toEqual({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "teste", version: "1.2.3" }, instructions: "Só para teste." });
    expect((await s.pedir(2, "initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion).toBe("2025-06-18");
    s.enviar({ method: "notifications/initialized" });
    expect((await s.pedir(3, "tools/list")).result.tools).toEqual([
      { name: "somar", title: "Somar", description: "Soma dois números.", inputSchema: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } }, required: ["a", "b"] } },
    ]);
    expect((await s.pedir(4, "ping")).result).toEqual({});
    expect((await s.pedir(5, "resources/list")).error).toMatchObject({ code: -32601 });
    s.enviar("isso não é json");
    expect((await s.esperar((m) => m.id === null)).error).toMatchObject({ code: -32700 });
    expect((await s.pedir(6, "tools/call", { name: "somar", arguments: { a: 2, b: 3 } })).result).toEqual({ content: [{ type: "text", text: "5" }] });
  });

  it("confere a entrada pelo esquema antes de chamar", async () => {
    let chamadas = 0;
    const s = ligar({
      buscar: {
        descricao: "Busca.",
        entrada: {
          type: "object",
          properties: { termo: { type: "string", minLength: 2 }, limite: { type: "integer", minimum: 1, maximum: 10 }, ordem: { enum: ["nome", "data"] }, tags: { type: "array", items: { type: "string" } } },
          required: ["termo"],
          additionalProperties: false,
        },
        executar: () => ++chamadas,
      },
    });
    const r = await s.pedir(1, "tools/call", { name: "buscar", arguments: { termo: "a", limite: 1.5, ordem: "x", tags: ["ok", 3], extra: true } });
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toBe(
      'Entrada inválida: termo: precisa de pelo menos 2 caractere(s); limite: esperava um número inteiro; ordem: use um destes: "nome", "data"; tags[1]: esperava um texto; extra: não existe nesta ferramenta',
    );
    expect((await s.pedir(2, "tools/call", { name: "buscar", arguments: {} })).result.content[0].text).toBe("Entrada inválida: termo: obrigatório");
    expect((await s.pedir(3, "tools/call", { name: "sumiu", arguments: {} })).result).toEqual({ content: [{ type: "text", text: "Ferramenta desconhecida: sumiu" }], isError: true });
    expect(chamadas).toBe(0);
    expect(validarEntrada({ type: ["string", "null"] }, null)).toEqual([]);
  });

  it("transforma o que a ferramenta devolve e os erros em respostas", async () => {
    const s = ligar({
      objeto: { descricao: "", executar: () => ({ total: 2 }) },
      vazio: { descricao: "", executar: () => undefined },
      pessoa: { descricao: "", executar: () => { throw new ErroDaFerramenta("Falta o código do pedido."); } },
      quebra: { descricao: "", executar: async () => { throw new Error("conexão recusada", { cause: new Error("ECONNREFUSED") }); } },
      credencial: { descricao: "", executar: (_e, ctx) => ctx.credencial("NAO_EXISTE_NO_TESTE") },
    });
    const texto = async (id: number, name: string) => (await s.pedir(id, "tools/call", { name, arguments: {} })).result;
    expect(await texto(1, "objeto")).toEqual({ content: [{ type: "text", text: '{\n  "total": 2\n}' }] });
    expect(await texto(2, "vazio")).toEqual({ content: [{ type: "text", text: "(feito, sem resposta)" }] });
    expect(await texto(3, "pessoa")).toEqual({ content: [{ type: "text", text: "Falta o código do pedido." }], isError: true });
    expect((await texto(4, "quebra")).content[0].text).toBe("Falhou: conexão recusada (ECONNREFUSED)");
    expect((await texto(5, "credencial")).content[0].text).toMatch(/^Falta a credencial NAO_EXISTE_NO_TESTE: guarde na página Extensões/);
  });

  it("avisa o andamento quando o hub pede, e o cancelamento chega no sinal sem resposta", async () => {
    let cancelado = false;
    const s = ligar({
      longa: {
        descricao: "",
        executar: (_e, ctx) =>
          new Promise((pronto) => {
            ctx.progresso(1, 3, "primeira parte");
            ctx.sinal.addEventListener("abort", () => {
              cancelado = true;
              pronto("parei");
            });
          }),
      },
    });
    s.enviar({ id: 7, method: "tools/call", params: { name: "longa", arguments: {}, _meta: { progressToken: "p-1" } } });
    const progresso = await s.esperar((m) => m.method === "notifications/progress");
    expect(progresso.params).toEqual({ progressToken: "p-1", progress: 1, total: 3, message: "primeira parte" });
    s.enviar({ method: "notifications/cancelled", params: { requestId: 7, reason: "a pessoa parou" } });
    await new Promise((pronto) => setTimeout(pronto, 50));
    expect(cancelado).toBe(true);
    expect(s.recebidas.some((m) => m.id === 7)).toBe(false);
  });

  it("recusa nomes de ferramenta fora do padrão", () => {
    expect(() => servir({ nome: "x", versao: "1", ferramentas: { "Nome Ruim": { descricao: "", executar: () => "" } }, entrada: new PassThrough(), saida: new PassThrough() })).toThrow(/não serve/);
    expect(() => servir({ nome: "x", versao: "1", ferramentas: { ok: { descricao: "" } as never }, entrada: new PassThrough(), saida: new PassThrough() })).toThrow(/executar/);
  });
});
