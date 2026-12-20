/**
 * D120: os projetos na tela. Um projeto é uma pasta: a de uma conversa (escolhida, ou criada com o nome do
 * trabalho) ou a que a pessoa abriu em "Novo projeto". O hub guarda o nome, as instruções e o contexto.
 */
import { chaveDaPasta, nomeDaPasta, type Projeto, type Sessao } from "@hubagentes/nucleo";

export interface ProjetoNaTela {
  pasta: string;
  nome: string;
  /** As conversas da pasta, da mais nova para a mais antiga. */
  conversas: Sessao[];
  /** A última mudança: numa conversa, ou no próprio projeto. */
  em: string;
  guardado?: Projeto | undefined;
}

const pastaDa = (s: Sessao) => s.pasta ?? s.pasta_do_hub;

/** Os projetos, do mexido há menos tempo para o mais antigo. */
export function projetosDe(sessoes: readonly Sessao[], guardados: readonly Projeto[] = []): ProjetoNaTela[] {
  const porPasta = new Map<string, ProjetoNaTela>();
  for (const g of guardados) porPasta.set(chaveDaPasta(g.pasta), { pasta: g.pasta, nome: g.nome ?? nomeDaPasta(g.pasta), conversas: [], em: g.atualizado_em, guardado: g });
  for (const s of [...sessoes].sort((a, b) => b.atualizada_em.localeCompare(a.atualizada_em))) {
    const usada = pastaDa(s);
    if (!usada) continue;
    const chave = chaveDaPasta(usada);
    const p = porPasta.get(chave) ?? { pasta: usada.replace(/[\\/]+$/, "") || usada, nome: nomeDaPasta(usada), conversas: [], em: "" };
    p.conversas.push(s);
    if (s.atualizada_em > p.em) p.em = s.atualizada_em;
    porPasta.set(chave, p);
  }
  return [...porPasta.values()].sort((a, b) => b.em.localeCompare(a.em));
}

/** O projeto de uma pasta, se ela for de algum. */
export const projetoDaPasta = (projetos: readonly ProjetoNaTela[], pasta: string) => projetos.find((p) => chaveDaPasta(p.pasta) === chaveDaPasta(pasta));

/** O nome que aparece para uma pasta: o que a pessoa deu, ou o da própria pasta. */
export const nomeDoProjeto = (guardados: readonly Projeto[], pasta: string) => guardados.find((g) => chaveDaPasta(g.pasta) === chaveDaPasta(pasta))?.nome ?? nomeDaPasta(pasta);
