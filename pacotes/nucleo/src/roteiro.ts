/**
 * O roteiro do pedido (D37): antes de começar, o hub monta como entendeu o pedido, em etapas,
 * com para quem e quando. A pessoa só confere ("Entendi assim: … Posso começar?") e corrige se
 * precisar; o roteiro vai inteiro para a IA, e no fim o hub confere se as etapas de envio
 * foram feitas.
 *
 * Duas formas de montar:
 * - simples: pelas palavras do pedido, na hora e sem IA (separa as frases, acha os endereços,
 *   os anexos e o horário);
 * - com a IA principal: entende melhor o que foi pedido e aponta dúvidas. O que a IA devolve é
 *   conferido: endereço só se estiver no pedido, anexo só se existir, horário só se o pedido
 *   falar em horário.
 */
import { z } from "zod";
import { descreverAgendamento } from "./agendamento";
import { Agendamento, DIAS_DA_SEMANA, type DiaSemana, type EtapaDoRoteiro, Roteiro } from "./esquema";
import type { Catalogo } from "./catalogo";
import { type Buscar, type ConversaExterna, conversar, ErroMotor, type MensagemChat, mensagensSimples, type Provedor } from "./ia";
import { emailsDoPedido, emailsNoTexto } from "./markdown";
import type { Modelo } from "./modelos";

/** Só o que a pessoa escreveu (sem o texto dos arquivos anexados). */
const textoDaPessoa = (pedido: string) => {
  const corte = pedido.search(/^### Arquivo( anexado)?:/m);
  return (corte >= 0 ? pedido.slice(0, corte) : pedido).trim();
};

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ───────────────────────────── quando ─────────────────────────────

const DIAS: Record<string, DiaSemana> = {
  domingo: "dom",
  segunda: "seg",
  terca: "ter",
  quarta: "qua",
  quinta: "qui",
  sexta: "sex",
  sabado: "sab",
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O pedido fala de dia, horário ou repetição? (sem isso, o roteiro é "agora", diga a IA o que disser) */
export function falaDeHorario(texto: string): boolean {
  return /\b(toda|todo|todas|todos|diariamente|semanalmente|mensalmente|amanha|depois de amanha|as \d{1,2}(h|:\d{2}| horas)|\d{1,2}h\d{0,2}\b|\d{1,2}:\d{2}|segunda|terca|quarta|quinta|sexta|sabado|domingo|dia \d{1,2})\b/.test(
    semAcento(texto),
  );
}

function lerHora(t: string): string | undefined {
  const m = /\b(?:as\s+)?(\d{1,2})(?::(\d{2})|h(\d{2})?| horas)\b/.exec(t);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2] ?? m[3] ?? 0);
  return h <= 23 && min <= 59 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : undefined;
}

const dataLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * O agendamento escrito no pedido, pelas palavras ("toda segunda às 9h", "todo dia às 8h",
 * "todo dia 5 às 10h", "amanhã às 14h"). Sem hora, ou sem entender, devolve undefined.
 */
export function lerAgendamento(texto: string, agora = new Date()): Agendamento | undefined {
  const t = semAcento(texto);
  const hora = lerHora(t);
  if (!hora) return undefined;
  const mensal = /\b(?:todo|todos os)\s+(?:mes\s+(?:no\s+)?)?dia\s+(\d{1,2})\b/.exec(t);
  if (mensal && Number(mensal[1]) >= 1 && Number(mensal[1]) <= 31) return { tipo: "mensal", dia: Number(mensal[1]), hora };
  if (/\b(todo dia|todos os dias|diariamente)\b/.test(t)) return { tipo: "semanal", dias: [...DIAS_DA_SEMANA], hora };
  if (/\bdias uteis\b/.test(t)) return { tipo: "semanal", dias: ["seg", "ter", "qua", "qui", "sex"], hora };
  if (/\b(toda|todo|todas|todos)\b/.test(t)) {
    const dias = Object.entries(DIAS)
      .filter(([nome]) => new RegExp(`\\b${nome}s?\\b`).test(t))
      .map(([, d]) => d);
    if (dias.length) return { tipo: "semanal", dias: DIAS_DA_SEMANA.filter((d) => dias.includes(d)), hora };
  }
  if (/\bdepois de amanha\b/.test(t)) return { tipo: "uma_vez", data: dataLocal(new Date(agora.getTime() + 2 * 86_400_000)), hora };
  if (/\bamanha\b/.test(t)) return { tipo: "uma_vez", data: dataLocal(new Date(agora.getTime() + 86_400_000)), hora };
  if (/\bhoje\b/.test(t)) return { tipo: "uma_vez", data: dataLocal(agora), hora };
  return undefined;
}

