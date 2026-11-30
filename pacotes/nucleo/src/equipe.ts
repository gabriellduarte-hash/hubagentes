/**
 * Equipe fixa: cada cargo é um personagem com nome próprio (Nix, Patch, Byte...) e existe
 * um agente por cargo. O agente guarda só os ajustes da empresa (respostas, tom, regras);
 * o nome vem do cargo e não muda.
 *
 * Numa tarefa, o personagem faz o trabalho de sempre (tarefa_padrao do cargo) ou recebe
 * uma instrução específica escrita no bloco. Não há dois Nix: quem precisa de outra
 * atividade dá ao mesmo Nix outra instrução.
 */
import type { Catalogo } from "./catalogo";
import type { Agente, Arquetipo, Fluxo, Regra } from "./esquema";

/** "Nix" → "nix". */
function paraId(nome: string): string {
  const base = nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "agente";
}

/**
 * Cargos de antes da equipe nova (D22) e para onde cada um foi. Os ids internos dos agentes
 * não mudam: o registro que era do revisor continua sendo do revisor (agora o Hex), e o
 * histórico das conversas continua certo.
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

/** O cargo de hoje para um id de cargo (de antes ou de agora). */
export const cargoAtual = (id: string): string => CARGOS_ANTIGOS[id] ?? id;

/**
 * Tarefas de pedidos diretos ("Pedidos para Dot") de cargos que mudaram de personagem ganham
 * o modelo e o nome novos. As outras ficam como estão.
 */
export function tarefaNaEquipeNova<T extends { nome: string; modelo?: string | undefined }>(tarefa: T, catalogo: Catalogo): T {
  const m = /^pedidos-(.+)$/.exec(tarefa.modelo ?? "");
  const cargo = m ? catalogo.get(cargoAtual(m[1]!)) : undefined;
  if (!cargo) return tarefa;
  const modelo = `pedidos-${cargo.id}`;
  const nome = /^Pedidos para /.test(tarefa.nome) ? `Pedidos para ${cargo.personagem.nome}` : tarefa.nome;
  return modelo === tarefa.modelo && nome === tarefa.nome ? tarefa : { ...tarefa, modelo, nome };
}

/** Agente novo de um cargo, sem ajustes. O id é o nome do personagem ("nix"), ou "nix-2" se já existir. */
export function novoAgenteDoCargo(arquetipo: Arquetipo, idsOcupados: Iterable<string> = []): Agente {
  const usados = new Set(idsOcupados);
  const base = paraId(arquetipo.personagem.nome);
  let id = base;
  for (let n = 2; usados.has(id); n++) id = `${base}-${n}`;
  return { id, arquetipo: arquetipo.id, nome: arquetipo.personagem.nome, tom: {}, respostas: {}, regras: [] };
}

/** O agente da equipe para o cargo: o que já existe ou um novo (sem ajustes, ainda fora da lista). */
export function agenteDoCargo(agentes: readonly Agente[], arquetipo: Arquetipo): { agente: Agente; novo: boolean } {
  const existente = agentes.find((a) => a.arquetipo === arquetipo.id);
  if (existente) return { agente: existente, novo: false };
  return { agente: novoAgenteDoCargo(arquetipo, agentes.map((a) => a.id)), novo: true };
}

export interface EquipeFixada {
  agentes: Agente[];
  /** id do agente repetido → id do agente que ficou no lugar dele. */
  troca: Record<string, string>;
  /** false quando a equipe já estava fixa (nada a gravar). */
  mudou: boolean;
}

const mesmaRegra = (a: Regra, b: Regra) => a.tipo === b.tipo && a.texto.trim().toLowerCase() === b.texto.trim().toLowerCase();

/** Junta o repetido no que fica: o que fica vence; os vazios dele vêm do repetido. */
function juntar(fica: Agente, repetido: Agente): Agente {
  const respostas = { ...fica.respostas };
  for (const [id, resposta] of Object.entries(repetido.respostas)) {
    if (!respostas[id]?.trim() && resposta.trim()) respostas[id] = resposta;
  }
  const regras = [...fica.regras];
  for (const r of repetido.regras) if (!regras.some((x) => mesmaRegra(x, r))) regras.push(r);
  const tom = {
    ...(repetido.tom.formalidade || fica.tom.formalidade
      ? { formalidade: fica.tom.formalidade ?? repetido.tom.formalidade }
      : {}),
    ...(repetido.tom.observacao || fica.tom.observacao
      ? { observacao: fica.tom.observacao ?? repetido.tom.observacao }
      : {}),
  };
  return { ...fica, tom, respostas, regras };
}

/**
 * Um agente por cargo, com o nome do personagem. Agentes repetidos do mesmo cargo (de antes
 * da equipe fixa ou de importações) viram um só, o primeiro da lista:
 *   - respostas: vale a do primeiro; o que ele deixou em branco vem dos outros;
 *   - tom: o do primeiro, completado pelos outros;
 *   - regras: todas, sem repetir.
 * `troca` diz para onde cada repetido foi, para corrigir os blocos que apontavam para ele.
 * Agentes de cargos fora do catálogo ficam como estão.
 */
export function fixarEquipe(agentes: readonly Agente[], catalogo: Catalogo): EquipeFixada {
  const resultado: Agente[] = [];
  const troca: Record<string, string> = {};
  let mudou = false;
  for (const original of agentes) {
    // Cargo de antes da equipe nova (D22): vai para o cargo de hoje.
    const agente = CARGOS_ANTIGOS[original.arquetipo] ? { ...original, arquetipo: cargoAtual(original.arquetipo) } : original;
    if (agente !== original) mudou = true;
    const cargo = catalogo.get(agente.arquetipo);
    if (!cargo) {
      resultado.push(agente);
      continue;
    }
    const i = resultado.findIndex((a) => a.arquetipo === agente.arquetipo);
    if (i >= 0) {
      resultado[i] = juntar(resultado[i]!, agente);
      troca[agente.id] = resultado[i]!.id;
      mudou = true;
      continue;
    }
    if (agente.nome !== cargo.personagem.nome) mudou = true;
    resultado.push(agente.nome === cargo.personagem.nome ? agente : { ...agente, nome: cargo.personagem.nome });
  }
  return { agentes: resultado, troca, mudou };
}

/** Aponta os blocos de agente para quem ficou na equipe. Devolve o mesmo fluxo se nada mudar. */
export function trocarAgentes(fluxo: Fluxo, troca: Readonly<Record<string, string>>): Fluxo {
  if (!fluxo.nos.some((n) => n.tipo === "agente" && troca[n.agente_id])) return fluxo;
  return {
    ...fluxo,
    nos: fluxo.nos.map((n) => (n.tipo === "agente" && troca[n.agente_id] ? { ...n, agente_id: troca[n.agente_id]! } : n)),
  };
}

/** O que o agente faz neste bloco: a instrução específica ou, sem ela, o trabalho de sempre do cargo. */
export function tarefaDoBloco(no: { tarefa?: string | undefined }, arquetipo: Arquetipo | undefined): string {
  return no.tarefa?.trim() || arquetipo?.tarefa_padrao || "";
}
