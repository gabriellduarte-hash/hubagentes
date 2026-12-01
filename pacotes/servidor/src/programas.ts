/**
 * Os programas da pessoa (Codex, Claude Code, Ollama) em qualquer sistema (D43).
 *
 * - Procura no PATH e nas pastas onde os instaladores costumam pôr os programas. Um app aberto
 *   pelo menu, e não pelo terminal, pode não ter o PATH completo.
 * - No Windows, o npm instala os programas como `nome.cmd`, e o Node não roda `.cmd` sem shell.
 *   O hub lê o atalho do npm e roda o script dele direto no Node. Se não entender o atalho, usa
 *   o cmd.exe.
 * - Encerrar: no Windows, `kill` fecha só o processo de cima; o taskkill /T fecha a árvore toda.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, extname, join, sep } from "node:path";

const noWindows = () => process.platform === "win32";

const ehArquivo = (caminho: string) => {
  try {
    return statSync(caminho).isFile();
  } catch {
    return false;
  }
};

/** Onde os instaladores costumam pôr os programas, além do PATH. */
function pastasConhecidas(ambiente: NodeJS.ProcessEnv): string[] {
  const casa = homedir();
  if (noWindows()) {
    const roaming = ambiente.APPDATA ?? join(casa, "AppData", "Roaming");
    const local = ambiente.LOCALAPPDATA ?? join(casa, "AppData", "Local");
    return [
      join(casa, ".local", "bin"), // instalador oficial do Claude Code
      join(roaming, "npm"), // programas do npm (npm i -g)
      join(local, "Programs", "Ollama"),
      join(local, "Microsoft", "WinGet", "Links"),
    ];
  }
  // D50: o app ChatGPT para Linux (o pacote oficial) traz o Codex dentro, fora do PATH.
  return [join(casa, ".local", "bin"), join(casa, ".npm-global", "bin"), join(casa, "bin"), "/usr/local/bin", "/opt/homebrew/bin", "/usr/lib/chatgpt/resources"];
}

/** O caminho completo de um programa, ou undefined se não achar. */
export function localizarPrograma(nome: string, ambiente: NodeJS.ProcessEnv = process.env): string | undefined {
  if (nome.includes("/") || nome.includes(sep)) return ehArquivo(nome) ? nome : undefined;
  const caminhoDoSistema = ambiente.PATH ?? ambiente.Path ?? "";
  const pastas = [...new Set([...caminhoDoSistema.split(delimiter).filter(Boolean), ...pastasConhecidas(ambiente)])];
  const extensoes = noWindows() && !extname(nome) ? [".exe", ".cmd", ".bat", ".com"] : [""];
  for (const pasta of pastas) {
    for (const ext of extensoes) {
      const caminho = join(pasta, nome + ext);
      if (ehArquivo(caminho)) return caminho;
    }
  }
  return undefined;
}

/**
 * O alvo de um atalho do npm no Windows (`nome.cmd`), o que vem em `"%dp0%\…" %*`.
 * Devolve o caminho completo, ou undefined se o atalho não for do npm.
 */
export function alvoDoAtalhoNpm(conteudo: string, pastaDoAtalho: string): string | undefined {
  const m = /"%~?dp0%?\\([^"]+)"\s+%\*/i.exec(conteudo);
  return m ? join(pastaDoAtalho, ...m[1]!.split("\\")) : undefined;
}

/**
 * O comando pronto para o `spawn`: o programa com o caminho completo e, no Windows, os atalhos
 * `.cmd` do npm trocados pelo Node e o script. Se não achar o programa, devolve o comando como
 * veio (e o spawn avisa que não está instalado).
 */
export function comandoParaRodar(comando: readonly string[], ambiente: NodeJS.ProcessEnv = process.env): string[] {
  const [nome, ...resto] = comando;
  if (!nome) return [...comando];
  const caminho = localizarPrograma(nome, ambiente);
  if (!caminho) return [...comando];
  if (!noWindows() || !/\.(cmd|bat)$/i.test(caminho)) return [caminho, ...resto];
  let alvo: string | undefined;
  try {
    alvo = alvoDoAtalhoNpm(readFileSync(caminho, "utf8"), dirname(caminho));
  } catch {
    alvo = undefined;
  }
  if (alvo && ehArquivo(alvo)) {
    if (/\.exe$/i.test(alvo)) return [alvo, ...resto];
    if (/\.[cm]?js$/i.test(alvo)) {
      const node = [join(dirname(caminho), "node.exe")].find(ehArquivo) ?? localizarPrograma("node", ambiente);
      if (node) return [node, alvo, ...resto];
    }
  }
  return [ambiente.ComSpec ?? "cmd.exe", "/d", "/c", caminho, ...resto];
}

/**
 * Encerra o processo e o que ele abriu: no Windows, pelo taskkill /T; nos outros, pelo grupo
 * (quando o processo foi aberto com `detached`) ou só o processo.
 */
export function encerrarProcesso(filho: ChildProcess, grupo = false) {
  const pid = filho.pid;
  try {
    if (pid && noWindows()) {
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () => filho.kill());
    } else if (pid && grupo) {
      process.kill(-pid, "SIGKILL");
    } else {
      filho.kill("SIGTERM");
    }
  } catch {
    // já terminou
  }
}
