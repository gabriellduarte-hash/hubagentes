/**
 * D118: o nome de uma conversa (a tarefa, a pasta dela): curto e direto, como alguém chamaria o
 * trabalho. "Quero que você crie um site para a padaria, com cardápio" vira "Site para a padaria".
 *
 * Na hora em que a pessoa manda o pedido, o nome sai daqui, pelas palavras dela. Depois, a IA da
 * conversa dá o nome de verdade: no título do plano, ou entre <nome> e </nome> numa resposta. O nome
 * que a pessoa escreve vale mais que os dois.
 */

export const SEM_NOME = "Nova conversa";
const LIMITE = 44;

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const palavras = (t: string) => t.split(/\s+/).filter(Boolean);
const limpa = (p: string) => semAcento(p).replace(/[^\p{L}\p{N}]/gu, "");
const conjunto = (t: string) => new Set(t.split(" "));

const SAUDACAO = /^(?:oi+|ol[áa]|opa|e a[íi]|bom dia|boa tarde|boa noite)(?:\s*[,!.-]+\s*|\s+|$)/iu;
/** "Toda segunda às 8h, …", "De segunda a sexta às 7h, …", "Amanhã às 14h …". */
const HORARIO =
  /^(?:tod[oa]s?\s+(?:os\s+|as\s+|o\s+|a\s+)?[\p{L}-]+(?:\s+(?:úteis|uteis))?(?:\s+e\s+[\p{L}-]+)*|de\s+[\p{L}-]+\s+a\s+[\p{L}-]+|diariamente|semanalmente|mensalmente|amanh[ãa]|hoje)(?:\s+(?:de\s+manh[ãa]|à\s+tarde|à\s+noite|[àa]s?\s+\d{1,2}(?:\s*h(?:oras)?(?:\s*\d{2})?|:\d{2})?))*(?:\s*,\s*|\s+)/iu;
/** "O que é um CSV?", "Qual a capital da França?". */
const PERGUNTA = /^(?:o\s+que\s+(?:é|e|são|sao|significa)|qual(?:\s+(?:é|e))?|quais(?:\s+(?:são|sao))?|quem\s+(?:é|e|foi)|quanto\s+(?:é|e|custa))\s+(?=\S)/iu;

/** O que vem antes do pedido e não diz nada dele. */
const ENFEITES = conjunto("por favor gentileza eu quero queria gostaria preciso precisava desejo vamos vou voce pode poderia podia consegue conseguiria me ajude ajuda ajudar que agora entao de a para pra");
const ARTIGOS = conjunto("um uma uns umas o a os as");
const LIGACOES = conjunto("a ao aos as o os e ou um uma de do da dos das em no na nos nas para pra por pelo pela com sem que meu minha meus minhas seu sua");
/** Onde o nome acaba: daqui em diante são os detalhes do pedido. */
const CORTES = conjunto("que com usando onde quando porque sem incluindo contendo baseado baseada mas");
const CONTRAI: Record<string, string> = { o: "do", a: "da", os: "dos", as: "das", um: "de um", uma: "de uma", este: "deste", esta: "desta", esse: "desse", essa: "dessa", meu: "do meu", minha: "da minha", meus: "dos meus", minhas: "das minhas" };

/** Os verbos de um pedido, e o nome do trabalho que cada um pede ("" = o nome é o que vem depois). */
const VERBOS = new Map(
  (
    [
      ["crie criar cria faca fazer faz monte montar monta gere gerar gera escreva escrever escreve desenvolva desenvolver prepare preparar prepara elabore elaborar construa construir desenhe desenhar programe programar produza produzir redija redigir mostre mostrar explique explicar explica diga dizer de dar quero queria salve salvar olhe olhar veja ver adicione adicionar coloque colocar junte juntar transforme transformar baixe baixar", ""],
      ["resuma resumir resume", "Resumo"],
      ["compare comparar compara", "Comparação"],
      ["analise analisar analisa", "Análise"],
      ["pesquise pesquisar pesquisa busque buscar procure procurar", "Pesquisa"],
      ["traduza traduzir traduz", "Tradução"],
      ["revise revisar revisa", "Revisão"],
      ["corrija corrigir corrige conserte consertar", "Correção"],
      ["converta converter converte", "Conversão"],
      ["organize organizar organiza", "Organização"],
      ["calcule calcular calcula", "Cálculo"],
      ["liste listar lista", "Lista"],
      ["atualize atualizar atualiza", "Atualização"],
      ["envie enviar envia mande mandar", "Envio"],
      ["confira conferir confere verifique verificar verifica", "Conferência"],
      ["leia ler", "Leitura"],
      ["ajuste ajustar", "Ajuste"],
      ["mude mudar altere alterar troque trocar", "Mudança"],
      ["melhore melhorar", "Melhoria"],
      ["extraia extrair", "Extração"],
      ["planeje planejar", "Planejamento"],
    ] as const
  ).flatMap(([formas, nome]) => formas.split(" ").map((f) => [f, nome] as const)),
);
/** As formas que também são um nome ("pesquisa de preços", "lista de compras"): aí não é um pedido. */
const TAMBEM_NOMES = conjunto("pesquisa lista compara analisa envia de ajuste");

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "do iniciante ao avançado", "Norte e Sul": cortar depois da primeira metade muda o sentido. */
const CONTINUA = conjunto("a ao aos ate e ou");

