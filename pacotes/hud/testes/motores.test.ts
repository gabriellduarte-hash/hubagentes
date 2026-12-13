import {
  desafioS256,
  enderecoDeConexao,
  ErroMotor,
  etapaAtual,
  gerarTexto,
  listarModelos,
  type Provedor,
  trocarCodigo,
  usoOpenRouter,
  daTarefa,
} from "@hubagentes/nucleo";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogo } from "../src/dados/catalogo";
import { useLoja } from "../src/estado/loja";
import { blocoAberto } from "../src/estado/atividade";
import { fraseViva, iaFazSozinha, useMotores } from "../src/motores/conexoes";
import { rodarMotores } from "../src/motores/executor";

/** fetch falso: guarda o pedido e devolve a resposta combinada. */
function falso(status: number, corpo: unknown) {
  const pedidos: { url: string; init: RequestInit }[] = [];
  const buscar = (async (url: string, init: RequestInit = {}) => {
    pedidos.push({ url, init });
    return new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo), { status });
  }) as unknown as typeof fetch;
  return { buscar, pedidos };
}

describe("adaptador dos motores (formato de chat da OpenAI)", () => {
  it("manda as instruções como sistema e o pedido como usuário, e lê a resposta", async () => {
    const { buscar, pedidos } = falso(200, { choices: [{ message: { content: "  Triagem pronta.  " } }] });
    const { texto } = await gerarTexto("groq", "gsk_x", "llama-x", "Você é Nix.", "Separe os e-mails.", { buscar });
    expect(texto).toBe("Triagem pronta.");
    expect(pedidos[0]!.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(pedidos[0]!.init.headers).toMatchObject({ Authorization: "Bearer gsk_x" });
    expect(JSON.parse(String(pedidos[0]!.init.body))).toEqual({
      model: "llama-x",
      messages: [
        { role: "system", content: "Você é Nix." },
        { role: "user", content: "Separe os e-mails." },
      ],
    });
  });

  it("cada provedor no seu endereço", async () => {
    for (const [provedor, url] of [
      ["openrouter", "https://openrouter.ai/api/v1/chat/completions"],
      ["gemini", "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"],
    ] as const) {
      const { buscar, pedidos } = falso(200, { choices: [{ message: { content: "ok" } }] });
      await gerarTexto(provedor, "k", "m", "i", "p", { buscar });
      expect(pedidos[0]!.url).toBe(url);
    }
  });

  it("traduz os erros: chave recusada, cota, erro dentro de um 200, resposta vazia", async () => {
    const tipo = async (status: number, corpo: unknown) =>
      gerarTexto("gemini", "k", "m", "i", "p", { buscar: falso(status, corpo).buscar }).catch((e: ErroMotor) => e.tipo);
    expect(await tipo(401, { error: { message: "Invalid API Key" } })).toBe("chave");
    expect(await tipo(400, [{ error: { message: "Please pass a valid API key" } }])).toBe("chave");
    expect(await tipo(429, { error: { message: "Rate limit" } })).toBe("cota");
    expect(await tipo(402, { error: { message: "Insufficient credits" } })).toBe("cota");
    expect(await tipo(200, { error: { code: 429, message: "upstream rate limited" } })).toBe("cota");
    expect(await tipo(200, { choices: [{ message: { content: "" } }] })).toBe("resposta");
    const rede = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await gerarTexto("groq", "k", "m", "i", "p", { buscar: rede }).catch((e: ErroMotor) => e.tipo)).toBe("rede");
  });

  it("lista modelos: OpenRouter marca os grátis e põe primeiro; Gemini só os que geram texto", async () => {
    const or = await listarModelos(
      "openrouter",
      undefined,
      falso(200, {
        data: [
          { id: "pago/a", name: "A pago", pricing: { prompt: "0.000001", completion: "0.000002" } },
          { id: "livre/b:free", name: "B grátis", pricing: { prompt: "0", completion: "0" } },
        ],
      }).buscar,
    );
    // O roteador grátis do OpenRouter vem primeiro (recomendado), depois os grátis, depois os pagos.
    expect(or.map((m) => [m.id, m.gratis])).toEqual([
      ["openrouter/free", true],
      ["livre/b:free", true],
      ["pago/a", false],
    ]);
    const gm = await listarModelos(
      "gemini",
      "k",
      falso(200, {
        models: [
          { name: "models/gemini-x-flash", displayName: "Gemini X Flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/text-embedding-9", supportedGenerationMethods: ["embedContent"] },
        ],
      }).buscar,
    );
    expect(gm.map((m) => m.id)).toEqual(["gemini-x-flash"]);
  });

  it("uso do dia no OpenRouter (dentro de data)", async () => {
    const uso = await usoOpenRouter("k", falso(200, { data: { free_model_daily_requests: { used: 12, limit: 50, remaining: 38 } } }).buscar);
    expect(uso).toEqual({ usados: 12, limite: 50, restantes: 38 });
    expect(await usoOpenRouter("k", falso(500, "erro").buscar)).toBeUndefined();
  });
});

