/**
 * Parte do núcleo que só roda no Node: lê arquivos do disco.
 * O navegador (HUD) recebe os pacotes já embutidos pelo bundler e usa analisarPacoteDeAgente.
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { analisarPlanta } from "./analisar";
import type { Catalogo } from "./catalogo";
import type { Planta } from "./esquema";
import { ErroHub } from "./erros";
import { analisarPacoteDeAgente, montarEquipe, type PacoteDeAgente } from "./pacotes";

/** Os 8 agentes nativos, como pacotes HPS (etapa 10). */
export const PASTA_AGENTES_NATIVOS = fileURLToPath(new URL("../../../agentes-nativos/", import.meta.url));
export const PASTA_EXEMPLOS = fileURLToPath(new URL("../exemplos/", import.meta.url));

/**
 * Lê um pacote de agente de uma pasta. Nada fora dela é lido: nem por "..", nem por um link
 * simbólico que aponte para fora (vale o caminho real).
 */
export function lerPacoteDeAgente(pasta: string, opcoes: { nativo: boolean }): PacoteDeAgente {
  const base = realpathSync(resolve(pasta));
  return analisarPacoteDeAgente(
    {
      ler(caminho) {
        try {
          const alvo = realpathSync(resolve(base, caminho));
          const rel = relative(base, alvo);
          if (!rel || rel.startsWith("..") || isAbsolute(rel)) return undefined;
          return statSync(alvo).isFile() ? readFileSync(alvo, "utf8") : undefined;
        } catch {
          return undefined;
        }
      },
    },
    basename(base),
    opcoes,
  );
}

/** Lê todos os pacotes de agente de uma pasta (uma subpasta por pacote, com manifest.json). */
export async function lerPacotesDeAgente(pasta: string, opcoes: { nativo: boolean }): Promise<PacoteDeAgente[]> {
  const entradas = await readdir(pasta, { withFileTypes: true });
  return entradas
    .filter((e) => e.isDirectory() && existsSync(join(pasta, e.name, "manifest.json")))
    .map((e) => e.name)
    .sort()
    .map((nome) => lerPacoteDeAgente(join(pasta, nome), opcoes));
}

/**
 * A equipe: os agentes nativos (pacotes HPS em agentes-nativos/). Cada pacote é validado e a
 * equipe inteira também (papel, nome e capacidades únicos, D34).
 */
export async function carregarCatalogo(pasta = PASTA_AGENTES_NATIVOS): Promise<Catalogo> {
  return montarEquipe(await lerPacotesDeAgente(pasta, { nativo: true }));
}

async function lerJson(caminho: string): Promise<unknown> {
  const conteudo = await readFile(caminho, "utf8");
  try {
    return JSON.parse(conteudo);
  } catch (erro) {
    throw new ErroHub(`${caminho}: não é um JSON válido`, [erro instanceof Error ? erro.message : String(erro)]);
  }
}

export async function carregarPlanta(caminho: string): Promise<Planta> {
  return analisarPlanta(await lerJson(caminho), basename(caminho));
}

/** Entradas de exemplo: { id_do_bloco_de_entrada: texto }. */
export async function carregarEntradas(caminho: string): Promise<Record<string, string>> {
  const dados = await lerJson(caminho);
  if (typeof dados !== "object" || dados === null || Object.values(dados).some((v) => typeof v !== "string")) {
    throw new ErroHub(`${basename(caminho)}: as entradas devem ser um objeto { "id_do_bloco": "texto" }.`);
  }
  return dados as Record<string, string>;
}
