/**
 * D127 (Etapa 52): a pasta separada (um worktree do Git) para cada etapa que roda ao mesmo tempo
 * que outra, quando a pasta da conversa é um repositório Git. Cada etapa trabalha na sua, sem pisar
 * na outra; no fim, o hub junta o que ela mudou na pasta da conversa e avisa quando duas mexeram no
 * mesmo arquivo.
 *
 * Como, sem mexer no repositório da pessoa:
 * - **A base é a pasta como está agora,** com o que ainda não foi para um commit e os arquivos novos
 *   (o que o .gitignore ignora fica de fora). O hub monta isso num índice temporário e num commit
 *   solto: nenhum branch, nenhuma referência, e o HEAD da pessoa não muda. Os objetos soltos saem na
 *   limpeza normal do Git.
 * - **O worktree fica na pasta temporária do sistema,** com o HEAD solto nesse commit, sem rodar os
 *   hooks da pessoa. No fim, sai (`git worktree remove`).
 * - **Juntar, arquivo por arquivo:** o que a etapa mudou vai para a pasta da conversa se lá o arquivo
 *   ainda está como na base (a comparação usa o próprio Git, com os filtros de fim de linha). Se lá
 *   ele também mudou (outra etapa, ou a pessoa), o hub não escreve por cima: a versão da etapa fica
 *   ao lado, como `nome.etapa-2.ext`, e a conversa avisa.
 *
 * Sem Git no computador, fora da raiz de um repositório, ou se algo falha ao criar: a etapa roda na
 * pasta da conversa, como antes.
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";

export interface Conflito {
  /** O arquivo, a partir da pasta da conversa ("src/app.ts"). */
  arquivo: string;
  /** Onde ficou a versão da etapa (a partir da pasta), ou undefined quando ela apagou o arquivo. */
  versao?: string | undefined;
}

export interface Juntado {
  /** Os arquivos que vieram da pasta separada (escritos ou apagados na pasta da conversa). */
  juntados: string[];
  conflitos: Conflito[];
}

export interface PastaSeparada {
  /** Onde a etapa trabalha. */
  caminho: string;
  /** Junta na pasta da conversa o que a etapa mudou (uma vez só; as outras devolvem vazio). */
  juntar(): Promise<Juntado>;
  /** Tira o worktree (no fim, sempre). */
  descartar(): Promise<void>;
}

export interface Separadas {
  /** `rotulo`: o que vai no nome da versão em conflito ("etapa-2"). undefined: roda na pasta mesmo. */
  criar(pasta: string, rotulo: string): Promise<PastaSeparada | undefined>;
}

export interface OpcoesSeparadas {
  /** O comando do Git (padrão: "git" do PATH). */
  git?: string;
  /** Onde ficam os worktrees (padrão: a pasta temporária do sistema). */
  base?: string;
  /** Tempo máximo de cada comando do Git, em ms. */
  tempo?: number;
}

/** O Git escreve o commit solto com este nome (a pessoa pode não ter um configurado). */
const IDENTIDADE = { GIT_AUTHOR_NAME: "EQUINOX", GIT_AUTHOR_EMAIL: "hub@localhost", GIT_COMMITTER_NAME: "EQUINOX", GIT_COMMITTER_EMAIL: "hub@localhost" };
const noWindows = process.platform === "win32";
const igual = (a: string, b: string) => (noWindows ? a.toLowerCase() === b.toLowerCase() : a === b);

