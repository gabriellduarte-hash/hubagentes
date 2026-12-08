/**
 * Etapa 11: as skills (arquitetura v0.3 §6.15, §8.3). Uma skill diz COMO fazer uma classe de
 * atividade (pesquisar com fontes, conferir números…), no formato Agent Skills: um `SKILL.md` com
 * nome, descrição e o passo a passo, dentro de um pacote HPS do tipo `skill`.
 *
 * - O agente vê só o nome e a descrição de cada skill dele (nas instruções). Quando a etapa
 *   combina, ele carrega o texto com a ferramenta `usar_skill`.
 * - Cada cargo pede as skills dele no manifesto (`dependencies.skills`); a mesma skill serve a
 *   vários agentes. A pessoa liga uma skill a mais ou desliga uma do cargo, por agente.
 * - Cada capacidade continua com um dono só (D34); o que se compartilha é a skill.
 */
import { type CabecalhoDeSkill, type Manifesto, validarManifesto, validarPacoteDeSkill, validarSkillsDaEquipe } from "@hubagentes/contratos";
import { parse } from "yaml";
import type { Catalogo } from "./catalogo";
import type { Agente } from "./esquema";
import { ErroHub } from "./erros";

export interface Skill {
  /** O id do pacote: com.hubagentes.skill.pesquisa-com-fontes. */
  id: string;
  /** O nome da skill (o fim do id): é por ele que o agente pede. */
  nome: string;
  /** O nome do pacote, para a tela ("Pesquisa com fontes"). */
  titulo: string;
  /** O que a skill faz e quando usar (o que o agente vê antes de carregar). */
  descricao: string;
  versao: string;
  /** O passo a passo (o corpo do SKILL.md). */
  texto: string;
  /** Os outros arquivos do pacote (modelos, referências), pelo caminho relativo. */
  arquivos: Readonly<Record<string, string>>;
  nativa: boolean;
  /** Os cargos que usam a skill por padrão (pediram no manifesto). */
  cargos: readonly string[];
}

/** As skills instaladas, pelo nome. */
export type RegistroDeSkills = ReadonlyMap<string, Skill>;

export interface PacoteDeSkill {
  manifesto: Manifesto;
  cabecalho: CabecalhoDeSkill;
  texto: string;
  arquivos: Record<string, string>;
  nativo: boolean;
  avisos: string[];
}

/** Os arquivos de apoio que a skill leva: só texto, poucos e pequenos. */
const EXTENSOES_DE_APOIO = /\.(md|txt|csv|json|ya?ml)$/i;
const MAXIMO_DE_ARQUIVOS = 20;
const MAXIMO_POR_ARQUIVO = 100_000;

/** Separa o cabeçalho YAML (entre as linhas `---`) do texto do SKILL.md. */
export function separarCabecalho(conteudo: string, onde = "SKILL.md"): { cabecalho: unknown; texto: string } {
  const normal = conteudo.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (!normal.startsWith("---\n")) throw new ErroHub(`${onde}: o arquivo precisa começar com o cabeçalho (uma linha ---, o nome e a descrição, e outra linha ---)`);
  const fim = normal.indexOf("\n---", 3);
  const depois = fim < 0 ? -1 : normal.indexOf("\n", fim + 1);
  if (fim < 0 || (depois >= 0 && normal.slice(fim + 4, depois).trim() !== "")) throw new ErroHub(`${onde}: falta a linha --- que fecha o cabeçalho`);
  let cabecalho: unknown;
  try {
    cabecalho = parse(normal.slice(4, fim + 1));
  } catch (erro) {
    throw new ErroHub(`${onde}: o cabeçalho não é um YAML válido`, [erro instanceof Error ? erro.message : String(erro)]);
  }
  return { cabecalho, texto: depois < 0 ? "" : normal.slice(depois + 1) };
}

/**
 * Valida e lê um pacote de skill (o manifesto, o SKILL.md e os arquivos de apoio que `listar`
 * mostrar). Lança ErroHub com cada problema numa linha.
 */
export function analisarPacoteDeSkill(
  arquivos: { ler(caminho: string): string | undefined; listar?(): readonly string[] },
  origem: string,
  opcoes: { nativo: boolean },
): PacoteDeSkill {
  const textoManifesto = arquivos.ler("manifest.json");
  if (textoManifesto === undefined) throw new ErroHub(`${origem}: falta o manifest.json`);
  let manifesto: unknown;
  try {
    manifesto = JSON.parse(textoManifesto);
  } catch (erro) {
    throw new ErroHub(`${origem}: o manifest.json não é um JSON válido`, [erro instanceof Error ? erro.message : String(erro)]);
  }
  const existe = (caminho: string) => arquivos.ler(caminho) !== undefined;
  const m = validarManifesto(manifesto, { ...opcoes, existe });
  if (!m.ok || !m.valor) throw new ErroHub(`${origem}: pacote inválido`, m.problemas);
  if (m.valor.type !== "skill") throw new ErroHub(`${origem}: pacote inválido`, [`manifest.json › type: esperado "skill", veio "${m.valor.type}"`]);
  const caminho = m.valor.entrypoint.skill!;
  const { cabecalho, texto } = separarCabecalho(arquivos.ler(caminho) ?? "", `${origem}/${caminho}`);
  const r = validarPacoteDeSkill(manifesto, cabecalho, texto, { ...opcoes, existe });
  if (!r.ok || !r.valor) throw new ErroHub(`${origem}: pacote inválido`, r.problemas);

  const apoio: Record<string, string> = {};
  const avisos = [...r.avisos];
  const fora = new Set(["manifest.json", caminho, ...(m.valor.readme ? [m.valor.readme] : [])]);
  const candidatos = (arquivos.listar?.() ?? []).filter((c) => !fora.has(c) && EXTENSOES_DE_APOIO.test(c)).sort();
  for (const c of candidatos.slice(0, MAXIMO_DE_ARQUIVOS)) {
    const conteudo = arquivos.ler(c);
    if (conteudo === undefined) continue;
    if (conteudo.length > MAXIMO_POR_ARQUIVO) avisos.push(`${c}: tem mais de ${MAXIMO_POR_ARQUIVO} caracteres e ficou de fora`);
    else apoio[c] = conteudo;
  }
  if (candidatos.length > MAXIMO_DE_ARQUIVOS) avisos.push(`a skill tem mais de ${MAXIMO_DE_ARQUIVOS} arquivos de apoio; ficaram os ${MAXIMO_DE_ARQUIVOS} primeiros`);
  return { manifesto: r.valor.manifesto, cabecalho: r.valor.cabecalho, texto: r.valor.texto, arquivos: apoio, nativo: opcoes.nativo, avisos };
}

