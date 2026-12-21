/**
 * D130 (Etapa 55): as skills (pastas com um SKILL.md) que o Claude Code, o Codex e o Antigravity leem
 * sozinhos. O hub não roda skill nenhuma: ele mostra o que cada IA tem e põe uma skill num projeto,
 * copiando a pasta para onde as três procuram.
 *
 * Onde cada IA procura (as páginas oficiais, conferidas em 2026-12-21):
 * - **Claude Code:** `~/.claude/skills/<skill>/` e, no projeto, `.claude/skills/<skill>/` (em cada pasta
 *   até a raiz do repositório).
 * - **Codex:** `~/.agents/skills/<skill>/` (e o antigo `~/.codex/skills/`) e, no projeto,
 *   `.agents/skills/<skill>/` (da pasta de trabalho até a raiz do repositório).
 * - **Antigravity (o agy):** `~/.gemini/config/skills/`, `~/.agents/skills/`, `~/.gemini/antigravity-cli/skills/`
 *   e `~/.gemini/skills/`; no projeto, `.agents/skills/` (e o antigo `.agent/skills/`).
 *
 * Pôr num projeto copia a pasta da skill para `.claude/skills/` e `.agents/skills/` do projeto: assim
 * vale para as três. Tirar só apaga o que o próprio hub pôs (a lista fica no banco); uma skill que a
 * pessoa escreveu na pasta nunca é apagada por aqui.
 */
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { chaveDaPasta } from "@hubagentes/nucleo";
import type { Banco } from "./banco";
import { type Permissoes, real } from "./permissoes";
import { pastaDeTrabalho } from "./sessoes";

export type IaDaSkill = "claude_code" | "codex" | "antigravity";

export interface Skill {
  /** O `name` do SKILL.md (ou o nome da pasta). */
  nome: string;
  descricao: string;
  /** A pasta da skill (o caminho de verdade, sem atalhos). */
  pasta: string;
  /** Onde ela está, como a pessoa vê ("~/.claude/skills"). */
  lugares: string[];
  ias: IaDaSkill[];
  /** Só nas de um projeto: o nome da pasta dentro de .claude/skills ou .agents/skills. */
  dir?: string;
  /** Só nas de um projeto: o EQUINOX pôs (e pode tirar). */
  do_hub?: boolean;
}

/** Onde cada IA procura, a partir da pasta pessoal ou da pasta do projeto. */
export const LUGARES_GLOBAIS: readonly { caminho: string; ias: IaDaSkill[] }[] = [
  { caminho: ".claude/skills", ias: ["claude_code"] },
  { caminho: ".agents/skills", ias: ["codex", "antigravity"] },
  { caminho: ".codex/skills", ias: ["codex"] },
  { caminho: ".gemini/config/skills", ias: ["antigravity"] },
  { caminho: ".gemini/antigravity-cli/skills", ias: ["antigravity"] },
  { caminho: ".gemini/skills", ias: ["antigravity"] },
];
export const LUGARES_DO_PROJETO: readonly { caminho: string; ias: IaDaSkill[] }[] = [
  { caminho: ".claude/skills", ias: ["claude_code"] },
  { caminho: ".agents/skills", ias: ["codex", "antigravity"] },
  { caminho: ".agent/skills", ias: ["antigravity"] },
];
/** Para onde "Pôr no projeto" copia: o bastante para as três IAs. */
const DESTINOS = [".claude/skills", ".agents/skills"] as const;

export const LIMITES_DAS_SKILLS = { porLugar: 200, skillMd: 256 * 1024, arquivos: 200, bytes: 5 * 1024 * 1024, descricao: 400 } as const;

const ORDEM_DAS_IAS: readonly IaDaSkill[] = ["claude_code", "codex", "antigravity"];
const NOME_DE_PASTA = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/;

/**
 * Os campos simples do cabeçalho YAML de um SKILL.md (entre as linhas `---`). Só o que o hub mostra:
 * texto numa linha, entre aspas, ou em bloco (`|` e `>`).
 */
