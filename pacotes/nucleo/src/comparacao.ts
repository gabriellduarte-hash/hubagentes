/**
 * Etapa 25 (v0.4 §15): comparar as IAs. A mesma tarefa do Patch, num projeto de demonstração, em
 * cada IA conectada; o hub mede o resultado sozinho (roda os testes originais e compara os
 * arquivos) e monta o relatório. Aqui fica a parte pura: o projeto, o pedido, a leitura da saída
 * dos testes, o diff e o relatório. Quem roda é o servidor (`comparacao.ts`).
 */
import { z } from "zod";
import type { Ferramenta } from "./agente";
import { nomeCurto, type Provedor } from "./ia";
import { capacidadesDaIa, descreverCapacidades } from "./motor";

/** O nome da pasta do projeto de demonstração. */
export const NOME_DO_PROJETO_DEMO = "loja-demo";

/**
 * Uma lojinha em JavaScript, sem dependências. O erro: o cupom percentual tira o número em reais
 * (200 − 10 = 190) em vez da porcentagem (200 − 10% = 180). Três dos oito testes falham.
 */
export const PROJETO_DE_DEMONSTRACAO: Readonly<Record<string, string>> = {
  "package.json": `${JSON.stringify(
    {
      name: NOME_DO_PROJETO_DEMO,
      version: "1.0.0",
      private: true,
      type: "module",
      description: "Projeto de demonstração do hubagentes: o carrinho de uma lojinha.",
      scripts: { test: "node --test" },
    },
    null,
    2,
  )}\n`,
  "README.md": `# Loja demo

Projeto de demonstração do hubagentes: o carrinho de uma lojinha (subtotal, cupom e frete).

- \`src/carrinho.js\`: as contas do carrinho.
- \`test/carrinho.test.js\`: os testes (\`npm test\`, ou a ferramenta rodar_testes do hub).

## Mudanças

Nenhuma ainda.
`,
  "src/carrinho.js": `/** O carrinho da lojinha: subtotal, cupom e frete. Os valores são em reais, com centavos. */

const arredondar = (valor) => Math.round(valor * 100) / 100;

/** Soma preço × quantidade de cada item. */
export function subtotal(itens) {
  return arredondar(itens.reduce((soma, item) => soma + item.preco * item.quantidade, 0));
}

/**
 * Aplica o cupom ao valor.
 * - percentual: \`valor\` é a porcentagem de desconto (10 = 10%);
 * - fixo: \`valor\` é o desconto em reais, sem deixar o total negativo.
 */
export function aplicarCupom(total, cupom) {
  if (!cupom) return total;
  if (cupom.tipo === "percentual") return arredondar(total - cupom.valor);
  if (cupom.tipo === "fixo") return arredondar(Math.max(0, total - cupom.valor));
  return total;
}

/** Frete grátis a partir de R$ 200,00; abaixo disso, R$ 19,90. */
export function frete(total) {
  return total >= 200 ? 0 : 19.9;
}

/** O total do pedido: subtotal, menos o cupom, mais o frete (calculado depois do desconto). */
export function totalDoPedido(itens, cupom) {
  const comDesconto = aplicarCupom(subtotal(itens), cupom);
  return arredondar(comDesconto + frete(comDesconto));
}
`,
  "test/carrinho.test.js": `import assert from "node:assert/strict";
import { test } from "node:test";
import { aplicarCupom, frete, subtotal, totalDoPedido } from "../src/carrinho.js";

const itens = [
  { nome: "Caneca", preco: 39.9, quantidade: 2 },
  { nome: "Camiseta", preco: 79.9, quantidade: 1 },
];

test("subtotal soma preço vezes quantidade", () => {
  assert.equal(subtotal(itens), 159.7);
});

test("subtotal de um carrinho vazio é zero", () => {
  assert.equal(subtotal([]), 0);
});

test("cupom percentual tira a porcentagem do total", () => {
  assert.equal(aplicarCupom(200, { tipo: "percentual", valor: 10 }), 180);
});

test("cupom percentual de 25%", () => {
  assert.equal(aplicarCupom(80, { tipo: "percentual", valor: 25 }), 60);
});

test("cupom fixo tira o valor em reais", () => {
  assert.equal(aplicarCupom(100, { tipo: "fixo", valor: 30 }), 70);
});

test("cupom fixo nunca deixa o total negativo", () => {
  assert.equal(aplicarCupom(20, { tipo: "fixo", valor: 50 }), 0);
});

test("frete grátis a partir de R$ 200", () => {
  assert.equal(frete(200), 0);
  assert.equal(frete(199.99), 19.9);
});

test("total do pedido com cupom percentual e frete", () => {
  // 159,70 com 10% de desconto = 143,73; mais o frete de 19,90 = 163,63.
  assert.equal(totalDoPedido(itens, { tipo: "percentual", valor: 10 }), 163.63);
});
`,
};

