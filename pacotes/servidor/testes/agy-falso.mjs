#!/usr/bin/env node
/**
 * Etapa 43: um `agy` de mentira, na forma da documentação (antigravity.google/docs/cli/headless).
 *
 * - `--version`, `login --status` (AGY_FALSO_SEM_LOGIN: não entrou), `models`.
 * - `--input-format stream-json --output-format stream-json [...]`: lê UMA linha
 *   {"event":"user","message":{"content":"…"}} e manda init, step_update (texto em pedaços, com o
 *   DONE repetindo o texto todo, e uma ferramenta própria) e result.
 * - Com `.agents/mcp_config.json` na pasta e AGY_FALSO_LER, usa ler_arquivo do hub pelo gateway.
 * - AGY_FALSO_REGISTRO=<arquivo>: guarda os argumentos, a pasta, as regras e a mensagem.
 * - AGY_FALSO_ESPERA=1: fica esperando (para o "Parar"). AGY_FALSO_SEM_LOGIN: result com erro de login.
 * - `--conversation <id>` com AGY_FALSO_SUMIU: a conversa não existe mais.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const args = process.argv.slice(2);
const sai = (linha) => process.stdout.write(`${JSON.stringify(linha)}\n`);
const valor = (nome) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};

if (args[0] === "--version") {
  console.log("agy 1.4.0");
  process.exit(0);
}
if (args[0] === "login" && args[1] === "--status") process.exit(process.env.AGY_FALSO_SEM_LOGIN ? 1 : 0);
if (args[0] === "models") {
  console.log("gemini-4-neon-xhigh           Gemini 4 Neon (XHigh)");
  console.log("gemini-4-hydrogen-medium      Gemini 4 Hydrogen (Medium)");
  console.log("...");
  process.exit(0);
}
if (valor("--input-format") !== "stream-json" || valor("--output-format") !== "stream-json" || args.includes("-p")) {
  console.error(`modo não esperado: ${args.join(" ")}`);
  process.exit(9);
}

const linhas = createInterface({ input: process.stdin });
const primeira = await new Promise((pronto) => linhas.once("line", pronto));
const entrada = JSON.parse(primeira);
const conteudo = entrada.message.content;
const conversa = valor("--conversation");
const configMcp = join(process.cwd(), ".agents", "mcp_config.json");
if (process.env.AGY_FALSO_REGISTRO) {
  appendFileSync(
    process.env.AGY_FALSO_REGISTRO,
    `${JSON.stringify({ args, cwd: process.cwd(), regras: JSON.parse(readFileSync(valor("--settings"), "utf8")), mcp: existsSync(configMcp) ? JSON.parse(readFileSync(configMcp, "utf8")) : null, evento: entrada.event, conteudo })}\n`,
  );
}
if (conversa && process.env.AGY_FALSO_SUMIU) {
  sai({ event: "result", result: { conversation_id: "", status: "ERROR", response: "", error: `conversation ${conversa} not found` } });
  process.exit(1);
}
const id = conversa ?? `conv-${process.pid}`;
sai({ event: "init", conversation_id: id, init: { cwd: process.cwd(), tools: ["read_file", "write_file"], permission_mode: "request-review", ...(valor("--model") ? { model: valor("--model") } : {}) } });
if (process.env.AGY_FALSO_SEM_LOGIN) {
  sai({ event: "result", result: { conversation_id: id, status: "ERROR", response: "", error: "authentication required: run agy login" } });
  process.exit(1);
}
if (process.env.AGY_FALSO_ESPERA) {
  sai({ event: "step_update", step_update: { conversation_id: id, step_index: 0, state: "ACTIVE", step_type: "agent_response", text_delta: "Começando" } });
  setInterval(() => undefined, 1000);
  await new Promise(() => undefined);
}

const pedido = conteudo.split("# O pedido")[1]?.trim() ?? "";
let resposta = /pronto/.test(pedido) ? "pronto" : `Feito pelo Antigravity. pedido: ${pedido.slice(0, 22)}`;
if (existsSync(configMcp)) {
  const url = JSON.parse(readFileSync(configMcp, "utf8")).mcpServers.hubagentes.serverUrl;
  const cliente = new Client({ name: "agy-falso", version: "0.0.0" });
  await cliente.connect(new StreamableHTTPClientTransport(new URL(url)));
  const { tools } = await cliente.listTools();
  resposta += `\nferramentas: ${tools.map((t) => t.name).join(", ")}`;
  if (process.env.AGY_FALSO_LER) {
    const r = await cliente.callTool({ name: "ler_arquivo", arguments: { caminho: process.env.AGY_FALSO_LER } });
    resposta += `\nleu: ${String(r.content?.[0]?.text ?? "").replace(/\s+/g, " ").slice(0, 300)}`;
  }
  await cliente.close();
}
sai({ event: "step_update", step_update: { conversation_id: id, step_index: 0, state: "DONE", step_type: "user_input" } });
sai({ event: "step_update", step_update: { conversation_id: id, step_index: 1, state: "ACTIVE", step_type: "tool", tool_name: "write_file" } });
sai({
  event: "step_update",
  step_update: { conversation_id: id, step_index: 1, state: "DONE", step_type: "tool", tool_name: "write_file", tool_info: { name: "write_file", parameters: { path: "rascunho.md" }, output: "ok" } },
});
const pedacos = resposta.match(/[\s\S]{1,10}/g) ?? [];
for (const pedaco of pedacos) sai({ event: "step_update", step_update: { conversation_id: id, step_index: 2, state: "ACTIVE", step_type: "agent_response", text_delta: pedaco } });
// O DONE repete o texto todo (o hub não pode mostrar duas vezes).
sai({ event: "step_update", step_update: { conversation_id: id, step_index: 2, state: "DONE", step_type: "agent_response", text_delta: resposta } });
sai({ event: "result", result: { conversation_id: id, status: "SUCCESS", response: resposta, duration_seconds: 0.1, num_turns: 1, usage: { input_tokens: 21, output_tokens: 8 } } });
// Fechou a entrada: termina depois da resposta.
linhas.on("close", () => process.exit(0));
