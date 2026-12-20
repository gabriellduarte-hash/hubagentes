/**
 * Tool Gateway (D39): as ferramentas do hub para motores que trazem o próprio laço de agente
 * (o Claude Code; o Codex quando a configuração por conversa for confirmada).
 *
 * Cada etapa abre um endereço MCP só dela, `/mcp/etapa/<token>`, com as ferramentas do agente
 * daquela etapa. Quem chama passa pela mesma função `executar` das outras IAs: as mesmas
 * permissões (a caixa do hub pergunta à pessoa), o mesmo registro na conversa, os mesmos limites.
 * O token é aleatório e o endereço some quando a etapa termina.
 *
 * Etapa 34: quando o motor usa as ferramentas próprias (o Claude Code editando e rodando comandos),
 * o mesmo endereço tem a ferramenta `permissao`: o Claude Code manda cada pedido de permissão para
 * ela (`--permission-prompt-tool`), e o hub responde com a decisão dele, em JSON num bloco de texto:
 * `{"behavior":"allow","updatedInput":{...}}` ou `{"behavior":"deny","message":"..."}`.
 *
 * MCP sem sessão (Streamable HTTP, um servidor por pedido), como na documentação do SDK.
 */
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { type Ferramenta, NOME_DO_APP, paraOModelo } from "@hubagentes/nucleo";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

export const PREFIXO_DO_GATEWAY = "/mcp/etapa/";
/** O nome do servidor MCP no motor: as ferramentas chegam como mcp__hubagentes__<id>. */
export const NOME_NO_MOTOR = "hubagentes";

/** O nome da ferramenta de permissão no gateway (no motor: mcp__hubagentes__permissao). */
export const PERMISSAO_NO_GATEWAY = "permissao";

/** Um pedido de permissão do motor: a ferramenta dele e o que ela recebe. */
export interface PedidoDoMotor {
  ferramenta: string;
  entrada: Record<string, unknown>;
}

/** A decisão do hub: pode (com a entrada, que o hub não muda) ou não, com o motivo para a IA. */
export type DecisaoDoHub = { ok: true } | { ok: false; motivo: string };

interface Aberta {
  ferramentas: readonly Ferramenta[];
  executar: (id: string, argumentos: Record<string, unknown>) => Promise<string>;
  permissao?: ((pedido: PedidoDoMotor) => Promise<DecisaoDoHub>) | undefined;
}

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export interface Gateway {
  /** Abre o endereço da etapa. `fechar` tira do ar (chame quando a etapa terminar). */
  abrir(ferramentas: readonly Ferramenta[], executar: Aberta["executar"], permissao?: Aberta["permissao"]): { url: string; fechar: () => void };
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
      tools: [
        ...aberta.ferramentas.map((f) => {
          const { name, description, parameters } = paraOModelo(f).function;
          return { name, description, inputSchema: parameters as { type: "object"; properties?: Record<string, unknown> } };
        }),
        ...(aberta.permissao
          ? [
              {
                name: PERMISSAO_NO_GATEWAY,
                description: `Uso interno do ${NOME_DO_APP}: os pedidos de permissão chegam por aqui. Não chame esta ferramenta.`,
                inputSchema: { type: "object" as const, properties: { tool_name: { type: "string" }, input: { type: "object" } }, additionalProperties: true },
              },
            ]
          : []),
      ],
    }));
    servidor.setRequestHandler(CallToolRequestSchema, async (pedido) => {
      if (pedido.params.name === PERMISSAO_NO_GATEWAY && aberta.permissao) {
        const args = objeto(pedido.params.arguments);
        const ferramenta = String(args.tool_name ?? args.toolName ?? "");
        const entrada = objeto(args.input ?? args.tool_input);
        let decisao: DecisaoDoHub;
        try {
          decisao = ferramenta ? await aberta.permissao({ ferramenta, entrada }) : { ok: false, motivo: "Pedido de permissão sem a ferramenta." };
        } catch (erro) {
          decisao = { ok: false, motivo: erro instanceof Error ? erro.message : String(erro) };
        }
        // Um bloco de texto só, com o JSON (o formato que o Claude Code espera).
        const resposta = decisao.ok ? { behavior: "allow", updatedInput: entrada } : { behavior: "deny", message: decisao.motivo };
        return { content: [{ type: "text", text: JSON.stringify(resposta) }] };
      }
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
    abrir(ferramentas, executar, permissao) {
      const token = randomBytes(24).toString("hex");
      etapas.set(token, { ferramentas, executar, permissao });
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
