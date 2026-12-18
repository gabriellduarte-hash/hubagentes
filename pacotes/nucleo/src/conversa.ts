/**
 * Etapa 46 (D106): conversar, perguntar e pedir.
 *
 * - **A intenção de cada mensagem,** pelas palavras e sem chamar uma IA (na hora e sem internet):
 *   conversa (uma dúvida, ideias, um "obrigado"), tarefa (um trabalho para entregar), recado (uma
 *   instrução durante a execução) ou mudar o plano. Na dúvida, o caminho mais leve, e a tela
 *   oferece a troca a um clique.
 * - **O que a IA recebe na conversa:** as instruções (responder, sem fazer trabalho) e o contexto
 *   (a tarefa, o plano, as últimas entregas, o que está acontecendo e as últimas mensagens).
 * - **A sugestão de tarefa:** quando a pessoa pede um trabalho na conversa, a IA termina com
 *   "TAREFA: …" e a tela mostra "Fazer como tarefa" com o pedido já escrito.
 */
import { AnexoDaConversa, type Evento, type Tarefa, type Vida } from "./esquema";
import { tituloDaParte } from "./receitas";
import { conversaAnterior } from "./vida";

export type Intencao = "conversa" | "tarefa" | "recado" | "mudar_plano";

export interface LeituraDaIntencao {
  intencao: Intencao;
  /** "alta": as palavras dizem; "baixa": valeu o padrão do lugar (a tela oferece a troca). */
  certeza: "alta" | "baixa";
  /** Mudar o plano: o pedido do plano novo (sem o "mude o plano:" da frente). */
  pedido?: string;
}

export interface OndeEstaAMensagem {
  lugar: "inicio" | "tarefa";
  /** Uma execução está rodando na tarefa (a mensagem é um recado ou uma pergunta). */
  executando?: boolean;
  /** A tarefa já entregou algo: sem sinal nenhum, a mensagem é conversa sobre a entrega. */
  entregue?: boolean;
  anexos?: number;
}

