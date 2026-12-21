// Um agente ACP de mentira (versão 1 do protocolo), para os testes da Etapa 49. Fala JSON-RPC por
// linhas na entrada e na saída, como um agente de verdade. O que ele recebe vai para o arquivo de
// ACP_FALSO_REGISTRO (uma linha JSON por mensagem), para o teste conferir.
//
// Variáveis: ACP_FALSO_VERSAO (a versão que ele diz falar), ACP_FALSO_LOGIN=1 (pede login na
// sessão), ACP_FALSO_SEM_MCP=1 (não aceita MCP por HTTP), ACP_FALSO_DEVAGAR=1 (a resposta demora,
// para o teste parar no meio), ACP_FALSO_GRAVA=1 (grava de verdade: a edição permitida e um log dos
// testes, sem pedir).
//
// D133, ACP_FALSO_GROK=1: fala como o Grok Build (`grok agent [--model x] stdio`): oferece os
// authMethods dele, só abre sessão depois do `authenticate` com o login guardado (o arquivo de
// ACP_FALSO_AUTH existir) e diz o modelo nas configOptions.
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const registro = process.env.ACP_FALSO_REGISTRO;
const anotar = (m) => registro && appendFileSync(registro, `${JSON.stringify(m)}\n`);
const enviar = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
const atualizar = (sessionId, update) => enviar({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update } });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

let proximo = 1000;
const esperando = new Map();
/** Um pedido do agente para o hub (a permissão). */
const pedir = (method, params) =>
  new Promise((ok) => {
    const id = proximo++;
    esperando.set(id, ok);
    enviar({ jsonrpc: "2.0", id, method, params });
  });

const sessoes = new Map();
let cancelado = false;

const GROK = !!process.env.ACP_FALSO_GROK;
let autenticado = false;
const argumentos = process.argv.slice(2);
const modeloPedido = argumentos.includes("--model") ? argumentos[argumentos.indexOf("--model") + 1] : undefined;
/** As configOptions do Grok Build (o modelo em grupos, como a documentação mostra). */
const opcoesDoGrok = () => [
  {
    id: "model",
    name: "Model",
    category: "model",
    type: "select",
    currentValue: modeloPedido ?? "grok-4.5",
    options: [{ group: "grok", name: "Grok", options: [{ value: "grok-4.5", name: "Grok 4.5" }, { value: "grok-4.5-fast", name: "Grok 4.5 Fast" }] }],
  },
  { id: "reasoning_effort", name: "Reasoning", category: "thought_level", type: "select", currentValue: "medium", options: [{ value: "medium", name: "Medium" }] },
];

