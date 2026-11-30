/**
 * Cliente MCP (etapa 8, arquitetura §8: "MCP é um mecanismo de interoperabilidade"): o hub se
 * conecta a outros servidores MCP que a pessoa cadastrar (um comando, ou um endereço) e oferece
 * as ferramentas deles aos agentes, como `mcp__<servidor>__<ferramenta>`.
 *
 * Ferramenta de outro servidor tem efeito desconhecido: cada uso pergunta, a não ser que a
 * pessoa marque o servidor como confiável. O servidor MCP do próprio hub (D06) continua.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Ferramenta } from "@hubagentes/nucleo";
import { z } from "zod";
import { lerConfig, mudarConfig } from "./integracoes";

export interface ServidorMcp {
  nome: string;
  tipo: "stdio" | "http";
  /** stdio: o programa e os argumentos. */
  comando?: string | undefined;
  args?: string[] | undefined;
  /** http: o endereço do servidor. */
  url?: string | undefined;
  /** Confiável: as ferramentas rodam sem perguntar. */
  confiavel: boolean;
}

export interface FerramentaMcp {
  servidor: ServidorMcp;
  nomeOriginal: string;
  ferramenta: Ferramenta;
}

const LIMITE_FERRAMENTAS = 20;

const idDaFerramenta = (servidor: string, ferramenta: string) =>
  `mcp__${servidor}__${ferramenta}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);

export interface ClientesMcp {
  servidores(): ServidorMcp[];
  adicionar(s: ServidorMcp): Promise<number>;
  remover(nome: string): Promise<void>;
  ferramentas(): Promise<FerramentaMcp[]>;
  chamar(id: string, argumentos: Record<string, unknown>): Promise<string>;
  fechar(): Promise<void>;
}

export function criarClientesMcp(pasta: string): ClientesMcp {
  const conectados = new Map<string, Promise<{ cliente: Client; lista: { name: string; description?: string; inputSchema?: unknown }[] }>>();

  const servidores = () => lerConfig<{ mcp?: ServidorMcp[] }>(pasta).mcp ?? [];

  const conectar = (s: ServidorMcp) => {
    const existente = conectados.get(s.nome);
    if (existente) return existente;
    const promessa = (async () => {
      const cliente = new Client({ name: "hubagentes", version: "0.1.0" });
      const transporte =
        s.tipo === "stdio"
          ? new StdioClientTransport({ command: s.comando ?? "", args: s.args ?? [], stderr: "ignore" })
          : new StreamableHTTPClientTransport(new URL(s.url ?? ""));
      await cliente.connect(transporte);
      const { tools } = await cliente.listTools();
      return { cliente, lista: tools };
    })();
    promessa.catch(() => conectados.delete(s.nome));
    conectados.set(s.nome, promessa);
    return promessa;
  };

  const desconectar = async (nome: string) => {
    const c = conectados.get(nome);
    conectados.delete(nome);
    await c?.then((x) => x.cliente.close()).catch(() => undefined);
  };

  return {
    servidores,

    async adicionar(s) {
      if (!/^[a-z0-9_-]{1,24}$/.test(s.nome)) throw new Error("Use um nome curto, só com letras minúsculas, números, - ou _.");
      if (s.tipo === "stdio" && !s.comando?.trim()) throw new Error("Diga o comando que inicia o servidor.");
      if (s.tipo === "http" && !/^https?:\/\//.test(s.url ?? "")) throw new Error("Diga o endereço do servidor (http ou https).");
      await desconectar(s.nome);
      const { lista } = await conectar(s).catch((erro: unknown) => {
        throw new Error(`Não deu para conectar ao servidor MCP: ${erro instanceof Error ? erro.message : String(erro)}`);
      });
      mudarConfig(pasta, { mcp: [...servidores().filter((x) => x.nome !== s.nome), s] });
      return lista.length;
    },

    async remover(nome) {
      await desconectar(nome);
      mudarConfig(pasta, { mcp: servidores().filter((x) => x.nome !== nome) });
    },

    async ferramentas() {
      const todas: FerramentaMcp[] = [];
      for (const s of servidores()) {
        try {
          const { lista } = await conectar(s);
          for (const t of lista) {
            const esquema = (t.inputSchema && typeof t.inputSchema === "object" ? t.inputSchema : { type: "object", properties: {} }) as Record<string, unknown>;
            const { $schema: _s, ...limpo } = esquema;
            todas.push({
              servidor: s,
              nomeOriginal: t.name,
              ferramenta: {
                id: idDaFerramenta(s.nome, t.name),
                nome: `${t.name} (${s.nome})`,
                descricao: `[servidor MCP ${s.nome}] ${t.description ?? t.name}`.slice(0, 1000),
                acesso: "externo",
                entrada: z.record(z.string(), z.unknown()),
                esquema: limpo,
              },
            });
          }
        } catch {
          // servidor fora do ar: segue sem as ferramentas dele
        }
      }
      return todas.slice(0, LIMITE_FERRAMENTAS);
    },

    async chamar(id, argumentos) {
      const alvo = (await this.ferramentas()).find((f) => f.ferramenta.id === id);
      if (!alvo) throw new Error(`A ferramenta ${id} não está disponível agora.`);
      const { cliente } = await conectar(alvo.servidor);
      const r = (await cliente.callTool({ name: alvo.nomeOriginal, arguments: argumentos })) as {
        content?: { type: string; text?: string }[];
        isError?: boolean;
      };
      const texto = (r.content ?? []).map((c) => (c.type === "text" ? (c.text ?? "") : `[${c.type}]`)).join("\n").trim();
      if (r.isError) throw new Error(texto || "a ferramenta falhou");
      return texto || "(sem resposta)";
    },

    async fechar() {
      await Promise.all([...conectados.keys()].map(desconectar));
    },
  };
}
