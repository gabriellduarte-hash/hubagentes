/**
 * Etapa 33, a rede de segurança dos arquivos (plano v0.5, §5.6), sem Git desde D101: antes de uma
 * parte que pode mexer em arquivos, o hub fotografa as pastas em que ela escreve; no fim, compara e
 * mostra o que mudou, com o "Desfazer". Nada para instalar: funciona igual no Windows, no Linux e no
 * macOS.
 *
 * Como guarda (o jeito do Git, feito no hub):
 * - **Cada arquivo é um objeto** guardado uma vez só pelo conteúdo (sha256, comprimido), em
 *   `<dados>/copias/objetos/`. O mesmo conteúdo em duas fotos, ou em duas pastas, ocupa um lugar.
 * - **Cada pasta é uma árvore**: a lista dos nomes com o objeto de cada um, guardada do mesmo jeito.
 *   Uma subpasta que não mudou é a mesma árvore: a foto nova não custa nada ali, e a comparação pula
 *   a subpasta inteira.
 * - **A foto é a árvore de cima** (`<dados>/copias/pastas/<chave>/fotos/`). Cada pasta guarda as
 *   últimas 200; o que nenhuma foto usa sai depois, com uma hora de folga.
 * - **Um índice por pasta** lembra tamanho e datas de cada arquivo: o que não mudou não é lido de
 *   novo. Um arquivo mudado há menos de 2 s é lido de novo (a data pode ainda não ter mudado).
 *
 * O que fica de fora: o que os .gitignore da pasta ignoram, node_modules e afins, a pasta .git (o Git
 * da pessoa nem percebe), arquivos acima de 10 MB, atalhos (links) e o que não dá para ler (um
 * arquivo travado por outro programa). Pasta com mais de 20 mil arquivos, ou que demora demais: sem
 * cópia, e a conversa diz por quê.
 *
 * O "Desfazer" só volta o arquivo que ainda está como a parte deixou (o que mudou depois fica) e não
 * escreve fora da pasta, nem se uma subpasta virou atalho para outro lugar.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Dirent, Stats } from "node:fs";
import { lstat, mkdir, readdir, readFile, realpath, rename, rmdir, unlink, utimes, writeFile } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";
import { promisify } from "node:util";
import { deflate, inflate } from "node:zlib";
import { contarLinhas, type LinhasMudadas } from "@hubagentes/nucleo";
import ignore, { type Ignore } from "ignore";

const comprimir = promisify(deflate);
const descomprimir = promisify(inflate);

export type TipoDeMudanca = "criado" | "mudou" | "apagado";

export interface Mudanca {
  arquivo: string;
  tipo: TipoDeMudanca;
  /** Etapa 45: as linhas que entraram e saíram (só arquivos de texto até 512 KB). */
  mais?: number;
  menos?: number;
}

/** Etapa 45: acima disto (ou com bytes de binário), o arquivo fica sem a conta das linhas. */
const LIMITE_DAS_LINHAS = 512 * 1024;

/** A foto de uma pasta. */
export interface FotoDaPasta {
  pasta: string;
  /** O tempo da foto e a árvore de cima (`<tempo>-<sha256>`). */
  id: string;
  /** Arquivos que ficaram fora (grandes demais ou que não deu para ler). */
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
  fotografar(pasta: string, rotulo: string): Promise<FotoDaPasta>;
  /** Fotografa de novo e compara com a foto de antes. */
  comparar(antes: FotoDaPasta, rotulo: string): Promise<CopiaDaPasta>;
  /**
   * `sem`: arquivos que ficam como estão (os de outra parte que rodou ao mesmo tempo, ou os já
   * desfeitos). D126: `apenas`, só estes arquivos (o "desfazer" de um arquivo).
   */
  desfazer(copia: Pick<CopiaDaPasta, "pasta" | "antes" | "depois"> & { sem?: string[] | undefined; apenas?: string[] | undefined }): Promise<ResultadoDoDesfazer>;
}

export interface OpcoesCopias {
  /** A pasta de dados do hub (as cópias ficam em `copias/`). */
  dados: string;
  limiteArquivos?: number;
  limiteTamanho?: number;
  /** Tempo máximo de cada foto, em ms. */
  tempo?: number;
  /** Quantas fotos cada pasta guarda (padrão: 200). */
  fotosGuardadas?: number;
  /** Quanto um objeto sem uso espera antes de sair, em ms (padrão: uma hora). */
  folgaDaLimpeza?: number;
}

