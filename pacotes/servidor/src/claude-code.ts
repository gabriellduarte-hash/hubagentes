/**
 * Claude Code como motor (D39): usa o plano do Claude da pessoa pelo Claude Code que ELA instalou
 * e em que ELA entrou (`claude auth login`). O hub roda o programa sem modificação, do jeito da
 * documentação oficial (modo sem tela):
 *
 *   claude --version                  está instalado?
 *   claude auth status                está logado? (código 0 = sim; JSON com authMethod)
 *   claude -p                         a etapa: o pedido entra pela entrada padrão
 *     --output-format stream-json --verbose --include-partial-messages
 *                                     eventos em linhas: text_delta (o texto chegando) e result
 *     --append-system-prompt-file     quem o agente é (as instruções do hub)
 *     --tools ""                      sem as ferramentas próprias, quando o hub não as liga
 *     --tools Read,Edit,Bash,...      Etapa 34: as próprias que a parte pode usar, com:
 *       --add-dir <pastas>            as outras pastas liberadas (a primeira é a de trabalho)
 *       --permission-mode default --permission-prompt-tool mcp__hubagentes__permissao
 *                                     cada pedido de permissão vai para o hub, que decide pelas
 *                                     mesmas regras das ferramentas dele (e pergunta no cartão)
 *       --settings {"permissions":{"ask":[...]}}
 *                                     todo uso das próprias pergunta (ao hub), até as leituras
 *                                     nas pastas de trabalho e os comandos só de leitura
 *       --restricted                  (2.1.248+) sem os arquivos de configuração da pessoa (o
 *                                     --settings acima continua valendo): quem
 *                                     decide é o hub; as ferramentas ficam nas pastas liberadas
 *     --strict-mcp-config --mcp-config {...}
 *                                     só o servidor MCP da etapa (o Tool Gateway do hub)
 *     --allowedTools mcp__hubagentes__<id>,...
 *                                     as ferramentas do hub, que já passam pela caixa de permissão
 *     --session-id <uuid> | --resume <uuid>
 *                                     Etapa 23: a sessão da etapa; numa nova tentativa da mesma
 *                                     etapa, a conversa continua (o Claude Code guarda a sessão no
 *                                     histórico dele, como guarda as da pessoa)
 *     --max-turns 30
 *
 * O hub nunca vê nem guarda a senha, o token ou a chave: o login é do próprio Claude Code. Quem
 * distribuir o hub com o Claude Code precisa aceitar os Termos Comerciais da Anthropic; cada pessoa
 * usa a própria conta.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { type Afazer, type ContextoOcupado, ErroMotor, estadoDoAfazer, PROVEDORES, pedidoAoRetomar } from "@hubagentes/nucleo";
import { NOME_NO_MOTOR, PERMISSAO_NO_GATEWAY } from "./gateway";
import { comandoParaRodar, encerrarProcesso } from "./programas";

export interface ContaClaudeCode {
  logado: boolean;
  /** claude.ai (assinatura), api_key, oauth_token... (como o Claude Code diz). */
  metodo?: string | undefined;
}

export interface RodadaClaudeCode {
  instrucoes: string;
  pedido: string;
  cwd: string;
  /** "padrão" ou vazio: o modelo do plano; senão um apelido (opus, sonnet, haiku) ou um id. */
  modelo?: string | undefined;
  sinal?: AbortSignal | undefined;
  aoTexto?: ((pedaco: string) => void) | undefined;
  /** O Tool Gateway da etapa: o endereço e os ids das ferramentas liberadas (`permissao`: tem a de permissão). */
  gateway?: { url: string; ferramentas: readonly string[]; permissao?: boolean | undefined } | undefined;
  /** Etapa 34: as ferramentas próprias que o hub liga (Read, Edit, Bash...) e as outras pastas liberadas. */
  proprias?: { ferramentas: readonly string[]; pastas: readonly string[] } | undefined;
  /** Etapa 34: cada ferramenta própria pedida e o resultado dela (para a conversa). */
  aoFerramenta?: ((uso: UsoNoClaudeCode) => void) | undefined;
  /** Etapa 23: a sessão de uma tentativa anterior desta etapa, para continuar a conversa. */
  retomar?: string | undefined;
  /** Sem sessão gravada (o teste de conexão: nada fica no histórico do Claude Code). */
  semSessao?: boolean | undefined;
  /** Etapa 23: a sessão da etapa, assim que começa (`retomada`: é a de antes). */
  aoSessao?: ((id: string, retomada: boolean) => void) | undefined;
  /** Etapa 45: liga o TodoWrite (a lista de afazeres que o Claude Code mantém), numa etapa de trabalho. */
  lista?: boolean | undefined;
  /** Etapa 45: a lista de afazeres, inteira, a cada TodoWrite. */
  aoAfazeres?: ((itens: Afazer[]) => void) | undefined;
  /** Etapa 45: o contexto ocupado (a cada resposta do modelo; a janela, quando ele diz). */
  aoContexto?: ((contexto: ContextoOcupado) => void) | undefined;
}

