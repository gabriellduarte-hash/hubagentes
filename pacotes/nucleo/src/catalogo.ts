import type { Arquetipo } from "./esquema";
import { ErroHub } from "./erros";

/** Cargos disponíveis, indexados pelo id. Somente leitura de propósito. */
export type Catalogo = ReadonlyMap<string, Arquetipo>;

export function criarCatalogo(arquetipos: Iterable<Arquetipo>): Catalogo {
  const mapa = new Map<string, Arquetipo>();
  for (const a of arquetipos) {
    if (mapa.has(a.id)) throw new ErroHub(`Dois cargos usam o id "${a.id}".`);
    mapa.set(a.id, a);
  }
  return mapa;
}