export class ErroCopia extends Error {}

/** Quantas mudanças vão para a tela (e para o evento); o Desfazer recalcula pelas árvores. */
export const MUDANCAS_NA_TELA = 50;
const FOTOS_GUARDADAS = 200;
const UMA_HORA = 3_600_000;
/** Um arquivo mudado há menos que isso é lido de novo na próxima foto. */
const RECENTE = 2_000;

/** Pastas que nunca entram: o controle de versão da própria pessoa. */
const PASTAS_DE_FORA = new Set([".git", ".hg", ".svn"]);
/** O que fica fora em toda pasta, como um .gitignore de base (um .gitignore da pasta pode trazer de volta). */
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
  "*.hud-tmp",
  ".DS_Store",
  "Thumbs.db",
  "desktop.ini",
];

const HASH = /^[0-9a-f]{64}$/;
const ID = /^[0-9a-z]{9}-([0-9a-f]{64})$/;

/** "f": arquivo; "x": arquivo executável; "d": pasta. */
type Tipo = "f" | "x" | "d";
type Item = [nome: string, tipo: Tipo, hash: string];
/** O índice de uma pasta: tamanho, datas, inode, o objeto e quando foi lido. */
type Indice = Record<string, [tamanho: number, mtime: number, ctime: number, ino: number, hash: string, lido: number]>;
interface Regra {
  base: string;
  regras: Ignore;
}
interface MudancaCompleta extends Mudanca {
  antes?: { hash: string; executavel: boolean };
  depois?: string;
}

const sha = (dados: Buffer | string) => createHash("sha256").update(dados).digest("hex");
const noWindows = process.platform === "win32";
const mesma = (a: string, b: string) => (noWindows ? a.toLowerCase() === b.toLowerCase() : a === b);
const dentroDe = (caminho: string, pasta: string) => (noWindows ? caminho.toLowerCase() : caminho).startsWith((noWindows ? pasta.toLowerCase() : pasta) + sep);

/** Uma operação por pasta de cada vez (duas partes na mesma pasta esperam a vez). */
const filas = new Map<string, Promise<unknown>>();
function emFila<T>(chave: string, fazer: () => Promise<T>): Promise<T> {
  const antes = filas.get(chave) ?? Promise.resolve();
  const agora = antes.then(fazer, fazer);
  const fim = agora.catch(() => undefined);
  filas.set(chave, fim);
  void fim.then(() => {
    if (filas.get(chave) === fim) filas.delete(chave);
  });
  return agora;
}

/** O id da foto vira a árvore de cima (ids de antes do D101, do Git, não servem mais). */
function raizDe(id: string): string {
  const achou = ID.exec(id);
  if (!achou) throw new ErroCopia("esta cópia é de uma versão de teste anterior do hub e não dá mais para desfazer");
  return achou[1]!;
}

