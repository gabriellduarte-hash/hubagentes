/**
 * Etapa 43 (D104): o Antigravity pelo CLI oficial do Google (`agy`), com a conta Google da pessoa,
 * no lugar do SDK em Python com a chave do Gemini (Etapa 24, D74). Do jeito da documentação
 * (antigravity.google/docs/cli/headless):
 *
 *   agy --version                     instalado? (clis.ts acha e escolhe a cópia)
 *   agy login --status                entrou? (código 0 = sim)
 *   agy models                        os modelos: o slug e o nome, um por linha
 *   agy --input-format stream-json --output-format stream-json
 *       [--model <slug>] [--conversation <id>] --settings <arquivo>
 *                                     a etapa: o pedido entra pela entrada padrão, numa linha
 *                                     {"event":"user","message":{"content":"…"}}; fechar a entrada
 *                                     encerra depois da resposta. Os eventos saem em linhas: init
 *                                     (conversation_id), step_update (text_delta, tool_info) e
 *                                     result (status, response, usage, error).
 *
 * - **Sem instruções de sistema** no agy: elas vão no começo da mensagem.
 * - **A pasta de trabalho é do hub** (`<dados>/antigravity/trabalho/<id>`), nunca a da pessoa: as
 *   ferramentas próprias dele (arquivos) ficam lá dentro e os comandos são negados (--settings).
 * - **As ferramentas do hub** vão pelo Tool Gateway, num `.agents/mcp_config.json` dessa pasta (o
 *   jeito documentado de pôr um servidor MCP num workspace), liberadas em --settings
 *   (`mcp(hubagentes/*)`): a caixa de permissão do hub continua decidindo cada uso.
 * - **A conversa** fica no próprio agy (`conversation_id`); numa nova tentativa da etapa, continua
 *   (`--conversation`). Se ela sumiu, começa outra.
 * - **O login** é do próprio agy (fica no cofre do sistema); o hub nunca vê o token.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { ErroMotor, pedidoAoRetomar } from "@hubagentes/nucleo";
import { limparLinha } from "./clis";
import { comandoParaRodar, encerrarProcesso } from "./programas";

export interface DeteccaoAntigravity {
  instalado: boolean;
  versao?: string | undefined;
  /** A pessoa já entrou com a conta Google (só quando instalado). */
  logado?: boolean | undefined;
}

export interface ModeloDoAgy {
  id: string;
  nome: string;
}

/** Uma ferramenta própria do agy (ler e escrever na pasta de trabalho), para a conversa. */
export interface UsoNoAgy {
  nome: string;
  entrada: Record<string, unknown>;
  ok: boolean;
  resultado: string;
}

export interface RodadaAntigravity {
  instrucoes: string;
  pedido: string;
  /** "padrão" ou vazio: o modelo padrão do agy; senão o slug (de `agy models`). */
  modelo?: string | undefined;
  sinal?: AbortSignal | undefined;
  aoTexto?: ((pedaco: string) => void) | undefined;
  aoFerramenta?: ((uso: UsoNoAgy) => void) | undefined;
  /** O Tool Gateway da etapa. */
  gateway?: { url: string } | undefined;
  /** Etapa 23: a conversa de uma tentativa anterior desta etapa, para continuar. */
  retomar?: string | undefined;
  aoSessao?: ((id: string, retomada: boolean) => void) | undefined;
  /**
   * D114: a pasta da conversa. O agy trabalha nela com as ferramentas de arquivo dele (os comandos
   * continuam negados) e sem as ferramentas do hub (o arquivo delas ficaria dentro da pasta).
   */
  cwd?: string | undefined;
}

export interface ResultadoAntigravity {
  texto: string;
  ms: number;
  modelo: string;
  tokens: { entrada: number; saida: number };
  sessao: string;
  retomada: boolean;
}

export interface AntigravityDoHub {
  detectar(): Promise<DeteccaoAntigravity>;
  modelos(): Promise<ModeloDoAgy[]>;
  rodar(op: RodadaAntigravity): Promise<ResultadoAntigravity>;
}