/** Sem acento e em minúsculas, para as palavras baterem com ou sem acento. */
export function semAcento(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/**
 * As formas de um verbo que pedem algo: "monte", "monta", "montar", "montem". Com as grafias que
 * mudam: "busque", "apague", "corrija", "inclui", "extraia", "traduz".
 */
function formas(infinitivo: string): string[] {
  const raiz = infinitivo.slice(0, -2);
  const fim = infinitivo.slice(-2);
  if (fim === "ar") {
    const lista = [`${raiz}e`, `${raiz}a`, `${raiz}ar`, `${raiz}em`];
    if (raiz.endsWith("c")) lista.push(`${raiz.slice(0, -1)}que`, `${raiz.slice(0, -1)}quem`);
    if (raiz.endsWith("g")) lista.push(`${raiz}ue`, `${raiz}uem`);
    return lista;
  }
  const lista = [`${raiz}a`, `${raiz}e`, infinitivo, `${raiz}am`];
  if (fim === "ir" && raiz.endsWith("g")) lista.push(`${raiz.slice(0, -1)}ja`);
  if (fim === "ir" && raiz.endsWith("u")) lista.push(`${raiz}i`);
  if (fim === "ir" && raiz.endsWith("a")) lista.push(`${raiz}ia`, `${raiz}i`);
  if (raiz.endsWith("z")) lista.push(raiz);
  return lista;
}

/** Os verbos de fazer: começar com um deles é pedir um trabalho. */
const VERBOS_DE_FAZER = [
  "montar", "criar", "escrever", "redigir", "gerar", "preparar", "organizar", "resumir", "revisar",
  "corrigir", "comparar", "pesquisar", "procurar", "buscar", "levantar", "analisar", "calcular",
  "somar", "enviar", "mandar", "responder", "agendar", "marcar", "implementar", "programar",
  "desenvolver", "construir", "traduzir", "listar", "atualizar", "editar", "ajustar", "consertar",
  "arrumar", "configurar", "instalar", "rodar", "executar", "testar", "publicar", "salvar", "baixar",
  "converter", "extrair", "transformar", "formatar", "elaborar", "planejar", "cadastrar", "preencher",
  "importar", "exportar", "automatizar", "refatorar", "documentar", "otimizar", "melhorar",
  "reescrever", "adaptar", "triar", "separar", "classificar", "conferir", "verificar", "checar",
  "monitorar", "acompanhar", "avisar", "lembrar", "apagar", "remover", "deletar", "mover", "renomear",
  "copiar", "anexar", "imprimir", "deixar", "colocar", "tirar", "trocar", "mudar", "incluir",
  "adicionar", "acrescentar", "juntar", "dividir", "encurtar", "aumentar", "diminuir", "reduzir",
  "estruturar", "desenhar", "ilustrar", "registrar", "fechar", "abrir", "subir", "commitar",
  "entregar", "usar", "considerar", "ignorar", "focar", "priorizar", "evitar", "continuar", "parar",
  "esperar", "produzir", "reduzir", "distribuir", "migrar", "integrar", "conectar", "baixar",
];
const IRREGULARES = [
  "faca", "faz", "fazer", "facam", "ponha", "poe", "traga", "traz", "trazer", "refaca", "refaz",
  "refazer", "desfaca", "desfazer", "sobe", "constroi", "mantenha", "mantem", "manter", "siga",
  "seguir", "leia", "ler", "veja",
];
const FAZER = new Set([...VERBOS_DE_FAZER.flatMap(formas), ...IRREGULARES]);
// "para" quase sempre é a preposição ("E para as contas da casa, como…?"); "pare" continua.
FAZER.delete("para");

/** Os verbos de conversar: "explique", "me diga", "fale sobre". */
const VERBOS_DE_CONVERSAR = new Set(
  ["explicar", "contar", "falar", "entender", "saber", "pensar", "opinar", "sugerir", "comentar", "conversar", "ensinar", "esclarecer", "tirar uma duvida", "dar uma opiniao", "ajudar a entender", "ajudar a pensar"].flatMap(
    (v) => (v.includes(" ") ? [v] : formas(v)),
  ),
);
VERBOS_DE_CONVERSAR.add("diga").add("diz").add("dizer").add("digam");

/** O que se entrega: um relatório, uma planilha, um código... */
const ENTREGAVEL =
  /\b(resumos?|listas?|relatorios?|planilhas?|tabelas?|apresentac(?:ao|oes)|slides?|documentos?|pdfs?|docx|xlsx|csv|propostas?|contratos?|orcamentos?|e-?mails?|cartas?|oficios?|atas?|posts?|legendas?|newsletters?|roteiros?|curriculos?|sites?|paginas?|landing ?pages?|codigos?|scripts?|programas?|func(?:ao|oes)|apps?|aplicativos?|sistemas?|graficos?|dashboards?|cronogramas?|manuais?|tutoriais?|artigos?|arquivos?|backups?|testes?|commits?|pull requests?|issues?)\b/;

/** "toda segunda", "todo dia", "às 8h": algo agendado é trabalho. */
const AGENDA =
  /\b(toda?s? (?:as )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo|semana|manha|tarde|noite|mes)s?|todo (?:dia|mes|domingo|sabado|ano)|todos os dias|diariamente|semanalmente|mensalmente|a cada \d+|de hora em hora|amanha (?:as|de manha|cedo)|as \d{1,2}(?:h\b|:\d\d))/;

const PERGUNTA_NO_COMECO =
  /^(o que|oque|que |como|por ?que|pq|pra que|para que|qual|quais|quando|onde|aonde|quem|quanto|quantos|quantas|sera que|e possivel|existe|existem|tem como|vale a pena|faz sentido|devo|deveria|voce acha|vc acha|acha que|o que (?:voce|vc) acha|qual a diferenca|e verdade|e normal|isso e|isso esta|ta certo|esta certo|e se|e ai|da pra|da para|eh |e melhor|e bom|e seguro|funciona)\b/;

const IDEIAS = /\b(e se|ideias?|sugest(?:ao|oes)|dicas?|opiniao|brainstorm|o que (?:voce|vc) acha|o que acha|pensando em|me ajud[ae] a pensar|pros e contras)\b/;

const CUMPRIMENTO =
  /^(oi|ola|opa|e ai|eai|bom dia|boa tarde|boa noite|obrigad[oa]s?|muito obrigad[oa]|valeu|vlw|ok|okay|beleza|blz|legal|show|otimo|perfeito|entendi|certo|top|massa|tudo bem|tudo bom|bacana|maravilha|isso|isso mesmo|exato|combinado|fechado)\b[\s!.,?:)]*$/;

const AGRADECER = /^(obrigad|muito obrigad|valeu|vlw|otimo|perfeito|legal|show|top|massa|bacana|maravilha|excelente|gostei|amei|adorei|ficou (?:otimo|bom|perfeito|show|lindo))/;