async function responderPrompt(m) {
  const { sessionId, prompt } = m.params;
  const texto = prompt.map((b) => b.text ?? "").join("\n");
  cancelado = false;
  atualizar(sessionId, { sessionUpdate: "plan", entries: [{ content: "Ler o arquivo", priority: "high", status: "completed" }, { content: "Mudar o total", priority: "high", status: "in_progress" }] });
  atualizar(sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Vou ler " } });
  atualizar(sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "e ajustar. " } });
  // Uma leitura sem pedir permissão (como muitos agentes fazem).
  const pasta = sessoes.get(sessionId)?.cwd ?? "/";
  atualizar(sessionId, { sessionUpdate: "tool_call", toolCallId: "c1", title: "Ler vendas.csv", kind: "read", status: "pending", locations: [{ path: `${pasta}/vendas.csv` }] });
  atualizar(sessionId, { sessionUpdate: "tool_call_update", toolCallId: "c1", status: "completed", content: [{ type: "content", content: { type: "text", text: "dia;total\n1;100" } }] });
  if (process.env.ACP_FALSO_DEVAGAR) {
    for (let i = 0; i < 100 && !cancelado; i++) await dormir(50);
    if (cancelado) return enviar({ jsonrpc: "2.0", id: m.id, result: { stopReason: "cancelled" } });
  }
  // Uma edição: pede permissão antes.
  const edicao = { toolCallId: "c2", title: "Editar totais.py", kind: "edit", status: "pending", locations: [{ path: `${pasta}/totais.py` }], content: [{ type: "diff", path: `${pasta}/totais.py`, oldText: "total = 0\n", newText: "total = sum(linhas)\nprint(total)\n" }] };
  atualizar(sessionId, { sessionUpdate: "tool_call", ...edicao });
  const resposta = await pedir("session/request_permission", {
    sessionId,
    toolCall: { toolCallId: "c2" },
    options: [
      { optionId: "sim", name: "Permitir", kind: "allow_once" },
      { optionId: "sempre", name: "Sempre", kind: "allow_always" },
      { optionId: "nao", name: "Negar", kind: "reject_once" },
    ],
  });
  const permitiu = resposta?.outcome?.outcome === "selected" && resposta.outcome.optionId !== "nao";
  if (permitiu && process.env.ACP_FALSO_GRAVA) writeFileSync(`${pasta}/totais.py`, edicao.content[0].newText);
  atualizar(sessionId, { sessionUpdate: "tool_call_update", toolCallId: "c2", status: permitiu ? "completed" : "failed", content: edicao.content });
  // Um comando que ele roda sem pedir.
  atualizar(sessionId, { sessionUpdate: "tool_call", toolCallId: "c3", title: "Rodar os testes", kind: "execute", status: "in_progress", rawInput: { command: "npm test" } });
  if (process.env.ACP_FALSO_GRAVA) writeFileSync(`${pasta}/testes.log`, "1 passou\n");
  atualizar(sessionId, { sessionUpdate: "tool_call_update", toolCallId: "c3", status: "completed", content: [{ type: "content", content: { type: "text", text: "1 passou" } }] });
  // Uma coisa que o hub não oferece (o terminal dele): o hub responde que não oferece.
  const fs = await pedir("fs/read_text_file", { sessionId, path: `${pasta}/x.txt` });
  anotar({ fs });
  atualizar(sessionId, { sessionUpdate: "usage_update", used: 5000, size: 200000 });
  const recado = /## Recados da pessoa[\s\S]*?\n1\. (.+)/.exec(texto)?.[1];
  atualizar(sessionId, {
    sessionUpdate: "agent_message_chunk",
    content: { type: "text", text: `${permitiu ? "Editei o total." : "Não deixaram editar."}${recado ? ` Segui o recado: ${recado}.` : ""}` },
  });
  enviar({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn" } });
}

createInterface({ input: process.stdin }).on("line", async (linha) => {
  const m = JSON.parse(linha);
  anotar(m);
  if (m.id !== undefined && !m.method) {
    const ok = esperando.get(m.id);
    esperando.delete(m.id);
    ok?.(m.result ?? m.error);
    return;
  }
  switch (m.method) {
    case "initialize":
      return enviar({
        jsonrpc: "2.0",
        id: m.id,
        result: {
          protocolVersion: Number(process.env.ACP_FALSO_VERSAO ?? 1),
          agentCapabilities: { loadSession: true, promptCapabilities: {}, mcpCapabilities: { http: !process.env.ACP_FALSO_SEM_MCP } },
          agentInfo: GROK ? { name: "grok", title: "Grok Build", version: "0.9.1" } : { name: "agente-falso", title: "Agente de Mentira", version: "0.1" },
          authMethods: GROK ? [{ id: "xai.api_key", name: "xAI API key" }, { id: "cached_token", name: "Cached token" }] : [],
        },
      });
    case "authenticate": {
      const auth = process.env.ACP_FALSO_AUTH;
      autenticado = m.params?.methodId === "cached_token" && !!auth && existsSync(auth);
      if (!autenticado) return enviar({ jsonrpc: "2.0", id: m.id, error: { code: -32603, message: "No cached credentials. Run grok login." } });
      return enviar({ jsonrpc: "2.0", id: m.id, result: {} });
    }
    case "session/new": {
      if (process.env.ACP_FALSO_LOGIN || (GROK && !autenticado)) return enviar({ jsonrpc: "2.0", id: m.id, error: { code: -32000, message: "Authentication required" } });
      const id = `sessao-${sessoes.size + 1}`;
      sessoes.set(id, { cwd: m.params.cwd });
      return enviar({ jsonrpc: "2.0", id: m.id, result: { sessionId: id, ...(GROK ? { configOptions: opcoesDoGrok() } : {}) } });
    }
    case "session/load": {
      // Repete a conversa de antes (o hub ignora) e confirma.
      sessoes.set(m.params.sessionId, { cwd: m.params.cwd });
      atualizar(m.params.sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "(a conversa de antes)" } });
      return enviar({ jsonrpc: "2.0", id: m.id, result: GROK ? { configOptions: opcoesDoGrok() } : {} });
    }
    case "session/prompt":
      return responderPrompt(m);
    case "session/cancel":
      cancelado = true;
      return;
    default:
      if (m.id !== undefined) enviar({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
  }
});