const AGORA = { tipo: "agora" as const, descricao: "Agora, logo depois de você confirmar (o pedido não marca horário)" };

const POR_EXTENSO: Record<string, string> = { dom: "domingo", seg: "segunda", ter: "terça", qua: "quarta", qui: "quinta", sex: "sexta", sab: "sábado" };

/** O agendamento numa frase para conferir, com os dias por extenso ("Toda segunda às 09:00"). */
export const quandoEmPalavras = (agendamento: Agendamento) =>
  descreverAgendamento(agendamento).replace(/\b(dom|seg|ter|qua|qui|sex|sab)\b/gi, (d) => {
    const cheio = POR_EXTENSO[d.toLowerCase()] ?? d;
    return d[0] === d[0]!.toUpperCase() ? maiuscula(cheio) : cheio;
  });

export function quandoDe(agendamento: Agendamento | undefined): Roteiro["quando"] {
  return agendamento && agendamento.tipo !== "manual" ? { tipo: "agendado", descricao: quandoEmPalavras(agendamento), agendamento } : AGORA;
}

// ───────────────────────────── roteiro simples (sem IA) ─────────────────────────────

const ENVIO = /\b(envi|mand|encaminh|dispar|repass)\w*/i;
const QUER_ANEXO = /\b(anex|original|arquivo|documento)\w*/i;

/** O roteiro pelas palavras do pedido: uma etapa por frase, o envio com o endereço do pedido. */
export function roteiroSimples(pedido: string, anexos: readonly string[] = [], agora = new Date()): Roteiro {
  const completo = textoDaPessoa(pedido) || pedido.trim();
  // As correções feitas em "Corrigir" ajustam as etapas, não viram etapas novas.
  const correcoes = [...completo.matchAll(/^Correção:\s*(.+)$/gim)].map((m) => m[1]!.trim());
  // Etapa 37: as respostas às perguntas do plano também não viram etapas (o planejador usa).
  const texto = completo.replace(/^(Correção|Resposta):.*$/gim, "").trim();
  const enderecos = emailsDoPedido(pedido);
  const frases = texto
    .replace(/\s+/g, " ")
    .split(/\s*(?:,\s*e\s+|;\s*|\.\s+|,?\s+e depois\s+|,?\s+depois\s+|\s+e\s+(?=(?:envie|mande|encaminhe|salve|anexe|responda|compartilhe)\b))/i)
    .map((f) => f.replace(/[.,;:\s]+$/, "").trim())
    .filter((f) => f.length > 2)
    .slice(0, 6);
  const etapas: EtapaDoRoteiro[] = frases.map((f) => {
    const doTexto = emailsNoTexto(f).filter((e) => enderecos.includes(e));
    if (ENVIO.test(f) && (doTexto.length || /e-?mail/i.test(f))) {
      return {
        tipo: "enviar_email",
        descricao: maiuscula(f),
        para: doTexto.length ? doTexto : enderecos,
        anexar: /\b(anex|original)\w*/i.test(f) ? [...anexos] : [],
      };
    }
    const comAnexo = anexos.length && QUER_ANEXO.test(f) ? ` (${anexos.join(", ")})` : "";
    return { tipo: "fazer", descricao: `${maiuscula(f)}${comAnexo}`, para: [], anexar: [] };
  });
  if (!etapas.length) etapas.push({ tipo: "fazer", descricao: maiuscula(texto.slice(0, 200)) || "Atender ao pedido", para: [], anexar: [] });
  for (const c of correcoes) {
    const envios = etapas.filter((e) => e.tipo === "enviar_email");
    if (envios.length && anexos.length && /\b(anex|original)\w*/i.test(c) && !/\bn[ãa]o\b/i.test(c)) {
      for (const e of envios) e.anexar = [...anexos];
    } else if (etapas.length < 6) {
      etapas.push({ tipo: "fazer", descricao: `Ajuste pedido: ${c}`, para: [], anexar: [] });
    }
  }
  const duvidas: string[] = [];
  if (enderecos.length && !etapas.some((e) => e.tipo === "enviar_email")) {
    duvidas.push(`O pedido cita ${enderecos.join(", ")}. Enviar o resultado para esse endereço?`);
  }
  const agendamento = falaDeHorario(texto) ? lerAgendamento(texto, agora) : undefined;
  if (falaDeHorario(texto) && !agendamento && /\b(toda|todo|todas|todos|diariamente|amanh)/i.test(semAcento(texto))) {
    duvidas.push("O pedido fala em repetir ou num dia, mas não entendi o horário. Diga o dia e a hora (ex.: toda segunda às 9h).");
  }
  return Roteiro.parse({
    titulo: tituloCurto(etapas[0]!.descricao),
    etapas,
    quando: quandoDe(agendamento),
    duvidas,
    origem: "simples",
  });
}

