/**
 * Etapa 13 (D79): o código dos pacotes tool e integration roda aqui, sempre fora do processo do
 * hub (arquitetura v0.3 §8.6 e §8.13). Desde a Etapa 14 (D80), fica no SDK: o hub e o simulador
 * (`hubagentes testar`) rodam o código do mesmo jeito, com as mesmas barreiras. Cada pacote ativo é um servidor MCP por stdio, num
 * processo Node separado, com:
 *
 * - **arquivos**: o modelo de permissões do Node (`--permission`): lê só a pasta do pacote e a
 *   pasta de dados dele; escreve só na pasta de dados dele. Sem outros programas
 *   (child_process), sem workers, sem módulos nativos;
 * - **memória**: `--max-old-space-size` (passou, o Node aborta);
 * - **tempo**: cada chamada tem o limite da definição; passou, o processo é morto;
 * - **rede**: sem rede declarada, no Linux o sistema corta a rede (`unshare -rn`); em todo lugar,
 *   uma guarda dentro do processo só deixa conectar nos endereços declarados (isso é conferido
 *   pelo Node do pacote, não pelo sistema: a tela diz qual dos dois vale);
 * - **ambiente limpo**: nada do ambiente do hub; só as credenciais que a pessoa deu ao pacote,
 *   cada uma na variável que a definição declarou.
 *
 * Os agentes recebem só as ferramentas declaradas (com o título e a descrição que a pessoa viu
 * na instalação, não os do servidor), como `ext__<pacote>__<ferramenta>`.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { AcessoDaFerramenta, DefinicaoDeCodigo } from "@hubagentes/contratos";
import { ErroHub, type Ferramenta } from "@hubagentes/nucleo";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";

/** Um pacote com código ativo, como o gerenciador de extensões entrega. */
export interface PacoteDeCodigoAtivo {
  id: string;
  nome: string;
  versao: string;
  /** A pasta do pacote (o caminho real). */
  pasta: string;
  definicao: DefinicaoDeCodigo;
  /** Os cargos que recebem as ferramentas. */
  cargos: readonly string[];
}

/** O que este computador garante. */
export interface Isolamento {
  /** O Node tem o modelo de permissões (sem ele, o hub não roda código de pacote). */
  arquivos: boolean;
  /** O sistema corta a rede de quem não declarou rede (Linux, com unshare). */
  redeDoSistema: boolean;
}

export interface FerramentaDeExtensao {
  pacote: { id: string; nome: string };
  nomeOriginal: string;
  titulo: string;
  acesso: AcessoDaFerramenta;
  ferramenta: Ferramenta;
}

export interface CodigoDasExtensoes {
  isolamento(): Isolamento;
  /** As ferramentas que o cargo recebe (liga os processos que faltam). */
  ferramentas(cargo: string | undefined): Promise<FerramentaDeExtensao[]>;
  /** Uma ferramenta já listada (pelo id). */
  ferramenta(id: string): FerramentaDeExtensao | undefined;
  chamar(id: string, argumentos: Record<string, unknown>, sinal?: AbortSignal): Promise<string>;
  /** O último problema ao rodar cada pacote (para a página Extensões). */
  problemas(): Record<string, string>;
  /** Para os processos de pacotes que saíram, mudaram de versão ou de credencial. */
  sincronizar(): void;
  fechar(): Promise<void>;
}

export interface OpcoesCodigo {
  /** A pasta de dados do hub: cada pacote ganha `<dados>/pacotes/<id>/.dados`. */
  pastaDados: string;
  /**
   * O valor de uma credencial que a pessoa deu ao pacote (no hub, vem do cofre; no simulador do
   * SDK, da linha de comando). Sem valor, a variável não vai para o processo.
   */
  credencial: (pacote: string, credencial: string) => string | undefined;
  pacotes: () => readonly PacoteDeCodigoAtivo[];
  /** O Node que roda o código (padrão: o do hub; no app, o Electron como Node). */
  node?: readonly string[];
  /** Para os testes: finge o que o computador garante. */
  isolamento?: Isolamento;
  /** Sem uso por este tempo, o processo é fechado (padrão: 5 minutos). */
  ocioso_ms?: number;
}

const TEMPO_PARA_LIGAR = 15_000;
const OCIOSO = 5 * 60_000;
const LIMITE_DA_RESPOSTA = 20_000;