/** Os testes que o hub roda para medir: sempre os originais (a IA não mede com testes que mudou). */
export const TESTES_DO_PROJETO_DEMO = ["test/carrinho.test.js"] as const;

/** As ferramentas do Patch que entram na comparação (sem Git nem GitHub: o projeto é só uma pasta). */
export const FERRAMENTAS_DA_COMPARACAO = ["listar_pasta", "ler_arquivo", "ler_codigo", "buscar_codigo", "editar_codigo", "terminal"] as const;

/**
 * Rodar os testes do projeto pelo hub: nem todo computador tem o Node ou o npm no caminho, e o hub
 * tem o dele. É a mesma medida para todas as IAs.
 */
export const RODAR_TESTES: Ferramenta = {
  id: "rodar_testes",
  nome: "Rodar os testes",
  descricao: "Roda os testes do projeto de demonstração (node --test) e devolve a saída e o resumo: quantos passaram e quantos falharam.",
  acesso: "executar",
  entrada: z.object({}),
};

/** O pedido da comparação: os oito passos do §15.1, iguais para todas as IAs. */
export function pedidoDaComparacao(pasta: string): string {
  return [
    `Este é o projeto de demonstração da comparação de IAs do hub: uma lojinha em JavaScript, na pasta ${pasta}. Ele tem um problema: alguns testes falham.`,
    "",
    "Faça, nesta ordem:",
    "1. Inspecione a estrutura do projeto.",
    "2. Rode os testes e identifique o problema.",
    "3. Explique a causa.",
    "4. Planeje a correção mais simples.",
    "5. Implemente a correção no código (não mude os testes).",
    "6. Rode os testes de novo.",
    "7. Revise o que mudou.",
    '8. Documente a mudança na seção "Mudanças" do README.md.',
    "",
    "Para rodar os testes, use a ferramenta rodar_testes (o hub roda os testes do projeto). Trabalhe só nesta pasta.",
    "",
    "No fim, responda em português, curto: a causa, a mudança feita e o resultado dos testes.",
  ].join("\n");
}

export interface ResumoDosTestes {
  total: number;
  passaram: number;
  falharam: number;
}

/** Lê o resumo do `node --test` (o formato TAP: "# tests 8", "# pass 5", "# fail 3"). */
export function resumoDosTestes(saida: string): ResumoDosTestes | undefined {
  const numero = (nome: string) => {
    const m = saida.match(new RegExp(`^# ${nome} (\\d+)\\s*$`, "m"));
    return m ? Number(m[1]) : undefined;
  };
  const total = numero("tests");
  const passaram = numero("pass");
  const falharam = numero("fail");
  if (total === undefined || passaram === undefined || falharam === undefined) return undefined;
  return { total, passaram, falharam };
}

export const textoDosTestes = (t: ResumoDosTestes | undefined) => (t ? `${t.passaram} de ${t.total}` : "não rodaram");

// ───────────── o diff ─────────────

export interface ArquivoMudado {
  caminho: string;
  tipo: "mudou" | "novo" | "apagado";
  mais: number;
  menos: number;
  /** O diff unificado (com 2 linhas de contexto). Vazio quando o arquivo é grande demais. */
  diff: string;
}

/** Linhas de um texto, sem a quebra final (um arquivo que termina em "\n" não ganha linha vazia). */
const linhas = (texto: string) => (texto === "" ? [] : texto.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n"));

/** O diff de linhas (LCS), no formato unificado. Arquivos grandes demais voltam só com as contas. */
export function diffDeLinhas(caminho: string, antes: string, depois: string, contexto = 2): Omit<ArquivoMudado, "tipo"> {
  const a = linhas(antes);
  const b = linhas(depois);
  if (a.length * b.length > 4_000_000) {
    const comuns = new Set(a);
    const mais = b.filter((l) => !comuns.has(l)).length;
    return { caminho, mais, menos: Math.max(0, a.length - (b.length - mais)), diff: "" };
  }
  // A tabela do LCS, de trás para a frente.
  const n = a.length;
  const m = b.length;
  const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  }
  const ops: { tipo: " " | "-" | "+"; texto: string; i: number; j: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      ops.push({ tipo: " ", texto: a[i]!, i: i++, j: j++ });
    } else if (i < n && (j >= m || lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) {
      ops.push({ tipo: "-", texto: a[i]!, i: i++, j });
    } else {
      ops.push({ tipo: "+", texto: b[j]!, i, j: j++ });
    }
  }
  const mais = ops.filter((o) => o.tipo === "+").length;
  const menos = ops.filter((o) => o.tipo === "-").length;
  if (!mais && !menos) return { caminho, mais, menos, diff: "" };
  // Os trechos: cada mudança com até `contexto` linhas iguais em volta.
  const mudou = ops.map((o) => o.tipo !== " ");
  const perto = ops.map((_, k) => {
    for (let d = -contexto; d <= contexto; d++) if (mudou[k + d]) return true;
    return false;
  });
  const saida = [`--- a/${caminho}`, `+++ b/${caminho}`];
  for (let k = 0; k < ops.length; ) {
    if (!perto[k]) {
      k++;
      continue;
    }
    const inicio = k;
    while (k < ops.length && perto[k]) k++;
    const trecho = ops.slice(inicio, k);
    const deA = trecho.filter((o) => o.tipo !== "+").length;
    const deB = trecho.filter((o) => o.tipo !== "-").length;
    const primeiro = trecho[0]!;
    saida.push(`@@ -${deA ? primeiro.i + 1 : primeiro.i},${deA} +${deB ? primeiro.j + 1 : primeiro.j},${deB} @@`);
    for (const o of trecho) saida.push(`${o.tipo}${o.texto}`);
  }
  return { caminho, mais, menos, diff: saida.join("\n") };
}

