/**
 * Contexto sob medida (Etapa 17, D54, D58): o "Context Manager". O que cada etapa recebe sai de
 * um pacote em camadas, igual para qualquer IA (Claude Code, Codex, API, Ollama):
 *
 *   1. as instruções do agente (cargo, empresa, regras, limites);
 *   2. o projeto (a nota da pasta de conhecimento);
 *   3. o material e as entregas de que a etapa depende;
 *   4. os trechos que a busca achou no histórico do projeto;
 *   5. o checkpoint, quando a etapa retoma.
 *
 * Cada IA tem um tamanho de contexto (a janela). Se o pacote não cabe, o hub corta, de propósito
 * e na ordem certa, em vez de deixar a IA cortar sozinha (o Ollama, por exemplo, joga fora o
 * começo, onde ficam as instruções):
 *
 *   - primeiro some a busca;
 *   - depois encolhem os documentos de referência do caderno e a nota do projeto;
 *   - por último encolhem o material e as entregas anteriores (os maiores primeiro).
 *
 * As instruções, as regras, o pedido em si e o checkpoint nunca são cortados. Cada corte deixa
 * uma marca no texto, e o uso fica registrado (o Desempenho mostra).
 */
import type { TextoMontado } from "./montador";

export type CamadaDeContexto = "instrucoes" | "projeto" | "material" | "busca" | "retomada";

/** Um pedaço do pacote. `corte`: 0 nunca corta; 1 some inteiro primeiro; 2 encolhe antes do 3. */
export interface PecaDoContexto {
  camada: CamadaDeContexto;
  onde: "sistema" | "pedido";
  texto: string;
  corte: 0 | 1 | 2 | 3;
}

export interface UsoDoContexto {
  /** O tamanho do contexto da IA, em tokens. */
  janela: number;
  /** Quanto o pacote pode ocupar (a janela menos a resposta e as ferramentas). */
  orcamento: number;
  /** Tokens estimados do pacote, antes e depois dos cortes. */
  antes: number;
  tokens: number;
  por_camada: Record<CamadaDeContexto, number>;
  /** Quantos pedaços foram cortados (ou tirados). */
  cortes: number;
}

export interface PacoteDeContexto {
  sistema: string;
  pedido: string;
  uso: UsoDoContexto;
}

/**
 * Tokens de um texto, estimados (em português, perto de 3,6 caracteres por token). Serve para o
 * orçamento; o número exato vem da IA, depois, no consumo.
 */
export const estimarTokens = (texto: string) => Math.ceil(texto.length / 3.6);

const CARACTERES_POR_TOKEN = 3.6;

/**
 * A janela de cada IA, em tokens. Números conservadores: na dúvida, menor (cortar de propósito é
 * melhor que a IA cortar sozinha).
 * - Ollama: pelo endereço compatível com a OpenAI não dá para pedir uma janela maior; vale a do
 *   Ollama da pessoa, que costuma ser 4.096. Quem aumentou (no app do Ollama ou com
 *   OLLAMA_CONTEXT_LENGTH) informa no hub com HUBAGENTES_OLLAMA_CONTEXTO.
 * - GitHub Models: o plano grátis aceita cerca de 8 mil tokens de entrada por chamada.
 */
export function janelaDoModelo(provedor: string, modelo = "", ollama?: number): number {
  const m = modelo.toLowerCase();
  switch (provedor) {
    case "claude":
    case "claude_code":
      return 200_000;
    case "codex":
      return 200_000;
    case "gemini":
    case "antigravity":
      return 1_000_000;
    case "openai":
      return /gpt-4o|gpt-4\.1|o\d/.test(m) || !m ? 128_000 : 128_000;
    case "groq":
      return /llama-3\.1-8b|gemma/.test(m) ? 8_000 : 128_000;
    case "mistral":
      return /large|medium/.test(m) ? 128_000 : 32_000;
    case "github":
      return 8_000;
    case "openrouter":
      return 32_000;
    case "ollama":
      return ollama && ollama >= 2_048 ? ollama : 4_096;
    default:
      return 32_000;
  }
}

