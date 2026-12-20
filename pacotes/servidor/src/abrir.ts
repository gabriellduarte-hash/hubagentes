/**
 * D115: abre um arquivo no programa do computador (ou mostra ele na pasta). O app desktop usa o do
 * Electron; aqui é o do hub pelo terminal. Sem shell: o caminho vai como argumento, nunca como
 * comando. Quem decide o que pode abrir é a conversa (`paraAbrir`, em sessoes.ts).
 */
import { spawn } from "node:child_process";
import { dirname } from "node:path";

export interface ComoAbrir {
  /** Só mostra o arquivo na pasta dele, sem abrir. */
  mostrar: boolean;
}

export type AbrirNoComputador = (caminho: string, como: ComoAbrir) => Promise<void>;

/** O programa e os argumentos de cada sistema. */
export function comandoDeAbrir(caminho: string, como: ComoAbrir, so: NodeJS.Platform = process.platform): { programa: string; args: string[]; literal?: boolean } {
  if (so === "win32") return como.mostrar ? { programa: "explorer.exe", args: [`/select,"${caminho}"`], literal: true } : { programa: "explorer.exe", args: [caminho] };
  if (so === "darwin") return { programa: "open", args: como.mostrar ? ["-R", caminho] : [caminho] };
  return { programa: "xdg-open", args: [como.mostrar ? dirname(caminho) : caminho] };
}

export const abrirNoComputador: AbrirNoComputador = (caminho, como) =>
  new Promise((pronto, falha) => {
    const { programa, args, literal } = comandoDeAbrir(caminho, como);
    const filho = spawn(programa, args, { detached: true, stdio: "ignore", windowsHide: false, ...(literal ? { windowsVerbatimArguments: true } : {}) });
    filho.once("error", () => falha(new Error(`Este computador não tem como abrir o arquivo daqui (${programa}). Ele está em ${caminho}.`)));
    filho.once("spawn", () => {
      filho.unref();
      pronto();
    });
  });
