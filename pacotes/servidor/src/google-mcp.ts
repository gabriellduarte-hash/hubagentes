/**
 * Google pelos servidores MCP oficiais do Workspace (D63, D64), com o cliente OAuth da própria
 * pessoa ("modo pessoal", tipo Desktop app):
 *
 * - **o login:** o hub abre o login do Google com o cliente da pessoa (PKCE, retorno em
 *   127.0.0.1) e guarda o refresh token no cofre. O Google não pede verificação: o cliente é da
 *   pessoa, para a conta dela (testado na D63 com uma conta @gmail.com);
 * - **as ferramentas:** uma seleção do Gmail, da Agenda e do Drive (o `tools/list` de cada
 *   servidor), com a categoria pelas anotações do Google;
 * - **a aprovação do Google:** no endereço `/mcp/v1`, o Google pode responder "input_required"
 *   com um formulário (permitir uma vez, permitir sempre, negar). O hub mostra isso na caixa de
 *   aprovação dele e devolve a escolha, repetindo a chamada com `requestState` e
 *   `inputResponses` (o protocolo do guia de elicitation do Google).
 *
 * O que as regras de proteção de dados do Google filtram (`omittedContent`) não volta com
 * aprovação nenhuma: a ferramenta diz isso ao agente, para ele avisar a pessoa.
 */
import { type Ferramenta, servicosGoogleDoCargo } from "@hubagentes/nucleo";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import type { Cofre } from "./cofre";
import { type ClienteGoogle, comecarLogin, type LoginPendente, revogarGoogle, terminarLogin, tokenDeAcesso } from "./google";
import { lerConfig, mudarConfig } from "./integracoes";
import { ErroDeEnvioIncerto } from "./envios";


type Buscar = typeof fetch;

export const SERVICOS_GOOGLE = {
  gmail: { nome: "Gmail", url: "https://gmailmcp.googleapis.com/mcp/v1" },
  agenda: { nome: "Agenda", url: "https://calendarmcp.googleapis.com/mcp/v1" },
  drive: { nome: "Drive", url: "https://drivemcp.googleapis.com/mcp/v1" },
} as const;
export type ServicoGoogle = keyof typeof SERVICOS_GOOGLE;

/** O que o hub pede no login (D63: o teste confirmou as restritas no modo pessoal). */
export const ESCOPOS_GOOGLE_MCP = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/drive.file",
] as const;

/** O link da configuração rápida do Google (modo pessoal, cliente Desktop, para agente de IA). */
export const CONFIGURACAO_RAPIDA = "https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=desktop&isAgent=true";

/**
 * As ferramentas que o hub oferece (uma seleção: todas as 57 ocupariam o contexto de uma IA
 * pequena). As que enviam (send_message, reply) passam pela aprovação do hub e do Google.
 */
const SELECAO: Record<ServicoGoogle, readonly string[]> = {
  gmail: ["search_threads", "get_thread", "create_draft", "send_message", "reply"],
  agenda: ["list_events", "search_events", "get_event", "suggest_time", "create_event", "update_event"],
  drive: ["search_files", "list_recent_files", "read_file_content", "get_file_metadata", "create_file"],
};

/** As que mandam algo para outras pessoas: o hub pergunta antes, como no enviar_email. */
const ENVIAM = new Set(["send_message", "reply", "forward"]);

export type CategoriaGoogle = "leitura" | "escrita" | "envio" | "destrutiva";

export interface FerramentaGoogle extends Ferramenta {
  servico: ServicoGoogle;
  nomeOriginal: string;
  categoria: CategoriaGoogle;
}

export interface ContaGoogleMcp {
  email: string;
  cliente_id: string;
  desde: string;
  escopos: string[];
}

/** Um pedido de aprovação do Google (o formulário de elicitation), já em palavras. */
export interface AprovacaoDoGoogle {
  mensagem: string;
  /** As escolhas que o Google ofereceu (ALLOW_ONCE, ALLOW_TOOL_ALWAYS, DENY_ONCE...). */
  opcoes: { valor: string; rotulo: string }[];
}

