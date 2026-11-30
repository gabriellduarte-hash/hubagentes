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

createInterface({ input: process.stdin }).on("line", (linha) => {
  const m = JSON.parse(linha);
  if (m.id !== undefined && !m.method) {
    esperando.get(m.id)?.(m.result);
    return;
  }
  switch (m.method) {
    case "initialize":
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
    case "thread/start":
      return enviar({ id: m.id, result: { thread: { id: `thr_${++threads}` } } });
    case "turn/start": {
      enviar({ id: m.id, result: { turn: { id: "turn_1", status: "inProgress", items: [] } } });
      const base = { threadId: m.params.threadId, turnId: "turn_1" };
      enviar({ method: "item/agentMessage/delta", params: { ...base, itemId: "a1", delta: "Olá" } });
      enviar({ method: "item/agentMessage/delta", params: { ...base, itemId: "a1", delta: " mundo" } });
      const pedido = `srv_${m.params.threadId}`;
      const terminar = (decisao) => {
        enviar({ method: "item/completed", params: { ...base, item: { type: "agentMessage", id: "a1", text: `Feito (${decisao}). Pedido: ${m.params.input[0].text.slice(0, 20)}`, phase: "final_answer" } } });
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
