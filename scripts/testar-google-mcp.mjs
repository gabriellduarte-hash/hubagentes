#!/usr/bin/env node
/**
 * Teste dos servidores MCP do Google Workspace com o SEU cliente OAuth (D63): o mesmo caminho que
 * o hub vai usar. Não guarda nada: no fim, revoga o acesso.
 *
 *   node scripts/testar-google-mcp.mjs              entra, lista as ferramentas e lê (sem mudar nada)
 *   node scripts/testar-google-mcp.mjs --rascunho   também cria um rascunho de teste para você mesmo
 *
 * Antes, crie o cliente na configuração rápida do Google (modo pessoal, tipo "Desktop app"):
 *   https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=desktop&isAgent=true
 * e deixe marcado "Use this client for an AI-powered agent".
 *
 * O que ele confere:
 * 1. o login com o Google (PKCE, retorno em http://127.0.0.1) e as permissões que o Google deu,
 *    inclusive as restritas do Gmail (ler e rascunho);
 * 2. as ferramentas de cada servidor (Gmail, Agenda, Drive), nas duas variantes;
 * 3. uma leitura em cada um (os 3 e-mails mais novos, os próximos eventos, os arquivos recentes),
 *    mostrando só quantos itens vieram (nada do conteúdo).
 */
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createInterface } from "node:readline/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const ESCOPOS = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/calendar.events.readonly",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/drive.readonly",
];

const SERVIDORES = [
  { nome: "Gmail", base: "https://gmailmcp.googleapis.com/mcp", leitura: ["search_threads", { query: "newer_than:7d", pageSize: 3 }] },
  { nome: "Agenda", base: "https://calendarmcp.googleapis.com/mcp", leitura: ["list_events", { pageSize: 3 }] },
  { nome: "Drive", base: "https://drivemcp.googleapis.com/mcp", leitura: ["list_recent_files", { pageSize: 3 }] },
];

const criarRascunho = process.argv.includes("--rascunho");
const b64url = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const curto = (t, n = 300) => (t.length > n ? `${t.slice(0, n)}…` : t).replace(/\s+/g, " ").trim();

function abrirNoNavegador(url) {
  if (process.env.HUBAGENTES_SEM_NAVEGADOR) return;
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).unref();
  } catch {
    // sem navegador automático: o link está no terminal
  }
}

/** O porquê de um erro do Google, em palavras, com o que fazer. */
function explicar(codigo, descricao = "") {
  if (codigo === "redirect_uri_mismatch") return "O cliente não é do tipo Desktop app. Crie de novo pelo link do tipo Desktop (clientType=desktop).";
  if (codigo === "invalid_client") return "O Client ID ou o Client Secret não confere. Copie de novo do Google Cloud.";
  if (codigo === "access_denied") return "O login foi cancelado, ou a conta não pode usar este cliente (o modo pessoal só vale para a conta que criou o cliente).";
  if (codigo === "invalid_grant") return "O código do login expirou ou já foi usado. Rode o teste de novo.";
  return `${codigo}${descricao ? `: ${descricao}` : ""}`;
}

async function login(clienteId, segredo) {
  const verificador = b64url(randomBytes(32));
  const desafio = b64url(createHash("sha256").update(verificador).digest());
  const estado = b64url(randomBytes(16));
  let resolver;
  const codigo = new Promise((ok, falha) => {
    resolver = { ok, falha };
  });
  const servidor = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://127.0.0.1");
    if (u.pathname !== "/") return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    if (u.searchParams.get("state") !== estado) {
      res.end("<p>Resposta inesperada. Volte ao terminal.</p>");
      return resolver.falha(new Error("O retorno do Google não confere (state)."));
    }
    const erro = u.searchParams.get("error");
    res.end(erro ? "<p>O login não terminou. Volte ao terminal.</p>" : "<p>Pronto. Pode fechar esta aba e voltar ao terminal.</p>");
    if (erro) resolver.falha(new Error(explicar(erro)));
    else resolver.ok(u.searchParams.get("code"));
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const retorno = `http://127.0.0.1:${servidor.address().port}`;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  for (const [k, v] of Object.entries({
    client_id: clienteId,
    redirect_uri: retorno,
    response_type: "code",
    scope: ESCOPOS.join(" "),
    code_challenge: desafio,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
    state: estado,
  })) {
    url.searchParams.set(k, v);
  }
  console.log("\nAbrindo o login do Google no navegador. Se não abrir, copie este link:\n");
  console.log(`${url}\n`);
  abrirNoNavegador(url.toString());
  const limite = setTimeout(() => resolver.falha(new Error("Passaram 5 minutos sem o login terminar.")), 5 * 60_000);
  try {
    const code = await codigo;
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clienteId, client_secret: segredo, redirect_uri: retorno, grant_type: "authorization_code", code_verifier: verificador }),
    });
    const d = await r.json();
    if (!r.ok || !d.access_token) throw new Error(explicar(d.error ?? `HTTP ${r.status}`, d.error_description));
    return d;
  } finally {
    clearTimeout(limite);
    servidor.close();
  }
}

