import { describe, expect, it } from "vitest";
import { criarBaixador, detectarOllama, recomendarModelo } from "../src/ollama";

/** Um Ollama de mentira: só responde ao que o teste pede. Nunca o Ollama de verdade. */
function ollamaFalso(op: { rodando?: boolean; modelos?: { name: string; size: number; capabilities?: string[] }[]; pull?: string[] } = {}) {
  const pedidos: { url: string; corpo?: unknown }[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const caminho = new URL(String(url)).pathname;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url: caminho, corpo });
    if (!op.rodando) throw new TypeError("fetch failed");
    if (caminho === "/api/version") return Response.json({ version: "0.13.0" });
    if (caminho === "/api/tags") return Response.json({ models: (op.modelos ?? []).map(({ name, size }) => ({ name, size })) });
    if (caminho === "/api/show") return Response.json({ capabilities: op.modelos?.find((m) => m.name === corpo.model)?.capabilities });
    if (caminho === "/api/pull") {
      const linhas = op.pull ?? [];
      return new Response(
        new ReadableStream({
          start(c) {
            for (const l of linhas) c.enqueue(new TextEncoder().encode(`${l}\n`));
            c.close();
          },
        }),
      );
    }
    return new Response("?", { status: 404 });
  }) as typeof fetch;
  return { buscar, pedidos };
}

const GB = 1024 ** 3;

describe("Ollama no computador (D35)", () => {
  it("recomenda o modelo pelo tamanho da memória", () => {
    expect(recomendarModelo(4).id).toBe("qwen3:1.7b");
    expect(recomendarModelo(8).id).toBe("qwen3:4b");
    expect(recomendarModelo(16)).toMatchObject({ id: "qwen3:8b", motivo: "bom para 16 GB de memória" });
    expect(recomendarModelo(31).id).toBe("qwen3:8b");
    expect(recomendarModelo(64).id).toBe("qwen3:14b");
  });

  it("desligado: diz se está instalado (pelo comando) e já sugere o modelo", async () => {
    const { buscar } = ollamaFalso();
    const instalado = await detectarOllama({ buscar, comando: [process.execPath], memoriaGb: 16 });
    expect(instalado).toMatchObject({ instalado: true, rodando: false, modelos: [], recomendado: { id: "qwen3:8b" }, memoriaGb: 16 });
    const ausente = await detectarOllama({ buscar, comando: ["comando-que-nao-existe-hubagentes"], memoriaGb: 16 });
    expect(ausente.instalado).toBe(false);
  });

  it("ligado: lista os modelos, os que usam ferramentas primeiro", async () => {
    const { buscar } = ollamaFalso({
      rodando: true,
      modelos: [
        { name: "gemma3:1b", size: 0.8 * GB, capabilities: ["completion"] },
        { name: "qwen3:latest", size: 5.2 * GB, capabilities: ["completion", "tools", "thinking"] },
        { name: "llama3.2:3b", size: 2 * GB, capabilities: ["completion", "tools"] },
      ],
    });
    const e = await detectarOllama({ buscar, memoriaGb: 8 });
    expect(e).toMatchObject({ instalado: true, rodando: true, versao: "0.13.0" });
    expect(e.modelos).toEqual([
      { id: "llama3.2:3b", tamanhoGb: 2, ferramentas: true, pensa: false },
      { id: "qwen3:latest", tamanhoGb: 5.2, ferramentas: true, pensa: true },
      { id: "gemma3:1b", tamanhoGb: 0.8, ferramentas: false, pensa: false },
    ]);
  });

  it("baixa um modelo somando o progresso das partes, até terminar", async () => {
    const { buscar, pedidos } = ollamaFalso({
      rodando: true,
      pull: [
        '{"status":"pulling manifest"}',
        '{"status":"pulling a1","digest":"a1","total":1000,"completed":0}',
        '{"status":"pulling a1","digest":"a1","total":1000,"completed":600}',
        '{"status":"pulling b2","digest":"b2","total":200,"completed":200}',
        '{"status":"pulling a1","digest":"a1","total":1000,"completed":1000}',
        '{"status":"verifying sha256 digest"}',
        '{"status":"success"}',
      ],
    });
    let avisos = 0;
    const baixador = criarBaixador({ buscar, aoMudar: () => avisos++ });
    expect(baixador.comecar("qwen3:4b")).toMatchObject({ modelo: "qwen3:4b", pronto: false });
    for (let i = 0; i < 50 && !baixador.progresso()?.pronto; i++) await new Promise((r) => setTimeout(r, 5));
    expect(baixador.progresso()).toMatchObject({ modelo: "qwen3:4b", total: 1200, feito: 1200, pronto: true, status: "success" });
    expect(pedidos.at(-1)).toEqual({ url: "/api/pull", corpo: { model: "qwen3:4b", stream: true } });
    expect(avisos).toBeGreaterThan(0);
    expect(() => baixador.comecar("qwen3; rm -rf /")).toThrow(/inválido/);
  });

  it("erro do Ollama vira mensagem, sem travar", async () => {
    const { buscar } = ollamaFalso({ rodando: true, pull: ['{"status":"pulling manifest"}', '{"error":"pull model manifest: file does not exist"}'] });
    const baixador = criarBaixador({ buscar });
    baixador.comecar("modelo-que-nao-existe");
    for (let i = 0; i < 50 && !baixador.progresso()?.erro; i++) await new Promise((r) => setTimeout(r, 5));
    expect(baixador.progresso()).toMatchObject({ pronto: false, erro: "pull model manifest: file does not exist" });
  });
});
