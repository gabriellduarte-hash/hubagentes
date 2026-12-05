import { createServer, type Server } from "node:http";
import { comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { esquecerAcessosGoogle } from "../src/google";
import { criarGoogleMcp, textoDoResultado } from "../src/google-mcp";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

type Chamada = { servico: string; nome: string; params: Record<string, unknown>; autorizacao: string | undefined };

/**
 * Um servidor MCP do Google de mentira (Streamable HTTP com JSON): Gmail, Agenda e Drive em
 * /gmail, /agenda e /drive. O send_message pede aprovação (input_required) como o de verdade.
 */
async function googleFalso() {
  const chamadas: Chamada[] = [];
  const ferramentas: Record<string, { name: string; description: string; inputSchema: object; annotations?: object }[]> = {
    gmail: [
      { name: "search_threads", description: "Busca conversas.", inputSchema: { type: "object", properties: { query: { type: "string" } } }, annotations: { readOnlyHint: true } },
      { name: "create_draft", description: "Cria um rascunho.", inputSchema: { type: "object", properties: { to: { type: "array", items: { type: "string" } } } }, annotations: { readOnlyHint: false } },
      { name: "send_message", description: "Envia na hora.", inputSchema: { type: "object", properties: { to: { type: "array", items: { type: "string" } }, subject: { type: "string" }, body: { type: "string" } } }, annotations: { openWorldHint: true } },
      { name: "trash_message", description: "Fora da seleção do hub.", inputSchema: { type: "object" }, annotations: { destructiveHint: true } },
    ],
    agenda: [{ name: "list_events", description: "Eventos.", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }],
    drive: [{ name: "list_recent_files", description: "Arquivos.", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }],
  };
  const servidor: Server = createServer(async (req, res) => {
    if (req.method !== "POST") return res.writeHead(405).end();
    let corpo = "";
    for await (const parte of req) corpo += parte;
    const msg = JSON.parse(corpo) as { id?: number; method: string; params?: Record<string, unknown> };
    const servico = (req.url ?? "").split("/")[1] ?? "";
    const responder = (result: unknown) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
    };
    if (msg.method.startsWith("notifications/")) return res.writeHead(202).end();
    if (msg.method === "initialize") return responder({ protocolVersion: msg.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "google-falso", version: "1" } });
    if (msg.method === "tools/list") return responder({ tools: ferramentas[servico] ?? [] });
    if (msg.method === "tools/call") {
      const p = msg.params ?? {};
      chamadas.push({ servico, nome: String(p.name), params: p, autorizacao: req.headers.authorization });
      if (req.headers.authorization !== "Bearer tok-ok") {
        res.writeHead(401, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32001, message: "invalid token" } }));
      }
      if (p.name === "search_threads") {
        return responder({ content: [{ type: "text", text: JSON.stringify({ threads: [{ id: "t1", snippet: "Pedido do Colégio" }], omittedContent: { omittedReasonCounts: [{ reason: "DATA_PROTECTION_POLICY", omittedCount: 3 }] } }) }] });
      }
      if (p.name === "send_message") {
        const resposta = (p.inputResponses as Record<string, { action: string; content?: Record<string, string> }> | undefined)?.approval_choice;
        if (!resposta) {
          return responder({
            resultType: "input_required",
            requestState: "estado-1",
            inputRequests: {
              approval_choice: {
                method: "elicitation/create",
                params: {
                  mode: "form",
                  message: "Enviar e-mail para ana@x.com?",
                  requestedSchema: { type: "object", properties: { approval_choice: { type: "string", enum: ["ALLOW_ONCE", "ALLOW_AUDIENCE_ALWAYS", "DENY_ONCE"], enumNames: ["Permitir uma vez", "Sempre para ana@x.com", "Negar"] } } },
                },
              },
            },
          });
        }
        if (resposta.action === "accept" && resposta.content?.approval_choice?.startsWith("ALLOW")) return responder({ content: [{ type: "text", text: '{"id":"m1","threadId":"t9"}' }] });
        return responder({ resultType: "complete", isError: true, content: [{ type: "text", text: "Action canceled. The user declined the confirmation request." }] });
      }
      return responder({ content: [{ type: "text", text: `ok ${String(p.name)}` }] });
    }
    responder({});
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  const porta = (servidor.address() as { port: number }).port;
  const enderecos = { gmail: `http://127.0.0.1:${porta}/gmail/mcp/v1`, agenda: `http://127.0.0.1:${porta}/agenda/mcp/v1`, drive: `http://127.0.0.1:${porta}/drive/mcp/v1` };
  return { chamadas, enderecos, fechar: () => new Promise<void>((ok) => servidor.close(() => ok())) };
}

