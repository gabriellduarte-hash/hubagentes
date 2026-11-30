import { describe, expect, it } from "vitest";
import { FERRAMENTAS, ferramentasDoCargo, paraOModelo, rodarAgente } from "../src";

const resposta = (message: unknown) => Response.json({ model: "m", choices: [{ message }] });
const chamada = (name: string, args: string) => ({ content: null, tool_calls: [{ id: "c1", type: "function", function: { name, arguments: args } }] });

describe("agente com ferramentas", () => {
  it("o esquema vai para o modelo sem $schema nem additionalProperties", () => {
    const f = paraOModelo(FERRAMENTAS.salvar_arquivo);
    expect(f.function.name).toBe("salvar_arquivo");
    expect(JSON.stringify(f.function.parameters)).not.toMatch(/\$schema|additionalProperties/);
    expect(f.function.parameters).toMatchObject({ type: "object", required: ["caminho", "conteudo"] });
  });

  it("só oferece as ferramentas do cargo que já existem", () => {
    expect(ferramentasDoCargo(["ler_arquivo", "python", "salvar_arquivo"]).map((f) => f.id)).toEqual(["ler_arquivo", "salvar_arquivo"]);
  });

  it("argumento inválido volta como erro para o modelo, que corrige", async () => {
    const vistos: string[] = [];
    let volta = 0;
    const buscar = (async (_url: string, init?: RequestInit) => {
      const corpo = JSON.parse(String(init?.body)) as { messages: { role: string; content: string }[] };
      const ultima = corpo.messages.at(-1)!;
      if (ultima.role === "tool") vistos.push(ultima.content);
      volta++;
      if (volta === 1) return resposta(chamada("ler_arquivo", "{}"));
      if (volta === 2) return resposta(chamada("ler_arquivo", '{"caminho":"a.txt"}'));
      return resposta({ content: "Entreguei." });
    }) as unknown as typeof fetch;
    const lidos: unknown[] = [];
    const r = await rodarAgente({
      provedor: "groq",
      chave: "k",
      modelo: "m",
      instrucoes: "i",
      pedido: "p",
      ferramentas: [FERRAMENTAS.ler_arquivo],
      executar: async (_id, args) => (lidos.push(args), "conteúdo"),
      buscar,
    });
    expect(vistos[0]).toMatch(/^Erro: caminho/);
    expect(lidos).toEqual([{ caminho: "a.txt" }]);
    expect(r).toMatchObject({ texto: "Entreguei.", usos: [{ ok: false }, { ok: true, ferramenta: "ler_arquivo" }] });
  });

  it("modelo que não aceita ferramentas: faz a etapa só com texto e avisa", async () => {
    const buscar = (async (_url: string, init?: RequestInit) => {
      const corpo = JSON.parse(String(init?.body)) as { tools?: unknown };
      return corpo.tools
        ? Response.json({ error: { message: "No endpoints found that support tool use" } }, { status: 404 })
        : resposta({ content: "Feito sem ferramentas." });
    }) as unknown as typeof fetch;
    const r = await rodarAgente({
      provedor: "openrouter",
      chave: "k",
      modelo: "m",
      instrucoes: "i",
      pedido: "p",
      ferramentas: [FERRAMENTAS.ler_arquivo],
      executar: async () => "x",
      buscar,
    });
    expect(r).toMatchObject({ texto: "Feito sem ferramentas.", semFerramentas: true, usos: [] });
  });

  it("voltas demais: pede a entrega com o que já tem", async () => {
    let semFerramentas = false;
    const buscar = (async (_url: string, init?: RequestInit) => {
      const corpo = JSON.parse(String(init?.body)) as { tools?: unknown };
      if (!corpo.tools) {
        semFerramentas = true;
        return resposta({ content: "Entrega final." });
      }
      return resposta(chamada("listar_pasta", "{}"));
    }) as unknown as typeof fetch;
    const r = await rodarAgente({
      provedor: "groq",
      chave: "k",
      modelo: "m",
      instrucoes: "i",
      pedido: "p",
      ferramentas: [FERRAMENTAS.listar_pasta],
      executar: async () => "vazia",
      buscar,
      voltas: 3,
    });
    expect(semFerramentas).toBe(true);
    expect(r.usos).toHaveLength(3);
    expect(r.texto).toBe("Entrega final.");
  });
});