export function lerCabecalho(texto: string): Record<string, string> {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(texto);
  if (!m) return {};
  const linhas = m[1]!.split(/\r?\n/);
  const campos: Record<string, string> = {};
  for (let i = 0; i < linhas.length; i++) {
    const k = /^([A-Za-z_][\w-]*):[ \t]*(.*)$/.exec(linhas[i]!);
    if (!k) continue;
    let v = k[2]!.trim();
    const continua = () => i + 1 < linhas.length && (/^\s+\S/.test(linhas[i + 1]!) || (linhas[i + 1]!.trim() === "" && /^\s+\S/.test(linhas[i + 2] ?? "")));
    if (/^[|>][+-]?$/.test(v)) {
      const bloco: string[] = [];
      while (continua()) bloco.push(linhas[++i]!.trim());
      v = v.startsWith(">") ? bloco.join(" ").replace(/\s+/g, " ").trim() : bloco.join("\n").trim();
    } else {
      while (continua()) v += ` ${linhas[++i]!.trim()}`;
      v = v.trim();
      if (/^".*"$/s.test(v)) {
        try {
          v = JSON.parse(v) as string;
        } catch {
          v = v.slice(1, -1);
        }
      } else if (/^'.*'$/s.test(v)) v = v.slice(1, -1).replace(/''/g, "'");
    }
    campos[k[1]!] = v;
  }
  return campos;
}

/** A descrição de uma skill sem `description`: a primeira linha de texto depois do cabeçalho. */
function primeiraLinha(texto: string): string {
  const corpo = texto.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
  return (
    corpo
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#")) ?? ""
  );
}

/** "/home/ana/.claude/skills" → "~/.claude/skills" (com as barras do Windows também). */
function comTil(casa: string, caminho: string): string {
  return caminho.startsWith(casa) ? `~${caminho.slice(casa.length).replace(/\\/g, "/")}` : caminho;
}

/** Uma pasta de skill: o SKILL.md lido, ou undefined se não for uma. */
function lerSkill(pasta: string): { nome: string; descricao: string; pasta: string } | undefined {
  const arquivo = join(pasta, "SKILL.md");
  try {
    const st = statSync(arquivo);
    if (!st.isFile() || st.size > LIMITES_DAS_SKILLS.skillMd) return undefined;
    const texto = readFileSync(arquivo, "utf8");
    const c = lerCabecalho(texto);
    const descricao = (c.description || primeiraLinha(texto)).replace(/\s+/g, " ").trim().slice(0, LIMITES_DAS_SKILLS.descricao);
    return { nome: (c.name || basename(pasta)).trim().slice(0, 80), descricao, pasta: realpathSync(pasta) };
  } catch {
    return undefined;
  }
}

/** As skills de um lugar (as pastas de dentro com SKILL.md; as que começam com ponto são das IAs). */
function skillsEm(raiz: string): { nome: string; descricao: string; pasta: string; dir: string }[] {
  let entradas: string[];
  try {
    entradas = readdirSync(raiz);
  } catch {
    return [];
  }
  const achadas = [];
  for (const dir of entradas.filter((d) => !d.startsWith(".")).sort()) {
    if (achadas.length >= LIMITES_DAS_SKILLS.porLugar) break;
    const s = lerSkill(join(raiz, dir));
    if (s) achadas.push({ ...s, dir });
  }
  return achadas;
}

const ordenarIas = (ias: Iterable<IaDaSkill>) => ORDEM_DAS_IAS.filter((ia) => [...ias].includes(ia));

/** Os arquivos de uma pasta de skill (sem atalhos, sem .git e node_modules), para conferir e copiar. */
function arquivosDe(pasta: string): { relativo: string; dir: boolean }[] {
  const lista: { relativo: string; dir: boolean }[] = [];
  let bytes = 0;
  const andar = (rel: string) => {
    for (const nome of readdirSync(join(pasta, rel)).sort()) {
      if (nome === ".git" || nome === "node_modules") continue;
      const r = rel ? join(rel, nome) : nome;
      const st = lstatSync(join(pasta, r));
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        lista.push({ relativo: r, dir: true });
        andar(r);
      } else if (st.isFile()) {
        bytes += st.size;
        lista.push({ relativo: r, dir: false });
      }
      if (lista.length > LIMITES_DAS_SKILLS.arquivos || bytes > LIMITES_DAS_SKILLS.bytes) {
        throw new Error("Essa skill passa de 200 arquivos ou 5 MB: copie a pasta dela à mão.");
      }
    }
  };
  andar("");
  return lista;
}

export interface Skills {
  /** As skills de cada IA, na pasta pessoal. */
  globais(): Skill[];
  /** As skills que as IAs acham na pasta de um projeto. */
  doProjeto(pasta: string): Skill[];
  /** Copia uma skill global (pela pasta dela) para o projeto. */
  por(pasta: string, skill: string): Skill[];
  /** Apaga do projeto uma skill que o hub pôs (pelo nome da pasta). */
  tirar(pasta: string, dir: string): Skill[];
  /** Onde cada IA procura, para a página mostrar quando não há nenhuma. */
  lugares(): { ia: IaDaSkill; pastas: string[] }[];
}