/** A escolha da pessoa: o valor de uma das opções, ou undefined para recusar. */
export type ResponderAoGoogle = (pedido: AprovacaoDoGoogle) => Promise<string | undefined>;

const CAPACIDADES = { "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } } };
const QUALQUER = z.looseObject({});

const lesmaDaFerramenta = (servico: ServicoGoogle, nome: string) => `google__${servico}__${nome}`;

function categoriaDe(nome: string, anotacoes: Record<string, unknown> | undefined): CategoriaGoogle {
  if (ENVIAM.has(nome)) return "envio";
  if (anotacoes?.readOnlyHint === true) return "leitura";
  if (anotacoes?.destructiveHint === true) return "destrutiva";
  return "escrita";
}

/** O texto de um resultado de ferramenta MCP (o que veio como texto), com o aviso do que o Google omitiu. */
export function textoDoResultado(r: Record<string, unknown>): string {
  const partes = ((r.content as { type: string; text?: string }[] | undefined) ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "");
  let texto = partes.join("\n") || JSON.stringify(r.structuredContent ?? {});
  const omitido = /"omittedReasonCounts"\s*:\s*\[([^\]]*)\]/.exec(texto);
  if (omitido) {
    const contagens = [...omitido[1]!.matchAll(/"reason"\s*:\s*"(\w+)"[^}]*"omittedCount"\s*:\s*"?(\d+)/g)].map(([, motivo, n]) => `${n} por ${MOTIVOS[motivo!] ?? motivo}`);
    if (contagens.length) {
      texto += `\n\n[Aviso do hub: o Google não mostrou alguns itens (${contagens.join(", ")}). Eles não voltam com outra busca: diga isso à pessoa.]`;
    }
  }
  return texto.length > 40_000 ? `${texto.slice(0, 40_000)}\n[…o resto foi cortado]` : texto;
}

const MOTIVOS: Record<string, string> = {
  DATA_PROTECTION_POLICY: "regra de proteção de dados",
  SPAM: "spam",
  CONFIDENTIAL: "modo confidencial",
  ENCRYPTED: "criptografia",
  SUSPICIOUS_SENDER: "remetente suspeito",
  SUSPICIOUS_CONTENT: "conteúdo suspeito",
  PROMPT_INJECTION_SUSPECTED: "suspeita de instruções escondidas",
};

export interface OpcoesGoogleMcp {
  pasta: string;
  cofre: Cofre;
  buscar?: Buscar;
  /** Os endereços dos servidores (nos testes, um servidor de mentira). */
  enderecos?: Partial<Record<ServicoGoogle, string>>;
}

export function criarGoogleMcp(op: OpcoesGoogleMcp) {
  const buscar = op.buscar ?? fetch;
  const endereco = (s: ServicoGoogle) => op.enderecos?.[s] ?? SERVICOS_GOOGLE[s].url;
  let cache: FerramentaGoogle[] = [];
  const conexoes = new Map<ServicoGoogle, { token: string; cliente: Client }>();

  const config = () => lerConfig<{ google_mcp?: Partial<ContaGoogleMcp> & { cliente_id?: string } }>(op.pasta).google_mcp;
  const cliente = (): ClienteGoogle | undefined => {
    const id = config()?.cliente_id;
    return id ? { id, segredo: op.cofre.chave("google_mcp_segredo") } : undefined;
  };
  const credencial = () => {
    const refresh = op.cofre.chave("google_mcp");
    return refresh ? { refresh } : undefined;
  };

  function conta(): ContaGoogleMcp | undefined {
    const c = config();
    return c?.email && c.cliente_id && credencial() ? { email: c.email, cliente_id: c.cliente_id, desde: c.desde ?? "", escopos: c.escopos ?? [] } : undefined;
  }

  async function token(): Promise<string> {
    const cli = cliente();
    const cred = credencial();
    if (!cli || !cred) throw new Error("O Google não está conectado: conecte em Conexões › Google.");
    return tokenDeAcesso(cli, cred, buscar);
  }

  /** O cliente MCP de um serviço, com o token de agora (reconecta quando o token muda). */
  async function clienteMcp(servico: ServicoGoogle): Promise<Client> {
    const t = await token();
    const atual = conexoes.get(servico);
    if (atual?.token === t) return atual.cliente;
    if (atual) await atual.cliente.close().catch(() => undefined);
    const novo = new Client({ name: "hubagentes", version: "1" }, { capabilities: { elicitation: { form: {} } } });
    await novo.connect(new StreamableHTTPClientTransport(new URL(endereco(servico)), { requestInit: { headers: { Authorization: `Bearer ${t}` } } }));
    conexoes.set(servico, { token: t, cliente: novo });
    return novo;
  }

  async function fecharConexoes() {
    for (const { cliente: c } of conexoes.values()) await c.close().catch(() => undefined);
    conexoes.clear();
  }

  return {
    CONFIGURACAO_RAPIDA,
    conta,
    clienteConfigurado: () => !!cliente()?.id && !!op.cofre.chave("google_mcp_segredo"),

    /** O Client ID e o Client Secret do cliente Desktop da pessoa. */
    configurarCliente(id: string, segredo: string) {
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id.trim())) throw new Error("O Client ID termina em .apps.googleusercontent.com: copie de novo do Google Cloud.");
      if (!segredo.trim()) throw new Error("Cole também o Client Secret.");
      op.cofre.guardar("google_mcp_segredo", segredo.trim());
      mudarConfig(op.pasta, { google_mcp: { ...(config() ?? {}), cliente_id: id.trim() } });
    },

    comecarLogin(retorno: string): { url: string; pendente: LoginPendente } {
      const cli = cliente();
      if (!cli) throw new Error("Cole o Client ID e o Client Secret primeiro.");
      return comecarLogin(cli, retorno, ESCOPOS_GOOGLE_MCP);
    },

    async terminarLogin(pendente: LoginPendente, codigo: string): Promise<ContaGoogleMcp> {
      const cli = cliente();
      if (!cli) throw new Error("O cliente do Google sumiu da configuração: cole de novo.");
      const r = await terminarLogin(cli, pendente, codigo, buscar);
      op.cofre.guardar("google_mcp", r.refresh);
      const nova: ContaGoogleMcp = { email: r.email, cliente_id: cli.id, desde: new Date().toISOString(), escopos: r.escopos };
      mudarConfig(op.pasta, { google_mcp: nova });
      await fecharConexoes();
      return nova;
    },

    /** Revoga no Google e esquece tudo (o Client ID fica, para entrar de novo sem colar). */
    async desconectar() {
      const cred = credencial();
      if (cred) await revogarGoogle(cred, buscar).catch(() => undefined);
      op.cofre.apagar("google_mcp");
      const c = config();
      mudarConfig(op.pasta, { google_mcp: c?.cliente_id ? { cliente_id: c.cliente_id } : undefined });
      cache = [];
      await fecharConexoes();
    },

    /** Lê as ferramentas dos três servidores (a seleção do hub) e guarda para as etapas. */
    async atualizarFerramentas(): Promise<FerramentaGoogle[]> {
      const novas: FerramentaGoogle[] = [];
      for (const servico of Object.keys(SERVICOS_GOOGLE) as ServicoGoogle[]) {
        const c = await clienteMcp(servico);
        const { tools } = await c.listTools();
        for (const t of tools) {
          if (!SELECAO[servico].includes(t.name)) continue;
          novas.push({
            id: lesmaDaFerramenta(servico, t.name),
            nome: `${SERVICOS_GOOGLE[servico].nome}: ${t.title ?? t.name}`,
            descricao: `${SERVICOS_GOOGLE[servico].nome} da pessoa (pelo Google). ${(t.description ?? "").slice(0, 700)}`,
            acesso: categoriaDe(t.name, t.annotations as Record<string, unknown> | undefined) === "leitura" ? "ler" : ENVIAM.has(t.name) ? "externo" : "escrever",
            entrada: z.record(z.string(), z.unknown()),
            esquema: t.inputSchema as Record<string, unknown>,
            servico,
            nomeOriginal: t.name,
            categoria: categoriaDe(t.name, t.annotations as Record<string, unknown> | undefined),
          });
        }
      }
      cache = novas;
      return novas;
    },

    /** As ferramentas já lidas (sem rede: a etapa começa sem esperar o Google). */
    ferramentas: (): FerramentaGoogle[] => (conta() ? cache : []),

    ferramenta: (id: string) => cache.find((f) => f.id === id),

    /**
     * Chama uma ferramenta. Se o Google pedir aprovação (input_required), pergunta por `responder`
     * e repete a chamada com a escolha, até 3 vezes.
     */
    async chamar(id: string, argumentos: Record<string, unknown>, responder: ResponderAoGoogle): Promise<{ texto: string; erro: boolean }> {
      const f = cache.find((x) => x.id === id);
      if (!f) throw new Error(`A ferramenta ${id} do Google não está disponível agora.`);
      const c = await clienteMcp(f.servico);
      let params: Record<string, unknown> = { name: f.nomeOriginal, arguments: argumentos, _meta: CAPACIDADES };
      for (let vez = 0; vez < 3; vez++) {
        let r: Record<string, unknown>;
        try {
          r = (await c.request({ method: "tools/call", params } as never, QUALQUER)) as Record<string, unknown>;
        } catch (erro) {
          // Etapa 33: o pedido de envio já foi; sem resposta, não dá para saber se a mensagem saiu.
          if (f.categoria !== "envio") throw erro;
          const motivo = erro instanceof Error ? erro.message : String(erro);
          throw new ErroDeEnvioIncerto(`A conexão com o Google caiu no meio do envio: não dá para saber se saiu. (${motivo.slice(0, 200)})`);
        }
        if (r.resultType !== "input_required") return { texto: textoDoResultado(r), erro: r.isError === true };
        const pedidos = (r.inputRequests ?? {}) as Record<string, { params?: Record<string, unknown> } & Record<string, unknown>>;
        const [chave, pedido] = Object.entries(pedidos)[0] ?? [];
        if (!chave || !pedido) throw new Error("O Google pediu uma aprovação que o hub não entendeu.");
        const p = (pedido.params ?? pedido) as { message?: string; requestedSchema?: { properties?: Record<string, { enum?: string[]; enumNames?: string[] }> } };
        const campo = p.requestedSchema?.properties?.[chave] ?? Object.values(p.requestedSchema?.properties ?? {})[0];
        const opcoes = (campo?.enum ?? []).map((valor, i) => ({ valor, rotulo: campo?.enumNames?.[i] ?? valor }));
        const escolha = await responder({ mensagem: p.message ?? "O Google pede a sua aprovação.", opcoes });
        params = {
          name: f.nomeOriginal,
          arguments: argumentos,
          _meta: CAPACIDADES,
          requestState: r.requestState,
          inputResponses: { [chave]: escolha ? { action: "accept", content: { [chave]: escolha } } : { action: "decline" } },
        };
      }
      throw new Error("O Google pediu aprovação de novo depois da resposta: tente mais tarde.");
    },

    /** O teste de saúde: renova o acesso e conta as ferramentas de cada serviço. */
    async testar(): Promise<string> {
      const ferramentas = await this.atualizarFerramentas();
      const porServico = (Object.keys(SERVICOS_GOOGLE) as ServicoGoogle[]).map((s) => `${SERVICOS_GOOGLE[s].nome} (${ferramentas.filter((f) => f.servico === s).length})`);
      return `O Google respondeu: ${porServico.join(", ")}.`;
    },

    fechar: fecharConexoes,
  };
}

export type GoogleMcp = ReturnType<typeof criarGoogleMcp>;

/** D64: os serviços do Google que um cargo usa (a regra mora no núcleo, para a tela usar a mesma). */
export const servicosDoCargo: (cargo: { ferramentas: readonly string[] } | undefined) => ServicoGoogle[] = servicosGoogleDoCargo;
