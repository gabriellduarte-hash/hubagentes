/**
 * Servidor local do hub (só em 127.0.0.1):
 *
 *   /              o HUD (arquivos de pacotes/hud/dist)
 *   /api/espaco    GET: o estado inteiro; PATCH: mudanças do HUD, seção a seção
 *   /api/eventos   SSE: avisa a revisão nova quando algo muda (inclusive pelo processo MCP)
 *                  e "ia" quando uma IA começa, termina ou para uma etapa
 *   /api/ia        as IAs (D25): conexões (sem as chaves), trabalhos e falhas;
 *                  POST /api/ia/conectar, /desconectar, /testar, /tentar, /trocar, /interromper, /permitir, /planejar, /roteiro, /codex/entrar;
 *                  GET /api/ia/modelos, /api/ia/detectar (Codex e Ollama no computador);
 *                  POST /api/ia/ollama/baixar {modelo} e /ollama/cancelar, GET /ollama/baixar (progresso)
 *   /api/permissoes as pastas que as IAs podem usar (etapa 3); POST /pastas e /remover
 *   /api/projetos  Etapa 15: POST {nome, pasta} cria; GET /<id>/documentos; POST /<id>/renomear,
 *                  /<id>/remover, /<id>/propostas/<proposta>/aceitar e /descartar
 *   /api/historico Etapa 16: GET ?q=palavras[&projeto=id] procura nas entregas, pedidos, notas e documentos
 *   /api/operacoes Etapa 19: GET (operações e as tarefas que começam sozinhas), POST cria; /<id>/pausar, /ativar, /remover, /verificar
 *   /api/conexoes  Etapa 20: GET (conexões, diagnóstico e o registro das ferramentas); POST /<id>/testar
 *   /api/auditoria Etapa 20: GET as chamadas de ferramenta, com filtro
 *   /api/google    D64: o Google pelos servidores MCP (o cliente da pessoa): GET; POST /cliente,
 *                  /entrar, /desconectar. A volta do login é /oauth/google-mcp
 *   /api/consumo   o que a equipe gastou hoje e no mês, e os limites (etapa 4); POST /limites
 *   /api/desempenho  como a equipe está indo (D40): ?dias=7
 *   /api/busca     a busca na web (D41: funciona sem conta, pelo DuckDuckGo): a Tavily (opcional)
 *                  está conectada?; POST /testar (uma busca de verdade), /conectar e /desconectar
 *   /api/email     a conta de e-mail (etapa 8): POST /conectar, /desconectar, /enviar-saida;
 *                  D45: POST /google/cliente (o cliente OAuth), /google/entrar (a URL de login)
 *   /oauth/google  a volta do login do Google (PKCE e state de uso único)
 *   /api/github    o token do GitHub (etapa 8): POST /conectar, /desconectar
 *   /api/mcp       servidores MCP de fora (etapa 8): POST /adicionar, /remover
 *   /api/anexos    POST: o original de um arquivo anexado ao pedido (D35), nome em X-Nome
 *   /mcp           MCP por HTTP (Streamable HTTP, com sessão)
 *   /mcp/etapa/<token>  Tool Gateway (D39): as ferramentas de uma etapa para o Claude Code (sem sessão)
 *
 * Segurança: só responde a Host localhost/127.0.0.1 na porta certa (contra "DNS rebinding")
 * e recusa requisições vindas de páginas de outra origem.
 */
import { type Copias, criarCopias } from "./copias";
import { randomUUID } from "node:crypto";
import { existsSync, type FSWatcher, readFileSync, realpathSync, statSync, watch } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, extname, isAbsolute, join, resolve, sep } from "node:path";
import { aprovacoesDaTarefa, assuntoDaSaida, type Buscar, type Catalogo, canalDaVersao, type Desempenho, descreverAcao, descreverAgendamento, descreverGatilho, descreverGatilhoDaTarefa, emailDaSaida, emailsNoTexto, ErroHub, ErroMotor, htmlParaImprimir, iasParaComparar, lerArquivo, nomeCurto, nomeDeArquivo, numerosDaConversa, pedeAjuste, ProvedorMotor, registrarNaTarefa, tarefaDoGatilho, tarefasQueComecamSozinhas, tipoDeIa, tituloDaParte, VERSAO, vidaNova } from "@hubagentes/nucleo";
import type { PacotesNativos } from "@hubagentes/nucleo/node";
import { criarCodigoDasExtensoes, type Isolamento } from "@hubagentes/sdk";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { conferirAgendas } from "./agendador";
import { guardarAnexo, LIMITE_ANEXO } from "./anexos";
import { type Armazem, FORMATO_DO_BANCO, type Mudanca } from "./armazem";
import { curto, figurasDaTarefa } from "./caixa";
import { type Cofre, credencialDoCofre, criarCofre } from "./cofre";
import { type AcaoNoPacote, criarExtensoes, PrecisaDeConsentimento } from "./extensoes";
import { criarServidorMcp } from "./ferramentas";
import { criarCodex } from "./codex";
import { criarAntigravity } from "./antigravity";
import { criarClaudeCode } from "./claude-code";
import { CLIS, criarClis, type OpcoesClis } from "./clis";
import { criarGateway, PREFIXO_DO_GATEWAY } from "./gateway";
import { criarIa } from "./ia";
import { clienteGoogleEmbutido, comecarLogin, type LoginPendente, lerCredencialGoogle, revogarGoogle, terminarLogin, testarGoogle } from "./google";
import { chamarGithub, type ContaEmail, enviarEmail, lerConfig, mudarConfig, testarContaEmail } from "./integracoes";
import { criarClientesMcp, type ServidorMcp } from "./mcp-cliente";
import { criarOAuthMcp, SERVIDORES_PRONTOS } from "./mcp-oauth";
import { gravarLimites, inicios, lerLimites } from "./limites";
import { criarPermissoes, type Permissoes } from "./permissoes";
import { montarDiagnostico } from "./diagnostico";
import { criarTelemetria } from "./telemetria";
import { buscarNaTavily, buscarNaWeb } from "./web";
import { pastaDeSaidasPadrao, salvarArquivosPendentes } from "./saidas";
import { buscarNoHistorico } from "./historico";
import { criarAprendiz } from "./autonomia";
import { criarOperador, tarefasDaOperacao } from "./operacoes";
import { auditoria, montarConexoes, registroDeFerramentas } from "./conexoes";
import { criarGoogleMcp } from "./google-mcp";
import { acharProjeto, criarProjeto, decidirProposta, listarDocumentos, removerProjeto, renomearProjeto } from "./projetos";
import { confirmarEnvio, consultarEnvio, enviarUmaVez, ErroDeEnvioIncerto, quandoFoi } from "./envios";

export interface OpcoesHttp {
  /** Etapa 33: a cópia das pastas (os testes trocam o Git). */
  copias?: Copias;
  armazem: Armazem;
  catalogo: Catalogo;
  /** 0 = qualquer porta livre (útil em testes). */
  porta: number;
  host?: string;
  /** Pasta com o build do HUD. Sem ela, só API e MCP. */
  pastaHud?: string | undefined;
  /** Liga o agendador (padrão: sim). */
  agendar?: boolean;
  intervaloAgenda?: number;
  pastaSaidas?: string | undefined;
  /** Onde ficam as chaves das IAs (padrão: cofre do sistema, ver cofre.ts). */
  cofre?: Cofre;
  /** As pastas autorizadas (padrão: `<dados>/permissoes.json`). */
  permissoes?: Permissoes;
  /** Para os testes simularem os provedores. */
  buscar?: Buscar;
  esperasIa?: readonly number[];
  /** Envio de e-mail simulado nos testes. */
  criarTransporte?: Parameters<typeof enviarEmail>[3];
  /** D46: a atualização sozinha, quando o hub roda dentro do app desktop (o app é quem atualiza). */
  atualizacao?: Atualizador;
  /** D53: imprimir HTML em PDF (o app desktop dá, com o Chromium dele). */
  gerarPdf?: (html: string) => Promise<Uint8Array>;
  /** D48: o destino dos dados de uso (nos testes; no app, vem de DESTINO_TELEMETRIA). */
  destinoTelemetria?: { url: string; chave: string };
  /** D64: os endereços dos servidores MCP do Google (nos testes, um servidor de mentira). */
  enderecosGoogle?: Partial<Record<"gmail" | "agenda" | "drive", string>>;
  /**
   * Etapa 12: os pacotes nativos, para o gerenciador de pacotes montar a equipe com os
   * instalados (padrão: as pastas do repositório; o app desktop passa as dele).
   */
  nativos?: () => Promise<PacotesNativos> | PacotesNativos;
  /** Etapa 13, para os testes: finge o que o computador garante ao rodar o código dos pacotes. */
  isolamento?: Isolamento;
  /** Etapa 42, para os testes: onde procurar as IAs de terminal e os instaladores de mentira. */
  opcoesClis?: Omit<OpcoesClis, "dados" | "aoMudar" | "aoEntrar"> | undefined;
}

/** O estado da atualização do app (D46), para o painel mostrar. */
export interface EstadoAtualizacao {
  estado: "parada" | "procurando" | "em_dia" | "baixando" | "pronta" | "erro";
  /** A versão nova, quando há. */
  versao?: string | undefined;
  /** De 0 a 100, enquanto baixa. */
  progresso?: number | undefined;
  erro?: string | undefined;
}

