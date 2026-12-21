/**
 * Servidor local do hub (só em 127.0.0.1), D114:
 *
 *   /                  o HUD (pacotes/hud/dist)
 *   /api/eventos       SSE: "mudou" (as conversas que mudaram e o que está rodando nelas) e "ia"
 *   /api/sessoes       GET: as conversas e o que roda agora; POST: nova conversa
 *   /api/sessoes/<id>  GET (?desde=<seq>): a conversa e os eventos; DELETE: apaga
 *                      POST /falar, /mudar, /ajustar, /entregar, /comecar, /agendar, /desagendar, /parar,
 *                      /tentar, /desfazer; GET /log: a conversa inteira em Markdown (D115)
 *   /api/pedidos/<id>  POST {permitir, tudo?}: a resposta da pessoa a um pedido de confirmação
 *   /api/resumo       GET (?desde=<ISO>): o que rodou sozinho (horário ou gatilho), sem chamar IA
 *   /api/gatilhos      GET; POST {sessao, gatilho}; POST /<id>/ativar, /pausar, /remover, /chave
 *                      POST /<id>/chamar: o webhook (D124), com "Authorization: Bearer <chave>" e
 *                      um texto (JSON {"texto": …}, outro JSON ou texto puro)
 *   /api/projetos      POST {nome, pasta?}: cria; POST /mudar, /juntar, /tirar, /esquecer e /abrir
 *                      {pasta, …} (D120). A lista vem com a das conversas, em /api/sessoes
 *   /api/pastas        GET ?caminho=: as pastas dentro de uma pasta (o seletor de pasta);
 *                      POST /criar {pai, nome}
 *   /api/ia            as IAs: GET (conexões e a principal), /modelos, /detectar, /clis;
 *                      POST /conectar, /desconectar, /testar, /principal, /codex/entrar,
 *                      /clis/<acao>, /ollama/baixar, /ollama/cancelar
 *   /api/conexoes      GET: e-mail, GitHub, Google, busca e servidores MCP; POST /<id>/testar
 *   /api/google, /api/email, /api/github, /api/mcp, /api/busca   as conexões de sempre
 *   /api/fluxos        GET; POST /adicionar {nome, url, descricao, confiavel, chave?}, /remover {id} (D129)
 *   /api/skills        GET (?pasta=: as do projeto também); POST /por {pasta, skill}, /tirar {pasta, dir} (D130)
 *   /oauth/google, /oauth/google-mcp, /oauth/mcp                  as voltas dos logins
 *   /api/anexos        POST: o original de um arquivo anexado (nome em X-Nome)
 *   /api/arquivo       GET ?caminho=: abrir um arquivo de uma pasta de conversa (o visualizador);
 *                      POST /abrir {sessao, caminho, mostrar?}: abre no programa do computador (D115)
 *   /mcp               MCP por HTTP (Streamable HTTP, com sessão)
 *   /mcp/etapa/<token> Tool Gateway: as ferramentas do hub para as IAs de terminal (sem sessão)
 *
 * Segurança: só responde a Host localhost/127.0.0.1 na porta certa (contra "DNS rebinding")
 * e recusa requisições vindas de páginas de outra origem.
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from "node:path";
import {
  Agendamento,
  type Buscar,
  canalDaVersao,
  chaveDaPasta,
  EntregaDoPlano,
  ErroMotor,
  GatilhoDaSessao,
  lerArquivo,
  linhaDoResumo,
  logDaSessao,
  NOME_DO_APP,
  nomeDeArquivo,
  ordenarResumo,
  type Projeto,
  PROVEDORES,
  type Provedor,
  type Sessao,
  VERSAO,
} from "@hubagentes/nucleo";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { type AbrirNoComputador, abrirNoComputador } from "./abrir";
import { guardarAnexo, LIMITE_ANEXO } from "./anexos";
import { criarAntigravity } from "./antigravity";
import { Banco, FORMATO_DO_HUB, pastaDeSaidasPadrao } from "./banco";
import { curto } from "./caixa";
import { criarClaudeCode } from "./claude-code";
import { CLIS, criarClis, type OpcoesClis } from "./clis";
import { criarCodex } from "./codex";
import { type Cofre, criarCofre } from "./cofre";
import { type Copias, criarCopias } from "./copias";
import { criarSeparadas } from "./separadas";
import { criarFluxos } from "./fluxos";
import { criarSkills } from "./skills";
import { montarDiagnostico } from "./diagnostico";
import { criarGatilhos, emailsDaBusca, LIMITES_DE_FORA } from "./gatilhos";
import { criarGateway, PREFIXO_DO_GATEWAY } from "./gateway";
import { clienteGoogleEmbutido, comecarLogin, type LoginPendente, lerCredencialGoogle, revogarGoogle, terminarLogin, testarGoogle } from "./google";
import { criarGoogleMcp } from "./google-mcp";
import { criarIas } from "./ias";
import { chamarGithub, type ContaEmail, type enviarEmail, lerConfig, mudarConfig, testarContaEmail } from "./integracoes";
import { criarServidorMcp, type HubParaMcp } from "./mcp";
import { criarClientesMcp, type ServidorMcp } from "./mcp-cliente";
import { criarOAuthMcp, SERVIDORES_PRONTOS } from "./mcp-oauth";
import { criarPermissoes, type Permissoes, real } from "./permissoes";
import { criarProjetos } from "./projetos";
import { criarSessoes } from "./sessoes";
import { buscarNaTavily, buscarNaWeb } from "./web";

export interface OpcoesHttp {
  /** A pasta de dados (padrão: ~/.hubagentes ou HUBAGENTES_DADOS). */
  dados?: string | undefined;
  /** 0 = qualquer porta livre (útil em testes). */
  porta: number;
  host?: string;
  /** Pasta com o build do HUD. Sem ela, só API e MCP. */
  pastaHud?: string | undefined;
  /** Liga o agendador e os gatilhos (padrão: sim). */
  agendar?: boolean;
  intervaloAgenda?: number;
  pastaSaidas?: string | undefined;
  /** Onde ficam as chaves das IAs (padrão: cofre do sistema, ver cofre.ts). */
  cofre?: Cofre;
  /** As regras do computador (padrão: `<dados>/permissoes.json`). */
  permissoes?: Permissoes;
  /** Para os testes simularem os provedores. */
  buscar?: Buscar;
  esperasIa?: readonly number[];
  /** Envio de e-mail simulado nos testes. */
  criarTransporte?: Parameters<typeof enviarEmail>[3];
  /** A atualização sozinha, quando o hub roda dentro do app desktop (o app é quem atualiza). */
  atualizacao?: Atualizador;
  /** Imprimir HTML em PDF (o app desktop dá, com o Chromium dele). */
  gerarPdf?: (html: string) => Promise<Uint8Array>;
  /** D115: abrir um arquivo no programa do computador (o app desktop usa o do Electron). */
  abrirArquivo?: AbrirNoComputador;
  /** Os endereços dos servidores MCP do Google (nos testes, um servidor de mentira). */
  enderecosGoogle?: Partial<Record<"gmail" | "agenda" | "drive", string>>;
  /** Para os testes: onde procurar as IAs de terminal e os instaladores de mentira. */
  opcoesClis?: Omit<OpcoesClis, "dados" | "aoMudar" | "aoEntrar"> | undefined;
  /** Para os testes: a cópia das pastas. */
  copias?: Copias;
}

/** O estado da atualização do app, para o painel mostrar. */
export interface EstadoAtualizacao {
  estado: "parada" | "procurando" | "em_dia" | "baixando" | "pronta" | "erro";
  versao?: string | undefined;
  progresso?: number | undefined;
  erro?: string | undefined;
}

/** O que o app desktop dá ao hub para a atualização. */
export interface Atualizador {
  estado(): EstadoAtualizacao;
  procurar(): Promise<void>;
  /** Fecha o app, instala e abre de novo. */
  instalar(): void;
}

export interface ServidorHub {
  url: string;
  porta: number;
  fechar(): Promise<void>;
}

const TIPOS: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const TIPOS_DE_ARQUIVO: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
const tipoDoArquivo = (nome: string) => TIPOS_DE_ARQUIVO[extname(nome).toLowerCase()] ?? "application/octet-stream";

const LIMITE_CORPO = 10 * 1024 * 1024;

class ErroHttp extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

