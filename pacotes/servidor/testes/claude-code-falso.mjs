#!/usr/bin/env node
/**
 * Um Claude Code de mentira, para os testes (D39). Responde como o programa oficial no modo sem
 * tela: `--version`, `auth status` (código 0 = logado) e `-p` com stream-json. Com --mcp-config,
 * conecta no Tool Gateway do hub, lista as ferramentas e (com CLAUDE_FALSO_LER) lê um arquivo.
 *
 * CLAUDE_FALSO_SEM_LOGIN=1 imita quem ainda não entrou na conta.
 * Etapa 23: CLAUDE_FALSO_ARGS=<arquivo> guarda os argumentos de cada rodada (uma linha JSON);
 * CLAUDE_FALSO_FALHA_NOVA=1 faz a sessão nova falhar no meio; CLAUDE_FALSO_SEM_SESSAO=1 faz o
 * --resume não achar a sessão (como depois da limpeza do histórico).
 * Etapa 25: CLAUDE_FALSO_CORRIGIR=1 faz a tarefa da comparação pelas ferramentas do hub (roda os
 * testes, lê, corrige o cupom, documenta no README e roda os testes de novo).
 */
import { appendFileSync, readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const args = process.argv.slice(2);
const sai = (linha) => process.stdout.write(`${JSON.stringify(linha)}\n`);
const semLogin = process.env.CLAUDE_FALSO_SEM_LOGIN === "1";

if (args[0] === "--version") {
  console.log("2.1.400 (Claude Code)");
  process.exit(0);
}
if (args[0] === "auth" && args[1] === "status") {
  console.log(JSON.stringify({ authMethod: semLogin ? "none" : "claude.ai" }));
  process.exit(semLogin ? 1 : 0);
}
if (args[0] !== "-p") process.exit(2);
if (process.env.CLAUDE_FALSO_ARGS) appendFileSync(process.env.CLAUDE_FALSO_ARGS, `${JSON.stringify(args)}\n`);

const valor = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const pedido = readFileSync(0, "utf8");
const instrucoes = readFileSync(valor("--append-system-prompt-file"), "utf8");
if (semLogin) {
  sai({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" });
  process.exit(1);
}
const sessao = valor("--resume") ?? valor("--session-id");
if (args.includes("--resume") && process.env.CLAUDE_FALSO_SEM_SESSAO === "1") {
  process.stderr.write(`No conversation found with session ID: ${sessao}\n`);
  process.exit(1);
}
if (args.includes("--session-id") && process.env.CLAUDE_FALSO_FALHA_NOVA === "1") {
  sai({ type: "result", subtype: "error_during_execution", is_error: true, result: "A rede caiu no meio da etapa." });
  process.exit(1);
}
sai({ type: "system", subtype: "init", mcp_servers: [], ...(sessao ? { session_id: sessao } : {}) });

let texto = pedido.includes("pronto") ? "pronto" : "Triagem feita pelo Claude Code.";
if (pedido.startsWith("Nova tentativa")) texto += "\ncontinuou: sim";
const mcp = valor("--mcp-config");
if (mcp) {
  const url = JSON.parse(mcp).mcpServers.hubagentes.url;
  const cliente = new Client({ name: "claude-falso", version: "0.0.0" });
  await cliente.connect(new StreamableHTTPClientTransport(new URL(url)));
  const { tools } = await cliente.listTools();
  const liberadas = (valor("--allowedTools") ?? "").split(",");
  texto += `\nferramentas: ${tools.map((t) => t.name).join(", ")}`;
  if (process.env.CLAUDE_FALSO_CORRIGIR === "1") {
    const chamar = async (name, args = {}) => String((await cliente.callTool({ name, arguments: args })).content?.[0]?.text ?? "");
    const antes = await chamar("rodar_testes");
    await chamar("ler_codigo", { caminho: "src/carrinho.js" });
    await chamar("editar_codigo", { caminho: "src/carrinho.js", procurar: "arredondar(total - cupom.valor)", trocar: "arredondar(total * (1 - cupom.valor / 100))" });
    await chamar("editar_codigo", { caminho: "README.md", procurar: "Nenhuma ainda.", trocar: "- O cupom percentual agora tira a porcentagem do total (antes tirava o número em reais)." });
    const fora = await chamar("terminal", { comando: "curl https://exemplo.com" });
    const depois = await chamar("rodar_testes");
    texto += `\nantes: ${antes.match(/\[resumo: [^\]]+\]/)?.[0]}; depois: ${depois.match(/\[resumo: [^\]]+\]/)?.[0]}; fora: ${fora.slice(0, 60)}`;
  }
  const alvo = process.env.CLAUDE_FALSO_LER;
  if (alvo && liberadas.includes("mcp__hubagentes__ler_arquivo")) {
    const r = await cliente.callTool({ name: "ler_arquivo", arguments: { caminho: alvo } });
    texto += `\nleu: ${String(r.content?.[0]?.text ?? "").replace(/\s+/g, " ").slice(0, 400)}`;
  }
  await cliente.close();
}
texto += `\nsem ferramentas próprias: ${valor("--tools") === ""}; instruções: ${instrucoes.split("\n")[0]}`;

for (const pedaco of texto.match(/[\s\S]{1,12}/g) ?? []) {
  sai({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: pedaco } } });
}
sai({ type: "result", subtype: "success", is_error: false, result: texto, usage: { input_tokens: 40, output_tokens: 9 }, modelUsage: { "claude-opus-5-5": {} }, total_cost_usd: 0 });
