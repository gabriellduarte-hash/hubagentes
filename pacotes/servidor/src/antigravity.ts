/**
 * Antigravity como motor (Etapa 24, D74). Experimental.
 *
 * O SDK do Google (`google-antigravity`, Alpha, só em Python) roda num worker que o servidor abre
 * a cada etapa (`python/antigravity_worker.py`), com o Python do hub:
 * - **O Python:** vai dentro do instalador do hub (D66; `HUBAGENTES_PYTHON`, posto pelo app). Fora
 *   do app, o `python3` do sistema (3.10 ou mais novo).
 * - **O Antigravity:** instalado à parte, com um clique na página IA, numa versão fixa, na pasta de
 *   dados do hub (`pip install --target`). Ele não vai no instalador (uns 43 MB).
 * - **A chave:** a do Gemini, do cofre, pela entrada padrão do worker. Nunca no ambiente: o motor do
 *   SDK herda o ambiente inteiro.
 * - **As ferramentas:** só as do hub, pelo Tool Gateway (um servidor MCP só da etapa). As embutidas
 *   (arquivos, terminal) ficam desligadas; a permissão é do hub.
 * - **A sessão:** a conversa fica em `antigravity/sessoes`, com o id que o hub dá. Numa nova
 *   tentativa da etapa, continua.
 *
 * Conversa com o worker por linhas JSON: o pedido na primeira linha, depois `{"parar": true}`; o
 * worker manda os eventos do contrato (Etapa 23).
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { ErroMotor, PROVEDORES, pedidoAoRetomar, type TipoErroMotor } from "@hubagentes/nucleo";
import { comandoParaRodar, encerrarProcesso } from "./programas";

/** A versão do SDK que o hub instala e testou (Alpha: muda muito entre versões). */
export const VERSAO_ANTIGRAVITY = "0.1.24";
/** O Python mínimo do SDK. */
const PYTHON_MINIMO = [3, 10] as const;

export interface DeteccaoAntigravity {
  /** A versão do Python do hub ("3.12.16"), se ele existe. */
  python?: string | undefined;
  /** O Python serve (3.10 ou mais novo). */
  pythonOk: boolean;
  /** O Antigravity está instalado na pasta do hub. */
  instalado: boolean;
  versao?: string | undefined;
  /** A versão que o hub instala. */
  versaoTestada: string;
}

export interface RodadaAntigravity {
  /** A chave do Gemini (do cofre). */
  chave: string;
  instrucoes: string;
  pedido: string;
  cwd: string;
  /** "padrão" ou vazio: o modelo padrão do SDK. */
  modelo?: string | undefined;
  sinal?: AbortSignal | undefined;
  aoTexto?: ((pedaco: string) => void) | undefined;
  /** O Tool Gateway da etapa. */
  gateway?: { url: string } | undefined;
  /** Etapa 23: a conversa de uma tentativa anterior desta etapa, para continuar. */
  retomar?: string | undefined;
  aoSessao?: ((id: string, retomada: boolean) => void) | undefined;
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
  /** Instala (ou atualiza) a versão testada na pasta do hub. Demora uns minutos. */
  instalar(): Promise<DeteccaoAntigravity>;
  rodar(op: RodadaAntigravity): Promise<ResultadoAntigravity>;
}

/** O Python do hub: o do instalador (o app põe em HUBAGENTES_PYTHON) ou o do sistema. Sempre isolado (-I). */
function pythonPadrao(): string[] {
  const env = process.env.HUBAGENTES_PYTHON;
  if (env) return JSON.parse(env) as string[];
  return [process.platform === "win32" ? "python" : "python3", "-I"];
}

/** O worker: ao lado do servidor (desenvolvimento) ou o que o app diz (HUBAGENTES_WORKER_ANTIGRAVITY). */
function workerPadrao(): string {
  return process.env.HUBAGENTES_WORKER_ANTIGRAVITY ?? fileURLToPath(new URL("../python/antigravity_worker.py", import.meta.url));
}

/** Conferir o Python e a versão instalada do pacote (na pasta do hub). */
const SCRIPT_DETECTAR = [
  "import json, sys",
  "sys.path.insert(0, sys.argv[1])",
  "try:",
  "    import importlib.metadata as m",
  "    v = m.version('google-antigravity')",
  "except Exception:",
  "    v = None",
  "print(json.dumps({'python': sys.version.split()[0], 'antigravity': v}))",
].join("\n");

