/**
 * Etapa 49 (D113): o ACP (Agent Client Protocol, agentclientprotocol.com), um conector genérico.
 * Um agente que fala ACP entra no hub pelo comando dele, sem um adaptador escrito à mão.
 *
 * - **Transporte (v1):** o hub abre o agente como processo e conversa por JSON-RPC 2.0 na entrada e
 *   na saída dele, uma mensagem por linha. O hub fala a versão 1 do protocolo.
 * - **A etapa:** `initialize`, `session/new` na pasta de trabalho do hub (ou `session/load`, para
 *   continuar a conversa de antes) e `session/prompt` com as instruções e o pedido. O texto, as
 *   ações e a lista de afazeres chegam em `session/update`.
 * - **As ferramentas do hub** vão pelo Tool Gateway (um servidor MCP por HTTP), quando o agente
 *   aceita servidores MCP por HTTP.
 * - **As permissões:** cada `session/request_permission` vira um pedido ao hub, decidido pelas
 *   mesmas regras das ferramentas próprias do Claude Code (o modo do serviço na tarefa, as pastas
 *   liberadas, os comandos que sempre perguntam). O hub não oferece ao agente os arquivos nem o
 *   terminal do próprio hub (`fs` e `terminal` desligados): o agente usa os dele e pede permissão.
 * - **O que o hub não controla:** o hub não tira ferramentas de um agente ACP. O que ele fizer sem
 *   pedir permissão fica registrado na conversa, marcado "sem pedir ao hub".
 * - **O login** é do próprio agente: o hub nunca vê a conta. Se ele pedir login, o hub diz para
 *   entrar pelo terminal dele (ou, num agente que o hub instala, pelo botão da página IAs).
 *   D133: o hub pode pedir ao agente que use o login que ele já guardou (`authenticate`, com um
 *   dos `authMethods` que ele ofereceu, como o `cached_token` do Grok Build).
 * - **O modelo:** o hub lê o modelo da sessão nas `configOptions` (categoria "model") que o agente
 *   devolve ao abrir, para mostrar o modelo de verdade e a lista para escolher.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { type Afazer, ErroMotor, NOME_DO_APP, VERSAO } from "@hubagentes/nucleo";
import type { DecisaoDoHub, PedidoDoMotor } from "./gateway";
import { comandoParaRodar, encerrarProcesso } from "./programas";

/** A versão do ACP que o hub fala. */
export const VERSAO_DO_ACP = 1;

/** Quanto o hub espera o agente responder ao `initialize` e ao `session/new`. */
const ESPERA_PARA_ABRIR = 60_000;

/**
 * O comando que a pessoa escreveu, em partes: `gemini --experimental-acp`, com aspas para os
 * caminhos com espaço, ou uma lista JSON (`["node", "agente.mjs"]`).
 */
export function comandoDoAcp(texto: string): string[] {
  const t = texto.trim();
  if (!t) return [];
  if (t.startsWith("[")) {
    try {
      const lista = JSON.parse(t) as unknown;
      if (Array.isArray(lista) && lista.every((x) => typeof x === "string")) return lista.filter((x) => x !== "");
    } catch {
      // não é JSON: segue como comando
    }
  }
  const partes: string[] = [];
  let atual = "";
  let aspas: string | undefined;
  let tem = false;
  for (const c of t) {
    if (aspas) {
      if (c === aspas) aspas = undefined;
      else atual += c;
      continue;
    }
    if (c === '"' || c === "'") {
      aspas = c;
      tem = true;
      continue;
    }
    if (/\s/.test(c)) {
      if (atual || tem) partes.push(atual);
      atual = "";
      tem = false;
      continue;
    }
    atual += c;
  }
  if (aspas) throw new ErroMotor("config", "O comando do agente tem aspas sem fechar.");
  if (atual || tem) partes.push(atual);
  return partes;
}