/**
 * A guarda de rede, carregada antes do código do pacote (`--import data:`). Fecha as portas do
 * Node para endereços fora da lista: TCP e TLS (o fetch passa por aqui), UDP e DNS. Os métodos
 * trocados ficam somente leitura; process.binding já é negado pelo modelo de permissões.
 */
const GUARDA_DE_REDE = `
import net from "node:net";
import dgram from "node:dgram";
import dns from "node:dns";
const lista = JSON.parse(process.env.HUBAGENTES_REDE || "[]");
const pode = (h) => typeof h === "string" && lista.some((p) => (p.startsWith("*.") ? h.endsWith(p.slice(1)) : h.toLowerCase() === p));
const negado = (h) => Object.assign(new Error("hubagentes: o pacote não declarou a rede para " + h), { code: "EACCES" });
const fixar = (alvo, nome, valor) => Object.defineProperty(alvo, nome, { value: valor, writable: false, configurable: false });
const conectar = net.Socket.prototype.connect;
fixar(net.Socket.prototype, "connect", function (...args) {
  const a = Array.isArray(args[0]) ? args[0][0] : args[0];
  let host;
  if (a && typeof a === "object") host = a.path ? null : (a.host ?? "localhost");
  else if (typeof a === "string" && Number.isNaN(Number(a))) host = null;
  else host = typeof args[1] === "string" ? args[1] : "localhost";
  if (host !== null && !pode(host)) {
    process.nextTick(() => this.destroy(negado(host)));
    return this;
  }
  return conectar.apply(this, args);
});
for (const k of ["send", "connect"]) fixar(dgram.Socket.prototype, k, function () { throw negado("UDP"); });
const procurar = dns.lookup;
fixar(dns, "lookup", function (h, ...resto) {
  if (!pode(h)) { const cb = resto.at(-1); if (typeof cb === "function") return process.nextTick(() => cb(negado(h))); throw negado(h); }
  return procurar.call(this, h, ...resto);
});
const procurarP = dns.promises.lookup;
fixar(dns.promises, "lookup", (h, ...resto) => (pode(h) ? procurarP(h, ...resto) : Promise.reject(negado(h))));
for (const alvo of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) {
  for (const k of Object.keys(alvo)) if (/^resolve|^reverse$/.test(k) && typeof alvo[k] === "function") fixar(alvo, k, () => { throw negado("DNS"); });
}
// O hub fechou a conversa (ou caiu): o servidor sai, mesmo com uma conexão aberta segurando.
process.stdin.once("close", () => setTimeout(() => process.exit(0), 500).unref());
`;
const GUARDA_URL = `data:text/javascript;base64,${Buffer.from(GUARDA_DE_REDE).toString("base64")}`;

/** O id que a IA vê: `ext__<pacote>_<hash>__<ferramenta>` (até 64 caracteres, único por pacote). */
export function idDaFerramentaDeExtensao(pacote: string, ferramenta: string): string {
  const ultimo = (pacote.split(".").at(-1) ?? "pacote").replace(/[^a-z0-9]/g, "_").slice(0, 10);
  const hash = createHash("sha256").update(pacote).digest("hex").slice(0, 4);
  return `ext__${ultimo}_${hash}__${ferramenta}`;
}

const ACESSO_NO_HUB: Record<AcessoDaFerramenta, Ferramenta["acesso"]> = { ler: "ler", escrever: "escrever", enviar: "externo" };

let sondado: Isolamento | undefined;
/** O que este computador garante (sondado uma vez, com o Node que vai rodar o código). */
export function sondarIsolamento(node: readonly string[] = [process.execPath]): Isolamento {
  if (sondado) return sondado;
  const [comando, ...antes] = node;
  const env = { ELECTRON_RUN_AS_NODE: "1", PATH: process.env.PATH ?? "" };
  const arquivos =
    spawnSync(comando!, [...antes, "--permission", "-e", "process.exit(process.permission && !process.permission.has('child') ? 0 : 3)"], {
      env,
      timeout: 10_000,
      stdio: "ignore",
      windowsHide: true,
    }).status === 0;
  const redeDoSistema =
    process.platform === "linux" &&
    spawnSync("unshare", ["-rn", "--", comando!, ...antes, "-e", "0"], { env, timeout: 10_000, stdio: "ignore" }).status === 0;
  sondado = { arquivos, redeDoSistema };
  return sondado;
}

