import type { Arquetipo } from "./esquema";
import { ErroHub } from "./erros";
import type { RegistroDeSkills } from "./skills";

/**
 * Cargos disponíveis, indexados pelo id. Somente leitura de propósito. Desde a Etapa 11 traz
 * também as skills instaladas (pelo nome), que os cargos usam por padrão e a pessoa liga ou
 * desliga por agente.
 */
export type Catalogo = ReadonlyMap<string, Arquetipo> & { readonly skills?: RegistroDeSkills };

export function criarCatalogo(arquetipos: Iterable<Arquetipo>, skills?: RegistroDeSkills): Catalogo {
  const mapa = new Map<string, Arquetipo>();
  for (const a of arquetipos) {
    if (mapa.has(a.id)) throw new ErroHub(`Dois cargos usam o id "${a.id}".`);
    mapa.set(a.id, a);
  }
  return skills ? Object.assign(mapa, { skills }) : mapa;
}

/**
 * Etapa 12: troca o conteúdo de um catálogo pelo de outro, no mesmo objeto. Quem já guardou a
 * referência (o servidor, o MCP, o painel) passa a ver a equipe nova sem ser recriado.
 */
export function substituirCatalogo(alvo: Catalogo, novo: Catalogo): void {
  const mapa = alvo as Map<string, Arquetipo>;
  mapa.clear();
  for (const [id, cargo] of novo) mapa.set(id, cargo);
  (alvo as { skills?: RegistroDeSkills | undefined }).skills = novo.skills;
}
