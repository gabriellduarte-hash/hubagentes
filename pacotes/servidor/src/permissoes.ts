/**
 * Motor de permissões (etapa 3, arquitetura §11): decide, antes de cada ferramenta, se pode,
 * se precisa perguntar à pessoa, ou se nunca pode. Nenhuma instrução do modelo passa por cima.
 *
 * Política (arquitetura §11, primeira versão):
 *
 * | Ação                                     | Decisão                                   |
 * |------------------------------------------|-------------------------------------------|
 * | ler ou listar dentro de pasta autorizada | permitir                                  |
 * | criar arquivo em pasta com escrita       | permitir                                  |
 * | sobrescrever arquivo que já existe       | perguntar                                 |
 * | qualquer coisa fora das pastas           | perguntar                                 |
 * | arquivo .env e parecidos                 | perguntar (podem ter senhas)              |
 * | editar e rodar comandos em projeto de código | permitir (o diff mostra tudo; commit pergunta) |
 * | editar arquivo fora de projeto de código | perguntar                                 |
 * | cofre e dados do hub, chaves SSH, etc.   | negar sempre                              |
 *
 * As pastas autorizadas são deste computador: ficam em `<dados>/permissoes.json`, fora do
 * arquivo exportado (caminhos de uma máquina não servem em outra).
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";

export interface PastaAutorizada {
  caminho: string;
  /** Pode criar arquivos aqui (sobrescrever ainda pergunta). */
  escrita: boolean;
  /** Projeto de código (etapa 7): o Patch edita e roda comandos sem perguntar; o commit pergunta. */
  codigo?: boolean;
  desde: string;
}

export type Acao = "ler" | "listar" | "escrever" | "editar" | "executar" | "enviar";

export type Decisao = { tipo: "permitir" } | { tipo: "pedir"; motivo: string } | { tipo: "negar"; motivo: string };

export interface Permissoes {
  /** A pasta pessoal (para mostrar caminhos como "~/..."). */
  casa: string;
  pastas(): PastaAutorizada[];
  autorizar(caminho: string, escrita: boolean, codigo?: boolean): PastaAutorizada;
  remover(caminho: string): void;
  /** Caminho absoluto e real (segue atalhos), a partir do que o modelo mandou. */
  resolver(caminho?: string): string;
  decidir(acao: Acao, caminhoAbsoluto: string): Decisao;
}

/** No Windows, C:\Users e c:\users são a mesma pasta (D43). */
const comparavel = (caminho: string) => (process.platform === "win32" ? caminho.toLowerCase() : caminho);

export const dentroDe = (pasta: string, alvo: string) => {
  const p = comparavel(pasta);
  const a = comparavel(alvo);
  return a === p || a.startsWith(p.endsWith(sep) ? p : p + sep);
};

/** Caminho real: segue atalhos (symlinks) da parte que existe, para ninguém escapar por um atalho. */
export function real(caminho: string): string {
  let atual = caminho;
  const resto: string[] = [];
  while (!existsSync(atual) && dirname(atual) !== atual) {
    resto.unshift(basename(atual));
    atual = dirname(atual);
  }
  let base = atual;
  try {
    base = realpathSync.native(atual); // no Windows, com as maiúsculas do disco (D43)
  } catch {
    base = atual;
  }
  return resto.length ? join(base, ...resto) : base;
}

/** As pastas do sistema no Windows: os programas ficam nelas, e só o administrador muda. */
const SISTEMA = (
  process.platform === "win32" ? [process.env.SystemRoot, process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.ProgramData] : ["/dev", "/proc", "/sys"]
).filter((p): p is string => typeof p === "string" && p !== "");