export function criarSeparadas(op: OpcoesSeparadas = {}): Separadas {
  const git = op.git ?? "git";
  const base = op.base ?? join(tmpdir(), "equinox-etapas");
  const tempo = op.tempo ?? 120_000;

  const rodar = (cwd: string, args: string[], extra: { env?: Record<string, string>; entrada?: string } = {}) =>
    new Promise<string>((ok, falha) => {
      const filho = execFile(
        git,
        ["-c", "core.quotepath=off", ...args],
        { cwd, env: { ...process.env, ...extra.env, GIT_TERMINAL_PROMPT: "0" }, maxBuffer: 64 * 1024 * 1024, timeout: tempo, windowsHide: true, encoding: "utf8" },
        (erro, saida, falhas) => (erro ? falha(new Error(String(falhas || erro.message).trim().slice(0, 300))) : ok(saida)),
      );
      if (extra.entrada !== undefined) filho.stdin?.end(extra.entrada);
    });

  /** Uma junção por pasta de cada vez (duas etapas terminando juntas não se atropelam). */
  const filas = new Map<string, Promise<unknown>>();
  const emFila = <T>(chave: string, fazer: () => Promise<T>): Promise<T> => {
    const antes = filas.get(chave) ?? Promise.resolve();
    const agora = antes.then(fazer, fazer);
    const fim = agora.catch(() => undefined);
    filas.set(chave, fim);
    void fim.then(() => {
      if (filas.get(chave) === fim) filas.delete(chave);
    });
    return agora;
  };

  return {
    async criar(pasta, rotulo) {
      // O caminho de verdade (no Windows, o nome curto "RUNNER~1" vira o inteiro, como o Git devolve).
      const real = (c: string) => realpath(resolve(c)).catch(() => resolve(c));
      const raiz = await real(pasta);
      let topo: string;
      try {
        topo = await real((await rodar(raiz, ["rev-parse", "--show-toplevel"])).trim());
      } catch {
        return undefined; // Sem Git, ou não é um repositório.
      }
      // Só na raiz: numa subpasta, os caminhos do worktree e os da conversa não batem.
      if (!igual(topo, raiz)) return undefined;
      const id = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
      const caminho = join(base, id);
      const indice = join(base, `${id}.index`);
      const semGanchos = join(base, "sem-ganchos");
      let criado = false;
      try {
        await mkdir(semGanchos, { recursive: true });
        // A pasta como está agora, num índice temporário (o da pessoa não muda).
        const env = { GIT_INDEX_FILE: indice };
        await rodar(raiz, ["add", "-A"], { env });
        const arvore = (await rodar(raiz, ["write-tree"], { env })).trim();
        const head = (await rodar(raiz, ["rev-parse", "--verify", "-q", "HEAD"]).catch(() => "")).trim();
        const commit = (await rodar(raiz, ["commit-tree", arvore, ...(head ? ["-p", head] : []), "-m", `EQUINOX: base da ${rotulo}`], { env: IDENTIDADE })).trim();
        await rodar(raiz, ["-c", `core.hooksPath=${semGanchos}`, "worktree", "add", "--detach", caminho, commit]);
        criado = true;
        let juntou = false;
        const descartar = async () => {
          await rodar(raiz, ["worktree", "remove", "--force", caminho]).catch(async () => {
            await rm(caminho, { recursive: true, force: true }).catch(() => undefined);
            await rodar(raiz, ["worktree", "prune"]).catch(() => undefined);
          });
          await unlink(indice).catch(() => undefined);
        };
        return {
          caminho,
          descartar,
          juntar: () =>
            emFila(raiz, async (): Promise<Juntado> => {
              if (juntou) return { juntados: [], conflitos: [] };
              juntou = true;
              return juntar(raiz, caminho, commit, rotulo);
            }),
        };
      } catch {
        if (criado) await rodar(raiz, ["worktree", "remove", "--force", caminho]).catch(() => undefined);
        await rm(caminho, { recursive: true, force: true }).catch(() => undefined);
        await unlink(indice).catch(() => undefined);
        return undefined;
      }
    },
  };

  async function juntar(raiz: string, caminho: string, commit: string, rotulo: string): Promise<Juntado> {
    // O que a etapa mudou: o worktree inteiro contra a base (no índice do próprio worktree).
    await rodar(caminho, ["add", "-A"]);
    const partes = (await rodar(caminho, ["diff", "--cached", "--raw", "--no-renames", "-z", "--no-abbrev", commit])).split("\0");
    const mudancas: { arquivo: string; status: string; antes?: string | undefined; depois?: string | undefined; atalho: boolean }[] = [];
    for (let i = 0; i + 1 < partes.length; i += 2) {
      const meta = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])/.exec(partes[i]!);
      const arquivo = partes[i + 1]!;
      if (!meta || !arquivo) continue;
      const zero = /^0+$/;
      mudancas.push({
        arquivo,
        status: meta[5]!,
        antes: zero.test(meta[3]!) ? undefined : meta[3],
        depois: zero.test(meta[4]!) ? undefined : meta[4],
        // Atalhos e submódulos não se juntam arquivo por arquivo.
        atalho: [meta[1], meta[2]].some((m) => m === "120000" || m === "160000"),
      });
    }
    // Como cada arquivo está agora na pasta da conversa (pelo Git, com os mesmos filtros).
    const daPasta = (arquivo: string) => {
      const alvo = resolve(raiz, ...arquivo.split("/"));
      if (!alvo.startsWith(raiz + sep)) throw new Error(`caminho fora da pasta: ${arquivo}`);
      return alvo;
    };
    const atuais = new Map<string, string | "outro">();
    const comArquivo: string[] = [];
    for (const m of mudancas) {
      const info = await lstat(daPasta(m.arquivo)).catch(() => undefined);
      if (!info) continue;
      if (info.isFile()) comArquivo.push(m.arquivo);
      else atuais.set(m.arquivo, "outro");
    }
    if (comArquivo.length) {
      const ids = (await rodar(raiz, ["hash-object", "--stdin-paths"], { entrada: `${comArquivo.join("\n")}\n` })).trim().split("\n");
      comArquivo.forEach((a, i) => atuais.set(a, ids[i]!.trim()));
    }

    const juntados: string[] = [];
    const conflitos: Conflito[] = [];
    for (const m of mudancas) {
      const agora = atuais.get(m.arquivo);
      if (agora === m.depois) continue; // Já está igual (as duas fizeram a mesma coisa).
      const livre = !m.atalho && agora === m.antes;
      if (!livre) {
        conflitos.push({ arquivo: m.arquivo, versao: m.depois && !m.atalho ? await guardarVersao(raiz, caminho, m.arquivo, rotulo) : undefined });
        continue;
      }
      const alvo = daPasta(m.arquivo);
      if (!m.depois) {
        await unlink(alvo).catch(() => undefined);
        await apagarPastasVazias(raiz, dirname(alvo));
      } else {
        await copiar(join(caminho, ...m.arquivo.split("/")), alvo);
      }
      juntados.push(m.arquivo);
    }
    return { juntados, conflitos };
  }

  /** A versão da etapa ao lado do arquivo: "app.etapa-2.ts" (com um número, se já existir). */
  async function guardarVersao(raiz: string, caminho: string, arquivo: string, rotulo: string): Promise<string | undefined> {
    const ext = extname(arquivo);
    const semExt = ext ? arquivo.slice(0, -ext.length) : arquivo;
    for (let n = 1; n < 100; n++) {
      const nome = `${semExt}.${rotulo}${n > 1 ? `-${n}` : ""}${ext}`;
      const alvo = resolve(raiz, ...nome.split("/"));
      if (!alvo.startsWith(raiz + sep)) return undefined;
      if (await lstat(alvo).catch(() => undefined)) continue;
      try {
        await copiar(join(caminho, ...arquivo.split("/")), alvo);
        return nome;
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

/** Copia os bytes e a permissão de execução (escrito ao lado e trocado de uma vez). */
async function copiar(de: string, para: string) {
  const bytes = await readFile(de);
  const modo = (await stat(de)).mode & 0o777;
  await mkdir(dirname(para), { recursive: true });
  const temporario = join(dirname(para), `.${basename(para)}.${randomBytes(4).toString("hex")}.hud-tmp`);
  await writeFile(temporario, bytes, { mode: modo });
  try {
    await rename(temporario, para);
  } catch (erro) {
    await unlink(temporario).catch(() => undefined);
    throw erro;
  }
}

async function apagarPastasVazias(raiz: string, pasta: string) {
  let atual = pasta;
  while (atual.length > raiz.length && atual.startsWith(raiz + sep)) {
    try {
      if ((await readdir(atual)).length) return;
      await rmdir(atual);
    } catch {
      return;
    }
    atual = dirname(atual);
  }
}
