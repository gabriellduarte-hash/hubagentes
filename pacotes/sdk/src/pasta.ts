/**
 * Etapa 14: ler e conferir pacotes numa pasta, sem tocar nos dados de nenhum hub. É o que o
 * `hubagentes validar` usa (antes ficava no cli.ts) e o primeiro passo do simulador.
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { temCodigo, validarEquipe } from "@hubagentes/contratos";
import { analisarPacoteDeCodigo, ErroHub, montarRegistroDeSkills, type PacoteDeAgente, type PacoteDeCodigo, type PacoteDeSkill, type RegistroDeSkills } from "@hubagentes/nucleo";
import {
  arquivosDaPasta,
  lerPacoteDeAgente,
  lerPacoteDeSkill,
  lerPacotesDeAgente,
  lerPacotesDeSkill,
  PASTA_AGENTES_NATIVOS,
  PASTA_SKILLS_NATIVAS,
} from "@hubagentes/nucleo/node";

export type PacoteLido = PacoteDeAgente | PacoteDeSkill | PacoteDeCodigo;

/** O tipo do pacote numa pasta, pelo manifesto (sem validar: quem valida é o leitor do tipo). */
export function tipoDoPacote(pasta: string): string | undefined {
  try {
    const dados = JSON.parse(readFileSync(join(pasta, "manifest.json"), "utf8")) as { type?: unknown };
    return typeof dados.type === "string" ? dados.type : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Lê e valida o pacote de uma pasta pelo tipo (agente, skill, tool ou integração). Lança ErroHub
 * com cada problema numa linha.
 */
export function lerPacoteDaPasta(pasta: string): PacoteLido {
  const tipo = tipoDoPacote(pasta);
  if (tipo === "skill") return lerPacoteDeSkill(pasta, { nativo: false });
  if (tipo && temCodigo(tipo)) return analisarPacoteDeCodigo(arquivosDaPasta(resolve(pasta)), pasta, { nativo: false });
  return lerPacoteDeAgente(pasta, { nativo: false });
}

export const ehCodigo = (p: PacoteLido): p is PacoteDeCodigo => "definicao" in p;
export const ehSkill = (p: PacoteLido): p is PacoteDeSkill => "cabecalho" in p;
export const ehAgente = (p: PacoteLido): p is PacoteDeAgente => "agente" in p;

/** Uma linha do relatório: ok ou erro, com os detalhes embaixo. */
export interface Linha {
  ok: boolean;
  texto: string;
  detalhes?: readonly string[];
}

const detalhesDe = (erro: unknown) => (erro instanceof ErroHub ? erro.detalhes : [erro instanceof Error ? erro.message : String(erro)]);

export interface Validacao {
  ok: boolean;
  linhas: Linha[];
  /** Os pacotes das pastas que passaram. */
  pacotes: PacoteLido[];
  /** As receitas nativas (D82: os agentes de antes) e as skills (o catálogo que o hub montaria). */
  agentes: PacoteDeAgente[];
  skills: PacoteDeSkill[];
  registro?: RegistroDeSkills;
}

/**
 * Confere pacotes como o hub confere ao instalar: cada pasta pelo tipo, as receitas nativas
 * (papel, nome e capacidades únicos, D34) e as skills que cada receita pede (Etapa 11). Sem
 * pastas, confere os nativos. Um pacote de agente de fora não passa (D82).
 */
export async function validarPastas(pastas: readonly string[]): Promise<Validacao> {
  const linhas: Linha[] = [];
  const erro = (texto: string, e: unknown) => linhas.push({ ok: false, texto, detalhes: detalhesDe(e) });
  const agentes: PacoteDeAgente[] = [];
  const skills: PacoteDeSkill[] = [];
  const pacotes: PacoteLido[] = [];
  try {
    agentes.push(...(await lerPacotesDeAgente(PASTA_AGENTES_NATIVOS, { nativo: true })));
  } catch (e) {
    erro("agentes nativos", e);
  }
  try {
    skills.push(...(await lerPacotesDeSkill(PASTA_SKILLS_NATIVAS, { nativo: true })));
  } catch (e) {
    erro("skills nativas", e);
  }
  if (!pastas.length) for (const p of [...agentes, ...skills]) linhas.push({ ok: true, texto: `${p.manifesto.id} ${p.manifesto.version} (nativo)` });
  for (const pasta of pastas) {
    // D82: o hub não tem mais agentes; um pacote de agente de fora não se instala.
    if (tipoDoPacote(pasta) === "agent") {
      linhas.push({
        ok: false,
        texto: `${pasta}: pacotes de agente não se instalam mais, porque o HUD de Criação não tem agentes`,
        detalhes: ["cada tarefa é dividida em partes, e cada parte vai com a IA que mais combina", "transforme o que o agente sabia numa skill (um passo a passo) ou numa ferramenta"],
      });
      continue;
    }
    try {
      const p = lerPacoteDaPasta(pasta);
      pacotes.push(p);
      if (ehSkill(p)) skills.push(p);
      else if (ehAgente(p)) agentes.push(p);
      const codigo = ehCodigo(p) ? p.definicao : undefined;
      linhas.push({
        ok: true,
        texto: `${p.manifesto.id} ${p.manifesto.version}${codigo ? `: ${codigo.ferramentas.length} ferramenta(s), ${codigo.rede.length ? `rede para ${codigo.rede.join(", ")}` : "sem rede"}` : ""}`,
        detalhes: p.avisos.map((a) => `aviso: ${a}`),
      });
    } catch (e) {
      erro(pasta, e);
    }
  }
  const equipe = validarEquipe(agentes.map((p) => ({ pacote: p.manifesto.id, nativo: p.nativo, agente: p.agente })));
  if (equipe.ok) linhas.push({ ok: true, texto: `receitas: ${agentes.length}, cada uma com papel, nome e capacidades próprios` });
  else linhas.push({ ok: false, texto: "receitas", detalhes: equipe.problemas });
  let registro: RegistroDeSkills | undefined;
  try {
    registro = montarRegistroDeSkills(
      skills,
      agentes.map((p) => ({ cargo: p.agente.id, pacote: p.manifesto.id, skills: p.manifesto.dependencies.skills })),
    );
    const compartilhadas = [...registro.values()].filter((s) => s.cargos.length > 1).length;
    linhas.push({ ok: true, texto: `skills: ${registro.size}, ${compartilhadas} usadas por mais de uma receita; cada skill pedida está instalada` });
  } catch (e) {
    erro("skills", e);
  }
  return { ok: linhas.every((l) => l.ok), linhas, pacotes, agentes, skills, registro: equipe.ok ? registro : undefined };
}