/** O que pode vir antes do verbo sem mudar o pedido ("Ótimo, agora faça…", "Por favor, monte…"). */
const PREFIXOS =
  /^(?:(?:ok|okay|beleza|certo|otimo|perfeito|legal|show|obrigad[oa]|valeu|entao|bom dia|boa tarde|boa noite|bom|agora|e|tambem|depois|ah|ei|oi|ola|por favor|pf|pfv|so)(?:[\s,.!:;]+|$))+/;

/** "Você pode…", "consegue…": um pedido com educação. ("Dá pra…?" é pergunta: se é possível.) */
const POLIDO = /^(?:(?:voce|vc|tu)\s+)?(?:pode(?:ria)?|podes|consegue|conseguiria)\s+(?:me\s+|pra mim\s+)?/;

const QUERO = /^(?:eu\s+)?(?:quero|queria|preciso|precisava|gostaria|desejo)\s+(?:de\s+|que\s+(?:voce|vc)\s+|que\s+)?(?:me\s+)?/;

const MUDAR_O_PLANO =
  /^\s*(?:mud(?:e|ar|a)|refa(?:ca|z|zer)|troque|trocar)\s+(?:o|a|de)\s+(?:plano|rota|caminho)\b|\b(?:outro|novo) (?:plano|caminho)\b|\boutra rota\b|\b(?:tir(?:e|a|ar)|remov(?:a|e|er)|adicion(?:e|a|ar)|acrescent(?:e|a|ar)|inclu(?:a|i|ir)|troqu?(?:e|a|ar)|pul(?:e|a|ar)|junt(?:e|a|ar)|separ(?:e|a|ar)|divid(?:a|e|ir))\s+(?:a|as|uma|outra|mais uma|essa|esta|aquela)\s+(?:etapas?|partes?)\b/;

/** "mude o plano: a tabela vem antes" → "a tabela vem antes" (e o resto das frases de mudar o plano, inteiras). */
export function pedidoDeMudarPlano(texto: string): string | undefined {
  const achado = /^\s*mud(?:e|ar|a)\s+o\s+plano\s*[:,\-–—]?\s*([\s\S]*)$/i.exec(texto);
  const resto = achado?.[1]?.trim();
  return resto ? resto : undefined;
}

function primeiraPalavra(texto: string): string {
  return /^[\p{L}-]+/u.exec(texto)?.[0] ?? "";
}

/** O começo do pedido sem a cortesia: "por favor, você pode me montar" → "montar". */
function semCortesia(texto: string): { resto: string; polido: boolean; quero: boolean } {
  let resto = texto.replace(PREFIXOS, "").trim();
  const polido = POLIDO.test(resto);
  resto = resto.replace(POLIDO, "");
  const quero = QUERO.test(resto);
  resto = resto.replace(QUERO, "");
  // "me monta", "nos envie", "pra mim faça"
  resto = resto.replace(/^(?:me|nos|pra mim|para mim)\s+/, "");
  return { resto, polido, quero };
}

/**
 * A intenção da mensagem, pelas palavras (D106). Sem sinal nenhum: no início e depois de uma
 * entrega, conversa; numa tarefa que ainda não entregou nada, tarefa (é o material dela); durante
 * a execução, recado.
 */