/**
 * As skills instaladas, conferidas contra quem pede: os cargos (pelo manifesto de cada agente) e
 * as próprias skills. Cada skill sabe quais cargos a usam por padrão.
 */
export function montarRegistroDeSkills(
  pacotes: readonly PacoteDeSkill[],
  agentes: readonly { cargo: string; pacote: string; skills: Readonly<Record<string, string>> }[],
): RegistroDeSkills {
  const lista = pacotes.map((p) => ({ id: p.manifesto.id, nome: p.cabecalho.name, versao: p.manifesto.version }));
  const r = validarSkillsDaEquipe(
    [...agentes.map((a) => ({ pacote: a.pacote, skills: a.skills })), ...pacotes.map((p) => ({ pacote: p.manifesto.id, skills: p.manifesto.dependencies.skills }))],
    lista,
  );
  if (!r.ok) throw new ErroHub("As skills da equipe têm problemas", r.problemas);
  const registro = new Map<string, Skill>();
  for (const p of pacotes) {
    registro.set(p.cabecalho.name, {
      id: p.manifesto.id,
      nome: p.cabecalho.name,
      titulo: p.manifesto.name,
      descricao: p.cabecalho.description,
      versao: p.manifesto.version,
      texto: p.texto,
      arquivos: p.arquivos,
      nativa: p.nativo,
      cargos: agentes.filter((a) => p.manifesto.id in a.skills).map((a) => a.cargo),
    });
  }
  return registro;
}

/** O que a pessoa mudou nas skills de um agente (só o que difere do cargo). */
export type AjusteDeSkills = NonNullable<Agente["skills"]>;

/**
 * As skills de um agente: as do cargo, menos as que a pessoa desligou, mais as que ela ligou.
 * Em ordem de nome. Skills que não estão mais instaladas ficam de fora, sem erro.
 */
export function skillsDoAgente(catalogo: Catalogo, agente: Pick<Agente, "arquetipo" | "skills">): Skill[] {
  const registro = catalogo.skills;
  if (!registro) return [];
  const fora = new Set(agente.skills?.fora ?? []);
  const extras = new Set(agente.skills?.extras ?? []);
  return [...registro.values()].filter((s) => (s.cargos.includes(agente.arquetipo) && !fora.has(s.nome)) || extras.has(s.nome)).sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Liga ou desliga uma skill num agente, guardando só a diferença para o cargo. */
export function ajustarSkill(catalogo: Catalogo, agente: Pick<Agente, "arquetipo" | "skills">, nome: string, ligada: boolean): AjusteDeSkills | undefined {
  const doCargo = catalogo.skills?.get(nome)?.cargos.includes(agente.arquetipo) ?? false;
  const fora = new Set(agente.skills?.fora ?? []);
  const extras = new Set(agente.skills?.extras ?? []);
  fora.delete(nome);
  extras.delete(nome);
  if (doCargo && !ligada) fora.add(nome);
  if (!doCargo && ligada) extras.add(nome);
  const ajuste: AjusteDeSkills = {
    ...(fora.size ? { fora: [...fora].sort() } : {}),
    ...(extras.size ? { extras: [...extras].sort() } : {}),
  };
  return Object.keys(ajuste).length ? ajuste : undefined;
}

/**
 * O que a ferramenta `usar_skill` devolve: o passo a passo, ou um arquivo de apoio. No fim, os
 * arquivos de apoio que existem, para o agente pedir.
 */
export function textoDaSkill(skill: Skill, arquivo?: string): string {
  const apoio = Object.keys(skill.arquivos);
  const lista = apoio.length ? `\n\n---\nArquivos desta skill: ${apoio.join(", ")}. Para ler um, chame usar_skill com o nome da skill e o arquivo.` : "";
  if (!arquivo?.trim()) return `# Skill: ${skill.nome}\n\n${skill.texto}${lista}`;
  const conteudo = skill.arquivos[arquivo.trim()];
  if (conteudo === undefined) {
    return `A skill ${skill.nome} não tem o arquivo "${arquivo}".${apoio.length ? ` Os arquivos dela: ${apoio.join(", ")}.` : " Ela não tem arquivos de apoio."}`;
  }
  return `# Skill: ${skill.nome} · ${arquivo.trim()}\n\n${conteudo}`;
}

/** As linhas da seção "Suas skills" das instruções: o nome e quando usar. */
export function linhasDasSkills(skills: readonly Skill[]): string[] {
  if (!skills.length) return [];
  return [
    "Skills são passo a passos prontos da equipe. Quando a etapa combinar com uma delas, chame a ferramenta usar_skill com o nome antes de começar e siga o que ela disser.",
    "",
    ...skills.map((s) => `- ${s.nome}: ${s.descricao}`),
  ];
}
