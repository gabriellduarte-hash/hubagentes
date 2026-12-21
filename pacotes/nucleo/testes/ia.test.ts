import { describe, expect, it } from "vitest";
import { adaptadorDaIa, candidatosRecomendados, conversar, detectarProvedor, ErroMotor, erroDoProvedor, listarModelos, type ModeloIa, modeloDoPerfil, modeloReserva, nomeCurto, PROVEDORES, testarIa, tipoDeIa } from "../src";

const m = (...ids: string[]): ModeloIa[] => ids.map((id) => ({ id, nome: id }));

describe("IA da equipe: modelo recomendado", () => {
  it("Gemini: o flash estável mais novo, sem prévia", () => {
    const lista = m("gemini-2.0-flash", "gemini-2.5-pro", "gemini-2.5-flash-preview-05-20", "gemini-2.5-flash", "gemini-2.5-flash-lite");
    expect(candidatosRecomendados("gemini", lista).map((x) => x.id).slice(0, 3)).toEqual([
      "gemini-2.5-flash",
      "gemini-2.0-flash",
      "gemini-2.5-flash-lite",
    ]);
  });

  it("OpenRouter: o roteador grátis aparece primeiro mesmo fora da lista", async () => {
    const buscar = (async () =>
      Response.json({
        data: [
          { id: "anthropic/claude-x", name: "Pago", pricing: { prompt: "0.000003", completion: "0.000015" } },
          { id: "meta/llama:free", name: "Llama grátis", pricing: { prompt: "0", completion: "0" }, supported_parameters: ["tools"] },
        ],
      })) as unknown as typeof fetch;
    const lista = await listarModelos("openrouter", undefined, buscar);
    expect(lista[0]).toMatchObject({ id: "openrouter/free", recomendado: true, gratis: true });
    expect(lista.find((x) => x.id === "meta/llama:free")).toMatchObject({ gratis: true, ferramentas: true });
    expect(lista.at(-1)?.gratis).toBe(false);
  });

  it("sem nenhum preferido na lista, tenta os grátis", () => {
    expect(candidatosRecomendados("mistral", [{ id: "x", nome: "x", gratis: true }]).map((x) => x.id)).toEqual(["x"]);
  });
});

describe("IA da equipe: erros que dizem o que fazer", () => {
  it("privacidade do OpenRouter vira ajuste de conta, com o link", () => {
    const e = erroDoProvedor("openrouter", 404, "No endpoints found matching your data policy (Free model training)");
    expect(e.tipo).toBe("config");
    expect(e.ajuda?.link).toBe("https://openrouter.ai/settings/privacy");
  });

  it("modelo fora do ar, chave recusada e cota", () => {
    expect(erroDoProvedor("mistral", 404, "The model `x` does not exist or you do not have access to it.", "x").tipo).toBe("modelo");
    expect(erroDoProvedor("github", 401, "Bad credentials").ajuda?.texto).toMatch(/Models/);
    expect(erroDoProvedor("gemini", 400, "API key not valid. Please pass a valid API key.").tipo).toBe("chave");
    expect(erroDoProvedor("gemini", 429, "Resource exhausted").tipo).toBe("cota");
    expect(erroDoProvedor("mistral", 503, "busy").tipo).toBe("resposta");
  });
});

describe("IA da equipe: teste de conexão", () => {
  it("modelo fora do ar: passa para o próximo recomendado", async () => {
    const tentados: string[] = [];
    const buscar = (async (url: string, init?: RequestInit) => {
      if (url.endsWith("/models")) return Response.json({ data: [{ id: "mistral-small-latest" }, { id: "mistral-medium-latest" }] });
      const { model } = JSON.parse(String(init?.body)) as { model: string };
      tentados.push(model);
      return model === "mistral-small-latest"
        ? Response.json({ error: { message: "The model `mistral-small-latest` does not exist" } }, { status: 404 })
        : Response.json({ model, choices: [{ message: { content: "pronto" } }] });
    }) as unknown as typeof fetch;
    const r = await testarIa("mistral", "k", { buscar });
    expect(tentados).toEqual(["mistral-small-latest", "mistral-medium-latest"]);
    expect(r.modelo).toBe("mistral-medium-latest");
  });

  it("chave recusada para na hora", async () => {
    let chats = 0;
    const buscar = (async (url: string) => {
      if (url.endsWith("/models")) return Response.json({ data: [{ id: "mistral-small-latest" }, { id: "mistral-medium-latest" }] });
      chats++;
      return Response.json({ error: { message: "Invalid API Key" } }, { status: 401 });
    }) as unknown as typeof fetch;
    await expect(testarIa("mistral", "k", { buscar })).rejects.toBeInstanceOf(ErroMotor);
    expect(chats).toBe(1);
  });

  it("Ollama desligado: diz para abrir o programa", async () => {
    const buscar = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(testarIa("ollama", "", { buscar })).rejects.toMatchObject({ tipo: "rede", ajuda: { texto: expect.stringMatching(/Ollama/) } });
  });
});