export function intencaoDaMensagem(texto: string, onde: OndeEstaAMensagem): LeituraDaIntencao {
  const limpo = semAcento(texto).replace(/\s+/g, " ").trim();
  const anexos = onde.anexos ?? 0;
  if (!limpo) return { intencao: anexos ? "tarefa" : "conversa", certeza: "baixa" };

  const comPergunta = /\?\s*$/.test(limpo) || /\?\s/.test(limpo.slice(0, 200));
  const { resto, polido, quero } = semCortesia(limpo);
  const verbo = primeiraPalavra(resto);
  const fazer = FAZER.has(verbo);
  const conversar = [...VERBOS_DE_CONVERSAR].some((v) => resto.startsWith(`${v} `) || resto === v);
  const entregavel = ENTREGAVEL.test(limpo.slice(0, 400));
  const ideias = IDEIAS.test(limpo.slice(0, 300));
  const perguntaNoComeco = PERGUNTA_NO_COMECO.test(limpo.replace(PREFIXOS, "").trim());
  const agenda = AGENDA.test(limpo);
  // "Toda segunda, me mande o resumo": o verbo vem depois da agenda.
  const fazerDepoisDaAgenda = agenda && FAZER.has(primeiraPalavra(semCortesia(limpo.replace(AGENDA, "").replace(/^[\s,]+/, "")).resto));
  const longo = texto.length >= 280 || texto.trim().split("\n").length >= 4;

  // Durante a execução: a pergunta é respondida sem parar; o resto é recado para a IA.
  if (onde.executando) {
    if (CUMPRIMENTO.test(limpo)) return { intencao: "conversa", certeza: "alta" };
    if ((comPergunta || perguntaNoComeco) && !(polido && fazer)) return { intencao: "conversa", certeza: "alta" };
    if (conversar) return { intencao: "conversa", certeza: "alta" };
    return { intencao: "recado", certeza: fazer || polido ? "alta" : "baixa" };
  }

  if (CUMPRIMENTO.test(limpo)) return { intencao: "conversa", certeza: "alta" };
  // "Valeu, ficou ótimo": agradecer e elogiar, sem pedir nada.
  if (AGRADECER.test(limpo) && limpo.length <= 60 && !fazer && !entregavel && !comPergunta) return { intencao: "conversa", certeza: "alta" };

  if (onde.lugar === "tarefa" && MUDAR_O_PLANO.test(limpo)) {
    return { intencao: "mudar_plano", certeza: "alta", pedido: pedidoDeMudarPlano(texto) ?? texto.trim() };
  }

  if (agenda && (fazer || fazerDepoisDaAgenda || entregavel || quero || polido)) return { intencao: "tarefa", certeza: "alta" };

  // "Pode montar a planilha?" é um pedido, mesmo com a interrogação.
  if (polido && fazer) return { intencao: "tarefa", certeza: "alta" };
  if (polido && conversar) return { intencao: "conversa", certeza: "alta" };

  // "Como faço…?", "Faz sentido…?", "Dá pra…?": pergunta, mesmo com um verbo de fazer no meio.
  if (perguntaNoComeco) return { intencao: "conversa", certeza: "alta" };

  // "Liste ideias de nomes", "me dê sugestões": é conversa, a não ser que vire um entregável.
  if (ideias && !(fazer && entregavel && !/^(listar|liste|lista|sugira|sugere|pense|pensa)\b/.test(resto))) return { intencao: "conversa", certeza: "alta" };

  // "Faz um resumo disso?" costuma ser pedido; com a interrogação, a tela deixa trocar.
  if (fazer) return { intencao: "tarefa", certeza: comPergunta ? "baixa" : "alta" };
  if (quero && conversar) return { intencao: "conversa", certeza: "alta" };
  if (quero && (entregavel || /^(um|uma|o|a|os|as)\b/.test(resto))) return { intencao: "tarefa", certeza: entregavel ? "alta" : "baixa" };

  if (comPergunta || conversar) return { intencao: "conversa", certeza: "alta" };

  // "Relatório das vendas de novembro", "um script que renomeia as fotos".
  if (ENTREGAVEL.test(resto.split(" ").slice(0, 3).join(" "))) return { intencao: "tarefa", certeza: "alta" };
  if (agenda) return { intencao: "tarefa", certeza: "baixa" };

  // Material colado, ou arquivos sem pergunta: é trabalho. Numa tarefa que ainda não entregou
  // nada, também (é o material dela). No resto, o caminho mais leve: conversa.
  if (longo || anexos) return { intencao: "tarefa", certeza: "baixa" };
  if (onde.lugar === "tarefa" && !onde.entregue) return { intencao: "tarefa", certeza: "baixa" };
  return { intencao: "conversa", certeza: "baixa" };
}

// ─── O que a IA recebe ───

/** O que a IA da conversa sabe fazer (e o que não): vai como as instruções dela. */
export const INSTRUCOES_DA_CONVERSA = [
  "Você conversa com uma pessoa dentro do hub de tarefas dela, como num chat de IA.",
  "Responda à pergunta ou converse sobre a ideia em português, direto e no tamanho certo. Use listas só quando ajudarem.",
  "Nesta conversa você não faz trabalho: não cria nem muda arquivos, não roda comandos, não envia nada. Não diga que fez algo que não fez.",
  "Se a resposta depender de um arquivo ou de dados que você não recebeu, diga o que precisaria ver.",
  "Não invente números, nomes nem fatos. Se não souber, diga.",
  "Se a pessoa estiver pedindo um trabalho para entregar (um arquivo, um relatório, uma planilha, código, um envio, algo agendado), responda em uma ou duas frases e termine com uma linha só, assim:",
  "TAREFA: <o pedido completo, escrito como a pessoa pediria>",
].join("\n");

