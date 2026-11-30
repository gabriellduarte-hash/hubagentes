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
 *     --tools ""                      sem as ferramentas próprias (terminal, editar...)
 *     --strict-mcp-config --mcp-config {...}
 *                                     só o servidor MCP da etapa (o Tool Gateway do hub)
 *     --allowedTools mcp__hubagentes__<id>,...
 *                                     as ferramentas do hub, que já passam pela caixa de permissão
 *     --no-session-persistence --max-turns 30
 *
 * O hub nunca vê nem guarda a senha, o token ou a chave: o login é do próprio Claude Code. Quem
 * distribuir o hub com o Claude Code precisa aceitar os Termos Comerciais da Anthropic; cada pessoa
 * usa a própria conta.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { ErroMotor, PROVEDORES } from "@hubagentes/nucleo";
import { NOME_NO_MOTOR } from "./gateway";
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
  /** O Tool Gateway da etapa: o endereço e os ids das ferramentas liberadas. */
  gateway?: { url: string; ferramentas: readonly string[] } | undefined;
}

export interface ClaudeCodeDoHub {
  detectar(): Promise<{ instalado: boolean; versao?: string | undefined }>;
  conta(): Promise<ContaClaudeCode>;
  rodar(op: RodadaClaudeCode): Promise<{ texto: string; ms: number; tokens: { entrada: number; saida: number }; modelo?: string | undefined }>;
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
  texto: "No terminal, entre na sua conta: claude auth login. Depois, em IA da equipe, clique em Verificar.",
  link: PROVEDORES.claude_code.criarChave,
  rotulo: PROVEDORES.claude_code.rotuloCriar,
};

/** Os argumentos da etapa (fora daqui só para os testes conferirem). */
export function argumentosDaEtapa(op: RodadaClaudeCode, arquivoDasInstrucoes: string): string[] {
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--append-system-prompt-file",
    arquivoDasInstrucoes,
    "--tools",
    "",
    "--strict-mcp-config",
    "--no-session-persistence",
    "--max-turns",
    "30",
  ];
  if (op.gateway && op.gateway.ferramentas.length) {
    args.push(
      "--mcp-config",
      JSON.stringify({ mcpServers: { [NOME_NO_MOTOR]: { type: "http", url: op.gateway.url } } }),
      "--allowedTools",
      op.gateway.ferramentas.map((id) => `mcp__${NOME_NO_MOTOR}__${id}`).join(","),
    );
  }
  if (op.modelo && op.modelo !== "padrão") args.push("--model", op.modelo);
  return args;
}

type Evento = {
  type?: string;
  subtype?: string;
  event?: { delta?: { type?: string; text?: string } };
  result?: string;
  is_error?: boolean;
  errors?: string[];
  usage?: { input_tokens?: number; output_tokens?: number };
  modelUsage?: Record<string, unknown>;
};

export function criarClaudeCode(comando: string[] = comandoPadrao()): ClaudeCodeDoHub {
  return {
    async detectar() {
      const r = await executar(comando, ["--version"]);
      if (r.codigo !== 0) return { instalado: false };
      return { instalado: true, versao: r.saida.trim().split("\n")[0]?.trim() || undefined };
    },

    async conta() {
      const r = await executar(comando, ["auth", "status"]);
      let metodo: string | undefined;
      try {
        metodo = (JSON.parse(r.saida) as { authMethod?: string }).authMethod;
      } catch {
        metodo = undefined;
      }
      return { logado: r.codigo === 0 && metodo !== "none", metodo };
    },

    rodar(op) {
      const inicio = Date.now();
      // As instruções vão num arquivo (um argumento grande demais quebra no Linux); some no fim.
      const pasta = mkdtempSync(join(tmpdir(), "hubagentes-claude-"));
      const arquivo = join(pasta, "instrucoes.md");
      writeFileSync(arquivo, op.instrucoes, { mode: 0o600 });
      const limpar = () => rmSync(pasta, { recursive: true, force: true });

      return new Promise((pronto, falhar) => {
        const [programa, ...antes] = comandoParaRodar(comando);
        const filho = spawn(programa!, [...antes, ...argumentosDaEtapa(op, arquivo)], { cwd: op.cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
        let final: Evento | undefined;
        let erroTexto = "";
        let terminou = false;
        const acabar = (erro?: unknown, valor?: Awaited<ReturnType<ClaudeCodeDoHub["rodar"]>>) => {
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
        });
        filho.on("close", (codigo) => {
          op.sinal?.removeEventListener("abort", parar);
          if (terminou) return;
          if (final && final.subtype === "success" && !final.is_error && final.result?.trim()) {
            const modelo = final.modelUsage ? Object.keys(final.modelUsage)[0] : undefined;
            return acabar(undefined, {
              texto: final.result.trim(),
              ms: Date.now() - inicio,
              tokens: { entrada: final.usage?.input_tokens ?? 0, saida: final.usage?.output_tokens ?? 0 },
              modelo,
            });
          }
          const motivo = (final?.errors?.join(" ") || final?.result || erroTexto.trim() || `saiu com o código ${codigo}`).slice(0, 400);
          // Sem login (ou com o login vencido), o próprio Claude Code diz no resultado: pede para entrar.
          const semLogin = /log ?in|auth|credential|api key/i.test(motivo);
          acabar(
            semLogin
              ? new ErroMotor("chave", `O Claude Code pediu login: ${motivo}`, undefined, ajudaLogin)
              : new ErroMotor("resposta", `O Claude Code não terminou a etapa: ${motivo}`),
          );
        });
        filho.stdin.end(op.pedido);
      });
    },
  };
}