/** Corta no limite, sem parar no meio de uma palavra nem numa de ligação ("Comparar preços e"). */
function encurtar(p: readonly string[]): string {
  const ficam: string[] = [];
  for (const palavra of p) {
    if (ficam.length && [...ficam, palavra].join(" ").length > LIMITE) break;
    ficam.push(palavra);
  }
  const cortou = ficam.length < p.length;
  while (ficam.length > 1 && LIGACOES.has(limpa(ficam.at(-1)!))) ficam.pop();
  if (cortou && CONTINUA.has(limpa(p[ficam.length]!))) {
    // A expressão sai inteira, se antes dela sobrar um nome com pelo menos duas palavras que dizem algo.
    const i = ficam.findLastIndex((x) => LIGACOES.has(limpa(x)));
    if (i > 0 && ficam.slice(0, i).filter((x) => !LIGACOES.has(limpa(x))).length > 1) ficam.length = i;
  }
  const nome = ficam.join(" ").replace(/[\s,;:.!?–—-]+$/u, "");
  return nome.length > LIMITE ? `${nome.slice(0, LIMITE - 1)}…` : nome;
}

/** Tira o verbo do pedido e põe o nome do trabalho: "Comparar os preços" → "Comparação dos preços". */
function semVerbo(p: string[]): string[] {
  const nome = p.length > 1 ? VERBOS.get(limpa(p[0]!)) : undefined;
  if (nome === undefined || (TAMBEM_NOMES.has(limpa(p[0]!)) && /^d[eoa]s?$/i.test(p[1]!))) return p;
  let resto = p.slice(1);
  while (resto.length > 1 && ["me", "pra", "para", "mim"].includes(limpa(resto[0]!)) && !nome) resto = resto.slice(1);
  if (!nome) return resto;
  const contrai = CONTRAI[resto[0]!.toLowerCase()];
  return contrai ? [nome, ...contrai.split(" "), ...resto.slice(1)] : /^d[eoa]s?$/i.test(resto[0]!) ? [nome, ...resto] : [nome, "de", ...resto];
}

/** "a planilha e o relatório" → "planilha e relatório". */
const semArtigo = (p: string[]) => (p.length > 1 && ARTIGOS.has(semAcento(p[0]!)) ? p.slice(1).filter((x, i, resto) => !(i > 0 && i < resto.length - 1 && limpa(resto[i - 1]!) === "e" && ARTIGOS.has(semAcento(x)))) : p);

/** O nome pelas palavras do pedido, sem chamar IA (vale até a IA da conversa dar o dela). */
export function nomeDoPedido(texto: string): string {
  let frase = (texto.split("\n").find((l) => /[\p{L}\p{N}]/u.test(l)) ?? "").replace(/^[\s#>*-]+/, "").replace(/[*_`"“”]/g, "").trim();
  frase = frase.replace(SAUDACAO, "").replace(HORARIO, "").replace(PERGUNTA, "");
  // "vendas.xlsx" e "R$ 1.200" ficam inteiros: a frase acaba na pontuação seguida de espaço.
  frase = frase.split(/[.!?;:,](?:\s|$)|\s[–—-]\s|\(/)[0]!.trim();
  let p = palavras(frase);
  while (p.length > 1 && ENFEITES.has(limpa(p[0]!)) && !(ARTIGOS.has(semAcento(p[0]!)) && !ENFEITES.has(limpa(p[1]!)) && !VERBOS.has(limpa(p[1]!)))) p = p.slice(1);
  p = semArtigo(semVerbo(p));
  // Os detalhes ficam de fora, se sobrar um nome com pelo menos duas palavras que dizem algo.
  const outroPedido = (i: number) => limpa(p[i]!) === "e" && VERBOS.has(limpa(p[i + (limpa(p[i + 1] ?? "") === "me" ? 2 : 1)] ?? ""));
  const corte = p.findIndex((x, i) => i > 1 && (CORTES.has(limpa(x)) || outroPedido(i)));
  if (corte > 0 && p.slice(0, corte).filter((x) => !LIGACOES.has(limpa(x))).length > 1) p = p.slice(0, corte);
  const nome = encurtar(p);
  return /[\p{L}\p{N}]/u.test(nome) ? maiuscula(nome) : SEM_NOME;
}

/** O nome que a IA deu (o título do plano, ou a marca <nome>), sem o verbo, as aspas e o ponto final. */
export function nomeDaIaLimpo(bruto: string): string | undefined {
  const p = palavras(bruto.replace(/[*_`"“”<>]/g, "").trim());
  const nome = encurtar(semArtigo(semVerbo(p)));
  return /[\p{L}\p{N}]/u.test(nome) ? maiuscula(nome) : undefined;
}

/** Separa o <nome>…</nome> que a IA da conversa manda no começo da resposta. */
export function separarNome(texto: string): { texto: string; nome?: string | undefined } {
  const m = /<nome>([^<\n]{1,120})<\/nome>/i.exec(texto);
  const nome = m ? nomeDaIaLimpo(m[1]!) : undefined;
  return { texto: texto.replace(/<nome>[^<\n]{0,120}<\/nome>\s*/gi, "").replace(/<\/?nome>/gi, "").trim(), ...(nome ? { nome } : {}) };
}

/**
 * O que a pessoa vê enquanto a IA escreve: sem a marca do nome (mesmo pela metade) e sem o JSON do
 * plano, que vira a lista de etapas quando termina. `plano`: a IA já começou a escrever o plano.
 */
export function parcialVisivel(parcial: string): { texto: string; plano: boolean } {
  const semNome = parcial.replace(/<nome>[^<\n]{0,120}(?:<\/nome>\s*|<?\/?n?o?m?e?$)/gi, "");
  const i = semNome.search(/<plano>/i);
  if (i >= 0) return { texto: semNome.slice(0, i).trim(), plano: true };
  // Uma marca que ainda está chegando ("<no", "<pla").
  const texto = semNome.replace(/<(?:\/?n(?:o(?:me?)?)?|p(?:l(?:a(?:no?)?)?)?)?$/i, "");
  return { texto, plano: false };
}