/**
 * Só a contagem do que veio (nunca o conteúdo: o resumo pode ser mandado para alguém sem mostrar
 * e-mails, eventos ou nomes de arquivos).
 */
function contagem(texto) {
  try {
    const d = JSON.parse(texto);
    const lista = ["threads", "messages", "items", "events", "files"].find((k) => Array.isArray(d[k]));
    const omitidos = (d.omittedContent?.omittedReasonCounts ?? []).map((o) => `${o.omittedCount} omitidos (${o.reason})`);
    return [lista ? `${d[lista].length} ${lista}` : "resposta recebida", ...omitidos].join(", ");
  } catch {
    return "resposta recebida";
  }
}

/** O texto de um resultado de ferramenta MCP (o que veio como texto). */
const textoDe = (r) => (r.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n") || JSON.stringify(r.structuredContent ?? r).slice(0, 500);

async function conectar(url, token) {
  const cliente = new Client({ name: "hubagentes-teste", version: "0.0.1" });
  await cliente.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return cliente;
}

async function main() {
  // Linha por linha (funciona digitando ou colando as duas de uma vez).
  const rl = createInterface({ input: process.stdin });
  const linhas = rl[Symbol.asyncIterator]();
  const perguntar = async (texto) => {
    process.stdout.write(texto);
    const { value, done } = await linhas.next();
    return done ? "" : String(value).trim();
  };
  console.log("Teste dos servidores MCP do Google (nada fica guardado; no fim o acesso é revogado).\n");
  const clienteId = await perguntar("Client ID: ");
  const segredo = await perguntar("Client Secret: ");
  rl.close();
  if (!clienteId.endsWith(".apps.googleusercontent.com") || !segredo) {
    console.error("\nO Client ID termina em .apps.googleusercontent.com, e o Client Secret não pode ficar vazio.");
    process.exit(1);
  }

  const token = await login(clienteId, segredo);
  const email = (() => {
    try {
      return JSON.parse(Buffer.from(token.id_token.split(".")[1], "base64url").toString()).email;
    } catch {
      return undefined;
    }
  })();
  const dadas = (token.scope ?? "").split(" ").filter(Boolean).map((e) => e.replace("https://www.googleapis.com/auth/", ""));
  const resumo = [`Conta: ${email ?? "?"}`, `Permissões que o Google deu: ${dadas.join(", ") || "nenhuma"}`, `Renovação sem login (refresh token): ${token.refresh_token ? "sim" : "não"}`];
  console.log(`\n${resumo.join("\n")}\n`);

  for (const s of SERVIDORES) {
    const linhas = [];
    try {
      const completo = await conectar(`${s.base}/v1`, token.access_token);
      const comAprovacao = (await completo.listTools()).tools.length;
      await completo.close();
      const simples = await conectar(`${s.base}/v1self`, token.access_token);
      const ferramentas = (await simples.listTools()).tools;
      linhas.push(`ferramentas: ${ferramentas.length} sem formulário (v1self), ${comAprovacao} com os de aprovação (v1)`);
      const [nome, args] = s.leitura;
      try {
        const r = await simples.callTool({ name: nome, arguments: args });
        linhas.push(r.isError ? `leitura (${nome}): ERRO ${curto(textoDe(r), 200)}` : `leitura (${nome}): OK, ${contagem(textoDe(r))}`);
      } catch (erro) {
        linhas.push(`leitura (${nome}): ERRO ${curto(erro.message, 200)}${/invalid token|401|403/i.test(erro.message) ? " (confira se o cliente tem marcado \"Use this client for an AI-powered agent\")" : ""}`);
      }
      if (s.nome === "Gmail" && criarRascunho && email) {
        try {
          const r = await simples.callTool({ name: "create_draft", arguments: { to: email, subject: "Teste do hubagentes", body: "Rascunho criado pelo teste do hubagentes. Pode apagar." } });
          linhas.push(r.isError ? `rascunho: ERRO ${curto(textoDe(r), 200)}` : "rascunho: OK (veja em Rascunhos no Gmail)");
        } catch (erro) {
          linhas.push(`rascunho: ERRO ${curto(erro.message, 200)}`);
        }
      }
      await simples.close();
    } catch (erro) {
      linhas.push(`ERRO ao conectar: ${curto(erro.message, 200)}`);
    }
    console.log(`${s.nome}:\n  ${linhas.join("\n  ")}\n`);
    resumo.push(`${s.nome}: ${linhas.map((l) => l.split(":")[0] + (l.includes("ERRO") ? " ERRO" : " ok")).join(", ")}`);
  }

  // Nada fica: revoga o acesso que o teste pegou.
  const revogar = token.refresh_token ?? token.access_token;
  const r = await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: revogar }) }).catch(() => undefined);
  console.log(r?.ok ? "Acesso do teste revogado." : "Não deu para revogar sozinho: revogue em https://myaccount.google.com/permissions");
  console.log("\nResumo (pode mandar este trecho; não tem segredo):\n");
  console.log(resumo.map((l) => `- ${l}`).join("\n"));
}

main().catch((erro) => {
  console.error(`\nO teste parou: ${erro.message}`);
  process.exit(1);
});
