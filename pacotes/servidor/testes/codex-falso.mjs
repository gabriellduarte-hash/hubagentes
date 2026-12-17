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
