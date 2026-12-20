/**
 * Etapa 20 (D81): o login OAuth dos servidores MCP de fora por endereço, como o Notion e o Slack
 * oficiais. O fluxo é o do SDK oficial do MCP (`auth`):
 *
 * - descoberta pelo próprio servidor (RFC 9728 e RFC 8414);
 * - o cliente: registro dinâmico (RFC 7591, como no Notion: não há app para criar) ou o cliente
 *   da própria pessoa (o Client ID e, se preciso, o segredo de um app dela, como o Slack exige);
 * - PKCE (S256), `state` de uso único (10 minutos), `resource` (RFC 8707) e, na volta, o `iss`
 *   conferido com o emissor descoberto;
 * - a renovação do token antes de vencer, uma por vez por servidor (com rotação, cada renovação
 *   troca o refresh token, e reusar um antigo derruba o login).
 *
 * A volta do login vem para o próprio hub: http://localhost:<porta>/oauth/mcp ("localhost", que o
 * Slack aceita para apps com PKCE). Tokens e cliente ficam no cofre do sistema
 * (`mcp:<servidor>:acesso`, `:renovar`, `:cliente`), nunca na configuração nem na API. Nada aqui
 * abre o navegador: o painel abre a URL que `entrar` devolve.
 */
import { randomBytes } from "node:crypto";
import { NOME_DO_APP } from "@hubagentes/nucleo";
import { auth, type OAuthClientProvider, type OAuthDiscoveryState } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { Cofre, IdCofre } from "./cofre";

/** Os servidores oficiais que o painel liga com um clique (o Slack pede o app da pessoa). */
export const SERVIDORES_PRONTOS = {
  notion: { nome: "notion", titulo: "Notion", url: "https://mcp.notion.com/mcp", clienteProprio: false },
  slack: { nome: "slack", titulo: "Slack", url: "https://mcp.slack.com/mcp", clienteProprio: true },
} as const;

const VALIDADE_DO_LOGIN = 10 * 60_000;
/** Renova quando faltar menos que isto para vencer. */
const FOLGA = 2 * 60_000;

/** O token de acesso guardado (o refresh token fica numa entrada à parte do cofre). */
interface Acesso {
  access_token: string;
  token_type: string;
  expires_in?: number | undefined;
  scope?: string | undefined;
  issuer?: string | undefined;
  /** Quando o hub recebeu (ms), para saber quando vence. */
  obtido_em: number;
}

/** O cliente OAuth guardado: o registrado pelo hub, ou o da pessoa (`proprio`). */
interface Cliente {
  client_id?: string;
  client_secret?: string;
  issuer?: string;
  proprio?: boolean;
}

interface Login {
  nome: string;
  url: string;
  estado: string;
  verificador?: string;
  endereco?: string;
  criado: number;
}

export interface OAuthMcp {
  /** O endereço de volta do login (é o que se cadastra no app do Slack). */
  retorno(): string;
  /** O provedor OAuth do SDK para o transporte HTTP deste servidor. */
  provedor(nome: string): OAuthClientProvider;
  /** Há um login guardado (o token de acesso ou o de renovação). */
  temLogin(nome: string): boolean;
  /** O servidor usa o cliente da própria pessoa (e ele está guardado). */
  clienteGuardado(nome: string): boolean;
  /**
   * Guarda o cliente da pessoa (o Client ID e, se o app dela não usar PKCE, o segredo): trocar o
   * cliente apaga o login.
   */
  configurarCliente(nome: string, id: string, segredo?: string): void;
  /** Começa o login: a URL para a pessoa abrir. Sem URL, a renovação bastou. */
  entrar(nome: string, url: string): Promise<{ url?: string }>;
  /** A volta do login: troca o código pelo token. Devolve o nome do servidor. */
  voltar(estado: string, codigo: string, iss?: string | null): Promise<string>;
  /** Renova o token se estiver para vencer (uma renovação por vez por servidor). */
  garantir(nome: string, url: string): Promise<void>;
  /** Sai da conta: apaga os tokens (o cliente fica). */
  sair(nome: string): void;
  /** O servidor saiu do hub: apaga os tokens e o cliente. */
  esquecer(nome: string): void;
}

/** O login venceu ou foi revogado: a pessoa precisa entrar de novo. */
export class LoginMcpVencido extends Error {
  constructor(readonly servidor: string) {
    super(`O login do servidor MCP ${servidor} venceu ou foi revogado: entre de novo em Ferramentas › Servidores MCP de fora.`);
  }
}