const tituloCurto = (s: string) => (s.length <= 70 ? s : `${s.slice(0, 70).replace(/\s+\S*$/, "")}…`);

// ───────────────────────────── roteiro com a IA ─────────────────────────────

const NOMES_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/**
 * `receitas` (D38, D82): no "automático", a IA também diz a receita de cada etapa e o que depende
 * do quê. Sem elas (a receita já foi escolhida), o roteiro é só o quê e quando.
 */
export function instrucoesDoRoteiro(anexos: readonly string[], agora = new Date(), receitas?: Catalogo): string {
  const comReceitas = receitas
    ? [
        "",
        "As receitas de trabalho (id: o que faz):",
        ...[...receitas.values()].map(
          (c) =>
            `- ${c.id} (${c.nome}): ${c.descricao}${c.ferramentas.includes("buscar_web") ? " Pesquisa na web." : ""}${c.ferramentas.includes("enviar_email") ? " Envia e-mails." : ""}`,
        ),
        "- receita: a de cada etapa (o id da lista). Prefira UMA receita para o pedido todo; divida só quando o pedido junta trabalhos de áreas diferentes. O envio de e-mail é da receita que \"Envia e-mails\".",
        // Etapa 22: sem isso, quem escreve inventava os fatos (modelos, preços) e a revisão barrava o envio.
        "- Se o pedido precisa de fatos de fora (produtos, modelos, preços, links, dados atuais) que não vieram no pedido nem nos anexos, e a receita do trabalho não \"Pesquisa na web\", comece com uma etapa de pesquisa com a receita que \"Pesquisa na web\"; a etapa seguinte usa só o que a pesquisa confirmou.",
        "- depende_de: os números das etapas cujo resultado esta etapa usa (a primeira: []). Etapas que não dependem uma da outra rodam ao mesmo tempo.",
      ]
    : [];
  return [
    "Você monta o ROTEIRO de um pedido feito ao HUD de Criação: como o pedido foi entendido, em etapas, para a pessoa conferir antes de começar. Não faça o trabalho: só o roteiro.",
    `Hoje é ${NOMES_DIA[agora.getDay()]}, ${dataLocal(agora)}.`,
    `Arquivos anexados ao pedido: ${anexos.length ? anexos.join(", ") : "nenhum"}.`,
    "",
    "Regras:",
    "- Etapas curtas, no infinitivo e na ordem (ex.: \"Resumir o documento anexado\", \"Enviar o resumo por e-mail\"). Use o mínimo de etapas (1 a 4).",
    "- tipo \"enviar_email\" só quando o pedido manda enviar ou mandar por e-mail. Em \"para\", só endereços escritos no pedido; nunca invente. Em \"anexar\", os arquivos anexados que o pedido manda anexar no e-mail.",
    "- quando: \"agora\", a não ser que o pedido diga dia, horário ou repetição. Para agendar, o agendamento é um destes:",
    '  {"tipo":"semanal","dias":["seg","qua"],"hora":"09:00"} (dias: dom, seg, ter, qua, qui, sex, sab)',
    '  {"tipo":"mensal","dia":5,"hora":"10:00"} ou {"tipo":"uma_vez","data":"AAAA-MM-DD","hora":"14:00"}',
    "- duvidas: só o que estiver de fato ambíguo ou faltando para fazer o pedido, como pergunta curta (no máximo 3). Sem dúvida, lista vazia.",
    ...comReceitas,
    "",
    "Responda SÓ com um JSON, sem texto em volta:",
    receitas
      ? '{"titulo":"…","etapas":[{"tipo":"fazer","descricao":"…","receita":"pesquisador","depende_de":[]},{"tipo":"enviar_email","descricao":"…","para":["…"],"anexar":[],"receita":"assistente-geral","depende_de":[1]}],"quando":{"tipo":"agora"},"duvidas":[]}'
      : '{"titulo":"…","etapas":[{"tipo":"fazer","descricao":"…"},{"tipo":"enviar_email","descricao":"…","para":["…"],"anexar":[]}],"quando":{"tipo":"agora"},"duvidas":[]}',
  ].join("\n");
}

