import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { criarCofre, type IdCofre } from "../src/cofre";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarClientesMcp } from "../src/mcp-cliente";
import { criarOAuthMcp, LoginMcpVencido } from "../src/mcp-oauth";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

interface OpcoesFalso {
  /** Sem registro automático: só o cliente da pessoa (como o Slack). */
  semRegistro?: boolean;
  /** Os clientes cadastrados à mão, com o segredo (ou sem, com PKCE). */
  clientes?: Record<string, string | undefined>;
  /** O `iss` que a volta do login manda (o padrão é o emissor de verdade). */
  iss?: string;
  /** A validade do token de acesso, em segundos. */
  validade?: number;
}

/**
 * Um servidor MCP com login OAuth, de mentira, em 127.0.0.1: os metadados (RFC 9728 e RFC 8414),
 * o registro automático (RFC 7591), /authorize (que já volta com o código, como se a pessoa
 * tivesse clicado em Permitir), /token (confere o PKCE S256 e troca o refresh token a cada
 * renovação) e /mcp, que exige o token (senão, 401 com o WWW-Authenticate).
 */
async function servidorComLogin(op: OpcoesFalso = {}) {
  const clientes = new Map<string, string | undefined>(Object.entries(op.clientes ?? {}));
  const codigos = new Map<string, { cliente: string; desafio: string; retorno: string; recurso: string | null }>();
  const acessos = new Set<string>();
  const renovacoes = new Set<string>();
  const registro = { registros: [] as Record<string, unknown>[], autorizacoes: [] as URLSearchParams[], tokens: [] as URLSearchParams[], renovados: 0, chamadas: [] as { autorizacao: string | undefined; nome: string }[] };
  let n = 0;
  let base = "";

  const emitir = () => {
    n += 1;
    const a = `at-${n}-${randomBytes(4).toString("hex")}`;
    const r = `rt-${n}-${randomBytes(4).toString("hex")}`;
    acessos.add(a);
    renovacoes.add(r);
    return { access_token: a, token_type: "Bearer", expires_in: op.validade ?? 3600, refresh_token: r, scope: "ler" };
  };

  const servidor: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", base);
    let corpo = "";
    for await (const parte of req) corpo += parte;
    const json = (status: number, dados: unknown, cabecalhos: Record<string, string> = {}) => {
      res.writeHead(status, { "Content-Type": "application/json", ...cabecalhos });
      res.end(JSON.stringify(dados));
    };
    if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return json(200, { resource: `${base}/mcp`, authorization_servers: [base], scopes_supported: ["ler"] });
    }
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return json(200, {
        issuer: base,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        ...(op.semRegistro ? {} : { registration_endpoint: `${base}/register` }),
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
      });
    }
    if (url.pathname === "/register" && req.method === "POST" && !op.semRegistro) {
      const pedido = JSON.parse(corpo) as Record<string, unknown>;
      registro.registros.push(pedido);
      const id = `dcr-${registro.registros.length}`;
      clientes.set(id, undefined);
      return json(201, { ...pedido, client_id: id });
    }
    if (url.pathname === "/authorize") {
      const p = url.searchParams;
      registro.autorizacoes.push(p);
      const retorno = p.get("redirect_uri") ?? "";
      if (!clientes.has(p.get("client_id") ?? "") || p.get("code_challenge_method") !== "S256" || !p.get("code_challenge")) return json(400, { error: "invalid_request" });
      const codigo = randomBytes(8).toString("hex");
      codigos.set(codigo, { cliente: p.get("client_id") ?? "", desafio: p.get("code_challenge") ?? "", retorno, recurso: p.get("resource") });
      const volta = new URL(retorno);
      volta.searchParams.set("code", codigo);
      volta.searchParams.set("state", p.get("state") ?? "");
      volta.searchParams.set("iss", op.iss ?? base);
      res.writeHead(302, { Location: volta.toString() });
      return res.end();
    }
    if (url.pathname === "/token" && req.method === "POST") {
      const p = new URLSearchParams(corpo);
      registro.tokens.push(p);
      const cliente = p.get("client_id") ?? "";
      if (!clientes.has(cliente)) return json(401, { error: "invalid_client" });
      const segredo = clientes.get(cliente);
      if (segredo !== undefined && p.get("client_secret") !== segredo) return json(401, { error: "invalid_client" });
      if (p.get("grant_type") === "authorization_code") {
        const c = codigos.get(p.get("code") ?? "");
        codigos.delete(p.get("code") ?? "");
        const desafio = createHash("sha256").update(p.get("code_verifier") ?? "").digest("base64url");
        if (!c || c.cliente !== cliente || c.desafio !== desafio || c.retorno !== p.get("redirect_uri")) return json(400, { error: "invalid_grant" });
        return json(200, emitir());
      }
      if (p.get("grant_type") === "refresh_token") {
        const r = p.get("refresh_token") ?? "";
        if (!renovacoes.has(r)) return json(400, { error: "invalid_grant", error_description: "refresh token revogado" });
        renovacoes.delete(r);
        registro.renovados += 1;
        await new Promise((ok) => setTimeout(ok, 30));
        return json(200, emitir());
      }
      return json(400, { error: "unsupported_grant_type" });
    }
    if (url.pathname === "/mcp") {
      if (req.method !== "POST") return res.writeHead(405).end();
      const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      if (!acessos.has(token)) {
        return json(401, { error: "invalid_token" }, { "WWW-Authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"` });
      }
      const msg = JSON.parse(corpo) as { id?: number; method: string; params?: Record<string, unknown> };
      const responder = (result: unknown) => json(200, { jsonrpc: "2.0", id: msg.id, result });
      if (msg.method.startsWith("notifications/")) return res.writeHead(202).end();
      if (msg.method === "initialize") return responder({ protocolVersion: msg.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "notion-falso", version: "1" } });
      if (msg.method === "tools/list") return responder({ tools: [{ name: "buscar_paginas", description: "Busca páginas.", inputSchema: { type: "object", properties: { q: { type: "string" } } } }] });
      if (msg.method === "tools/call") {
        registro.chamadas.push({ autorizacao: req.headers.authorization, nome: String(msg.params?.name) });
        return responder({ content: [{ type: "text", text: `achei: ${String((msg.params?.arguments as { q?: string } | undefined)?.q)}` }] });
      }
      return json(200, { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "?" } });
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  return {
    base,
    url: `${base}/mcp`,
    registro,
    /** Derruba todos os logins (a pessoa revogou o acesso no serviço). */
    revogar() {
      acessos.clear();
      renovacoes.clear();
    },
    fechar: () => new Promise<void>((ok) => servidor.close(() => ok())),
  };
}

/** Faz o papel do navegador: abre a URL do login e devolve a volta (o redirect do /authorize). */
async function permitir(url: string) {
  const r = await fetch(url, { redirect: "manual" });
  expect(r.status).toBe(302);
  return new URL(r.headers.get("location") ?? "");
}

const abertos: { fechar(): Promise<void> }[] = [];
afterEach(async () => {
  while (abertos.length) await abertos.pop()?.fechar();
});

function montar(op: OpcoesFalso = {}) {
  const pastaCofre = pastaTemporaria();
  const cofre = criarCofre(pastaCofre, "arquivo");
  const pasta = pastaTemporaria();
  const oauth = criarOAuthMcp({ cofre, retorno: () => "http://localhost:4398/oauth/mcp" });
  const mcp = criarClientesMcp(pasta, { oauth });
  abertos.push({ fechar: () => mcp.fechar() });
  return { cofre, pasta, pastaCofre, oauth, mcp, op };
}

describe("D81: login OAuth dos servidores MCP de fora", () => {
  it("registro automático (como o Notion): pede login, PKCE, volta, usa o token e guarda tudo no cofre", async () => {
    const falso = await servidorComLogin();
    abertos.push(falso);
    const { cofre, pasta, pastaCofre, oauth, mcp } = montar();

    // Sem login: o servidor responde 401; o hub guarda, marca `oauth` e não registra nada ainda.
    expect(await mcp.adicionar({ nome: "notion", tipo: "http", url: falso.url, confiavel: false })).toBe(0);
    expect(mcp.servidores()[0]).toMatchObject({ nome: "notion", oauth: true });
    expect(mcp.precisaEntrar("notion")).toBe(true);
    expect(await mcp.ferramentas()).toEqual([]);
    expect(falso.registro.registros).toHaveLength(0);
    await expect(mcp.chamar("mcp__notion__buscar_paginas", {})).rejects.toBeInstanceOf(LoginMcpVencido);

    const { url } = await mcp.entrar("notion");
    const pedido = new URL(url ?? "");
    expect(pedido.origin + pedido.pathname).toBe(`${falso.base}/authorize`);
    expect(pedido.searchParams.get("code_challenge_method")).toBe("S256");
    expect(pedido.searchParams.get("redirect_uri")).toBe("http://localhost:4398/oauth/mcp");
    expect(pedido.searchParams.get("resource")).toBe(falso.url);
    expect(pedido.searchParams.get("scope")).toBe("ler");
    expect(pedido.searchParams.get("state")?.length).toBeGreaterThanOrEqual(32);
    expect(falso.registro.registros).toHaveLength(1);
    expect(falso.registro.registros[0]).toMatchObject({ client_name: "hubagentes", token_endpoint_auth_method: "none", redirect_uris: ["http://localhost:4398/oauth/mcp"] });

    const volta = await permitir(url ?? "");
    // Um state que o hub não criou não vale.
    await expect(oauth.voltar("outro", volta.searchParams.get("code") ?? "")).rejects.toThrow(/não vale mais/);
    expect(await oauth.voltar(volta.searchParams.get("state") ?? "", volta.searchParams.get("code") ?? "", volta.searchParams.get("iss"))).toBe("notion");
    // O state é de uso único.
    await expect(oauth.voltar(volta.searchParams.get("state") ?? "", volta.searchParams.get("code") ?? "")).rejects.toThrow(/não vale mais/);

    expect(await mcp.depoisDoLogin("notion")).toBe(1);
    expect(mcp.precisaEntrar("notion")).toBe(false);
    expect(await mcp.chamar("mcp__notion__buscar_paginas", { q: "atas" })).toBe("achei: atas");
    expect(falso.registro.chamadas.at(-1)?.autorizacao).toMatch(/^Bearer at-1-/);

    // Tokens e cliente no cofre; nada disso na configuração.
    const acesso = JSON.parse(cofre.chave("mcp:notion:acesso" as IdCofre) ?? "{}") as { access_token?: string };
    expect(acesso.access_token).toMatch(/^at-1-/);
    expect(cofre.chave("mcp:notion:renovar" as IdCofre)).toMatch(/^rt-1-/);
    expect(cofre.conexoes()).toEqual([]);
    const config = readFileSync(join(pasta, "config.json"), "utf8");
    expect(config).not.toMatch(/at-1|rt-1|dcr-1/);
    expect(readFileSync(join(pastaCofre, "chaves.json"), "utf8")).toContain("rt-1");

    // Remover o servidor apaga o login e o cliente.
    await mcp.remover("notion");
    for (const parte of ["acesso", "renovar", "cliente"]) expect(cofre.chave(`mcp:notion:${parte}` as IdCofre)).toBeUndefined();
  });

  it("renova antes de vencer, uma vez só mesmo com pedidos juntos; refresh recusado pede login de novo", async () => {
    // O token vence em 60 s: menos que a folga de 2 minutos, então cada uso renova.
    const falso = await servidorComLogin({ validade: 60 });
    abertos.push(falso);
    const { cofre, oauth, mcp } = montar();
    await mcp.adicionar({ nome: "notion", tipo: "http", url: falso.url, confiavel: false, oauth: true });
    const volta = await permitir((await mcp.entrar("notion")).url ?? "");
    await oauth.voltar(volta.searchParams.get("state") ?? "", volta.searchParams.get("code") ?? "");
    const antes = cofre.chave("mcp:notion:renovar" as IdCofre);

    await Promise.all([oauth.garantir("notion", falso.url), oauth.garantir("notion", falso.url), oauth.garantir("notion", falso.url)]);
    expect(falso.registro.renovados).toBe(1);
    const depois = cofre.chave("mcp:notion:renovar" as IdCofre);
    expect(depois).not.toBe(antes);
    // O refresh token novo foi o usado: a renovação seguinte também passa.
    expect(await mcp.chamar("mcp__notion__buscar_paginas", { q: "x" })).toBe("achei: x");
    expect(falso.registro.renovados).toBeGreaterThanOrEqual(2);
    const renovacoes = falso.registro.tokens.filter((t) => t.get("grant_type") === "refresh_token");
    expect(renovacoes.every((t) => t.get("resource") === falso.url)).toBe(true);

    // A pessoa revogou o acesso no serviço: a renovação recusa (invalid_grant) e o hub pede login.
    falso.revogar();
    await expect(mcp.chamar("mcp__notion__buscar_paginas", { q: "y" })).rejects.toThrow(/entre de novo/);
    expect(oauth.temLogin("notion")).toBe(false);
    expect(mcp.precisaEntrar("notion")).toBe(true);
    // O cliente registrado continua (só os tokens saem).
    expect(cofre.chave("mcp:notion:cliente" as IdCofre)).toContain("dcr-1");
  });

  it("cliente da própria pessoa (como o Slack): sem ele, explica; com ele, manda o segredo na troca", async () => {
    const falso = await servidorComLogin({ semRegistro: true, clientes: { "app-123": "segredo-x" } });
    abertos.push(falso);
    const { cofre, oauth, mcp } = montar();
    await mcp.adicionar({ nome: "slack", tipo: "http", url: falso.url, confiavel: false, oauth: true });
    await expect(mcp.entrar("slack")).rejects.toThrow(/Client ID/);

    expect(() => oauth.configurarCliente("slack", "x", "s")).toThrow(/Client ID/);
    oauth.configurarCliente("slack", " app-123 ", "segredo-x");
    expect(oauth.clienteGuardado("slack")).toBe(true);
    const { url } = await mcp.entrar("slack");
    expect(new URL(url ?? "").searchParams.get("client_id")).toBe("app-123");
    const volta = await permitir(url ?? "");
    expect(await oauth.voltar(volta.searchParams.get("state") ?? "", volta.searchParams.get("code") ?? "", volta.searchParams.get("iss"))).toBe("slack");
    expect(falso.registro.tokens.at(-1)?.get("client_secret")).toBe("segredo-x");
    expect(await mcp.depoisDoLogin("slack")).toBe(1);

    // Sair da conta apaga os tokens, mas o app da pessoa fica guardado.
    await mcp.sair("slack");
    expect(mcp.precisaEntrar("slack")).toBe(true);
    expect(oauth.clienteGuardado("slack")).toBe(true);
    expect(cofre.chave("mcp:slack:cliente" as IdCofre)).toContain("app-123");
  });

  it("recusa a volta que diz vir de outro servidor de autorização (iss)", async () => {
    const falso = await servidorComLogin({ iss: "https://outro.exemplo" });
    abertos.push(falso);
    const { oauth, mcp } = montar();
    await mcp.adicionar({ nome: "notion", tipo: "http", url: falso.url, confiavel: false, oauth: true });
    const volta = await permitir((await mcp.entrar("notion")).url ?? "");
    await expect(oauth.voltar(volta.searchParams.get("state") ?? "", volta.searchParams.get("code") ?? "", volta.searchParams.get("iss"))).rejects.toThrow(/outro servidor de autorização/);
    expect(oauth.temLogin("notion")).toBe(false);
    expect(falso.registro.tokens).toHaveLength(0);
  });
});

describe("D81: o login pelo painel (rotas do hub e a volta em /oauth/mcp)", () => {
  it("adicionar devolve a URL do login; a volta liga o servidor; tokens nunca aparecem na API", async () => {
    const falso = await servidorComLogin();
    abertos.push(falso);
    const pastaCofre = pastaTemporaria();
    const hub: ServidorHub = await iniciarServidor({ armazem: armazemDeTeste(), catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), cofre: criarCofre(pastaCofre, "arquivo") });
    abertos.push(hub);
    const porta = new URL(hub.url).port;
    const post = (c: string, corpo: unknown = {}) => fetch(`${hub.url}${c}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    type Resposta = { servidores: { nome: string; oauth?: boolean; precisa_entrar: boolean; ferramentas: string[]; cliente_proprio: boolean }[]; retorno: string; prontos: { nome: string; url: string; clienteProprio: boolean }[]; entrar?: string; erro?: string };

    const inicio = (await (await fetch(`${hub.url}/api/mcp`)).json()) as Resposta;
    expect(inicio.retorno).toBe(`http://localhost:${porta}/oauth/mcp`);
    expect(inicio.prontos.map((p) => p.nome)).toEqual(["notion", "slack"]);
    expect(inicio.prontos.find((p) => p.nome === "notion")?.url).toBe("https://mcp.notion.com/mcp");
    expect((await fetch(`${hub.url}/api/mcp/entrar`)).status).toBe(405);
    expect((await post("/api/mcp/entrar", { nome: "nada" })).status).toBe(400);

    const r = await post("/api/mcp/adicionar", { nome: "notion", tipo: "http", url: falso.url, oauth: true });
    expect(r.status).toBe(200);
    const adicionado = (await r.json()) as Resposta;
    expect(adicionado.servidores[0]).toMatchObject({ nome: "notion", oauth: true, precisa_entrar: true, ferramentas: [] });
    expect(adicionado.entrar).toContain(`${falso.base}/authorize`);

    let conexoes = (await (await fetch(`${hub.url}/api/conexoes`)).json()) as { conexoes: { id: string; conectada: boolean; diagnostico: { motivo: string } }[] };
    expect(conexoes.conexoes.find((c) => c.id === "mcp:notion")?.diagnostico.motivo).toMatch(/pede login/);

    // O navegador volta para o hub (localhost, a porta do hub).
    const volta = await permitir(adicionado.entrar ?? "");
    expect(volta.origin).toBe(`http://localhost:${porta}`);
    const pagina = await fetch(`${hub.url}${volta.pathname}${volta.search}`);
    expect(pagina.status).toBe(200);
    expect(await pagina.text()).toContain("1 ferramenta");
    // A mesma volta de novo não vale.
    expect((await fetch(`${hub.url}${volta.pathname}${volta.search}`)).status).toBe(400);
    expect(await (await fetch(`${hub.url}/oauth/mcp?error=access_denied&state=x`)).text()).toContain("Login cancelado");

    const ligado = await (await fetch(`${hub.url}/api/mcp`)).text();
    expect(ligado).not.toMatch(/at-1|rt-1|dcr-1|segredo/);
    expect((JSON.parse(ligado) as Resposta).servidores[0]).toMatchObject({ precisa_entrar: false, ferramentas: ["buscar_paginas"] });
    conexoes = (await (await fetch(`${hub.url}/api/conexoes`)).json()) as typeof conexoes;
    expect(conexoes.conexoes.find((c) => c.id === "mcp:notion")?.conectada).toBe(true);
    expect(JSON.stringify(conexoes)).not.toMatch(/at-1|rt-1/);

    // Sair da conta: volta a pedir login, e "Entrar" dá uma URL nova.
    expect(((await (await post("/api/mcp/sair", { nome: "notion" })).json()) as Resposta).servidores[0]?.precisa_entrar).toBe(true);
    const deNovo = (await (await post("/api/mcp/entrar", { nome: "notion" })).json()) as Resposta;
    expect(deNovo.entrar).toContain("/authorize");
    expect(deNovo.entrar).not.toBe(adicionado.entrar);

    // O cliente da pessoa pela rota: o segredo vai para o cofre, a API só diz que está guardado.
    const comCliente = (await (await post("/api/mcp/cliente", { nome: "notion", cliente_id: "app-123", cliente_segredo: "segredo-y" })).json()) as Resposta;
    expect(comCliente.servidores[0]?.cliente_proprio).toBe(true);
    expect(JSON.stringify(comCliente)).not.toContain("segredo-y");
    expect(readFileSync(join(pastaCofre, "chaves.json"), "utf8")).toContain("segredo-y");

    await post("/api/mcp/remover", { nome: "notion" });
    expect(readFileSync(join(pastaCofre, "chaves.json"), "utf8")).not.toContain("mcp:notion");
  });
});
