/**
 * Etapa 33, a rede de segurança dos arquivos (plano v0.5, §5.6): antes de uma parte que pode
 * mexer em arquivos, o hub fotografa as pastas em que ela escreve; no fim, compara e mostra o que
 * mudou, com o "Desfazer".
 *
 * Como guarda: um repositório Git "sombra" por pasta, dentro da pasta de dados do hub
 * (`<dados>/copias/<hash>.git`), com a pasta da pessoa como área de trabalho. Nada é escrito na
 * pasta da pessoa nem no Git dela (se ela tiver um): o hub usa só os comandos internos do Git
 * (write-tree, commit-tree), que não rodam hooks e não assinam.
 *
 * - Os bytes ficam exatos: `info/attributes` desliga as conversões (fim de linha, filtros, LFS).
 * - Ficam de fora: o que o .gitignore da pasta ignora, node_modules e afins, arquivos acima de
 *   10 MB e repositórios dentro da pasta (contam como "fora da cópia").
 * - Pasta com mais de 20 mil arquivos, ou que demora demais: sem cópia, e a conversa diz por quê.
 * - Desfazer só volta o arquivo que ainda está como a parte deixou: o que mudou depois fica.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { ambienteLimpo } from "./codigo";

export type TipoDeMudanca = "criado" | "mudou" | "apagado";

export interface Mudanca {
  arquivo: string;
  tipo: TipoDeMudanca;
}

/** A foto de uma pasta: o commit no repositório sombra. */
export interface FotoDaPasta {
  pasta: string;
  commit: string;
  /** Arquivos que ficaram fora (grandes demais, ou repositórios dentro da pasta). */
  fora: number;
}

/** O que uma parte mudou numa pasta, entre a foto de antes e a de depois. */
export interface CopiaDaPasta {
  pasta: string;
  antes: string;
  depois: string;
  /** As primeiras mudanças, para a tela (as outras se contam em `total`). */
  mudancas: Mudanca[];
  total: number;
  fora: number;
}

export interface ResultadoDoDesfazer {
  desfeitos: Mudanca[];
  /** O que ficou como está: mudou de novo depois da parte. */
  mantidos: { arquivo: string; motivo: string }[];
}

export interface Copias {
  /** O Git está instalado? (a resposta fica guardada) */
  disponivel(): Promise<boolean>;
  fotografar(pasta: string, rotulo: string): Promise<FotoDaPasta>;
  /** Fotografa de novo e compara com a foto de antes. */
  comparar(antes: FotoDaPasta, rotulo: string): Promise<CopiaDaPasta>;
  desfazer(copia: Pick<CopiaDaPasta, "pasta" | "antes" | "depois">): Promise<ResultadoDoDesfazer>;
}

export interface OpcoesCopias {
  /** A pasta de dados do hub (as cópias ficam em `copias/`). */
  dados: string;
  /** O comando do Git (os testes trocam). Padrão: `HUBAGENTES_GIT` (lista JSON) ou "git". */
  git?: string[];
  limiteArquivos?: number;
  limiteTamanho?: number;
  /** Tempo máximo de cada foto, em ms. */
  tempo?: number;
}

export class ErroCopia extends Error {}

/** Quantas mudanças vão para a tela (e para o evento); o Desfazer recalcula pelo Git. */
export const MUDANCAS_NA_TELA = 50;
/** Quantas fotos cada pasta guarda (as mais velhas saem; o Git apaga o que ninguém usa). */
const FOTOS_GUARDADAS = 200;

const EXCLUIDOS = [
  "node_modules/",
  ".venv/",
  "venv/",
  "__pycache__/",
  ".cache/",
  ".hubagentes/",
  "~$*",
  ".~lock.*#",
  "*.tmp",
  ".DS_Store",
  "Thumbs.db",
  "desktop.ini",
];

const AUTOR = { GIT_AUTHOR_NAME: "HUD de Criação", GIT_AUTHOR_EMAIL: "copias@hud.local", GIT_COMMITTER_NAME: "HUD de Criação", GIT_COMMITTER_EMAIL: "copias@hud.local" };

