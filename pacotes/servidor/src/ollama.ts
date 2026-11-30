/**
 * O Ollama no computador (D35): o hub descobre se ele está instalado e ligado, quais modelos
 * já estão baixados e quais usam ferramentas, sugere um modelo pelo tamanho da memória e baixa
 * esse modelo pela API do próprio Ollama, com progresso. Assim a pessoa não precisa do
 * terminal para escolher e baixar o modelo.
 *
 * API usada (a nativa do Ollama, em localhost:11434): /api/version, /api/tags, /api/show
 * (capabilities: "tools", "thinking"...) e /api/pull (NDJSON com status, total e completed).
 */
import { spawn } from "node:child_process";
import { platform, totalmem } from "node:os";
import { PROVEDORES } from "@hubagentes/nucleo";
import { comandoParaRodar, encerrarProcesso } from "./programas";

/** A base nativa (sem o /v1 do formato OpenAI). Segue HUBAGENTES_OLLAMA_URL, como o núcleo. */
export const baseOllama = () => PROVEDORES.ollama.base.replace(/\/v1\/?$/, "");

export interface ModeloOllama {
  id: string;
  /** Tamanho em disco, em GB. */
  tamanhoGb: number;
  /** Usa ferramentas (function calling)? undefined = o Ollama não disse. */
  ferramentas?: boolean | undefined;
  /** Modelo que "pensa" antes de responder: mais lento. */
  pensa?: boolean | undefined;
}

export interface Recomendacao {
  id: string;
  tamanhoGb: number;
  motivo: string;
}

export interface EstadoOllama {
  instalado: boolean;
  rodando: boolean;
  versao?: string | undefined;
  modelos: ModeloOllama[];
  recomendado: Recomendacao;
  memoriaGb: number;
  plataforma: "linux" | "windows" | "mac" | "outro";
}

/**
 * O modelo sugerido pela memória do computador. Família qwen3: usa ferramentas e escreve bem
 * em português. Tamanhos aproximados do download.
 */
export function recomendarModelo(memoriaGb: number): Recomendacao {
  const em = `${Math.round(memoriaGb)} GB de memória`;
  if (memoriaGb < 7.5) return { id: "qwen3:1.7b", tamanhoGb: 1.4, motivo: `o mais leve que usa ferramentas, para ${em}` };
  if (memoriaGb < 15) return { id: "qwen3:4b", tamanhoGb: 2.5, motivo: `equilibrado para ${em}` };
  // Sem saber da placa de vídeo, o 14b só vale com bastante memória: no processador, ele é lento.
  if (memoriaGb < 48) return { id: "qwen3:8b", tamanhoGb: 5.2, motivo: `bom para ${em}` };
  return { id: "qwen3:14b", tamanhoGb: 9.3, motivo: `o mais capaz que cabe bem em ${em}` };
}

const plataformaAtual = (): EstadoOllama["plataforma"] =>
  platform() === "linux" ? "linux" : platform() === "win32" ? "windows" : platform() === "darwin" ? "mac" : "outro";

/** `ollama --version` responde? (instalado, mesmo que desligado) */
function temOComando(comando: string[]): Promise<boolean> {
  const [programa, ...args] = comandoParaRodar(comando);
  return new Promise((ok) => {
    const filho = spawn(programa!, [...args, "--version"], { stdio: "ignore", windowsHide: true });
    const relogio = setTimeout(() => encerrarProcesso(filho), 5_000);
    filho.on("error", () => (clearTimeout(relogio), ok(false)));
    filho.on("close", (codigo) => (clearTimeout(relogio), ok(codigo === 0)));
  });
}