/** O OAuth do Google de mentira (token e revogação). */
function oauthFalso() {
  const pedidos: { url: string; corpo: string }[] = [];
  const idToken = `x.${Buffer.from(JSON.stringify({ email: "ana@gmail.com" })).toString("base64url")}.y`;
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    pedidos.push({ url: String(url), corpo: String(init?.body ?? "") });
    if (String(url).includes("/revoke")) return new Response("", { status: 200 });
    return Response.json({ access_token: "tok-ok", expires_in: 3600, refresh_token: "ref-1", id_token: idToken, scope: "openid https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose" });
  }) as typeof fetch;
  return { buscar, pedidos };
}

const abertos: { fechar(): Promise<void> }[] = [];
afterEach(async () => {
  esquecerAcessosGoogle();
  await Promise.all(abertos.splice(0).map((s) => s.fechar()));
});

async function conectado() {
  const falso = await googleFalso();
  abertos.push(falso);
  const oauth = oauthFalso();
  const pasta = pastaTemporaria();
  const cofre = criarCofre(pastaTemporaria(), "arquivo");
  const google = criarGoogleMcp({ pasta, cofre, buscar: oauth.buscar, enderecos: falso.enderecos });
  google.configurarCliente("123-abc.apps.googleusercontent.com", "segredo");
  const { pendente } = google.comecarLogin("http://127.0.0.1:9/oauth/google-mcp");
  await google.terminarLogin(pendente, "codigo");
  await google.atualizarFerramentas();
  return { falso, oauth, google, cofre, pasta };
}