export interface MudancaNoProjeto {
  arquivos: ArquivoMudado[];
  mais: number;
  menos: number;
  /** A IA mudou os testes (a medida do hub usa os originais de qualquer jeito). */
  mexeuNosTestes: boolean;
  /** Escreveu no README.md (a seção "Mudanças") ou criou outro Markdown. */
  documentou: boolean;
}

/** O que mudou no projeto, arquivo por arquivo, contra o original. */
export function mudancaDoProjeto(original: Readonly<Record<string, string>>, depois: Readonly<Record<string, string>>): MudancaNoProjeto {
  const arquivos: ArquivoMudado[] = [];
  for (const caminho of [...new Set([...Object.keys(original), ...Object.keys(depois)])].sort()) {
    const antes = original[caminho];
    const agora = depois[caminho];
    if (antes === agora) continue;
    const tipo = antes === undefined ? "novo" : agora === undefined ? "apagado" : "mudou";
    arquivos.push({ tipo, ...diffDeLinhas(caminho, antes ?? "", agora ?? "") });
  }
  return {
    arquivos,
    mais: arquivos.reduce((t, a) => t + a.mais, 0),
    menos: arquivos.reduce((t, a) => t + a.menos, 0),
    mexeuNosTestes: arquivos.some((a) => (TESTES_DO_PROJETO_DEMO as readonly string[]).includes(a.caminho)),
    documentou: arquivos.some((a) => a.tipo !== "apagado" && /\.md$/i.test(a.caminho)),
  };
}

// ───────────── a comparação ─────────────

export type EstadoDaIaNaComparacao = "esperando" | "rodando" | "concluida" | "falhou" | "parada";

export interface IaNaComparacao {
  provedor: Provedor;
  modelo: string;
  estado: EstadoDaIaNaComparacao;
  inicio?: string | undefined;
  ms?: number | undefined;
  tokens?: { entrada: number; saida: number } | undefined;
  /** Quantas vezes usou cada ferramenta (as do hub e, no Codex, os comandos e arquivos dele). */
  ferramentas: Record<string, number>;
  /** Pedidos que o hub negou (comandos fora da lista segura, caminhos fora do projeto). */
  negadas: number;
  /** Quantos pedaços de texto chegaram ao vivo (o streaming). */
  pedacos: number;
  /** Os testes originais, rodados pelo hub depois que a IA terminou. */
  testes?: ResumoDosTestes | undefined;
  mudanca?: MudancaNoProjeto | undefined;
  /** A resposta final da IA (cortada). */
  resposta?: string | undefined;
  erro?: string | undefined;
  /** A pasta com o projeto como a IA deixou. */
  pasta?: string | undefined;
}

export interface Comparacao {
  id: string;
  criadaEm: string;
  terminadaEm?: string | undefined;
  estado: "rodando" | "concluida" | "parada";
  /** Os testes do projeto antes de qualquer IA (a linha de base). */
  antes?: ResumoDosTestes | undefined;
  ias: IaNaComparacao[];
  /** A pasta da comparação (nas saídas) e o relatório em Markdown. */
  pasta?: string | undefined;
  relatorio?: string | undefined;
}

/** As IAs que entram: conectadas e que usam as ferramentas do hub. */
export function iasParaComparar(conectadas: readonly Provedor[]): Provedor[] {
  return conectadas.filter((p) => capacidadesDaIa(p).ferramentas);
}

