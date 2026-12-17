/**
 * Etapa 42: põe uma IA de terminal de mentira numa pasta, como um instalador poria: `nome` no
 * Linux e no macOS (um script que roda o cli-falso.mjs), `nome.cmd` no Windows. Os testes e o
 * instalador de mentira usam.
 */
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FALSO = fileURLToPath(new URL("./cli-falso.mjs", import.meta.url));

/** Cria o programa e devolve o caminho dele. `estado`: o arquivo do login (ver cli-falso.mjs). */
export function criarProgramaFalso(pasta, nome, { versao = "1.0.0", estado = "", sozinho = false } = {}) {
  mkdirSync(pasta, { recursive: true });
  if (process.platform === "win32") {
    const caminho = join(pasta, `${nome}.cmd`);
    const linhas = [
      "@echo off",
      `set "CLI_FALSO_VERSAO=${versao}"`,
      `set "CLI_FALSO_ESTADO=${estado}"`,
      sozinho ? 'set "CLI_FALSO_SOZINHO=1"' : 'set "CLI_FALSO_SOZINHO="',
      `"${process.execPath}" "${FALSO}" %*`,
    ];
    writeFileSync(caminho, `${linhas.join("\r\n")}\r\n`);
    return caminho;
  }
  const caminho = join(pasta, nome);
  const aspas = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  const linhas = [
    "#!/bin/sh",
    `CLI_FALSO_VERSAO=${aspas(versao)} CLI_FALSO_ESTADO=${aspas(estado)} CLI_FALSO_SOZINHO=${sozinho ? "1" : "''"} exec ${aspas(process.execPath)} ${aspas(FALSO)} "$@"`,
  ];
  writeFileSync(caminho, `${linhas.join("\n")}\n`);
  chmodSync(caminho, 0o755);
  return caminho;
}
