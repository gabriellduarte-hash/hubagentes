// Aviso por webhook: integração de exemplo para o hubagentes (Etapa 13).
//
// Um servidor MCP por stdio, sem dependências e sem nada do hub: JSON-RPC 2.0, uma mensagem por
// linha. O hub roda este arquivo num processo separado, com o Node em modo de permissões (só lê
// a pasta do pacote, só escreve na pasta de dados dele), sem o ambiente do hub e com a rede
// limitada ao que o codigo.yaml declara. A credencial chega na variável que o codigo.yaml declara.
import { createInterface } from "node:readline";

const FERRAMENTAS = [
  {
    name: "enviar_aviso",
    description: "Manda uma mensagem curta para o canal do webhook.",
    inputSchema: {
      type: "object",
      properties: { texto: { type: "string", description: "A mensagem, até 2000 caracteres." } },
      required: ["texto"],
      additionalProperties: false,
    },
  },
  {
    name: "ver_webhook",
    description: "Diz para qual endereço os avisos vão (sem a parte secreta).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

const resultado = (texto, erro = false) => ({ content: [{ type: "text", text: texto }], ...(erro ? { isError: true } : {}) });

function webhook() {
  const bruto = process.env.AVISO_WEBHOOK_URL ?? "";
  if (!bruto) return { erro: "Falta o endereço do webhook: guarde a credencial na página Extensões do hub." };
  try {
    const url = new URL(bruto);
    // http só no próprio computador (para testar com um webhook local).
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) return { erro: "Use um endereço https." };
    return { url };
  } catch {
    return { erro: "O endereço do webhook não é válido." };
  }
}

async function chamar(nome, args) {
  const { url, erro } = webhook();
  if (erro) return resultado(erro, true);
  if (nome === "ver_webhook") return resultado(`Os avisos vão para ${url.protocol}//${url.host}.`);
  if (nome === "enviar_aviso") {
    const texto = typeof args?.texto === "string" ? args.texto.trim() : "";
    if (!texto) return resultado("Diga o texto do aviso.", true);
    if (texto.length > 2000) return resultado("O aviso passou de 2000 caracteres.", true);
    const resposta = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: texto }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resposta.ok) return resultado(`O webhook respondeu ${resposta.status}.`, true);
    return resultado(`Aviso enviado para ${url.host}.`);
  }
  return resultado(`Ferramenta desconhecida: ${nome}`, true);
}

const escrever = (mensagem) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...mensagem })}\n`);

createInterface({ input: process.stdin }).on("line", async (linha) => {
  let pedido;
  try {
    pedido = JSON.parse(linha);
  } catch {
    return;
  }
  const { id, method, params } = pedido;
  if (id === undefined) return; // notificações, como notifications/initialized
  try {
    if (method === "initialize") {
      return escrever({
        id,
        result: {
          protocolVersion: params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "aviso-webhook", version: "1.0.0" },
        },
      });
    }
    if (method === "ping") return escrever({ id, result: {} });
    if (method === "tools/list") return escrever({ id, result: { tools: FERRAMENTAS } });
    if (method === "tools/call") return escrever({ id, result: await chamar(params?.name, params?.arguments) });
    escrever({ id, error: { code: -32601, message: `Método desconhecido: ${method}` } });
  } catch (e) {
    escrever({ id, result: resultado(`Falhou: ${e?.cause?.message ?? e?.message ?? e}`, true) });
  }
});