/** Etapa 45: a lista do TodoWrite ({todos: [{content, status, activeForm}]}) como afazeres. */
export function afazeresDoClaudeCode(entrada: Record<string, unknown> | undefined): Afazer[] {
  const todos = Array.isArray(entrada?.todos) ? entrada.todos : [];
  return todos.flatMap((t): Afazer[] => {
    const x = (t ?? {}) as { content?: unknown; status?: unknown };
    return typeof x.content === "string" && x.content.trim() ? [{ texto: x.content.trim(), estado: estadoDoAfazer(x.status) }] : [];
  });
}

/** Etapa 45: o contexto de uma resposta do modelo (a entrada, com o cache, mais a saída). */
export function contextoDaMensagem(uso: Record<string, unknown> | undefined): number {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return uso ? num(uso.input_tokens) + num(uso.cache_creation_input_tokens) + num(uso.cache_read_input_tokens) + num(uso.output_tokens) : 0;
}

/** Etapa 34: uma ferramenta própria do Claude Code, quando ele pede e quando volta o resultado. */
export type UsoNoClaudeCode =
  | { fase: "pedida"; id: string; nome: string; entrada: Record<string, unknown> }
  | { fase: "feita"; id: string; ok: boolean; resultado: string };

/** A partir desta versão existe o `--restricted`. */
const VERSAO_DO_RESTRITO = [2, 1, 248] as const;

/** "2.1.331 (Claude Code)" tem o `--restricted`? */
export function temRestrito(versao: string | undefined): boolean {
  const partes = /(\d+)\.(\d+)\.(\d+)/.exec(versao ?? "")?.slice(1).map(Number);
  if (!partes) return false;
  for (const [i, minimo] of VERSAO_DO_RESTRITO.entries()) {
    const parte = partes[i] ?? 0;
    if (parte !== minimo) return parte > minimo;
  }
  return true;
}

/** A sessão de uma rodada: um id novo, ou o de antes para continuar. */
export interface SessaoDaRodada {
  id: string;
  retomar: boolean;
}

/** O Claude Code só aceita um UUID como id de sessão. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A sessão de antes não existe mais (o Claude Code limpou o histórico): começa outra. */
class SessaoSumiu extends Error {}

export interface ResultadoClaudeCode {
  texto: string;
  ms: number;
  tokens: { entrada: number; saida: number };
  modelo?: string | undefined;
  /** Etapa 23: o id da sessão e se ela continuou a de antes. */
  sessao: string;
  retomada: boolean;
}

export interface ClaudeCodeDoHub {
  detectar(): Promise<{ instalado: boolean; versao?: string | undefined }>;
  conta(): Promise<ContaClaudeCode>;
  rodar(op: RodadaClaudeCode): Promise<ResultadoClaudeCode>;
}

/** O comando: `claude`, ou o que HUBAGENTES_CLAUDE_CODE disser (os testes usam um de mentira). */
function comandoPadrao(): string[] {
  const env = process.env.HUBAGENTES_CLAUDE_CODE;
  return env ? (JSON.parse(env) as string[]) : ["claude"];
}