const RoteiroDaIa = z.object({
  titulo: z.string().trim().min(1).catch("Pedido"),
  etapas: z
    .array(
      z.object({
        tipo: z.enum(["fazer", "enviar_email"]).catch("fazer"),
        descricao: z.string().trim().min(1),
        para: z.array(z.string()).catch([]).default([]),
        anexar: z.array(z.string()).catch([]).default([]),
        receita: z.string().trim().optional().catch(undefined),
        // De antes da D82, o roteiro dizia "cargo".
        cargo: z.string().trim().optional().catch(undefined),
        depende_de: z.array(z.coerce.number().int()).optional().catch(undefined),
      }),
    )
    .min(1),
  quando: z
    .object({ tipo: z.enum(["agora", "agendado"]).catch("agora"), agendamento: z.unknown().optional() })
    .catch({ tipo: "agora" })
    .default({ tipo: "agora" }),
  duvidas: z.array(z.string().trim().min(1)).catch([]).default([]),
});

/**
 * Lê o JSON da IA e confere contra o pedido: endereço só do pedido, anexo só se existir,
 * agendamento só se o pedido falar de horário (e válido).
 */
export function lerRoteiro(resposta: string, pedido: string, anexos: readonly string[], agora = new Date(), receitas?: Catalogo): Roteiro {
  const json = resposta.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, "$1");
  let dados: unknown;
  try {
    dados = JSON.parse(json);
  } catch {
    throw new Error("a resposta não é um JSON");
  }
  const r = RoteiroDaIa.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const enderecos = emailsDoPedido(pedido);
  const nomes = new Map(anexos.map((a) => [a.toLowerCase(), a]));
  const duvidas = [...r.data.duvidas];
  // D38: a receita (só as que existem, pelo id ou pelo nome) e de que etapas depende.
  const receitaDe = (c: string | undefined) =>
    c && receitas ? (receitas.get(c)?.id ?? [...receitas.values()].find((x) => x.nome.toLowerCase() === c.toLowerCase())?.id) : undefined;
  const dono = (e: { receita?: string | undefined; cargo?: string | undefined; depende_de?: number[] | undefined }) => {
    const receita = receitaDe(e.receita ?? e.cargo);
    return { ...(receita ? { receita } : {}), ...(receitas && e.depende_de ? { depende_de: e.depende_de.filter((n) => n >= 1 && n <= 8) } : {}) };
  };
  const etapas: EtapaDoRoteiro[] = r.data.etapas.slice(0, 6).map((e) => {
    if (e.tipo !== "enviar_email") return { tipo: "fazer", descricao: e.descricao, para: [], anexar: [], ...dono(e) };
    const para = e.para.map((p) => p.trim().toLowerCase()).filter((p) => enderecos.includes(p));
    const final = para.length ? para : enderecos;
    if (!final.length) duvidas.push("Para qual endereço de e-mail enviar?");
    return {
      tipo: "enviar_email",
      descricao: e.descricao,
      para: final,
      anexar: e.anexar.flatMap((a) => (nomes.has(a.trim().toLowerCase()) ? [nomes.get(a.trim().toLowerCase())!] : [])),
      ...dono(e),
    };
  });
  const textoPessoa = textoDaPessoa(pedido);
  let agendamento: Agendamento | undefined;
  if (r.data.quando.tipo === "agendado" && falaDeHorario(textoPessoa)) {
    const lido = Agendamento.safeParse(r.data.quando.agendamento);
    agendamento = lido.success ? lido.data : lerAgendamento(textoPessoa, agora);
    if (!agendamento) duvidas.push("Não entendi o horário. Diga o dia e a hora (ex.: toda segunda às 9h).");
  }
  // A IA disse "agora", mas o pedido tem um horário que dá para ler: oferece em vez de perder.
  const sugerido = !agendamento && falaDeHorario(textoPessoa) ? lerAgendamento(textoPessoa, agora) : undefined;
  return Roteiro.parse({
    titulo: tituloCurto(r.data.titulo),
    etapas,
    quando: { ...quandoDe(agendamento), ...(sugerido ? { sugerido } : {}) },
    duvidas: [...new Set(duvidas)].slice(0, 4),
    origem: "ia",
  });
}