describe("o Google pelos servidores MCP (D64)", () => {
  it("o login pede as permissões certas e guarda o acesso no cofre; as ferramentas são a seleção do hub", async () => {
    const falso = await googleFalso();
    abertos.push(falso);
    const oauth = oauthFalso();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const google = criarGoogleMcp({ pasta: pastaTemporaria(), cofre, buscar: oauth.buscar, enderecos: falso.enderecos });
    expect(() => google.configurarCliente("abc", "x")).toThrow(/apps.googleusercontent.com/);
    google.configurarCliente("123-abc.apps.googleusercontent.com", "segredo");
    expect(google.clienteConfigurado()).toBe(true);
    const { url, pendente } = google.comecarLogin("http://127.0.0.1:9/oauth/google-mcp");
    const u = new URL(url);
    expect(u.searchParams.get("client_id")).toBe("123-abc.apps.googleusercontent.com");
    expect(u.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/gmail.readonly");
    expect(u.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/drive.file");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    const conta = await google.terminarLogin(pendente, "codigo");
    expect(conta).toMatchObject({ email: "ana@gmail.com", cliente_id: "123-abc.apps.googleusercontent.com" });
    expect(cofre.chave("google_mcp")).toBe("ref-1");
    expect(oauth.pedidos[0]!.corpo).toContain("client_secret=segredo");

    const ferramentas = await google.atualizarFerramentas();
    expect(ferramentas.map((f) => [f.id, f.categoria])).toEqual([
      ["google__gmail__search_threads", "leitura"],
      ["google__gmail__create_draft", "escrita"],
      ["google__gmail__send_message", "envio"],
      ["google__agenda__list_events", "leitura"],
      ["google__drive__list_recent_files", "leitura"],
    ]);
  });

  it("a aprovação do Google volta com a escolha, e recusar não envia", async () => {
    const { google, falso } = await conectado();
    const perguntas: string[] = [];
    const ok = await google.chamar("google__gmail__send_message", { to: ["ana@x.com"], subject: "Oi", body: "Teste" }, async (p) => {
      perguntas.push(`${p.mensagem} [${p.opcoes.map((o) => o.valor).join(",")}]`);
      return "ALLOW_ONCE";
    });
    expect(ok).toEqual({ texto: '{"id":"m1","threadId":"t9"}', erro: false });
    expect(perguntas).toEqual(["Enviar e-mail para ana@x.com? [ALLOW_ONCE,ALLOW_AUDIENCE_ALWAYS,DENY_ONCE]"]);
    const [primeira, segunda] = falso.chamadas.filter((c) => c.nome === "send_message");
    expect(primeira!.params._meta).toEqual({ "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } } });
    expect(segunda!.params).toMatchObject({ requestState: "estado-1", inputResponses: { approval_choice: { action: "accept", content: { approval_choice: "ALLOW_ONCE" } } }, arguments: { to: ["ana@x.com"] } });
    expect(segunda!.autorizacao).toBe("Bearer tok-ok");

    const negado = await google.chamar("google__gmail__send_message", { to: ["ana@x.com"] }, async () => undefined);
    expect(negado.erro).toBe(true);
  });

  it("o que o Google omitiu vira um aviso para o agente avisar a pessoa", async () => {
    const { google } = await conectado();
    const r = await google.chamar("google__gmail__search_threads", { query: "newer_than:7d" }, async () => undefined);
    expect(r.texto).toContain("Pedido do Colégio");
    expect(r.texto).toContain("[Aviso do hub: o Google não mostrou alguns itens (3 por regra de proteção de dados)");
    expect(textoDoResultado({ content: [{ type: "text", text: "nada omitido" }] })).toBe("nada omitido");
  });

  it("desconectar revoga e tira as ferramentas", async () => {
    const { google, oauth, cofre } = await conectado();
    await google.desconectar();
    expect(oauth.pedidos.some((p) => p.url.includes("/revoke"))).toBe(true);
    expect(cofre.chave("google_mcp")).toBeUndefined();
    expect(google.conta()).toBeUndefined();
    expect(google.ferramentas()).toEqual([]);
    expect(google.clienteConfigurado()).toBe(true); // o cliente fica, para entrar de novo sem colar
  });
});

/** Um modelo de mentira que chama as ferramentas do roteiro e entrega. */
function modelo(roteiro: { nome: string; argumentos: Record<string, unknown> }[]) {
  const oferecidas: string[][] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "m" }] });
    const corpo = JSON.parse(String(init?.body)) as { messages: { role: string }[]; tools?: { function: { name: string } }[] };
    if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    oferecidas.push(corpo.tools.map((t) => t.function.name));
    const feitos = corpo.messages.filter((m) => m.role === "tool").length;
    const passo = roteiro[feitos];
    return Response.json({
      model: "m",
      choices: [{ message: passo ? { content: null, tool_calls: [{ id: `c${feitos}`, type: "function", function: { name: passo.nome, arguments: JSON.stringify(passo.argumentos) } }] } : { content: "Feito." } }],
    });
  }) as typeof fetch;
  return { buscar, oferecidas };
}