/** O que o app desktop dá ao hub para a atualização (D46). */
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
  // O worker do pdf.js (leitura de PDF anexado) é um módulo .mjs: sem este tipo, o navegador recusa.
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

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
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HUD de Criação</title><body style="font-family:system-ui,sans-serif;max-width:34rem;margin:15vh auto;padding:0 16px;line-height:1.5"><h1 style="font-size:1.3rem">${esc(titulo)}</h1><p>${esc(texto)}</p></body></html>`,
  );
}

function enviarJson(res: ServerResponse, status: number, corpo: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(corpo));
}

function erroJsonRpc(res: ServerResponse, status: number, mensagem: string) {
  enviarJson(res, status, { jsonrpc: "2.0", error: { code: -32000, message: mensagem }, id: null });
}

/** D53: o tipo de um arquivo pelo nome, para baixar pelo visualizador. */
const TIPOS_DE_ARQUIVO: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".eml": "message/rfc822",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
const tipoDoArquivo = (nome: string) => TIPOS_DE_ARQUIVO[extname(nome).toLowerCase()] ?? "application/octet-stream";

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

/** O corpo cru (um arquivo), até o limite. */
async function lerBytes(req: IncomingMessage, limite: number): Promise<Uint8Array> {
  const partes: Buffer[] = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += (parte as Buffer).length;
    if (tamanho > limite) throw new ErroHttp(413, "O anexo passa de 25 MB.");
    partes.push(parte as Buffer);
  }
  return new Uint8Array(Buffer.concat(partes));
}

export async function iniciarServidor(op: OpcoesHttp): Promise<ServidorHub> {
  const host = op.host ?? "127.0.0.1";
  let porta = op.porta;
  const sessoes = new Map<string, StreamableHTTPServerTransport>();
  const ouvintes = new Set<ServerResponse>();
  const pastaSaidas = op.pastaSaidas ?? pastaDeSaidasPadrao(op.armazem.pasta);
  /** Execução concluída pelo painel também ganha arquivos no computador. */
  const salvarPendentes = () => {
    try {
      salvarArquivosPendentes(op.armazem, pastaSaidas);
    } catch (erro) {
      console.error("Arquivos das saídas:", erro instanceof Error ? erro.message : erro);
    }
  };
  salvarPendentes();
  const cofre = op.cofre ?? criarCofre(op.armazem.pasta);
  // Etapa 12: os pacotes que a pessoa instalou entram na equipe antes de tudo (um com defeito
  // fica marcado na página Extensões; o hub sobe do mesmo jeito).
  const extensoes = criarExtensoes({
    armazem: op.armazem,
    catalogo: op.catalogo,
    ...(op.nativos ? { nativos: op.nativos } : {}),
    cofre,
    isolamento: () => codigoDasExtensoes.isolamento(),
    problemasDoCodigo: () => codigoDasExtensoes.problemas(),
    aoMudar: () => {
      codigoDasExtensoes.sincronizar();
      for (const o of ouvintes) o.write(`event: pacotes\ndata: ${extensoes.revisao()}\n\n`);
    },
  });
  // Etapa 13: o código das tools e integrações, cada uma num processo separado, com limites.
  const codigoDasExtensoes = criarCodigoDasExtensoes({
    pastaDados: op.armazem.pasta,
    credencial: credencialDoCofre(cofre),
    pacotes: () => extensoes.codigos(),
    ...(op.isolamento ? { isolamento: op.isolamento } : {}),
  });
  try {
    await extensoes.carregar();
  } catch (erro) {
    console.error("Pacotes instalados:", erro instanceof Error ? erro.message : erro);
  }
  let ultimaRevisao = op.armazem.revisao();

  // ── as IAs: fazem as etapas sozinhas e avisam o painel do que estão fazendo ──
  let esperaIa: NodeJS.Timeout | undefined;
  const permissoes = op.permissoes ?? criarPermissoes(op.armazem.pasta);
  /** Etapa 33: os "Desfazer" em andamento (dois cliques seguidos não desfazem duas vezes). */
  const desfazendo = new Set<string>();
  // D81: o login OAuth dos servidores MCP de fora (Notion, Slack). A volta vem para o próprio hub;
  // "localhost" (não 127.0.0.1) porque é o endereço que o Slack aceita para apps com PKCE.
  const mcpOAuth = criarOAuthMcp({ cofre, retorno: () => `http://localhost:${porta}/oauth/mcp` });
  const mcp = criarClientesMcp(op.armazem.pasta, { oauth: mcpOAuth });
  // D39: o Tool Gateway (as ferramentas do hub por MCP, um endereço por etapa) e o Claude Code da pessoa.
  const gateway = criarGateway(() => `http://127.0.0.1:${porta}`);
  // D45: logins do Google em andamento, pelo state (valem 10 minutos e são de uso único).
  const loginsGoogle = new Map<string, LoginPendente>();
  // O cliente OAuth do Google: o configurado à mão (Ferramentas) ou, sem ele, o que vem no app (D51).
  const clienteGoogle = () => {
    const id = lerConfig<{ google?: { cliente_id?: string } }>(op.armazem.pasta).google?.cliente_id;
    return id ? { id, segredo: cofre.chave("google_cliente") } : clienteGoogleEmbutido();
  };
  const googleEmbutido = () => !lerConfig<{ google?: { cliente_id?: string } }>(op.armazem.pasta).google?.cliente_id && !!clienteGoogleEmbutido();
  // D64: o Google da pessoa pelos servidores MCP oficiais (o cliente dela, sem verificação do app).
  const google = criarGoogleMcp({ pasta: op.armazem.pasta, cofre, ...(op.buscar ? { buscar: op.buscar } : {}), ...(op.enderecosGoogle ? { enderecos: op.enderecosGoogle } : {}) });
  const loginsGoogleMcp = new Map<string, LoginPendente>();
  if (google.conta()) void google.atualizarFerramentas().catch((erro) => console.error("Google:", erro instanceof Error ? erro.message : erro));
  // Etapa 33: a cópia das pastas antes de cada parte que escreve (a mesma para a IA e o "Desfazer").
  const copias = op.copias ?? criarCopias({ dados: op.armazem.pasta });
  // Etapa 42: as IAs de terminal (onde estão, a cópia que o hub roda, instalar e entrar).
  const clis = criarClis({
    ...op.opcoesClis,
    dados: op.armazem.pasta,
    aoMudar: () => avisarIa(),
    // Entrou no Claude Code: a detecção já o conecta (o login é do próprio programa).
    aoEntrar: () => void ia.detectar().catch(() => undefined),
  });
  const avisarIa = () => {
    clearTimeout(esperaIa);
    esperaIa = setTimeout(() => {
      for (const o of ouvintes) o.write("event: ia\ndata: 1\n\n");
    }, 40);
  };
  const ia = criarIa({
    copias,
    mcp,
    extensoes: codigoDasExtensoes,
    google,
    clis,
    codex: criarCodex(() => clis.comando("codex")),
    claudeCode: criarClaudeCode(() => clis.comando("claude_code")),
    // Etapa 43: o Antigravity (experimental), pelo agy que o hub achou ou instalou.
    antigravity: criarAntigravity({ pasta: op.armazem.pasta, comando: () => clis.comando("antigravity") }),
    gateway,
    ...(op.criarTransporte ? { criarTransporte: op.criarTransporte } : {}),
    ...(op.gerarPdf ? { gerarPdf: op.gerarPdf } : {}),
    armazem: op.armazem,
    catalogo: op.catalogo,
    cofre,
    permissoes,
    pastaSaidas,
    ...(op.buscar ? { buscar: op.buscar } : {}),
    ...(op.esperasIa ? { esperas: op.esperasIa } : {}),
    aoMudar: () => avisarIa(),
  });
  // D48: os dados de uso (sem destino neste build, não existem; com destino, só com o aceite).
  const telemetria = criarTelemetria({
    armazem: op.armazem,
    ...(op.buscar ? { buscar: op.buscar } : {}),
    ...(op.destinoTelemetria ? { destino: op.destinoTelemetria } : {}),
  });
  // As execuções que terminam viram um evento (contagens e categorias); as de antes não contam.
  const execucoesContadas = new Set<string>();
  let primeiraContagem = true;
  const contarExecucoes = () => {
    if (!telemetria.ativa) return;
    let retrato: ReturnType<typeof op.armazem.retrato>;
    try {
      retrato = op.armazem.retrato();
    } catch {
      return;
    }
    for (const vida of Object.values(retrato.vidas)) {
      for (const e of vida.eventos) {
        if ((e.tipo !== "concluida" && e.tipo !== "cancelada") || execucoesContadas.has(e.id)) continue;
        execucoesContadas.add(e.id);
        if (primeiraContagem) continue;
        const daExecucao = vida.eventos.filter((x) => x.execucao_id === e.execucao_id);
        const inicio = daExecucao.find((x) => x.tipo === "execucao_iniciada");
        const entregas = daExecucao.filter((x) => x.tipo === "entrega");
        telemetria.registrar("execucao", {
          resultado: e.tipo,
          nivel: new Set(entregas.map((x) => x.autor)).size > 1 ? "equipe" : "individual",
          etapas: entregas.length,
          segundos: inicio ? (Date.parse(e.em) - Date.parse(inicio.em)) / 1000 : 0,
        });
      }
    }
    primeiraContagem = false;
  };
  contarExecucoes();
  // Etapa 18 (D55): no fim de cada execução de tarefa agendada, aprende ou desfaz as aprovações.
  const aprender = criarAprendiz(op.armazem, op.catalogo);
  // Etapa 19: as operações (gatilhos sem IA). Conferem junto com o agendador.
  const operador = criarOperador({ armazem: op.armazem, catalogo: op.catalogo, permissoes });
  const aprenderComCuidado = () => {
    try {
      aprender();
    } catch (erro) {
      console.error("Aprovações:", erro instanceof Error ? erro.message : erro);
    }
  };
  aprenderComCuidado();
  const rodarIa = () => {
    try {
      ia.rodar();
    } catch (erro) {
      console.error("IA:", erro instanceof Error ? erro.message : erro);
    }
  };

  const hostsPermitidos = () => new Set([`localhost:${porta}`, `127.0.0.1:${porta}`, `[::1]:${porta}`]);
  const origemPermitida = (origem: string) => [...hostsPermitidos()].some((h) => origem === `http://${h}`);
  const urlHud = () => `http://localhost:${porta}`;

  // ── eventos (SSE): avisa o HUD quando a revisão muda ──
  const avisar = () => {
    let rev: number;
    try {
      rev = op.armazem.revisao();
    } catch {
      return; // arquivo sendo trocado: o próximo aviso pega
    }
    if (rev === ultimaRevisao) return;
    ultimaRevisao = rev;
    contarExecucoes();
    aprenderComCuidado();
    for (const o of ouvintes) o.write(`event: revisao\ndata: ${rev}\n\n`);
    rodarIa();
  };
  let espera: NodeJS.Timeout | undefined;
  const avisarEmBreve = () => {
    clearTimeout(espera);
    espera = setTimeout(avisar, 60);
  };
  // O processo MCP (stdio) grava no mesmo arquivo: vigiar a pasta pega essas mudanças também.
  let vigia: FSWatcher | undefined;
  try {
    vigia = watch(op.armazem.pasta, avisarEmBreve);
  } catch {
    vigia = undefined;
  }
  const batimento = setInterval(() => {
    for (const o of ouvintes) o.write(": ping\n\n");
  }, 25_000);

  function abrirEventos(req: IncomingMessage, res: ServerResponse) {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write(`event: revisao\ndata: ${ultimaRevisao}\n\n`);
    ouvintes.add(res);
    req.on("close", () => ouvintes.delete(res));
  }

  // ── Etapa 12: o gerenciador de pacotes (página Extensões) ──
  async function tratarPacotes(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const partes = caminho.slice("/api/pacotes".length).split("/").filter(Boolean).map(decodeURIComponent);
    try {
      if (req.method === "GET") {
        if (partes.length === 0) return enviarJson(res, 200, await extensoes.listar());
        if (partes.length === 1 && partes[0] === "conteudo") return enviarJson(res, 200, { pacotes: await extensoes.conteudo() });
        throw new ErroHttp(404, "Não encontrado.");
      }
      if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
      // Um .hubpkg escolhido no painel: o corpo é o arquivo; o nome vem no cabeçalho X-Nome.
      if (partes.length === 1 && partes[0] === "receber") {
        let nome = "";
        try {
          nome = decodeURIComponent(String(req.headers["x-nome"] ?? "")).trim().slice(0, 200);
        } catch {
          throw new ErroHttp(400, "Nome de arquivo inválido.");
        }
        const bytes = await lerBytes(req, LIMITE_ANEXO);
        if (!bytes.length) throw new ErroHttp(400, "O arquivo está vazio.");
        return enviarJson(res, 200, await extensoes.receber(bytes, nome || "pacote.hubpkg"));
      }
      const corpo = ((await lerCorpo(req)) ?? {}) as Record<string, unknown>;
      const texto = (x: unknown) => (typeof x === "string" ? x : "");
      const fonte = () => {
        if (texto(corpo.token)) return { token: texto(corpo.token) };
        if (texto(corpo.pasta)) return { pasta: texto(corpo.pasta) };
        throw new ErroHttp(400, "Diga a pasta do pacote ou mande o arquivo .hubpkg.");
      };
      const permissoesDadas = Array.isArray(corpo.permissoes) ? corpo.permissoes.filter((p): p is string => typeof p === "string") : undefined;
      if (partes.length === 1 && partes[0] === "examinar") return enviarJson(res, 200, await extensoes.examinar(fonte()));
      if (partes.length === 1 && partes[0] === "descartar") {
        extensoes.descartar(texto(corpo.token));
        return enviarJson(res, 200, { ok: true });
      }
      // Etapa 13: "confiar" é a caixa "confio neste código" da tela de consentimento.
      const confiar = corpo.confiar === true;
      if (partes.length === 1 && partes[0] === "instalar") return enviarJson(res, 200, { pacote: await extensoes.instalar(fonte(), permissoesDadas, confiar) });
      const acoes: readonly AcaoNoPacote[] = ["ativar", "desativar", "voltar", "recarregar", "remover"];
      if (partes.length === 2 && acoes.includes(partes[1] as AcaoNoPacote)) {
        const pacote = await extensoes.agir(partes[0]!, partes[1] as AcaoNoPacote, permissoesDadas, confiar);
        return enviarJson(res, 200, { pacote: pacote ?? null });
      }
      // Etapa 13: quem usa as ferramentas (null = o padrão) e as credenciais (vazio apaga).
      if (partes.length === 2 && partes[1] === "uso") {
        const cargos = corpo.cargos === null ? null : Array.isArray(corpo.cargos) ? corpo.cargos.filter((c): c is string => typeof c === "string") : undefined;
        if (cargos === undefined) throw new ErroHttp(400, "Diga os cargos (uma lista) ou null para o padrão.");
        return enviarJson(res, 200, { pacote: await extensoes.definirUso(partes[0]!, cargos) });
      }
      if (partes.length === 2 && partes[1] === "credencial") {
        if (!texto(corpo.credencial)) throw new ErroHttp(400, "Diga qual credencial.");
        return enviarJson(res, 200, { pacote: await extensoes.guardarCredencial(partes[0]!, texto(corpo.credencial), texto(corpo.valor)) });
      }
      throw new ErroHttp(404, "Não encontrado.");
    } catch (erro) {
      if (erro instanceof ErroHttp) throw erro;
      // Falta o consentimento: o painel mostra o que é novo e pergunta.
      if (erro instanceof PrecisaDeConsentimento) {
        return enviarJson(res, 409, { erro: erro.message, precisa: erro.precisa, id: erro.id, confianca: erro.confianca });
      }
      if (erro instanceof ErroHub) {
        return enviarJson(res, erro.message.includes("é nativo do hub") ? 403 : 400, { erro: erro.message.split("\n")[0], detalhes: erro.detalhes });
      }
      throw erro;
    }
  }

  // ── MCP por HTTP, com sessão (assim o registro sabe qual IA está conectada) ──
  async function tratarMcp(req: IncomingMessage, res: ServerResponse) {
    const cabecalho = req.headers["mcp-session-id"];
    const id = Array.isArray(cabecalho) ? cabecalho[0] : cabecalho;
    if (req.method === "POST") {
      const corpo = await lerCorpo(req);
      let transporte = id ? sessoes.get(id) : undefined;
      if (!transporte) {
        if (id) return erroJsonRpc(res, 404, "Sessão não encontrada. Conecte de novo.");
        if (!isInitializeRequest(corpo)) return erroJsonRpc(res, 400, "Comece pela inicialização (initialize).");
        const novo = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (sid) => {
            sessoes.set(sid, novo);
          },
        });
        novo.onclose = () => {
          if (novo.sessionId) sessoes.delete(novo.sessionId);
        };
        await criarServidorMcp({
          armazem: op.armazem,
          catalogo: op.catalogo,
          urlHud: urlHud(),
          pastaSaidas,
        }).connect(novo);
        transporte = novo;
      }
      await transporte.handleRequest(req, res, corpo);
      avisarEmBreve();
      return;
    }
    if (req.method === "GET" || req.method === "DELETE") {
      const transporte = id ? sessoes.get(id) : undefined;
      if (!transporte) return erroJsonRpc(res, id ? 404 : 400, "Sessão inválida.");
      return transporte.handleRequest(req, res);
    }
    erroJsonRpc(res, 405, "Método não permitido.");
  }

  // ── as IAs (D25) ──
  async function tratarIa(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const acao = caminho.slice("/api/ia".length).replace(/^\//, "");
    const provedorDe = (valor: unknown) => {
      const p = ProvedorMotor.safeParse(valor);
      if (!p.success) throw new ErroHttp(400, "IA desconhecida.");
      return p.data;
    };
    try {
      if (req.method === "GET" && acao === "") return enviarJson(res, 200, ia.estado());
      if (req.method === "GET" && acao === "modelos") {
        const provedor = provedorDe(new URL(req.url ?? "/", "http://localhost").searchParams.get("provedor"));
        return enviarJson(res, 200, { modelos: await ia.modelos(provedor) });
      }
      if (req.method === "GET" && acao === "detectar") return enviarJson(res, 200, await ia.detectar());
      // Etapa 42: as IAs de terminal. GET: como estão (sem procurar de novo: para acompanhar).
      if (req.method === "GET" && acao === "clis") return enviarJson(res, 200, { clis: CLIS.map((c) => clis.estado(c)) });
      if (req.method === "POST" && acao.startsWith("clis/")) return enviarJson(res, 200, await tratarClis(acao.slice("clis/".length), ((await lerCorpo(req)) ?? {}) as Record<string, unknown>));
      // Baixar um modelo no Ollama (D35): POST começa, GET mostra o progresso.
      if (req.method === "GET" && acao === "ollama/baixar") return enviarJson(res, 200, { progresso: ia.ollama.progresso() });
      // Etapa 25: comparar as IAs. GET: a mais recente; POST: começa; POST parar.
      if (req.method === "GET" && acao === "comparacao") return enviarJson(res, 200, { comparacao: ia.comparacoes.atual() ?? null });
      // Etapa 46 (D106): as conversas do início. GET: a lista ou uma; DELETE: apaga uma. Com
      // ?projeto=<id>, as da página daquele projeto (Etapa 48).
      if (req.method === "GET" && acao === "conversas") {
        const projeto = new URL(req.url ?? "/", "http://localhost").searchParams.get("projeto")?.trim();
        return enviarJson(res, 200, { conversas: op.armazem.conversas(30, projeto || undefined) });
      }
      if (acao.startsWith("conversas/") && (req.method === "GET" || req.method === "DELETE")) {
        const id = decodeURIComponent(acao.slice("conversas/".length));
        if (req.method === "DELETE") {
          ia.conversas.parar(`conversa:${id}`);
          return enviarJson(res, 200, { apagada: op.armazem.apagarConversa(id) });
        }
        const conversa = op.armazem.lerConversa(id);
        if (!conversa) throw new ErroHttp(404, "Essa conversa não existe mais.");
        return enviarJson(res, 200, { conversa });
      }
      if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
      const corpo = ((await lerCorpo(req)) ?? {}) as Record<string, unknown>;
      if (acao === "comparacao/parar") return enviarJson(res, 200, { parou: ia.comparacoes.parar() });
      // Etapa 46: uma pergunta para a IA (na tarefa, ou numa conversa do início). A resposta chega
      // em ia.estado().respostas e fica gravada onde a pergunta está.
      if (acao === "conversar") {
        const texto = (k: string) => (typeof corpo[k] === "string" && (corpo[k] as string).trim() ? (corpo[k] as string) : undefined);
        const anexos = Array.isArray(corpo.anexos) ? corpo.anexos.filter((a): a is string => typeof a === "string").slice(0, 20) : undefined;
        const r = ia.conversas.perguntar({
          tarefaId: texto("tarefa_id"),
          conversaId: texto("conversa_id"),
          projetoId: texto("projeto_id"),
          mensagem: texto("mensagem") ?? "",
          material: texto("material"),
          anexos,
          arquivos: corpo.arquivos,
        });
        avisarEmBreve();
        return enviarJson(res, 200, r);
      }
      if (acao === "conversar/parar") return enviarJson(res, 200, { parou: typeof corpo.chave === "string" && ia.conversas.parar(corpo.chave) });
      // Etapa 46: o recado durante a execução (a etapa que roda recomeça já com ele).
      if (acao === "recado") {
        if (typeof corpo.tarefa_id !== "string" || typeof corpo.texto !== "string") throw new ErroHttp(400, "Faltou a tarefa ou o recado.");
        const r = ia.recado(corpo.tarefa_id, corpo.texto);
        avisarEmBreve();
        return enviarJson(res, 200, r);
      }
      if (acao === "comparacao") {
        const pedidas = Array.isArray(corpo.provedores) ? corpo.provedores.map(provedorDe) : [];
        const conectadas = new Set(ia.estado().conexoes.map((c) => c.provedor));
        const fora = pedidas.find((p) => !conectadas.has(p));
        if (fora) throw new ErroHttp(400, `${nomeCurto(fora)} não está conectada.`);
        const semFerramentas = pedidas.find((p) => !iasParaComparar([p]).length);
        if (semFerramentas) throw new ErroHttp(400, `${nomeCurto(semFerramentas)} não usa as ferramentas do hub: não entra na comparação.`);
        return enviarJson(res, 200, { comparacao: ia.comparacoes.comecar(pedidas) });
      }
      if (acao === "conectar") {
        const resultado = await ia.conectar(
          provedorDe(corpo.provedor),
          typeof corpo.chave === "string" ? corpo.chave : "",
          typeof corpo.modelo === "string" && corpo.modelo.trim() ? corpo.modelo.trim() : undefined,
        );
        avisarEmBreve();
        const provedor = provedorDe(corpo.provedor);
        telemetria.registrar("ia_conectada", { tipo: tipoDeIa(provedor), provedor });
        return enviarJson(res, 200, resultado);
      }
      if (acao === "desconectar") {
        ia.desconectar(provedorDe(corpo.provedor));
        return enviarJson(res, 200, ia.estado());
      }
      if (acao === "testar") {
        const modelo = typeof corpo.modelo === "string" && corpo.modelo ? corpo.modelo : undefined;
        return enviarJson(res, 200, { teste: await ia.testar(provedorDe(corpo.provedor), modelo) });
      }
      if (acao === "codex/entrar") return enviarJson(res, 200, await ia.entrarNoCodex());
      if (acao === "ollama/baixar") {
        if (typeof corpo.modelo !== "string") throw new ErroHttp(400, "Diga qual modelo baixar.");
        return enviarJson(res, 200, { progresso: ia.ollama.comecar(corpo.modelo.trim()) });
      }
      if (acao === "ollama/cancelar") {
        ia.ollama.cancelar();
        return enviarJson(res, 200, { progresso: ia.ollama.progresso() });
      }
      if (acao === "roteiro") {
        if (typeof corpo.pedido !== "string" || !corpo.pedido.trim()) throw new ErroHttp(400, "Escreva o pedido.");
        const anexos = Array.isArray(corpo.anexos) ? corpo.anexos.filter((a): a is string => typeof a === "string").slice(0, 20) : [];
        // D38/D82: `receita` é a que vale para todo o trabalho (o `cargo` de antes); sem ela, o
        // automático (a IA divide as partes).
        const escolhida = corpo.receita ?? corpo.cargo;
        const receita = typeof escolhida === "string" && escolhida ? escolhida : undefined;
        const sugerido = typeof corpo.sugerido === "string" && corpo.sugerido ? corpo.sugerido : undefined;
        return enviarJson(res, 200, { roteiro: await ia.roteiro(corpo.pedido, anexos, receita, sugerido) });
      }
      if (acao === "planejar") {
        if (typeof corpo.pedido !== "string" || !corpo.pedido.trim()) throw new ErroHttp(400, "Escreva o pedido.");
        return enviarJson(res, 200, { plano: await ia.planejar(corpo.pedido) });
      }
      if (acao === "permitir") {
        if (typeof corpo.tarefa !== "string" || typeof corpo.id !== "string") throw new ErroHttp(400, "Diga a tarefa e o pedido.");
        ia.responder(corpo.tarefa, corpo.id, corpo.permitir === true, corpo.lembrar === true);
        return enviarJson(res, 200, ia.estado());
      }
      if (acao === "tentar") {
        if (typeof corpo.tarefa !== "string") throw new ErroHttp(400, "Diga qual tarefa.");
        ia.tentarDeNovo(corpo.tarefa);
        return enviarJson(res, 200, ia.estado());
      }
      // Etapa 27: "Fazer com <IA> nesta etapa" (a troca que pede a permissão da pessoa).
      if (acao === "trocar") {
        if (typeof corpo.tarefa !== "string" || typeof corpo.no !== "string") throw new ErroHttp(400, "Diga qual tarefa e qual etapa.");
        ia.trocarIa(corpo.tarefa, corpo.no, provedorDe(corpo.provedor));
        return enviarJson(res, 200, ia.estado());
      }
      // Etapa 31: o "Parar" do cartão da operação: interrompe só esta etapa.
      if (acao === "interromper") {
        if (typeof corpo.tarefa !== "string" || typeof corpo.no !== "string") throw new ErroHttp(400, "Diga qual tarefa e qual etapa.");
        if (!ia.interromper(corpo.tarefa, corpo.no)) throw new ErroHttp(409, "Esta etapa não está rodando agora.");
        return enviarJson(res, 200, ia.estado());
      }
      throw new ErroHttp(404, "Não encontrado.");
    } catch (erro) {
      // Erro de IA vai com o tipo e a ajuda, para a tela dizer o que fazer.
      if (erro instanceof ErroMotor) {
        return enviarJson(res, 400, { erro: erro.message, tipo: erro.tipo, ...(erro.ajuda ? { ajuda: erro.ajuda } : {}) });
      }
      throw erro;
    }
  }

  /** Etapa 42: instalar, entrar e escolher a cópia das IAs de terminal. */
  async function tratarClis(acao: string, corpo: Record<string, unknown>): Promise<unknown> {
    const cli = CLIS.find((c) => c === corpo.cli);
    if (acao === "procurar") return { clis: await clis.procurarTodos() };
    if (!cli) throw new ErroHttp(400, "Diga qual IA: codex, claude_code ou antigravity.");
    const comErro = async <T>(fazer: () => T | Promise<T>): Promise<T> => {
      try {
        return await fazer();
      } catch (erro) {
        if (erro instanceof ErroMotor || erro instanceof ErroHttp) throw erro;
        throw new ErroHttp(400, erro instanceof Error ? erro.message : String(erro));
      }
    };
    if (acao === "instalar") return { instalacao: clis.instalar(cli, { atualizar: corpo.atualizar === true }) };
    if (acao === "cancelar") {
      clis.cancelarInstalacao(cli);
      return { cli: clis.estado(cli) };
    }
    if (acao === "usar") {
      if (typeof corpo.caminho !== "string") throw new ErroHttp(400, "Diga qual cópia.");
      const caminho = corpo.caminho;
      return { cli: await comErro(() => clis.usar(cli, caminho)) };
    }
    if (acao === "entrar") {
      // O Codex entra pelo app-server: o painel abre o endereço no navegador.
      if (cli === "codex") {
        await clis.procurar("codex");
        return { login: { fase: "esperando", url: (await ia.entrarNoCodex()).authUrl, abreSozinho: false, pedeCodigo: false } };
      }
      return { login: await comErro(() => clis.entrar(cli)) };
    }
    if (cli === "codex") throw new ErroHttp(400, "O Codex não pede código nem terminal.");
    if (acao === "codigo") {
      if (typeof corpo.codigo !== "string") throw new ErroHttp(400, "Cole o código.");
      const texto = corpo.codigo;
      return { login: await comErro(() => clis.codigo(cli, texto)) };
    }
    if (acao === "terminal") return { login: clis.entrarNoTerminal(cli) };
    throw new ErroHttp(404, "Não encontrado.");
  }

  // ── pastas que as IAs podem usar (etapa 3) ──
  async function tratarPermissoes(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const acao = caminho.slice("/api/permissoes".length).replace(/^\//, "");
    const comCurto = () => permissoes.pastas().map((p) => ({ ...p, curto: curto(p.caminho, permissoes.casa) }));
    if (req.method === "GET" && acao === "") return enviarJson(res, 200, { pastas: comCurto() });
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    const corpo = ((await lerCorpo(req)) ?? {}) as Record<string, unknown>;
    if (typeof corpo.caminho !== "string" || !corpo.caminho.trim()) throw new ErroHttp(400, "Diga o caminho da pasta.");
    try {
      if (acao === "pastas" && corpo.se_faltar === true) {
        // Etapa 38: o gatilho de uma tarefa pede só leitura, e só se a pasta ainda não está
        // liberada (autorizar de novo trocaria a permissão que a pessoa já deu).
        if (permissoes.decidir("listar", permissoes.resolver(corpo.caminho)).tipo !== "permitir") permissoes.autorizar(corpo.caminho, false);
      } else if (acao === "pastas") permissoes.autorizar(corpo.caminho, corpo.escrita === true, corpo.codigo === true);
      else if (acao === "remover") permissoes.remover(corpo.caminho);
      else throw new ErroHttp(404, "Não encontrado.");
    } catch (erro) {
      if (erro instanceof ErroHttp) throw erro;
      throw new ErroHttp(400, erro instanceof Error ? erro.message : String(erro));
    }
    return enviarJson(res, 200, { pastas: comCurto() });
  }

  /**
   * Etapa 15: os projetos. Criar autoriza a pasta e monta a `.hubagentes/`; os documentos vêm
   * sempre do disco (uma edição em outro programa aparece na hora); as propostas das IAs se
   * aceitam ou descartam aqui.
   */
  async function tratarProjetos(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const partes = caminho.slice("/api/projetos".length).split("/").filter(Boolean).map(decodeURIComponent);
    const tentar = <T>(fazer: () => T): T => {
      try {
        return fazer();
      } catch (erro) {
        if (erro instanceof ErroHttp) throw erro;
        throw new ErroHttp(400, erro instanceof Error ? erro.message : String(erro));
      }
    };
    const projeto = (id: string | undefined) => {
      const p = acharProjeto(op.armazem.retrato(), id);
      if (!p) throw new ErroHttp(404, "Esse projeto não existe mais.");
      return p;
    };
    if (req.method === "GET") {
      if (partes.length === 2 && partes[1] === "documentos") {
        const p = projeto(partes[0]);
        return enviarJson(res, 200, {
          pasta: p.pasta,
          curto: curto(p.pasta, permissoes.casa),
          existe: existsSync(p.pasta),
          documentos: existsSync(p.pasta) ? listarDocumentos(p) : [],
        });
      }
      throw new ErroHttp(404, "Não encontrado.");
    }
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    const corpo = ((await lerCorpo(req)) ?? {}) as Record<string, unknown>;
    const textoDe = (x: unknown) => (typeof x === "string" ? x : "");
    let resposta: unknown;
    if (partes.length === 0) {
      resposta = { projeto: tentar(() => criarProjeto(op.armazem, permissoes, { nome: textoDe(corpo.nome), pasta: textoDe(corpo.pasta) })) };
    } else if (partes.length === 2 && partes[1] === "renomear") {
      resposta = { projeto: tentar(() => renomearProjeto(op.armazem, projeto(partes[0]).id, textoDe(corpo.nome))) };
    } else if (partes.length === 2 && partes[1] === "remover") {
      tentar(() => removerProjeto(op.armazem, projeto(partes[0]).id));
      resposta = { ok: true };
    } else if (partes.length === 4 && partes[1] === "propostas" && (partes[3] === "aceitar" || partes[3] === "descartar")) {
      const p = projeto(partes[0]);
      const decidida = tentar(() => decidirProposta(op.armazem, p.id, partes[2]!, partes[3] === "aceitar"));
      resposta = decidida.aceita ? { ...decidida, curto: curto(decidida.caminho, permissoes.casa) } : decidida;
    } else {
      throw new ErroHttp(404, "Não encontrado.");
    }
    avisarEmBreve();
    return enviarJson(res, 200, resposta);
  }

  /**
   * D64: o Google pelos servidores MCP. GET: o estado; POST /cliente {id, segredo}, /entrar (a URL
   * do login), /desconectar (revoga). A volta do login é /oauth/google-mcp.
   */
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
    const corpo = ((await lerCorpo(req)) ?? {}) as Record<string, unknown>;
    try {
      if (acao === "/cliente") {
        google.configurarCliente(typeof corpo.id === "string" ? corpo.id : "", typeof corpo.segredo === "string" ? corpo.segredo : "");
      } else if (acao === "/entrar") {
        const agora = Date.now();
        for (const [chave, p] of loginsGoogleMcp) if (agora - p.criado > 10 * 60_000) loginsGoogleMcp.delete(chave);
        const { url, pendente } = google.comecarLogin(`http://127.0.0.1:${porta}/oauth/google-mcp`);
        loginsGoogleMcp.set(pendente.estado, pendente);
        return enviarJson(res, 200, { url });
      } else if (acao === "/desconectar") {
        await google.desconectar();
      } else {
        throw new ErroHttp(404, "Não encontrado.");
      }
    } catch (erro) {
      if (erro instanceof ErroHttp) throw erro;
      throw new ErroHttp(400, erro instanceof Error ? erro.message : String(erro));
    }
    avisarEmBreve();
    return enviarJson(res, 200, estado());
  }

  /** D81: a volta do login de um servidor MCP de fora (Notion, Slack). */
  async function voltaDoMcp(url: URL, res: ServerResponse) {
    const pagina = (titulo: string, texto: string, ok: boolean) => paginaDeVolta(res, titulo, texto, ok);
    if (url.searchParams.get("error")) return pagina("Login cancelado", "O serviço não liberou o acesso. Volte ao HUD de Criação e tente de novo quando quiser.", false);
    try {
      const nome = await mcpOAuth.voltar(url.searchParams.get("state") ?? "", url.searchParams.get("code") ?? "", url.searchParams.get("iss"));
      const titulo = (SERVIDORES_PRONTOS as Record<string, { titulo: string }>)[nome]?.titulo ?? nome;
      const n = await mcp.depoisDoLogin(nome).catch(() => undefined);
      avisarEmBreve();
      return n === undefined
        ? pagina("Quase lá", `Você entrou no ${titulo}, mas ele não respondeu com as ferramentas agora. Volte ao HUD de Criação e use Testar em Conexões.`, true)
        : pagina("Pronto", `O ${titulo} está ligado ao HUD de Criação (${n === 1 ? "1 ferramenta" : `${n} ferramentas`}). Pode fechar esta aba e voltar.`, true);
    } catch (erro) {
      return pagina("Não deu certo", erro instanceof Error ? erro.message : String(erro), false);
    }
  }

  /** D64: a volta do login do Google (o cliente da pessoa). */
  async function voltaDoGoogleMcp(url: URL, res: ServerResponse) {
    const pagina = (titulo: string, texto: string, ok: boolean) => paginaDeVolta(res, titulo, texto, ok);
    const chave = url.searchParams.get("state") ?? "";
    const pendente = loginsGoogleMcp.get(chave);
    loginsGoogleMcp.delete(chave);
    if (url.searchParams.get("error")) return pagina("Login cancelado", "O Google não liberou o acesso. Volte ao HUD de Criação e tente de novo quando quiser.", false);
    if (!pendente || Date.now() - pendente.criado > 10 * 60_000) return pagina("Este login não vale mais", "Volte ao HUD de Criação e clique em Entrar com o Google de novo.", false);
    try {
      const conta = await google.terminarLogin(pendente, url.searchParams.get("code") ?? "");
      await google.atualizarFerramentas().catch(() => undefined);
      avisarEmBreve();
      return pagina("Pronto", `O Gmail, a Agenda e o Drive de ${conta.email} estão ligados ao HUD de Criação. Pode fechar esta aba e voltar.`, true);
    } catch (erro) {
      return pagina("Não deu certo", erro instanceof Error ? erro.message : String(erro), false);
    }
  }

  /**
   * Etapa 20: as conexões. GET: cada conexão (estado, permissões, tarefas que usam, diagnóstico) e o
   * registro das ferramentas; POST /<id>/testar: o teste de saúde. Desconectar usa as rotas de
   * sempre (/api/email/desconectar, /api/github/desconectar, /api/busca/desconectar, /api/mcp/remover).
   */
  let escoposGoogle: string[] | undefined;
  async function tratarConexoes(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const partes = caminho.slice("/api/conexoes".length).split("/").filter(Boolean).map(decodeURIComponent);
    const esperando = () => {
      const contagem: Record<string, number> = {};
      for (const p of Object.values(ia.estado().pedidos)) contagem[p.ferramenta] = (contagem[p.ferramenta] ?? 0) + 1;
      return contagem;
    };
    const opcoes = { armazem: op.armazem, catalogo: op.catalogo, cofre, permissoes, mcp, esperando, escoposGoogle: () => escoposGoogle, google };
    if (req.method === "GET" && partes.length === 0) {
      return enviarJson(res, 200, { conexoes: await montarConexoes(opcoes), ferramentas: await registroDeFerramentas(opcoes) });
    }
    if (req.method !== "POST" || partes.length !== 2 || partes[1] !== "testar") throw new ErroHttp(404, "Não encontrado.");
    const id = partes[0]!;
    try {
      let detalhe: string;
      if (id === "google") {
        detalhe = await google.testar();
      } else if (id === "email") {
        const conta = lerConfig<{ email?: ContaEmail }>(op.armazem.pasta).email;
        const senha = cofre.chave("email");
        if (!conta || !senha) throw new Error("A conta de e-mail não está conectada.");
        if (conta.tipo === "google") {
          const cliente = clienteGoogle();
          const credencial = lerCredencialGoogle(senha);
          if (!cliente || !credencial) throw new Error("O login com o Google precisa ser feito de novo.");
          escoposGoogle = (await testarGoogle(cliente, credencial, op.buscar)).escopos;
          detalhe = `O Google respondeu. Permissões: ${escoposGoogle.map((e) => e.replace("https://www.googleapis.com/auth/", "")).join(", ") || "nenhuma"}.`;
        } else {
          await testarContaEmail(conta, senha, op.criarTransporte);
          detalhe = `O servidor ${conta.host} aceitou o login.`;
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
        if (mcp.precisaEntrar(nome)) throw new Error(`O ${nome} pede login: clique em Entrar em Ferramentas › Servidores MCP de fora.`);
        const delas = (await mcp.ferramentas()).filter((f) => f.servidor.nome === nome);
        if (!delas.length) throw new Error(`O servidor ${nome} não respondeu com ferramentas.`);
        detalhe = `${nome} respondeu: ${delas.map((f) => f.nomeOriginal).join(", ")}.`;
      } else if (id === "pastas") {
        const faltando = permissoes.pastas().filter((p) => !existsSync(p.caminho));
        if (faltando.length) throw new Error(`Estas pastas não existem mais: ${faltando.map((p) => p.caminho).join(", ")}.`);
        detalhe = `${permissoes.pastas().length} pasta(s) no lugar.`;
      } else {
        throw new ErroHttp(404, "Conexão desconhecida.");
      }
      return enviarJson(res, 200, { ok: true, detalhe });
    } catch (erro) {
      if (erro instanceof ErroHttp) throw erro;
      return enviarJson(res, 200, { ok: false, detalhe: erro instanceof Error ? erro.message : String(erro) });
    }
  }

  /**
   * Etapa 19: as operações. GET lista (com os últimos eventos e quanto gastaram) e as tarefas que
   * começam sozinhas (pelo horário ou por um gatilho, Etapa 38); POST cria; /<id>/pausar, /ativar, /remover e /verificar (agora).
   */
  async function tratarOperacoes(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const partes = caminho.slice("/api/operacoes".length).split("/").filter(Boolean).map(decodeURIComponent);
    if (req.method === "GET" && partes.length === 0) {
      const r = op.armazem.retrato();
      const nome = (id: string) => r.espaco.tarefas.find((t) => t.id === id)?.nome ?? id;
      const desde30 = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
      // Etapa 38 (D96): a página lista as tarefas que começam sozinhas (horário e gatilhos).
      const sozinhas = tarefasQueComecamSozinhas(r.espaco.tarefas, r.espaco.operacoes);
      return enviarJson(res, 200, {
        operacoes: r.espaco.operacoes.map((o) => ({
          ...o,
          gatilho_texto: descreverGatilho(o.gatilho, nome),
          acao_texto: descreverAcao(o.acao, nome),
          texto_na_tarefa: descreverGatilhoDaTarefa(o, nome),
          tarefa_id: tarefaDoGatilho(o) ?? null,
          eventos: op.armazem.eventosDaOperacao(o.id, 12),
          gasto: op.armazem.gastoDasTarefas(tarefasDaOperacao(o), o.criada_em),
        })),
        tarefas: sozinhas.tarefas.map((x) => ({
          tarefa_id: x.tarefa_id,
          nome: x.nome,
          ativa: x.ativa,
          quando: x.agendamento ? descreverAgendamento(x.agendamento) : null,
          gatilhos: x.gatilhos.map((o) => o.id),
          ultimas: (r.vidas[x.tarefa_id]?.rodadas ?? []).slice(-3).reverse(),
          gasto: op.armazem.gastoDasTarefas([x.tarefa_id], desde30),
          aprovadas: aprovacoesDaTarefa(r.espaco.tarefas.find((t) => t.id === x.tarefa_id)!, r.vidas[x.tarefa_id]).length,
        })),
        soltos: sozinhas.soltos.map((o) => o.id),
      });
    }
    if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    const corpo = ((await lerCorpo(req)) ?? {}) as Record<string, unknown>;
    const tentar = async <T>(fazer: () => T | Promise<T>): Promise<T> => {
      try {
        return await fazer();
      } catch (erro) {
        throw new ErroHttp(400, erro instanceof Error ? erro.message : String(erro));
      }
    };
    let resposta: unknown = { ok: true };
    if (partes.length === 0) {
      resposta = { operacao: await tentar(() => operador.criar(corpo as never)) };
    } else if (partes.length === 2 && (partes[1] === "pausar" || partes[1] === "ativar")) {
      await tentar(() => operador.ativar(partes[0]!, partes[1] === "ativar"));
    } else if (partes.length === 2 && partes[1] === "remover") {
      await tentar(() => operador.remover(partes[0]!));
    } else if (partes.length === 2 && partes[1] === "verificar") {
      await tentar(() => operador.verificarAgora(partes[0]!));
    } else {
      throw new ErroHttp(404, "Não encontrado.");
    }
    avisarEmBreve();
    return enviarJson(res, 200, resposta);
  }

  /**
   * D48: os dados de uso. Sem destino neste build, a coleta não existe (o painel não mostra nada).
   * O painel só pode registrar o evento do primeiro uso; o resto, o próprio hub registra.
   */
  async function tratarTelemetria(caminho: string, req: IncomingMessage, res: ServerResponse) {
    if (!telemetria.ativa) return enviarJson(res, 200, { ativa: false });
    if (req.method === "POST") {
      const corpo = ((await lerCorpo(req)) ?? {}) as Record<string, unknown>;
      if (caminho.endsWith("/novo-id")) telemetria.novoId();
      else if (caminho.endsWith("/evento")) {
        if (corpo.evento === "primeiro_uso") telemetria.registrar("primeiro_uso", (corpo.dados ?? {}) as Record<string, unknown>);
        return enviarJson(res, 200, { ok: true });
      } else {
        telemetria.mudar({
          ...(typeof corpo.ligada === "boolean" ? { ligada: corpo.ligada } : {}),
          ...(typeof corpo.perguntado === "boolean" ? { perguntado: corpo.perguntado } : {}),
        });
        if (corpo.ligada === true) void telemetria.enviar();
      }
    } else if (req.method !== "GET") {
      throw new ErroHttp(405, "Método não permitido.");
    }
    return enviarJson(res, 200, { ativa: true, ...telemetria.config(), eventos: telemetria.ultimos(50) });
  }

  /**
   * D46: a atualização do app. Fora do app desktop (npm run hub), não há: atualiza-se pelo git.
   * Instalar fecha o app; com etapa em andamento, espera (as partes rodam aqui dentro).
   */
  async function tratarAtualizacao(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const atual = { versao_atual: VERSAO, canal: canalDaVersao() };
    if (!op.atualizacao) return enviarJson(res, 200, { ...atual, disponivel: false, estado: "parada" });
    if (req.method === "POST" && caminho.endsWith("/procurar")) {
      void op.atualizacao.procurar();
    } else if (req.method === "POST" && caminho.endsWith("/instalar")) {
      if (op.atualizacao.estado().estado !== "pronta") throw new ErroHttp(409, "Ainda não há atualização pronta para instalar.");
      const rodando = Object.keys(ia.estado().trabalhos).length;
      if (rodando) throw new ErroHttp(409, `${rodando === 1 ? "Uma etapa está" : `${rodando} etapas estão`} em andamento: a atualização espera terminar (ou pare a execução).`);
      enviarJson(res, 200, { ...atual, disponivel: true, ...op.atualizacao.estado(), instalando: true });
      setTimeout(() => op.atualizacao?.instalar(), 300);
      return;
    } else if (req.method !== "GET") {
      throw new ErroHttp(405, "Método não permitido.");
    }
    return enviarJson(res, 200, { ...atual, disponivel: true, ...op.atualizacao.estado() });
  }

  /** D45: a volta do login do Google. A página diz o que aconteceu; o painel percebe sozinho. */
  async function voltaDoGoogle(url: URL, res: ServerResponse) {
    const pagina = (titulo: string, texto: string, ok: boolean) => paginaDeVolta(res, titulo, texto, ok);
    const estado = url.searchParams.get("state") ?? "";
    const pendente = loginsGoogle.get(estado);
    loginsGoogle.delete(estado);
    if (url.searchParams.get("error")) return pagina("Login cancelado", "O Google não liberou o acesso. Volte ao HUD de Criação e tente de novo quando quiser.", false);
    if (!pendente || Date.now() - pendente.criado > 10 * 60_000) return pagina("Este login não vale mais", "Volte ao HUD de Criação e clique em Entrar com o Google de novo.", false);
    const cliente = clienteGoogle();
    if (!cliente) return pagina("Falta configurar o Google", "O ID do cliente OAuth sumiu da configuração. Configure de novo em Ferramentas > E-mail.", false);
    try {
      const { email, refresh } = await terminarLogin(cliente, pendente, url.searchParams.get("code") ?? "", op.buscar);
      cofre.guardar("email", JSON.stringify({ refresh, ...(cliente.segredo ? { segredo: cliente.segredo } : {}) }));
      const nova: ContaEmail = { tipo: "google", cliente_id: cliente.id, host: "gmail.googleapis.com", porta: 443, seguro: true, usuario: email };
      mudarConfig(op.armazem.pasta, { email: nova });
      avisarEmBreve();
      return pagina("Pronto", `O HUD de Criação já envia pelo Gmail de ${email}, sempre com a sua confirmação. Pode fechar esta aba e voltar.`, true);
    } catch (erro) {
      return pagina("Não deu certo", erro instanceof Error ? erro.message : String(erro), false);
    }
  }

  // ── integrações (etapa 8) ──
  async function tratarIntegracoes(caminho: string, req: IncomingMessage, res: ServerResponse) {
    const corpo = req.method === "POST" ? (((await lerCorpo(req)) ?? {}) as Record<string, unknown>) : {};
    const texto = (k: string) => (typeof corpo[k] === "string" ? (corpo[k] as string).trim() : "");
    const falha = (erro: unknown) => enviarJson(res, 400, { erro: erro instanceof Error ? erro.message : String(erro) });

    if (caminho.startsWith("/api/email")) {
      const acao = caminho.slice("/api/email".length);
      const conta = () => lerConfig<{ email?: ContaEmail }>(op.armazem.pasta).email;
      if (acao === "/google/cliente") {
        // D45: o cliente OAuth do projeto no Google Cloud (docs/google-oauth.md). O ID é público.
        const id = texto("id");
        if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) return falha(new Error("O ID do cliente termina em .apps.googleusercontent.com: confira no Google Cloud."));
        mudarConfig(op.armazem.pasta, { google: { cliente_id: id } });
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
        mudarConfig(op.armazem.pasta, { email: nova });
      } else if (acao === "/desconectar") {
        // D45: com o Google, avisa para invalidar o acesso antes de esquecer.
        const credencial = conta()?.tipo === "google" ? lerCredencialGoogle(cofre.chave("email") ?? "") : undefined;
        if (credencial) await revogarGoogle(credencial, op.buscar);
        cofre.apagar("email");
        mudarConfig(op.armazem.pasta, { email: undefined });
      } else if (acao === "/enviar-saida") {
        // Mandar o resultado de uma execução concluída: o clique é a aprovação.
        const senha = cofre.chave("email");
        const c = conta();
        if (!c || !senha) return falha(new Error("Conecte o e-mail em Ferramentas."));
        const r = op.armazem.retrato();
        const tarefa = r.espaco.tarefas.find((t) => t.id === texto("tarefa"));
        const vida = tarefa ? (r.vidas[tarefa.id] ?? vidaNova()) : undefined;
        const concluida = vida?.eventos.find((e) => e.tipo === "concluida" && e.execucao_id === texto("execucao_id"));
        const saidas = (concluida?.dados?.saidas ?? []) as { no_id: string; rotulo: string; formato: "texto" | "documento" | "planilha" | "email"; conteudo: string }[];
        const saida = saidas.find((x) => x.no_id === texto("no_id"));
        // D53: a revisão pediu ajuste: o resultado não sai (nem pelo botão).
        if (saida && pedeAjuste(saida.conteudo)) return falha(new Error("A revisão pediu ajuste antes de sair: peça o ajuste na conversa e envie a versão nova."));
        // O assunto vem do resultado ou, sem título, do pedido daquela execução (D44).
        const pedido = (vida?.eventos ?? []).filter((e) => e.tipo === "entrada" && e.execucao_id === texto("execucao_id")).map((e) => e.texto).join("\n\n");
        // D53: anexar como PDF (o app imprime), no lugar do .docx, quando a pessoa escolhe.
        let anexo: { nome: string; tipo: string; dados: Uint8Array } | undefined;
        if (corpo.pdf === true && op.gerarPdf && saida && (saida.formato === "documento" || saida.formato === "texto")) {
          const titulo = assuntoDaSaida(saida, pedido);
          try {
            const figura = tarefa ? figurasDaTarefa(pastaSaidas, tarefa.nome) : undefined;
            anexo = { nome: `${nomeDeArquivo(titulo)}.pdf`, tipo: "application/pdf", dados: await op.gerarPdf(htmlParaImprimir(saida.conteudo, titulo, figura ? { figura } : {})) };
          } catch (erro) {
            return falha(new Error(`Não deu para gerar o PDF: ${erro instanceof Error ? erro.message : String(erro)}`));
          }
        }
        const montado = saida && tarefa ? emailDaSaida(saida, tarefa.nome, texto("para"), pedido, { anexo }) : undefined;
        if (!montado || !texto("para")) return falha(new Error("Não achei o resultado para mandar."));
        // Etapa 33: o mesmo resultado não sai duas vezes para os mesmos endereços (nem com dois cliques,
        // nem se a IA já mandou na execução). "Enviar de novo…" é a pessoa pedindo: força.
        const destinos = emailsNoTexto(texto("para"));
        const dadosDoEnvio = {
          tarefa_id: tarefa!.id,
          execucao_id: texto("execucao_id"),
          no_id: texto("no_id"),
          tipo: "email",
          destinos: destinos.length ? destinos : [texto("para")],
          assunto: montado.email.assunto,
          resumo: `"${montado.email.assunto}" para ${texto("para")}`,
        };
        const jaSaiu = corpo.ja_saiu === true;
        if (jaSaiu) {
          confirmarEnvio(op.armazem, dadosDoEnvio);
        } else {
          const antes = corpo.forcar === true ? undefined : consultarEnvio(op.armazem, dadosDoEnvio);
          if (antes?.situacao === "ja_enviado") {
            return enviarJson(res, 409, { erro: `Este e-mail já saiu para ${texto("para")} ${quandoFoi(antes.envio.atualizado_em)}.`, ja_enviado: true });
          }
          if (antes?.situacao === "esta_saindo") return enviarJson(res, 409, { erro: "Este e-mail está saindo agora: espere um pouco.", ja_enviado: true });
          if (antes?.situacao === "incerto") {
            return enviarJson(res, 409, { erro: `Não dá para saber se este e-mail saiu da outra vez (${antes.envio.detalhe ?? "a conexão caiu no meio"}). Confira na sua caixa de saída.`, incerto: true });
          }
          try {
            await enviarUmaVez(
              op.armazem,
              dadosDoEnvio,
              () => enviarEmail(c, senha, { ...montado.email, anexos: montado.anexos.map((a) => ({ nome: a.nome, dados: a.dados, tipo: a.tipo })) }, op.criarTransporte, op.buscar),
              { forcar: corpo.forcar === true },
            );
            telemetria.registrar("envio", { resultado: "enviado", conta: c.tipo === "google" ? "google" : "smtp" });
          } catch (erro) {
            telemetria.registrar("envio", { resultado: "falhou", conta: c.tipo === "google" ? "google" : "smtp" });
            if (erro instanceof ErroDeEnvioIncerto) return enviarJson(res, 409, { erro: `${erro.message} Confira na sua caixa de saída.`, incerto: true });
            return falha(erro);
          }
        }
        op.armazem.transacao((atual) => {
          const t = atual.espaco.tarefas.find((x) => x.id === tarefa!.id)!;
          const ctx = { agora: new Date(), novoId: () => randomUUID(), catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
          const nota = jaSaiu
            ? `Você conferiu: o e-mail "${montado.email.assunto}" para ${texto("para")} já tinha saído. O hub não enviou de novo.`
            : `E-mail "${montado.email.assunto}" enviado para ${texto("para")}${montado.anexos.length ? ", com o anexo" : ""}.`;
          // D44: o envio fica registrado com a execução e o resultado, para o painel não oferecer de novo.
          const envio = { execucao_id: texto("execucao_id"), no_id: texto("no_id"), para: texto("para") };
          return { vidas: { [t.id]: registrarNaTarefa(atual.vidas[t.id] ?? vidaNova(), ctx, "nota", nota, { dados: { envio } }) }, resultado: undefined };
        });
        avisarEmBreve();
      } else if (acao !== "" || req.method !== "GET") {
        throw new ErroHttp(404, "Não encontrado.");
      }
      const c = conta();
      return enviarJson(res, 200, { conectada: !!c && cofre.chave("email") !== undefined, conta: c ?? null, google: { configurado: !!clienteGoogle(), embutido: googleEmbutido() } });
    }

    if (caminho.startsWith("/api/github")) {
      const acao = caminho.slice("/api/github".length);
      if (acao === "/conectar") {
        try {
          const usuario = (await chamarGithub(texto("token"), "GET", "/user", undefined, op.buscar)) as { login?: string };
          cofre.guardar("github_api", texto("token"));
          mudarConfig(op.armazem.pasta, { github: { login: usuario.login ?? "" } });
        } catch (erro) {
          return falha(erro);
        }
      } else if (acao === "/desconectar") {
        cofre.apagar("github_api");
        mudarConfig(op.armazem.pasta, { github: undefined });
      } else if (acao !== "" || req.method !== "GET") {
        throw new ErroHttp(404, "Não encontrado.");
      }
      const gh = lerConfig<{ github?: { login: string } }>(op.armazem.pasta).github;
      return enviarJson(res, 200, { conectado: cofre.chave("github_api") !== undefined, login: gh?.login ?? null });
    }

    const acao = caminho.slice("/api/mcp".length);
    if (acao !== "" && req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
    // D81: a URL do login, quando o servidor pede (o painel abre no navegador).
    let entrar: string | undefined;
    const cadastrado = (nome: string) => {
      if (!mcp.servidores().some((s) => s.nome === nome)) throw new Error(`O servidor MCP ${nome || "(sem nome)"} não está cadastrado.`);
    };
    if (acao === "/adicionar") {
      const servidor: ServidorMcp = {
        nome: texto("nome"),
        tipo: corpo.tipo === "http" ? "http" : "stdio",
        confiavel: corpo.confiavel === true,
        ...(corpo.tipo === "http"
          ? { url: texto("url"), ...(corpo.oauth === true ? { oauth: true } : {}) }
          : { comando: texto("comando"), args: Array.isArray(corpo.args) ? (corpo.args as string[]).map(String) : [] }),
      };
      try {
        await mcp.adicionar(servidor);
        // O app da própria pessoa (o Slack pede): o Client ID e, sem PKCE, o segredo, no cofre.
        if (servidor.tipo === "http" && texto("cliente_id")) {
          mcpOAuth.configurarCliente(servidor.nome, texto("cliente_id"), texto("cliente_segredo"));
          await mcp.sair(servidor.nome);
        }
        if (mcp.precisaEntrar(servidor.nome)) entrar = (await mcp.entrar(servidor.nome)).url;
      } catch (erro) {
        return falha(erro);
      }
    } else if (acao === "/entrar") {
      try {
        cadastrado(texto("nome"));
        entrar = (await mcp.entrar(texto("nome"))).url;
      } catch (erro) {
        return falha(erro);
      }
    } else if (acao === "/sair") {
      try {
        cadastrado(texto("nome"));
        await mcp.sair(texto("nome"));
      } catch (erro) {
        return falha(erro);
      }
    } else if (acao === "/cliente") {
      try {
        cadastrado(texto("nome"));
        mcpOAuth.configurarCliente(texto("nome"), texto("cliente_id"), texto("cliente_segredo"));
        await mcp.sair(texto("nome"));
      } catch (erro) {
        return falha(erro);
      }
    } else if (acao === "/remover") {
      await mcp.remover(texto("nome"));
    } else if (acao !== "" || req.method !== "GET") {
      throw new ErroHttp(404, "Não encontrado.");
    }
    if (acao) avisarEmBreve();
    const ferramentas = await mcp.ferramentas().catch(() => []);
    return enviarJson(res, 200, {
      // Tokens e segredos ficam no cofre: aqui só se diz se há login e se o cliente da pessoa está guardado.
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

  // ── arquivos do HUD ──
  function servirArquivo(caminho: string, res: ServerResponse) {
    if (!op.pastaHud) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("O HUD ainda não foi gerado. Rode: npm run build");
    }
    const raiz = resolve(op.pastaHud);
    let alvo = resolve(raiz, `.${decodeURIComponent(caminho)}`);
    if (alvo !== raiz && !alvo.startsWith(raiz + sep)) throw new ErroHttp(403, "Caminho fora do HUD.");
    if (existsSync(alvo) && statSync(alvo).isDirectory()) alvo = join(alvo, "index.html");
    if (!existsSync(alvo)) alvo = join(raiz, "index.html"); // as rotas do HUD ficam no #, mas por garantia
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
      if (pathname === "/mcp") return await tratarMcp(req, res);
      if (pathname.startsWith(PREFIXO_DO_GATEWAY)) return await gateway.tratar(req, res, req.method === "POST" ? await lerCorpo(req) : undefined);
      if (pathname === "/api/espaco") {
        if (req.method === "GET") return enviarJson(res, 200, op.armazem.retrato());
        if (req.method === "PATCH") {
          const corpo = (await lerCorpo(req)) as { mudancas?: unknown } | null;
          if (!Array.isArray(corpo?.mudancas)) throw new ErroHttp(400, "Envie { mudancas: [...] }.");
          const resultado = op.armazem.aplicar(corpo.mudancas as Mudanca[]);
          salvarPendentes();
          avisarEmBreve();
          return enviarJson(res, 200, resultado);
        }
        throw new ErroHttp(405, "Método não permitido.");
      }
      if (pathname === "/api/eventos") return abrirEventos(req, res);
      // D46: a versão deste hub (o painel compara com a dele).
      if (pathname === "/api/versao") return enviarJson(res, 200, { versao: VERSAO, canal: canalDaVersao(), formato: FORMATO_DO_BANCO });
      if (pathname === "/api/atualizacao" || pathname.startsWith("/api/atualizacao/")) return await tratarAtualizacao(pathname, req, res);
      if (pathname === "/api/telemetria" || pathname.startsWith("/api/telemetria/")) return await tratarTelemetria(pathname, req, res);
      // D53: o resultado em PDF (só no app desktop, que imprime com o Chromium).
      if (pathname === "/api/pdf") {
        if (req.method === "GET") return enviarJson(res, 200, { disponivel: !!op.gerarPdf });
        if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
        if (!op.gerarPdf) throw new ErroHttp(409, "O PDF sai só no app do HUD de Criação.");
        const corpo = ((await lerCorpo(req)) ?? {}) as { conteudo?: unknown; titulo?: unknown; tarefa?: unknown };
        const conteudo = typeof corpo.conteudo === "string" ? corpo.conteudo : "";
        if (!conteudo.trim()) throw new ErroHttp(400, "Nada para imprimir.");
        const titulo = typeof corpo.titulo === "string" && corpo.titulo.trim() ? corpo.titulo.trim().slice(0, 120) : "HUD de Criação";
        // D87: os gráficos da tarefa (os .svg da pasta Resultados dela) entram no PDF.
        const tarefa = op.armazem.retrato().espaco.tarefas.find((t) => t.id === corpo.tarefa);
        const pdf = await op.gerarPdf(htmlParaImprimir(conteudo, titulo, tarefa ? { figura: figurasDaTarefa(pastaSaidas, tarefa.nome) } : {}));
        res.writeHead(200, { "Content-Type": "application/pdf", "Cache-Control": "no-store" });
        res.end(Buffer.from(pdf));
        return;
      }
      // D53: o visualizador abre os arquivos que a equipe salvou: só na pasta dos resultados ou
      // numa pasta que a pessoa liberou para leitura (a mesma trava das ferramentas).
      if ((pathname === "/api/arquivo" || pathname === "/api/arquivo/bruto") && req.method === "GET") {
        const pedido = new URL(req.url ?? "/", "http://localhost").searchParams.get("caminho") ?? "";
        const caminho = resolve(pedido);
        const naSaida = caminho.startsWith(resolve(pastaSaidas) + sep);
        if (!pedido || !isAbsolute(pedido) || (!naSaida && permissoes.decidir("ler", caminho).tipo !== "permitir")) {
          throw new ErroHttp(403, "Este arquivo está fora das pastas que o hub pode ler.");
        }
        let dados: Buffer;
        try {
          if (statSync(caminho).size > 20 * 1024 * 1024) throw new ErroHttp(413, "O arquivo passa de 20 MB.");
          dados = readFileSync(caminho);
        } catch (erro) {
          if (erro instanceof ErroHttp) throw erro;
          throw new ErroHttp(404, "Não achei o arquivo (ele pode ter sido movido ou apagado).");
        }
        const nome = basename(caminho);
        if (pathname === "/api/arquivo/bruto") {
          res.writeHead(200, {
            "Content-Type": tipoDoArquivo(nome),
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`,
            "Cache-Control": "no-store",
          });
          res.end(dados);
          return;
        }
        // D87: os gráficos (SVG) e as imagens aparecem como imagem no visualizador.
        if (/\.(svg|png|jpe?g|webp)$/i.test(nome)) return enviarJson(res, 200, { nome, caminho, texto: "", imagem: true });
        try {
          const lido = lerArquivo(nome, new Uint8Array(dados));
          return enviarJson(res, 200, { nome, caminho, texto: lido.texto, ...(lido.aviso ? { aviso: lido.aviso } : {}) });
        } catch (erro) {
          return enviarJson(res, 200, { nome, caminho, texto: "", aviso: erro instanceof Error ? erro.message : String(erro) });
        }
      }
      // D49: o diagnóstico para a pessoa ver, baixar e anexar a um relato (nada sai sozinho).
      if (pathname === "/api/diagnostico" && req.method === "GET") {
        return enviarJson(
          res,
          200,
          montarDiagnostico({
            armazem: op.armazem,
            ias: () => ia.estado(),
            ferramentas: () => {
              const email = lerConfig<{ email?: ContaEmail }>(op.armazem.pasta).email;
              return {
                busca: cofre.chave("tavily") !== undefined,
                email: !email || cofre.chave("email") === undefined ? "nenhum" : email.tipo === "google" ? "google" : "smtp",
                github: cofre.chave("github_api") !== undefined,
                mcp: mcp.servidores().length,
              };
            },
            ...(op.atualizacao ? { atualizacao: () => op.atualizacao?.estado() } : {}),
            desktop: !!op.atualizacao,
          }),
        );
      }
      if (pathname === "/oauth/google" && req.method === "GET") return await voltaDoGoogle(new URL(req.url ?? "/", "http://localhost"), res);
      if (pathname === "/oauth/google-mcp" && req.method === "GET") return await voltaDoGoogleMcp(new URL(req.url ?? "/", "http://localhost"), res);
      if (pathname === "/oauth/mcp" && req.method === "GET") return await voltaDoMcp(new URL(req.url ?? "/", "http://localhost"), res);
      if (pathname === "/api/anexos") {
        // O original de um arquivo anexado ao pedido (D35). O nome vem no cabeçalho X-Nome.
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
        return enviarJson(res, 200, { ...guardarAnexo(op.armazem.pasta, nome, bytes), nome });
      }
      if (pathname === "/api/pacotes" || pathname.startsWith("/api/pacotes/")) return await tratarPacotes(pathname, req, res);
      if (pathname === "/api/ia" || pathname.startsWith("/api/ia/")) return await tratarIa(pathname, req, res);
      if (pathname === "/api/permissoes" || pathname.startsWith("/api/permissoes/")) return await tratarPermissoes(pathname, req, res);
      if (pathname === "/api/projetos" || pathname.startsWith("/api/projetos/")) return await tratarProjetos(pathname, req, res);
      if (pathname === "/api/operacoes" || pathname.startsWith("/api/operacoes/")) return await tratarOperacoes(pathname, req, res);
      if (pathname === "/api/conexoes" || pathname.startsWith("/api/conexoes/")) return await tratarConexoes(pathname, req, res);
      if (pathname === "/api/google" || pathname.startsWith("/api/google/")) return await tratarGoogle(pathname, req, res);
      // Etapa 20: a auditoria das chamadas de ferramenta (?dias=7&ferramenta=&tarefa=&resultado=ok|falhou).
      if (pathname === "/api/auditoria" && req.method === "GET") {
        const q = new URL(req.url ?? "/", "http://localhost").searchParams;
        const resultado = q.get("resultado");
        return enviarJson(res, 200, {
          linhas: auditoria(op.armazem, {
            dias: Math.min(90, Math.max(1, Number(q.get("dias")) || 7)),
            ferramenta: q.get("ferramenta") || undefined,
            tarefa: q.get("tarefa") || undefined,
            resultado: resultado === "ok" || resultado === "falhou" ? resultado : undefined,
          }),
        });
      }
      // Etapa 16: o histórico pesquisável (entregas, pedidos, notas e documentos dos projetos).
      if (pathname === "/api/historico" && req.method === "GET") {
        const busca = new URL(req.url ?? "/", "http://localhost").searchParams;
        const projeto = busca.get("projeto") ?? undefined;
        return enviarJson(res, 200, { achados: buscarNoHistorico(op.armazem, busca.get("q") ?? "", { projeto: projeto || undefined, limite: 30 }) });
      }
      if (pathname === "/api/busca" || pathname.startsWith("/api/busca/")) {
        const cofreBusca = cofre;
        if (req.method === "POST" && pathname.endsWith("/conectar")) {
          const corpo = ((await lerCorpo(req)) ?? {}) as { chave?: unknown };
          const chave = typeof corpo.chave === "string" ? corpo.chave.trim() : "";
          if (!chave) throw new ErroHttp(400, "Cole a chave da Tavily.");
          try {
            await buscarNaTavily("hubagentes teste de conexão", chave, op.buscar);
          } catch (erro) {
            return enviarJson(res, 400, { erro: erro instanceof Error ? erro.message : String(erro) });
          }
          cofreBusca.guardar("tavily", chave);
        } else if (req.method === "POST" && pathname.endsWith("/desconectar")) {
          cofreBusca.apagar("tavily");
        } else if (req.method === "POST" && pathname.endsWith("/testar")) {
          // Uma busca de verdade, para a pessoa ver que funciona (e por onde foi).
          const corpo = ((await lerCorpo(req)) ?? {}) as { consulta?: unknown };
          const consulta = typeof corpo.consulta === "string" && corpo.consulta.trim() ? corpo.consulta.trim().slice(0, 200) : "previsão do tempo hoje";
          try {
            const r = await buscarNaWeb(consulta, { chave: cofreBusca.chave("tavily"), ...(op.buscar ? { buscar: op.buscar } : {}) });
            return enviarJson(res, 200, { consulta, fonte: r.fonte, resultados: r.resultados.slice(0, 3), ...(r.aviso ? { aviso: r.aviso } : {}) });
          } catch (erro) {
            return enviarJson(res, 502, { erro: erro instanceof Error ? erro.message : String(erro) });
          }
        } else if (req.method !== "GET") {
          throw new ErroHttp(405, "Método não permitido.");
        }
        const conectada = cofreBusca.chave("tavily") !== undefined;
        // D44: sem a conta, a busca vai pela Tavily sem chave (se não estiver desligada), com o DuckDuckGo de reserva.
        const fonte = conectada ? "Tavily" : process.env.HUBAGENTES_TAVILY_SEM_CHAVE !== "0" ? "Tavily (sem conta)" : "DuckDuckGo";
        return enviarJson(res, 200, { conectada, fonte });
      }
      if (pathname.startsWith("/api/email") || pathname.startsWith("/api/github") || pathname.startsWith("/api/mcp")) {
        return await tratarIntegracoes(pathname, req, res);
      }
      if (pathname === "/api/copias/desfazer") {
        // Etapa 33: o "Desfazer" do que uma parte mudou nas pastas (o clique da pessoa é a decisão).
        if (req.method !== "POST") throw new ErroHttp(405, "Método não permitido.");
        const corpo = ((await lerCorpo(req)) ?? {}) as Record<string, unknown>;
        const tarefaId = typeof corpo.tarefa === "string" ? corpo.tarefa : "";
        const copiaId = typeof corpo.copia === "string" ? corpo.copia : "";
        const r = op.armazem.retrato();
        const vida = r.vidas[tarefaId];
        const nota = vida?.eventos.find((e) => e.tipo === "nota" && (e.dados?.copia as { id?: unknown } | undefined)?.id === copiaId);
        if (!vida || !nota || !copiaId) throw new ErroHttp(404, "Não achei essa cópia.");
        if (desfazendo.has(copiaId) || vida.eventos.some((e) => e.tipo === "nota" && e.dados?.desfeita === copiaId)) throw new ErroHttp(409, "Estas mudanças já foram desfeitas.");
        desfazendo.add(copiaId);
        try {
          const copia = nota.dados!.copia as { pastas: { pasta: string; antes: string; depois: string }[] };
          const real = (c: string) => {
            try {
              return realpathSync(c);
            } catch {
              return c;
            }
          };
          const autorizadas = permissoes.pastas().map((p) => real(p.caminho));
          const mesma = (a: string, b: string) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
          const liberada = (pasta: string) => autorizadas.some((a) => mesma(a, pasta) || (process.platform === "win32" ? pasta.toLowerCase() : pasta).startsWith((process.platform === "win32" ? a.toLowerCase() : a) + sep));
          let desfeitos = 0;
          const mantidos: { arquivo: string; motivo: string }[] = [];
          for (const p of copia.pastas ?? []) {
            if (!liberada(p.pasta)) {
              mantidos.push({ arquivo: p.pasta, motivo: "a pasta não está mais autorizada (Ferramentas)" });
              continue;
            }
            try {
              const feito = await copias.desfazer(p);
              desfeitos += feito.desfeitos.length;
              mantidos.push(...feito.mantidos.map((m) => ({ ...m, arquivo: join(p.pasta, m.arquivo) })));
            } catch (erro) {
              mantidos.push({ arquivo: p.pasta, motivo: erro instanceof Error ? erro.message : String(erro) });
            }
          }
          const tarefa = r.espaco.tarefas.find((t) => t.id === tarefaId);
          const no = tarefa?.fluxo.nos.find((n) => n.id === nota.no_id);
          const titulo = no?.tipo === "parte" ? tituloDaParte(no, op.catalogo.get(no.receita)) : "a parte";
          const voltaram = desfeitos === 1 ? "1 arquivo voltou como estava" : `${desfeitos.toLocaleString("pt-BR")} arquivos voltaram como estavam`;
          const ficaram = mantidos.length
            ? ` ${mantidos.length === 1 ? "Ficou como está" : "Ficaram como estão"}: ${mantidos.slice(0, 5).map((m) => `${basename(m.arquivo)} (${m.motivo})`).join("; ")}${mantidos.length > 5 ? `; e mais ${mantidos.length - 5}` : ""}.`
            : "";
          op.armazem.transacao((atual) => {
            const t = atual.espaco.tarefas.find((x) => x.id === tarefaId);
            const v = atual.vidas[tarefaId];
            if (!t || !v) return { resultado: undefined };
            const ctx = { agora: new Date(), novoId: () => randomUUID(), catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
            const texto = `Você desfez o que "${titulo}" mudou: ${voltaram}.${ficaram}`;
            return {
              vidas: { [t.id]: registrarNaTarefa(v, ctx, "nota", texto, { ...(nota.execucao_id ? { execucao_id: nota.execucao_id } : {}), ...(nota.no_id ? { no_id: nota.no_id } : {}), dados: { desfeita: copiaId, desfeitos, mantidos: mantidos.slice(0, 20) } }) },
              resultado: undefined,
            };
          });
          avisarEmBreve();
          return enviarJson(res, 200, { desfeitos, mantidos });
        } finally {
          desfazendo.delete(copiaId);
        }
      }
      if (pathname === "/api/desempenho") {
        // D40: como as IAs e as tarefas estão indo (consumo de cada chamada + a conversa das tarefas).
        const dias = Math.min(90, Math.max(1, Number(new URL(req.url ?? "/", "http://localhost").searchParams.get("dias")) || 7));
        const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
        const r = op.armazem.retrato();
        const desempenho: Desempenho = { desde, dias, ...op.armazem.desempenho(desde), conversa: numerosDaConversa(r.vidas, desde) };
        return enviarJson(res, 200, desempenho);
      }
      if (pathname === "/api/consumo" || pathname === "/api/consumo/limites") {
        if (req.method === "POST" && pathname.endsWith("/limites")) {
          gravarLimites(op.armazem.pasta, ((await lerCorpo(req)) ?? {}) as Record<string, number>);
          ia.limitesMudaram(); // limite maior destrava as etapas que pararam por ele
        } else if (req.method !== "GET") {
          throw new ErroHttp(405, "Método não permitido.");
        }
        const { dia, mes } = inicios(new Date());
        return enviarJson(res, 200, { hoje: op.armazem.consumo(dia), mes: op.armazem.consumo(mes), limites: lerLimites(op.armazem.pasta) });
      }
      if (req.method === "GET" || req.method === "HEAD") return servirArquivo(pathname, res);
      throw new ErroHttp(404, "Não encontrado.");
    } catch (erro) {
      const status = erro instanceof ErroHttp ? erro.status : 500;
      if (status === 500) console.error("Erro no servidor:", erro);
      if (!res.headersSent) enviarJson(res, status, { erro: erro instanceof Error ? erro.message : String(erro) });
      else res.end();
    }
  });

  await new Promise<void>((pronto, falha) => {
    servidor.once("error", (erro: NodeJS.ErrnoException) =>
      falha(
        erro.code === "EADDRINUSE"
          ? new Error(`A porta ${op.porta} já está em uso: talvez o hub já esteja rodando. Para outra porta: --porta 4322`)
          : erro,
      ),
    );
    servidor.listen(op.porta, host, pronto);
  });
  porta = (servidor.address() as AddressInfo).port;
  // D48: a abertura conta (o sistema e se é o app desktop); o envio sai meio minuto depois.
  telemetria.registrar("app_aberto", {
    sistema: process.platform === "win32" ? "windows" : process.platform === "darwin" ? "mac" : process.platform === "linux" ? "linux" : "outro",
    desktop: !!op.atualizacao,
  });
  const primeiroEnvio = setTimeout(() => void telemetria.enviar(), 30_000);
  primeiroEnvio.unref();

  // ── agendador ──
  let agenda: NodeJS.Timeout | undefined;
  let operacoes: NodeJS.Timeout | undefined;
  if (op.agendar !== false) {
    const conferir = () => {
      try {
        const disparadas = conferirAgendas(op.armazem, op.catalogo);
        if (disparadas.length) console.log(`Agendamento: começou ${disparadas.join(", ")}.`);
      } catch (erro) {
        console.error("Agendador:", erro instanceof Error ? erro.message : erro);
      }
    };
    conferir();
    agenda = setInterval(conferir, op.intervaloAgenda ?? 30_000);
    // Etapa 19: as operações conferem no mesmo ritmo (cada uma espera a vez dela).
    const operar = () => void operador.conferir().catch((erro) => console.error("Operações:", erro instanceof Error ? erro.message : erro));
    operar();
    operacoes = setInterval(operar, op.intervaloAgenda ?? 30_000);
  }
  // Etapa 42: logo ao ligar, onde cada IA de terminal está (a cópia que o hub roda fica guardada).
  const procuraInicial = op.agendar === false ? undefined : setTimeout(() => void clis.procurarTodos().catch(() => undefined), 1500);
  // A IA confere de tempos em tempos também (uma etapa que parou por cota pode voltar).
  rodarIa();
  const cicloIa = setInterval(rodarIa, op.intervaloAgenda ?? 30_000);

  return {
    url: urlHud(),
    porta,
    async fechar() {
      clearTimeout(primeiroEnvio);
      telemetria.parar();
      clearInterval(agenda);
      clearInterval(operacoes);
      clearInterval(cicloIa);
      clearTimeout(esperaIa);
      ia.parar();
      clis.parar();
      clearTimeout(procuraInicial);
      await mcp.fechar();
      await codigoDasExtensoes.fechar();
      await google.fechar();
      clearInterval(batimento);
      clearTimeout(espera);
      vigia?.close();
      for (const o of ouvintes) o.end();
      await Promise.all([...sessoes.values()].map((t) => t.close()));
      await new Promise<void>((fim) => {
        servidor.close(() => fim());
        servidor.closeAllConnections();
      });
    },
  };
}
