/**
 * Parte do núcleo que só roda no Node: lê arquivos do disco.
 * O navegador (HUD) recebe os pacotes já embutidos pelo bundler e usa analisarPacoteDeAgente.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { analisarPlanta } from "./analisar";
import type { Catalogo } from "./catalogo";
import type { Planta } from "./esquema";
import { ErroHub } from "./erros";
import { analisarPacoteDeAgente, montarEquipe, type PacoteDeAgente } from "./pacotes";
import { analisarPacoteDeSkill, type PacoteDeSkill } from "./skills";

/** Os 8 agentes nativos, como pacotes HPS (etapa 10). */
export const PASTA_AGENTES_NATIVOS = fileURLToPath(new URL("../../../agentes-nativos/", import.meta.url));
/** As skills nativas, como pacotes HPS (Etapa 11). */
export const PASTA_SKILLS_NATIVAS = fileURLToPath(new URL("../../../skills-nativas/", import.meta.url));
export const PASTA_EXEMPLOS = fileURLToPath(new URL("../exemplos/", import.meta.url));

/**
 * Lê arquivos de dentro de uma pasta de pacote, nunca de fora (nem por "..", nem por link
 * simbólico). Etapa 12: o gerenciador de pacotes e o empacotador usam o mesmo leitor.
 */
export function arquivosDaPasta(base: string) {
  const dentro = (alvo: string) => {
    const rel = relative(base, alvo);
    return !!rel && !rel.startsWith("..") && !isAbsolute(rel);
  };
  return {
    ler(caminho: string): string | undefined {
      try {
        const alvo = realpathSync(resolve(base, caminho));
        if (!dentro(alvo)) return undefined;
        return statSync(alvo).isFile() ? readFileSync(alvo, "utf8") : undefined;
      } catch {
        return undefined;
      }
    },
    /** Os arquivos do pacote (caminhos relativos com "/"), até 3 níveis e 200 itens. */
    listar(): string[] {
      const achados: string[] = [];
      const andar = (pasta: string, nivel: number) => {
        if (nivel > 3 || achados.length >= 200) return;
        for (const e of readdirSync(pasta, { withFileTypes: true })) {
          if (e.name.startsWith(".")) continue;
          const caminho = join(pasta, e.name);
          if (e.isDirectory()) andar(caminho, nivel + 1);
          else if (e.isFile()) achados.push(relative(base, caminho).split(sep).join("/"));
        }
      };
      andar(base, 0);
      return achados;
    },
  };
}

/**
 * Lê um pacote de agente de uma pasta. Nada fora dela é lido: nem por "..", nem por um link
 * simbólico que aponte para fora (vale o caminho real).
 */
export function lerPacoteDeAgente(pasta: string, opcoes: { nativo: boolean }): PacoteDeAgente {
  const base = realpathSync(resolve(pasta));
  return analisarPacoteDeAgente(arquivosDaPasta(base), basename(base), opcoes);
}

/** Lê um pacote de skill de uma pasta (Etapa 11), com os arquivos de apoio. */
export function lerPacoteDeSkill(pasta: string, opcoes: { nativo: boolean }): PacoteDeSkill {
  const base = realpathSync(resolve(pasta));
  return analisarPacoteDeSkill(arquivosDaPasta(base), basename(base), opcoes);
}

/** Lê todos os pacotes de skill de uma pasta (uma subpasta por pacote, com manifest.json). */
export async function lerPacotesDeSkill(pasta: string, opcoes: { nativo: boolean }): Promise<PacoteDeSkill[]> {
  if (!existsSync(pasta)) return [];
  const entradas = await readdir(pasta, { withFileTypes: true });
  return entradas
    .filter((e) => e.isDirectory() && existsSync(join(pasta, e.name, "manifest.json")))
    .map((e) => e.name)
    .sort()
    .map((nome) => lerPacoteDeSkill(join(pasta, nome), opcoes));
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

/** Os pacotes nativos (agentes e skills), lidos e validados um a um. */
export interface PacotesNativos {
  agentes: PacoteDeAgente[];
  skills: PacoteDeSkill[];
}

export async function lerNativos(pasta = PASTA_AGENTES_NATIVOS, pastaSkills = PASTA_SKILLS_NATIVAS): Promise<PacotesNativos> {
  return { agentes: await lerPacotesDeAgente(pasta, { nativo: true }), skills: await lerPacotesDeSkill(pastaSkills, { nativo: true }) };
}

/**
 * A equipe: os agentes nativos (pacotes HPS em agentes-nativos/). Cada pacote é validado e a
 * equipe inteira também (papel, nome e capacidades únicos, D34). Os pacotes instalados pela
 * pessoa (Etapa 12) entram depois, pelo gerenciador de pacotes do hub.
 */
export async function carregarCatalogo(pasta = PASTA_AGENTES_NATIVOS, pastaSkills = PASTA_SKILLS_NATIVAS): Promise<Catalogo> {
  const nativos = await lerNativos(pasta, pastaSkills);
  return montarEquipe(nativos.agentes, nativos.skills);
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
