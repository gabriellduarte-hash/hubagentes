/**
 * Etapa 25 (v0.4 §15): comparar as IAs. A mesma tarefa do Patch roda em cada IA escolhida, uma
 * depois da outra, cada uma na própria cópia do projeto de demonstração (nas saídas, em
 * "Comparações"). O hub mede sozinho: roda os testes originais e compara os arquivos.
 *
 * Por que fora das tarefas: numa tarefa entram a troca automática de IA, a revisão do Hex e a
 * política da equipe. Na comparação, cada IA faz a etapa sozinha, do começo ao fim.
 *
 * O Patch trabalha só na cópia: as ferramentas de código veem só essa pasta, e tudo que perguntaria
 * à pessoa (um comando fora da lista segura, um caminho de fora) é negado e contado. Os testes rodam
 * com o Node do próprio hub (no app, o do Electron), porque nem todo computador tem o Node.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  type Comparacao,
  ErroMotor,
  FERRAMENTAS_DA_COMPARACAO,
  ferramentasDoCargo,
  type IaNaComparacao,
  mudancaDoProjeto,
  NOME_DO_PROJETO_DEMO,
  pedidoDaComparacao,
  PROJETO_DE_DEMONSTRACAO,
  type Provedor,
  RODAR_TESTES,
  relatorioDaComparacao,
  type ResumoDosTestes,
  resumoDosTestes,
  TESTES_DO_PROJETO_DEMO,
} from "@hubagentes/nucleo";
import { executarFerramenta } from "./caixa";
import { ambienteLimpo } from "./codigo";
import type { MotorDeExecucao } from "./motores";
import type { Permissoes } from "./permissoes";
import { encerrarProcesso } from "./programas";

/** Uma IA pronta para a comparação: o adaptador, a chave e o modelo (os mesmos de uma etapa). */
export interface MotorDaComparacao {
  motor: MotorDeExecucao;
  chave: string;
  modelo: string;
}

export interface UsoDaComparacao {
  comparacaoId: string;
  provedor: Provedor;
  modelo: string;
  entrada: number;
  saida: number;
  ms: number;
  ferramentas: number;
  ok: boolean;
}

export interface OpcoesComparacao {
  pastaDados: string;
  pastaSaidas: string;
  /** A IA com o modelo que o Patch usaria. Lança ErroMotor se ela não estiver conectada. */
  motorDe(provedor: Provedor): Promise<MotorDaComparacao>;
  /** As instruções do Patch da equipe. */
  instrucoes(): string;
  /** Vai para a tabela de uso (o Desempenho e a escolha automática leem dali). */
  registrarUso?(uso: UsoDaComparacao): void;
  aoMudar?(): void;
  agora?: () => Date;
  novoId?: () => string;
  /** Quanto cada IA pode levar (padrão: 15 minutos). */
  tempoPorIa?: number;
  /** O Node que roda os testes (padrão: o do hub; no app, o Electron como Node). */
  node?: readonly string[];
}

export interface Comparacoes {
  /** A comparação mais recente (rodando ou terminada). */
  atual(): Comparacao | undefined;
  /** Começa com estas IAs, na ordem. Lança se já há uma rodando ou a lista está vazia. */
  comecar(provedores: readonly Provedor[]): Comparacao;
  /** Para a comparação que está rodando (a IA da vez é interrompida; as outras não começam). */
  parar(): boolean;
  /** Espera a comparação rodando terminar (testes). */
  terminar(): Promise<void>;
  fechar(): void;
}

const TEMPO_DOS_TESTES = 60_000;
const LIMITE_DA_RESPOSTA = 4000;
const GUARDADAS = 5;

/** Caminho real, mesmo de um arquivo que ainda não existe (segue os atalhos da parte que existe). */
function real(caminho: string): string {
  let atual = resolve(caminho);
  const resto: string[] = [];
  while (!existsSync(atual) && dirname(atual) !== atual) {
    resto.unshift(basename(atual));
    atual = dirname(atual);
  }
  try {
    return join(realpathSync(atual), ...resto);
  } catch {
    return resolve(caminho);
  }
}

const comparavel = (c: string) => (process.platform === "win32" ? c.toLowerCase() : c);