function gitPadrao(): string[] {
  const bruto = process.env.HUBAGENTES_GIT;
  if (bruto) {
    try {
      const lista = JSON.parse(bruto) as unknown;
      if (Array.isArray(lista) && lista.length && lista.every((x) => typeof x === "string")) return lista as string[];
    } catch {
      // um caminho simples
    }
    return [bruto];
  }
  return ["git"];
}

export function criarCopias(op: OpcoesCopias): Copias {
  const git = op.git ?? gitPadrao();
  const limiteArquivos = op.limiteArquivos ?? 20_000;
  const limiteTamanho = op.limiteTamanho ?? 10 * 1024 * 1024;
  const tempo = op.tempo ?? 60_000;
  const raiz = join(op.dados, "copias");
  let temGit: Promise<boolean> | undefined;
  /** Uma operação por repositório de cada vez (duas partes na mesma pasta esperam a vez). */
  const filas = new Map<string, Promise<unknown>>();

  function emFila<T>(repo: string, fazer: () => Promise<T>): Promise<T> {
    const antes = filas.get(repo) ?? Promise.resolve();
    const agora = antes.then(fazer, fazer);
    filas.set(
      repo,
      agora.catch(() => undefined),
    );
    return agora;
  }

  function rodar(
    args: string[],
    opcoes: { repo?: string; pasta?: string; entrada?: string; env?: Record<string, string>; limite?: number } = {},
  ): Promise<string> {
    return new Promise((pronto, falhou) => {
      const env: NodeJS.ProcessEnv = {
        ...ambienteLimpo(),
        GIT_TERMINAL_PROMPT: "0",
        GIT_LITERAL_PATHSPECS: "1",
        LC_ALL: "C",
        ...(opcoes.repo ? { GIT_DIR: opcoes.repo } : {}),
        ...(opcoes.pasta ? { GIT_WORK_TREE: opcoes.pasta } : {}),
        ...opcoes.env,
      };
      const filho = spawn(git[0]!, [...git.slice(1), ...args], { cwd: opcoes.pasta ?? op.dados, env, windowsHide: true });
      const saida: Buffer[] = [];
      let erro = "";
      const relogio = setTimeout(() => {
        filho.kill("SIGKILL");
        falhou(new ErroCopia("a cópia demorou demais (a pasta é grande)"));
      }, opcoes.limite ?? tempo);
      filho.stdout.on("data", (d: Buffer) => saida.push(d));
      filho.stderr.on("data", (d: Buffer) => {
        erro += d.toString("utf8");
      });
      filho.on("error", (e) => {
        clearTimeout(relogio);
        falhou(new ErroCopia((e as NodeJS.ErrnoException).code === "ENOENT" ? "o Git não está instalado neste computador" : e.message));
      });
      filho.on("close", (codigo) => {
        clearTimeout(relogio);
        if (codigo === 0) pronto(Buffer.concat(saida).toString("utf8"));
        else falhou(new ErroCopia(`o Git falhou: ${erro.trim().split("\n").at(-1) ?? codigo}`));
      });
      // O Git que sai antes de ler tudo (ou que nem abriu) fecha a entrada: o erro vem pelo "close".
      filho.stdin.on("error", () => {});
      filho.stdin.end(opcoes.entrada ?? "");
    });
  }

  function disponivel(): Promise<boolean> {
    temGit ??= rodar(["--version"], { limite: 10_000 }).then(
      () => true,
      () => false,
    );
    return temGit;
  }

  /** O repositório sombra da pasta (cria na primeira vez). */
  async function repositorio(pasta: string): Promise<{ repo: string; real: string }> {
    let real: string;
    try {
      real = realpathSync(pasta);
    } catch {
      throw new ErroCopia(`a pasta ${pasta} não existe mais`);
    }
    const chave = createHash("sha256").update(process.platform === "win32" ? real.toLowerCase() : real).digest("hex").slice(0, 16);
    const repo = join(raiz, `${chave}.git`);
    if (!existsSync(join(repo, "HEAD"))) {
      mkdirSync(raiz, { recursive: true });
      await rodar(["-c", "init.defaultBranch=copias", "init", "--quiet", "--bare", repo]);
      for (const [k, v] of [
        ["core.bare", "false"],
        ["core.autocrlf", "false"],
        ["core.quotePath", "false"],
        ["core.safecrlf", "false"],
        ["gc.autoDetach", "false"],
      ] as const) {
        await rodar(["config", k, v], { repo });
      }
      mkdirSync(join(repo, "info"), { recursive: true });
      writeFileSync(join(repo, "info", "exclude"), `${EXCLUIDOS.join("\n")}\n`);
      // Os bytes como estão: nada de fim de linha, filtros ou LFS (mesmo com .gitattributes na pasta).
      writeFileSync(join(repo, "info", "attributes"), "* -text -filter -ident -eol -working-tree-encoding -diff\n");
      writeFileSync(join(repo, "pasta.txt"), `${real}\n`);
    }
    return { repo, real };
  }

  async function fotografarAgora(pasta: string, rotulo: string): Promise<FotoDaPasta> {
    if (!(await disponivel())) throw new ErroCopia("o Git não está instalado neste computador");
    const { repo, real } = await repositorio(pasta);
    return emFila(repo, async () => {
      const base = { repo, pasta: real };
      // O que é novo (sem o que o .gitignore e as exclusões tiram), filtrado pelo tamanho.
      const novos = (await rodar(["ls-files", "-z", "--others", "--exclude-standard"], base)).split("\0").filter(Boolean);
      const seguidos = (await rodar(["ls-files", "-z"], base)).split("\0").filter(Boolean).length;
      let fora = 0;
      const entram: string[] = [];
      for (const arquivo of novos) {
        // Um repositório dentro da pasta aparece como "sub/": fica fora (seria só um ponteiro).
        if (arquivo.endsWith("/")) {
          fora++;
          continue;
        }
        try {
          const info = lstatSync(join(real, arquivo));
          if (info.isFile() && info.size > limiteTamanho) {
            fora++;
            continue;
          }
        } catch {
          continue; // sumiu no meio
        }
        entram.push(arquivo);
      }
      if (seguidos + entram.length > limiteArquivos) {
        throw new ErroCopia(`a pasta tem arquivos demais para a cópia (mais de ${limiteArquivos.toLocaleString("pt-BR")})`);
      }
      await rodar(["add", "-u"], base);
      if (entram.length) await rodar(["add", "--pathspec-from-file=-", "--pathspec-file-nul"], { ...base, entrada: `${entram.join("\0")}\0` });
      const arvore = (await rodar(["write-tree"], base)).trim();
      const anterior = (await rodar(["rev-parse", "-q", "--verify", "refs/copias/ultima"], base).catch(() => "")).trim();
      const commit = (
        await rodar(["commit-tree", "--no-gpg-sign", arvore, ...(anterior ? ["-p", anterior] : []), "-m", rotulo || "cópia"], { ...base, env: AUTOR })
      ).trim();
      const nome = `refs/copias/${Date.now().toString(36)}-${commit.slice(0, 8)}`;
      await rodar(["update-ref", nome, commit], base);
      await rodar(["update-ref", "refs/copias/ultima", commit], base);
      await podar(base);
      return { pasta: real, commit, fora };
    });
  }

  /** Guarda só as últimas fotos; o gc do Git apaga o que ficou sem uso. */
  async function podar(base: { repo: string; pasta: string }) {
    const refs = (await rodar(["for-each-ref", "--format=%(refname)", "refs/copias/"], base))
      .split("\n")
      .filter((r) => r && r !== "refs/copias/ultima")
      .sort();
    const sobram = refs.slice(0, Math.max(0, refs.length - FOTOS_GUARDADAS));
    if (sobram.length) await rodar(["update-ref", "--stdin"], { ...base, entrada: sobram.map((r) => `delete ${r}\n`).join("") });
    await rodar(["gc", "--auto", "--quiet"], base).catch(() => undefined);
  }

  async function diferencas(base: { repo: string; pasta: string }, antes: string, depois: string): Promise<Mudanca[]> {
    const bruto = (await rodar(["diff-tree", "-r", "-z", "--no-renames", "--name-status", antes, depois], base)).split("\0");
    const lista: Mudanca[] = [];
    for (let i = 0; i + 1 < bruto.length; i += 2) {
      const letra = bruto[i]!.trim().charAt(0);
      const arquivo = bruto[i + 1]!;
      if (!arquivo) continue;
      lista.push({ arquivo, tipo: letra === "A" ? "criado" : letra === "D" ? "apagado" : "mudou" });
    }
    return lista;
  }

  async function comparar(antes: FotoDaPasta, rotulo: string): Promise<CopiaDaPasta> {
    const depois = await fotografarAgora(antes.pasta, rotulo);
    const { repo, real } = await repositorio(antes.pasta);
    const mudancas = antes.commit === depois.commit ? [] : await diferencas({ repo, pasta: real }, antes.commit, depois.commit);
    return { pasta: real, antes: antes.commit, depois: depois.commit, mudancas: mudancas.slice(0, MUDANCAS_NA_TELA), total: mudancas.length, fora: depois.fora };
  }

  async function desfazer(copia: Pick<CopiaDaPasta, "pasta" | "antes" | "depois">): Promise<ResultadoDoDesfazer> {
    if (!(await disponivel())) throw new ErroCopia("o Git não está instalado neste computador");
    const { repo, real } = await repositorio(copia.pasta);
    return emFila(repo, async () => {
      const base = { repo, pasta: real };
      const mudancas = await diferencas(base, copia.antes, copia.depois);
      // Como a parte deixou cada arquivo (o blob de depois), para conferir que ninguém mexeu depois.
      const deixou = new Map<string, string>();
      for (const linha of (await rodar(["ls-tree", "-r", "-z", copia.depois], base)).split("\0")) {
        const [info, arquivo] = linha.split("\t");
        if (info && arquivo) deixou.set(arquivo, info.split(" ")[2]!);
      }
      const existem = mudancas.filter((m) => m.tipo !== "apagado" && existsSync(join(real, m.arquivo)));
      const agora = new Map<string, string>();
      // hash-object lê cada arquivo como está no disco (sem conversões: as do repositório estão desligadas).
      const semQuebra = existem.filter((m) => !m.arquivo.includes("\n"));
      if (semQuebra.length) {
        const hashes = (await rodar(["hash-object", "--no-filters", "--stdin-paths"], { ...base, entrada: `${semQuebra.map((m) => m.arquivo).join("\n")}\n` }))
          .trim()
          .split("\n");
        semQuebra.forEach((m, i) => agora.set(m.arquivo, hashes[i] ?? ""));
      }
      const voltar: string[] = [];
      const apagar: string[] = [];
      const mantidos: ResultadoDoDesfazer["mantidos"] = [];
      const desfeitos: Mudanca[] = [];
      for (const m of mudancas) {
        const caminho = join(real, m.arquivo);
        if (m.tipo === "apagado") {
          if (existsSync(caminho)) mantidos.push({ arquivo: m.arquivo, motivo: "foi criado de novo depois" });
          else {
            voltar.push(m.arquivo);
            desfeitos.push(m);
          }
          continue;
        }
        if (!existsSync(caminho)) {
          mantidos.push({ arquivo: m.arquivo, motivo: "foi apagado depois" });
          continue;
        }
        if (agora.get(m.arquivo) !== deixou.get(m.arquivo)) {
          mantidos.push({ arquivo: m.arquivo, motivo: "mudou depois da parte" });
          continue;
        }
        if (m.tipo === "criado") apagar.push(m.arquivo);
        else voltar.push(m.arquivo);
        desfeitos.push(m);
      }
      if (voltar.length) await rodar(["checkout", copia.antes, "--pathspec-from-file=-", "--pathspec-file-nul"], { ...base, entrada: `${voltar.join("\0")}\0` });
      for (const arquivo of apagar) {
        try {
          unlinkSync(join(real, arquivo));
        } catch {
          // já saiu
        }
        apagarPastasVazias(real, dirname(join(real, arquivo)));
      }
      return { desfeitos, mantidos };
    });
  }

  return { disponivel, fotografar: fotografarAgora, comparar, desfazer };
}

/** Depois de apagar um arquivo criado pela parte, tira as pastas que ficaram vazias (até a pasta autorizada). */
function apagarPastasVazias(raiz: string, pasta: string) {
  let atual = pasta;
  while (atual.length > raiz.length && atual.startsWith(raiz + sep)) {
    try {
      if (readdirSync(atual).length) return;
      rmdirSync(atual);
    } catch {
      return;
    }
    atual = dirname(atual);
  }
}

/** "3 arquivos" / "1 arquivo". */
export const arquivos = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "arquivo" : "arquivos"}`;