/** Na pasta pessoal, o que é dos programas: as IAs usam a toda hora (o Python, o Node, os pacotes). */
const PROGRAMAS = [
  ...[".nvm", ".local/bin", ".local/lib", ".local/share/uv", ".local/share/pnpm", ".cargo/bin", ".cargo/registry", ".rustup", ".pyenv", ".volta", ".bun", ".deno", ".asdf"],
  ...[".codex/skills", ".claude/skills", ".claude/plugins", ".agents/skills"],
  ...["AppData/Local/Programs", "AppData/Local/Microsoft/WindowsApps", "AppData/Local/Python", "AppData/Local/nvm", "AppData/Local/pnpm", "AppData/Roaming/npm", "AppData/Roaming/nvm", "AppData/Roaming/Python"],
];
/** As pastas de rascunho dos programas. */
const CACHES = [".cache", ".npm", "AppData/Local/pip", "AppData/Local/npm-cache", "AppData/Local/uv", "Library/Caches"];
/** Onde ficam os arquivos das pessoas fora da pasta pessoal (fora do Windows). */
const DE_PESSOAS = ["/home", "/Users", "/root", "/mnt", "/media", "/run/media", "/Volumes"];

/**
 * D115: que lugar é este para uma IA trabalhando na pasta da conversa (os comandos e os arquivos das
 * ferramentas dela). `livre`: rascunho ou programa do sistema, não é dado da pessoa. `fora`: pergunta.
 * `protegido`: nunca (credenciais e o cofre do hub).
 */
export function lugarDe(base: Permissoes, pasta: string, caminho: string, escrever = false): "dentro" | "livre" | "fora" | "protegido" {
  const raiz = real(resolve(pasta));
  const alvo = real(resolve(caminho));
  const casa = base.casa;
  const tmp = real(tmpdir());
  const em = (lista: readonly string[]) => lista.some((p) => dentroDe(real(join(casa, p)), alvo));
  if (!dentroDe(raiz, alvo) && SISTEMA.some((p) => dentroDe(real(p), alvo))) return escrever ? "fora" : "livre";
  if (base.decidir("ler", alvo).tipo === "negar") return "protegido";
  if (dentroDe(raiz, alvo)) return "dentro";
  // A pasta temporária (no Windows, ela fica dentro da pessoal).
  if (dentroDe(tmp, alvo) && !dentroDe(tmp, casa)) return "livre";
  if (dentroDe(casa, alvo)) return em(CACHES) || (!escrever && em(PROGRAMAS)) ? "livre" : "fora";
  if (dentroDe(alvo, casa) || dentroDe(alvo, raiz) || dentroDe(tmp, alvo) || process.platform === "win32") return "fora";
  return escrever || DE_PESSOAS.some((p) => dentroDe(p, alvo)) ? "fora" : "livre";
}

/**
 * O caminho que um comando cita, a partir da pasta em que ele roda. undefined: não é um caminho
 * deste computador (no Windows, "/s" é uma opção; "/c/Users" é o C: no Git Bash).
 */
export function caminhoDoComando(bruto: string, cwd: string, casa: string): string | undefined {
  const t = bruto.trim();
  if (process.platform === "win32") {
    const gitBash = /^\/([a-zA-Z])(\/.*)?$/.exec(t);
    if (gitBash && gitBash[2]) return resolve(`${gitBash[1]}:${gitBash[2]}`);
    if (t.startsWith("/")) return undefined;
  } else if (/^[a-zA-Z]:[\\/]/.test(t) || t.startsWith("\\\\")) return undefined;
  if (t === "~" || t.startsWith("~/") || t.startsWith("~\\")) return join(casa, t.slice(2));
  return isAbsolute(t) ? resolve(t) : resolve(cwd, t);
}