/** As permissões da comparação: só a cópia do projeto, para ler, escrever e rodar. */
export function permissoesDaCopia(pasta: string, agora: () => Date = () => new Date()): Permissoes {
  const raiz = real(pasta);
  const dentro = (alvo: string) => {
    const a = comparavel(real(alvo));
    const r = comparavel(raiz);
    return a === r || a.startsWith(r.endsWith(sep) ? r : r + sep);
  };
  const desde = agora().toISOString();
  return {
    casa: homedir(),
    pastas: () => [{ caminho: raiz, escrita: true, codigo: true, desde }],
    autorizar: () => {
      throw new Error("Na comparação, o Patch trabalha só no projeto de demonstração.");
    },
    remover: () => {},
    resolver: (caminho) => {
      const bruto = (caminho ?? "").trim();
      if (!bruto || bruto === ".") return raiz;
      return real(isAbsolute(bruto) ? bruto : join(raiz, bruto));
    },
    decidir: (_acao, caminho) => (dentro(caminho) ? { tipo: "permitir" } : { tipo: "negar", motivo: "fica fora do projeto de demonstração da comparação" }),
  };
}

/** Escreve o projeto de demonstração numa pasta (que precisa estar vazia ou não existir). */
export function escreverProjeto(pasta: string, arquivos: Readonly<Record<string, string>> = PROJETO_DE_DEMONSTRACAO) {
  for (const [caminho, texto] of Object.entries(arquivos)) {
    const destino = join(pasta, ...caminho.split("/"));
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, texto);
  }
}

/** Os arquivos de texto do projeto como estão (caminhos com "/"; sem node_modules nem .git). */
export function lerProjeto(pasta: string): Record<string, string> {
  const arquivos: Record<string, string> = {};
  const andar = (dir: string) => {
    for (const nome of readdirSync(dir)) {
      if (nome === "node_modules" || nome === ".git") continue;
      const caminho = join(dir, nome);
      const info = statSync(caminho);
      if (info.isDirectory()) andar(caminho);
      else if (info.isFile() && info.size <= 512 * 1024 && Object.keys(arquivos).length < 200) {
        arquivos[relative(pasta, caminho).split(sep).join("/")] = readFileSync(caminho, "utf8");
      }
    }
  };
  if (existsSync(pasta)) andar(pasta);
  return arquivos;
}

/**
 * Roda os testes do projeto com o Node do hub (TAP, para ler o resumo). No app, o executável é o
 * Electron: ELECTRON_RUN_AS_NODE faz dele um Node comum.
 */