async function json<T>(buscar: typeof fetch, caminho: string, corpo?: unknown, tempo = 2_500): Promise<T> {
  const r = await buscar(`${baseOllama()}${caminho}`, {
    method: corpo === undefined ? "GET" : "POST",
    ...(corpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
    signal: AbortSignal.timeout(tempo),
  });
  if (!r.ok) throw new Error(`Ollama respondeu ${r.status}`);
  return (await r.json()) as T;
}

export async function detectarOllama(
  op: { buscar?: typeof fetch; comando?: string[]; memoriaGb?: number } = {},
): Promise<EstadoOllama> {
  const buscar = op.buscar ?? fetch;
  const memoriaGb = op.memoriaGb ?? totalmem() / 1024 ** 3;
  const base: EstadoOllama = {
    instalado: false,
    rodando: false,
    modelos: [],
    recomendado: recomendarModelo(memoriaGb),
    memoriaGb: Math.round(memoriaGb * 10) / 10,
    plataforma: plataformaAtual(),
  };
  const versao = await json<{ version?: string }>(buscar, "/api/version").catch(() => undefined);
  if (!versao) return { ...base, instalado: await temOComando(op.comando ?? ["ollama"]) };
  const tags = await json<{ models?: { name: string; size?: number }[] }>(buscar, "/api/tags").catch(() => ({ models: [] }));
  const modelos = await Promise.all(
    (tags.models ?? []).map(async (m): Promise<ModeloOllama> => {
      const info = await json<{ capabilities?: string[] }>(buscar, "/api/show", { model: m.name }, 4_000).catch(() => undefined);
      return {
        id: m.name,
        tamanhoGb: Math.round(((m.size ?? 0) / 1024 ** 3) * 10) / 10,
        ferramentas: info?.capabilities ? info.capabilities.includes("tools") : undefined,
        pensa: info?.capabilities ? info.capabilities.includes("thinking") : undefined,
      };
    }),
  );
  // Os que usam ferramentas primeiro; depois, os menores.
  modelos.sort((a, b) => Number(b.ferramentas === true) - Number(a.ferramentas === true) || a.tamanhoGb - b.tamanhoGb);
  return { ...base, instalado: true, rodando: true, versao: versao.version, modelos };
}

export interface ProgressoDownload {
  modelo: string;
  /** O que o Ollama diz agora ("pulling manifest", "downloading", "verifying sha256 digest"...). */
  status: string;
  total: number;
  feito: number;
  pronto: boolean;
  erro?: string | undefined;
}

export const MODELO_VALIDO = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9._-]+)?(:[a-z0-9._-]+)?$/i;

/** Um download por vez. `aoMudar` avisa o painel (espaçado: a cada parte, não a cada byte). */
export function criarBaixador(op: { buscar?: typeof fetch; aoMudar?: () => void } = {}) {
  const buscar = op.buscar ?? fetch;
  let atual: ProgressoDownload | null = null;
  let controle: AbortController | null = null;
  let ultimoAviso = 0;
  const avisar = (forcar = false) => {
    if (!forcar && Date.now() - ultimoAviso < 500) return;
    ultimoAviso = Date.now();
    op.aoMudar?.();
  };

  async function baixar(modelo: string) {
    controle = new AbortController();
    try {
      const r = await buscar(`${baseOllama()}/api/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: modelo, stream: true }),
        signal: controle.signal,
      });
      if (!r.ok || !r.body) throw new Error(`O Ollama respondeu ${r.status}.`);
      const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
      // O Ollama baixa em partes (camadas), cada uma com o seu total: o progresso é a soma.
      const partes = new Map<string, { total: number; feito: number }>();
      let resto = "";
      for (;;) {
        const { value, done } = await leitor.read();
        if (done) break;
        resto += value;
        const linhas = resto.split("\n");
        resto = linhas.pop() ?? "";
        for (const linha of linhas) {
          if (!linha.trim()) continue;
          const m = JSON.parse(linha) as { status?: string; digest?: string; total?: number; completed?: number; error?: string };
          if (m.error) throw new Error(m.error);
          if (m.digest && m.total) partes.set(m.digest, { total: m.total, feito: m.completed ?? partes.get(m.digest)?.feito ?? 0 });
          const soma = [...partes.values()].reduce((a, p) => ({ total: a.total + p.total, feito: a.feito + p.feito }), { total: 0, feito: 0 });
          atual = { modelo, status: m.status ?? atual!.status, total: soma.total, feito: soma.feito, pronto: m.status === "success" };
          avisar(atual.pronto);
        }
      }
      if (!atual?.pronto) throw new Error("O download parou antes de terminar.");
    } catch (erro) {
      const cancelado = controle?.signal.aborted;
      atual = { ...(atual ?? { modelo, status: "", total: 0, feito: 0 }), pronto: false, erro: cancelado ? "Download cancelado." : erro instanceof Error ? erro.message : String(erro) };
      avisar(true);
    } finally {
      controle = null;
    }
  }

  return {
    /** Começa a baixar (ou devolve o que já está em andamento). */
    comecar(modelo: string): ProgressoDownload {
      if (!MODELO_VALIDO.test(modelo)) throw new Error("Nome de modelo inválido.");
      if (controle && atual && !atual.pronto && !atual.erro) return atual;
      atual = { modelo, status: "começando", total: 0, feito: 0, pronto: false };
      void baixar(modelo);
      return atual;
    },
    progresso: () => atual,
    cancelar() {
      controle?.abort();
    },
  };
}