/**
 * Quanto o pacote pode ocupar: a janela menos o espaço da resposta (um quarto, até 8 mil) e as
 * definições das ferramentas (que também entram no contexto). Nunca menos que 1.000.
 */
export function orcamentoDe(janela: number, tokensDasFerramentas = 0): number {
  const resposta = Math.min(8_000, Math.round(janela * 0.25));
  // Nas janelas grandes, a conversa com as ferramentas cresce: guarda um quinto para ela.
  const folga = janela > 32_000 ? Math.round(janela * 0.2) : 0;
  return Math.max(1_000, janela - resposta - folga - tokensDasFerramentas);
}

// ───────────────────────────── as peças de uma etapa ─────────────────────────────

/**
 * Re-renderiza uma seção como o montador faz (`## título` e as linhas), separando em peças: a
 * linha logo depois de um cabeçalho de conteúdo ("### De: ...", "### Material de referência: ...")
 * é uma peça que encolhe; o resto fica.
 */
function pecasDaSecao(
  secao: TextoMontado["secoes"][number],
  onde: PecaDoContexto["onde"],
  camada: CamadaDeContexto,
  cabecalhoDeConteudo: RegExp | undefined,
  corte: PecaDoContexto["corte"],
): PecaDoContexto[] {
  const pecas: PecaDoContexto[] = [];
  let fixo = `## ${secao.titulo}\n`;
  secao.linhas.forEach((linha, i) => {
    const sep = i === 0 ? "" : "\n";
    if (cabecalhoDeConteudo && i > 0 && cabecalhoDeConteudo.test(secao.linhas[i - 1]!)) {
      pecas.push({ camada, onde, texto: fixo + sep, corte: 0 });
      pecas.push({ camada: camada === "instrucoes" ? "instrucoes" : "material", onde, texto: linha, corte });
      fixo = "";
    } else {
      fixo += sep + linha;
    }
  });
  pecas.push({ camada, onde, texto: fixo, corte: 0 });
  return pecas.filter((p) => p.texto);
}

/**
 * As peças de uma etapa, das partes que o núcleo já monta. Sem cortes, o texto é exatamente o de
 * antes: as instruções (com as notas depois, separadas por linha em branco) e o pedido.
 */