export function criarPermissoes(pastaDados: string, casa = homedir()): Permissoes {
  mkdirSync(pastaDados, { recursive: true });
  const arquivo = join(pastaDados, "permissoes.json");

  /** Nunca, nem com a pessoa permitindo: o próprio cofre do hub e credenciais conhecidas. */
  const proibidas = [
    pastaDados,
    ...[".ssh", ".gnupg", ".aws", ".azure", ".kube", ".docker", ".config/gh", ".local/share/keyrings", ".password-store"].map((p) =>
      join(casa, p),
    ),
    ...[".netrc", ".git-credentials", ".npmrc", ".pypirc"].map((p) => join(casa, p)),
    "/etc/shadow",
    "/etc/sudoers",
    "/proc",
    "/sys",
    "/dev",
    // Windows (D43): o sistema, os programas e as credenciais do GitHub CLI.
    ...(process.platform === "win32"
      ? [process.env.SystemRoot, process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.ProgramData, join(process.env.APPDATA ?? join(casa, "AppData", "Roaming"), "GitHub CLI")].filter(
          (p): p is string => typeof p === "string",
        )
      : []),
  ].map(real);

  const ler = (): PastaAutorizada[] => {
    try {
      const dados = JSON.parse(readFileSync(arquivo, "utf8")) as { pastas?: PastaAutorizada[] };
      return Array.isArray(dados.pastas) ? dados.pastas.filter((p) => typeof p.caminho === "string") : [];
    } catch {
      return [];
    }
  };
  const gravar = (pastas: PastaAutorizada[]) => {
    const tmp = `${arquivo}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify({ pastas }, null, 2)}\n`);
    renameSync(tmp, arquivo);
  };

  const expandir = (caminho: string) =>
    caminho === "~" ? casa : caminho.startsWith("~/") || caminho.startsWith("~\\") ? join(casa, caminho.slice(2)) : caminho;

  return {
    casa: real(casa),
    pastas: ler,

    autorizar(caminho, escrita, codigo = false) {
      const absoluto = real(resolve(expandir(caminho.trim())));
      if (!existsSync(absoluto) || !statSync(absoluto).isDirectory()) throw new Error(`"${caminho}" não é uma pasta que existe.`);
      // A raiz de qualquer disco: "/" e, no Windows, C:\ (D43).
      if (absoluto === real(casa) || absoluto === parse(absoluto).root) {
        throw new Error("Autorize uma pasta de trabalho, não a pasta pessoal inteira nem o sistema.");
      }
      if (proibidas.some((p) => dentroDe(p, absoluto) || dentroDe(absoluto, p))) {
        throw new Error("Essa pasta tem (ou fica dentro de) dados protegidos: escolha uma pasta de trabalho.");
      }
      const pasta: PastaAutorizada = {
        caminho: absoluto,
        escrita: escrita || codigo,
        ...(codigo ? { codigo: true } : {}),
        desde: new Date().toISOString(),
      };
      gravar([...ler().filter((p) => p.caminho !== absoluto), pasta]);
      return pasta;
    },

    remover(caminho) {
      const absoluto = real(resolve(expandir(caminho.trim())));
      gravar(ler().filter((p) => p.caminho !== absoluto && p.caminho !== caminho));
    },

    resolver(caminho) {
      const pastas = ler();
      const bruto = expandir((caminho ?? "").trim());
      if (!bruto) return pastas[0]?.caminho ?? real(casa);
      const base = pastas[0]?.caminho ?? casa;
      return real(isAbsolute(bruto) ? resolve(bruto) : resolve(base, bruto));
    },

    decidir(acao, caminho) {
      // A trava vale sozinha: normaliza o caminho (.., atalhos, nome curto do Windows) antes de comparar (D43).
      const alvo = real(resolve(caminho));
      if (proibidas.some((p) => dentroDe(p, alvo))) {
        return { tipo: "negar", motivo: "é uma pasta protegida (credenciais ou o cofre do próprio hub)" };
      }
      const pasta = ler()
        .filter((p) => dentroDe(p.caminho, alvo))
        .sort((a, b) => b.caminho.length - a.caminho.length)[0];
      if (/(^|[/\\])\.env(\.[\w.-]+)?$/.test(alvo)) return { tipo: "pedir", motivo: "arquivos .env costumam ter senhas" };
      if (!pasta) return { tipo: "pedir", motivo: "fica fora das pastas autorizadas" };
      if (acao === "executar") {
        return pasta.codigo ? { tipo: "permitir" } : { tipo: "pedir", motivo: "a pasta não está marcada como projeto de código" };
      }
      if (acao === "editar") {
        if (pasta.codigo) return { tipo: "permitir" };
        return { tipo: "pedir", motivo: "vai mudar um arquivo que já existe (a pasta não é projeto de código)" };
      }
      if (acao !== "escrever") return { tipo: "permitir" };
      if (!pasta.escrita) return { tipo: "pedir", motivo: `a pasta ${relative(casa, pasta.caminho) || pasta.caminho} é só para leitura` };
      if (existsSync(alvo)) return { tipo: "pedir", motivo: "o arquivo já existe e seria substituído" };
      return { tipo: "permitir" };
    },
  };
}