describe("o agente com o Google", () => {
  it("o Dot lê no Gmail sem perguntar e envia com a sua aprovação; o Google recebe 'permitir uma vez' pelo hub", async () => {
    const { google, falso } = await conectado();
    const armazem = armazemDeTeste();
    const m = modelo([
      { nome: "google__gmail__search_threads", argumentos: { query: "newer_than:7d" } },
      { nome: "google__gmail__send_message", argumentos: { to: ["destino@empresa.com.br"], subject: "Resumo", body: "Tudo certo." } },
    ]);
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar: m.buscar, esperas: [0, 0], google });
    await ia.conectar("groq", "gsk_x");
    let n = 0;
    armazem.transacao((r) => {
      const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno, agentes: r.espaco.agentes };
      return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Resuma os e-mails e mande para destino@empresa.com.br") }, resultado: undefined };
    });
    const [promessa] = ia.rodar();
    let pedido: { id: string; verbo?: string; caminho: string; sempre?: string | null } | undefined;
    for (let i = 0; i < 200 && !pedido; i++) {
      pedido = Object.values(ia.estado().pedidos)[0] as typeof pedido;
      if (!pedido) await new Promise((r) => setTimeout(r, 10));
    }
    // O Dot cuida de e-mail (Gmail e Agenda) e lê arquivos (Drive).
    expect(m.oferecidas[0]).toEqual(expect.arrayContaining(["google__gmail__search_threads", "google__gmail__send_message", "google__agenda__list_events", "google__drive__list_recent_files"]));
    // Sem a conta de e-mail de antes, o envio é só pelo Gmail.
    expect(m.oferecidas[0]).not.toContain("enviar_email");
    expect(pedido).toMatchObject({ verbo: "enviar pelo Gmail para", caminho: "destino@empresa.com.br", sempre: null });
    ia.responder(TAREFA.id, pedido!.id, true);
    await promessa;
    const usos = armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.tipo === "ferramenta");
    expect(usos.map((e) => [e.texto, e.dados?.ok])).toEqual([
      ["Usou o Gmail: search_threads", true],
      ["Enviou pelo Gmail para destino@empresa.com.br", true],
    ]);
    expect(usos[1]!.dados?.permissao).toMatchObject({ resposta: true });
    const envio = falso.chamadas.filter((c) => c.nome === "send_message").at(-1)!;
    expect(envio.params.inputResponses).toEqual({ approval_choice: { action: "accept", content: { approval_choice: "ALLOW_ONCE" } } });
  });
});

describe("as rotas do Google", () => {
  it("salva o cliente, entra, volta do login, mostra em Conexões e desconecta", async () => {
    const falso = await googleFalso();
    abertos.push(falso);
    const oauth = oauthFalso();
    const armazem = armazemDeTeste();
    const hub: ServidorHub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), cofre: criarCofre(pastaTemporaria(), "arquivo"), buscar: oauth.buscar, enderecosGoogle: falso.enderecos });
    abertos.push(hub);
    const post = (c: string, corpo: unknown = {}) => fetch(`${hub.url}${c}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    let estado = (await (await fetch(`${hub.url}/api/google`)).json()) as { conectado: boolean; cliente_configurado: boolean; configuracao_rapida: string };
    expect(estado).toMatchObject({ conectado: false, cliente_configurado: false });
    expect(estado.configuracao_rapida).toContain("clientType=desktop&isAgent=true");
    expect((await post("/api/google/entrar")).status).toBe(400);
    expect((await post("/api/google/cliente", { id: "123-abc.apps.googleusercontent.com", segredo: "segredo" })).status).toBe(200);
    const { url } = (await (await post("/api/google/entrar")).json()) as { url: string };
    const login = new URL(url);
    expect(login.searchParams.get("redirect_uri")).toBe(`http://127.0.0.1:${new URL(hub.url).port}/oauth/google-mcp`);
    const volta = await fetch(`${login.searchParams.get("redirect_uri")}?state=${login.searchParams.get("state")}&code=abc`);
    expect(await volta.text()).toContain("ana@gmail.com estão ligados ao hubagentes");
    estado = (await (await fetch(`${hub.url}/api/google`)).json()) as typeof estado;
    expect(estado.conectado).toBe(true);
    const conexoes = (await (await fetch(`${hub.url}/api/conexoes`)).json()) as { conexoes: { id: string; conectada: boolean; conta?: string }[] };
    expect(conexoes.conexoes.find((c) => c.id === "google")).toMatchObject({ conectada: true, conta: "ana@gmail.com" });
    const teste = (await (await post("/api/conexoes/google/testar")).json()) as { ok: boolean; detalhe: string };
    expect(teste).toEqual({ ok: true, detalhe: "O Google respondeu: Gmail (3), Agenda (1), Drive (1)." });
    expect((await post("/api/google/desconectar")).status).toBe(200);
    estado = (await (await fetch(`${hub.url}/api/google`)).json()) as typeof estado;
    expect(estado.conectado).toBe(false);
  });
});