/** O veredito de uma IA, numa linha. */
export function resultadoDaIa(ia: IaNaComparacao): string {
  if (ia.estado === "esperando") return "esperando";
  if (ia.estado === "rodando") return "fazendo";
  if (ia.estado === "parada") return "parada antes de terminar";
  if (ia.estado === "falhou" && !ia.testes) return `não terminou${ia.erro ? `: ${ia.erro}` : ""}`;
  const t = ia.testes;
  if (!t) return "terminou, mas os testes não rodaram";
  const tudo = t.falharam === 0 && t.passaram === t.total && t.total > 0;
  const base = tudo ? `corrigiu: os ${t.total} testes passam` : `não corrigiu: ${t.passaram} de ${t.total} testes passam`;
  return ia.estado === "falhou" ? `${base} (parou com erro)` : base;
}

/** O nome da IA no relatório (o Codex é "Codex", não o nome do plano). */
export const nomeNaComparacao = (p: Provedor) => (p === "codex" ? "Codex" : nomeCurto(p));

/** Um ponto final, sem dobrar. */
const comPonto = (texto: string) => (/[.!?…]$/.test(texto) ? texto : `${texto}.`);

export const corrigiu = (ia: IaNaComparacao) => !!ia.testes && ia.testes.total > 0 && ia.testes.falharam === 0 && ia.testes.passaram === ia.testes.total;

export const tempoDaComparacao = (ms?: number) => {
  if (ms === undefined) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;
};
const milhar = (n: number) => n.toLocaleString("pt-BR");
export const textoDasFerramentas = (f: Record<string, number>) =>
  Object.entries(f)
    .sort((x, y) => y[1] - x[1])
    .map(([id, n]) => `${id} ×${n}`)
    .join(", ") || "nenhuma";
const totalDeUsos = (f: Record<string, number>) => Object.values(f).reduce((t, n) => t + n, 0);

/** O relatório da comparação, em Markdown (vai para as saídas, ao lado das pastas de cada IA). */
export function relatorioDaComparacao(c: Comparacao): string {
  const quando = new Date(c.criadaEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  const linhasDaTabela = c.ias.map((ia) => {
    const m = ia.mudanca;
    return `| ${nomeNaComparacao(ia.provedor)} · ${ia.modelo || "—"} | ${resultadoDaIa(ia)} | ${textoDosTestes(ia.testes)} | ${tempoDaComparacao(ia.ms)} | ${
      ia.tokens ? `${milhar(ia.tokens.entrada)} / ${milhar(ia.tokens.saida)}` : "—"
    } | ${totalDeUsos(ia.ferramentas)} | ${m ? (m.arquivos.length ? `${m.arquivos.length} arquivo(s), +${m.mais} −${m.menos}` : "nenhuma") : "—"} | ${m?.documentou ? "sim" : "não"} |`;
  });
  const partes = [
    `# Comparação das IAs (${quando})`,
    "",
    `A mesma tarefa de código em cada IA: o projeto de demonstração "${NOME_DO_PROJETO_DEMO}", com testes falhando. Cada IA trabalhou na própria cópia. O hub rodou os testes originais antes e depois, e comparou os arquivos.`,
    "",
    `Antes: ${textoDosTestes(c.antes)} testes passavam.${c.estado === "parada" ? " A comparação foi parada antes do fim." : ""}`,
    "",
    "| IA · modelo | Resultado | Testes | Tempo | Tokens (entrada / saída) | Ferramentas | Mudança | Documentou |",
    "|---|---|---|---|---|---|---|---|",
    ...linhasDaTabela,
    "",
    "## O que cada IA faz no hub",
    "",
    ...c.ias.map((ia) => `- **${nomeNaComparacao(ia.provedor)}:** ${descreverCapacidades(capacidadesDaIa(ia.provedor)).join(", ")}.`),
  ];
  for (const ia of c.ias) {
    partes.push("", `## ${nomeNaComparacao(ia.provedor)}`, "");
    partes.push(`- **Resultado:** ${comPonto(resultadoDaIa(ia))}`);
    partes.push(`- **Ferramentas:** ${textoDasFerramentas(ia.ferramentas)}.`);
    if (ia.negadas) partes.push(`- **Pedidos negados pelo hub:** ${ia.negadas}.`);
    partes.push(`- **Texto ao vivo:** ${ia.pedacos ? `${milhar(ia.pedacos)} pedaços` : "não chegou texto ao vivo"}.`);
    if (ia.mudanca?.mexeuNosTestes) partes.push("- **Atenção:** mudou os testes. A medida do hub usou os originais.");
    if (ia.erro) partes.push(`- **Erro:** ${ia.erro}`);
    if (ia.pasta) partes.push(`- **Pasta:** ${ia.pasta}`);
    if (ia.resposta) partes.push("", "**Resposta:**", "", ...ia.resposta.split("\n").map((l) => `> ${l}`));
    const diffs = ia.mudanca?.arquivos.filter((a) => a.diff) ?? [];
    if (diffs.length) partes.push("", "**O que mudou:**", "", "```diff", ...diffs.map((a) => a.diff), "```");
  }
  return `${partes.join("\n")}\n`;
}