/** Roda e junta a saída (para --version e auth status). */
function executar(comando: string[], args: string[], ms = 15_000): Promise<{ codigo: number | null; saida: string }> {
  return new Promise((pronto) => {
    let saida = "";
    let filho: ReturnType<typeof spawn>;
    try {
      const [programa, ...antes] = comandoParaRodar(comando);
      filho = spawn(programa!, [...antes, ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch {
      return pronto({ codigo: null, saida: "" });
    }
    const tempo = setTimeout(() => encerrarProcesso(filho), ms);
    filho.stdout?.on("data", (d: Buffer) => (saida += d.toString()));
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

const ajudaLogin = {
  texto: "No terminal, entre na sua conta: claude auth login. Depois, na página IAs, clique em Verificar.",
  link: PROVEDORES.claude_code.criarChave,
  rotulo: PROVEDORES.claude_code.rotuloCriar,
};

/** Os argumentos da etapa (fora daqui só para os testes conferirem). */
export function argumentosDaEtapa(op: RodadaClaudeCode, arquivoDasInstrucoes: string, sessao?: SessaoDaRodada, opcoes: { restrito?: boolean } = {}): string[] {
  // Etapa 34: as próprias só com a permissão pelo hub (sem ela, o Claude Code decidiria sozinho).
  const proprias = op.proprias?.ferramentas.length && op.gateway?.permissao ? op.proprias : undefined;
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--append-system-prompt-file",
    arquivoDasInstrucoes,
    "--tools",
    // D130: "Skill" deixa o Claude Code usar as skills (~/.claude/skills e .claude/skills da pasta).
    // O pedido de permissão dela, se vier, passa: o hub não a conhece (é do próprio agente).
    [...(proprias?.ferramentas ?? []), "Skill", ...(op.lista ? ["TodoWrite"] : [])].join(","),
    "--strict-mcp-config",
    ...(sessao ? [sessao.retomar ? "--resume" : "--session-id", sessao.id] : ["--no-session-persistence"]),
    "--max-turns",
    "30",
  ];
  if (proprias) {
    if (opcoes.restrito) args.push("--restricted");
    args.push("--permission-mode", "default", "--permission-prompt-tool", `mcp__${NOME_NO_MOTOR}__${PERMISSAO_NO_GATEWAY}`);
    // Sozinho, o Claude Code lê nas pastas de trabalho e roda alguns comandos (ls, cat, git status)
    // sem perguntar. Com "ask" para cada ferramenta própria, todo uso passa pelo hub, que decide
    // pelas regras da pessoa (o .env, um atalho para fora, o modo manual) e só pergunta quando precisa.
    // "ask" vale antes do "allow" das configurações da pessoa.
    args.push("--settings", JSON.stringify({ permissions: { ask: proprias.ferramentas } }));
    if (proprias.pastas.length) args.push("--add-dir", ...proprias.pastas);
  }
  if (op.gateway && (op.gateway.ferramentas.length || proprias)) {
    args.push("--mcp-config", JSON.stringify({ mcpServers: { [NOME_NO_MOTOR]: { type: "http", url: op.gateway.url } } }));
    if (op.gateway.ferramentas.length) args.push("--allowedTools", op.gateway.ferramentas.map((id) => `mcp__${NOME_NO_MOTOR}__${id}`).join(","));
  }
  if (op.modelo && op.modelo !== "padrão") args.push("--model", op.modelo);
  return args;
}

type Bloco = { type?: string; id?: string; name?: string; input?: Record<string, unknown>; tool_use_id?: string; content?: unknown; is_error?: boolean };

type Evento = {
  type?: string;
  subtype?: string;
  message?: { content?: Bloco[] | string; usage?: Record<string, unknown>; model?: string };
  /** No `system`/`init`: o modelo da sessão (D131: a tela mostra o nome dele, não "padrão"). */
  model?: string;
  event?: { delta?: { type?: string; text?: string } };
  result?: string;
  is_error?: boolean;
  errors?: string[];
  usage?: { input_tokens?: number; output_tokens?: number };
  modelUsage?: Record<string, unknown>;
};

/** O texto de um tool_result (uma string ou uma lista de blocos). */
function textoDoResultado(conteudo: unknown): string {
  if (typeof conteudo === "string") return conteudo;
  if (Array.isArray(conteudo)) {
    return conteudo
      .map((c) => (c && typeof c === "object" && typeof (c as { text?: unknown }).text === "string" ? (c as { text: string }).text : ""))
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

/**
 * Etapa 42: `comando` pode ser uma função (o arquivo que o hub escolheu, clis.ts), lida a cada vez
 * que o programa roda: trocar de cópia vale na próxima etapa.
 */
export function criarClaudeCode(qual: string[] | (() => string[]) = comandoPadrao()): ClaudeCodeDoHub {
  const comandoAgora = () => (typeof qual === "function" ? qual() : qual);
  /** A versão instalada (uma vez por cópia): decide o `--restricted`. */
  let versao: { de: string; promessa: Promise<string | undefined> } | undefined;
  const versaoInstalada = () => {
    const comando = comandoAgora();
    if (versao?.de !== JSON.stringify(comando)) {
      versao = {
        de: JSON.stringify(comando),
        promessa: executar(comando, ["--version"]).then(
          (r) => (r.codigo === 0 ? r.saida.trim() : undefined),
          () => undefined,
        ),
      };
    }
    return versao.promessa;
  };
  async function rodarUmaVez(op: RodadaClaudeCode, sessao: SessaoDaRodada | undefined): Promise<ResultadoClaudeCode> {
    const inicio = Date.now();
    const restrito = op.proprias?.ferramentas.length ? temRestrito(await versaoInstalada()) : false;
    // As instruções vão num arquivo (um argumento grande demais quebra no Linux); some no fim.
    const pasta = mkdtempSync(join(tmpdir(), "hubagentes-claude-"));
    const arquivo = join(pasta, "instrucoes.md");
    writeFileSync(arquivo, op.instrucoes, { mode: 0o600 });
    const limpar = () => rmSync(pasta, { recursive: true, force: true });
    if (sessao) op.aoSessao?.(sessao.id, sessao.retomar);

    return new Promise((pronto, falhar) => {
      const [programa, ...antes] = comandoParaRodar(comandoAgora());
      const filho = spawn(programa!, [...antes, ...argumentosDaEtapa(op, arquivo, sessao, { restrito })], { cwd: op.cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      let final: Evento | undefined;
      let modeloDaSessao: string | undefined;
      let erroTexto = "";
      let terminou = false;
      const acabar = (erro?: unknown, valor?: ResultadoClaudeCode) => {
        if (terminou) return;
        terminou = true;
        limpar();
        if (erro) falhar(erro);
        else pronto(valor!);
      };
      const parar = () => {
        encerrarProcesso(filho);
        acabar(op.sinal?.reason ?? new Error("A etapa foi interrompida."));
      };
      if (op.sinal?.aborted) return parar();
      op.sinal?.addEventListener("abort", parar, { once: true });

      filho.on("error", (e: NodeJS.ErrnoException) =>
        acabar(
          e.code === "ENOENT"
            ? new ErroMotor("config", "O Claude Code não está instalado neste computador.", undefined, ajudaLogin)
            : new ErroMotor("resposta", `O Claude Code não abriu: ${e.message}`),
        ),
      );
      filho.stderr.on("data", (d: Buffer) => (erroTexto = `${erroTexto}${d.toString()}`.slice(-2000)));
      createInterface({ input: filho.stdout }).on("line", (linha) => {
        let ev: Evento;
        try {
          ev = JSON.parse(linha) as Evento;
        } catch {
          return;
        }
        if (ev.type === "stream_event" && ev.event?.delta?.type === "text_delta" && ev.event.delta.text) op.aoTexto?.(ev.event.delta.text);
        if (ev.type === "result") final = ev;
        // D131: o modelo principal da sessão (o modelUsage também lista os ajudantes, como o Haiku).
        if (!modeloDaSessao && ev.type === "system" && typeof ev.model === "string" && ev.model) modeloDaSessao = ev.model;
        if (!modeloDaSessao && ev.type === "assistant" && typeof ev.message?.model === "string" && ev.message.model) modeloDaSessao = ev.message.model;
        // Etapa 45: o contexto a cada resposta do modelo, e a lista de afazeres a cada TodoWrite.
        if (ev.type === "assistant") {
          const usados = contextoDaMensagem(ev.message?.usage);
          if (usados) op.aoContexto?.({ usados });
          if (Array.isArray(ev.message?.content)) {
            for (const b of ev.message.content) if (b.type === "tool_use" && b.name === "TodoWrite") op.aoAfazeres?.(afazeresDoClaudeCode(b.input));
          }
        }
        if (ev.type === "result" && ev.modelUsage) {
          // A janela do modelo vem no fim ({modelo: {contextWindow}}).
          const janela = Object.values(ev.modelUsage).map((m) => (m as { contextWindow?: unknown } | null)?.contextWindow).find((j) => typeof j === "number");
          const usados = contextoDaMensagem(ev.usage as Record<string, unknown> | undefined);
          if (typeof janela === "number" && usados) op.aoContexto?.({ usados, janela });
        }
        // Etapa 34: as ferramentas próprias (as do hub, mcp__..., o hub já registra).
        if (op.aoFerramenta && Array.isArray(ev.message?.content)) {
          for (const b of ev.message.content) {
            if (ev.type === "assistant" && b.type === "tool_use" && b.id && b.name && !b.name.startsWith("mcp__") && b.name !== "TodoWrite") {
              op.aoFerramenta({ fase: "pedida", id: b.id, nome: b.name, entrada: b.input ?? {} });
            } else if (ev.type === "user" && b.type === "tool_result" && b.tool_use_id) {
              op.aoFerramenta({ fase: "feita", id: b.tool_use_id, ok: b.is_error !== true, resultado: textoDoResultado(b.content) });
            }
          }
        }
      });
      filho.on("close", (codigo) => {
        op.sinal?.removeEventListener("abort", parar);
        if (terminou) return;
        if (final && final.subtype === "success" && !final.is_error && final.result?.trim()) {
          const modelo = modeloDaSessao ?? (final.modelUsage ? Object.keys(final.modelUsage)[0] : undefined);
          return acabar(undefined, {
            texto: final.result.trim(),
            ms: Date.now() - inicio,
            tokens: { entrada: final.usage?.input_tokens ?? 0, saida: final.usage?.output_tokens ?? 0 },
            modelo,
            sessao: sessao?.id ?? "",
            retomada: !!sessao?.retomar,
          });
        }
        const motivo = (final?.errors?.join(" ") || final?.result || erroTexto.trim() || `saiu com o código ${codigo}`).slice(0, 400);
        // Etapa 23: a sessão de antes não existe mais: quem chamou começa outra.
        if (sessao?.retomar && /no conversation found/i.test(`${motivo} ${erroTexto}`)) return acabar(new SessaoSumiu(motivo));
        // Sem login (ou com o login vencido), o próprio Claude Code diz no resultado: pede para entrar.
        const semLogin = /log ?in|auth|credential|api key/i.test(motivo);
        acabar(
          semLogin
            ? new ErroMotor("chave", `O Claude Code pediu login: ${motivo}`, undefined, ajudaLogin)
            : new ErroMotor("resposta", `O Claude Code não terminou a etapa: ${motivo}`),
        );
      });
      filho.stdin.end(sessao?.retomar ? pedidoAoRetomar(op.pedido) : op.pedido);
    });
  }

  return {
    async detectar() {
      const r = await executar(comandoAgora(), ["--version"]);
      if (r.codigo !== 0) return { instalado: false };
      return { instalado: true, versao: r.saida.trim().split("\n")[0]?.trim() || undefined };
    },

    async conta() {
      const r = await executar(comandoAgora(), ["auth", "status"]);
      let metodo: string | undefined;
      try {
        metodo = (JSON.parse(r.saida) as { authMethod?: string }).authMethod;
      } catch {
        metodo = undefined;
      }
      return { logado: r.codigo === 0 && metodo !== "none", metodo };
    },

    async rodar(op) {
      if (op.semSessao) return rodarUmaVez(op, undefined);
      const retomar = op.retomar && UUID.test(op.retomar) ? op.retomar : undefined;
      if (retomar) {
        try {
          return await rodarUmaVez(op, { id: retomar, retomar: true });
        } catch (erro) {
          if (!(erro instanceof SessaoSumiu)) throw erro;
        }
      }
      return rodarUmaVez(op, { id: randomUUID(), retomar: false });
    },
  };
}