interface Rodando {
  chave: string;
  pacote: PacoteDeCodigoAtivo;
  transporte: StdioClientTransport;
  pronto: Promise<{ cliente: Client; transporte: StdioClientTransport; lista: { name: string; inputSchema?: unknown }[] }>;
  saida: string;
  fechado: boolean;
  ocioso?: NodeJS.Timeout;
}

const mensagem = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

export function criarCodigoDasExtensoes(op: OpcoesCodigo): CodigoDasExtensoes {
  const node = op.node ?? [process.execPath];
  const isolamento = () => op.isolamento ?? sondarIsolamento(node);
  const rodando = new Map<string, Rodando>();
  const listadas = new Map<string, FerramentaDeExtensao>();
  const ultimosProblemas = new Map<string, string>();

  /** As credenciais que a pessoa deu ao pacote, cada uma na variável declarada. */
  const credenciais = (p: PacoteDeCodigoAtivo) => {
    const env: Record<string, string> = {};
    for (const c of p.definicao.credenciais) {
      const valor = op.credencial(p.id, c.id);
      if (valor) env[c.variavel] = valor;
    }
    return env;
  };

  /** Muda a versão, a pasta, a definição ou uma credencial: o processo é outro. */
  const chaveDe = (p: PacoteDeCodigoAtivo) =>
    createHash("sha256")
      .update(JSON.stringify([p.versao, p.pasta, p.definicao, credenciais(p)]))
      .digest("hex");

  /** O processo (comando e argumentos), com as barreiras que este computador tem. */
  function comando(p: PacoteDeCodigoAtivo, trabalho: string) {
    const [programa, ...antes] = node;
    const { limites, rede, principal } = p.definicao;
    const args = [
      ...antes,
      "--permission",
      `--allow-fs-read=${p.pasta}`,
      `--allow-fs-read=${trabalho}`,
      `--allow-fs-write=${trabalho}`,
      `--max-old-space-size=${limites.memoria_mb}`,
      "--import",
      GUARDA_URL,
      join(p.pasta, principal),
    ];
    if (!rede.length && isolamento().redeDoSistema) return { programa: "unshare", args: ["-rn", "--", programa!, ...args] };
    return { programa: programa!, args };
  }

  /**
   * Fecha o processo do pacote: fecha a entrada (o servidor sai sozinho) e, sem esperar o
   * código, mata em seguida (`ja`: na hora, para o código preso e o hub fechando).
   */
  function fechar(id: string, ja = false) {
    const r = rodando.get(id);
    if (!r) return;
    rodando.delete(id);
    r.fechado = true;
    clearTimeout(r.ocioso);
    const pid = r.transporte.pid;
    const matar = () => {
      if (!pid) return;
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // já saiu
      }
    };
    void r.transporte.close().catch(() => undefined);
    if (ja) matar();
    else setTimeout(matar, 1000).unref();
  }

  const lembrarUso = (r: Rodando) => {
    clearTimeout(r.ocioso);
    r.ocioso = setTimeout(() => fechar(r.pacote.id), op.ocioso_ms ?? OCIOSO);
    r.ocioso.unref();
  };

  /** Por que o processo parou, pelo que ele escreveu no stderr. */
  function motivoDaQueda(r: Rodando): string {
    const s = r.saida;
    if (/heap out of memory|Reached heap limit|Allocation failed/i.test(s)) {
      return `o código passou do limite de memória (${r.pacote.definicao.limites.memoria_mb} MB) e foi parado`;
    }
    const negado = /ERR_ACCESS_DENIED[^\n]*\n?[^\n]*/.exec(s)?.[0];
    if (negado) return `o código tentou algo fora do permitido e foi parado (${negado.replace(/\s+/g, " ").slice(0, 200)})`;
    // A última linha útil: sem a pilha ("at ..."), a marca "^" e a versão que o Node escreve no fim.
    const ultima = s
      .trim()
      .split("\n")
      .filter((l) => l.trim() && !/^\s+at\s/.test(l) && !/^\s*\^+\s*$/.test(l) && !/^Node\.js v\d/.test(l))
      .at(-1);
    return ultima ? `o código parou: ${ultima.slice(0, 300)}` : "o código parou";
  }

  function ligar(p: PacoteDeCodigoAtivo): Rodando {
    const chave = chaveDe(p);
    const existente = rodando.get(p.id);
    if (existente && existente.chave === chave && !existente.fechado) return existente;
    if (existente) fechar(p.id);
    if (!isolamento().arquivos) {
      throw new ErroHub("Este computador não consegue isolar o código dos pacotes (o Node do hub não tem o modelo de permissões). As ferramentas das extensões ficam paradas.");
    }
    const trabalho = join(op.pastaDados, "pacotes", p.id, ".dados");
    const temporaria = join(trabalho, "tmp");
    mkdirSync(temporaria, { recursive: true });
    const { programa, args } = comando(p, trabalho);
    const transporte = new StdioClientTransport({
      command: programa,
      args,
      cwd: trabalho,
      stderr: "pipe",
      env: {
        HOME: trabalho,
        USERPROFILE: trabalho,
        TMPDIR: temporaria,
        TMP: temporaria,
        TEMP: temporaria,
        LANG: process.env.LANG ?? "C.UTF-8",
        ELECTRON_RUN_AS_NODE: "1",
        HUBAGENTES_PACOTE: p.id,
        HUBAGENTES_REDE: JSON.stringify(p.definicao.rede),
        ...(process.platform === "win32" && process.env.SYSTEMROOT ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}),
        ...credenciais(p),
      },
    });
    const r: Rodando = { chave, pacote: p, transporte, saida: "", fechado: false, pronto: undefined as never };
    transporte.stderr?.on("data", (d: Buffer) => {
      r.saida = (r.saida + d.toString("utf8")).slice(-4000);
    });
    transporte.onclose = () => {
      if (!r.fechado) ultimosProblemas.set(p.id, motivoDaQueda(r));
      r.fechado = true;
      if (rodando.get(p.id) === r) rodando.delete(p.id);
    };
    r.pronto = (async () => {
      const cliente = new Client({ name: "hubagentes", version: "0.1.0" });
      let relogio: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          (async () => {
            await cliente.connect(transporte);
          })(),
          new Promise((_, falhar) => {
            relogio = setTimeout(() => falhar(new Error(`o servidor do pacote não respondeu em ${TEMPO_PARA_LIGAR / 1000} s`)), TEMPO_PARA_LIGAR);
          }),
        ]);
        const { tools } = await cliente.listTools(undefined, { timeout: TEMPO_PARA_LIGAR });
        return { cliente, transporte, lista: tools };
      } catch (erro) {
        await new Promise((pronto) => setTimeout(pronto, 50));
        const motivo = r.saida ? motivoDaQueda(r) : mensagem(erro);
        throw new ErroHub(`${p.nome} não ligou: ${motivo}`);
      } finally {
        clearTimeout(relogio);
      }
    })();
    r.pronto.catch((erro) => {
      ultimosProblemas.set(p.id, mensagem(erro));
      if (rodando.get(p.id) === r) fechar(p.id, true);
    });
    rodando.set(p.id, r);
    lembrarUso(r);
    return r;
  }

  /** A ferramenta como a definição declara (sem o esquema do servidor). */
  function declarada(p: PacoteDeCodigoAtivo, f: DefinicaoDeCodigo["ferramentas"][number], esquema: Record<string, unknown> = { type: "object", properties: {} }): FerramentaDeExtensao {
    return {
      pacote: { id: p.id, nome: p.nome },
      nomeOriginal: f.nome,
      titulo: f.titulo,
      acesso: f.acesso,
      ferramenta: {
        id: idDaFerramentaDeExtensao(p.id, f.nome),
        nome: f.titulo,
        descricao: `[extensão ${p.nome}] ${f.descricao}`.slice(0, 1000),
        acesso: ACESSO_NO_HUB[f.acesso],
        entrada: z.record(z.string(), z.unknown()),
        esquema,
      },
    };
  }

  /**
   * Uma ferramenta pelo id: a já listada ou, se o pacote foi reinstalado ou mudou no meio da
   * etapa, a declarada por um pacote ativo. De pacote que saiu, nada.
   */
  function procurar(id: string): FerramentaDeExtensao | undefined {
    const listada = listadas.get(id);
    if (listada && op.pacotes().some((p) => p.id === listada.pacote.id)) return listada;
    for (const p of op.pacotes()) {
      const f = p.definicao.ferramentas.find((x) => idDaFerramentaDeExtensao(p.id, x.nome) === id);
      if (f) return declarada(p, f);
    }
    return undefined;
  }

  async function ferramentasDe(p: PacoteDeCodigoAtivo): Promise<FerramentaDeExtensao[]> {
    const { lista } = await ligar(p).pronto;
    ultimosProblemas.delete(p.id);
    const doServidor = new Map(lista.map((t) => [t.name, t]));
    const faltam = p.definicao.ferramentas.filter((f) => !doServidor.has(f.nome)).map((f) => f.nome);
    if (faltam.length) ultimosProblemas.set(p.id, `o servidor do pacote não tem ${faltam.join(", ")}, que a definição declara`);
    return p.definicao.ferramentas.flatMap((f) => {
      const t = doServidor.get(f.nome);
      if (!t) return [];
      const esquema = (t.inputSchema && typeof t.inputSchema === "object" ? t.inputSchema : { type: "object", properties: {} }) as Record<string, unknown>;
      const { $schema: _s, ...limpo } = esquema;
      const daExtensao = declarada(p, f, limpo);
      listadas.set(daExtensao.ferramenta.id, daExtensao);
      return [daExtensao];
    });
  }

  return {
    isolamento,

    async ferramentas(cargo) {
      if (!cargo) return [];
      const todas: FerramentaDeExtensao[] = [];
      for (const p of op.pacotes()) {
        if (!p.cargos.includes(cargo)) continue;
        try {
          todas.push(...(await ferramentasDe(p)));
        } catch (erro) {
          // Um pacote que não liga não segura a etapa: fica marcado na página Extensões.
          ultimosProblemas.set(p.id, mensagem(erro));
        }
      }
      return todas;
    },

    ferramenta: procurar,

    async chamar(id, argumentos, sinal) {
      const f = procurar(id);
      const p = f && op.pacotes().find((x) => x.id === f.pacote.id);
      if (!f || !p) throw new Error(`A ferramenta ${id} não está disponível agora.`);
      const r = ligar(p);
      const { cliente } = await r.pronto;
      const limite = p.definicao.limites.tempo_s;
      let relogio: NodeJS.Timeout | undefined;
      let estourou = false;
      const parar = () => fechar(p.id, true);
      sinal?.addEventListener("abort", parar, { once: true });
      try {
        const resposta = (await Promise.race([
          cliente.callTool({ name: f.nomeOriginal, arguments: argumentos }, undefined, { timeout: (limite + 5) * 1000 }),
          new Promise((_, falhar) => {
            relogio = setTimeout(() => {
              estourou = true;
              fechar(p.id, true);
              falhar(new Error(`${p.nome}: o código passou do limite de tempo (${limite} s) e foi parado`));
            }, limite * 1000);
          }),
        ])) as { content?: { type: string; text?: string }[]; isError?: boolean };
        const texto = (resposta.content ?? [])
          .map((c) => (c.type === "text" ? (c.text ?? "") : `[${c.type}]`))
          .join("\n")
          .trim()
          .slice(0, LIMITE_DA_RESPOSTA);
        if (resposta.isError) throw new Error(texto || `${f.titulo} falhou`);
        return texto || "(sem resposta)";
      } catch (erro) {
        if (estourou || sinal?.aborted) throw erro;
        if (r.fechado) {
          await new Promise((pronto) => setTimeout(pronto, 50));
          throw new Error(`${p.nome}: ${motivoDaQueda(r)}`);
        }
        throw erro;
      } finally {
        clearTimeout(relogio);
        sinal?.removeEventListener("abort", parar);
        if (!r.fechado) lembrarUso(r);
      }
    },

    problemas: () => Object.fromEntries(ultimosProblemas),

    sincronizar() {
      const ativos = new Map(op.pacotes().map((p) => [p.id, p]));
      for (const [id, r] of rodando) {
        const p = ativos.get(id);
        if (!p || chaveDe(p) !== r.chave) fechar(id);
      }
      for (const id of ultimosProblemas.keys()) if (!ativos.has(id)) ultimosProblemas.delete(id);
      for (const [id, f] of listadas) if (!ativos.has(f.pacote.id)) listadas.delete(id);
    },

    async fechar() {
      for (const id of [...rodando.keys()]) fechar(id, true);
      await new Promise((pronto) => setTimeout(pronto, 20));
    },
  };
}
