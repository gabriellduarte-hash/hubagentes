/**
 * Tool Gateway (D39): as ferramentas do hub para motores que trazem o próprio laço de agente
 * (o Claude Code; o Codex quando a configuração por conversa for confirmada).
 *
 * Cada etapa abre um endereço MCP só dela, `/mcp/etapa/<token>`, com as ferramentas do agente
 * daquela etapa. Quem chama passa pela mesma função `executar` das outras IAs: as mesmas
 * permissões (a caixa do hub pergunta à pessoa), o mesmo registro na conversa, os mesmos limites.
 * O token é aleatório e o endereço some quando a etapa termina. O motor nunca recebe as
 * ferramentas próprias dele (terminal, editar arquivos): só as do hub.
 *
 * MCP sem sessão (Streamable HTTP, um servidor por pedido), como na documentação do SDK.
 */
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { type Ferramenta, paraOModelo } from "@hubagentes/nucleo";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

export const PREFIXO_DO_GATEWAY = "/mcp/etapa/";
/** O nome do servidor MCP no motor: as ferramentas chegam como mcp__hubagentes__<id>. */
export const NOME_NO_MOTOR = "hubagentes";

interface Aberta {
  ferramentas: readonly Ferramenta[];
  executar: (id: string, argumentos: Record<string, unknown>) => Promise<string>;
}

export interface Gateway {
  /** Abre o endereço da etapa. `fechar` tira do ar (chame quando a etapa terminar). */
  abrir(ferramentas: readonly Ferramenta[], executar: Aberta["executar"]): { url: string; fechar: () => void };
  /** Trata um pedido HTTP em `/mcp/etapa/<token>`. */
  tratar(req: IncomingMessage, res: ServerResponse, corpo?: unknown): Promise<void>;
  /** Quantos endereços estão abertos (testes e diagnóstico). */
  abertos(): number;
}

/** `base`: o endereço do hub ("http://127.0.0.1:4321"), lido na hora (a porta pode mudar). */
export function criarGateway(base: () => string): Gateway {
  const etapas = new Map<string, Aberta>();

  function servidorDa(aberta: Aberta): Server {
    const servidor = new Server({ name: NOME_NO_MOTOR, version: "0.1.0" }, { capabilities: { tools: {} } });
    servidor.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: aberta.ferramentas.map((f) => {
        const { name, description, parameters } = paraOModelo(f).function;
        return { name, description, inputSchema: parameters as { type: "object"; properties?: Record<string, unknown> } };
      }),
    }));
    servidor.setRequestHandler(CallToolRequestSchema, async (pedido) => {
      const ferramenta = aberta.ferramentas.find((f) => f.id === pedido.params.name);
      if (!ferramenta) return { content: [{ type: "text", text: `A ferramenta "${pedido.params.name}" não existe nesta etapa.` }], isError: true };
      const valido = ferramenta.entrada.safeParse(pedido.params.arguments ?? {});
      if (!valido.success) {
        const problema = valido.error.issues.map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`).join("; ");
        return { content: [{ type: "text", text: `Erro: ${problema}.` }], isError: true };
      }
      try {
        const texto = await aberta.executar(ferramenta.id, valido.data as Record<string, unknown>);
        return { content: [{ type: "text", text: texto }] };
      } catch (erro) {
        return { content: [{ type: "text", text: `Erro: ${erro instanceof Error ? erro.message : String(erro)}` }], isError: true };
      }
    });
    return servidor;
  }

  return {
    abrir(ferramentas, executar) {
      const token = randomBytes(24).toString("hex");
      etapas.set(token, { ferramentas, executar });
      return { url: `${base()}${PREFIXO_DO_GATEWAY}${token}`, fechar: () => etapas.delete(token) };
    },

    async tratar(req, res, corpo) {
      const { pathname } = new URL(req.url ?? "/", "http://localhost");
      const aberta = etapas.get(pathname.slice(PREFIXO_DO_GATEWAY.length));
      if (!aberta) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: "Esta etapa não está mais aberta." }, id: null }));
        return;
      }
      if (req.method !== "POST") {
        res.writeHead(405, { "Content-Type": "application/json", Allow: "POST" });
        res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Use POST (MCP sem sessão)." }, id: null }));
        return;
      }
      const servidor = servidorDa(aberta);
      const transporte = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => {
        void transporte.close();
        void servidor.close();
      });
      await servidor.connect(transporte);
      await transporte.handleRequest(req, res, corpo);
    },

    abertos: () => etapas.size,
  };
}
