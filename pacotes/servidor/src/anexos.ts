/**
 * Os originais dos arquivos anexados aos pedidos (D35). O painel lê o texto no navegador (D18)
 * e, com o hub ligado, manda também o arquivo original, que fica em `<dados>/anexos/`, com o
 * nome igual ao SHA-256 do conteúdo (mais a extensão). Só o hub mexe nessa pasta: as
 * ferramentas dos agentes chegam ao anexo pelo nome, nunca pelo caminho.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

/** Igual ao limite de leitura no navegador, com folga. */
export const LIMITE_ANEXO = 25 * 1024 * 1024;

/** A extensão do nome, só se for simples (".docx", ".csv"); senão, nenhuma. */
export function extensaoSegura(nome: string): string {
  const ext = extname(nome).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : "";
}

export const pastaDeAnexos = (pastaDados: string) => join(pastaDados, "anexos");

/** Guarda o original e devolve o id (SHA-256). O mesmo conteúdo não é gravado duas vezes. */
export function guardarAnexo(pastaDados: string, nome: string, bytes: Uint8Array): { id: string; tamanho: number } {
  if (bytes.length > LIMITE_ANEXO) throw new Error("O anexo passa de 25 MB.");
  const id = createHash("sha256").update(bytes).digest("hex");
  const pasta = pastaDeAnexos(pastaDados);
  mkdirSync(pasta, { recursive: true, mode: 0o700 });
  const arquivo = join(pasta, `${id}${extensaoSegura(nome)}`);
  if (!existsSync(arquivo)) writeFileSync(arquivo, bytes, { mode: 0o600 });
  return { id, tamanho: bytes.length };
}

/** Onde está o original de um anexo, ou undefined se o hub não o tiver. */
export function caminhoDoAnexo(pastaDados: string, id: string, nome: string): string | undefined {
  if (!/^[0-9a-f]{64}$/.test(id)) return undefined;
  const arquivo = join(pastaDeAnexos(pastaDados), `${id}${extensaoSegura(nome)}`);
  return existsSync(arquivo) ? arquivo : undefined;
}
