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
 * Etapa 34: CLAUDE_FALSO_PROPRIAS=<JSON [{nome, entrada}]> usa as ferramentas próprias, como o
 * programa oficial: com uma regra "ask" (ou fora das pastas de trabalho, ou numa que muda algo)
 * pede permissão à ferramenta do --permission-prompt-tool e só faz quando ela deixa. Cada uso sai
 * como tool_use (assistant) e tool_result (user). O Bash não roda de verdade: diz a pasta e o comando.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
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
  if (process.env.CLAUDE_FALSO_PROPRIAS) texto += await usarAsProprias(cliente);
  const alvo = process.env.CLAUDE_FALSO_LER;
  if (alvo && liberadas.includes("mcp__hubagentes__ler_arquivo")) {
    const r = await cliente.callTool({ name: "ler_arquivo", arguments: { caminho: alvo } });
    texto += `\nleu: ${String(r.content?.[0]?.text ?? "").replace(/\s+/g, " ").slice(0, 400)}`;
  }
  await cliente.close();
}
// O TodoWrite (Etapa 45) só cuida da lista de afazeres e a Skill (D130) só lê as skills: não contam
// como ferramenta que faz algo.
const ligadasDeFato = (valor("--tools") ?? "").split(",").filter((t) => t && t !== "TodoWrite" && t !== "Skill");
texto += `\nsem ferramentas próprias: ${ligadasDeFato.length === 0}; instruções: ${instrucoes.split("\n")[0]}`;
// Etapa 45: com o TodoWrite ligado e CLAUDE_FALSO_LISTA=1, a lista de afazeres e o contexto de cada resposta.
if (process.env.CLAUDE_FALSO_LISTA === "1" && (valor("--tools") ?? "").split(",").includes("TodoWrite")) {
  const lista = (feitos) => ({
    type: "assistant",
    message: {
      content: [{ type: "tool_use", id: `toolu_lista_${feitos}`, name: "TodoWrite", input: { todos: ["Ler o pedido", "Escrever a triagem"].map((content, i) => ({ content, activeForm: content, status: i < feitos ? "completed" : i === feitos ? "in_progress" : "pending" })) } }],
      usage: { input_tokens: 1200, cache_creation_input_tokens: 300, cache_read_input_tokens: 500, output_tokens: 40 + feitos },
    },
  });
  sai(lista(0));
  sai({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "toolu_lista_0", content: "ok" }] } });
  sai(lista(2));
}
if (instrucoes.includes("## Ferramentas nesta etapa")) texto += "\ncom a nota das ferramentas próprias";

for (const pedaco of texto.match(/[\s\S]{1,12}/g) ?? []) {
  sai({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: pedaco } } });
}
sai({ type: "result", subtype: "success", is_error: false, result: texto, usage: { input_tokens: 40, output_tokens: 9 }, modelUsage: { "claude-opus-5-5": process.env.CLAUDE_FALSO_LISTA === "1" ? { contextWindow: 200000 } : {} }, total_cost_usd: 0 });

/** Etapa 34: as ferramentas próprias, com os pedidos de permissão ao hub. */
async function usarAsProprias(cliente) {
  const ligadas = (valor("--tools") ?? "").split(",").filter(Boolean);
  const ferramentaDePermissao = valor("--permission-prompt-tool");
  let perguntar = [];
  try {
    perguntar = JSON.parse(valor("--settings") ?? "{}").permissions?.ask ?? [];
  } catch {}
  const i = args.indexOf("--add-dir");
  const extras = [];
  for (let j = i >= 0 ? i + 1 : args.length; j < args.length && !args[j].startsWith("--"); j++) extras.push(args[j]);
  const pastas = [process.cwd(), ...extras];
  const dentro = (c) => pastas.some((p) => !relative(p, c).startsWith("..") && !isAbsolute(relative(p, c)));
  const caminho = (c) => (isAbsolute(c) ? c : join(process.cwd(), c));
  let n = 0;
  let resumo = "";
  for (const { nome, entrada } of JSON.parse(process.env.CLAUDE_FALSO_PROPRIAS)) {
    const id = `toolu_falso_${++n}`;
    sai({ type: "assistant", message: { content: [{ type: "tool_use", id, name: nome, input: entrada }] } });
    let ok = true;
    let resultado;
    const arquivo = entrada.file_path ? caminho(entrada.file_path) : undefined;
    // Como o programa oficial: só ler dentro das pastas de trabalho passa sem perguntar (sem "ask").
    const soLe = ["Read", "Glob", "Grep"].includes(nome) && (!arquivo || dentro(arquivo));
    if (!ligadas.includes(nome)) {
      ok = false;
      resultado = `No such tool available: ${nome}`;
    } else if (!soLe || perguntar.includes(nome)) {
      if (!ferramentaDePermissao) {
        ok = false;
        resultado = "Permission denied (sem quem pergunte)";
      } else {
        const r = await cliente.callTool({ name: ferramentaDePermissao.replace(/^mcp__hubagentes__/, ""), arguments: { tool_name: nome, input: entrada, tool_use_id: id } });
        const decisao = JSON.parse(String(r.content?.[0]?.text ?? "{}"));
        if (decisao.behavior !== "allow") {
          ok = false;
          resultado = `Permission denied: ${decisao.message ?? ""}`;
        }
      }
    }
    if (ok) {
      try {
        if (nome === "Read") resultado = readFileSync(arquivo, "utf8");
        else if (nome === "Edit") {
          const antes = readFileSync(arquivo, "utf8");
          if (!antes.includes(entrada.old_string)) throw new Error("String to replace not found in file.");
          writeFileSync(arquivo, antes.replace(entrada.old_string, entrada.new_string));
          resultado = `The file ${arquivo} has been updated.`;
        } else if (nome === "Write") {
          writeFileSync(arquivo, entrada.content);
          resultado = `File created successfully at: ${arquivo}`;
        } else if (nome === "Bash") resultado = `rodou em ${process.cwd()}: ${entrada.command}`;
        else resultado = `(${nome} falso)`;
      } catch (e) {
        ok = false;
        resultado = String(e.message ?? e);
      }
    }
    sai({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text: resultado }], ...(ok ? {} : { is_error: true }) }] } });
    resumo += `\n${nome}: ${ok ? "ok" : resultado.slice(0, 160)}`;
  }
  return resumo;
}
