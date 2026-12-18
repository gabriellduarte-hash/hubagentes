/**
 * Etapa 45: quantas linhas entraram e saíram de um arquivo (o "+12 −3" da visão de terminal),
 * como num diff. Só conta; não monta o diff.
 *
 * A conta é a do algoritmo de Myers (a menor lista de linhas tiradas e postas). Arquivos muito
 * diferentes passam do limite de passos: aí a conta fica aproximada (tudo o que mudou no meio
 * conta como tirado e posto), o que ainda dá a ordem de grandeza.
 */

export interface LinhasMudadas {
  mais: number;
  menos: number;
}

/** As linhas de um texto (a quebra do fim não cria uma linha vazia). */
export function linhasDe(texto: string): string[] {
  if (!texto) return [];
  const linhas = texto.split(/\r?\n/);
  if (linhas.at(-1) === "") linhas.pop();
  return linhas;
}

/** Passos de diferença até onde a conta é exata (depois, aproximada). */
const PASSOS = 2000;

/** A menor quantidade de linhas tiradas + postas entre `a` e `b` (undefined: passou de `limite`). */
function distancia(a: readonly string[], b: readonly string[], limite: number): number | undefined {
  const n = a.length;
  const m = b.length;
  const maximo = Math.min(n + m, limite);
  const meio = maximo + 1;
  const v = new Int32Array(2 * maximo + 3);
  for (let d = 0; d <= maximo; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[meio + k - 1]! < v[meio + k + 1]!) ? v[meio + k + 1]! : v[meio + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[meio + k] = x;
      if (x >= n && y >= m) return d;
    }
  }
  return undefined;
}

/** Quantas linhas entraram (+) e saíram (−) de `antes` para `depois`. */
export function contarLinhas(antes: string, depois: string): LinhasMudadas {
  const a = linhasDe(antes);
  const b = linhasDe(depois);
  // O começo e o fim iguais saem antes da conta (o caso comum: uma mudança no meio).
  let inicio = 0;
  while (inicio < a.length && inicio < b.length && a[inicio] === b[inicio]) inicio++;
  let fimA = a.length;
  let fimB = b.length;
  while (fimA > inicio && fimB > inicio && a[fimA - 1] === b[fimB - 1]) {
    fimA--;
    fimB--;
  }
  const meioA = a.slice(inicio, fimA);
  const meioB = b.slice(inicio, fimB);
  if (!meioA.length || !meioB.length) return { mais: meioB.length, menos: meioA.length };
  const d = distancia(meioA, meioB, PASSOS);
  if (d === undefined) return { mais: meioB.length, menos: meioA.length };
  const comuns = (meioA.length + meioB.length - d) / 2;
  return { mais: meioB.length - comuns, menos: meioA.length - comuns };
}

/** As linhas de um diff unificado ("+", "-"), sem contar os cabeçalhos ("+++", "---", "@@"). */
export function linhasDoDiff(diff: string): LinhasMudadas {
  let mais = 0;
  let menos = 0;
  for (const linha of diff.split(/\r?\n/)) {
    if (linha.startsWith("+++") || linha.startsWith("---")) continue;
    if (linha.startsWith("+")) mais++;
    else if (linha.startsWith("-")) menos++;
  }
  return { mais, menos };
}

/** "+12 −3", "+40", "−7" (nada quando não mudou linha). */
export function textoDasLinhas(l: Partial<LinhasMudadas> | undefined): string {
  if (!l) return "";
  return [l.mais ? `+${l.mais}` : "", l.menos ? `−${l.menos}` : ""].filter(Boolean).join(" ");
}