describe("perfis de modelo e modelo reserva (etapa 4)", () => {
  const mistral = m("mistral-medium-latest", "ministral-8b-latest", "devstral-small-latest", "mistral-small-latest").map((x) => ({ ...x, gratis: true }));
  it("cada perfil acha o seu modelo na mesma IA; sem nada que case, fica o da equipe", () => {
    expect(modeloDoPerfil("mistral", "economico", mistral, "mistral-small-latest")).toBe("ministral-8b-latest");
    expect(modeloDoPerfil("mistral", "codigo", mistral, "mistral-small-latest")).toBe("devstral-small-latest");
    expect(modeloDoPerfil("mistral", "equilibrado", mistral, "mistral-small-latest")).toBe("mistral-small-latest");
    expect(modeloDoPerfil("mistral", "raciocinio", mistral, "mistral-small-latest")).toBe("mistral-small-latest");
    const gemini = m("gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.5-flash-lite", "gemini-2.5-pro-preview-03-25");
    expect(modeloDoPerfil("gemini", "raciocinio", gemini, "gemini-2.5-flash")).toBe("gemini-2.5-pro");
  });

  it("reserva: outro modelo da mesma IA, e grátis só troca por grátis", () => {
    expect(modeloReserva("mistral", mistral, ["mistral-small-latest"])).toBe("mistral-medium-latest");
    const misturado = [
      { id: "a:free", nome: "a", gratis: true },
      { id: "pago", nome: "p", gratis: false },
      { id: "b:free", nome: "b", gratis: true },
    ];
    expect(modeloReserva("openrouter", misturado, ["a:free"])).toBe("b:free");
    expect(modeloReserva("openrouter", misturado, ["a:free", "b:free"])).toBeUndefined();
  });
});

describe("conexão fluida (rodada v5)", () => {
  it("D133: o Grok entra pelo Grok Build (CLI oficial, sem chave): o núcleo não chama a API da xAI", async () => {
    const pedidos: string[] = [];
    const buscar = (async (url: string) => {
      pedidos.push(url);
      return new Response("{}");
    }) as typeof fetch;
    expect(await listarModelos("grok", "", buscar)).toEqual([{ id: "padrão", nome: "Modelo padrão do Grok Build", recomendado: true }]);
    expect(pedidos).toEqual([]);
    expect(PROVEDORES.grok).toMatchObject({ nome: "Grok Build (xAI)", conecta: "app", plano: "assinatura", base: "" });
    expect(PROVEDORES.grok.prefixo).toBeUndefined();
    expect(tipoDeIa("grok")).toBe("assinatura");
    expect(adaptadorDaIa("grok")).toBe("acp");
    expect(nomeCurto("grok")).toBe("Grok Build");
  });

  it("descobre a IA pela chave colada", () => {
    expect(detectarProvedor("sk-or-v1-abc").provedor).toBe("openrouter");
    expect(detectarProvedor("  AIzaSyXYZ ").provedor).toBe("gemini");
    // D132: o Groq saiu do hub; a chave dele não é reconhecida.
    expect(detectarProvedor("gsk_123").provedor).toBeUndefined();
    // D133: a chave da xAI não conecta: o Grok entra pelo Grok Build, com a conta.
    expect(detectarProvedor("xai-abc123")).toEqual({ aviso: expect.stringMatching(/Grok Build/) });
    expect(detectarProvedor("github_pat_11AB").provedor).toBe("github");
    expect(detectarProvedor("sk-proj-123").provedor).toBe("openai");
    expect(detectarProvedor("a".repeat(32)).provedor).toBe("mistral");
    expect(detectarProvedor("sk-ant-api03-x")).toMatchObject({ aviso: expect.stringMatching(/Anthropic/) });
    expect(detectarProvedor("qualquer coisa")).toEqual({});
  });

  const sse = (pedacos: unknown[]) =>
    new Response(pedacos.map((p) => `data: ${JSON.stringify(p)}\n\n`).join("") + "data: [DONE]\n\n", {
      headers: { "content-type": "text/event-stream" },
    });

  it("streaming: junta o texto e as ferramentas que chegam aos pedaços", async () => {
    const buscar = (async (_url: string, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({ stream: true });
      return sse([
        { model: "m1", choices: [{ delta: { content: "Olá, " } }] },
        { choices: [{ delta: { content: "mundo" } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "ler_", arguments: '{"cam' } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: "arquivo", arguments: 'inho":"a"}' } }] } }] },
        { choices: [], usage: { prompt_tokens: 10, completion_tokens: 4 } },
      ]);
    }) as unknown as typeof fetch;
    const pedacos: string[] = [];
    const r = await conversar("mistral", "k", "m", [{ role: "user", content: "oi" }], { buscar, aoTexto: (p) => pedacos.push(p) });
    expect(pedacos).toEqual(["Olá, ", "mundo"]);
    expect(r).toMatchObject({ texto: "Olá, mundo", modelo: "m1", transmitida: true, uso: { entrada: 10, saida: 4 } });
    expect(r.chamadas).toEqual([{ id: "c1", type: "function", function: { name: "ler_arquivo", arguments: '{"caminho":"a"}' } }]);
  });

  it("teste completo: diz se o modelo chama ferramenta e se responde em streaming", async () => {
    const buscar = (async (url: string, init?: RequestInit) => {
      if (url.endsWith("/models")) return Response.json({ data: [{ id: "mistral-small-latest" }] });
      const corpo = JSON.parse(String(init?.body)) as { tools?: unknown; stream?: boolean };
      if (corpo.stream) return sse([{ choices: [{ delta: { content: "ok" } }] }]);
      if (corpo.tools) return Response.json({ choices: [{ message: { content: null, tool_calls: [{ id: "x", type: "function", function: { name: "verificar", arguments: '{"ok":"sim"}' } }] } }] });
      return Response.json({ choices: [{ message: { content: "pronto" } }] });
    }) as unknown as typeof fetch;
    const r = await testarIa("mistral", "k", { buscar, completo: true });
    expect(r).toMatchObject({ modelo: "mistral-small-latest", ferramentas: true, streaming: true });
  });
});