export function criarCopias(op: OpcoesCopias): Copias {
  const limiteArquivos = op.limiteArquivos ?? 20_000;
  const limiteTamanho = op.limiteTamanho ?? 10 * 1024 * 1024;
  const tempo = op.tempo ?? 60_000;
  const guardadas = Math.max(1, op.fotosGuardadas ?? FOTOS_GUARDADAS);
  /** Podar de tantas em tantas fotos: a limpeza dos objetos não roda a cada foto. */
  const folgaDaPoda = Math.max(1, Math.floor(guardadas / 10));
  const folgaDaLimpeza = op.folgaDaLimpeza ?? UMA_HORA;
  const raiz = join(op.dados, "copias");
  const objetos = join(raiz, "objetos");
  const padrao = ignore().add(EXCLUIDOS);
  /** As árvores não mudam: as lidas ficam à mão (até um limite). */
  const arvoresLidas = new Map<string, Item[]>();

  const caminhoDoObjeto = (hash: string) => join(objetos, hash.slice(0, 2), hash.slice(2));

  /** Guarda o conteúdo (se ainda não está guardado) e devolve o hash. */
  async function guardar(bytes: Buffer): Promise<string> {
    const hash = sha(bytes);
    const caminho = caminhoDoObjeto(hash);
    const agora = new Date();
    try {
      // Já existe: a data nova protege o objeto da limpeza enquanto a foto termina.
      await utimes(caminho, agora, agora);
      return hash;
    } catch {
      // ainda não existe
    }
    await mkdir(dirname(caminho), { recursive: true });
    const temporario = `${caminho}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(temporario, await comprimir(bytes));
    await rename(temporario, caminho);
    return hash;
  }

  async function ler(hash: string): Promise<Buffer> {
    if (!HASH.test(hash)) throw new ErroCopia("a cópia não é válida");
    let bytes: Buffer;
    try {
      bytes = await descomprimir(await readFile(caminhoDoObjeto(hash)));
    } catch {
      throw new ErroCopia("a cópia já não existe (o hub guarda as últimas fotos de cada pasta)");
    }
    if (sha(bytes) !== hash) throw new ErroCopia("a cópia está estragada");
    return bytes;
  }

  async function lerArvore(hash: string): Promise<Item[]> {
    const pronta = arvoresLidas.get(hash);
    if (pronta) return pronta;
    let itens: unknown;
    try {
      itens = JSON.parse((await ler(hash)).toString("utf8"));
    } catch (erro) {
      throw erro instanceof ErroCopia ? erro : new ErroCopia("a cópia está estragada");
    }
    if (!Array.isArray(itens) || !itens.every((i) => Array.isArray(i) && typeof i[0] === "string" && ["f", "x", "d"].includes(i[1]) && HASH.test(i[2]))) {
      throw new ErroCopia("a cópia está estragada");
    }
    if (arvoresLidas.size > 5_000) arvoresLidas.clear();
    arvoresLidas.set(hash, itens as Item[]);
    return itens as Item[];
  }

  /** A pasta de verdade (sem atalhos) e o lugar das cópias dela. */
  async function lugarDa(pasta: string): Promise<{ real: string; lugar: string }> {
    let real: string;
    try {
      real = await realpath(pasta);
      if (!(await lstat(real)).isDirectory()) throw new Error();
    } catch {
      throw new ErroCopia(`a pasta ${pasta} não existe mais`);
    }
    const chave = sha(noWindows ? real.toLowerCase() : real).slice(0, 16);
    return { real, lugar: join(raiz, "pastas", chave) };
  }

  async function lerIndice(lugar: string): Promise<Indice> {
    try {
      const indice = JSON.parse(await readFile(join(lugar, "indice.json"), "utf8")) as unknown;
      return indice && typeof indice === "object" ? (indice as Indice) : {};
    } catch {
      return {};
    }
  }

  async function escreverJson(caminho: string, valor: unknown) {
    const temporario = `${caminho}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(temporario, JSON.stringify(valor));
    await rename(temporario, caminho);
  }

  /** Os .gitignore valem do mais fundo para o mais raso; depois, as exclusões de base. */
  function ignorado(caminho: string, regras: readonly Regra[]): boolean {
    for (let i = regras.length - 1; i >= 0; i--) {
      const { base, regras: r } = regras[i]!;
      try {
        const teste = r.test(base ? caminho.slice(base.length + 1) : caminho);
        if (teste.ignored) return true;
        if (teste.unignored) return false;
      } catch {
        // um nome que as regras não sabem ler: segue
      }
    }
    try {
      return padrao.ignores(caminho);
    } catch {
      return false;
    }
  }

  async function fotografar(pasta: string, rotulo: string): Promise<FotoDaPasta> {
    const { real, lugar } = await lugarDa(pasta);
    return emFila(lugar, async () => {
      await mkdir(join(lugar, "fotos"), { recursive: true });
      const indiceVelho = await lerIndice(lugar);
      const indice: Indice = {};
      const prazo = Date.now() + tempo;
      let contados = 0;
      let fora = 0;

      async function arvore(abs: string, rel: string, regras: readonly Regra[]): Promise<string | undefined> {
        let itens: Dirent[];
        try {
          itens = await readdir(abs, { withFileTypes: true });
        } catch {
          if (!rel) throw new ErroCopia(`não deu para ler a pasta ${real}`);
          fora++;
          return undefined;
        }
        if (itens.some((d) => d.name === ".gitignore" && d.isFile())) {
          try {
            regras = [...regras, { base: rel, regras: ignore().add(await readFile(join(abs, ".gitignore"), "utf8")) }];
          } catch {
            // sem leitura, sem regras
          }
        }
        itens.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        const lista: Item[] = [];
        for (const d of itens) {
          if (Date.now() > prazo) throw new ErroCopia("a cópia demorou demais (a pasta é grande)");
          const nome = d.name;
          const relItem = rel ? `${rel}/${nome}` : nome;
          const absItem = join(abs, nome);
          if (d.isDirectory()) {
            if (PASTAS_DE_FORA.has(nome) || ignorado(`${relItem}/`, regras)) continue;
            const hash = await arvore(absItem, relItem, regras);
            if (hash) lista.push([nome, "d", hash]);
            continue;
          }
          // Atalhos (links) e o que não é arquivo comum ficam de fora.
          if (!d.isFile() || ignorado(relItem, regras)) continue;
          let info: Stats;
          try {
            info = await lstat(absItem);
          } catch {
            continue; // sumiu no meio
          }
          if (!info.isFile()) continue;
          if (info.size > limiteTamanho) {
            fora++;
            continue;
          }
          if (++contados > limiteArquivos) throw new ErroCopia(`a pasta tem arquivos demais para a cópia (mais de ${limiteArquivos.toLocaleString("pt-BR")})`);
          const velho = indiceVelho[relItem];
          let hash: string;
          let lido: number;
          if (
            Array.isArray(velho) &&
            velho[0] === info.size &&
            velho[1] === info.mtimeMs &&
            velho[2] === info.ctimeMs &&
            velho[3] === info.ino &&
            typeof velho[4] === "string" &&
            HASH.test(velho[4]) &&
            info.mtimeMs < velho[5] - RECENTE
          ) {
            hash = velho[4];
            lido = velho[5];
          } else {
            lido = Date.now();
            try {
              hash = await guardar(await readFile(absItem));
            } catch (erro) {
              if ((erro as NodeJS.ErrnoException).code !== "ENOENT") fora++; // travado ou sem permissão
              continue;
            }
          }
          indice[relItem] = [info.size, info.mtimeMs, info.ctimeMs, info.ino, hash, lido];
          lista.push([nome, !noWindows && (info.mode & 0o111) !== 0 ? "x" : "f", hash]);
        }
        // Pasta vazia não entra (como no Git); a de cima entra sempre.
        if (!lista.length && rel) return undefined;
        return guardar(Buffer.from(JSON.stringify(lista)));
      }

      const arvoreDeCima = (await arvore(real, "", []))!;
      const id = `${Date.now().toString(36).padStart(9, "0")}-${arvoreDeCima}`;
      await escreverJson(join(lugar, "fotos", `${id}.json`), { pasta: real, rotulo: rotulo || "cópia", quando: new Date().toISOString(), fora });
      await escreverJson(join(lugar, "indice.json"), indice);
      await writeFile(join(lugar, "pasta.txt"), `${real}\n`);
      await podar(lugar);
      return { pasta: real, id, fora };
    });
  }

  /** Guarda só as últimas fotos da pasta; os objetos que ninguém usa saem na limpeza. */
  async function podar(lugar: string) {
    const fotos = (await readdir(join(lugar, "fotos")).catch(() => [] as string[])).filter((n) => n.endsWith(".json")).sort();
    if (fotos.length <= guardadas + folgaDaPoda - 1) return;
    for (const velha of fotos.slice(0, fotos.length - guardadas)) await unlink(join(lugar, "fotos", velha)).catch(() => undefined);
    await limpar().catch((erro: unknown) => console.error("Cópias:", erro instanceof Error ? erro.message : erro));
  }

  /** Apaga os objetos que nenhuma foto de nenhuma pasta usa (e que não são recentes). */
  function limpar(): Promise<void> {
    return emFila(`${raiz}#limpeza`, async () => {
      const usados = new Set<string>();
      const marcar = async (hash: string) => {
        if (usados.has(hash)) return;
        usados.add(hash);
        let itens: Item[];
        try {
          itens = await lerArvore(hash);
        } catch {
          return;
        }
        for (const [, tipo, h] of itens) {
          if (tipo === "d") await marcar(h);
          else usados.add(h);
        }
      };
      for (const pasta of await readdir(join(raiz, "pastas")).catch(() => [] as string[])) {
        for (const foto of await readdir(join(raiz, "pastas", pasta, "fotos")).catch(() => [] as string[])) {
          const achou = /^([0-9a-z]{9}-[0-9a-f]{64})\.json$/.exec(foto);
          if (achou) await marcar(raizDe(achou[1]!));
        }
      }
      const limite = Date.now() - folgaDaLimpeza;
      for (const grupo of await readdir(objetos).catch(() => [] as string[])) {
        for (const nome of await readdir(join(objetos, grupo)).catch(() => [] as string[])) {
          if (usados.has(grupo + nome)) continue;
          const caminho = join(objetos, grupo, nome);
          try {
            if ((await lstat(caminho)).mtimeMs <= limite) await unlink(caminho);
          } catch {
            // já saiu
          }
        }
      }
    });
  }

  /** O que mudou entre duas árvores (as subpastas iguais nem são abertas). */
  async function diferencas(a: string | undefined, b: string | undefined, prefixo = "", lista: MudancaCompleta[] = []): Promise<MudancaCompleta[]> {
    if (a === b) return lista;
    const antes = new Map((a ? await lerArvore(a) : []).map((i) => [i[0], i] as const));
    const depois = new Map((b ? await lerArvore(b) : []).map((i) => [i[0], i] as const));
    const nomes = [...new Set([...antes.keys(), ...depois.keys()])].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
    for (const nome of nomes) {
      const x = antes.get(nome);
      const y = depois.get(nome);
      if (x && y && x[1] === y[1] && x[2] === y[2]) continue;
      const arquivo = prefixo + nome;
      const xPasta = x?.[1] === "d";
      const yPasta = y?.[1] === "d";
      if (xPasta && yPasta) {
        await diferencas(x[2], y[2], `${arquivo}/`, lista);
        continue;
      }
      if (xPasta || yPasta) {
        // Arquivo virou pasta, ou o contrário: o que saiu e o que entrou.
        if (xPasta) await diferencas(x[2], undefined, `${arquivo}/`, lista);
        else if (x) lista.push({ arquivo, tipo: "apagado", antes: { hash: x[2], executavel: x[1] === "x" } });
        if (yPasta) await diferencas(undefined, y[2], `${arquivo}/`, lista);
        else if (y) lista.push({ arquivo, tipo: "criado", depois: y[2] });
        continue;
      }
      if (!x) lista.push({ arquivo, tipo: "criado", depois: y![2] });
      else if (!y) lista.push({ arquivo, tipo: "apagado", antes: { hash: x[2], executavel: x[1] === "x" } });
      else lista.push({ arquivo, tipo: "mudou", antes: { hash: x[2], executavel: x[1] === "x" }, depois: y[2] });
    }
    return lista;
  }

  /** Etapa 45: as linhas que entraram e saíram de um arquivo (undefined: binário, grande ou ilegível). */
  async function linhasDa(m: MudancaCompleta): Promise<LinhasMudadas | undefined> {
    const texto = async (hash: string | undefined) => {
      if (!hash) return "";
      const bytes = await ler(hash);
      if (bytes.length > LIMITE_DAS_LINHAS || bytes.subarray(0, 8000).includes(0)) throw new Error("não é texto");
      return bytes.toString("utf8");
    };
    try {
      return contarLinhas(await texto(m.antes?.hash), await texto(m.depois));
    } catch {
      return undefined;
    }
  }

  async function comparar(antes: FotoDaPasta, rotulo: string): Promise<CopiaDaPasta> {
    const depois = await fotografar(antes.pasta, rotulo);
    const lista = await diferencas(raizDe(antes.id), raizDe(depois.id));
    return {
      pasta: depois.pasta,
      antes: antes.id,
      depois: depois.id,
      mudancas: await Promise.all(
        lista.slice(0, MUDANCAS_NA_TELA).map(async (m) => {
          const linhas = await linhasDa(m);
          return { arquivo: m.arquivo, tipo: m.tipo, ...(linhas ?? {}) };
        }),
      ),
      total: lista.length,
      fora: depois.fora,
    };
  }

  /** O caminho fica dentro da pasta? (a parte mais funda que existe, sem atalho para fora) */
  async function seguro(real: string, caminho: string): Promise<boolean> {
    let atual = dirname(caminho);
    for (;;) {
      try {
        const verdadeiro = await realpath(atual);
        return mesma(verdadeiro, real) || dentroDe(verdadeiro, real);
      } catch {
        const acima = dirname(atual);
        if (acima === atual) return false;
        atual = acima;
      }
    }
  }

  async function desfazer(copia: Pick<CopiaDaPasta, "pasta" | "antes" | "depois"> & { sem?: string[] | undefined; apenas?: string[] | undefined }): Promise<ResultadoDoDesfazer> {
    const antes = raizDe(copia.antes);
    const depois = raizDe(copia.depois);
    const { real, lugar } = await lugarDa(copia.pasta);
    return emFila(lugar, async () => {
      const deOutra = new Set(copia.sem ?? []);
      const so = copia.apenas ? new Set(copia.apenas) : undefined;
      const mudancas = (await diferencas(antes, depois)).filter((m) => !deOutra.has(m.arquivo) && (!so || so.has(m.arquivo)));
      const desfeitos: Mudanca[] = [];
      const mantidos: ResultadoDoDesfazer["mantidos"] = [];
      const caminhoDe = (m: Mudanca) => join(real, ...m.arquivo.split("/"));
      const fora = "a pasta dele virou um atalho para fora da pasta autorizada";

      // 1) O que a parte criou ou mudou: só se ainda está como ela deixou.
      const apagar: MudancaCompleta[] = [];
      const voltar: MudancaCompleta[] = [];
      for (const m of mudancas.filter((x) => x.tipo !== "apagado")) {
        const caminho = caminhoDe(m);
        const agora = await lstat(caminho).catch(() => undefined);
        if (!agora) mantidos.push({ arquivo: m.arquivo, motivo: "foi apagado depois" });
        else if (!(await seguro(real, caminho))) mantidos.push({ arquivo: m.arquivo, motivo: fora });
        else if (!agora.isFile() || sha(await readFile(caminho)) !== m.depois) mantidos.push({ arquivo: m.arquivo, motivo: "mudou depois da parte" });
        else (m.tipo === "criado" ? apagar : voltar).push(m);
      }
      // 2) Sai o que a parte criou (antes de voltar o resto: um arquivo pode ter virado pasta).
      for (const m of apagar) {
        try {
          await unlink(caminhoDe(m));
          desfeitos.push({ arquivo: m.arquivo, tipo: m.tipo });
          await apagarPastasVazias(real, dirname(caminhoDe(m)));
        } catch {
          mantidos.push({ arquivo: m.arquivo, motivo: "não deu para apagar (está aberto em outro programa?)" });
        }
      }
      // 3) O que a parte apagou volta, se ninguém pôs outro no lugar.
      for (const m of mudancas.filter((x) => x.tipo === "apagado")) {
        if (await lstat(caminhoDe(m)).catch(() => undefined)) mantidos.push({ arquivo: m.arquivo, motivo: "foi criado de novo depois" });
        else if (!(await seguro(real, caminhoDe(m)))) mantidos.push({ arquivo: m.arquivo, motivo: fora });
        else voltar.push(m);
      }
      // 4) Os bytes de antes, exatos (escritos ao lado e trocados de uma vez).
      for (const m of voltar) {
        const caminho = caminhoDe(m);
        try {
          const bytes = await ler(m.antes!.hash);
          await mkdir(dirname(caminho), { recursive: true });
          const temporario = join(dirname(caminho), `.${basename(caminho)}.${randomBytes(4).toString("hex")}.hud-tmp`);
          await writeFile(temporario, bytes, { mode: m.antes!.executavel ? 0o777 : 0o666 });
          try {
            await rename(temporario, caminho);
          } catch (erro) {
            await unlink(temporario).catch(() => undefined);
            throw erro;
          }
          desfeitos.push({ arquivo: m.arquivo, tipo: m.tipo });
        } catch (erro) {
          mantidos.push({ arquivo: m.arquivo, motivo: erro instanceof ErroCopia ? erro.message : "não deu para escrever (está aberto em outro programa?)" });
        }
      }
      return { desfeitos, mantidos };
    });
  }

  return { fotografar, comparar, desfazer };
}

/** Depois de apagar um arquivo criado pela parte, tira as pastas que ficaram vazias (até a pasta autorizada). */
async function apagarPastasVazias(raiz: string, pasta: string) {
  let atual = pasta;
  while (atual.length > raiz.length && dentroDe(atual, raiz)) {
    try {
      if ((await readdir(atual)).length) return;
      await rmdir(atual);
    } catch {
      return;
    }
    atual = dirname(atual);
  }
}

/** "3 arquivos" / "1 arquivo". */
export const arquivos = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "arquivo" : "arquivos"}`;