/** Roda e junta a saída. */
function executar(comando: string[], args: string[], ms: number): Promise<{ codigo: number | null; saida: string; erro: string }> {
  return new Promise((pronto) => {
    let saida = "";
    let erro = "";
    let filho: ReturnType<typeof spawn>;
    try {
      const [programa, ...antes] = comandoParaRodar(comando);
      filho = spawn(programa!, [...antes, ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch {
      return pronto({ codigo: null, saida, erro });
    }
    const tempo = setTimeout(() => encerrarProcesso(filho), ms);
    filho.stdout?.on("data", (d: Buffer) => (saida += d.toString()));
    filho.stderr?.on("data", (d: Buffer) => (erro = `${erro}${d.toString()}`.slice(-3000)));
    filho.on("error", () => {
      clearTimeout(tempo);
      pronto({ codigo: null, saida, erro });
    });
    filho.on("close", (codigo) => {
      clearTimeout(tempo);
      pronto({ codigo, saida, erro });
    });
  });
}

const ajuda = {
  texto: "Abra IA da equipe > Antigravity e clique em Instalar o Antigravity.",
  link: PROVEDORES.antigravity.criarChave,
  rotulo: PROVEDORES.antigravity.rotuloCriar,
};

/** O tipo de erro que o worker mandou, como erro do hub. */
function erroDoWorker(classe: string, mensagem: string): ErroMotor {
  const tipos: Record<string, TipoErroMotor> = { chave: "chave", cota: "cota", rede: "rede", config: "config" };
  const tipo = tipos[classe] ?? "resposta";
  if (tipo === "chave") {
    return new ErroMotor("chave", `O Antigravity recusou a chave do Gemini: ${mensagem}`, undefined, { texto: "Confira a chave do Gemini em IA da equipe." });
  }
  if (tipo === "config") return new ErroMotor("config", mensagem, undefined, ajuda);
  return new ErroMotor(tipo, `O Antigravity não terminou a etapa: ${mensagem}`);
}

export function criarAntigravity(op: { pasta: string; python?: string[]; worker?: string }): AntigravityDoHub {
  const python = op.python ?? pythonPadrao();
  const worker = op.worker ?? workerPadrao();
  const pacotes = join(op.pasta, "antigravity", "pacotes");
  const sessoes = join(op.pasta, "antigravity", "sessoes");

  async function detectar(): Promise<DeteccaoAntigravity> {
    const r = await executar(python, ["-c", SCRIPT_DETECTAR, pacotes], 20_000);
    let lido: { python?: string; antigravity?: string | null } = {};
    try {
      lido = JSON.parse(r.saida.trim().split("\n").at(-1) ?? "{}") as typeof lido;
    } catch {
      lido = {};
    }
    const [maior = 0, menor = 0] = (lido.python ?? "").split(".").map(Number);
    const pythonOk = r.codigo === 0 && (maior > PYTHON_MINIMO[0] || (maior === PYTHON_MINIMO[0] && menor >= PYTHON_MINIMO[1]));
    return { python: lido.python, pythonOk, instalado: pythonOk && !!lido.antigravity, versao: lido.antigravity ?? undefined, versaoTestada: VERSAO_ANTIGRAVITY };
  }

  return {
    detectar,

    async instalar() {
      const antes = await detectar();
      if (!antes.pythonOk) {
        throw new ErroMotor(
          "config",
          antes.python ? `O Antigravity precisa do Python ${PYTHON_MINIMO.join(".")} ou mais novo; este é o ${antes.python}.` : "O hub não achou o Python dele.",
          undefined,
          { texto: "O Python vem com o app do hub. Fora do app, instale o Python 3.12." },
        );
      }
      mkdirSync(pacotes, { recursive: true });
      const r = await executar(
        python,
        ["-m", "pip", "install", "--target", pacotes, "--upgrade", "--only-binary=:all:", "--disable-pip-version-check", "--no-input", `google-antigravity==${VERSAO_ANTIGRAVITY}`],
        15 * 60_000,
      );
      if (r.codigo !== 0) {
        const motivo = r.erro.trim().split("\n").slice(-3).join(" ").slice(0, 400) || `o pip saiu com o código ${r.codigo}`;
        throw new ErroMotor("config", `Não deu para instalar o Antigravity: ${motivo}`, undefined, { texto: "Confira a internet e tente de novo." });
      }
      return detectar();
    },

    async rodar(op) {
      if (!existsSync(worker)) throw new ErroMotor("config", "O worker do Antigravity não está neste hub.");
      mkdirSync(sessoes, { recursive: true });
      const inicio = Date.now();
      const retomada = !!op.retomar;
      const conversa = op.retomar ?? randomUUID().replaceAll("-", "");
      return new Promise((pronto, falhar) => {
        const [programa, ...antes] = comandoParaRodar(python);
        const filho = spawn(programa!, [...antes, worker], { cwd: op.cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
        let terminou = false;
        let erroTexto = "";
        let sessao = { id: conversa, retomada };
        const acabar = (erro?: unknown, valor?: ResultadoAntigravity) => {
          if (terminou) return;
          terminou = true;
          op.sinal?.removeEventListener("abort", parar);
          if (erro) falhar(erro);
          else pronto(valor!);
        };
        // Parar: o worker cancela a resposta; se não sair logo, o processo é encerrado.
        function parar() {
          filho.stdin.write(`${JSON.stringify({ parar: true })}\n`);
          setTimeout(() => encerrarProcesso(filho), 5_000).unref();
          acabar(op.sinal?.reason ?? new Error("A etapa foi interrompida."));
        }
        if (op.sinal?.aborted) {
          encerrarProcesso(filho);
          return acabar(op.sinal.reason ?? new Error("A etapa foi interrompida."));
        }
        op.sinal?.addEventListener("abort", parar, { once: true });
        filho.on("error", (e: NodeJS.ErrnoException) =>
          acabar(e.code === "ENOENT" ? new ErroMotor("config", "O hub não achou o Python dele para rodar o Antigravity.", undefined, ajuda) : new ErroMotor("resposta", `O Antigravity não abriu: ${e.message}`)),
        );
        filho.stderr.on("data", (d: Buffer) => (erroTexto = `${erroTexto}${d.toString()}`.slice(-2000)));
        // O worker pode sair antes do "parar" chegar: escrever depois disso não é erro.
        filho.stdin.on("error", () => undefined);
        createInterface({ input: filho.stdout }).on("line", (linha) => {
          let ev: { tipo?: string; id?: string; retomada?: boolean; pedaco?: string; texto?: string; modelo?: string; entrada?: number; saida?: number; classe?: string; mensagem?: string };
          try {
            ev = JSON.parse(linha) as typeof ev;
          } catch {
            return;
          }
          if (ev.tipo === "sessao" && ev.id) {
            sessao = { id: ev.id, retomada: !!ev.retomada };
            op.aoSessao?.(ev.id, !!ev.retomada);
          } else if (ev.tipo === "texto" && ev.pedaco) {
            op.aoTexto?.(ev.pedaco);
          } else if (ev.tipo === "fim") {
            if (!ev.texto?.trim()) return acabar(new ErroMotor("resposta", "O Antigravity terminou sem resposta."));
            acabar(undefined, {
              texto: ev.texto.trim(),
              ms: Date.now() - inicio,
              modelo: ev.modelo || "Antigravity",
              tokens: { entrada: ev.entrada ?? 0, saida: ev.saida ?? 0 },
              sessao: sessao.id,
              retomada: sessao.retomada,
            });
          } else if (ev.tipo === "erro") {
            acabar(ev.classe === "parada" ? new Error("A etapa foi interrompida.") : erroDoWorker(ev.classe ?? "resposta", ev.mensagem ?? "erro sem mensagem"));
          }
        });
        filho.on("close", (codigo) => {
          const motivo = erroTexto.trim().split("\n").slice(-3).join(" ").slice(0, 400) || `saiu com o código ${codigo}`;
          acabar(new ErroMotor("resposta", `O Antigravity parou sem terminar: ${motivo}`));
        });
        // O pedido vai pela entrada padrão (com a chave); a entrada fica aberta para o "parar".
        filho.stdin.write(
          `${JSON.stringify({
            chave: op.chave,
            instrucoes: op.instrucoes,
            pedido: op.pedido,
            pedido_ao_retomar: pedidoAoRetomar(op.pedido),
            cwd: op.cwd,
            modelo: op.modelo ?? "padrão",
            gateway: op.gateway?.url ?? null,
            pacotes,
            sessoes,
            conversa,
            retomar: retomada,
          })}\n`,
        );
      });
    },
  };
}