/** Uma mensagem da conversa, para a IA ler o que já foi dito. */
export interface MensagemDaConversa {
  autor: "voce" | "ia";
  texto: string;
}

export const LIMITES_DA_CONVERSA = {
  /** Quantas mensagens de antes vão para a IA. */
  mensagens: 12,
  /** Até quantos caracteres de cada uma. */
  porMensagem: 2_000,
  /** O contexto da tarefa (as entregas, o plano) não passa disto. */
  contexto: 12_000,
};

const cortar = (texto: string, limite: number) => (texto.length <= limite ? texto : `${texto.slice(0, limite).replace(/\s+\S*$/, "")} […]`);

/** As instruções e o pedido de uma resposta da conversa. */
export function pedidoDaConversa(op: { mensagem: string; contexto?: string | undefined; antes?: readonly MensagemDaConversa[] }): { instrucoes: string; pedido: string } {
  const antes = (op.antes ?? []).slice(-LIMITES_DA_CONVERSA.mensagens);
  const partes: string[] = [];
  if (op.contexto?.trim()) partes.push("## O que já existe (para você se situar)", cortar(op.contexto.trim(), LIMITES_DA_CONVERSA.contexto), "");
  if (antes.length) {
    partes.push("## A conversa até aqui");
    for (const m of antes) partes.push(`${m.autor === "voce" ? "Pessoa" : "Você"}: ${cortar(m.texto.trim(), LIMITES_DA_CONVERSA.porMensagem)}`);
    partes.push("");
  }
  partes.push("## A mensagem agora", op.mensagem.trim());
  return { instrucoes: INSTRUCOES_DA_CONVERSA, pedido: partes.join("\n") };
}

/** As perguntas e respostas da conversa da tarefa, na ordem (as últimas). */
export function mensagensDaTarefa(vida: Pick<Vida, "eventos">, limite = LIMITES_DA_CONVERSA.mensagens): MensagemDaConversa[] {
  return vida.eventos
    .filter((e) => e.tipo === "pergunta" || e.tipo === "resposta")
    .slice(-limite)
    .map((e) => ({ autor: e.tipo === "pergunta" ? "voce" : "ia", texto: e.texto }));
}

/**
 * O que a IA da conversa recebe da tarefa (D106): o nome, o plano, as últimas entregas e o que
 * está acontecendo agora (quem chama diz, como "Rodando a etapa 2, Escrever o resumo, no Codex").
 */
export function contextoDaTarefa(tarefa: Pick<Tarefa, "nome" | "descricao" | "fluxo">, vida: Vida, agora?: string): string {
  const partes = tarefa.fluxo.nos.flatMap((n) => (n.tipo === "parte" ? [tituloDaParte(n)] : []));
  const linhas = [`Tarefa: ${tarefa.nome}`];
  if (tarefa.descricao.trim()) linhas.push(`Sobre: ${cortar(tarefa.descricao.trim(), 400)}`);
  if (partes.length) linhas.push(`Plano: ${partes.map((p, i) => `${i + 1}. ${p}`).join("; ")}`);
  if (agora?.trim()) linhas.push(`Agora: ${agora.trim()}`);
  const entregas = conversaAnterior(vida, 3);
  if (entregas) linhas.push("", "### As últimas execuções", entregas);
  return linhas.join("\n");
}

/** "Fazer como tarefa": a IA percebeu um pedido de trabalho e escreveu o pedido no fim. */
export function sugestaoDeTarefa(resposta: string): { texto: string; pedido?: string } {
  const achado = /(?:^|\n)[ \t>*_]*TAREFA[*_]*:[*_]*[ \t]*(.+?)[ \t*_]*\s*$/.exec(resposta);
  if (!achado?.[1]?.trim()) return { texto: resposta };
  return { texto: resposta.slice(0, achado.index).trimEnd(), pedido: achado[1].trim() };
}

/** O título de uma conversa do início: o começo da primeira mensagem. */
export function tituloDaConversa(primeira: string): string {
  const linha = primeira.trim().split("\n")[0]!.trim();
  return linha.length > 60 ? `${linha.slice(0, 57).replace(/\s+\S*$/, "")}…` : linha || "Conversa";
}

