/**
 * Etapa 37 (§3 e §4 do plano da v0.5): o planejador do hub, sem IA.
 *
 * - **O molde do relatório de dados.** O pedido do §3 ("puxe os dados da minha planilha de vendas
 *   toda segunda-feira, atualize os gráficos dos reports semanais e gere uma apresentação em PDF com
 *   os dados e os insights") vira sempre os mesmos passos: ler a planilha, calcular, fazer os
 *   gráficos, escrever os insights e montar o PDF nos Resultados. Os números ficam com as
 *   ferramentas do hub (D87), e a IA só escreve.
 * - **Poucas perguntas, juntas, e só o que impede o plano** (no máximo 3): onde está a planilha,
 *   atualizar um arquivo ou fazer um novo, que horas. A resposta vira uma linha no pedido
 *   ("Resposta: …"), e o plano é refeito com ela.
 * - **Mudar falando:** "faça às 9h", "toda sexta", "mande também para ana@empresa.com", "sem os
 *   gráficos", "use o Claude nos insights".
 */
import { type Agendamento, DIAS_DA_SEMANA, type DiaSemana, type EtapaDoRoteiro, type Motor, type PerguntaDoPlano, Roteiro } from "./esquema";
import { PROVEDORES, type Provedor } from "./ia";
import { emailsDoPedido, emailsNoTexto } from "./markdown";
import { falaDeHorario, lerAgendamento, quandoDe, roteiroSimples } from "./roteiro";

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** O pedido em partes: o que a pessoa escreveu (sem os anexos), as respostas e as correções. */
export function partesDoPedido(pedido: string): { texto: string; respostas: string[]; correcoes: string[] } {
  const corte = pedido.search(/^### Arquivo( anexado)?:/m);
  const completo = (corte >= 0 ? pedido.slice(0, corte) : pedido).trim() || pedido.trim();
  const respostas = [...completo.matchAll(/^Resposta:\s*(.+)$/gim)].map((m) => m[1]!.trim());
  const correcoes = [...completo.matchAll(/^Correção:\s*(.+)$/gim)].map((m) => m[1]!.trim());
  const texto = completo.replace(/^(Resposta|Correção):.*$/gim, "").trim();
  return { texto, respostas, correcoes };
}

/** A linha que a resposta põe no pedido. `opcao`: a escolhida (nas perguntas de escolha). */
export function linhaDaResposta(pergunta: PerguntaDoPlano, valor: string, opcao?: number): string | undefined {
  const modelo = pergunta.tipo === "escolha" ? pergunta.opcoes[opcao ?? -1]?.resposta : pergunta.resposta;
  if (!modelo) return undefined;
  const v = valor.trim().replace(/\s+/g, " ");
  if (modelo.includes("{valor}") && !v) return undefined;
  return `Resposta: ${modelo.replace("{valor}", v)}`;
}

// ───────────────────────────── quando ─────────────────────────────

const DIAS_POR_EXTENSO: [RegExp, string][] = [
  [/\bsegundas?\b/, "segunda"],
  [/\bterc[ao]s?\b|\bterca\b/, "terça"],
  [/\bquartas?\b/, "quarta"],
  [/\bquintas?\b/, "quinta"],
  [/\bsextas?\b/, "sexta"],
  [/\bsabados?\b/, "sábado"],
  [/\bdomingos?\b/, "domingo"],
];

/** "na segunda", "todo dia", "no dia 5": para perguntar o horário que falta. */
function quandoSemHora(texto: string): string | undefined {
  const t = semAcento(texto);
  if (!falaDeHorario(texto) || lerAgendamento(texto)) return undefined;
  const mensal = /\b(?:todo|todos os)\s+(?:mes\s+(?:no\s+)?)?dia\s+(\d{1,2})\b/.exec(t);
  if (mensal) return `no dia ${mensal[1]}`;
  if (/\b(todo dia|todos os dias|diariamente)\b/.test(t)) return "todo dia";
  if (/\bdias uteis\b/.test(t)) return "nos dias úteis";
  const dias = DIAS_POR_EXTENSO.filter(([re]) => re.test(t)).map(([, nome]) => nome);
  if (dias.length === 1) return `${dias[0] === "sábado" || dias[0] === "domingo" ? "no" : "na"} ${dias[0]}`;
  if (dias.length > 1) return "nesses dias";
  if (/\bdepois de amanha\b/.test(t)) return "depois de amanhã";
  if (/\bamanha\b/.test(t)) return "amanhã";
  return undefined;
}

const PERGUNTA_HORA = (quando: string): PerguntaDoPlano => ({
  id: "hora",
  texto: `Que horas ${quando}?`,
  tipo: "hora",
  resposta: "às {valor}",
  opcoes: [],
});

/** O agendamento do texto com as respostas ("Resposta: às 08:00" completa "toda segunda"). */
function agendamentoDe(texto: string, respostas: readonly string[], agora: Date): Agendamento | undefined {
  const tudo = [texto, ...respostas].join("\n");
  return falaDeHorario(tudo) ? lerAgendamento(tudo, agora) : undefined;
}

// ───────────────────────────── o molde do relatório de dados ─────────────────────────────

const PEDE_DADOS = /\b(planilhas?|dados|vendas|numeros|xlsx|csv|excel)\b/;
const PEDE_SAIDA = /\b(grafic\w*|reports?|relatorios?|apresentac\w*|slides?|dashboard|pdf)\b/;

/** O caminho ou o link da planilha escrito no pedido ou na resposta. */
function fonteDaPlanilha(texto: string, respostas: readonly string[], anexos: readonly string[]): { nome?: string; onde: string } | undefined {
  const resposta = respostas.map((r) => /^a planilha está em\s+(.+)$/i.exec(r)?.[1]?.trim()).find(Boolean);
  const link = /(https?:\/\/(?:docs|drive)\.google\.com\/\S+|\bdrive:\s*[\w-]{10,})/i.exec([resposta ?? "", texto].join(" "))?.[1];
  if (link && (!resposta || resposta.includes(link))) return { onde: "Google Drive" };
  const caminho =
    resposta ??
    /((?:[A-Za-z]:\\|~\/|\/)[^\s"'<>|]*\.(?:xlsx|xls|csv|ods))/i.exec(texto)?.[1] ??
    /\b([\w.-]+\.(?:xlsx|xls|csv|ods))\b/i.exec(texto)?.[1];
  if (caminho) {
    const nome = caminho.split(/[\\/]/).at(-1)!.trim();
    return { nome, onde: "no computador" };
  }
  const anexo = anexos.find((a) => /\.(xlsx|xls|csv|ods)$/i.test(a));
  return anexo ? { nome: anexo, onde: "anexada" } : undefined;
}

const PERIODOS: [RegExp, { calcular: string; cada: string }][] = [
  [/\b(semana\w*|semanal|semanais|toda (segunda|terca|quarta|quinta|sexta|sabado|domingo))\b/, { calcular: "Calcular os totais da semana e comparar com a anterior", cada: "semana" }],
  [/\b(mes|mensal|mensais|todo dia \d{1,2}|todo mes)\b/, { calcular: "Calcular os totais do mês e comparar com o anterior", cada: "mês" }],
  [/\b(diari\w*|todo dia|todos os dias|do dia)\b/, { calcular: "Calcular os totais do dia e comparar com o anterior", cada: "dia" }],
];

/** "Reports semanais", "Relatório mensal": como o pedido chama o que sai (vira a pasta nos Resultados). */
function nomeDaSaida(texto: string): string | undefined {
  const m = /\b(reports?|relat[óo]rios?|apresenta[çc](?:ão|ões|ao|oes))(\s+(?:semanais|semanal|mensais|mensal|di[áa]rios?|de\s+[\p{L}]+))?/iu.exec(texto);
  return m ? maiuscula(`${m[1]}${m[2] ?? ""}`.toLowerCase()) : undefined;
}

/**
 * O pedido de relatório de dados (§3): uma planilha que vira gráficos, insights e um PDF. Sem
 * planilha e sem saída (gráfico, relatório, apresentação, PDF), não é este molde: devolve undefined.
 */
export function roteiroDeRelatorio(pedido: string, anexos: readonly string[] = [], agora = new Date()): Roteiro | undefined {
  const { texto, respostas } = partesDoPedido(pedido);
  const t = semAcento(texto);
  if (!PEDE_DADOS.test(t) || !PEDE_SAIDA.test(t) || !/\b(planilhas?|xlsx|csv|excel|drive)\b/.test(t)) return undefined;

  const deQue = /\bplanilhas?\s+(de|do|da|dos|das)\s+([\p{L}\d]+)/iu.exec(texto);
  const daPlanilha = deQue ? ` ${deQue[1]!.toLowerCase()} ${deQue[2]!.toLowerCase()}` : "";
  const fonte = fonteDaPlanilha(texto, respostas, anexos);
  const periodo = PERIODOS.find(([re]) => re.test(t))?.[1];
  const apresentacao = /\b(apresentac\w*|slides?)\b/.test(t);
  const pasta = nomeDaSaida(texto) ?? (apresentacao ? "Apresentações" : "Relatórios");
  const atualizar = respostas.map((r) => /^atualize o arquivo\s+(.+)$/i.exec(r)?.[1]?.trim()).find(Boolean);
  const enderecos = emailsDoPedido(pedido);
  const envia = /\b(envi|mand|encaminh|dispar)\w*\b[^.!?\n]{0,60}\be-?mail/.test(t) || enderecos.length > 0;

  const etapas: EtapaDoRoteiro[] = [];
  const fazer = (descricao: string) => etapas.push({ tipo: "fazer", descricao, para: [], anexar: [], receita: "analista-dados" });
  fazer(
    fonte?.nome
      ? `Ler a planilha "${fonte.nome}" (${fonte.onde})`
      : fonte
        ? `Ler a planilha${daPlanilha} (${fonte.onde})`
        : `Ler a planilha${daPlanilha}`,
  );
  fazer(periodo?.calcular ?? "Calcular os totais");
  if (/\bgrafic/.test(t) || apresentacao) fazer("Fazer os gráficos");
  if (/\b(insights?|analis\w*|conclus\w*|coment\w*|tendenc\w*|destaques?)\b/.test(t)) fazer("Escrever os insights");
  const formato = apresentacao ? "a apresentação em PDF" : /\b(word|docx)\b/.test(t) ? "o relatório em Word" : "o relatório em PDF";
  fazer(atualizar ? `Montar ${formato} e atualizar o arquivo ${atualizar.split(/[\\/]/).at(-1)}` : `Montar ${formato} e guardar em Resultados › ${pasta}`);
  if (envia) {
    etapas.push({
      tipo: "enviar_email",
      descricao: `Enviar ${apresentacao ? "a apresentação" : "o relatório"} por e-mail${enderecos.length ? ` para ${enderecos.join(", ")}` : ""}`,
      para: enderecos,
      anexar: [],
      receita: "analista-dados",
    });
  }

  // As perguntas que impedem o plano, na ordem do §3 (no máximo 3).
  const perguntas: PerguntaDoPlano[] = [];
  if (!fonte) {
    perguntas.push({
      id: "planilha",
      texto: `Onde está a planilha${daPlanilha}?`,
      tipo: "texto",
      dica: "O caminho no computador (ex.: C:\\Vendas\\vendas.xlsx) ou o link do Google Drive",
      resposta: "a planilha está em {valor}",
      opcoes: [],
    });
  }
  const repete = !!periodo && falaDeHorario(texto) && /\b(toda|todo|todas|todos|diariamente|semanalmente|mensalmente)\b/.test(t);
  const jaExiste = /\b(atualiz\w*|refa[cz]\w*)\b[^.!?\n]{0,40}\b(reports?|relatorios?|apresentac\w*|grafic\w*)\b/.test(t);
  if (repete && jaExiste && !atualizar && !respostas.some((r) => /^faça um arquivo novo/i.test(r))) {
    perguntas.push({
      id: "saida",
      texto: `${pasta}: atualizo um arquivo que você já tem ou faço um novo a cada ${periodo!.cada}?`,
      tipo: "escolha",
      opcoes: [
        { rotulo: `Um novo a cada ${periodo!.cada}`, resposta: `faça um arquivo novo a cada ${periodo!.cada}` },
        { rotulo: "Atualizar um arquivo que já tenho", resposta: "atualize o arquivo {valor}", pede: "Qual arquivo? (o caminho no computador)" },
      ],
    });
  }
  const agendamento = agendamentoDe(texto, respostas, agora);
  const semHora = agendamento ? undefined : quandoSemHora(texto);
  if (semHora) perguntas.push(PERGUNTA_HORA(semHora));
  if (envia && !enderecos.length) perguntas.push(PERGUNTA_PARA);

  return Roteiro.parse({
    titulo: `${pasta}${daPlanilha}`,
    etapas,
    quando: quandoDe(agendamento),
    duvidas: [],
    perguntas: perguntas.slice(0, 3),
    origem: "molde",
  });
}

const PERGUNTA_PARA: PerguntaDoPlano = {
  id: "para",
  texto: "Para qual e-mail envio?",
  tipo: "texto",
  dica: "nome@empresa.com",
  resposta: "envie para {valor}",
  opcoes: [],
};

// ───────────────────────────── mudar falando ─────────────────────────────

/** Os nomes das IAs como a pessoa fala ("o Claude Code", "o ChatGPT"); os mais longos primeiro. */
const NOMES_DAS_IAS: [string, Provedor][] = [
  ["claude code", "claude_code"],
  ["antigravity", "antigravity"],
  ["openrouter", "openrouter"],
  ["chatgpt", "codex"],
  ["codex", "codex"],
  ["claude", "claude"],
  ["gemini", "gemini"],
  ["ollama", "ollama"],
  ["mistral", "mistral"],
  ["openai", "openai"],
  ["groq", "groq"],
];

/** Um modelo para a IA citada: o da IA principal, se for a mesma, senão o padrão dela. */
export type ModeloDaIa = (provedor: Provedor) => string | undefined;

const modeloPadrao: ModeloDaIa = (p) => PROVEDORES[p].modeloExtra?.id ?? PROVEDORES[p].recomendados.find((r): r is string => typeof r === "string");

const DIAS_DA_FALA: [RegExp, DiaSemana][] = [
  [/\bsegundas?\b/, "seg"],
  [/\bterc[ao]s?\b/, "ter"],
  [/\bquartas?\b/, "qua"],
  [/\bquintas?\b/, "qui"],
  [/\bsextas?\b/, "sex"],
  [/\bsabados?\b/, "sab"],
  [/\bdomingos?\b/, "dom"],
];

/** "às 9h", "18:30", "às 8 horas" → "09:00" (sem acento, já em minúsculas). */
function horaDaFala(f: string): string | undefined {
  const m = /\b(?:as\s+)?(\d{1,2})(?::(\d{2})|h(\d{2})?| horas)\b/.exec(f);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2] ?? m[3] ?? 0);
  return h <= 23 && min <= 59 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : undefined;
}

/** Etapas que combinam com as palavras ("nos insights" → "Escrever os insights"). */
function etapasCom(roteiro: Roteiro, alvo: string): number[] {
  const palavras = semAcento(alvo)
    .split(/\s+/)
    .filter((w) => w.length > 3 && !/^(etapa|parte|passo)s?$/.test(w))
    .map((w) => w.replace(/s$/, ""));
  if (!palavras.length) return [];
  return roteiro.etapas.flatMap((e, i) => (palavras.some((w) => semAcento(e.descricao).includes(w)) ? [i] : []));
}

/**
 * Aplica uma fala ao plano. Devolve o plano novo e se entendeu alguma coisa (sem entender, quem
 * chamou segue como antes: a IA refaz o plano, ou a fala entra como ajuste).
 */
export function ajustarPorFala(roteiro: Roteiro, fala: string, agora = new Date(), modeloDe: ModeloDaIa = modeloPadrao): { roteiro: Roteiro; entendeu: boolean } {
  const f = semAcento(fala);
  let etapas = roteiro.etapas.map((e) => ({ ...e }));
  let quando = roteiro.quando;
  let entendeu = false;

  // "use o Claude nos insights": a IA das etapas citadas (sem citar, de todas as que não são envio).
  const ia = /\b(?:use|usa|usar|com|pelo|pela|troque para|passe para|quero)\s+(?:o|a)?\s*([a-z ]+?)(?:\s+(?:n[oa]s?|em|para)\s+(.+?))?\s*$/.exec(f.replace(/[.!?]+$/, ""));
  const citada = ia ? NOMES_DAS_IAS.find(([nome]) => ia[1]!.trim() === nome || ia[1]!.trim().startsWith(`${nome} `)) : undefined;
  if (ia && citada) {
    const [, provedor] = citada;
    const motor: Motor = { provedor, modelo: modeloDe(provedor) ?? modeloPadrao(provedor) ?? "padrão" };
    const alvo = ia[2] ? etapasCom({ ...roteiro, etapas }, ia[2]) : [];
    const quais = alvo.length ? alvo : etapas.flatMap((e, i) => (e.tipo === "enviar_email" ? [] : [i]));
    etapas = etapas.map((e, i) => (quais.includes(i) ? { ...e, motor } : e));
    entendeu = true;
  }

  // "mande também para ana@empresa.com": os endereços vão para o envio (ou um envio novo).
  const enderecos = emailsNoTexto(fala);
  if (enderecos.length && /\b(envi|mand|encaminh|para|tambem|inclua|adicione)\w*/.test(f)) {
    const i = etapas.findIndex((e) => e.tipo === "enviar_email");
    if (i >= 0) etapas[i] = { ...etapas[i]!, para: [...new Set([...etapas[i]!.para, ...enderecos])] };
    else etapas.push({ tipo: "enviar_email", descricao: `Enviar o resultado por e-mail para ${enderecos.join(", ")}`, para: enderecos, anexar: [] });
    entendeu = true;
  }

  // "sem os gráficos", "tire os insights": a etapa sai (o envio, só pelo nome dele).
  const tirar = /\b(?:sem|tire|tira|remova|retire|nao precisa d[eoa]s?)\s+(?:o|a|os|as)?\s*(.+)$/.exec(f);
  if (tirar && !enderecos.length) {
    const quais = etapasCom({ ...roteiro, etapas }, tirar[1]!);
    if (quais.length && quais.length < etapas.length) {
      etapas = etapas.filter((_, i) => !quais.includes(i));
      entendeu = true;
    }
  }

  // "faça às 9h", "toda sexta às 18h", "só às sextas": o quando (o que não foi dito, fica).
  if (falaDeHorario(fala) || DIAS_DA_FALA.some(([re]) => re.test(f))) {
    const novo = lerAgendamento(fala, agora);
    const atual = quando.agendamento;
    const hora = horaDaFala(f);
    const dias = DIAS_DA_FALA.filter(([re]) => re.test(f)).map(([, d]) => d);
    if (novo) {
      quando = quandoDe(novo);
      entendeu = true;
    } else if (atual?.tipo === "semanal" && (hora || dias.length)) {
      quando = quandoDe({ tipo: "semanal", dias: dias.length ? DIAS_DA_SEMANA.filter((d) => dias.includes(d)) : atual.dias, hora: hora ?? atual.hora });
      entendeu = true;
    } else if (hora && atual && atual.tipo !== "manual") {
      quando = quandoDe({ ...atual, hora } as Agendamento);
      entendeu = true;
    }
  }

  if (!entendeu) return { roteiro, entendeu };
  const novo = Roteiro.parse({ ...roteiro, etapas: etapas.map(({ depende_de: _d, ...e }) => e), quando });
  return { roteiro: novo, entendeu };
}

// ───────────────────────────── o plano do pedido ─────────────────────────────

/**
 * O plano sem IA: o molde, se o pedido for um conhecido; senão, pelas palavras (D37). As
 * correções que dá para entender ("faça às 9h") entram direto; as outras viram um ajuste, como antes.
 * As perguntas que impedem o plano vêm juntas (no máximo 3).
 */
export function planoDoPedido(pedido: string, anexos: readonly string[] = [], agora = new Date(), modeloDe?: ModeloDaIa): Roteiro {
  const { texto, respostas, correcoes } = partesDoPedido(pedido);
  const molde = roteiroDeRelatorio(pedido, anexos, agora);
  let roteiro: Roteiro;
  if (molde) roteiro = molde;
  else {
    // O simples não sabe das correções que mudam o plano: sem elas, e elas entram abaixo.
    const sem = pedido.replace(/^Correção:.*$/gim, "");
    roteiro = roteiroSimples(sem, anexos, agora);
    // As respostas completam o horário e o endereço do envio.
    const agendamento = agendamentoDe(texto, respostas, agora);
    if (agendamento && roteiro.quando.tipo !== "agendado") roteiro = { ...roteiro, quando: quandoDe(agendamento), duvidas: roteiro.duvidas.filter((d) => !/horário/.test(d)) };
    const perguntas: PerguntaDoPlano[] = [];
    const semHora = agendamento ? undefined : quandoSemHora(texto);
    if (semHora) {
      perguntas.push(PERGUNTA_HORA(semHora));
      roteiro = { ...roteiro, duvidas: roteiro.duvidas.filter((d) => !/horário/.test(d)) };
    }
    if (roteiro.etapas.some((e) => e.tipo === "enviar_email" && !e.para.length)) perguntas.push(PERGUNTA_PARA);
    roteiro = { ...roteiro, perguntas };
  }
  for (const c of correcoes) {
    const ajuste = ajustarPorFala(roteiro, c, agora, modeloDe);
    if (ajuste.entendeu) {
      roteiro = ajuste.roteiro;
      continue;
    }
    // Não entendeu: "anexe o original" vai para os envios; o resto vira um ajuste antes do envio.
    const envio = roteiro.etapas.findIndex((e) => e.tipo === "enviar_email");
    if (envio >= 0 && anexos.length && /\b(anex|original)\w*/i.test(c) && !/\bn[ãa]o\b/i.test(c)) {
      roteiro = { ...roteiro, etapas: roteiro.etapas.map((e) => (e.tipo === "enviar_email" ? { ...e, anexar: [...anexos] } : e)) };
    } else if (roteiro.etapas.length < 8) {
      const ajusteDoPedido: EtapaDoRoteiro = { tipo: "fazer", descricao: `Ajuste pedido: ${c}`, para: [], anexar: [], ...(molde ? { receita: "analista-dados" } : {}) };
      const etapas = [...roteiro.etapas];
      etapas.splice(envio >= 0 ? envio : etapas.length, 0, ajusteDoPedido);
      roteiro = { ...roteiro, etapas: etapas.map(({ depende_de: _d, ...e }) => e) };
    }
  }
  return Roteiro.parse(roteiro);
}

/**
 * O plano da IA (quando ela monta) com o que o planejador já sabe: as correções que ele entende
 * ("use o Claude nos insights") e as perguntas que o plano da IA ainda não resolveu (o horário, o
 * endereço). As dúvidas da IA sobre o mesmo assunto saem, para não perguntar duas vezes.
 */
export function juntarComIa(simples: Roteiro, daIa: Roteiro, pedido: string, agora = new Date(), modeloDe?: ModeloDaIa): Roteiro {
  let roteiro = daIa;
  for (const c of partesDoPedido(pedido).correcoes) {
    const ajuste = ajustarPorFala(roteiro, c, agora, modeloDe);
    if (ajuste.entendeu) roteiro = ajuste.roteiro;
  }
  const perguntas = (simples.perguntas ?? []).filter((p) =>
    p.id === "hora" ? roteiro.quando.tipo !== "agendado" : p.id === "para" ? roteiro.etapas.some((e) => e.tipo === "enviar_email" && !e.para.length) : false,
  );
  const repetida = (d: string) =>
    (perguntas.some((p) => p.id === "hora") && /hor[áa]rio|que horas/i.test(d)) || (perguntas.some((p) => p.id === "para") && /endere[çc]o|e-?mail/i.test(d));
  return Roteiro.parse({ ...roteiro, perguntas, duvidas: roteiro.duvidas.filter((d) => !repetida(d)) });
}

/**
 * Etapa 37 (§4): por que o plano precisa do seu OK. Sem nada na lista, ele pode começar sozinho
 * (a cópia dos arquivos e o "Desfazer" são a rede, D85). `motor`: a IA que vai fazer.
 */
export function riscosDoPlano(roteiro: Roteiro, pedido: string, op: { motor?: Motor | undefined } = {}): string[] {
  const riscos: string[] = [];
  const para = [...new Set(roteiro.etapas.filter((e) => e.tipo === "enviar_email").flatMap((e) => e.para))];
  if (roteiro.etapas.some((e) => e.tipo === "enviar_email")) riscos.push(para.length ? `envia por e-mail para ${para.join(", ")}` : "envia um e-mail");
  if (roteiro.quando.tipo === "agendado") riscos.push(`repete sozinho (${roteiro.quando.descricao.charAt(0).toLowerCase()}${roteiro.quando.descricao.slice(1)})`);
  // O pedido, as correções e as etapas (a da IA pode apagar), sem as negações: "não apague nada"
  // não é risco.
  const { texto, correcoes } = partesDoPedido(pedido);
  const t = semAcento([texto, ...correcoes, ...roteiro.etapas.map((e) => e.descricao)].join("\n"))
    .toLowerCase()
    .replace(/\b(?:nao|sem|nunca|nem)\s+(?:\w+\s+)?(?:apag|exclu|delet|publi|post)\w*/g, "");
  if (/\b(apag\w*|exclu\w*|delet\w*)\b/.test(t)) riscos.push("apaga coisas");
  if (/\b(publi\w*|postar|poste|postem)\b/.test(t)) riscos.push("publica fora do hub");
  if (op.motor && PROVEDORES[op.motor.provedor].plano === "pago") riscos.push(`usa ${PROVEDORES[op.motor.provedor].nome.replace(/\s*\(.*\)$/, "")}, que cobra por uso`);
  return riscos;
}