/** Um erro que o agente devolveu (JSON-RPC). */
class ErroDoAgente extends Error {
  constructor(
    readonly codigo: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

/** "Method not found", para o que o hub não oferece (fs, terminal...). */
const NAO_OFERECIDO = -32601;

interface Conexao {
  pedir<T>(metodo: string, params: unknown, ms?: number): Promise<T>;
  avisar(metodo: string, params: unknown): void;
  /** Fecha a entrada e encerra o processo. */
  fechar(): void;
  filho: ChildProcess;
}

/** Abre o agente e a conversa JSON-RPC com ele (uma mensagem por linha). */
function abrirConexao(
  comando: readonly string[],
  cwd: string,
  aoPedido: (metodo: string, params: Record<string, unknown>) => Promise<unknown>,
  aoAviso: (metodo: string, params: Record<string, unknown>) => void,
): Conexao {
  const [programa, ...antes] = comandoParaRodar(comando);
  if (!programa) throw new ErroMotor("config", "Falta o comando do agente ACP. Escreva na página IAs.");
  const filho = spawn(programa, antes, { cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let proximo = 0;
  let fim: Error | undefined;
  let erroTexto = "";
  const esperando = new Map<number, { ok: (v: unknown) => void; falha: (e: Error) => void; tempo?: NodeJS.Timeout }>();
  const escrever = (mensagem: unknown) => {
    if (fim || !filho.stdin?.writable) return;
    filho.stdin.write(`${JSON.stringify(mensagem)}\n`);
  };
  const terminar = (erro: Error) => {
    if (fim) return;
    fim = erro;
    for (const p of esperando.values()) {
      clearTimeout(p.tempo);
      p.falha(erro);
    }
    esperando.clear();
  };
  filho.on("error", (e: NodeJS.ErrnoException) =>
    terminar(
      e.code === "ENOENT"
        ? new ErroMotor("config", `O agente ACP não foi encontrado ("${comando[0]}"). Confira o comando na página IAs.`)
        : new ErroMotor("resposta", `O agente ACP não abriu: ${e.message}`),
    ),
  );
  filho.on("exit", (codigo) => {
    const disse = erroTexto.trim() ? ` Ele disse: ${erroTexto.trim().slice(-500)}` : "";
    terminar(new ErroMotor("resposta", `O agente ACP fechou${codigo !== null ? ` (código ${codigo})` : ""}.${disse}`));
  });
  filho.stderr?.on("data", (d: Buffer) => (erroTexto = `${erroTexto}${d.toString()}`.slice(-3000)));
  filho.stdin?.on("error", () => undefined);
  if (filho.stdout) {
    createInterface({ input: filho.stdout }).on("line", (linha) => {
      let m: { id?: number | string | null; method?: string; params?: unknown; result?: unknown; error?: { code?: number; message?: string } };
      try {
        m = JSON.parse(linha) as typeof m;
      } catch {
        return; // só mensagens ACP valem; o resto é ignorado
      }
      const params = (m.params && typeof m.params === "object" ? m.params : {}) as Record<string, unknown>;
      if (typeof m.method === "string" && m.id !== undefined && m.id !== null) {
        // Um pedido do agente para o hub (permissão, ou algo que o hub não oferece).
        const id = m.id;
        aoPedido(m.method, params).then(
          (result) => escrever({ jsonrpc: "2.0", id, result: result ?? null }),
          (erro: unknown) =>
            escrever({
              jsonrpc: "2.0",
              id,
              error: { code: erro instanceof ErroDoAgente ? erro.codigo : -32603, message: erro instanceof Error ? erro.message : String(erro) },
            }),
        );
      } else if (typeof m.method === "string") {
        aoAviso(m.method, params);
      } else if (typeof m.id === "number") {
        const p = esperando.get(m.id);
        if (!p) return;
        esperando.delete(m.id);
        clearTimeout(p.tempo);
        if (m.error) p.falha(new ErroDoAgente(m.error.code ?? -32603, m.error.message ?? "erro do agente"));
        else p.ok(m.result);
      }
    });
  }
  return {
    filho,
    pedir<T>(metodo: string, params: unknown, ms?: number) {
      if (fim) return Promise.reject(fim);
      const id = proximo++;
      return new Promise<T>((ok, falha) => {
        const tempo = ms ? setTimeout(() => {
          esperando.delete(id);
          falha(new ErroMotor("resposta", `O agente ACP não respondeu a ${metodo} em ${Math.round(ms / 1000)} s.`));
        }, ms) : undefined;
        esperando.set(id, { ok: ok as (v: unknown) => void, falha, tempo });
        escrever({ jsonrpc: "2.0", id, method: metodo, params });
      });
    },
    avisar(metodo, params) {
      escrever({ jsonrpc: "2.0", method: metodo, params });
    },
    fechar() {
      try {
        filho.stdin?.end();
      } catch {
        // já fechou
      }
      if (filho.exitCode === null) encerrarProcesso(filho);
    },
  };
}

/** O que o agente disse de si no `initialize`. */
interface Inicio {
  protocolVersion?: number;
  agentCapabilities?: { loadSession?: boolean; mcpCapabilities?: { http?: boolean } };
  agentInfo?: { name?: string; title?: string; version?: string };
  authMethods?: unknown[];
}

/** Abre o agente e confere a versão. */
async function iniciar(conexao: Conexao): Promise<Inicio> {
  const inicio = await conexao.pedir<Inicio>(
    "initialize",
    {
      protocolVersion: VERSAO_DO_ACP,
      // O hub não empresta os arquivos nem o terminal dele: o agente usa os próprios e pede permissão.
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: "hubagentes", title: NOME_DO_APP, version: VERSAO },
    },
    ESPERA_PARA_ABRIR,
  );
  if (inicio?.protocolVersion !== VERSAO_DO_ACP) {
    throw new ErroMotor("config", `O agente fala a versão ${inicio?.protocolVersion ?? "?"} do ACP; o hub fala a ${VERSAO_DO_ACP}. Procure uma versão do agente compatível com a 1.`);
  }
  return inicio;
}

/** O nome do agente, para a tela ("Gemini CLI 0.2"). */
const nomeDoAgente = (inicio: Inicio) => {
  const nome = inicio.agentInfo?.title ?? inicio.agentInfo?.name;
  return nome ? `${nome}${inicio.agentInfo?.version ? ` ${inicio.agentInfo.version}` : ""}` : "o agente ACP";
};

/** Como o agente entra na conta, para quem o hub conhece (D133). */
export interface LoginDoAgente {
  /** O `authMethods[].id` que o hub pede (`authenticate`), se o agente oferecer. */
  autenticar?: string | undefined;
  /** O que a pessoa faz quando o agente pede login ("Em IAs, no Grok Build, clique em…"). */
  comoEntrar?: string | undefined;
}

const ehPedidoDeLogin = (erro: unknown) => erro instanceof ErroDoAgente && (erro.codigo === -32000 || /auth|login|credential|token/i.test(erro.message));

/** Um pedido de login do agente vira a orientação para a pessoa entrar (pelo terminal dele, ou como o hub ensina). */
function erroDaSessao(erro: unknown, agente: string, login?: LoginDoAgente): Error {
  if (ehPedidoDeLogin(erro)) {
    const como = login?.comoEntrar ?? "Entre nele pelo terminal, como ele ensina,";
    return new ErroMotor("config", `${agente} pede login. ${como} e tente de novo: o hub nunca vê a sua conta.`);
  }
  return erro instanceof Error ? erro : new Error(String(erro));
}

/** Pede ao agente que use o login que ele guardou, quando ele oferece esse jeito. */
async function autenticar(conexao: Conexao, inicio: Inicio, agente: string, login?: LoginDoAgente): Promise<void> {
  const id = login?.autenticar;
  if (!id || !(inicio.authMethods ?? []).some((m) => objeto(m).id === id)) return;
  await conexao.pedir("authenticate", { methodId: id, _meta: { headless: true } }, ESPERA_PARA_ABRIR).catch((erro: unknown) => {
    // Qualquer recusa aqui é de login: o agente não tem a conta guardada.
    if (erro instanceof ErroDoAgente) throw erroDaSessao(new ErroDoAgente(-32000, erro.message), agente, login);
    throw erro;
  });
}

/** Um modelo que o agente oferece na sessão. */
export interface ModeloDoAgente {
  id: string;
  nome: string;
}

/**
 * O modelo da sessão e os que o agente oferece: das `configOptions` (a opção de categoria ou id
 * "model", com as opções soltas ou em grupos) ou do formato antigo (`models`).
 */
export function modeloDaSessao(resposta: unknown): { atual?: string; opcoes: ModeloDoAgente[] } | undefined {
  const r = objeto(resposta);
  const config = (Array.isArray(r.configOptions) ? r.configOptions : []).map(objeto).find((o) => o.category === "model" || o.id === "model");
  if (config) {
    const opcoes: ModeloDoAgente[] = [];
    const juntar = (lista: unknown) => {
      for (const item of (Array.isArray(lista) ? lista : []).map(objeto)) {
        if (Array.isArray(item.options)) juntar(item.options);
        else {
          const id = texto(item.value);
          if (id && !opcoes.some((o) => o.id === id)) opcoes.push({ id, nome: texto(item.name) ?? id });
        }
      }
    };
    juntar(config.options);
    const atual = texto(config.currentValue);
    return { ...(atual ? { atual } : {}), opcoes };
  }
  const antigo = objeto(r.models);
  if (Object.keys(antigo).length) {
    const opcoes = (Array.isArray(antigo.availableModels) ? antigo.availableModels : []).map(objeto).flatMap((m) => {
      const id = texto(m.modelId);
      return id ? [{ id, nome: texto(m.name) ?? id }] : [];
    });
    const atual = texto(antigo.currentModelId);
    return { ...(atual ? { atual } : {}), opcoes };
  }
  return undefined;
}

export interface TesteDoAcp {
  agente: string;
  /** O agente continua a conversa de uma etapa (`session/load`). */
  carregaSessao: boolean;
  /** As ferramentas do hub chegam a ele (MCP por HTTP). */
  ferramentasDoHub: boolean;
  /** O modelo da sessão nova (D133), quando o agente diz. */
  modelo?: string | undefined;
  /** Os modelos que o agente oferece (D133). */
  modelos?: ModeloDoAgente[] | undefined;
}

/**
 * Etapa 49: o teste da conexão: abre o agente, confere a versão e abre uma sessão (sem mandar
 * pedido nenhum, para não gastar a cota da pessoa).
 */
export async function testarAcp(comando: readonly string[], cwd: string, login?: LoginDoAgente): Promise<TesteDoAcp> {
  const conexao = abrirConexao(
    comando,
    cwd,
    async () => {
      throw new ErroDoAgente(NAO_OFERECIDO, "O hub não oferece isso no teste.");
    },
    () => undefined,
  );
  try {
    const inicio = await iniciar(conexao);
    const agente = nomeDoAgente(inicio);
    await autenticar(conexao, inicio, agente, login);
    const nova = await conexao.pedir("session/new", { cwd, mcpServers: [] }, ESPERA_PARA_ABRIR).catch((erro: unknown) => {
      throw erroDaSessao(erro, agente, login);
    });
    const modelo = modeloDaSessao(nova);
    return {
      agente,
      carregaSessao: !!inicio.agentCapabilities?.loadSession,
      ferramentasDoHub: !!inicio.agentCapabilities?.mcpCapabilities?.http,
      ...(modelo?.atual ? { modelo: modelo.atual } : {}),
      ...(modelo?.opcoes.length ? { modelos: modelo.opcoes } : {}),
    };
  } finally {
    conexao.fechar();
  }
}

/** Uma ação do agente (o `tool_call`), como o hub guarda até ela terminar. */
interface Chamada {
  id: string;
  titulo: string;
  tipo: string;
  estado: string;
  entrada?: unknown;
  locais?: { path?: string }[];
  conteudo?: unknown[];
  /** O agente pediu permissão para ela. */
  pedida?: boolean;
  avisada?: boolean;
}

const texto = (v: unknown) => (typeof v === "string" ? v : undefined);
const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** O texto do conteúdo de uma ação (o que ela devolveu). */
function textoDoConteudo(conteudo: unknown[] | undefined): string {
  return (conteudo ?? [])
    .map((c) => {
      const item = objeto(c);
      if (item.type === "content") return texto(objeto(item.content).text) ?? "";
      if (item.type === "diff") return `${texto(item.path) ?? ""} mudou`;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

/**
 * A ação no vocabulário do hub ("acp.edit", com o caminho, o comando, o endereço e o trecho que
 * muda), para a permissão e para o cartão (proprias.ts).
 */
export function pedidoDaChamada(c: Pick<Chamada, "titulo" | "tipo" | "entrada" | "locais" | "conteudo">): PedidoDoMotor {
  const entrada = objeto(c.entrada);
  const diff = (c.conteudo ?? []).map(objeto).find((x) => x.type === "diff");
  const caminho = texto(diff?.path) ?? c.locais?.find((l) => texto(l.path))?.path ?? texto(entrada.path) ?? texto(entrada.file_path) ?? texto(entrada.abs_path);
  const comando = Array.isArray(entrada.command) ? entrada.command.map(String).join(" ") : texto(entrada.command) ?? texto(entrada.cmd);
  const tipos = ["read", "edit", "delete", "move", "search", "execute", "fetch"];
  const tipo = tipos.includes(c.tipo) ? c.tipo : "other";
  return {
    ferramenta: `acp.${tipo}`,
    entrada: {
      titulo: c.titulo,
      ...(caminho ? { caminho } : {}),
      ...(comando ? { comando } : {}),
      ...(texto(entrada.url) ? { url: texto(entrada.url) } : {}),
      ...(diff ? { antes: texto(diff.oldText) ?? "", depois: texto(diff.newText) ?? "" } : {}),
    },
  };
}

export interface RodadaNoAcp extends LoginDoAgente {
  comando: readonly string[];
  cwd: string;
  instrucoes: string;
  pedido: string;
  sinal: AbortSignal;
  /** A sessão da tentativa anterior desta etapa (continua com `session/load`, se o agente souber). */
  retomar?: string | undefined;
  /** O Tool Gateway da etapa (as ferramentas do hub). */
  gateway?: { url: string } | undefined;
  /** Os ids das ferramentas do hub (um pedido de permissão para uma delas segue: o hub decide dentro). */
  ferramentasDoHub?: readonly string[] | undefined;
  decidir?: ((pedido: PedidoDoMotor) => Promise<DecisaoDoHub>) | undefined;
  aoTexto?: (pedaco: string) => void;
  aoAcao?: (pedido: PedidoDoMotor, fim: { ok: boolean; resultado: string }) => void;
  aoAfazeres?: (itens: Afazer[]) => void;
  aoContexto?: (usados: number, janela?: number) => void;
  aoSessao?: (id: string, retomada: boolean) => void;
}

export interface ResultadoDoAcp {
  texto: string;
  agente: string;
  /** O modelo da sessão (D133), quando o agente diz. */
  modelo?: string | undefined;
  ms: number;
  parada: "end_turn" | "max_tokens" | "max_turn_requests";
}

const ESTADO_DO_AFAZER: Record<string, Afazer["estado"]> = { completed: "feito", in_progress: "fazendo" };

/** Uma etapa inteira num agente ACP. */
export async function rodarNoAcp(r: RodadaNoAcp): Promise<ResultadoDoAcp> {
  const comeco = Date.now();
  if (r.sinal.aborted) throw r.sinal.reason ?? new Error("A etapa foi interrompida.");
  let sessao: string | undefined;
  /** Enquanto `session/load` repete a conversa de antes, as atualizações não contam. */
  let carregando = false;
  let textoFinal = "";
  let modelo: string | undefined;
  const chamadas = new Map<string, Chamada>();

  const avisarFim = (c: Chamada) => {
    if (c.avisada || (c.estado !== "completed" && c.estado !== "failed")) return;
    c.avisada = true;
    const pedido = pedidoDaChamada(c);
    if (pedido.ferramenta === "acp.other" || r.ferramentasDoHub?.some((id) => c.titulo.includes(id))) return;
    // Arquivo mudado, comando ou página sem pedir permissão: o cartão diz.
    const semPedir = !c.pedida && pedido.ferramenta !== "acp.read" && pedido.ferramenta !== "acp.search";
    r.aoAcao?.({ ...pedido, entrada: { ...pedido.entrada, ...(semPedir ? { sem_pedir: true } : {}) } }, { ok: c.estado === "completed", resultado: textoDoConteudo(c.conteudo) });
  };

  const aoAviso = (metodo: string, params: Record<string, unknown>) => {
    if (metodo !== "session/update" || carregando || (sessao && params.sessionId !== sessao)) return;
    const u = objeto(params.update);
    switch (u.sessionUpdate) {
      case "agent_message_chunk": {
        const pedaco = texto(objeto(u.content).text);
        if (pedaco) {
          textoFinal += pedaco;
          r.aoTexto?.(pedaco);
        }
        return;
      }
      case "tool_call":
      case "tool_call_update": {
        const id = texto(u.toolCallId);
        if (!id) return;
        const antes = chamadas.get(id);
        const c: Chamada = {
          id,
          titulo: texto(u.title) ?? antes?.titulo ?? "",
          tipo: texto(u.kind) ?? antes?.tipo ?? "other",
          estado: texto(u.status) ?? antes?.estado ?? "pending",
          entrada: u.rawInput ?? antes?.entrada,
          locais: Array.isArray(u.locations) ? (u.locations as Chamada["locais"]) : antes?.locais,
          conteudo: Array.isArray(u.content) ? u.content : antes?.conteudo,
          pedida: antes?.pedida,
          avisada: antes?.avisada,
        };
        chamadas.set(id, c);
        avisarFim(c);
        return;
      }
      case "plan": {
        const itens = (Array.isArray(u.entries) ? u.entries : []).map(objeto).flatMap((e) => {
          const t = texto(e.content);
          return t ? [{ texto: t, estado: ESTADO_DO_AFAZER[texto(e.status) ?? ""] ?? "falta" }] : [];
        });
        r.aoAfazeres?.(itens);
        return;
      }
      case "config_option_update": {
        const atual = modeloDaSessao(u)?.atual;
        if (atual) modelo = atual;
        return;
      }
      case "usage_update": {
        const usados = typeof u.used === "number" ? u.used : undefined;
        if (usados !== undefined) r.aoContexto?.(usados, typeof u.size === "number" ? u.size : undefined);
        return;
      }
      default:
        return;
    }
  };

  const aoPedido = async (metodo: string, params: Record<string, unknown>): Promise<unknown> => {
    if (metodo !== "session/request_permission") throw new ErroDoAgente(NAO_OFERECIDO, `O ${NOME_DO_APP} não oferece ${metodo}.`);
    const opcoes = (Array.isArray(params.options) ? params.options : []).map(objeto);
    const escolher = (...tipos: string[]) => {
      for (const t of tipos) {
        const o = opcoes.find((x) => x.kind === t);
        if (o && typeof o.optionId === "string") return { outcome: { outcome: "selected", optionId: o.optionId } };
      }
      return { outcome: { outcome: "cancelled" } };
    };
    const daChamada = objeto(params.toolCall);
    const id = texto(daChamada.toolCallId) ?? "";
    const antes = chamadas.get(id);
    const c: Chamada = {
      id,
      titulo: texto(daChamada.title) ?? antes?.titulo ?? "",
      tipo: texto(daChamada.kind) ?? antes?.tipo ?? "other",
      estado: antes?.estado ?? "pending",
      entrada: daChamada.rawInput ?? antes?.entrada,
      locais: Array.isArray(daChamada.locations) ? (daChamada.locations as Chamada["locais"]) : antes?.locais,
      conteudo: Array.isArray(daChamada.content) ? daChamada.content : antes?.conteudo,
      pedida: true,
      avisada: antes?.avisada,
    };
    if (id) chamadas.set(id, c);
    // Uma ferramenta do hub (pelo Tool Gateway): segue; o hub decide quando ela chega lá.
    if (r.ferramentasDoHub?.some((f) => c.titulo.includes(f))) return escolher("allow_once", "allow_always");
    if (r.sinal.aborted || !r.decidir) return r.sinal.aborted ? { outcome: { outcome: "cancelled" } } : escolher("reject_once", "reject_always");
    const decisao = await r.decidir(pedidoDaChamada(c));
    if (r.sinal.aborted) return { outcome: { outcome: "cancelled" } };
    // "Sempre" nunca: cada pedido volta ao hub (as regras dele podem mudar no meio da etapa).
    return decisao.ok ? escolher("allow_once", "allow_always") : escolher("reject_once", "reject_always");
  };

  const conexao = abrirConexao(r.comando, r.cwd, aoPedido, aoAviso);
  const parar = () => {
    if (sessao) conexao.avisar("session/cancel", { sessionId: sessao });
    // O agente tem um instante para fechar a etapa do lado dele.
    setTimeout(() => conexao.fechar(), 1500).unref?.();
  };
  r.sinal.addEventListener("abort", parar, { once: true });
  try {
    const abertura = await iniciar(conexao);
    const agente = nomeDoAgente(abertura);
    await autenticar(conexao, abertura, agente, r);
    const mcpServers = r.gateway && abertura.agentCapabilities?.mcpCapabilities?.http ? [{ type: "http", name: "hubagentes", url: r.gateway.url, headers: [] }] : [];
    // Continuar a conversa: só se o agente sabe carregar uma sessão; senão, uma nova (o pedido vai inteiro).
    if (r.retomar && abertura.agentCapabilities?.loadSession) {
      carregando = true;
      sessao = r.retomar;
      const ok = await conexao.pedir("session/load", { sessionId: r.retomar, cwd: r.cwd, mcpServers }, ESPERA_PARA_ABRIR).then(
        (carregada) => {
          modelo = modeloDaSessao(carregada)?.atual ?? modelo;
          return true;
        },
        () => false,
      );
      carregando = false;
      if (!ok) sessao = undefined;
      else r.aoSessao?.(r.retomar, true);
    }
    if (!sessao) {
      const nova = await conexao.pedir<{ sessionId?: string }>("session/new", { cwd: r.cwd, mcpServers }, ESPERA_PARA_ABRIR).catch((erro: unknown) => {
        throw erroDaSessao(erro, agente, r);
      });
      if (!nova?.sessionId) throw new ErroMotor("resposta", `${agente} não abriu a sessão.`);
      modelo = modeloDaSessao(nova)?.atual ?? modelo;
      sessao = nova.sessionId;
      r.aoSessao?.(sessao, false);
    }
    if (r.sinal.aborted) throw r.sinal.reason ?? new Error("A etapa foi interrompida.");
    const semFerramentas =
      r.gateway && !mcpServers.length ? `\n\n(As ferramentas do ${NOME_DO_APP} não chegaram a este agente: ele não aceita servidores MCP por HTTP. Use as suas.)` : "";
    const resposta = await conexao.pedir<{ stopReason?: string }>("session/prompt", {
      sessionId: sessao,
      prompt: [{ type: "text", text: `${r.instrucoes}${semFerramentas}\n\n---\n\n${r.pedido}` }],
    });
    // As ações que ficaram sem o estado final (o agente não mandou): contam como feitas.
    for (const c of chamadas.values()) if (!c.avisada && c.estado === "in_progress") avisarFim({ ...c, estado: "completed" });
    const parada = resposta?.stopReason;
    if (parada === "cancelled" || r.sinal.aborted) throw r.sinal.reason ?? new Error("A etapa foi interrompida.");
    if (parada === "refusal") throw new ErroMotor("resposta", `${agente} recusou o pedido.`);
    return {
      texto: textoFinal.trim(),
      agente,
      ...(modelo ? { modelo } : {}),
      ms: Date.now() - comeco,
      parada: parada === "max_tokens" || parada === "max_turn_requests" ? parada : "end_turn",
    };
  } catch (erro) {
    if (r.sinal.aborted) throw r.sinal.reason ?? erro;
    throw erro;
  } finally {
    r.sinal.removeEventListener("abort", parar);
    conexao.fechar();
  }
}