export interface OpcoesRoteiro {
  provedor: Provedor;
  chave: string;
  modelo: string;
  pedido: string;
  anexos: readonly string[];
  buscar?: Buscar;
  sinal?: AbortSignal;
  agora?: Date;
  /** No "automático" (D38): a IA também diz a receita de cada etapa. */
  receitas?: Catalogo | undefined;
  /** D39: a conversa por outro caminho (o Claude pela API, no hub). */
  conversar?: ConversaExterna | undefined;
}

/** O roteiro com a IA principal (até 2 tentativas). Lança ErroMotor se não sair. */
export async function montarRoteiro(op: OpcoesRoteiro): Promise<Roteiro> {
  const agora = op.agora ?? new Date();
  // Modelos que "pensam" (qwen3) respondem muito mais rápido sem pensar: um roteiro não precisa.
  const semPensar = /qwen3/i.test(op.modelo) ? " /no_think" : "";
  const mensagens: MensagemChat[] = [
    { role: "system", content: instrucoesDoRoteiro(op.anexos, agora, op.receitas) },
    { role: "user", content: `${textoDaPessoa(op.pedido) || op.pedido}${semPensar}` },
  ];
  const opcoes = { ...(op.buscar ? { buscar: op.buscar } : {}), ...(op.sinal ? { sinal: op.sinal } : {}) };
  let problema = "";
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    const resposta = op.conversar ? await op.conversar(op.modelo, mensagensSimples(mensagens)) : await conversar(op.provedor, op.chave, op.modelo, mensagens, opcoes);
    try {
      return lerRoteiro(resposta.texto, op.pedido, op.anexos, agora, op.receitas);
    } catch (erro) {
      problema = erro instanceof Error ? erro.message : String(erro);
      mensagens.push({ role: "assistant", content: resposta.texto }, { role: "user", content: `Problema: ${problema}. Responda de novo, só com o JSON.` });
    }
  }
  throw new ErroMotor("resposta", `A IA não conseguiu montar o roteiro (${problema}).`);
}

