// Servidor MCP mínimo para testar o cliente MCP do hub (etapa 8). Uma ferramenta: eco.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const servidor = new McpServer({ name: "teste", version: "1.0.0" });
servidor.registerTool("eco", { description: "Devolve o texto recebido.", inputSchema: { texto: z.string() } }, ({ texto }) => ({
  content: [{ type: "text", text: `eco: ${texto}` }],
}));
await servidor.connect(new StdioServerTransport());