export function rodarTestes(pasta: string, node: readonly string[], sinal?: AbortSignal): Promise<{ saida: string; resumo?: ResumoDosTestes }> {
  return new Promise((pronto) => {
    const [comando, ...antes] = node;
    const filho = spawn(comando!, [...antes, "--test", "--test-reporter=tap", ...TESTES_DO_PROJETO_DEMO], {
      cwd: pasta,
      env: { ...ambienteLimpo(), ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
      windowsHide: true,
    });
    let saida = "";
    const juntar = (d: Buffer) => {
      saida += d.toString("utf8");
      if (saida.length > 200_000) saida = saida.slice(-100_000);
    };
    filho.stdout?.on("data", juntar);
    filho.stderr?.on("data", juntar);
    const parar = () => encerrarProcesso(filho, true);
    const relogio = setTimeout(parar, TEMPO_DOS_TESTES);
    sinal?.addEventListener("abort", parar, { once: true });
    filho.on("error", (e) => {
      clearTimeout(relogio);
      pronto({ saida: `Não deu para rodar os testes: ${e.message}` });
    });
    filho.on("close", () => {
      clearTimeout(relogio);
      sinal?.removeEventListener("abort", parar);
      const resumo = resumoDosTestes(saida);
      pronto(resumo ? { saida, resumo } : { saida });
    });
  });
}

/** A medida do hub: o projeto como a IA deixou, com os testes originais, numa pasta temporária. */
async function medir(pasta: string, node: readonly string[]): Promise<ResumoDosTestes | undefined> {
  const medida = mkdtempSync(join(tmpdir(), "hubagentes-medida-"));
  try {
    escreverProjeto(medida, lerProjeto(pasta));
    escreverProjeto(medida, Object.fromEntries(TESTES_DO_PROJETO_DEMO.map((t) => [t, PROJETO_DE_DEMONSTRACAO[t]!])));
    return (await rodarTestes(medida, node)).resumo;
  } finally {
    rmSync(medida, { recursive: true, force: true });
  }
}

/** Uma pasta nova para a comparação nas saídas: "Comparações/2026-12-08 18h40" (ou "… (2)"). */
function pastaNova(saidas: string, quando: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const nome = `${quando.getFullYear()}-${p(quando.getMonth() + 1)}-${p(quando.getDate())} ${p(quando.getHours())}h${p(quando.getMinutes())}`;
  const base = join(saidas, "Comparações");
  let pasta = join(base, nome);
  for (let n = 2; existsSync(pasta); n++) pasta = join(base, `${nome} (${n})`);
  mkdirSync(pasta, { recursive: true });
  return pasta;
}

const mensagemDe = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

export function criarComparacoes(op: OpcoesComparacao): Comparacoes {
  const agora = op.agora ?? (() => new Date());
  const novoId = op.novoId ?? (() => crypto.randomUUID());
  const node = op.node ?? [process.execPath];
  const arquivo = join(op.pastaDados, "comparacoes.json");

  const lerGuardadas = (): Comparacao[] => {
    try {
      const dados = JSON.parse(readFileSync(arquivo, "utf8")) as { comparacoes?: Comparacao[] };
      return Array.isArray(dados.comparacoes) ? dados.comparacoes : [];
    } catch {
      return [];
    }
  };
  let guardadas = lerGuardadas();
  // Uma comparação que rodava quando o hub fechou não continua: fica como parada.
  for (const c of guardadas) {
    if (c.estado !== "rodando") continue;
    c.estado = "parada";
    for (const ia of c.ias) if (ia.estado === "rodando" || ia.estado === "esperando") ia.estado = "parada";
  }

  const gravar = () => {
    try {
      mkdirSync(op.pastaDados, { recursive: true });
      const tmp = `${arquivo}.${process.pid}.tmp`;
      writeFileSync(tmp, `${JSON.stringify({ comparacoes: guardadas.slice(0, GUARDADAS) }, null, 2)}\n`);
      renameSync(tmp, arquivo);
    } catch (e) {
      console.error("Comparação:", mensagemDe(e));
    }
  };
  let ultimoAviso = 0;
  const mudou = (agoraMesmo = false) => {
    if (!agoraMesmo && Date.now() - ultimoAviso < 250) return;
    ultimoAviso = Date.now();
    op.aoMudar?.();
  };

  let rodando: { comparacao: Comparacao; controle: AbortController; fim: Promise<void> } | undefined;

  async function rodarUma(c: Comparacao, ia: IaNaComparacao, controle: AbortController) {
    const copia = join(c.pasta!, ia.provedor, NOME_DO_PROJETO_DEMO);
    escreverProjeto(copia);
    ia.pasta = copia;
    ia.estado = "rodando";
    ia.inicio = agora().toISOString();
    gravar();
    mudou(true);
    const inicio = Date.now();
    let usos = 0;
    let modelo = ia.modelo;
    try {
      const pronta = await op.motorDe(ia.provedor);
      modelo = pronta.modelo;
      ia.modelo = modelo;
      const permissoes = permissoesDaCopia(copia, agora);
      const negar = async () => {
        ia.negadas++;
        mudou();
        return false;
      };
      const permitidas = new Set<string>(FERRAMENTAS_DA_COMPARACAO);
      const executar = async (id: string, argumentos: Record<string, unknown>): Promise<string> => {
        usos++;
        ia.ferramentas[id] = (ia.ferramentas[id] ?? 0) + 1;
        mudou();
        if (id === RODAR_TESTES.id) {
          const r = await rodarTestes(copia, node, controle.signal);
          const fim = r.resumo ? `\n[resumo: ${r.resumo.passaram} de ${r.resumo.total} passaram, ${r.resumo.falharam} falharam]` : "";
          return `${r.saida.length > 12_000 ? `[início cortado]\n${r.saida.slice(-12_000)}` : r.saida}${fim}`;
        }
        if (!permitidas.has(id)) throw new Error("Essa ferramenta não entra na comparação: use as de código e rodar_testes.");
        const feito = await executarFerramenta(id, argumentos, { permissoes, perguntar: negar });
        return feito.paraModelo;
      };
      const sinal = AbortSignal.any([controle.signal, AbortSignal.timeout(op.tempoPorIa ?? 15 * 60_000)]);
      const r = await pronta.motor.rodar({
        provedor: ia.provedor,
        chave: pronta.chave,
        modelo,
        instrucoes: op.instrucoes(),
        pedido: pedidoDaComparacao(copia),
        ferramentas: [...ferramentasDoCargo(FERRAMENTAS_DA_COMPARACAO), RODAR_TESTES],
        executar,
        sinal,
        aoEvento: (ev) => {
          if (ev.tipo === "texto") {
            ia.pedacos++;
            mudou();
          }
        },
        voltas: 30,
        cwd: copia,
        perguntar: negar,
        cautela: { aprovacao: "on-request", sandbox: "workspace-write" },
      });
      ia.estado = "concluida";
      if (r.modelo) ia.modelo = r.modelo;
      ia.resposta = r.texto.length > LIMITE_DA_RESPOSTA ? `${r.texto.slice(0, LIMITE_DA_RESPOSTA)}…` : r.texto;
      if (r.tokens.entrada || r.tokens.saida) ia.tokens = { entrada: r.tokens.entrada, saida: r.tokens.saida };
      registrar(c, ia, Date.now() - inicio, usos, true);
    } catch (erro) {
      const parada = controle.signal.aborted;
      ia.estado = parada ? "parada" : "falhou";
      if (!parada) ia.erro = erro instanceof ErroMotor || erro instanceof Error ? mensagemDe(erro) : String(erro);
      if (!parada) registrar(c, ia, Date.now() - inicio, usos, false);
    }
    ia.ms = Date.now() - inicio;
    // A medida do hub vale também para quem parou com erro: pode ter corrigido antes.
    try {
      ia.mudanca = mudancaDoProjeto(PROJETO_DE_DEMONSTRACAO, lerProjeto(copia));
      if (!controle.signal.aborted) ia.testes = await medir(copia, node);
    } catch (e) {
      ia.erro ??= `O hub não conseguiu medir: ${mensagemDe(e)}`;
    }
    gravar();
    mudou(true);
  }

  function registrar(c: Comparacao, ia: IaNaComparacao, ms: number, ferramentas: number, ok: boolean) {
    try {
      op.registrarUso?.({
        comparacaoId: c.id,
        provedor: ia.provedor,
        modelo: ia.modelo,
        entrada: ia.tokens?.entrada ?? 0,
        saida: ia.tokens?.saida ?? 0,
        ms,
        ferramentas,
        ok,
      });
    } catch (e) {
      console.error("Comparação, consumo:", mensagemDe(e));
    }
  }

  async function rodarTodas(c: Comparacao, controle: AbortController) {
    try {
      // A linha de base: o projeto original, medido do mesmo jeito.
      const base = mkdtempSync(join(tmpdir(), "hubagentes-base-"));
      try {
        escreverProjeto(base);
        c.antes = (await rodarTestes(base, node, controle.signal)).resumo;
      } finally {
        rmSync(base, { recursive: true, force: true });
      }
      gravar();
      mudou(true);
      for (const ia of c.ias) {
        if (controle.signal.aborted) {
          ia.estado = "parada";
          continue;
        }
        await rodarUma(c, ia, controle);
      }
    } catch (e) {
      console.error("Comparação:", mensagemDe(e));
    } finally {
      c.estado = controle.signal.aborted ? "parada" : "concluida";
      c.terminadaEm = agora().toISOString();
      try {
        const relatorio = join(c.pasta!, "relatorio.md");
        writeFileSync(relatorio, relatorioDaComparacao(c));
        c.relatorio = relatorio;
      } catch (e) {
        console.error("Comparação, relatório:", mensagemDe(e));
      }
      rodando = undefined;
      gravar();
      mudou(true);
    }
  }

  return {
    atual: () => rodando?.comparacao ?? guardadas[0],

    comecar(provedores) {
      if (rodando) throw new ErroMotor("config", "Já há uma comparação rodando: espere ela terminar ou pare antes.");
      const unicos = [...new Set(provedores)];
      if (!unicos.length) throw new ErroMotor("config", "Escolha ao menos uma IA para comparar.");
      const criadaEm = agora();
      const c: Comparacao = {
        id: novoId(),
        criadaEm: criadaEm.toISOString(),
        estado: "rodando",
        pasta: pastaNova(op.pastaSaidas, criadaEm),
        ias: unicos.map((provedor) => ({ provedor, modelo: "", estado: "esperando", ferramentas: {}, negadas: 0, pedacos: 0 })),
      };
      guardadas = [c, ...guardadas].slice(0, GUARDADAS);
      gravar();
      const controle = new AbortController();
      rodando = { comparacao: c, controle, fim: Promise.resolve() };
      rodando.fim = rodarTodas(c, controle);
      mudou(true);
      return c;
    },

    parar() {
      if (!rodando) return false;
      rodando.controle.abort(new Error("A pessoa parou a comparação."));
      return true;
    },

    async terminar() {
      await rodando?.fim;
    },

    fechar() {
      rodando?.controle.abort(new Error("O hub fechou."));
    },
  };
}
