/**
 * D82: as receitas. Não há mais agentes nem equipe: cada parte de uma tarefa segue uma receita
 * interna, que é o texto de um antigo cargo (missão, o que sabe fazer, o que entrega, limites,
 * checklist, ferramentas e skills). A pessoa não escolhe nem vê a receita: quem escolhe é o
 * planejador, pelo tipo de trabalho da parte.
 */
import type { Arquetipo, NoParte } from "./esquema";

/**
 * Cargos de antes da equipe nova (D22) e para onde cada um foi. Servem para migrar dados antigos:
 * a receita de um bloco antigo é o cargo de hoje.
 */
export const CARGOS_ANTIGOS: Readonly<Record<string, string>> = {
  "assistente-executivo": "assistente-geral",
  "atendimento-cliente": "assistente-geral",
  "redator-marketing": "criador-conteudo",
  "analista-financeiro": "analista-dados",
  "analista-rh": "estrategista",
  "gerente-projetos": "estrategista",
  "analista-pesquisa": "pesquisador",
};

/** A receita de hoje para um id de cargo (de antes ou de agora). */
export const cargoAtual = (id: string): string => CARGOS_ANTIGOS[id] ?? id;

/**
 * O nome do tipo de trabalho para a tela ("Dados e planilhas"), no lugar do nome da receita
 * ("Analista de Dados"), que soa como uma pessoa. Receita de fora (sem nome aqui): o nome dela.
 */
export const NOMES_DOS_TRABALHOS: Readonly<Record<string, string>> = {
  "assistente-geral": "Geral",
  pesquisador: "Pesquisa",
  "analista-dados": "Dados e planilhas",
  desenvolvedor: "Código",
  "criador-conteudo": "Conteúdo",
  estrategista: "Planejamento",
  "revisor-qualidade": "Revisão",
  "investigador-tecnico": "Diagnóstico técnico",
};

/** O nome do tipo de trabalho na tela; uma receita de fora da lista (de um pacote) usa o nome dela. */
export const nomeDoTrabalho = (receita: string | undefined, nomeDaReceita?: string | undefined): string =>
  receita?.trim() ? (NOMES_DOS_TRABALHOS[cargoAtual(receita)] ?? (nomeDaReceita?.trim() || receita)) : "Geral";

/** O que a parte faz: as instruções dela ou, sem elas, o trabalho de sempre da receita. */
export function instrucoesDaParte(no: Pick<NoParte, "instrucoes">, receita: Pick<Arquetipo, "tarefa_padrao"> | undefined): string {
  return no.instrucoes.trim() || receita?.tarefa_padrao || "";
}

/** Uma linha para a tela: o título da parte, a primeira frase das instruções, ou o tipo de trabalho. */
export function tituloDaParte(no: Pick<NoParte, "titulo" | "instrucoes" | "receita">, receita?: Pick<Arquetipo, "nome"> | undefined): string {
  if (no.titulo?.trim()) return no.titulo.trim();
  const primeira = no.instrucoes.trim().split(/\n|(?<=[.!?])\s/)[0]?.trim() ?? "";
  if (primeira) return primeira.length > 80 ? `${primeira.slice(0, 77).trimEnd()}…` : primeira.replace(/[.:]$/, "");
  return nomeDoTrabalho(no.receita, receita?.nome);
}