/** O comando: `agy`, ou o que HUBAGENTES_AGY disser (os testes usam um de mentira). */
function comandoPadrao(): string[] {
  const env = process.env.HUBAGENTES_AGY;
  return env ? (JSON.parse(env) as string[]) : ["agy"];
}

/** Roda e junta a saída. */
function executar(comando: string[], args: string[], ms: number): Promise<{ codigo: number | null; saida: string }> {
  return new Promise((pronto) => {
    let saida = "";
    let filho: ReturnType<typeof spawn>;
    try {
      const [programa, ...antes] = comandoParaRodar(comando);
      filho = spawn(programa!, [...antes, ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch {
      return pronto({ codigo: null, saida });
    }
    const tempo = setTimeout(() => encerrarProcesso(filho), ms);
    filho.stdout?.on("data", (d: Buffer) => (saida = `${saida}${d.toString()}`.slice(-50_000)));
    filho.stderr?.on("data", () => undefined);
    filho.on("error", () => {
      clearTimeout(tempo);
      pronto({ codigo: null, saida });
    });
    filho.on("close", (codigo) => {
      clearTimeout(tempo);
      pronto({ codigo, saida });
    });
  });
}

const ajudaLogin = { texto: "Na página IAs, no Antigravity, clique em Entrar: o login abre no navegador." };
const ajudaInstalar = { texto: "Na página IAs, no Antigravity, clique em Instalar: o hub baixa o instalador oficial do Google." };

/** "gemini-4-neon-xhigh           Gemini 4 Neon (XHigh)" → { id, nome }. */
export function modelosDoAgy(saida: string): ModeloDoAgy[] {
  const lista: ModeloDoAgy[] = [];
  for (const linha of saida.split(/\r?\n/)) {
    const m = /^\s*([a-z0-9][\w.:-]*)\s{2,}(\S.*?)\s*$/i.exec(limparLinha(linha));
    if (m && !lista.some((x) => x.id === m[1])) lista.push({ id: m[1]!, nome: m[2]! });
  }
  return lista;
}

/** O erro do agy (o `error` do result, ou o que ele escreveu) como erro do hub. */
export function erroDoAgy(mensagem: string): ErroMotor {
  const texto = mensagem.trim().slice(0, 400) || "erro sem mensagem";
  if (/auth|login|sign.?in|credential|unauthenticated/i.test(texto)) return new ErroMotor("chave", `O Antigravity pediu login: ${texto}`, undefined, ajudaLogin);
  if (/quota|rate.?limit|resource.?exhausted|429|too many requests/i.test(texto)) return new ErroMotor("cota", `O Antigravity chegou no limite da conta: ${texto}`, 429);
  if (/model/i.test(texto) && /invalid|unknown|not (found|available|supported)/i.test(texto)) return new ErroMotor("modelo", `O Antigravity não tem este modelo: ${texto}`);
  return new ErroMotor("resposta", `O Antigravity não terminou a etapa: ${texto}`);
}

/** A conversa de antes não existe mais (o agy limpou): quem chamou começa outra. */
class ConversaSumiu extends Error {}

/** A mensagem da etapa: as instruções do hub no começo (o agy não tem instruções de sistema). */
export function mensagemDaEtapa(instrucoes: string, pedido: string): string {
  return `# Como trabalhar nesta etapa\n\n${instrucoes.trim()}\n\n# O pedido\n\n${pedido.trim()}`;
}

type Linha = {
  event?: string;
  conversation_id?: string;
  init?: { conversation_id?: string; model?: string };
  step_update?: {
    conversation_id?: string;
    step_index?: number;
    state?: string;
    step_type?: string;
    tool_name?: string;
    text_delta?: string;
    tool_info?: { name?: string; parameters?: Record<string, unknown>; output?: unknown; error?: { type?: string; message?: string } };
  };
  result?: { conversation_id?: string; status?: string; response?: string; error?: string; usage?: { input_tokens?: number; output_tokens?: number } };
};

export function criarAntigravity(op: { pasta: string; comando?: string[] | (() => string[]) }): AntigravityDoHub {
  const comandoAgora = () => (typeof op.comando === "function" ? op.comando() : (op.comando ?? comandoPadrao()));
  const trabalho = join(op.pasta, "antigravity", "trabalho");

  async function rodarUmaVez(r: RodadaAntigravity, conversa: string | undefined): Promise<ResultadoAntigravity> {
    const inicio = Date.now();
    // Uma pasta só desta rodada: o workspace do agy, com o servidor MCP do hub e as regras.
    const pasta = join(trabalho, randomUUID());
    mkdirSync(join(pasta, ".agents"), { recursive: true });
    const regras = join(pasta, ".agents", "hub-settings.json");
    writeFileSync(regras, JSON.stringify({ permissions: { allow: ["mcp(hubagentes/*)"], deny: ["command(*)"] } }));
    if (r.gateway && !r.cwd) writeFileSync(join(pasta, ".agents", "mcp_config.json"), JSON.stringify({ mcpServers: { hubagentes: { serverUrl: r.gateway.url } } }));
    const limpar = () => rmSync(pasta, { recursive: true, force: true });
    const args = [
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--settings",
      regras,
      ...(r.modelo && r.modelo !== "padrão" ? ["--model", r.modelo] : []),
      ...(conversa ? ["--conversation", conversa] : []),
    ];

    return new Promise((pronto, falhar) => {
      let terminou = false;
      let erroTexto = "";
      let id = conversa ?? "";
      let modelo = r.modelo && r.modelo !== "padrão" ? r.modelo : "Antigravity";
      let avisouSessao = false;
      /** O texto de cada passo de resposta (um DONE pode repetir os pedaços que já vieram). */
      const textos = new Map<number, string>();
      let todo = "";
      const [programa, ...antes] = comandoParaRodar(comandoAgora());
      const filho = spawn(programa!, [...antes, ...args], { cwd: r.cwd ?? pasta, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      // Com a resposta, o agy sai sozinho (a entrada já fechou) e guarda a conversa; com erro ou
      // "Parar", o processo é encerrado. A pasta da rodada some quando ele fecha.
      const acabar = (erro?: unknown, valor?: ResultadoAntigravity) => {
        if (terminou) return;
        terminou = true;
        r.sinal?.removeEventListener("abort", parar);
        if (erro && filho.exitCode === null) encerrarProcesso(filho);
        if (erro) falhar(erro);
        else pronto(valor!);
      };
      function parar() {
        acabar(r.sinal?.reason ?? new Error("A etapa foi interrompida."));
      }
      if (r.sinal?.aborted) {
        encerrarProcesso(filho);
        return parar();
      }
      r.sinal?.addEventListener("abort", parar, { once: true });
      const sessao = (novo: string | undefined) => {
        if (!novo || avisouSessao) return;
        id = novo;
        avisouSessao = true;
        r.aoSessao?.(novo, !!conversa && novo === conversa);
      };
      filho.on("error", (e: NodeJS.ErrnoException) =>
        acabar(e.code === "ENOENT" ? new ErroMotor("config", "O Antigravity (agy) não está instalado neste computador.", undefined, ajudaInstalar) : new ErroMotor("resposta", `O Antigravity não abriu: ${e.message}`)),
      );
      filho.stderr.on("data", (d: Buffer) => (erroTexto = `${erroTexto}${d.toString()}`.slice(-3000)));
      filho.stdin.on("error", () => undefined);
      createInterface({ input: filho.stdout }).on("line", (texto) => {
        let l: Linha;
        try {
          l = JSON.parse(texto) as Linha;
        } catch {
          return;
        }
        if (l.event === "init") {
          if (l.init?.model) modelo = l.init.model;
          sessao(l.conversation_id ?? l.init?.conversation_id);
        } else if (l.event === "step_update" && l.step_update) {
          const s = l.step_update;
          sessao(s.conversation_id ?? l.conversation_id);
          if (s.step_type === "agent_response" && s.text_delta) {
            const passo = s.step_index ?? -1;
            const antesDoPasso = textos.get(passo) ?? "";
            const novo = antesDoPasso && s.text_delta.startsWith(antesDoPasso) ? s.text_delta.slice(antesDoPasso.length) : s.text_delta;
            textos.set(passo, antesDoPasso && s.text_delta.startsWith(antesDoPasso) ? s.text_delta : antesDoPasso + s.text_delta);
            if (novo) {
              todo += novo;
              r.aoTexto?.(novo);
            }
          } else if (s.step_type === "tool" && s.state === "DONE") {
            const nome = s.tool_info?.name ?? s.tool_name ?? "ferramenta";
            // As do hub (pelo gateway) já entram na conversa pelo próprio gateway.
            if (/hubagentes/i.test(nome)) return;
            const saida = s.tool_info?.error?.message ?? (typeof s.tool_info?.output === "string" ? s.tool_info.output : JSON.stringify(s.tool_info?.output ?? ""));
            r.aoFerramenta?.({ nome, entrada: s.tool_info?.parameters ?? {}, ok: !s.tool_info?.error, resultado: String(saida).slice(0, 2000) });
          }
        } else if (l.event === "result" && l.result) {
          const res = l.result;
          sessao(res.conversation_id ?? l.conversation_id);
          if (res.status === "SUCCESS") {
            const final = (res.response ?? "").trim() || todo.trim();
            if (!final) return acabar(new ErroMotor("resposta", "O Antigravity terminou sem resposta."));
            return acabar(undefined, {
              texto: final,
              ms: Date.now() - inicio,
              modelo,
              tokens: { entrada: res.usage?.input_tokens ?? 0, saida: res.usage?.output_tokens ?? 0 },
              sessao: id,
              retomada: !!conversa && id === conversa,
            });
          }
          const motivo = res.error || erroTexto || `terminou com ${res.status ?? "erro"}`;
          if (conversa && /conversation/i.test(motivo) && /not found|no such|unknown|invalid/i.test(motivo)) return acabar(new ConversaSumiu(motivo));
          if (res.status === "CANCELED" || res.status === "INTERRUPTED") return acabar(new Error("A etapa foi interrompida."));
          return acabar(erroDoAgy(motivo));
        }
      });
      filho.on("close", (codigo) => {
        limpar();
        const motivo = erroTexto.trim().split("\n").slice(-3).join(" ") || `saiu com o código ${codigo}`;
        if (conversa && /conversation/i.test(motivo) && /not found|no such|unknown|invalid/i.test(motivo)) return acabar(new ConversaSumiu(motivo));
        acabar(/auth/i.test(motivo) ? erroDoAgy(motivo) : new ErroMotor("resposta", `O Antigravity parou sem terminar: ${motivo.slice(0, 400)}`));
      });
      const conteudo = mensagemDaEtapa(r.instrucoes, conversa ? pedidoAoRetomar(r.pedido) : r.pedido);
      filho.stdin.end(`${JSON.stringify({ event: "user", message: { content: conteudo } })}\n`);
    });
  }

  return {
    async detectar() {
      const comando = comandoAgora();
      const v = await executar(comando, ["--version"], 10_000);
      if (v.codigo !== 0) return { instalado: false };
      const versao = /(\d+\.\d+\.\d+[\w.+-]*)/.exec(v.saida)?.[1] ?? (v.saida.trim().split("\n")[0] || undefined);
      const status = await executar(comando, ["login", "--status"], 15_000);
      return { instalado: true, versao, logado: status.codigo === 0 };
    },

    async modelos() {
      const r = await executar(comandoAgora(), ["models"], 20_000);
      if (r.codigo !== 0) throw new ErroMotor("config", "Não deu para listar os modelos do Antigravity.", undefined, ajudaLogin);
      return modelosDoAgy(r.saida);
    },

    async rodar(r) {
      const retomar = r.retomar?.trim() || undefined;
      if (retomar) {
        try {
          return await rodarUmaVez(r, retomar);
        } catch (erro) {
          if (!(erro instanceof ConversaSumiu)) throw erro;
        }
      }
      return rodarUmaVez(r, undefined);
    },
  };
}
