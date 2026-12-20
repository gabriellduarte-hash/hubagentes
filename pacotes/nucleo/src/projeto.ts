/**
 * D120: o projeto. Continua sendo uma pasta do computador com as conversas dela; a pessoa pode dar um
 * nome, instruções que valem para todas e arquivos de consulta. Tudo isso vai junto com cada pedido,
 * seja qual for a IA.
 */
import type { AnexoDaConversa } from "./esquema";

/** Um arquivo de consulta do projeto, sem o texto (para a tela). */
export interface ArquivoDoProjeto {
  nome: string;
  tamanho?: number | undefined;
  aviso?: string | undefined;
}

export interface Projeto {
  /** A pasta de trabalho (absoluta): é ela que identifica o projeto. */
  pasta: string;
  /** O nome que a pessoa deu. Sem ele, vale o da pasta. */
  nome?: string | undefined;
  instrucoes?: string | undefined;
  contexto: ArquivoDoProjeto[];
  criado_em: string;
  atualizado_em: string;
}

/** O que uma conversa do projeto recebe dele. */
export interface ContextoDoProjeto {
  nome: string;
  instrucoes?: string | undefined;
  arquivos: readonly AnexoDaConversa[];
}

export const LIMITES_DO_PROJETO = {
  nome: 80,
  instrucoes: 8_000,
  arquivos: 20,
} as const;

/** "Vendas" para /home/ana/Vendas/ (o nome de um projeto sem nome próprio). */
export const nomeDaPasta = (caminho: string): string => caminho.split(/[\\/]/).filter(Boolean).at(-1) ?? caminho;

/** A mesma pasta escrita de jeitos diferentes: sem a barra do fim e, no Windows, sem diferença de barra nem de maiúscula. */
export function chaveDaPasta(caminho: string): string {
  const semFim = caminho.replace(/[\\/]+$/, "") || caminho;
  return /^(?:[a-z]:[\\/]|\\\\)/i.test(semFim) ? semFim.replace(/\//g, "\\").toLowerCase() : semFim;
}

/** As instruções do projeto, no fim das instruções da IA (na conversa e em cada etapa). */
export function instrucoesDoProjeto(p: { nome: string; instrucoes?: string | undefined } | undefined): string {
  if (!p?.instrucoes?.trim()) return "";
  return [`## As instruções do projeto "${p.nome}"`, "A pessoa escreveu isto para tudo o que é feito neste projeto. Siga, a não ser que o pedido diga outra coisa.", p.instrucoes.trim()].join("\n\n");
}
