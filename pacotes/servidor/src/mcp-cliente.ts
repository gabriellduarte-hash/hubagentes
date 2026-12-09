/**
 * Cliente MCP (etapa 8, arquitetura §8: "MCP é um mecanismo de interoperabilidade"): o hub se
 * conecta a outros servidores MCP que a pessoa cadastrar (um comando, ou um endereço) e oferece
 * as ferramentas deles aos agentes, como `mcp__<servidor>__<ferramenta>`.
 *
 * Ferramenta de outro servidor tem efeito desconhecido: cada uso pergunta, a não ser que a
 * pessoa marque o servidor como confiável. O servidor MCP do próprio hub (D06) continua.
 *
 * Etapa 20 (D81): servidor por endereço que pede login (401, como o Notion e o Slack oficiais)
 * fica marcado `oauth` e só conecta depois do "Entrar" (mcp-oauth.ts); antes de cada uso, o token
 * é renovado se estiver para vencer.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport, StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import type { Ferramenta } from "@hubagentes/nucleo";
import { z } from "zod";
import { lerConfig, mudarConfig } from "./integracoes";
import { LoginMcpVencido, type OAuthMcp } from "./mcp-oauth";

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
  /** http: o servidor pede login OAuth (D81); os tokens ficam no cofre, nunca aqui. */
  oauth?: boolean | undefined;
}

export interface FerramentaMcp {
  servidor: ServidorMcp;
  nomeOriginal: string;
  ferramenta: Ferramenta;
}

/** Por servidor e no total (o Notion oficial, sozinho, tem perto de 15). */
const LIMITE_POR_SERVIDOR = 30;
const LIMITE_FERRAMENTAS = 60;