export function pecasDaEtapa(
  etapa: { instrucoes: TextoMontado; pedido: TextoMontado },
  extras: {
    projeto?: string | undefined;
    retomada?: string | undefined;
    notas?: readonly (string | undefined)[];
    busca?: string | undefined;
    /** Etapa 46: os recados da pessoa durante a execução (no fim do pedido, nunca cortados). */
    recados?: string | undefined;
  } = {},
): PecaDoContexto[] {
  const sistema = etapa.instrucoes.secoes.map((s) =>
    s.camada === "empresa" ? pecasDaSecao(s, "sistema", "instrucoes", /^### Material de referência: /, 2) : pecasDaSecao(s, "sistema", "instrucoes", undefined, 0),
  );
  const pedido = etapa.pedido.secoes.map((s) =>
    s.titulo === "Material recebido"
      ? pecasDaSecao(s, "pedido", "material", /^### De: /, 3)
      : // Etapa 27: a conversa anterior encolhe antes do material de agora.
        s.titulo === "Conversa até aqui"
        ? pecasDaSecao(s, "pedido", "material", /^$/, 2)
        : pecasDaSecao(s, "pedido", "material", undefined, 0),
  );
  const notas: PecaDoContexto[][] = [
    ...(extras.projeto ? [[{ camada: "projeto" as const, onde: "sistema" as const, texto: extras.projeto, corte: 2 as const }]] : []),
    ...(extras.retomada ? [[{ camada: "retomada" as const, onde: "sistema" as const, texto: extras.retomada, corte: 0 as const }]] : []),
    ...(extras.notas ?? []).filter((n): n is string => !!n).map((n) => [{ camada: "instrucoes" as const, onde: "sistema" as const, texto: n, corte: 0 as const }]),
  ];
  const busca: PecaDoContexto[][] = extras.busca ? [[{ camada: "busca", onde: "pedido", texto: extras.busca, corte: 1 }]] : [];
  const recados: PecaDoContexto[][] = extras.recados ? [[{ camada: "material", onde: "pedido", texto: extras.recados, corte: 0 }]] : [];
  // Cada grupo (seção ou nota) começa separado do anterior por uma linha em branco.
  const comSeparador = (grupos: PecaDoContexto[][]) =>
    grupos.flatMap((g, i) => (i === 0 || !g.length ? g : [{ ...g[0]!, texto: `\n\n${g[0]!.texto}` }, ...g.slice(1)]));
  return [...comSeparador([...sistema, ...notas]), ...comSeparador([...pedido, ...busca, ...recados])];
}

// ───────────────────────────── o corte ─────────────────────────────

const MINIMO = 400;
const marca = (n: number) => `\n[…o hub cortou ${n.toLocaleString("pt-BR")} caracteres daqui para caber no contexto da IA]`;

function encolher(texto: string, ate: number): string {
  if (texto.length <= ate) return texto;
  const corte = texto.slice(0, ate).replace(/\s+\S*$/, "");
  return `${corte}${marca(texto.length - corte.length)}`;
}

/**
 * Monta o pacote dentro do orçamento (em tokens). Corta na ordem: a busca some, depois encolhem
 * as peças de corte 2 e por último as de corte 3, sempre as maiores primeiro, até um mínimo.
 */
export function montarPacote(pecas: readonly PecaDoContexto[], janela: number, orcamento: number): PacoteDeContexto {
  const atuais = pecas.map((p) => ({ ...p }));
  const total = () => atuais.reduce((n, p) => n + p.texto.length, 0);
  const limite = Math.floor(orcamento * CARACTERES_POR_TOKEN);
  // O texto de cada lado (instruções e pedido), como vai para a IA.
  const texto = (lista: readonly PecaDoContexto[], onde: PecaDoContexto["onde"]) =>
    lista.filter((p) => p.onde === onde).map((p) => p.texto).join("").replace(/^\n+/, "");
  // Antes e depois medidos do mesmo jeito: sem corte, os dois números são iguais.
  const medir = (lista: readonly PecaDoContexto[]) => Math.ceil((texto(lista, "sistema").length + texto(lista, "pedido").length) / CARACTERES_POR_TOKEN);
  const antes = medir(pecas);
  let cortes = 0;

  // 1) A busca sai inteira (é só ajuda).
  for (const p of atuais.filter((x) => x.corte === 1).sort((a, b) => b.texto.length - a.texto.length)) {
    if (total() <= limite) break;
    p.texto = "";
    cortes++;
  }
  // 2) e 3) As que encolhem: acha o teto comum que tira o excesso (as maiores perdem mais).
  for (const nivel of [2, 3] as const) {
    const excesso = total() - limite;
    if (excesso <= 0) break;
    const grupo = atuais.filter((x) => x.corte === nivel && x.texto.length > MINIMO);
    if (!grupo.length) continue;
    const sobra = (teto: number) => grupo.reduce((n, p) => n + Math.max(0, p.texto.length - Math.max(teto, MINIMO)), 0);
    let lo = MINIMO;
    let hi = Math.max(...grupo.map((p) => p.texto.length));
    // A marca do corte ocupa uns 80 caracteres por peça: entra na conta.
    const precisa = excesso + 90 * grupo.length;
    if (sobra(lo) < precisa) hi = lo;
    else {
      while (hi - lo > 16) {
        const meio = Math.floor((lo + hi) / 2);
        if (sobra(meio) >= precisa) lo = meio;
        else hi = meio;
      }
      hi = lo;
    }
    for (const p of grupo) {
      if (p.texto.length > hi) {
        p.texto = encolher(p.texto, hi);
        cortes++;
      }
    }
  }

  const por_camada: Record<CamadaDeContexto, number> = { instrucoes: 0, projeto: 0, material: 0, busca: 0, retomada: 0 };
  for (const p of atuais) por_camada[p.camada] += estimarTokens(p.texto);
  return {
    sistema: texto(atuais, "sistema"),
    pedido: texto(atuais, "pedido"),
    uso: { janela, orcamento, antes, tokens: medir(atuais), por_camada, cortes },
  };
}