/** Uma conversa do início, guardada no hub (D106). */
export interface ConversaSolta {
  id: string;
  titulo: string;
  criada_em: string;
  atualizada_em: string;
  /** Etapa 48: a conversa da página de um projeto (o id dele). Sem: a do início. */
  projeto?: string | undefined;
  mensagens: MensagemGuardada[];
}

/** Uma mensagem guardada: a da pessoa, ou a resposta (com quem respondeu e a sugestão de tarefa). */
export interface MensagemGuardada {
  id: string;
  em: string;
  autor: "voce" | "ia";
  texto: string;
  /** Na resposta: "Codex · gpt-5". */
  via?: string | undefined;
  /** Na resposta: o pedido que a IA sugeriu fazer como tarefa. */
  tarefa?: string | undefined;
  /** Na resposta que não veio: o porquê ("parada" quando a pessoa parou). */
  erro?: string | undefined;
  /** Na pergunta: os nomes dos arquivos que foram junto. */
  anexos?: string[] | undefined;
  /** Etapa 48: na pergunta, os arquivos (o texto lido e o original no hub), para o "Fazer como tarefa". */
  arquivos?: AnexoDaConversa[] | undefined;
}

/** Até quanto texto dos arquivos uma pergunta guarda (o resto sai, com um aviso no arquivo). */
export const TEXTO_DOS_ARQUIVOS_DA_PERGUNTA = 60_000;

/**
 * Etapa 48: os arquivos de uma pergunta, validados e com o texto dentro do limite (os primeiros
 * ficam inteiros; o que passa é cortado, com aviso). O que não é um arquivo válido sai.
 */
export function arquivosDaPergunta(bruto: unknown): AnexoDaConversa[] {
  if (!Array.isArray(bruto)) return [];
  let resta = TEXTO_DOS_ARQUIVOS_DA_PERGUNTA;
  return bruto.slice(0, 20).flatMap((a) => {
    const r = AnexoDaConversa.safeParse(a);
    if (!r.success) return [];
    const arquivo = r.data;
    if (arquivo.texto.length <= resta) {
      resta -= arquivo.texto.length;
      return [arquivo];
    }
    const cortado = arquivo.texto.slice(0, resta);
    resta = 0;
    return [{ ...arquivo, texto: cortado, aviso: `"${arquivo.nome}" é grande: a conversa guardou os primeiros ${cortado.length.toLocaleString("pt-BR")} caracteres.` }];
  });
}

/** As mensagens de uma pergunta/resposta guardadas na tarefa, no formato das conversas soltas. */
/** Etapa 46: os recados que a pessoa mandou durante esta execução, na ordem. */
export function recadosDaExecucao(vida: Pick<Vida, "eventos">, execucaoId: string): string[] {
  return vida.eventos.flatMap((e) => (e.tipo === "nota" && e.execucao_id === execucaoId && typeof e.dados?.recado === "string" ? [e.dados.recado] : []));
}

/** Os recados no pedido da etapa (no fim, onde a IA lê por último). Sem recado, nada. */
export function notaDosRecados(recados: readonly string[]): string | undefined {
  if (!recados.length) return undefined;
  return [
    "## Recados da pessoa durante esta execução",
    "A pessoa mandou estes recados enquanto o trabalho rodava. Siga-os junto com o pedido: quando um recado muda algo do pedido, vale o recado, e o mais recente vale mais que os anteriores.",
    ...recados.slice(-10).map((r, i) => `${i + 1}. ${r.trim().slice(0, 2000)}`),
  ].join("\n");
}

export function mensagemDoEvento(e: Evento): MensagemGuardada | undefined {
  if (e.tipo !== "pergunta" && e.tipo !== "resposta") return undefined;
  const texto = (k: string) => (typeof e.dados?.[k] === "string" ? (e.dados[k] as string) : undefined);
  const anexos = Array.isArray(e.dados?.anexos) ? (e.dados.anexos as unknown[]).filter((a): a is string => typeof a === "string") : [];
  return {
    id: e.id,
    em: e.em,
    autor: e.tipo === "pergunta" ? "voce" : "ia",
    texto: e.texto,
    via: texto("via"),
    tarefa: texto("tarefa"),
    erro: texto("erro"),
    ...(anexos.length ? { anexos } : {}),
    ...(Array.isArray(e.dados?.arquivos) ? { arquivos: arquivosDaPergunta(e.dados.arquivos) } : {}),
  };
}