const id = (nome: string, parte: "acesso" | "renovar" | "cliente") => `mcp:${nome}:${parte}` as IdCofre;

export function criarOAuthMcp(op: { cofre: Cofre; retorno: () => string }): OAuthMcp {
  const { cofre } = op;
  const provedores = new Map<string, OAuthClientProvider>();
  const descobertas = new Map<string, OAuthDiscoveryState>();
  /** Logins em andamento, pelo state. */
  const logins = new Map<string, Login>();
  /** O login que está sendo montado agora (só dentro de `entrar`) e o que está sendo trocado (`voltar`). */
  const montando = new Map<string, Login>();
  const trocando = new Map<string, Login>();
  /** Renovações em andamento: uma por servidor. */
  const travas = new Map<string, Promise<void>>();

  const lerJson = <T>(chave: IdCofre): T | undefined => {
    const bruto = cofre.chave(chave);
    if (!bruto) return undefined;
    try {
      return JSON.parse(bruto) as T;
    } catch {
      return undefined;
    }
  };

  const sair = (nome: string) => {
    cofre.apagar(id(nome, "acesso"));
    cofre.apagar(id(nome, "renovar"));
  };

  function provedor(nome: string): OAuthClientProvider {
    const existente = provedores.get(nome);
    if (existente) return existente;
    const p: OAuthClientProvider = {
      get redirectUrl() {
        return op.retorno();
      },
      get clientMetadata(): OAuthClientMetadata {
        // Só vale no registro automático (o hub é um cliente público, com PKCE).
        return {
          client_name: "hubagentes",
          redirect_uris: [op.retorno()],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        };
      },
      state() {
        const estado = randomBytes(24).toString("base64url");
        const login = montando.get(nome);
        if (login) login.estado = estado;
        return estado;
      },
      clientInformation: () => lerJson<OAuthClientInformationMixed>(id(nome, "cliente")),
      saveClientInformation(info) {
        cofre.guardar(id(nome, "cliente"), JSON.stringify(info));
      },
      tokens(): OAuthTokens | undefined {
        const acesso = lerJson<Acesso>(id(nome, "acesso"));
        const renovar = cofre.chave(id(nome, "renovar"));
        if (!acesso && !renovar) return undefined;
        // O SDK confere o emissor dos tokens; sem o do acesso, vale o do cliente (o mesmo servidor).
        const emissor = acesso?.issuer ?? lerJson<Cliente>(id(nome, "cliente"))?.issuer;
        return {
          access_token: acesso?.access_token ?? "",
          token_type: acesso?.token_type ?? "Bearer",
          ...(acesso?.expires_in !== undefined ? { expires_in: acesso.expires_in } : {}),
          ...(acesso?.scope ? { scope: acesso.scope } : {}),
          ...(renovar ? { refresh_token: renovar } : {}),
          ...(emissor ? { issuer: emissor } : {}),
        } as OAuthTokens;
      },
      saveTokens(t) {
        const comEmissor = t as OAuthTokens & { issuer?: string };
        const acesso: Acesso = {
          access_token: t.access_token,
          token_type: t.token_type,
          expires_in: t.expires_in,
          scope: t.scope,
          issuer: comEmissor.issuer,
          obtido_em: Date.now(),
        };
        cofre.guardar(id(nome, "acesso"), JSON.stringify(acesso));
        if (t.refresh_token) cofre.guardar(id(nome, "renovar"), t.refresh_token);
      },
      redirectToAuthorization(endereco) {
        const login = montando.get(nome);
        if (login) {
          login.endereco = endereco.toString();
          return;
        }
        // Fora de um "Entrar" (numa etapa, a renovação falhou): o login não vale mais. Nada abre
        // o navegador sozinho; a pessoa entra de novo pelo painel.
        sair(nome);
      },
      saveCodeVerifier(verificador) {
        const login = montando.get(nome);
        if (login) login.verificador = verificador;
      },
      codeVerifier() {
        const login = trocando.get(nome);
        if (!login?.verificador) throw new Error("Este login não vale mais: clique em Entrar de novo.");
        return login.verificador;
      },
      invalidateCredentials(escopo) {
        if (escopo === "all" || escopo === "tokens") sair(nome);
        // O cliente da própria pessoa (Client ID e segredo do app dela) não some sozinho: se o
        // serviço recusar, a pessoa confere no app; o registrado pelo hub, sim, se registra de novo.
        if ((escopo === "all" || escopo === "client") && !lerJson<Cliente>(id(nome, "cliente"))?.proprio) cofre.apagar(id(nome, "cliente"));
        if (escopo === "all" || escopo === "discovery") descobertas.delete(nome);
      },
      saveDiscoveryState(estado) {
        descobertas.set(nome, estado);
      },
      discoveryState: () => descobertas.get(nome),
    };
    provedores.set(nome, p);
    return p;
  }

  const vence = (nome: string) => {
    const a = lerJson<Acesso>(id(nome, "acesso"));
    if (!a?.access_token) return 0;
    return a.expires_in ? a.obtido_em + a.expires_in * 1000 : Number.POSITIVE_INFINITY;
  };

  return {
    retorno: op.retorno,
    provedor,

    temLogin: (nome) => !!cofre.chave(id(nome, "acesso")) || !!cofre.chave(id(nome, "renovar")),

    clienteGuardado: (nome) => !!lerJson<Cliente>(id(nome, "cliente"))?.proprio,

    configurarCliente(nome, clienteId, segredo) {
      const limpo = clienteId.trim();
      if (!/^[\w.-]{4,200}$/.test(limpo)) throw new Error("O Client ID não parece certo: copie da página Basic Information do seu app.");
      const s = segredo?.trim();
      if (s && (s.length > 300 || /\s/.test(s))) throw new Error("O Client Secret não parece certo: copie de novo, sem espaços.");
      sair(nome);
      cofre.guardar(id(nome, "cliente"), JSON.stringify({ client_id: limpo, ...(s ? { client_secret: s } : {}), proprio: true }));
    },

    async entrar(nome, url) {
      const agora = Date.now();
      for (const [chave, l] of logins) if (agora - l.criado > VALIDADE_DO_LOGIN) logins.delete(chave);
      // "Entrar" é sempre um login novo (outra conta, outras permissões): os tokens saem antes.
      sair(nome);
      const login: Login = { nome, url, estado: "", criado: agora };
      montando.set(nome, login);
      try {
        const r = await auth(provedor(nome), { serverUrl: url });
        if (r === "AUTHORIZED") return {};
      } finally {
        montando.delete(nome);
      }
      if (!login.endereco || !login.estado) throw new Error(`O servidor ${nome} não devolveu um endereço de login.`);
      logins.set(login.estado, login);
      return { url: login.endereco };
    },

    async voltar(estado, codigo, iss) {
      const login = logins.get(estado);
      logins.delete(estado);
      if (!login || Date.now() - login.criado > VALIDADE_DO_LOGIN) throw new Error(`Este login não vale mais: volte ao ${NOME_DO_APP} e clique em Entrar de novo.`);
      if (!codigo) throw new Error("O serviço não mandou o código do login.");
      // RFC 9207: a volta diz quem emitiu; tem de ser o servidor de autorização que o hub descobriu.
      const emissor = descobertas.get(login.nome)?.authorizationServerMetadata?.issuer;
      if (iss && emissor && iss !== emissor) throw new Error("A volta do login veio de outro servidor de autorização; por segurança, o hub não aceitou.");
      trocando.set(login.nome, login);
      try {
        const r = await auth(provedor(login.nome), { serverUrl: login.url, authorizationCode: codigo });
        if (r !== "AUTHORIZED") throw new Error("O serviço não liberou o acesso.");
      } finally {
        trocando.delete(login.nome);
      }
      return login.nome;
    },

    async garantir(nome, url) {
      if (!cofre.chave(id(nome, "renovar")) || vence(nome) - FOLGA > Date.now()) return;
      const andando = travas.get(nome);
      if (andando) return andando;
      const trava = (async () => {
        try {
          const r = await auth(provedor(nome), { serverUrl: url });
          if (r !== "AUTHORIZED") throw new LoginMcpVencido(nome);
        } catch (erro) {
          // Refresh token recusado (invalid_grant): o login acabou; a pessoa entra de novo.
          sair(nome);
          throw erro instanceof LoginMcpVencido ? erro : new LoginMcpVencido(nome);
        } finally {
          travas.delete(nome);
        }
      })();
      travas.set(nome, trava);
      return trava;
    },

    sair,

    esquecer(nome) {
      sair(nome);
      cofre.apagar(id(nome, "cliente"));
      provedores.delete(nome);
      descobertas.delete(nome);
    },
  };
}