/** A página que o navegador mostra na volta de um login (Google, servidores MCP). */
function paginaDeVolta(res: ServerResponse, titulo: string, texto: string, ok: boolean) {
  res.writeHead(ok ? 200 : 400, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
  res.end(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${NOME_DO_APP}</title><body style="font-family:system-ui,sans-serif;max-width:34rem;margin:15vh auto;padding:0 16px;line-height:1.5;color:#fff;background:#161616"><h1 style="font-size:1.3rem">${esc(titulo)}</h1><p>${esc(texto)}</p></body></html>`,
  );
}

function enviarJson(res: ServerResponse, status: number, corpo: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
  res.end(JSON.stringify(corpo));
}

function erroJsonRpc(res: ServerResponse, status: number, mensagem: string) {
  enviarJson(res, status, { jsonrpc: "2.0", error: { code: -32000, message: mensagem }, id: null });
}

async function lerCorpo(req: IncomingMessage): Promise<unknown> {
  const partes: Buffer[] = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += (parte as Buffer).length;
    if (tamanho > LIMITE_CORPO) throw new ErroHttp(413, "Corpo grande demais.");
    partes.push(parte as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(partes).toString("utf8") || "null");
  } catch {
    throw new ErroHttp(400, "JSON inválido.");
  }
}

async function lerBytes(req: IncomingMessage, limite: number, grandeDemais = "O anexo passa de 25 MB."): Promise<Uint8Array> {
  const partes: Buffer[] = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += (parte as Buffer).length;
    if (tamanho > limite) throw new ErroHttp(413, grandeDemais);
    partes.push(parte as Buffer);
  }
  return new Uint8Array(Buffer.concat(partes));
}

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const textoDe = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function iniciarServidor(op: OpcoesHttp): Promise<ServidorHub> {
  const host = op.host ?? "127.0.0.1";
  let porta = op.porta;
  const banco = new Banco(op.dados);
  const dados = banco.pasta;
  const pastaSaidas = op.pastaSaidas ?? pastaDeSaidasPadrao();
  const cofre = op.cofre ?? criarCofre(dados);
  const permissoes = op.permissoes ?? criarPermissoes(dados);
  const ouvintes = new Set<ServerResponse>();
  const transportes = new Map<string, StreamableHTTPServerTransport>();

  // ── os avisos ao painel (SSE): juntos em 40 ms ──
  const mudadas = new Set<string>();
  let esperaAviso: NodeJS.Timeout | undefined;
  let iaMudou = false;
  const enviarAvisos = () => {
    const ids = [...mudadas];
    mudadas.clear();
    const vivo = sessoes.estado();
    const dadosDoAviso = JSON.stringify({ rev: banco.revisao, sessoes: ids, vivo: Object.fromEntries(ids.map((id) => [id, vivo[id] ?? null])) });
    for (const o of ouvintes) {
      o.write(`event: mudou\ndata: ${dadosDoAviso}\n\n`);
      if (iaMudou) o.write("event: ia\ndata: 1\n\n");
    }
    iaMudou = false;
  };
  // No máximo um aviso a cada 40 ms (sem adiar para sempre quando a IA escreve sem parar).
  const avisar = (sessao?: string) => {
    if (sessao) mudadas.add(sessao);
    esperaAviso ??= setTimeout(() => {
      esperaAviso = undefined;
      enviarAvisos();
    }, 40);
  };
  const avisarIa = () => {
    iaMudou = true;
    avisar();
  };
  banco.aoMudar((sessao) => avisar(sessao));

  // ── as conexões ──
  const mcpOAuth = criarOAuthMcp({ cofre, retorno: () => `http://localhost:${porta}/oauth/mcp` });
  const mcp = criarClientesMcp(dados, { oauth: mcpOAuth });
  const gateway = criarGateway(() => `http://127.0.0.1:${porta}`);
  const loginsGoogle = new Map<string, LoginPendente>();
  const clienteGoogle = () => {
    const id = lerConfig<{ google?: { cliente_id?: string } }>(dados).google?.cliente_id;
    return id ? { id, segredo: cofre.chave("google_cliente") } : clienteGoogleEmbutido();
  };
  const googleEmbutido = () => !lerConfig<{ google?: { cliente_id?: string } }>(dados).google?.cliente_id && !!clienteGoogleEmbutido();
  const google = criarGoogleMcp({ pasta: dados, cofre, ...(op.buscar ? { buscar: op.buscar } : {}), ...(op.enderecosGoogle ? { enderecos: op.enderecosGoogle } : {}) });
  const loginsGoogleMcp = new Map<string, LoginPendente>();
  if (google.conta()) void google.atualizarFerramentas().catch((erro) => console.error("Google:", erro instanceof Error ? erro.message : erro));
  const copias = op.copias ?? criarCopias({ dados });
  const clis = criarClis({ ...op.opcoesClis, dados, aoMudar: () => avisarIa(), aoEntrar: () => void ias.detectar().catch(() => undefined) });
  const ias = criarIas({
    banco,
    cofre,
    clis,
    codex: criarCodex(() => clis.comando("codex")),
    claudeCode: criarClaudeCode(() => clis.comando("claude_code")),
    antigravity: criarAntigravity({ pasta: dados, comando: () => clis.comando("antigravity") }),
    gateway,
    ...(op.buscar ? { buscar: op.buscar } : {}),
    aoMudar: () => avisarIa(),
  });
  const contaEmail = () => {
    const conta = lerConfig<{ email?: ContaEmail }>(dados).email;
    const senha = cofre.chave("email");
    return conta && senha ? { conta, senha } : undefined;
  };
  /**
   * D125: os canais do "Entregar em" que estão prontos: o e-mail do hub ou o Gmail com envio, e os
   * servidores MCP do Slack e do Notion já com login. Sem rede: só o que já está guardado.
   */
  const canaisDeEntrega = () => {
    const doServidor = (nome: string) => mcp.servidores().some((s) => (s.nome.toLowerCase().includes(nome) || (s.tipo === "http" && (s.url ?? "").toLowerCase().includes(nome))) && !mcp.precisaEntrar(s.nome));
    return {
      email: !!contaEmail() || google.ferramentas().some((f) => /gmail__(send_message|reply)$/.test(f.id)),
      slack: doServidor("slack"),
      notion: doServidor("notion"),
    };
  };
  const projetos = criarProjetos({ banco, permissoes, pastaSaidas });
  // D129: os fluxos do n8n que as etapas podem chamar.
  const fluxos = criarFluxos({ dados, cofre, ...(op.buscar ? { buscar: op.buscar } : {}) });
  // D130: as skills (SKILL.md) de cada IA e as de cada projeto.
  const skills = criarSkills({ banco, permissoes });
  const sessoes = criarSessoes({
    banco,
    ias,
    permissoes,
    copias,
    // D127: as etapas que rodam juntas num repositório Git, cada uma na sua pasta separada.
    separadas: criarSeparadas(),
    pastaSaidas,
    mcp,
    google,
    fluxos,
    ...(op.buscar ? { buscar: op.buscar } : {}),
    ...(op.esperasIa ? { esperas: op.esperasIa } : {}),
    caixa: {
      integracoes: {
        contaEmail,
        tokenGithub: () => cofre.chave("github_api"),
        ...(op.criarTransporte ? { criarTransporte: op.criarTransporte } : {}),
        ...(op.buscar ? { buscar: op.buscar } : {}),
      },
      web: { chaveBusca: () => cofre.chave("tavily"), ...(op.buscar ? { buscar: op.buscar } : {}) },
      ...(op.gerarPdf ? { gerarPdf: op.gerarPdf } : {}),
    },
    projeto: (pasta) => projetos.contexto(pasta),
    criarGatilho: (id, gatilho) => void gatilhos.criar(id, gatilho),
    aoMudar: (id) => avisar(id),
  });
  sessoes.retomarAoIniciar();
  const gatilhos = criarGatilhos({
    banco,
    permissoes,
    rodar: (id, motivo, detalhe, deFora) => sessoes.rodarPlanoGuardado(id, motivo, detalhe, deFora),
    cofre,
    // D124: o gatilho de e-mail lê o Gmail pela conexão oficial do Google (só a busca, que não muda nada).
    buscarEmails: async (consulta) => {
      if (!google.conta()) throw new Error("o Google não está conectado");
      if (!google.ferramenta("google__gmail__search_threads")) await google.atualizarFerramentas();
      const r = await google.chamar("google__gmail__search_threads", { query: consulta }, async () => undefined);
      if (r.erro) throw new Error(r.texto.slice(0, 200) || "o Gmail recusou a busca");
      return emailsDaBusca(r.texto);
    },
    pastaDaConversa: (id) => {
      try {
        return sessoes.pastaDaConversa(id);
      } catch {
        return undefined;
      }
    },
  });

  const hostsPermitidos = () => new Set([`localhost:${porta}`, `127.0.0.1:${porta}`, `[::1]:${porta}`]);
  const origemPermitida = (origem: string) => [...hostsPermitidos()].some((h) => origem === `http://${h}`);
  const urlHud = () => `http://localhost:${porta}`;

  const batimento = setInterval(() => {
    for (const o of ouvintes) o.write(": ping\n\n");
  }, 25_000);

  function abrirEventos(req: IncomingMessage, res: ServerResponse) {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write(`event: mudou\ndata: ${JSON.stringify({ rev: banco.revisao, sessoes: [], vivo: {} })}\n\n`);
    ouvintes.add(res);
    req.on("close", () => ouvintes.delete(res));
  }

  // ── o MCP por HTTP (com sessão) ──
  const hubDireto: HubParaMcp = {
    lista: async () => sessoes.lista(),
    abrir: async (id) => sessoes.abrir(id),
    aoVivo: async () => sessoes.estado(),
    criar: async (p) => sessoes.criar(p),
    falar: async (id, texto) => sessoes.falar(id, { texto }),
    comecar: async (id, plano) => sessoes.comecar(id, plano, "mcp"),
    responder: async (pedido, permitir) => sessoes.responder(pedido, permitir),
    parar: async (id) => sessoes.parar(id),
  };

  async function tratarMcp(req: IncomingMessage, res: ServerResponse) {
    const cabecalho = req.headers["mcp-session-id"];
    const id = Array.isArray(cabecalho) ? cabecalho[0] : cabecalho;
    if (req.method === "POST") {
      const corpo = await lerCorpo(req);
      let transporte = id ? transportes.get(id) : undefined;
      if (!transporte) {
        if (id) return erroJsonRpc(res, 404, "Sessão não encontrada. Conecte de novo.");
        if (!isInitializeRequest(corpo)) return erroJsonRpc(res, 400, "Comece pela inicialização (initialize).");
        const novo = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID(), onsessioninitialized: (sid) => void transportes.set(sid, novo) });
        novo.onclose = () => {
          if (novo.sessionId) transportes.delete(novo.sessionId);
        };
        await criarServidorMcp(hubDireto, urlHud()).connect(novo);
        transporte = novo;
      }
      return transporte.handleRequest(req, res, corpo);
    }
    if (req.method === "GET" || req.method === "DELETE") {
      const transporte = id ? transportes.get(id) : undefined;
      if (!transporte) return erroJsonRpc(res, id ? 404 : 400, "Sessão inválida.");
      return transporte.handleRequest(req, res);
    }
    erroJsonRpc(res, 405, "Método não permitido.");
  }

  // ── as conversas ──
  const provedorDe = (valor: unknown): Provedor => {
    if (typeof valor !== "string" || !(valor in PROVEDORES)) throw new ErroHttp(400, "IA desconhecida.");
    return valor as Provedor;
  };
  const iaDe = (v: unknown): { provedor: Provedor; modelo: string } | undefined => {
    const o = objeto(v);
    return o.provedor ? { provedor: provedorDe(o.provedor), modelo: textoDe(o.modelo) } : undefined;
  };
  const comErro400 = async <T>(fazer: () => T | Promise<T>): Promise<T> => {
    try {
      return await fazer();
    } catch (erro) {
      if (erro instanceof ErroHttp || erro instanceof ErroMotor) throw erro;
      throw new ErroHttp(400, erro instanceof Error ? erro.message : String(erro));
    }
  };

  /** D120: o horário ou o gatilho escolhido antes do plano. */
  const programarDe = (v: unknown): Sessao["programar"] => {
    const o = objeto(v);
    if (!o.agendamento && !o.gatilho) return undefined;
    const lido = o.gatilho ? GatilhoDaSessao.safeParse(o.gatilho) : Agendamento.safeParse(o.agendamento);
    if (!lido.success) throw new ErroHttp(400, lido.error.issues[0]?.message ?? "Não entendi quando começar.");
    return o.gatilho ? { gatilho: lido.data as GatilhoDaSessao } : { agendamento: lido.data as Agendamento };
  };

  async function tratarSessoes(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const partes = caminho.slice("/api/sessoes".length).split("/").filter(Boolean).map(decodeURIComponent);
    if (partes.length === 0) {
      if (req.method === "GET") return enviarJson(res, 200, { sessoes: sessoes.lista(), projetos: projetos.lista(), aoVivo: sessoes.estado(), rev: banco.revisao });
      if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
      const corpo = objeto(await lerCorpo(req));
      const programar = programarDe(corpo.programar);
      const sessao = await comErro400(() => sessoes.criar({ ...(textoDe(corpo.pasta) ? { pasta: textoDe(corpo.pasta) } : {}), ia: iaDe(corpo.ia), ...(programar ? { programar } : {}) }));
      return enviarJson(res, 200, { sessao });
    }
    const id = partes[0]!;
    if (partes.length === 1) {
      if (req.method === "DELETE") {
        sessoes.apagar(id);
        return enviarJson(res, 200, { ok: true });
      }
      if (req.method !== "GET") throw new ErroHttp(405, "Método não permitido.");
      // A revisão antes de ler: o que mudar depois disso chega na próxima busca.
      const rev = banco.revisao;
      const aberta = sessoes.abrir(id);
      if (!aberta) throw new ErroHttp(404, "Essa conversa não existe mais.");
      const busca = new URL(req.url ?? "/", "http://localhost").searchParams;
      // ?desde=<seq>&rev=<revisão>: só os eventos novos e os trocados (o plano ajustado ou aprovado).
      const desde = Number(busca.get("desde")) || 0;
      const trocados = desde ? banco.trocadosDesde(id, Number(busca.get("rev")) || 0) : [];
      const completo = !desde || trocados === undefined;
      return enviarJson(res, 200, {
        sessao: aberta.sessao,
        eventos: completo ? aberta.eventos : aberta.eventos.filter((e) => e.seq > desde),
        trocados: completo ? [] : (trocados ?? []).filter((e) => e.seq <= desde),
        completo,
        rev,
        aoVivo: sessoes.estado()[id] ?? null,
        pasta: sessoes.pastaDaConversa(id),
        gatilhos: gatilhos.lista().filter((g) => g.sessao === id),
      });
    }
    if (partes[1] === "log" && req.method === "GET") {
      const aberta = sessoes.abrir(id);
      if (!aberta) throw new ErroHttp(404, "Essa conversa não existe mais.");
      const log = logDaSessao(aberta.sessao, aberta.eventos, { versao: VERSAO, pasta: sessoes.pastaDaConversa(id) });
      res.writeHead(200, {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${nomeDeArquivo(aberta.sessao.titulo)} - log.md`)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(log);
      return;
    }
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    const corpo = objeto(await lerCorpo(req));
    const acao = partes[1];
    switch (acao) {
      case "falar": {
        const arquivos = Array.isArray(corpo.arquivos) ? corpo.arquivos.slice(0, 20) : undefined;
        return enviarJson(res, 200, await comErro400(() => sessoes.falar(id, { texto: textoDe(corpo.texto), ...(arquivos ? { arquivos: arquivos as never } : {}) })));
      }
      case "mudar":
        return enviarJson(res, 200, {
          sessao: await comErro400(() =>
            sessoes.mudar(id, {
              ...(typeof corpo.titulo === "string" ? { titulo: corpo.titulo } : {}),
              ...(corpo.pasta === null ? { pasta: null } : typeof corpo.pasta === "string" ? { pasta: corpo.pasta } : {}),
              ...(corpo.ia === null ? { ia: null } : corpo.ia ? { ia: iaDe(corpo.ia) } : {}),
              ...(typeof corpo.ativa === "boolean" ? { ativa: corpo.ativa } : {}),
              ...(typeof corpo.liberada === "boolean" ? { liberada: corpo.liberada } : {}),
            }),
          ),
        });
      case "ajustar": {
        const ia = corpo.ia === "auto" ? "auto" : provedorDe(corpo.ia);
        return enviarJson(res, 200, { plano: await comErro400(() => sessoes.ajustar(id, textoDe(corpo.plano), textoDe(corpo.etapa) || undefined, ia, textoDe(corpo.modelo))) });
      }
      case "entregar": {
        // D125: "Entregar em" no plano. null: só a pasta. O destino que a pessoa escreve conta como dela.
        const bruto = corpo.entregar;
        let entrega: EntregaDoPlano | undefined;
        if (bruto !== null && bruto !== undefined) {
          const lido = EntregaDoPlano.safeParse(typeof bruto === "object" ? { ...(bruto as object), pessoa: true } : bruto);
          if (!lido.success) throw new ErroHttp(400, lido.error.issues[0]?.message ?? "Destino inválido.");
          entrega = lido.data;
        }
        return enviarJson(res, 200, { plano: await comErro400(() => sessoes.entregar(id, textoDe(corpo.plano), entrega)) });
      }
      case "comecar": {
        const motivo = corpo.motivo === "mcp" ? "mcp" : "voce";
        return enviarJson(res, 200, { execucao: await comErro400(() => sessoes.comecar(id, textoDe(corpo.plano), motivo)) });
      }
      case "agendar":
        return enviarJson(res, 200, {
          sessao: await comErro400(() => sessoes.agendar(id, textoDe(corpo.plano), corpo.agendamento as never, textoDe(corpo.fuso) || Intl.DateTimeFormat().resolvedOptions().timeZone)),
        });
      case "desagendar":
        return enviarJson(res, 200, { sessao: await comErro400(() => sessoes.desagendar(id)) });
      case "parar":
        sessoes.parar(id);
        return enviarJson(res, 200, { ok: true });
      case "tentar":
        await comErro400(() => sessoes.tentarDeNovo(id, textoDe(corpo.etapa), iaDe(corpo.ia)));
        return enviarJson(res, 200, { ok: true });
      case "desfazer":
        return enviarJson(res, 200, await comErro400(() => sessoes.desfazer(id, textoDe(corpo.copia), textoDe(corpo.arquivo) || undefined)));
      default:
        throw new ErroHttp(404, "Não encontrado.");
    }
  }

  async function tratarGatilhos(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const partes = caminho.slice("/api/gatilhos".length).split("/").filter(Boolean).map(decodeURIComponent);
    if (req.method === "GET" && !partes.length) return enviarJson(res, 200, { gatilhos: gatilhos.lista() });
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    // D124: o webhook. Outro programa deste computador chama, com a chave e um texto.
    if (partes.length === 2 && partes[1] === "chamar") {
      const chave = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? ""))?.[1] ?? "";
      const bruto = Buffer.from(await lerBytes(req, LIMITES_DE_FORA.texto * 4 + 4_096, `O texto passa de ${LIMITES_DE_FORA.texto.toLocaleString("pt-BR")} caracteres.`)).toString("utf8");
      let texto = bruto.trim();
      if (/json/i.test(String(req.headers["content-type"] ?? "")) && texto) {
        try {
          const json = JSON.parse(texto) as unknown;
          texto = json && typeof json === "object" && typeof (json as { texto?: unknown }).texto === "string" ? (json as { texto: string }).texto.trim() : JSON.stringify(json, null, 2);
        } catch {
          throw new ErroHttp(400, "JSON inválido.");
        }
      }
      const r = gatilhos.chamar(partes[0]!, chave, texto);
      if (!r.ok) throw new ErroHttp(r.status, r.mensagem);
      return enviarJson(res, 202, { estado: r.estado, ...(r.execucao ? { execucao: r.execucao } : {}) });
    }
    const corpo = objeto(await lerCorpo(req));
    if (!partes.length) return enviarJson(res, 200, { gatilho: await comErro400(() => gatilhos.criar(textoDe(corpo.sessao), corpo.gatilho)) });
    const [id, acao] = partes;
    if (acao === "chave") return enviarJson(res, 200, { chave: await comErro400(() => gatilhos.novaChave(id!)) });
    if (acao === "ativar" || acao === "pausar") return enviarJson(res, 200, { gatilho: await comErro400(() => gatilhos.ativar(id!, acao === "ativar")) });
    if (acao === "remover") {
      gatilhos.remover(id!);
      return enviarJson(res, 200, { ok: true });
    }
    throw new ErroHttp(404, "Não encontrado.");
  }

  /** D120: os projetos (o nome, as instruções e os arquivos de consulta de uma pasta). */
  async function tratarProjetos(caminho: string, req: IncomingMessage, res: ServerResponse) {
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    const corpo = objeto(await lerCorpo(req));
    const pasta = textoDe(corpo.pasta);
    const responder = async (fazer: () => Projeto) => enviarJson(res, 200, { projeto: await comErro400(fazer) });
    const acao = caminho.slice("/api/projetos".length);
    if (acao === "") return responder(() => projetos.criar({ nome: textoDe(corpo.nome), ...(pasta ? { pasta } : {}) }));
    if (!pasta) throw new ErroHttp(400, "Diga a pasta do projeto.");
    switch (acao) {
      case "/mudar":
        return responder(() => projetos.mudar(pasta, { ...(typeof corpo.nome === "string" ? { nome: corpo.nome } : {}), ...(typeof corpo.instrucoes === "string" ? { instrucoes: corpo.instrucoes } : {}) }));
      case "/juntar":
        return responder(() => projetos.juntar(pasta, corpo.arquivos));
      case "/tirar":
        return responder(() => projetos.tirar(pasta, textoDe(corpo.arquivo)));
      case "/esquecer":
        projetos.esquecer(pasta);
        return enviarJson(res, 200, { ok: true });
      case "/abrir": {
        // Só a pasta de um projeto (guardado, ou a de uma conversa), não qualquer uma do computador.
        const conhecidas = [...projetos.lista().map((p) => p.pasta), ...sessoes.lista().flatMap((s) => [s.pasta, s.pasta_do_hub])].flatMap((p) => (p ? [chaveDaPasta(p)] : []));
        if (!conhecidas.includes(chaveDaPasta(pasta))) throw new ErroHttp(403, "Essa pasta não é de um projeto.");
        if (!existsSync(pasta)) throw new ErroHttp(404, "Essa pasta não existe mais no computador.");
        await comErro400(() => (op.abrirArquivo ?? abrirNoComputador)(pasta, { mostrar: false }));
        return enviarJson(res, 200, { ok: true });
      }
      default:
        throw new ErroHttp(404, "Não encontrado.");
    }
  }

  /** O seletor de pasta: as pastas dentro de uma pasta (sem as ocultas e as protegidas). */
  async function tratarPastas(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const casa = permissoes.casa;
    const expandir = (c: string) => (c === "~" ? casa : c.startsWith("~/") || c.startsWith("~\\") ? join(casa, c.slice(2)) : c);
    if (caminho === "/api/pastas/criar" && req.method === "POST") {
      const corpo = objeto(await lerCorpo(req));
      const pai = real(resolve(expandir(textoDe(corpo.pai) || casa)));
      const nome = textoDe(corpo.nome);
      // biome-ignore lint/suspicious/noControlCharactersInRegex: caracteres de controle não podem ir no nome
      if (!nome || /[<>:"/\\|?*\u0000-\u001f]/.test(nome) || nome === "." || nome === "..") throw new ErroHttp(400, "Escolha um nome de pasta sem / \\ : * ? \" < > |.");
      const nova = join(pai, nome);
      if (permissoes.decidir("escrever", nova).tipo === "negar") throw new ErroHttp(403, "Essa pasta é protegida.");
      if (existsSync(nova)) throw new ErroHttp(409, "Já existe uma pasta com esse nome.");
      await comErro400(() => mkdirSync(nova));
      return enviarJson(res, 200, { caminho: nova });
    }
    if (req.method !== "GET") throw new ErroHttp(405, "Método não permitido.");
    const pedido = new URL(req.url ?? "/", "http://localhost").searchParams.get("caminho") ?? "";
    const alvo = real(resolve(expandir(pedido.trim() || casa)));
    if (permissoes.decidir("listar", alvo).tipo === "negar") throw new ErroHttp(403, "Essa pasta é protegida.");
    let pastas: { nome: string; caminho: string }[];
    try {
      pastas = readdirSync(alvo, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith(".") && !d.name.startsWith("$"))
        .map((d) => ({ nome: d.name, caminho: join(alvo, d.name) }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
        .slice(0, 500);
    } catch {
      throw new ErroHttp(404, "Não deu para abrir essa pasta.");
    }
    const atalhos = [
      { nome: "Pasta pessoal", caminho: casa },
      ...["Documentos", "Documents", "Área de Trabalho", "Desktop", "Downloads"].map((n) => ({ nome: n, caminho: join(casa, n) })).filter((a) => existsSync(a.caminho)),
      { nome: "Pasta do hub", caminho: pastaSaidas },
    ];
    return enviarJson(res, 200, { caminho: alvo, curto: curto(alvo, casa), pai: dirname(alvo) !== alvo ? dirname(alvo) : null, pastas, atalhos, separador: sep });
  }

  // ── as IAs ──
  async function tratarIa(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const acao = caminho.slice("/api/ia".length).replace(/^\//, "");
    try {
      if (req.method === "GET") {
        if (acao === "") return enviarJson(res, 200, ias.estado());
        if (acao === "modelos") return enviarJson(res, 200, { modelos: await ias.modelos(provedorDe(new URL(req.url ?? "/", "http://localhost").searchParams.get("provedor"))) });
        if (acao === "detectar") return enviarJson(res, 200, await ias.detectar());
        if (acao === "clis") return enviarJson(res, 200, { clis: CLIS.map((c) => clis.estado(c)) });
        if (acao === "ollama/baixar") return enviarJson(res, 200, { progresso: ias.ollama.progresso() });
        throw new ErroHttp(404, "Não encontrado.");
      }
      if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
      const corpo = objeto(await lerCorpo(req));
      if (acao.startsWith("clis/")) return enviarJson(res, 200, await tratarClis(acao.slice("clis/".length), corpo));
      switch (acao) {
        case "conectar":
          return enviarJson(res, 200, await ias.conectar(provedorDe(corpo.provedor), typeof corpo.chave === "string" ? corpo.chave : "", textoDe(corpo.modelo) || undefined));
        case "desconectar":
          ias.desconectar(provedorDe(corpo.provedor));
          return enviarJson(res, 200, ias.estado());
        case "testar":
          return enviarJson(res, 200, { teste: await ias.testar(provedorDe(corpo.provedor), textoDe(corpo.modelo) || undefined) });
        case "principal":
          ias.definirPrincipal(corpo.provedor ? { provedor: provedorDe(corpo.provedor), modelo: textoDe(corpo.modelo) } : undefined);
          return enviarJson(res, 200, ias.estado());
        case "modelo":
          ias.definirModelo(provedorDe(corpo.provedor), textoDe(corpo.modelo));
          return enviarJson(res, 200, ias.estado());
        case "codex/entrar":
          return enviarJson(res, 200, await ias.entrarNoCodex());
        case "ollama/baixar":
          if (!textoDe(corpo.modelo)) throw new ErroHttp(400, "Diga qual modelo baixar.");
          return enviarJson(res, 200, { progresso: ias.ollama.comecar(textoDe(corpo.modelo)) });
        case "ollama/cancelar":
          ias.ollama.cancelar();
          return enviarJson(res, 200, { progresso: ias.ollama.progresso() });
        default:
          throw new ErroHttp(404, "Não encontrado.");
      }
    } catch (erro) {
      // Erro de IA vai com o tipo e a ajuda, para a tela dizer o que fazer.
      if (erro instanceof ErroMotor) return enviarJson(res, 400, { erro: erro.message, tipo: erro.tipo, ...(erro.ajuda ? { ajuda: erro.ajuda } : {}) });
      throw erro;
    }
  }

  /** As IAs de terminal: instalar, entrar e escolher a cópia. */
  async function tratarClis(acao: string, corpo: Record<string, unknown>): Promise<unknown> {
    const cli = CLIS.find((c) => c === corpo.cli);
    if (acao === "procurar") return { clis: await clis.procurarTodos() };
    if (!cli) throw new ErroHttp(400, "Diga qual IA: codex, claude_code, antigravity ou grok.");
    if (acao === "instalar") return { instalacao: clis.instalar(cli, { atualizar: corpo.atualizar === true }) };
    if (acao === "cancelar") {
      clis.cancelarInstalacao(cli);
      return { cli: clis.estado(cli) };
    }
    if (acao === "usar") return { cli: await comErro400(() => clis.usar(cli, textoDe(corpo.caminho))) };
    if (acao === "entrar") {
      // O Codex entra pelo app-server: o painel abre o endereço no navegador.
      if (cli === "codex") {
        await clis.procurar("codex");
        return { login: { fase: "esperando", url: (await ias.entrarNoCodex()).authUrl, abreSozinho: false, pedeCodigo: false } };
      }
      return { login: await comErro400(() => clis.entrar(cli)) };
    }
    if (cli === "codex") throw new ErroHttp(400, "O Codex não pede código nem terminal.");
    if (acao === "codigo") return { login: await comErro400(() => clis.codigo(cli, textoDe(corpo.codigo))) };
    if (acao === "terminal") return { login: clis.entrarNoTerminal(cli) };
    throw new ErroHttp(404, "Não encontrado.");
  }

  // ── as outras conexões ──
  async function tratarConexoes(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const partes = caminho.slice("/api/conexoes".length).split("/").filter(Boolean).map(decodeURIComponent);
    if (req.method === "GET" && !partes.length) {
      const email = lerConfig<{ email?: ContaEmail }>(dados).email;
      const gh = lerConfig<{ github?: { login: string } }>(dados).github;
      return enviarJson(res, 200, {
        email: { conectada: !!contaEmail(), conta: email ?? null, google: { configurado: !!clienteGoogle(), embutido: googleEmbutido() } },
        github: { conectado: cofre.chave("github_api") !== undefined, login: gh?.login ?? null },
        google: { conectado: !!google.conta(), conta: google.conta() ?? null, cliente_configurado: google.clienteConfigurado(), configuracao_rapida: google.CONFIGURACAO_RAPIDA },
        busca: { conectada: cofre.chave("tavily") !== undefined },
        mcp: mcp.servidores().map((s) => ({ nome: s.nome, tipo: s.tipo, confiavel: s.confiavel, precisa_entrar: mcp.precisaEntrar(s.nome) })),
      });
    }
    if (req.method !== "POST" || partes.length !== 2 || partes[1] !== "testar") throw new ErroHttp(404, "Não encontrado.");
    const id = partes[0]!;
    try {
      let detalhe: string;
      if (id === "google") detalhe = await google.testar();
      else if (id === "email") {
        const c = contaEmail();
        if (!c) throw new Error("A conta de e-mail não está conectada.");
        if (c.conta.tipo === "google") {
          const cliente = clienteGoogle();
          const credencial = lerCredencialGoogle(c.senha);
          if (!cliente || !credencial) throw new Error("O login com o Google precisa ser feito de novo.");
          await testarGoogle(cliente, credencial, op.buscar);
          detalhe = "O Google respondeu.";
        } else {
          await testarContaEmail(c.conta, c.senha, op.criarTransporte);
          detalhe = `O servidor ${c.conta.host} aceitou o login.`;
        }
      } else if (id === "busca") {
        const r = await buscarNaWeb("hubagentes teste de conexão", { chave: cofre.chave("tavily"), ...(op.buscar ? { buscar: op.buscar } : {}) });
        detalhe = `A busca respondeu (${r.resultados.length} resultados, ${r.fonte}).`;
      } else if (id === "github") {
        const token = cofre.chave("github_api");
        if (!token) throw new Error("O GitHub não está conectado.");
        const eu = (await chamarGithub(token, "GET", "/user", undefined, op.buscar)) as { login?: string };
        detalhe = `O GitHub respondeu: conta ${eu.login ?? "?"}.`;
      } else if (id.startsWith("mcp:")) {
        const nome = id.slice(4);
        if (mcp.precisaEntrar(nome)) throw new Error(`O ${nome} pede login: clique em Entrar.`);
        const delas = (await mcp.ferramentas()).filter((f) => f.servidor.nome === nome);
        if (!delas.length) throw new Error(`O servidor ${nome} não respondeu com ferramentas.`);
        detalhe = `${nome} respondeu: ${delas.map((f) => f.nomeOriginal).join(", ")}.`;
      } else throw new ErroHttp(404, "Conexão desconhecida.");
      return enviarJson(res, 200, { ok: true, detalhe });
    } catch (erro) {
      if (erro instanceof ErroHttp) throw erro;
      return enviarJson(res, 200, { ok: false, detalhe: erro instanceof Error ? erro.message : String(erro) });
    }
  }

  async function tratarGoogle(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const acao = caminho.slice("/api/google".length);
    const estado = () => ({
      conectado: !!google.conta(),
      conta: google.conta(),
      cliente_configurado: google.clienteConfigurado(),
      configuracao_rapida: google.CONFIGURACAO_RAPIDA,
      ferramentas: google.ferramentas().map((f) => ({ id: f.id, nome: f.nome, servico: f.servico, categoria: f.categoria })),
    });
    if (req.method === "GET" && acao === "") return enviarJson(res, 200, estado());
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    const corpo = objeto(await lerCorpo(req));
    try {
      if (acao === "/cliente") google.configurarCliente(textoDe(corpo.id), textoDe(corpo.segredo));
      else if (acao === "/entrar") {
        const agora = Date.now();
        for (const [chave, p] of loginsGoogleMcp) if (agora - p.criado > 10 * 60_000) loginsGoogleMcp.delete(chave);
        const { url, pendente } = google.comecarLogin(`http://127.0.0.1:${porta}/oauth/google-mcp`);
        loginsGoogleMcp.set(pendente.estado, pendente);
        return enviarJson(res, 200, { url });
      } else if (acao === "/desconectar") await google.desconectar();
      else throw new ErroHttp(404, "Não encontrado.");
    } catch (erro) {
      if (erro instanceof ErroHttp) throw erro;
      throw new ErroHttp(400, erro instanceof Error ? erro.message : String(erro));
    }
    avisarIa();
    return enviarJson(res, 200, estado());
  }

  async function voltaDoMcp(url: URL, res: ServerResponse) {
    const pagina = (titulo: string, texto: string, ok: boolean) => paginaDeVolta(res, titulo, texto, ok);
    if (url.searchParams.get("error")) return pagina("Login cancelado", `O serviço não liberou o acesso. Volte ao ${NOME_DO_APP} e tente de novo quando quiser.`, false);
    try {
      const nome = await mcpOAuth.voltar(url.searchParams.get("state") ?? "", url.searchParams.get("code") ?? "", url.searchParams.get("iss"));
      const titulo = (SERVIDORES_PRONTOS as Record<string, { titulo: string }>)[nome]?.titulo ?? nome;
      const n = await mcp.depoisDoLogin(nome).catch(() => undefined);
      avisarIa();
      return n === undefined
        ? pagina("Quase lá", `Você entrou no ${titulo}, mas ele não respondeu com as ferramentas agora. Volte ao ${NOME_DO_APP} e use Testar em Ferramentas.`, true)
        : pagina("Pronto", `O ${titulo} está ligado ao ${NOME_DO_APP} (${n === 1 ? "1 ferramenta" : `${n} ferramentas`}). Pode fechar esta aba e voltar.`, true);
    } catch (erro) {
      return pagina("Não deu certo", erro instanceof Error ? erro.message : String(erro), false);
    }
  }

  async function voltaDoGoogleMcp(url: URL, res: ServerResponse) {
    const pagina = (titulo: string, texto: string, ok: boolean) => paginaDeVolta(res, titulo, texto, ok);
    const chave = url.searchParams.get("state") ?? "";
    const pendente = loginsGoogleMcp.get(chave);
    loginsGoogleMcp.delete(chave);
    if (url.searchParams.get("error")) return pagina("Login cancelado", `O Google não liberou o acesso. Volte ao ${NOME_DO_APP} e tente de novo quando quiser.`, false);
    if (!pendente || Date.now() - pendente.criado > 10 * 60_000) return pagina("Este login não vale mais", `Volte ao ${NOME_DO_APP} e clique em Entrar com o Google de novo.`, false);
    try {
      const conta = await google.terminarLogin(pendente, url.searchParams.get("code") ?? "");
      await google.atualizarFerramentas().catch(() => undefined);
      avisarIa();
      return pagina("Pronto", `O Gmail, a Agenda e o Drive de ${conta.email} estão ligados ao ${NOME_DO_APP}. Pode fechar esta aba e voltar.`, true);
    } catch (erro) {
      return pagina("Não deu certo", erro instanceof Error ? erro.message : String(erro), false);
    }
  }

  async function voltaDoGoogle(url: URL, res: ServerResponse) {
    const pagina = (titulo: string, texto: string, ok: boolean) => paginaDeVolta(res, titulo, texto, ok);
    const estado = url.searchParams.get("state") ?? "";
    const pendente = loginsGoogle.get(estado);
    loginsGoogle.delete(estado);
    if (url.searchParams.get("error")) return pagina("Login cancelado", `O Google não liberou o acesso. Volte ao ${NOME_DO_APP} e tente de novo quando quiser.`, false);
    if (!pendente || Date.now() - pendente.criado > 10 * 60_000) return pagina("Este login não vale mais", `Volte ao ${NOME_DO_APP} e clique em Entrar com o Google de novo.`, false);
    const cliente = clienteGoogle();
    if (!cliente) return pagina("Falta configurar o Google", "O ID do cliente OAuth sumiu da configuração. Configure de novo em Ferramentas.", false);
    try {
      const { email, refresh } = await terminarLogin(cliente, pendente, url.searchParams.get("code") ?? "", op.buscar);
      cofre.guardar("email", JSON.stringify({ refresh, ...(cliente.segredo ? { segredo: cliente.segredo } : {}) }));
      mudarConfig(dados, { email: { tipo: "google", cliente_id: cliente.id, host: "gmail.googleapis.com", porta: 443, seguro: true, usuario: email } satisfies ContaEmail });
      avisarIa();
      return pagina("Pronto", `O ${NOME_DO_APP} já envia pelo Gmail de ${email}, sempre com a sua confirmação. Pode fechar esta aba e voltar.`, true);
    } catch (erro) {
      return pagina("Não deu certo", erro instanceof Error ? erro.message : String(erro), false);
    }
  }

  /**
   * D129: GET /api/fluxos (a lista, sem as chaves); POST /api/fluxos/adicionar {nome, url, descricao,
   * confiavel, chave?} (o mesmo nome troca o que já existe); POST /api/fluxos/remover {id}.
   */
  async function tratarFluxos(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const acao = caminho.slice("/api/fluxos".length);
    if (acao === "" && req.method === "GET") return enviarJson(res, 200, { fluxos: fluxos.lista() });
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    const corpo = objeto(await lerCorpo(req));
    try {
      if (acao === "/adicionar") {
        fluxos.adicionar({
          nome: textoDe(corpo.nome),
          url: textoDe(corpo.url),
          descricao: textoDe(corpo.descricao),
          confiavel: corpo.confiavel === true,
          ...(typeof corpo.chave === "string" ? { chave: corpo.chave } : {}),
        });
      } else if (acao === "/remover") fluxos.remover(textoDe(corpo.id));
      else throw new ErroHttp(404, "Não encontrado.");
    } catch (erro) {
      if (erro instanceof ErroHttp) throw erro;
      return enviarJson(res, 400, { erro: erro instanceof Error ? erro.message : String(erro) });
    }
    return enviarJson(res, 200, { fluxos: fluxos.lista() });
  }

  /**
   * D130: GET /api/skills → as skills de cada IA na pasta pessoal e onde cada uma procura; com ?pasta=,
   * também as do projeto. POST /por {pasta, skill} copia uma delas para o projeto; POST /tirar
   * {pasta, dir} apaga uma que o hub pôs.
   */
  async function tratarSkills(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const acao = caminho.slice("/api/skills".length);
    if (acao === "" && req.method === "GET") {
      const pasta = new URL(req.url ?? "/", "http://localhost").searchParams.get("pasta") ?? "";
      return enviarJson(res, 200, {
        globais: skills.globais(),
        lugares: skills.lugares(),
        ...(pasta ? { projeto: await comErro400(() => skills.doProjeto(pasta)) } : {}),
      });
    }
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    const corpo = objeto(await lerCorpo(req));
    if (acao === "/por") return enviarJson(res, 200, { projeto: await comErro400(() => skills.por(textoDe(corpo.pasta), textoDe(corpo.skill))) });
    if (acao === "/tirar") return enviarJson(res, 200, { projeto: await comErro400(() => skills.tirar(textoDe(corpo.pasta), textoDe(corpo.dir))) });
    throw new ErroHttp(404, "Não encontrado.");
  }

  async function tratarIntegracoes(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const corpo = req.method === "POST" ? objeto(await lerCorpo(req)) : {};
    const texto = (k: string) => textoDe(corpo[k]);
    const falha = (erro: unknown) => enviarJson(res, 400, { erro: erro instanceof Error ? erro.message : String(erro) });

    if (caminho.startsWith("/api/email")) {
      const acao = caminho.slice("/api/email".length);
      const conta = () => lerConfig<{ email?: ContaEmail }>(dados).email;
      if (acao === "/google/cliente") {
        const id = texto("id");
        if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) return falha(new Error("O ID do cliente termina em .apps.googleusercontent.com: confira no Google Cloud."));
        mudarConfig(dados, { google: { cliente_id: id } });
        if (texto("segredo")) cofre.guardar("google_cliente", texto("segredo"));
        else cofre.apagar("google_cliente");
        return enviarJson(res, 200, { configurado: true });
      }
      if (acao === "/google/entrar") {
        const cliente = clienteGoogle();
        if (!cliente) return falha(new Error("Configure o login com o Google primeiro (o ID do cliente OAuth)."));
        const agora = Date.now();
        for (const [estado, p] of loginsGoogle) if (agora - p.criado > 10 * 60_000) loginsGoogle.delete(estado);
        const { url, pendente } = comecarLogin(cliente, `http://127.0.0.1:${porta}/oauth/google`);
        loginsGoogle.set(pendente.estado, pendente);
        return enviarJson(res, 200, { url });
      }
      if (acao === "/conectar") {
        const nova: ContaEmail = {
          host: texto("host"),
          porta: Number(corpo.porta) || 465,
          seguro: corpo.seguro !== false,
          usuario: texto("usuario"),
          ...(texto("remetente") ? { remetente: texto("remetente") } : {}),
        };
        if (!nova.host || !nova.usuario || !texto("senha")) return falha(new Error("Preencha o servidor, o usuário e a senha."));
        try {
          await testarContaEmail(nova, texto("senha"), op.criarTransporte);
        } catch (erro) {
          return falha(erro);
        }
        cofre.guardar("email", texto("senha"));
        mudarConfig(dados, { email: nova });
      } else if (acao === "/desconectar") {
        const credencial = conta()?.tipo === "google" ? lerCredencialGoogle(cofre.chave("email") ?? "") : undefined;
        if (credencial) await revogarGoogle(credencial, op.buscar);
        cofre.apagar("email");
        mudarConfig(dados, { email: undefined });
      } else if (acao !== "" || req.method !== "GET") {
        throw new ErroHttp(404, "Não encontrado.");
      }
      avisarIa();
      const c = conta();
      return enviarJson(res, 200, { conectada: !!c && cofre.chave("email") !== undefined, conta: c ?? null, google: { configurado: !!clienteGoogle(), embutido: googleEmbutido() } });
    }

    if (caminho.startsWith("/api/github")) {
      const acao = caminho.slice("/api/github".length);
      if (acao === "/conectar") {
        try {
          const usuario = (await chamarGithub(texto("token"), "GET", "/user", undefined, op.buscar)) as { login?: string };
          cofre.guardar("github_api", texto("token"));
          mudarConfig(dados, { github: { login: usuario.login ?? "" } });
        } catch (erro) {
          return falha(erro);
        }
      } else if (acao === "/desconectar") {
        cofre.apagar("github_api");
        mudarConfig(dados, { github: undefined });
      } else if (acao !== "" || req.method !== "GET") {
        throw new ErroHttp(404, "Não encontrado.");
      }
      avisarIa();
      const gh = lerConfig<{ github?: { login: string } }>(dados).github;
      return enviarJson(res, 200, { conectado: cofre.chave("github_api") !== undefined, login: gh?.login ?? null });
    }

    // Os servidores MCP de fora (as ferramentas deles vão para as IAs, com a confirmação do hub).
    const acao = caminho.slice("/api/mcp".length);
    if (acao !== "" && req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    let entrar: string | undefined;
    const cadastrado = (nome: string) => {
      if (!mcp.servidores().some((s) => s.nome === nome)) throw new Error(`O servidor MCP ${nome || "(sem nome)"} não está cadastrado.`);
    };
    try {
      if (acao === "/adicionar") {
        const servidor: ServidorMcp = {
          nome: texto("nome"),
          tipo: corpo.tipo === "http" ? "http" : "stdio",
          confiavel: corpo.confiavel === true,
          ...(corpo.tipo === "http"
            ? { url: texto("url"), ...(corpo.oauth === true ? { oauth: true } : {}) }
            : { comando: texto("comando"), args: Array.isArray(corpo.args) ? (corpo.args as unknown[]).map(String) : [] }),
        };
        await mcp.adicionar(servidor);
        if (servidor.tipo === "http" && texto("cliente_id")) {
          mcpOAuth.configurarCliente(servidor.nome, texto("cliente_id"), texto("cliente_segredo"));
          await mcp.sair(servidor.nome);
        }
        if (mcp.precisaEntrar(servidor.nome)) entrar = (await mcp.entrar(servidor.nome)).url;
      } else if (acao === "/entrar") {
        cadastrado(texto("nome"));
        entrar = (await mcp.entrar(texto("nome"))).url;
      } else if (acao === "/sair") {
        cadastrado(texto("nome"));
        await mcp.sair(texto("nome"));
      } else if (acao === "/cliente") {
        cadastrado(texto("nome"));
        mcpOAuth.configurarCliente(texto("nome"), texto("cliente_id"), texto("cliente_segredo"));
        await mcp.sair(texto("nome"));
      } else if (acao === "/remover") {
        await mcp.remover(texto("nome"));
      } else if (acao !== "" || req.method !== "GET") {
        throw new ErroHttp(404, "Não encontrado.");
      }
    } catch (erro) {
      if (erro instanceof ErroHttp) throw erro;
      return falha(erro);
    }
    if (acao) avisarIa();
    const ferramentas = await mcp.ferramentas().catch(() => []);
    return enviarJson(res, 200, {
      servidores: mcp.servidores().map((s) => ({
        ...s,
        ferramentas: ferramentas.filter((f) => f.servidor.nome === s.nome).map((f) => f.nomeOriginal),
        precisa_entrar: mcp.precisaEntrar(s.nome),
        cliente_proprio: s.tipo === "http" && mcpOAuth.clienteGuardado(s.nome),
      })),
      retorno: mcpOAuth.retorno(),
      prontos: Object.values(SERVIDORES_PRONTOS),
      ...(entrar ? { entrar } : {}),
    });
  }

  async function tratarBusca(caminho: string, req: IncomingMessage, res: ServerResponse) {
    if (req.method === "POST" && caminho.endsWith("/conectar")) {
      const chave = textoDe(objeto(await lerCorpo(req)).chave);
      if (!chave) throw new ErroHttp(400, "Cole a chave da Tavily.");
      try {
        await buscarNaTavily("hubagentes teste de conexão", chave, op.buscar);
      } catch (erro) {
        return enviarJson(res, 400, { erro: erro instanceof Error ? erro.message : String(erro) });
      }
      cofre.guardar("tavily", chave);
    } else if (req.method === "POST" && caminho.endsWith("/desconectar")) {
      cofre.apagar("tavily");
    } else if (req.method !== "GET") {
      throw new ErroHttp(405, "Método não permitido.");
    }
    const conectada = cofre.chave("tavily") !== undefined;
    const fonte = conectada ? "Tavily" : process.env.HUBAGENTES_TAVILY_SEM_CHAVE !== "0" ? "Tavily (sem conta)" : "DuckDuckGo";
    return enviarJson(res, 200, { conectada, fonte });
  }

  async function tratarAtualizacao(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const atual = { versao_atual: VERSAO, canal: canalDaVersao() };
    if (!op.atualizacao) return enviarJson(res, 200, { ...atual, disponivel: false, estado: "parada" });
    if (req.method === "POST" && caminho.endsWith("/procurar")) {
      void op.atualizacao.procurar();
    } else if (req.method === "POST" && caminho.endsWith("/instalar")) {
      if (op.atualizacao.estado().estado !== "pronta") throw new ErroHttp(409, "Ainda não há atualização pronta para instalar.");
      const rodando = Object.values(sessoes.estado()).reduce((n, v) => n + Object.keys(v.trabalhos).length, 0);
      if (rodando) throw new ErroHttp(409, `${rodando === 1 ? "Uma etapa está" : `${rodando} etapas estão`} rodando: a atualização espera terminar (ou pare a execução).`);
      enviarJson(res, 200, { ...atual, disponivel: true, ...op.atualizacao.estado(), instalando: true });
      setTimeout(() => op.atualizacao?.instalar(), 300);
      return;
    } else if (req.method !== "GET") {
      throw new ErroHttp(405, "Método não permitido.");
    }
    return enviarJson(res, 200, { ...atual, disponivel: true, ...op.atualizacao.estado() });
  }

  /** O visualizador: abre arquivos das pastas das conversas (e da pasta do hub). */
  function podeAbrir(caminho: string): boolean {
    const raizes = [pastaSaidas, ...sessoes.lista().flatMap((s) => (s.pasta ? [s.pasta] : []))].map((p) => real(resolve(p)));
    const alvo = real(resolve(caminho));
    if (permissoes.decidir("ler", alvo).tipo === "negar") return false;
    return raizes.some((r) => alvo === r || alvo.startsWith(r + sep));
  }

  function servirArquivo(caminho: string, res: ServerResponse) {
    if (!op.pastaHud) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("O HUD ainda não foi gerado. Rode: npm run build");
    }
    const raiz = resolve(op.pastaHud);
    let alvo = resolve(raiz, `.${decodeURIComponent(caminho)}`);
    if (alvo !== raiz && !alvo.startsWith(raiz + sep)) throw new ErroHttp(403, "Caminho fora do HUD.");
    if (existsSync(alvo) && statSync(alvo).isDirectory()) alvo = join(alvo, "index.html");
    if (!existsSync(alvo)) alvo = join(raiz, "index.html");
    const eIndice = alvo.endsWith("index.html");
    res.writeHead(200, {
      "Content-Type": TIPOS[extname(alvo)] ?? "application/octet-stream",
      "Cache-Control": eIndice ? "no-cache" : "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(readFileSync(alvo));
  }

  const servidor = createServer(async (req, res) => {
    try {
      if (!hostsPermitidos().has(req.headers.host ?? "")) throw new ErroHttp(403, "Host não permitido.");
      const origem = req.headers.origin;
      if (origem && !origemPermitida(origem)) throw new ErroHttp(403, "Origem não permitida.");

      const { pathname } = new URL(req.url ?? "/", "http://localhost");
      const em = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
      if (pathname === "/mcp") return await tratarMcp(req, res);
      if (pathname.startsWith(PREFIXO_DO_GATEWAY)) return await gateway.tratar(req, res, req.method === "POST" ? await lerCorpo(req) : undefined);
      if (pathname === "/api/eventos") return abrirEventos(req, res);
      if (pathname === "/api/versao") return enviarJson(res, 200, { versao: VERSAO, canal: canalDaVersao(), formato: FORMATO_DO_HUB, desktop: !!op.atualizacao });
      if (em("/api/sessoes")) return await tratarSessoes(pathname, req, res);
      if (pathname.startsWith("/api/pedidos/") && req.method === "POST") {
        const corpo = objeto(await lerCorpo(req));
        await comErro400(() => sessoes.responder(decodeURIComponent(pathname.slice("/api/pedidos/".length)), corpo.permitir === true, corpo.tudo === true));
        return enviarJson(res, 200, { ok: true });
      }
      if (pathname === "/api/resumo" && req.method === "GET") {
        const desde = new URL(req.url ?? "/", "http://localhost").searchParams.get("desde") ?? "";
        const vivo = sessoes.estado();
        // Só as conversas com um plano guardado, que já rodaram e mudaram no período, têm os eventos lidos.
        const linhas = banco
          .sessoes(1_000)
          .filter((s) => s.plano && s.execucoes > 0 && (s.atualizada_em > desde || vivo[s.id]))
          .flatMap((s) => linhaDoResumo(s, banco.eventos(s.id), desde, !!vivo[s.id]?.pedidos.length) ?? []);
        return enviarJson(res, 200, { linhas: ordenarResumo(linhas) });
      }
      if (pathname === "/api/entregas" && req.method === "GET") return enviarJson(res, 200, canaisDeEntrega());
      if (em("/api/fluxos")) return await tratarFluxos(pathname, req, res);
      if (em("/api/skills")) return await tratarSkills(pathname, req, res);
      if (em("/api/gatilhos")) return await tratarGatilhos(pathname, req, res);
      if (em("/api/projetos")) return await tratarProjetos(pathname, req, res);
      if (em("/api/pastas")) return await tratarPastas(pathname, req, res);
      if (em("/api/ia")) return await tratarIa(pathname, req, res);
      if (em("/api/conexoes")) return await tratarConexoes(pathname, req, res);
      if (em("/api/google")) return await tratarGoogle(pathname, req, res);
      if (em("/api/email") || em("/api/github") || em("/api/mcp")) return await tratarIntegracoes(pathname, req, res);
      if (em("/api/busca")) return await tratarBusca(pathname, req, res);
      if (em("/api/atualizacao")) return await tratarAtualizacao(pathname, req, res);
      if (pathname === "/oauth/google" && req.method === "GET") return await voltaDoGoogle(new URL(req.url ?? "/", "http://localhost"), res);
      if (pathname === "/oauth/google-mcp" && req.method === "GET") return await voltaDoGoogleMcp(new URL(req.url ?? "/", "http://localhost"), res);
      if (pathname === "/oauth/mcp" && req.method === "GET") return await voltaDoMcp(new URL(req.url ?? "/", "http://localhost"), res);
      if (pathname === "/api/diagnostico" && req.method === "GET") {
        return enviarJson(
          res,
          200,
          montarDiagnostico({
            banco,
            ias: () => ias.estado(),
            ferramentas: () => ({ busca: cofre.chave("tavily") !== undefined, email: contaEmail()?.conta.tipo === "google" ? "google" : contaEmail() ? "smtp" : "nenhum", github: cofre.chave("github_api") !== undefined, mcp: mcp.servidores().length }),
            ...(op.atualizacao ? { atualizacao: () => op.atualizacao?.estado() } : {}),
            desktop: !!op.atualizacao,
          }),
        );
      }
      if (pathname === "/api/anexos") {
        if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
        let nome = "";
        try {
          nome = decodeURIComponent(String(req.headers["x-nome"] ?? "")).trim().slice(0, 200);
        } catch {
          throw new ErroHttp(400, "Nome de arquivo inválido.");
        }
        if (!nome) throw new ErroHttp(400, "Diga o nome do arquivo (cabeçalho X-Nome).");
        const bytes = await lerBytes(req, LIMITE_ANEXO);
        if (!bytes.length) throw new ErroHttp(400, "O arquivo está vazio.");
        return enviarJson(res, 200, { ...guardarAnexo(dados, nome, bytes), nome });
      }
      if (pathname === "/api/arquivo/abrir" && req.method === "POST") {
        const corpo = objeto(await lerCorpo(req));
        return enviarJson(
          res,
          200,
          await comErro400(async () => {
            const alvo = sessoes.paraAbrir(textoDe(corpo.sessao), textoDe(corpo.caminho));
            // Um programa ou script feito por uma IA não roda com um clique: aparece na pasta dele.
            const mostrar = corpo.mostrar === true || !alvo.abre;
            await (op.abrirArquivo ?? abrirNoComputador)(alvo.caminho, { mostrar });
            return { ok: true, mostrou: mostrar && !alvo.pasta, nome: basename(alvo.caminho) };
          }),
        );
      }
      if ((pathname === "/api/arquivo" || pathname === "/api/arquivo/bruto") && req.method === "GET") {
        const pedido = new URL(req.url ?? "/", "http://localhost").searchParams.get("caminho") ?? "";
        if (!pedido || !isAbsolute(pedido) || !podeAbrir(pedido)) throw new ErroHttp(403, "Este arquivo está fora das pastas das conversas.");
        const caminho = resolve(pedido);
        let bytes: Buffer;
        try {
          if (statSync(caminho).size > 20 * 1024 * 1024) throw new ErroHttp(413, "O arquivo passa de 20 MB.");
          bytes = readFileSync(caminho);
        } catch (erro) {
          if (erro instanceof ErroHttp) throw erro;
          throw new ErroHttp(404, "Não achei o arquivo (ele pode ter sido movido ou apagado).");
        }
        const nome = basename(caminho);
        if (pathname === "/api/arquivo/bruto") {
          res.writeHead(200, { "Content-Type": tipoDoArquivo(nome), "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`, "Cache-Control": "no-store" });
          res.end(bytes);
          return;
        }
        if (/\.(svg|png|jpe?g|webp)$/i.test(nome)) return enviarJson(res, 200, { nome, caminho, texto: "", imagem: true });
        try {
          const lido = lerArquivo(nome, new Uint8Array(bytes));
          return enviarJson(res, 200, { nome, caminho, texto: lido.texto, ...(lido.aviso ? { aviso: lido.aviso } : {}) });
        } catch (erro) {
          return enviarJson(res, 200, { nome, caminho, texto: "", aviso: erro instanceof Error ? erro.message : String(erro) });
        }
      }
      if (req.method === "GET" || req.method === "HEAD") return servirArquivo(pathname, res);
      throw new ErroHttp(404, "Não encontrado.");
    } catch (erro) {
      const status = erro instanceof ErroHttp ? erro.status : erro instanceof ErroMotor ? 400 : 500;
      if (status === 500) console.error("Erro no servidor:", erro);
      if (!res.headersSent) {
        enviarJson(res, status, { erro: erro instanceof Error ? erro.message : String(erro), ...(erro instanceof ErroMotor ? { tipo: erro.tipo, ...(erro.ajuda ? { ajuda: erro.ajuda } : {}) } : {}) });
      } else res.end();
    }
  });

  await new Promise<void>((pronto, falha) => {
    servidor.once("error", (erro: NodeJS.ErrnoException) =>
      falha(erro.code === "EADDRINUSE" ? new Error(`A porta ${op.porta} já está em uso: talvez o hub já esteja rodando. Para outra porta: --porta 4322`) : erro),
    );
    servidor.listen(op.porta, host, pronto);
  });
  porta = (servidor.address() as AddressInfo).port;

  // ── o agendador e os gatilhos ──
  let agenda: NodeJS.Timeout | undefined;
  if (op.agendar !== false) {
    const conferir = () => {
      try {
        const comecadas = sessoes.conferirAgendas();
        if (comecadas.length) console.log(`Agendamento: ${comecadas.length} execução(ões) começaram.`);
      } catch (erro) {
        console.error("Agendador:", erro instanceof Error ? erro.message : erro);
      }
      void gatilhos.conferir().catch((erro) => console.error("Gatilhos:", erro instanceof Error ? erro.message : erro));
    };
    conferir();
    agenda = setInterval(conferir, op.intervaloAgenda ?? 30_000);
  }
  // Logo ao ligar, onde cada IA de terminal está (a cópia que o hub roda fica guardada).
  const procuraInicial = op.agendar === false ? undefined : setTimeout(() => void clis.procurarTodos().catch(() => undefined), 1500);

  return {
    url: urlHud(),
    porta,
    async fechar() {
      clearInterval(agenda);
      clearTimeout(procuraInicial);
      clearTimeout(esperaAviso);
      sessoes.fechar();
      clis.parar();
      await mcp.fechar();
      await google.fechar();
      clearInterval(batimento);
      for (const o of ouvintes) o.end();
      await Promise.all([...transportes.values()].map((t) => t.close()));
      await new Promise<void>((fim) => {
        servidor.close(() => fim());
        servidor.closeAllConnections();
      });
      banco.fechar();
    },
  };
}