export function criarSkills(op: { banco: Banco; permissoes: Permissoes; casa?: string | undefined }): Skills {
  const casa = real(op.casa ?? op.permissoes.casa);
  const chave = (pasta: string) => `skills:${chaveDaPasta(pasta)}`;
  const postas = (pasta: string) => op.banco.config<string[]>(chave(pasta)) ?? [];

  function globais(): Skill[] {
    const porPasta = new Map<string, Skill>();
    for (const l of LUGARES_GLOBAIS) {
      const raiz = join(casa, l.caminho);
      for (const s of skillsEm(raiz)) {
        const ja = porPasta.get(s.pasta);
        if (ja) {
          ja.ias = ordenarIas(new Set([...ja.ias, ...l.ias]));
          if (!ja.lugares.includes(comTil(casa, raiz))) ja.lugares.push(comTil(casa, raiz));
        } else porPasta.set(s.pasta, { nome: s.nome, descricao: s.descricao, pasta: s.pasta, lugares: [comTil(casa, raiz)], ias: [...l.ias] });
      }
    }
    return [...porPasta.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }

  function doProjeto(bruto: string): Skill[] {
    const pasta = pastaDeTrabalho(op.permissoes, bruto);
    const doHub = new Set(postas(pasta));
    // A mesma pasta em .claude/skills e .agents/skills é uma skill só, para mais IAs.
    const porDir = new Map<string, Skill>();
    for (const l of LUGARES_DO_PROJETO) {
      for (const s of skillsEm(join(pasta, l.caminho))) {
        const ja = porDir.get(s.dir);
        if (ja) {
          ja.ias = ordenarIas(new Set([...ja.ias, ...l.ias]));
          ja.lugares.push(l.caminho);
        } else porDir.set(s.dir, { nome: s.nome, descricao: s.descricao, pasta: s.pasta, dir: s.dir, lugares: [l.caminho], ias: [...l.ias], ...(doHub.has(s.dir) ? { do_hub: true } : {}) });
      }
    }
    return [...porDir.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }

  return {
    globais,
    doProjeto,

    por(bruto, skill) {
      const pasta = pastaDeTrabalho(op.permissoes, bruto);
      // Só uma das skills que a página mostrou: nunca uma pasta qualquer do computador.
      const origem = globais().find((s) => s.pasta === skill);
      if (!origem) throw new Error("Essa skill não está mais na pasta da IA. Atualize a lista.");
      const dir = basename(origem.pasta);
      if (!NOME_DE_PASTA.test(dir)) throw new Error(`A pasta da skill ("${dir}") tem um nome que nem todas as IAs aceitam. Renomeie para letras, números e "-".`);
      for (const d of DESTINOS) {
        if (existsSync(join(pasta, d, dir))) throw new Error(`Este projeto já tem uma skill na pasta ${d}/${dir}.`);
      }
      const arquivos = arquivosDe(origem.pasta);
      const feitos: string[] = [];
      try {
        for (const d of DESTINOS) {
          const destino = join(pasta, d, dir);
          const rascunho = `${destino}.equinox-${process.pid}-${Date.now()}`;
          mkdirSync(rascunho, { recursive: true });
          try {
            for (const a of arquivos) {
              if (a.dir) mkdirSync(join(rascunho, a.relativo), { recursive: true });
              else copyFileSync(join(origem.pasta, a.relativo), join(rascunho, a.relativo));
            }
            renameSync(rascunho, destino);
          } catch (erro) {
            rmSync(rascunho, { recursive: true, force: true });
            throw erro;
          }
          feitos.push(destino);
        }
      } catch (erro) {
        // Pela metade não serve: as IAs veriam a skill em um lugar só.
        for (const f of feitos) rmSync(f, { recursive: true, force: true });
        throw new Error(`Não deu para copiar a skill: ${erro instanceof Error ? erro.message : String(erro)}`);
      }
      op.banco.gravarConfig(chave(pasta), [...new Set([...postas(pasta), dir])]);
      return doProjeto(pasta);
    },

    tirar(bruto, dir) {
      const pasta = pastaDeTrabalho(op.permissoes, bruto);
      if (!NOME_DE_PASTA.test(dir) || !postas(pasta).includes(dir)) throw new Error("Essa skill não foi posta pelo EQUINOX: se quiser, apague a pasta dela à mão.");
      for (const d of DESTINOS) rmSync(join(pasta, d, dir), { recursive: true, force: true });
      const resto = postas(pasta).filter((x) => x !== dir);
      op.banco.gravarConfig(chave(pasta), resto.length ? resto : undefined);
      return doProjeto(pasta);
    },

    lugares: () =>
      ORDEM_DAS_IAS.map((ia) => ({
        ia,
        pastas: LUGARES_GLOBAIS.filter((l) => l.ias.includes(ia)).map((l) => comTil(casa, join(casa, l.caminho))),
      })),
  };
}