const idDaFerramenta = (servidor: string, ferramenta: string) =>
  `mcp__${servidor}__${ferramenta}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);

export interface ClientesMcp {
  servidores(): ServidorMcp[];
  adicionar(s: ServidorMcp): Promise<number>;
  remover(nome: string): Promise<void>;
  ferramentas(): Promise<FerramentaMcp[]>;
  chamar(id: string, argumentos: Record<string, unknown>): Promise<string>;
  fechar(): Promise<void>;
  /** D81: o servidor pede login e ainda não há um. */
  precisaEntrar(nome: string): boolean;
  /** D81: começa o login; devolve a URL para a pessoa abrir (ou, sem URL, já conectou). */
  entrar(nome: string): Promise<{ url?: string; ferramentas?: number }>;
  /** D81: o login voltou; conecta de novo e conta as ferramentas. */
  depoisDoLogin(nome: string): Promise<number>;
  /** D81: sai da conta do servidor (o servidor continua cadastrado). */
  sair(nome: string): Promise<void>;
}

/** O servidor respondeu "precisa de login" (401). */
const pedeLogin = (erro: unknown) =>
  erro instanceof UnauthorizedError || erro instanceof LoginMcpVencido || (erro instanceof StreamableHTTPError && erro.code === 401);

export function criarClientesMcp(pasta: string, op: { oauth?: OAuthMcp | undefined } = {}): ClientesMcp {
  const { oauth } = op;
  const conectados = new Map<string, Promise<{ cliente: Client; lista: { name: string; description?: string; inputSchema?: unknown }[] }>>();

  const servidores = () => lerConfig<{ mcp?: ServidorMcp[] }>(pasta).mcp ?? [];

  const comLogin = (s: ServidorMcp) => s.tipo === "http" && !!s.oauth && !!oauth;
  const precisaEntrar = (s: ServidorMcp) => comLogin(s) && !oauth?.temLogin(s.nome);

  const conectar = (s: ServidorMcp) => {
    const existente = conectados.get(s.nome);
    if (existente) return existente;
    const promessa = (async () => {
      if (precisaEntrar(s)) throw new LoginMcpVencido(s.nome);
      // Renova antes de conectar, se o token estiver para vencer (uma renovação por vez).
      if (comLogin(s)) await oauth?.garantir(s.nome, s.url ?? "");
      const cliente = new Client({ name: "hubagentes", version: "0.1.0" });
      const transporte =
        s.tipo === "stdio"
          ? new StdioClientTransport({ command: s.comando ?? "", args: s.args ?? [], stderr: "ignore" })
          : new StreamableHTTPClientTransport(new URL(s.url ?? ""), comLogin(s) && oauth ? { authProvider: oauth.provedor(s.nome) } : undefined);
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
      const antes = servidores().find((x) => x.nome === s.nome);
      // Outro endereço com o mesmo nome: o login de antes não vale para ele.
      if (antes && antes.url !== s.url) oauth?.esquecer(s.nome);
      const guardar = (x: ServidorMcp) => mudarConfig(pasta, { mcp: [...servidores().filter((y) => y.nome !== x.nome), x] });
      // Já se sabe que pede login e não há um: guarda e espera o "Entrar".
      if (precisaEntrar(s)) {
        guardar(s);
        return 0;
      }
      try {
        const { lista } = await conectar(s);
        guardar(s);
        return lista.length;
      } catch (erro) {
        if (s.tipo === "http" && oauth && pedeLogin(erro)) {
          await desconectar(s.nome);
          guardar({ ...s, oauth: true });
          return 0;
        }
        throw new Error(`Não deu para conectar ao servidor MCP: ${erro instanceof Error ? erro.message : String(erro)}`);
      }
    },

    async remover(nome) {
      await desconectar(nome);
      mudarConfig(pasta, { mcp: servidores().filter((x) => x.nome !== nome) });
      oauth?.esquecer(nome);
    },

    async ferramentas() {
      const todas: FerramentaMcp[] = [];
      for (const s of servidores()) {
        if (precisaEntrar(s)) continue;
        try {
          const { lista } = await conectar(s);
          for (const t of lista.slice(0, LIMITE_POR_SERVIDOR)) {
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
      if (!alvo) {
        const semLogin = servidores().find((s) => id.startsWith(idDaFerramenta(s.nome, "")) && precisaEntrar(s));
        if (semLogin) throw new LoginMcpVencido(semLogin.nome);
        throw new Error(`A ferramenta ${id} não está disponível agora.`);
      }
      const s = alvo.servidor;
      let r: { content?: { type: string; text?: string }[]; isError?: boolean };
      try {
        if (comLogin(s)) await oauth?.garantir(s.nome, s.url ?? "");
        const { cliente } = await conectar(s);
        r = (await cliente.callTool({ name: alvo.nomeOriginal, arguments: argumentos })) as typeof r;
      } catch (erro) {
        if (comLogin(s) && pedeLogin(erro)) {
          // O serviço recusou o token (revogado): a pessoa entra de novo pelo painel.
          await desconectar(s.nome);
          if (!(erro instanceof LoginMcpVencido)) oauth?.sair(s.nome);
          throw new LoginMcpVencido(s.nome);
        }
        throw erro;
      }
      const texto = (r.content ?? []).map((c) => (c.type === "text" ? (c.text ?? "") : `[${c.type}]`)).join("\n").trim();
      if (r.isError) throw new Error(texto || "a ferramenta falhou");
      return texto || "(sem resposta)";
    },

    async fechar() {
      await Promise.all([...conectados.keys()].map(desconectar));
    },

    precisaEntrar(nome) {
      const s = servidores().find((x) => x.nome === nome);
      return !!s && precisaEntrar(s);
    },

    async entrar(nome) {
      const s = servidores().find((x) => x.nome === nome);
      if (!s) throw new Error(`O servidor MCP ${nome} não está cadastrado.`);
      if (s.tipo !== "http" || !oauth) throw new Error(`O servidor ${nome} não usa login: ele roda no seu computador.`);
      await desconectar(nome);
      if (!s.oauth) mudarConfig(pasta, { mcp: servidores().map((x) => (x.nome === nome ? { ...x, oauth: true } : x)) });
      let r: { url?: string };
      try {
        r = await oauth.entrar(nome, s.url ?? "");
      } catch (erro) {
        const texto = erro instanceof Error ? erro.message : String(erro);
        if (/dynamic client registration/i.test(texto) && !oauth.clienteGuardado(nome)) {
          throw new Error(`O ${nome} não deixa o hub se registrar sozinho: crie um app no serviço e cole o Client ID e o Client Secret dele.`);
        }
        throw new Error(`Não deu para começar o login no ${nome}: ${texto}`);
      }
      if (r.url) return { url: r.url };
      return { ferramentas: await this.depoisDoLogin(nome) };
    },

    async depoisDoLogin(nome) {
      const s = servidores().find((x) => x.nome === nome);
      if (!s) return 0;
      await desconectar(nome);
      const { lista } = await conectar(s);
      return Math.min(lista.length, LIMITE_POR_SERVIDOR);
    },

    async sair(nome) {
      await desconectar(nome);
      oauth?.sair(nome);
    },
  };
}