// ───────────────────────────── depois: conferir e agendar ─────────────────────────────

/**
 * As etapas de envio que não aconteceram: para cada etapa "enviar_email", um e-mail enviado
 * de verdade (a ferramenta deu certo) para cada endereço da etapa.
 */
export function etapasNaoFeitas(
  roteiro: Roteiro,
  usos: readonly { ferramenta: string; argumentos: Record<string, unknown>; ok: boolean }[],
  /** No trabalho dividido (D38): só as etapas deste bloco. */
  partes?: readonly number[],
): { numero: number; etapa: EtapaDoRoteiro }[] {
  const enviados = usos.filter((u) => u.ferramenta === "enviar_email" && u.ok).flatMap((u) => emailsNoTexto(String(u.argumentos.para ?? "")));
  const algum = usos.some((u) => u.ferramenta === "enviar_email" && u.ok);
  return roteiro.etapas.flatMap((etapa, i) => {
    if (etapa.tipo !== "enviar_email" || (partes && !partes.includes(i + 1))) return [];
    const feita = etapa.para.length ? etapa.para.every((p) => enviados.includes(p.toLowerCase())) : algum;
    return feita ? [] : [{ numero: i + 1, etapa }];
  });
}

/**
 * Um pedido agendado vira uma tarefa própria (D37): a parte → o resultado, com o pedido e o
 * roteiro como instrução fixa da parte (não há material novo a cada vez).
 */
/**
 * `opcoes.planoNaTarefa` (Etapa 38): o plano fica guardado na tarefa e entra em cada execução
 * ("Roteiro do pedido"); as instruções levam só o pedido, sem repetir as etapas.
 */
export function modeloDoRoteiro(roteiro: Roteiro, receita: string, pedido: string, opcoes: { planoNaTarefa?: boolean } = {}): Modelo {
  const etapas = roteiro.etapas.map((e, i) => `${i + 1}. ${e.descricao}${e.para.length ? ` (para ${e.para.join(", ")})` : ""}`);
  // Etapa 37: "use o Claude" vale para a parte (a mesma IA em todas as etapas).
  const trabalho = roteiro.etapas.filter((e) => e.tipo !== "enviar_email");
  const motor = trabalho[0]?.motor && trabalho.every((e) => e.motor?.provedor === trabalho[0]!.motor!.provedor && e.motor.modelo === trabalho[0]!.motor!.modelo) ? trabalho[0].motor : undefined;
  return {
    id: "roteiro",
    nome: roteiro.titulo,
    descricao: roteiro.quando.descricao,
    receita,
    agendamento: roteiro.quando.agendamento ?? { tipo: "manual" },
    etapas: [
      {
        id: "trabalho",
        tipo: "parte",
        receita,
        titulo: roteiro.titulo,
        instrucoes: opcoes.planoNaTarefa ? textoDaPessoa(pedido) || pedido : `${textoDaPessoa(pedido) || pedido}\n\nRoteiro confirmado:\n${etapas.join("\n")}`,
        de: [],
        ...(motor ? { motor } : {}),
      },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto", de: ["trabalho"] },
    ],
  };
}

/** D53: os endereços dos envios do roteiro (o que a pessoa aprova ao clicar em "Agendar"). */
export const enviosDoRoteiro = (roteiro: Roteiro): string[] => [
  ...new Set(roteiro.etapas.filter((e) => e.tipo === "enviar_email").flatMap((e) => e.para.map((p) => p.trim().toLowerCase()).filter(Boolean))),
];