describe("conectar a conta do OpenRouter (OAuth PKCE)", () => {
  it("desafio S256 igual ao exemplo da RFC 7636", async () => {
    expect(await desafioS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("o endereço pede a chave com limite de US$ 1 e validade de 30 dias", () => {
    const url = new URL(enderecoDeConexao("http://localhost:5173/", "abc"));
    expect(url.origin + url.pathname).toBe("https://openrouter.ai/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      callback_url: "http://localhost:5173/",
      code_challenge: "abc",
      code_challenge_method: "S256",
      key_label: "hubagentes",
      limit: "1",
      expiration: "30-days",
    });
  });

  it("troca o código pela chave", async () => {
    const { buscar, pedidos } = falso(200, { key: "sk-or-v1-xyz" });
    expect(await trocarCodigo("cod", "ver", buscar)).toBe("sk-or-v1-xyz");
    expect(pedidos[0]!.url).toBe("https://openrouter.ai/api/v1/auth/keys");
    expect(JSON.parse(String(pedidos[0]!.init.body))).toEqual({ code: "cod", code_verifier: "ver", code_challenge_method: "S256" });
  });
});

describe("executor: o painel faz sozinho as etapas com motor", () => {
  const inicial = useLoja.getState();
  beforeEach(() => {
    useLoja.setState({ ...inicial, tarefas: [], vidas: {} }, true);
    useMotores.setState({ modo: "navegador", conexoes: {}, trabalhos: {}, falhas: {} });
  });
  afterEach(() => vi.unstubAllGlobals());
  /** Conecta direto, sem o teste de verdade (que tem o próprio teste abaixo). */
  const conectarAqui = (provedor: Provedor, chave: string) =>
    useMotores.setState((s) => ({ conexoes: { ...s.conexoes, [provedor]: { chave, onde: "navegador", desde: new Date().toISOString() } } }));
  const r = (texto: string, modelo = "gemini-x-flash") => ({ texto, modelo, ms: 1 });
  const loja = () => useLoja.getState();
  const tarefa = () => loja().tarefas[0]!;
  const vida = () => loja().vidas[tarefa().id]!;

  function comecar() {
    loja().carregarExemplo();
    const gemini = { provedor: "gemini" as const, modelo: "gemini-x-flash" };
    loja().mudarIaDaEtapa(tarefa().id, "triagem", gemini);
    loja().mudarIaDaEtapa(tarefa().id, "respostas", gemini);
    loja().executar(tarefa().id);
    loja().enviar(tarefa().id, "entrada", "1) Colégio: 200 cadernos.");
  }

  it("motor conectado: entrega com o selo do motor e segue para a próxima etapa", async () => {
    comecar();
    conectarAqui("gemini", "chave-teste");
    const recebidos: string[] = [];
    await Promise.all(
      rodarMotores({
        gerar: async (_p, chave, modelo, instrucoes, pedido) => {
          recebidos.push(`${chave}|${modelo}|${instrucoes.includes("O seu trabalho")}|${pedido.includes("Colégio")}`);
          return r("URGENTE: Colégio.");
        },
      }),
    );
    expect(recebidos).toEqual(["chave-teste|gemini-x-flash|true|true"]);
    const entrega = vida().eventos.find((e) => e.tipo === "entrega")!;
    expect(entrega).toMatchObject({ autor: "assistente-geral", texto: "URGENTE: Colégio.", dados: { via: "Gemini · gemini-x-flash" } });
    expect(etapaAtual(vida(), catalogo)?.no_id).toBe("respostas"); // a próxima parte espera a próxima rodada
    expect(useMotores.getState().trabalhos).toEqual({});
  });

  it("motor não conectado neste navegador: a etapa espera, nada é chamado", async () => {
    comecar();
    let chamado = false;
    await Promise.all(rodarMotores({ gerar: async () => ((chamado = true), r("x")) }));
    expect(chamado).toBe(false);
    expect(etapaAtual(vida(), catalogo)?.parte.titulo).toBe("Separar e resumir os e-mails");
  });

  it("cota acabou: a etapa para com o motivo, não insiste, e tenta de novo quando a pessoa pede", async () => {
    comecar();
    conectarAqui("gemini", "k");
    let chamadas = 0;
    const semCota = {
      gerar: async () => {
        chamadas++;
        throw new ErroMotor("cota", "A cota gratuita acabou por agora.");
      },
    };
    await Promise.all(rodarMotores(semCota));
    expect(daTarefa(useMotores.getState().falhas, tarefa().id)[0]).toMatchObject({ tipo: "cota", provedor: "gemini" });
    await Promise.all(rodarMotores(semCota));
    expect(chamadas).toBe(1);
    expect(vida().execucao).toBeDefined(); // a execução continua aberta

    useMotores.getState().tentarDeNovo(tarefa().id);
    await Promise.all(rodarMotores({ gerar: async () => r("Feito na segunda.") }));
    expect(vida().eventos.find((e) => e.tipo === "entrega")?.texto).toBe("Feito na segunda.");
  });

  it("alguém entregou antes do motor responder: a resposta do motor é descartada", async () => {
    comecar();
    conectarAqui("gemini", "k");
    let liberar: (t: string) => void = () => {};
    const promessas = rodarMotores({ gerar: () => new Promise<{ texto: string; modelo: string; ms: number }>((pronto) => (liberar = (t) => pronto(r(t)))) });
    loja().enviar(tarefa().id, "entrega", "Entregue à mão.");
    liberar("Resposta atrasada do motor.");
    await Promise.all(promessas);
    const entregas = vida().eventos.filter((e) => e.tipo === "entrega").map((e) => e.texto);
    expect(entregas).toEqual(["Entregue à mão."]);
  });

  it("a frase do momento diz que parte está na IA e qual parou (sem ponto dobrado)", async () => {
    comecar();
    conectarAqui("gemini", "k");
    const bloco = () => blocoAberto(vida(), tarefa())!;
    let liberar: (t: string) => void = () => {};
    const promessas = rodarMotores({ gerar: () => new Promise<{ texto: string; modelo: string; ms: number }>((pronto) => (liberar = (t) => pronto(r(t)))) });
    const s = useMotores.getState();
    expect(fraseViva(bloco(), daTarefa(s.trabalhos, tarefa().id)[0], undefined)).toEqual({ texto: 'Trabalhando em "Separar e resumir os e-mails" com Gemini', parada: false });
    liberar("ok");
    await Promise.all(promessas);
    const falha = { noId: "respostas", tentativa: 1, provedor: "gemini" as const, tipo: "cota" as const, mensagem: "A cota acabou." };
    expect(fraseViva(bloco(), undefined, falha)).toEqual({ texto: '"Rascunhar as respostas" parou: A cota acabou', parada: true });
  });

  it("a IA principal vale para a parte sem IA própria; com o hub, o painel não faz nada", async () => {
    // As partes do exemplo não têm IA própria: vale a principal.
    loja().carregarExemplo();
    loja().atualizarCaderno({ motor_padrao: { provedor: "groq", modelo: "openai/gpt-oss-120b" } });
    loja().executar(tarefa().id);
    loja().enviar(tarefa().id, "entrada", "1) Colégio: 200 cadernos.");
    conectarAqui("groq", "gsk_k");
    const feitos: string[] = [];
    const gerar = async (_p: Provedor, _c: string, modelo: string) => (feitos.push(modelo), r("ok", modelo));
    await Promise.all(rodarMotores({ gerar }));
    expect(feitos).toEqual(["openai/gpt-oss-120b"]);
    expect(vida().eventos.find((e) => e.tipo === "entrega")?.dados?.via).toBe("Groq · openai/gpt-oss-120b");

    useMotores.setState({ modo: "hub" });
    expect(rodarMotores({ gerar })).toHaveLength(0);
  });

  it("conectar testa de verdade e a primeira IA vira a principal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("/models")
          ? Response.json({ data: [{ id: "llama-3.3-70b-versatile" }] })
          : Response.json({ model: "llama-3.3-70b-versatile", choices: [{ message: { content: "pronto" } }] }),
      ),
    );
    const resultado = await useMotores.getState().conectar("groq", " gsk_teste ");
    expect(resultado).toMatchObject({ daEquipe: true, teste: { modelo: "llama-3.3-70b-versatile" } });
    expect(loja().caderno.motor_padrao).toEqual({ provedor: "groq", modelo: "llama-3.3-70b-versatile" });
    expect(useMotores.getState().conexoes.groq).toMatchObject({ chave: "gsk_teste", onde: "navegador" });
    // Sem o hub, uma IA que só funciona pelo hub avisa como ligar.
    await expect(useMotores.getState().conectar("mistral", "x")).rejects.toMatchObject({ tipo: "config" });
  });

  it("as chaves não vão para o arquivo exportado nem para as tarefas", () => {
    comecar();
    conectarAqui("gemini", "segredo-123");
    expect(JSON.stringify(loja().tarefas)).not.toContain("segredo-123");
    expect(JSON.stringify(loja().vidas)).not.toContain("segredo-123");
  });
});

describe("Etapa 27: quando a IA faz a etapa sozinha (sem o campo de colar)", () => {
  const groq = { provedor: "groq" as const, modelo: "m" };
  it("com o hub, basta uma IA conectada; uma parte antiga no modo manual espera a pessoa", () => {
    expect(iaFazSozinha({ modo: "hub", conexoes: { gemini: {} } }, {}, groq)).toBe(true);
    expect(iaFazSozinha({ modo: "hub", conexoes: { gemini: {} } }, { motor: "manual" }, undefined)).toBe(false);
    expect(iaFazSozinha({ modo: "hub", conexoes: {} }, {}, groq)).toBe(false);
  });

  it("só no navegador, a IA da etapa tem que estar conectada aqui", () => {
    expect(iaFazSozinha({ modo: "navegador", conexoes: { groq: {} } }, {}, groq)).toBe(true);
    expect(iaFazSozinha({ modo: "navegador", conexoes: { gemini: {} } }, {}, groq)).toBe(false);
  });
});
