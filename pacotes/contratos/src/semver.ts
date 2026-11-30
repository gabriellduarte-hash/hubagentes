/**
 * Versões semânticas (1.2.3, 1.0.0-beta.1) e faixas (">=1.0.0 <2.0.0", "^1.0.0", "~1.2.0").
 * Sem dependência de fora: só o que o HPS precisa. Versões sempre completas (x.y.z).
 *
 * Faixa: grupos separados por "||"; dentro do grupo, comparadores separados por espaço, todos
 * valendo. Comparadores: "*", "1.2.3" ou "=1.2.3", ">", ">=", "<", "<=", "^" e "~".
 */
export interface Versao {
  maior: number;
  menor: number;
  correcao: number;
  pre: (string | number)[];
}

const PADRAO = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function lerVersao(texto: string): Versao | undefined {
  const m = PADRAO.exec(texto.trim());
  if (!m) return undefined;
  return {
    maior: Number(m[1]),
    menor: Number(m[2]),
    correcao: Number(m[3]),
    pre: m[4] ? m[4].split(".").map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : [],
  };
}

export const versaoValida = (texto: string) => lerVersao(texto) !== undefined;

/** Negativo se a < b, zero se iguais, positivo se a > b (regras do Semantic Versioning). */
export function comparar(a: Versao, b: Versao): number {
  for (const k of ["maior", "menor", "correcao"] as const) if (a[k] !== b[k]) return a[k] - b[k];
  if (!a.pre.length || !b.pre.length) return (a.pre.length ? -1 : 0) + (b.pre.length ? 1 : 0);
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i];
    const y = b.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    if (typeof x === "number") return -1;
    if (typeof y === "number") return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

type Comparador = (v: Versao) => boolean;

function lerComparador(texto: string): Comparador[] | undefined {
  if (texto === "*") return [() => true];
  const m = /^(\^|~|>=|<=|>|<|=)?(.+)$/.exec(texto);
  const v = m ? lerVersao(m[2]!) : undefined;
  if (!m || !v) return undefined;
  const c = (x: Versao) => comparar(x, v);
  switch (m[1]) {
    case ">=":
      return [(x) => c(x) >= 0];
    case ">":
      return [(x) => c(x) > 0];
    case "<=":
      return [(x) => c(x) <= 0];
    case "<":
      return [(x) => c(x) < 0];
    case "^": {
      const teto: Versao =
        v.maior > 0
          ? { maior: v.maior + 1, menor: 0, correcao: 0, pre: [] }
          : v.menor > 0
            ? { maior: 0, menor: v.menor + 1, correcao: 0, pre: [] }
            : { maior: 0, menor: 0, correcao: v.correcao + 1, pre: [] };
      return [(x) => c(x) >= 0, (x) => comparar(x, teto) < 0];
    }
    case "~": {
      const teto: Versao = { maior: v.maior, menor: v.menor + 1, correcao: 0, pre: [] };
      return [(x) => c(x) >= 0, (x) => comparar(x, teto) < 0];
    }
    default:
      return [(x) => c(x) === 0];
  }
}

function lerFaixa(faixa: string): Comparador[][] | undefined {
  const grupos = faixa.split("||").map((g) => g.trim());
  const lidos: Comparador[][] = [];
  for (const g of grupos) {
    if (!g) return undefined;
    const partes = g.split(/\s+/).map(lerComparador);
    if (partes.some((p) => !p)) return undefined;
    lidos.push((partes as Comparador[][]).flat());
  }
  return lidos;
}

export const faixaValida = (faixa: string) => lerFaixa(faixa) !== undefined;

/** A versão está dentro da faixa? Faixa ou versão inválida: não. */
export function satisfaz(versao: string, faixa: string): boolean {
  const v = lerVersao(versao);
  const grupos = lerFaixa(faixa);
  if (!v || !grupos) return false;
  return grupos.some((g) => g.every((c) => c(v)));
}
