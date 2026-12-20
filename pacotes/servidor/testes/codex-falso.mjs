// Codex de mentira para os testes: fala o protocolo do `codex app-server` (linhas JSON).
import { createInterface } from "node:readline";

if (process.argv.includes("--version")) {
  console.log("codex-cli 0.167.2");
  process.exit(0);
}
let logado = false;
let threads = 0;
/** --desiste: o "Codex" não espera a aprovação (resolve sozinho e termina o turno). */
const desiste = process.argv.includes("--desiste");
const enviar = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
const esperando = new Map();
/** D50: as ferramentas do hub de cada thread (dynamicTools) e se o initialize pediu a API experimental. */
const ferramentasDe = new Map();
let experimental = false;
/** Etapa 23: os threads que este "Codex" conhece (turn/start num thread desconhecido dá erro). */
const conhecidos = new Set();
/** CODEX_FALSO_ESQUECE=1: o thread some no fim de cada turno (como num Codex que reabriu). */
const esquece = process.env.CODEX_FALSO_ESQUECE === "1";

createInterface({ input: process.stdin }).on("line", (linha) => {
  const m = JSON.parse(linha);
  if (m.id !== undefined && !m.method) {
    esperando.get(m.id)?.(m.result);
    return;
  }
  switch (m.method) {
    case "initialize":
      experimental = m.params?.capabilities?.experimentalApi === true;
      return enviar({ id: m.id, result: { userAgent: "codex-falso", codexHome: "/tmp", platformFamily: "unix", platformOs: "linux" } });
    case "account/read":
      return enviar({ id: m.id, result: { account: logado ? { type: "chatgpt", email: "eu@exemplo.com", planType: "plus" } : null, requiresOpenaiAuth: true } });
    case "account/login/start":
      enviar({ id: m.id, result: { type: "chatgpt", loginId: "L1", authUrl: "https://auth.openai.com/teste" } });
      setTimeout(() => {
        logado = true;
        enviar({ method: "account/login/completed", params: { loginId: "L1", success: true, error: null } });
      }, 30);
      return;
    // Etapa 44: os modelos, em duas páginas, com um escondido (não aparece no hub).
    case "model/list": {
      const pagina2 = m.params?.cursor === "p2";
      const data = pagina2
        ? [{ id: "m3", model: "gpt-mini-falso", displayName: "Mini (falso)", description: "rápido", hidden: false, isDefault: false }]
        : [
            { id: "m1", model: "gpt-falso", displayName: "GPT falso", description: "o padrão", hidden: false, isDefault: true },
            { id: "m2", model: "gpt-escondido", displayName: "Escondido", description: "", hidden: true, isDefault: false },
          ];
      return enviar({ id: m.id, result: { data, nextCursor: pagina2 ? null : "p2" } });
    }
    case "thread/start": {
      const id = `thr_${++threads}`;
      // Como o Codex de verdade: dynamicTools só com a API experimental ligada.
      if (m.params?.dynamicTools && !experimental) return enviar({ id: m.id, error: { message: "dynamicTools requires experimentalApi" } });
      ferramentasDe.set(id, m.params?.dynamicTools ?? []);
      conhecidos.add(id);
      return enviar({ id: m.id, result: { thread: { id } } });
    }
    case "turn/start": {
      if (!conhecidos.has(m.params.threadId)) return enviar({ id: m.id, error: { message: `thread not found: ${m.params.threadId}` } });
      if (esquece) conhecidos.delete(m.params.threadId);
      enviar({ id: m.id, result: { turn: { id: "turn_1", status: "inProgress", items: [] } } });
      const base = { threadId: m.params.threadId, turnId: "turn_1" };
      // D50: com CODEX_FALSO_LER e a ferramenta ler_arquivo do hub, o "Codex" a chama e responde com o que leu.
      const doHub = ferramentasDe.get(m.params.threadId) ?? [];
      if (process.env.CODEX_FALSO_LER && doHub.some((f) => f.name === "ler_arquivo")) {
        const chamada = `call_${m.params.threadId}`;
        esperando.set(chamada, (r) => {
          const lido = (r.contentItems ?? []).map((c) => c.text).join(" ").replace(/\s+/g, " ").slice(0, 400);
          enviar({ method: "item/completed", params: { ...base, item: { type: "dynamicToolCall", id: "t1", tool: "ler_arquivo", status: "completed" } } });
          enviar({
            method: "item/completed",
            params: { ...base, item: { type: "agentMessage", id: "a1", text: `Feito pelo Codex.\nferramentas: ${doHub.map((f) => f.name).join(", ")}\nsucesso: ${r.success}\nleu: ${lido}`, phase: "final_answer" } },
          });
          enviar({ method: "turn/completed", params: { threadId: m.params.threadId, turn: { id: "turn_1", status: "completed", error: null, items: [] } } });
        });
        enviar({ id: chamada, method: "item/tool/call", params: { ...base, callId: "c1", tool: "ler_arquivo", arguments: { caminho: process.env.CODEX_FALSO_LER } } });
        return;
      }
      // Etapa 45: com CODEX_FALSO_TERMINAL=1, o "Codex" mostra o que faz: o plano, uma leitura, uma
      // edição, um arquivo novo, um comando e o uso do contexto (como o Codex de verdade manda).
      if (process.env.CODEX_FALSO_TERMINAL === "1") {
        const plano = (feitos) => ({
          method: "turn/plan/updated",
          params: { ...base, explanation: null, plan: ["Ler a planilha", "Calcular os totais", "Rodar os testes"].map((step, i) => ({ step, status: i < feitos ? "completed" : i === feitos ? "inProgress" : "pending" })) },
        });
        enviar(plano(0));
        const ler = { type: "commandExecution", id: "c1", command: "cat vendas.csv", cwd: "/tmp/x", processId: null, source: "agent", status: "inProgress", commandActions: [{ type: "read", command: "cat vendas.csv", name: "vendas.csv", path: "/tmp/x/vendas.csv" }], aggregatedOutput: null, exitCode: null, durationMs: null };
        enviar({ method: "item/started", params: { ...base, item: ler, startedAtMs: 1 } });
        enviar({ method: "item/completed", params: { ...base, item: { ...ler, status: "completed", aggregatedOutput: "mes,total\njan,10\n", exitCode: 0, durationMs: 12 }, completedAtMs: 2 } });
        enviar(plano(1));
        const mudar = {
          type: "fileChange",
          id: "f1",
          status: "completed",
          changes: [
            { path: "/tmp/x/totais.py", kind: { type: "update", move_path: null }, diff: "@@ -1,3 +1,4 @@\n import csv\n-total = 0\n+total = sum(linhas)\n+print(total)\n" },
            { path: "/tmp/x/README.md", kind: { type: "add" }, diff: "# Totais\n\nComo rodar.\n" },
          ],
        };
        enviar({ method: "item/started", params: { ...base, item: { ...mudar, status: "inProgress" }, startedAtMs: 3 } });
        enviar({ method: "item/completed", params: { ...base, item: mudar, completedAtMs: 4 } });
        enviar(plano(2));
        const teste = { type: "commandExecution", id: "c2", command: "npm test", cwd: "/tmp/x", processId: null, source: "agent", status: "failed", commandActions: [{ type: "unknown", command: "npm test" }], aggregatedOutput: "1 falhou", exitCode: 1, durationMs: 900 };
        enviar({ method: "item/completed", params: { ...base, item: teste, completedAtMs: 5 } });
        enviar({
          method: "thread/tokenUsage/updated",
          params: { ...base, tokenUsage: { total: { totalTokens: 9000, inputTokens: 8000, cachedInputTokens: 0, outputTokens: 1000, reasoningOutputTokens: 0 }, last: { totalTokens: 6000, inputTokens: 5500, cachedInputTokens: 0, outputTokens: 500, reasoningOutputTokens: 0 }, modelContextWindow: 200000 } },
        });
        enviar(plano(3));
      }
      // D115: com CODEX_FALSO_PEDIDOS (JSON: [{antes?, method, params}]), o "Codex" pede uma aprovação
      // por vez e termina com as respostas do hub; com CODEX_FALSO_ERRO (JSON), o turno falha assim.
      if (process.env.CODEX_FALSO_PEDIDOS || process.env.CODEX_FALSO_ERRO) {
        const respostas = [];
        const pedidos = JSON.parse(process.env.CODEX_FALSO_PEDIDOS || "[]");
        const proximo = () => {
          const p = pedidos.shift();
          if (!p) {
            const error = process.env.CODEX_FALSO_ERRO ? JSON.parse(process.env.CODEX_FALSO_ERRO) : null;
            if (!error) enviar({ method: "item/completed", params: { ...base, item: { type: "agentMessage", id: "a1", text: JSON.stringify(respostas), phase: "final_answer" } } });
            return enviar({ method: "turn/completed", params: { threadId: m.params.threadId, turn: { id: "turn_1", status: error ? "failed" : "completed", error, items: [] } } });
          }
          if (p.antes) enviar({ method: "item/started", params: { ...base, item: p.antes } });
          const id = `pedido_${m.params.threadId}_${respostas.length}`;
          esperando.set(id, (r) => (respostas.push(r), proximo()));
          enviar({ id, method: p.method, params: { ...base, ...p.params } });
        };
        return proximo();
      }
      enviar({ method: "item/agentMessage/delta", params: { ...base, itemId: "a1", delta: "Olá" } });
      enviar({ method: "item/agentMessage/delta", params: { ...base, itemId: "a1", delta: " mundo" } });
      const pedido = `srv_${m.params.threadId}`;
      const terminar = (decisao) => {
        const modelo = m.params.model ? ` Modelo: ${m.params.model}.` : "";
        enviar({ method: "item/completed", params: { ...base, item: { type: "agentMessage", id: "a1", text: `Feito (${decisao}). Pedido: ${m.params.input[0].text.slice(0, 20)}${modelo}`, phase: "final_answer" } } });
        enviar({ method: "turn/completed", params: { threadId: m.params.threadId, turn: { id: "turn_1", status: "completed", error: null, items: [] } } });
      };
      esperando.set(pedido, (r) => terminar(r.decision));
      enviar({ id: pedido, method: "item/commandExecution/requestApproval", params: { ...base, itemId: "c1", command: "npm test", cwd: "/projeto", reason: "rodar os testes" } });
      if (desiste) {
        setTimeout(() => {
          esperando.delete(pedido);
          enviar({ method: "serverRequest/resolved", params: { threadId: m.params.threadId, requestId: pedido } });
          terminar("sem resposta");
        }, 80);
      }
      return;
    }
    default:
      if (m.id !== undefined) enviar({ id: m.id, result: {} });
  }
});
