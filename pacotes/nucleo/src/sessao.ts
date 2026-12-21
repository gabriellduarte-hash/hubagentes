/**
 * D114: a conversa do hub, como num CLI. A pessoa escreve; a IA da conversa responde ou propõe um
 * plano; o plano vira uma execução com uma ou mais etapas, cada uma numa IA. Tudo o que acontece
 * fica numa lista só de eventos da conversa (o que o painel desenha).
 *
 * Aqui ficam os tipos e as funções puras: o texto que vai para a IA da conversa e para cada etapa,
 * a leitura do plano que ela devolve, e o estado de uma execução a partir dos eventos.
 */
import { z } from "zod";
import { type Agendamento, AnexoDaConversa } from "./esquema";
import { nomeCurto, PROVEDORES, type Provedor, tipoDeIa, viaDoMotor } from "./ia";
import { type Afazer, adaptadorDaIa } from "./motor";
import { NOME_DO_APP } from "./nome";
import { instrucoesDoProjeto } from "./projeto";
import { lerAgendamento } from "./quando";

// ───────────────────────────── os tipos ─────────────────────────────

/** A IA de uma etapa ou da conversa: "auto" deixa o hub escolher; modelo "" = o padrão dela. */
export interface IaEscolhida {
  provedor: Provedor | "auto";
  modelo: string;
}

/** Um endereço de e-mail simples (o resto, o servidor de e-mail confere). */
const UM_EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/**
 * D125: aonde o resultado vai no fim ("Entregar em"). Sem ela, fica só na pasta. `para` é o
 * endereço (até 5, separados por vírgula), o canal do Slack ou a página do Notion. `pessoa`: ela
 * escolheu no plano (o endereço conta como escrito por ela, como numa mensagem).
 */
export const EntregaDoPlano = z
  .object({
    canal: z.enum(["email", "slack", "notion"]),
    para: z.string().trim().min(1, "Diga para onde vai.").max(300, "O destino passa de 300 caracteres."),
    pessoa: z.boolean().optional(),
  })
  .superRefine((x, ctx) => {
    if (x.canal !== "email") return;
    const enderecos = enderecosDaEntrega(x);
    if (!enderecos.length || enderecos.length > 5 || !enderecos.every((e) => UM_EMAIL.test(e))) {
      ctx.addIssue({ code: "custom", message: "Escreva de 1 a 5 endereços de e-mail, separados por vírgula." });
    }
  });
export type EntregaDoPlano = z.infer<typeof EntregaDoPlano>;

/** Os endereços de uma entrega por e-mail (vazio nos outros canais). */
export function enderecosDaEntrega(x: Pick<EntregaDoPlano, "canal" | "para">): string[] {
  return x.canal === "email" ? x.para.split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean) : [];
}

/** "por e-mail para ana@x.com", "no Slack, em #vendas", "no Notion, em Relatórios". */
export function descreverEntrega(x: Pick<EntregaDoPlano, "canal" | "para">): string {
  if (x.canal === "email") return `por e-mail para ${enderecosDaEntrega(x).join(", ")}`;
  return x.canal === "slack" ? `no Slack, em ${x.para}` : `no Notion, em ${x.para}`;
}

export interface EtapaDoPlano {
  id: string;
  titulo: string;
  descricao: string;
  /** As etapas que terminam antes desta. Vazio: começa junto com as outras sem dependência. */
  depois_de: string[];
  ia: Provedor | "auto";
  /** "" = o modelo padrão da IA (ou o automático). */
  modelo: string;
  /** D125: a última etapa, a que entrega o resultado onde a pessoa escolheu. */
  entrega?: EntregaDoPlano | undefined;
}

export interface PlanoDaSessao {
  id: string;
  titulo: string;
  /** O que a IA vai entregar, numa ou duas frases, na primeira pessoa. */
  resumo: string;
  /** O horário como a pessoa disse ("toda segunda às 8h"). */
  quando?: string | undefined;
  agendamento?: Agendamento | undefined;
  /** D120: em vez de um horário, o plano roda quando algo acontece (um arquivo novo, por exemplo). */
  gatilho?: GatilhoDaSessao | undefined;
  etapas: EtapaDoPlano[];
  /** proposto: espera a pessoa; aprovado: virou execução ou agendamento; trocado: outro plano veio no lugar. */
  estado: "proposto" | "aprovado" | "trocado";
}

export interface Sessao {
  id: string;
  titulo: string;
  /** D118: quem deu o nome: a pessoa (o hub não mexe mais) ou a IA. Sem isto, saiu do pedido. */
  nome_de?: "pessoa" | "ia" | undefined;
  /** A pasta de trabalho (absoluta). Sem ela, o hub usa uma pasta da conversa em Resultados. */
  pasta?: string | undefined;
  /** D118: a pasta que o hub criou para a conversa. Fica a mesma quando o nome muda. */
  pasta_do_hub?: string | undefined;
  criada_em: string;
  atualizada_em: string;
  /** A IA da conversa (o seletor do campo). Sem ela, a principal. */
  ia?: { provedor: Provedor; modelo: string } | undefined;
  /** A tarefa que repete: o plano aprovado roda neste horário. */
  agendamento?: Agendamento | undefined;
  fuso?: string | undefined;
  /** D120: quando o trabalho começa sozinho, escolhido antes do plano (o "Programar" do projeto). */
  programar?: { agendamento?: Agendamento | undefined; gatilho?: GatilhoDaSessao | undefined } | undefined;
  /** O plano que o agendamento e os gatilhos rodam. */
  plano?: string | undefined;
  /** Pausada: o agendamento e os gatilhos não disparam. */
  ativa: boolean;
  /** D115: "Permitir tudo nesta conversa": as pastas e os comandos passam sem perguntar (enviar ainda pergunta). */
  liberada?: boolean | undefined;
  /** Quantas execuções já começaram (o "execução #4"). */
  execucoes: number;
  /** Até quando o agendamento já foi conferido (os horários depois disso ainda vão rodar). */
  ultima_agenda?: string | undefined;
}

export type MotivoDaExecucao = "voce" | "agenda" | "gatilho" | "mcp";
export type FimDaExecucao = "feita" | "falhou" | "parada";

export interface MudancasDaEtapa {
  /** O id para o "Desfazer". */
  copia: string;
  /** A pasta e as fotos de antes e de depois (o que o "Desfazer" volta). */
  pasta: string;
  antes: string;
  depois: string;
  total: number;
  /** Os arquivos mudados (os primeiros), com +/- quando o hub conta. */
  arquivos: { caminho: string; tipo: "criado" | "mudou" | "apagado"; mais?: number; menos?: number }[];
  /** Os que outra etapa, rodando ao mesmo tempo na mesma pasta, escreveu: ficam fora deste "Desfazer". */
  sem?: string[] | undefined;
}

/** Aonde a pessoa vai para resolver: "conectar" é a página IAs; "ferramentas", a dos conectores (D117). */
export type OndeResolver = "conectar" | "ferramentas";

export type DadosDoEventoDaSessao =
  | { tipo: "voce"; texto: string; arquivos?: AnexoDaConversa[] | undefined }
  | { tipo: "ia"; texto: string; via: string; provedor: Provedor; modelo: string; erro?: string | undefined }
  | { tipo: "plano"; plano: PlanoDaSessao; via: string }
  /** D124: `de_fora`, o disparo trouxe texto de fora (um e-mail, um webhook): o "Permitir tudo" não vale. */
  | { tipo: "execucao"; execucao: string; n: number; plano: string; motivo: MotivoDaExecucao; detalhe?: string | undefined; de_fora?: boolean | undefined }
  | { tipo: "etapa"; execucao: string; etapa: string; provedor: Provedor; modelo: string; via: string; escolha?: string | undefined; retomada?: boolean | undefined }
  | {
      tipo: "acao";
      execucao: string;
      etapa: string;
      resumo: string;
      equivalente: string;
      alvo?: string | undefined;
      saida?: string | undefined;
      mais?: number | undefined;
      menos?: number | undefined;
      ok: boolean;
      sem_pedir?: boolean | undefined;
      /** D115: o comando inteiro, quando o resumo não mostra tudo. */
      detalhe?: string | undefined;
    }
  | { tipo: "afazeres"; execucao: string; etapa: string; itens: Afazer[] }
  | {
      tipo: "pedido";
      pedido: string;
      execucao?: string | undefined;
      etapa?: string | undefined;
      verbo: string;
      caminho: string;
      motivo: string;
      detalhe?: string | undefined;
      alerta?: string | undefined;
      /** D115: algo sai do computador: responde um por um (sem o "Permitir tudo nesta conversa"). */
      sai?: boolean | undefined;
    }
  /** `tudo`: a pessoa liberou a conversa inteira ("Permitir tudo nesta conversa"). */
  | { tipo: "decisao"; pedido: string; permitiu: boolean; tudo?: boolean | undefined }
  | { tipo: "recado"; execucao: string; texto: string }
  | { tipo: "entrega"; execucao: string; etapa: string; texto: string; ms: number; mudancas?: MudancasDaEtapa | undefined }
  /**
   * A etapa parou e espera a pessoa. D115: também quando a IA disse que não concluiu (`texto`: o que
   * ela escreveu). `ir`: onde resolver ("conectar": falta uma IA; "ferramentas": falta um conector).
   */
  | { tipo: "falha"; execucao: string; etapa: string; mensagem: string; erro?: string | undefined; texto?: string | undefined; mudancas?: MudancasDaEtapa | undefined; ir?: OndeResolver | undefined }
  | { tipo: "fim"; execucao: string; estado: FimDaExecucao; ms: number }
  /** D126: `arquivos`, só estes foram desfeitos (o resto da cópia fica). Sem ele, a cópia inteira. */
  | { tipo: "desfeito"; copia: string; texto: string; arquivos?: string[] | undefined }
  /** `mudancas`: o que uma tentativa interrompida já tinha mudado (com o "Desfazer" dela). */
  | { tipo: "nota"; texto: string; execucao?: string | undefined; etapa?: string | undefined; mudancas?: MudancasDaEtapa | undefined; ir?: OndeResolver | undefined };

export type TipoDeEventoDaSessao = DadosDoEventoDaSessao["tipo"];
export type EventoDaSessao = DadosDoEventoDaSessao & { id: string; seq: number; em: string };
export type EventoDaSessaoDe<T extends TipoDeEventoDaSessao> = Extract<EventoDaSessao, { tipo: T }>;

// ───────────────────────────── os limites ─────────────────────────────

export const LIMITES_DA_SESSAO = {
  /** O tamanho máximo do que a pessoa escreve. */
  mensagem: 20_000,
  /** O texto dos arquivos de uma mensagem. */
  arquivos: 60_000,
  /** Quanto da conversa vai para a IA, em caracteres (do fim para o começo). */
  historico: 60_000,
  /** O mesmo, para os modelos com pouco espaço (os do computador e as chaves grátis). */
  historicoCurto: 16_000,
  /** O texto de cada entrega anterior que vai para a próxima etapa. */
  entrega: 6_000,
  etapas: 8,
} as const;

// ───────────────────────────── a entrega de uma etapa ─────────────────────────────

/**
 * D115: o texto de uma etapa. A IA que não conseguiu terminar diz o que faltou entre
 * <nao_concluida> e </nao_concluida>: a etapa espera a pessoa, em vez de aparecer como feita.
 */
export function lerEntrega(texto: string): { texto: string; faltou?: string | undefined } {
  const semMotivo = "A IA disse que não terminou, sem dizer o motivo.";
  const marcada = /<n[aã]o_conclu[ií]d[ao]>\s*([\s\S]*?)\s*(?:<\/n[aã]o_conclu[ií]d[ao]>|$)/i.exec(texto);
  if (marcada) {
    const faltou = marcada[1]!.trim() || semMotivo;
    const resto = `${texto.slice(0, marcada.index)}${texto.slice(marcada.index + marcada[0].length)}`.trim();
    return { texto: resto, faltou };
  }
  // Sem a marca, mas começando por "Etapa não concluída: …".
  const escrita = /^[\s#*_>]*(?:a\s+)?etapa\s+n[ãa]o\s+(?:foi\s+)?conclu[íi]da\b[\s*_:.—–-]*([^\n]*)/i.exec(texto);
  if (escrita) {
    const depois = texto.slice(escrita[0].length).split("\n").find((l) => l.trim());
    return { texto: texto.trim(), faltou: escrita[1]!.trim() || depois?.trim() || semMotivo };
  }
  return { texto: texto.trim() };
}

// ───────────────────────────── o plano ─────────────────────────────

const PlanoDaIa = z.object({
  titulo: z.string().trim().min(1).max(200),
  resumo: z.string().trim().max(1_000).default(""),
  quando: z.string().trim().max(200).optional().nullable(),
  /** D122: "quando chegar um .csv em Downloads". Um campo estranho não derruba o plano. */
  gatilho: z
    .object({ pasta: z.string().trim().max(1_000).optional().nullable(), padrao: z.string().trim().max(200).optional().nullable() })
    .optional()
    .nullable()
    .catch(undefined),
  /** D125: "e me mande por e-mail". Um destino estranho não derruba o plano: só não vira etapa. */
  entregar: z.unknown().optional(),
  etapas: z
    .array(
      z.object({
        titulo: z.string().trim().min(1).max(200),
        descricao: z.string().trim().max(2_000).default(""),
        depois_de: z.array(z.union([z.number().int(), z.string()])).optional().nullable(),
      }),
    )
    .min(1),
});

/** O texto da IA da conversa: uma resposta, ou um plano dentro de <plano>…</plano>. */
export type LeituraDaResposta = { tipo: "texto"; texto: string } | { tipo: "plano"; plano: Omit<PlanoDaSessao, "id" | "estado">; antes: string };

/** Acha o JSON do plano: entre <plano> e </plano>, ou num bloco ```json com "etapas". */
function jsonDoPlano(texto: string): { json: string; antes: string } | undefined {
  const marcado = /<plano>\s*([\s\S]*?)\s*(?:<\/plano>|$)/i.exec(texto);
  if (marcado) return { json: marcado[1]!.replace(/^```(?:json)?\s*|\s*```$/g, ""), antes: texto.slice(0, marcado.index).trim() };
  const bloco = /```(?:json)?\s*(\{[\s\S]*?"etapas"[\s\S]*?\})\s*```/i.exec(texto);
  if (bloco) return { json: bloco[1]!, antes: texto.slice(0, bloco.index).trim() };
  return undefined;
}

/**
 * Lê a resposta da IA da conversa. Um plano que não dá para ler volta como texto (a pessoa vê o
 * que a IA escreveu e pode pedir de novo), nunca trava.
 */
export function lerResposta(texto: string, agora = new Date()): LeituraDaResposta {
  const achado = jsonDoPlano(texto);
  if (!achado) return { tipo: "texto", texto: texto.trim() };
  let bruto: unknown;
  try {
    bruto = JSON.parse(achado.json);
  } catch {
    return { tipo: "texto", texto: texto.replace(/<\/?plano>/gi, "").trim() };
  }
  const lido = PlanoDaIa.safeParse(bruto);
  if (!lido.success) return { tipo: "texto", texto: texto.replace(/<\/?plano>/gi, "").trim() };
  const etapas = lido.data.etapas.slice(0, LIMITES_DA_SESSAO.etapas);
  const ids = etapas.map((_, i) => `e${i + 1}`);
  const quando = lido.data.quando?.trim() || undefined;
  const agendamento = quando ? lerAgendamento(quando, agora) : undefined;
  // D122: o gatilho só vale sem horário e com a pasta ou o padrão (um {} vazio não vira gatilho).
  const g = lido.data.gatilho;
  const gatilho = !quando && g && (g.pasta?.trim() || g.padrao?.trim()) ? { tipo: "arquivo" as const, pasta: g.pasta?.trim() ?? "", padrao: g.padrao?.trim() ?? "" } : undefined;
  const entregar = EntregaDoPlano.safeParse(lido.data.entregar ?? undefined);
  const plano = {
      titulo: lido.data.titulo,
      resumo: lido.data.resumo,
      ...(quando ? { quando } : {}),
      ...(gatilho ? { gatilho } : {}),
      ...(agendamento ? { agendamento } : {}),
      etapas: etapas.map((e, i) => {
        // Sem o campo: depois da anterior. Números (1, 2...) ou ids ("e1"); só as que vêm antes.
        const pedidas = e.depois_de === undefined || e.depois_de === null ? (i > 0 ? [i] : []) : e.depois_de.map((d) => (typeof d === "number" ? d : Number(String(d).replace(/^e/i, ""))));
        const depois_de = [...new Set(pedidas.filter((n) => Number.isInteger(n) && n >= 1 && n <= i).map((n) => ids[n - 1]!))];
        return { id: ids[i]!, titulo: e.titulo, descricao: e.descricao, depois_de, ia: "auto" as const, modelo: "" };
      }),
  };
  // A IA não marca a escolha como da pessoa: o endereço dela ainda passa pela conferência do envio.
  return { tipo: "plano", antes: achado.antes, plano: entregar.success ? comEntrega(plano, { canal: entregar.data.canal, para: entregar.data.para }) : plano };
}

/** O id da etapa que entrega (não colide com os e1…e8 da IA). */
export const ID_DA_ENTREGA = "entrega";

/**
 * D125: o plano com a entrega como última etapa (ou sem ela). Ela começa depois das etapas que
 * terminam o trabalho, e a IA dela fica a de antes quando só o destino muda.
 */
export function comEntrega<P extends Pick<PlanoDaSessao, "etapas">>(plano: P, entrega: EntregaDoPlano | undefined): P {
  const antiga = plano.etapas.find((e) => e.entrega);
  const resto = plano.etapas.filter((e) => !e.entrega).map((e) => (antiga && e.depois_de.includes(antiga.id) ? { ...e, depois_de: e.depois_de.filter((d) => d !== antiga.id) } : e));
  if (!entrega) return { ...plano, etapas: resto };
  const usadas = new Set(resto.flatMap((e) => e.depois_de));
  const pontas = resto.filter((e) => !usadas.has(e.id)).map((e) => e.id);
  const etapa: EtapaDoPlano = {
    id: ID_DA_ENTREGA,
    titulo: entrega.canal === "email" ? "Enviar por e-mail" : entrega.canal === "slack" ? "Postar no Slack" : "Escrever no Notion",
    descricao: descricaoDaEntrega(entrega),
    depois_de: pontas,
    ia: antiga?.ia ?? "auto",
    modelo: antiga?.modelo ?? "",
    entrega,
  };
  return { ...plano, etapas: [...resto, etapa] };
}

/** O que a etapa de entrega faz, escrito para a IA que vai rodar e para a pessoa que lê o plano. */
function descricaoDaEntrega(x: EntregaDoPlano): string {
  const aviso = "O hub pede a sua confirmação antes de sair.";
  if (x.canal === "email") {
    return `Mando para ${enderecosDaEntrega(x).join(", ")} o que as etapas anteriores entregaram: um resumo curto no corpo e os arquivos principais em anexo, pela ferramenta de e-mail do hub. ${aviso}`;
  }
  if (x.canal === "slack") return `Posto no Slack, em ${x.para}, um resumo curto do que as etapas anteriores entregaram, com os nomes dos arquivos principais, pelas ferramentas do Slack. ${aviso}`;
  return `Escrevo no Notion, na página ${x.para}, um resumo do que as etapas anteriores entregaram, com os nomes dos arquivos principais, pelas ferramentas do Notion. ${aviso}`;
}

/** As etapas que podem começar: não começaram e tudo de que dependem está feito. */
export function etapasProntas(plano: Pick<PlanoDaSessao, "etapas">, estados: Readonly<Record<string, EstadoDaEtapa["estado"]>>): EtapaDoPlano[] {
  return plano.etapas.filter((e) => (estados[e.id] ?? "na_fila") === "na_fila" && e.depois_de.every((d) => estados[d] === "feita"));
}

/** Etapas que rodam ao mesmo tempo que outra (para o "Automático" espalhar pelas IAs). */
export function etapasEmParalelo(plano: Pick<PlanoDaSessao, "etapas">): Set<string> {
  const juntas = new Set<string>();
  const nivel = new Map<string, number>();
  for (const e of plano.etapas) nivel.set(e.id, e.depois_de.length ? Math.max(...e.depois_de.map((d) => nivel.get(d) ?? 0)) + 1 : 0);
  const porNivel = new Map<number, string[]>();
  for (const [id, n] of nivel) porNivel.set(n, [...(porNivel.get(n) ?? []), id]);
  for (const ids of porNivel.values()) if (ids.length > 1) for (const id of ids) juntas.add(id);
  return juntas;
}

/** A IA que vai rodar uma etapa. `escolha`: o porquê, quando o "Automático" dividiu as etapas. */
export interface IaDaEtapa {
  provedor: Provedor;
  modelo: string;
  escolha?: string | undefined;
}

/**
 * D116: a IA de cada etapa do plano. A escolhida no cartão vale sempre. No "Automático", é a da
 * conversa; as etapas que rodam juntas se dividem entre ela e as outras de assinatura ou do
 * computador. O servidor usa isto para rodar, e o painel para mostrar antes de começar.
 */
export function iasDoPlano(plano: Pick<PlanoDaSessao, "etapas">, base: { provedor: Provedor; modelo: string }, conectadas: readonly Provedor[]): Map<string, IaDaEtapa> {
  const juntas = etapasEmParalelo(plano);
  const nivel = new Map<string, number>();
  for (const e of plano.etapas) nivel.set(e.id, e.depois_de.length ? Math.max(...e.depois_de.map((d) => nivel.get(d) ?? 0)) + 1 : 0);
  // D131: na ordem das IAs (a página IAs); o painel e o servidor recebem as conectadas nessa ordem.
  const pool = [base.provedor, ...conectadas.filter((p) => p !== base.provedor && tipoDeIa(p) !== "nuvem")];
  const vez = new Map<number, number>();
  const ias = new Map<string, IaDaEtapa>();
  // D125: a entrega usa as ferramentas do hub, que o agy não recebe: no automático, vai para outra.
  const semFerramentas = (p: Provedor) => adaptadorDaIa(p) === "antigravity";
  const paraEntregar = semFerramentas(base.provedor) ? conectadas.find((p) => !semFerramentas(p)) : undefined;
  for (const e of plano.etapas) {
    // Uma IA que saiu do hub (D132) num plano guardado vale como o Automático.
    if (e.ia !== "auto" && e.ia in PROVEDORES) ias.set(e.id, { provedor: e.ia, modelo: e.modelo });
    else if (e.entrega && paraEntregar) ias.set(e.id, { provedor: paraEntregar, modelo: "", escolha: `Automático: ${nomeCurto(base.provedor)} não recebe as ferramentas de envio do hub` });
    else if (!juntas.has(e.id)) ias.set(e.id, { provedor: base.provedor, modelo: base.modelo });
    else {
      const n = nivel.get(e.id)!;
      const i = vez.get(n) ?? 0;
      vez.set(n, i + 1);
      const provedor = pool[i % pool.length]!;
      ias.set(e.id, {
        provedor,
        modelo: provedor === base.provedor ? base.modelo : "",
        ...(pool.length > 1 ? { escolha: `Automático: as etapas que rodam juntas foram divididas entre ${pool.map(nomeCurto).join(", ")}` } : {}),
      });
    }
  }
  return ias;
}

// ───────────────────────────── a execução, pelos eventos ─────────────────────────────

export interface EstadoDaEtapa {
  id: string;
  titulo: string;
  estado: "na_fila" | "trabalhando" | "feita" | "falhou" | "parada";
  provedor?: Provedor | undefined;
  modelo?: string | undefined;
  via?: string | undefined;
  inicio?: string | undefined;
  fim?: string | undefined;
  entrega?: string | undefined;
  falha?: string | undefined;
  /** D115: o que a IA escreveu quando não concluiu. */
  parcial?: string | undefined;
  /** D115: onde resolver a falha ("conectar": falta uma IA; "ferramentas": falta um conector). */
  ir?: OndeResolver | undefined;
  mudancas?: MudancasDaEtapa | undefined;
  /** D115: o que as tentativas de antes mudaram (cada uma com o "Desfazer" dela). */
  antes?: MudancasDaEtapa[] | undefined;
  ms?: number | undefined;
}

/** Todas as mudanças de uma etapa: as das tentativas de antes e a da entrega. */
export const mudancasDaEtapa = (e: Pick<EstadoDaEtapa, "antes" | "mudancas">): MudancasDaEtapa[] => [...(e.antes ?? []), ...(e.mudancas ? [e.mudancas] : [])].filter((m) => m.total > 0);

export interface EstadoDaExecucao {
  id: string;
  n: number;
  motivo: MotivoDaExecucao;
  inicio: string;
  plano?: PlanoDaSessao | undefined;
  etapas: EstadoDaEtapa[];
  fim?: { estado: FimDaExecucao; em: string; ms: number } | undefined;
}

/** O plano de cada id, pelo último evento dele. */
export function planosDaSessao(eventos: readonly EventoDaSessao[]): Map<string, PlanoDaSessao> {
  const planos = new Map<string, PlanoDaSessao>();
  for (const e of eventos) if (e.tipo === "plano") planos.set(e.plano.id, e.plano);
  return planos;
}

/** O plano esperando a pessoa (o último proposto), se houver. */
export function planoProposto(eventos: readonly EventoDaSessao[]): PlanoDaSessao | undefined {
  const ultimo = [...planosDaSessao(eventos).values()].at(-1);
  return ultimo?.estado === "proposto" ? ultimo : undefined;
}

/** Cada execução da conversa, na ordem, com o estado de cada etapa. */
export function execucoesDaSessao(eventos: readonly EventoDaSessao[]): EstadoDaExecucao[] {
  const planos = planosDaSessao(eventos);
  const lista: EstadoDaExecucao[] = [];
  const porId = new Map<string, EstadoDaExecucao>();
  const etapa = (x: EstadoDaExecucao, id: string) => {
    let e = x.etapas.find((t) => t.id === id);
    if (!e) {
      e = { id, titulo: id, estado: "na_fila" };
      x.etapas.push(e);
    }
    return e;
  };
  for (const ev of eventos) {
    if (ev.tipo === "execucao") {
      const plano = planos.get(ev.plano);
      const x: EstadoDaExecucao = {
        id: ev.execucao,
        n: ev.n,
        motivo: ev.motivo,
        inicio: ev.em,
        plano,
        etapas: (plano?.etapas ?? []).map((e) => ({ id: e.id, titulo: e.titulo, estado: "na_fila" as const })),
      };
      lista.push(x);
      porId.set(x.id, x);
      continue;
    }
    if (!("execucao" in ev) || !ev.execucao) continue;
    const x = porId.get(ev.execucao);
    if (!x) continue;
    switch (ev.tipo) {
      case "etapa": {
        const e = etapa(x, ev.etapa);
        Object.assign(e, { estado: "trabalhando", provedor: ev.provedor, modelo: ev.modelo, via: ev.via, falha: undefined, parcial: undefined, ir: undefined });
        e.inicio ??= ev.em;
        break;
      }
      case "entrega":
        Object.assign(etapa(x, ev.etapa), { estado: "feita", entrega: ev.texto, fim: ev.em, ms: ev.ms, mudancas: ev.mudancas });
        break;
      case "falha":
        {
          const e = etapa(x, ev.etapa);
          Object.assign(e, { estado: "falhou", falha: ev.mensagem, parcial: ev.texto, ir: ev.ir, fim: ev.em });
          if (ev.mudancas) e.antes = [...(e.antes ?? []), ev.mudancas];
        }
        break;
      case "nota":
        if (ev.etapa && ev.mudancas) {
          const e = etapa(x, ev.etapa);
          e.antes = [...(e.antes ?? []), ev.mudancas];
        }
        break;
      case "fim":
        x.fim = { estado: ev.estado, em: ev.em, ms: ev.ms };
        if (ev.estado === "parada") for (const e of x.etapas) if (e.estado === "trabalhando") e.estado = "parada";
        break;
    }
  }
  return lista;
}

/** A execução que ainda roda (no máximo uma por conversa). */
export function execucaoAberta(eventos: readonly EventoDaSessao[]): EstadoDaExecucao | undefined {
  return execucoesDaSessao(eventos).find((x) => !x.fim);
}

// ───────────────────────────── o resumo do que rodou sozinho ─────────────────────────────

/** Uma tarefa no resumo da entrada: a última vez que ela rodou sozinha (D117). */
export interface LinhaDoResumo {
  sessao: string;
  titulo: string;
  execucao: string;
  motivo: MotivoDaExecucao;
  /** Quando terminou (ou começou, se ainda roda). */
  em: string;
  /** "espera": um pedido de confirmação; "falhou": uma etapa parou ou a execução não terminou. */
  situacao: "espera" | "falhou" | "rodando" | "feita" | "parada";
  /** Quantas vezes rodou sozinha no período. */
  vezes: number;
}

/** O que precisa da pessoa vem primeiro; o resto, do mais novo para o mais antigo. */
const ORDEM_DO_RESUMO: Record<LinhaDoResumo["situacao"], number> = { espera: 0, falhou: 1, rodando: 2, feita: 3, parada: 3 };
export const ordenarResumo = (linhas: readonly LinhaDoResumo[]): LinhaDoResumo[] =>
  [...linhas].sort((a, b) => ORDEM_DO_RESUMO[a.situacao] - ORDEM_DO_RESUMO[b.situacao] || b.em.localeCompare(a.em));

/**
 * O que uma conversa fez sozinha (pelo horário ou por um gatilho) depois de `desde`, pelos eventos
 * dela: nenhuma IA é chamada para montar o resumo. Sem nada no período, undefined.
 */
export function linhaDoResumo(sessao: Pick<Sessao, "id" | "titulo">, eventos: readonly EventoDaSessao[], desde = "", esperando = false): LinhaDoResumo | undefined {
  const quando = (x: EstadoDaExecucao) => x.fim?.em ?? x.inicio;
  const sozinhas = execucoesDaSessao(eventos).filter((x) => (x.motivo === "agenda" || x.motivo === "gatilho") && (!x.fim || quando(x) > desde));
  const x = sozinhas.at(-1);
  if (!x) return undefined;
  const parada = !x.fim && x.etapas.some((e) => e.estado === "falhou") && !x.etapas.some((e) => e.estado === "trabalhando");
  const situacao = x.fim ? x.fim.estado : esperando ? "espera" : parada ? "falhou" : "rodando";
  return { sessao: sessao.id, titulo: sessao.titulo, execucao: x.id, motivo: x.motivo, em: quando(x), situacao, vezes: sozinhas.length };
}

// ───────────────────────────── o que vai para a IA ─────────────────────────────

const cortar = (texto: string, limite: number) => (texto.length > limite ? `${texto.slice(0, limite)}\n[… cortado: mais ${texto.length - limite} caracteres]` : texto);

/** O texto dos arquivos anexados, para a IA ler. */
export function textoDosArquivos(arquivos: readonly AnexoDaConversa[] | undefined, limite: number = LIMITES_DA_SESSAO.arquivos): string {
  if (!arquivos?.length) return "";
  let resto = limite;
  const partes: string[] = [];
  for (const a of arquivos) {
    const texto = cortar(a.texto, Math.max(0, resto));
    resto -= texto.length;
    partes.push(`### Arquivo anexado: ${a.nome}${a.aviso ? ` (${a.aviso})` : ""}\n${texto}`);
  }
  return partes.join("\n\n");
}

/** Os erros das ações de uma etapa (os últimos), para a IA saber a causa e não repetir. */
function errosDaEtapa(eventos: readonly EventoDaSessao[], execucao: string, etapa: string, quantos = 4): string[] {
  return eventos
    .flatMap((e) => (e.tipo === "acao" && !e.ok && e.execucao === execucao && e.etapa === etapa ? [`${e.resumo.split("\n")[0]}${e.saida ? ` → ${cortar(e.saida.trim().split("\n").slice(-6).join(" / "), 500)}` : ""}`] : []))
    .slice(-quantos);
}

/** Por que a última tentativa de uma etapa não deu certo (a mensagem e os comandos com erro). */
export function tentativaAnterior(eventos: readonly EventoDaSessao[], execucao: string, etapa: string, motivo?: string): { motivo: string; erros: string[] } | undefined {
  const falha = [...eventos].reverse().find((e) => e.tipo === "falha" && e.execucao === execucao && e.etapa === etapa);
  const porque = motivo ?? (falha?.tipo === "falha" ? falha.mensagem : undefined);
  return porque ? { motivo: porque, erros: errosDaEtapa(eventos, execucao, etapa) } : undefined;
}

/**
 * A conversa até aqui, em texto, para a IA: as falas, os planos e o que cada execução entregou. As
 * falhas vão com a causa (D115): quem pergunta "por que falhou?" recebe o erro de verdade.
 */
export function historicoEmTexto(eventos: readonly EventoDaSessao[], limite: number = LIMITES_DA_SESSAO.historico): string {
  const execucoes = new Map(execucoesDaSessao(eventos).map((x) => [x.id, x]));
  const negados = new Set(eventos.flatMap((e) => (e.tipo === "decisao" && !e.permitiu ? [e.pedido] : [])));
  const maximo = Math.max(1_000, Math.floor(limite / 4));
  const linhas: string[] = [];
  for (const e of eventos) {
    if (e.tipo === "voce") linhas.push(`**Pessoa:** ${cortar(e.texto, maximo)}${e.arquivos?.length ? `\n(anexou: ${e.arquivos.map((a) => a.nome).join(", ")})` : ""}`);
    else if (e.tipo === "ia") linhas.push(e.erro ? `**A IA não respondeu:** ${e.erro}` : `**IA (${e.via}):** ${cortar(e.texto, maximo)}`);
    else if (e.tipo === "plano" && e.plano.estado !== "trocado") linhas.push(`**IA propôs o plano "${e.plano.titulo}":** ${e.plano.etapas.map((t, i) => `${i + 1}. ${t.titulo}`).join("; ")}`);
    else if (e.tipo === "recado") linhas.push(`**Pessoa (recado durante a execução):** ${e.texto}`);
    else if (e.tipo === "fim") {
      const x = execucoes.get(e.execucao);
      if (!x) continue;
      const partes = x.etapas.map((t) => {
        if (t.estado === "feita") return `- ${t.titulo}: ${cortar(t.entrega ?? "", Math.min(2_500, maximo))}`;
        if (t.estado !== "falhou") return `- ${t.titulo} (${t.estado === "parada" ? "parou no meio" : "não rodou"})`;
        const erros = errosDaEtapa(eventos, x.id, t.id);
        return [`- ${t.titulo} (NÃO CONCLUÍDA): ${t.falha ?? "sem detalhe"}`, ...erros.map((r) => `  - erro: ${r}`), t.parcial ? `  - o que a IA escreveu: ${cortar(t.parcial, 1_500)}` : ""].filter(Boolean).join("\n");
      });
      const recusados = eventos.flatMap((p) => (p.tipo === "pedido" && p.execucao === x.id && negados.has(p.pedido) ? [`- A pessoa não permitiu: ${p.verbo} ${p.caminho}`] : []));
      linhas.push(`**Execução #${x.n} (${e.estado}):**\n${[...partes, ...recusados].join("\n") || "(nada entregue)"}`);
    }
  }
  // Do fim para o começo, até encher o espaço (a última sempre vai).
  let inicio = linhas.length;
  for (let usado = 0; inicio > 0; inicio--) {
    usado += linhas[inicio - 1]!.length + 2;
    if (usado > limite && inicio < linhas.length) break;
  }
  return (inicio > 0 ? `(${inicio} mensagens antes desta parte ficaram de fora)\n\n` : "") + linhas.slice(inicio).join("\n\n");
}

/**
 * D115: o log da conversa inteira, em Markdown, sem cortar nada: o que a pessoa pediu, o que cada IA
 * fez, rodou e respondeu, os pedidos de confirmação e os erros. É o arquivo do "Baixar o log".
 */
export function logDaSessao(sessao: Pick<Sessao, "titulo">, eventos: readonly EventoDaSessao[], extra: { versao?: string; pasta?: string; fuso?: string } = {}): string {
  const hora = (em: string) => new Date(em).toLocaleString("pt-BR", { ...(extra.fuso ? { timeZone: extra.fuso } : {}) });
  const respostas = new Map(eventos.flatMap((e) => (e.tipo === "decisao" ? [[e.pedido, e] as const] : [])));
  const planos = planosDaSessao(eventos);
  const nomeDaEtapa = (execucao: string, id: string) => {
    const ev = eventos.find((e) => e.tipo === "execucao" && e.execucao === execucao);
    const etapas = ev?.tipo === "execucao" ? (planos.get(ev.plano)?.etapas ?? []) : [];
    const i = etapas.findIndex((e) => e.id === id);
    return i >= 0 ? `Etapa ${i + 1} (${etapas[i]!.titulo})` : id;
  };
  const bloco = (t: string) => {
    const cerca = "`".repeat(Math.max(3, ...[...t.matchAll(/`+/g)].map((m) => m[0].length + 1)));
    return `\n${cerca}\n${t.trimEnd()}\n${cerca}`;
  };
  const mudou = (m: MudancasDaEtapa | undefined) =>
    m?.total ? `\nArquivos mudados (${m.total}): ${m.arquivos.map((a) => `${a.caminho} (${a.tipo}${a.mais !== undefined ? `, +${a.mais} −${a.menos ?? 0}` : ""})`).join("; ")}${m.total > m.arquivos.length ? "; …" : ""}` : "";
  const linhas = [`# ${sessao.titulo}`, "", `Log da conversa no ${NOME_DO_APP}${extra.versao ? ` ${extra.versao}` : ""}.${extra.pasta ? ` Pasta: ${extra.pasta}` : ""}`];
  for (const e of eventos) {
    const h = hora(e.em);
    switch (e.tipo) {
      case "voce":
        linhas.push(`\n## Você · ${h}\n\n${e.texto}${e.arquivos?.length ? `\n\nAnexos: ${e.arquivos.map((a) => a.nome).join(", ")}` : ""}`);
        break;
      case "ia":
        linhas.push(`\n## ${e.via || "IA"} · ${h}\n\n${e.erro ? `Não respondeu: ${e.erro}` : e.texto}`);
        break;
      case "plano":
        linhas.push(`\n## Plano: ${e.plano.titulo} (${e.plano.estado}) · ${h}\n\n${e.plano.resumo}\n\n${e.plano.etapas.map((t, i) => `${i + 1}. ${t.titulo} [${t.ia === "auto" ? "automático" : viaDoMotor(t.ia, t.modelo)}]: ${t.descricao}`).join("\n")}`);
        break;
      case "execucao":
        linhas.push(`\n## Execução #${e.n} · ${h}${e.detalhe ? ` (${e.detalhe})` : ""}`);
        break;
      case "etapa":
        linhas.push(`\n### ${nomeDaEtapa(e.execucao, e.etapa)} · ${e.via}${e.retomada ? " (continuou)" : ""} · ${h}`);
        break;
      case "acao":
        linhas.push(`- ${e.ok ? "✓" : "✗"} ${e.resumo.split("\n")[0]}${e.alvo ? ` [${e.alvo}]` : ""}${e.detalhe ? bloco(e.detalhe) : ""}${e.saida ? bloco(e.saida) : ""}`);
        break;
      case "pedido": {
        const r = respostas.get(e.pedido);
        linhas.push(`- ? Pediu para ${e.verbo} ${e.caminho} (${e.motivo}): ${r ? (r.permitiu ? `permitido${r.tudo ? ", tudo nesta conversa" : ""}` : "negado") : "sem resposta"}${e.detalhe ? bloco(e.detalhe) : ""}`);
        break;
      }
      case "recado":
        linhas.push(`- → Seu recado: ${e.texto}`);
        break;
      case "entrega":
        linhas.push(`\n**${nomeDaEtapa(e.execucao, e.etapa)}: feita** (${Math.round(e.ms / 1000)} s)\n\n${e.texto}${mudou(e.mudancas)}`);
        break;
      case "falha":
        linhas.push(`\n**${nomeDaEtapa(e.execucao, e.etapa)}: não concluída** · ${h}\n\n${e.mensagem}${e.texto ? `\n\n${e.texto}` : ""}${mudou(e.mudancas)}`);
        break;
      case "fim":
        linhas.push(`\n**Fim da execução: ${e.estado}** (${Math.round(e.ms / 1000)} s) · ${h}`);
        break;
      case "nota":
        linhas.push(`- · ${e.texto}${mudou(e.mudancas)}`);
        break;
      case "desfeito":
        linhas.push(`- ↶ ${e.texto}`);
        break;
    }
  }
  return `${linhas.join("\n")}\n`;
}

/** As IAs conectadas, numa linha, para a IA da conversa saber com quem o trabalho pode ser dividido. */
const listaDeIas = (ias: readonly Provedor[]) => ias.map((p) => PROVEDORES[p].nome).join(", ");

export interface EntradaDaConversa {
  pasta: string;
  /** A pasta foi escolhida pela pessoa (senão, é a pasta da conversa no hub). */
  pastaEscolhida: boolean;
  ias: readonly Provedor[];
  agora: Date;
  /** A IA pode olhar a pasta (as de terminal, em leitura; as de chat, com as ferramentas de leitura). */
  podeLer: boolean;
  /** D115: há uma conta para enviar e-mail. */
  email?: boolean | undefined;
  /** D118: a conversa ainda não tem um nome dado pela IA: pede um junto com a resposta. */
  semNome?: boolean | undefined;
  /** D120: o projeto da conversa (o nome e as instruções). */
  projeto?: { nome: string; instrucoes?: string | undefined } | undefined;
  /** D120: o que faz o plano começar sozinho, já escolhido ("quando chegar ou mudar um arquivo…"). */
  comeca?: string | undefined;
  /** D124: o que começa é um arquivo numa pasta (a IA ouve para não salvar o que a dispara de novo). */
  comecaPorArquivo?: boolean | undefined;
}

/** As instruções da IA da conversa: responder, ou propor o plano (D114). */
export function instrucoesDaSessao(e: EntradaDaConversa): string {
  return [
    `Você é a IA da pessoa no ${NOME_DO_APP}, um app que conecta as IAs dela e trabalha como um CLI: ela conversa com você e, quando pede um trabalho, você propõe um plano que o hub executa com uma ou mais IAs.`,
    "Responda em português do Brasil, direto, como num chat. Use Markdown quando ajudar.",
    `Hoje é ${e.agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`,
    `Pasta de trabalho desta conversa: ${e.pasta}${e.pastaEscolhida ? "" : " (uma pasta do hub para esta conversa; a pessoa pode escolher outra)"}.`,
    e.podeLer ? "Você pode olhar os arquivos dessa pasta para responder. Não mude nada agora." : "",
    e.ias.length > 1 ? `IAs conectadas (o trabalho pode ser dividido entre elas): ${listaDeIas(e.ias)}.` : "",
    "",
    "Decida pela mensagem:",
    "1. Pergunta, conversa, opinião, explicação, ou algo que você responde sem criar nem mudar nada: responda direto.",
    ...(e.semNome
      ? [
          '   Esta conversa ainda não tem nome: comece a resposta com <nome>…</nome>, de 2 a 5 palavras, simples e direto, sem verbo, como o nome de uma pasta ("Contrato de aluguel", "Receita de bolo"). Se a mensagem ainda não diz o assunto (um "oi", por exemplo), não mande o nome. Não fale do nome na resposta.',
        ]
      : []),
    "2. Trabalho para fazer (criar ou mudar arquivos, pesquisar e escrever um documento, analisar dados, programar, enviar algo, ou algo que repete num horário): não faça agora. Responda SÓ com o plano, assim:",
    '<plano>{"titulo": "...", "resumo": "...", "quando": "", "etapas": [{"titulo": "...", "descricao": "...", "depois_de": []}]}</plano>',
    "",
    "Como montar o plano:",
    "- Interprete o pedido como um assistente competente. Se a pessoa pede para criar algo, inclusive dados fictícios ou de exemplo, a etapa cria. Nunca peça um arquivo que ela mandou criar, e nunca trave por falta de um dado que dá para criar, estimar ou supor.",
    "- Pedido simples: uma etapa só. Divida só o que é longo ou tem partes independentes (no máximo 8 etapas).",
    "- O hub dá às IAs as ferramentas para gerar PDF, Word e Excel, fazer gráficos e consultar planilhas. Não planeje instalar programas para isso.",
    `- entregar: se a pessoa quer o resultado por e-mail, no Slack ou no Notion (para ela ou para alguém), escreva "entregar": {"canal": "email", "slack" ou "notion", "para": "o endereço, o canal ou a página, como ela disse"}. O hub cria a última etapa, a do envio: não planeje essa etapa. Sem isso no pedido, não escreva o campo.`,
    `- Outros envios por e-mail (um para cada cliente, por exemplo): numa etapa só deles, depois que os arquivos existem. ${e.email ? "Há uma conta de e-mail conectada." : "Nenhuma conta de e-mail está conectada: se o pedido inclui enviar, mantenha o envio no plano e diga no resumo que falta conectar o e-mail em Ferramentas."}`,
    '- titulo do plano: o nome do trabalho, de 2 a 5 palavras, simples e direto, sem verbo ("Planilha de vendas", "Site da padaria"). Ele vira o nome da conversa e da pasta.',
    '- titulo de cada etapa: curto, com verbo no infinitivo ("Criar a planilha de vendas"). descricao: uma ou duas frases na primeira pessoa ("Crio…, salvo em…").',
    "- depois_de: os números (1, 2…) das etapas que precisam terminar antes desta. [] para começar junto com outras independentes. Sem o campo: depois da anterior.",
    ...(e.comeca
      ? [
          `- Este plano vai começar sozinho ${e.comeca}: a pessoa já escolheu isso e o hub vigia. Deixe "quando" vazio, não escreva "gatilho", não planeje etapa para esperar nem vigiar, e escreva as etapas para o que acontece a cada vez (o que aconteceu, como o arquivo novo ou o e-mail, chega junto com o pedido de cada execução).`,
          ...(e.comecaPorArquivo ? [`- ${SALVAR_FORA_DO_GATILHO}`] : []),
        ]
      : []),
    '- quando: se o pedido diz que repete ou tem horário ("toda segunda às 8h", "amanhã às 14h"), escreva como a pessoa disse; senão, "".',
    ...(e.comeca
      ? []
      : [
          `- gatilho: só se o pedido diz para fazer toda vez que um arquivo chegar ou mudar numa pasta ("quando chegar um .csv em Downloads"). Escreva "gatilho": {"pasta": "a pasta como a pessoa disse, ou \"\" para a pasta desta conversa", "padrao": "*.csv"} ("*" para qualquer arquivo) e deixe "quando" vazio. As subpastas também contam. Não planeje etapa para esperar nem vigiar: o hub vigia, e o nome do arquivo novo chega junto com o pedido de cada execução. ${SALVAR_FORA_DO_GATILHO} Sem isso no pedido, não escreva o campo.`,
        ]),
    "- resumo: uma frase com o que você vai entregar, na primeira pessoa.",
    "- Se a pessoa pede para mudar um plano que você propôs, mande o plano inteiro de novo, já mudado.",
    "- Se ela pede para continuar ou consertar algo que não foi concluído, o plano tem só o que falta, com a causa do erro resolvida.",
    "",
    "Sobre a própria conversa:",
    "- O histórico abaixo traz o que cada execução entregou e o erro de cada etapa que não foi concluída. Responda com esses fatos; não diga que algo foi feito se está como não concluído.",
    '- Se ela pede o log da conversa, diga que está no menu ⋯ da conversa, em "Baixar o log": o hub grava tudo, com os comandos, as saídas e os erros.',
    ...(e.projeto?.instrucoes?.trim() ? ["", instrucoesDoProjeto(e.projeto)] : []),
  ]
    .filter((l, i, todas) => l !== "" || todas[i - 1] !== "")
    .join("\n");
}

const TITULO_DO_CONTEXTO = "## Os arquivos do projeto (material de consulta)";

/** O pedido da IA da conversa: a conversa até aqui e a mensagem nova (com os arquivos). */
export function pedidoDaSessao(p: { historico: string; mensagem: string; arquivos?: readonly AnexoDaConversa[] | undefined; doProjeto?: string | undefined }): string {
  const arquivos = textoDosArquivos(p.arquivos);
  return [p.doProjeto ? `${TITULO_DO_CONTEXTO}\n\n${p.doProjeto}` : "", p.historico ? `## A conversa até aqui\n\n${p.historico}` : "", `## A mensagem nova da pessoa\n\n${p.mensagem}`, arquivos ? `## Os arquivos da mensagem\n\n${arquivos}` : ""]
    .filter(Boolean)
    .join("\n\n");
}

export interface EntradaDaEtapa {
  pasta: string;
  /** As ferramentas do hub que esta IA recebe (os nomes, para a nota). */
  ferramentasDoHub: readonly string[];
  /** A IA usa as próprias ferramentas (as de terminal) ou as do hub (as de chat). */
  propriasFerramentas: boolean;
  agora: Date;
  /** D115: este hub gera PDF (o app desktop; pelo terminal, não). */
  pdf?: boolean | undefined;
  /** D115: há uma conta para enviar e-mail (esta IA pode não receber a ferramenta). */
  email?: boolean | undefined;
  /** D120: o projeto da conversa (o nome e as instruções). */
  projeto?: { nome: string; instrucoes?: string | undefined } | undefined;
}

/** As instruções de uma etapa: fazer por inteiro, com liberdade na pasta e cuidado só com o que sai. */
export function instrucoesDaEtapa(e: EntradaDaEtapa): string {
  const tem = (id: string) => e.ferramentasDoHub.includes(id);
  const envio = tem("enviar_email") ? "enviar_email" : e.ferramentasDoHub.find((id) => /^google__\w+__send_message$/.test(id));
  return [
    `Você é uma IA trabalhando pelo ${NOME_DO_APP}, numa tarefa que a pessoa pediu e aprovou. Faça a sua etapa por inteiro, sem parar para perguntar.`,
    `Hoje é ${e.agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`,
    `- Pasta de trabalho: ${e.pasta}. Leia, crie e mude arquivos aqui à vontade${e.propriasFerramentas ? ", com as suas próprias ferramentas" : ""}: o hub guarda uma cópia antes, e a pessoa pode desfazer.`,
    "- Fora dessa pasta, e para enviar algo para fora (e-mail, mensagem, push, publicar), o hub pede a confirmação da pessoa antes.",
    e.ferramentasDoHub.length ? `- Ferramentas do hub disponíveis: ${e.ferramentasDoHub.join(", ")}.` : "",
    tem("salvar_arquivo")
      ? `- ${e.pdf === false ? "Word e Excel" : "PDF, Word e Excel"}: use salvar_arquivo, escrevendo em Markdown; o hub gera o arquivo de verdade. Não procure nem instale conversores. Planilha com muitas linhas: grave um .csv por script e passe o caminho dele em "de", que vira .xlsx.${e.pdf === false ? ` PDF só sai no app do ${NOME_DO_APP}: aqui, entregue .docx e diga isso.` : ""}`
      : "",
    tem("consultar_dados") ? "- Números de planilha: calcule com consultar_dados (SQL) e faça os gráficos com fazer_grafico, em vez de somar por conta própria." : "",
    "- Formato dos números: 1.234,56 é brasileiro e 1234.56 é de programa. Confira como o arquivo está antes de ler, e confira um total contra a fonte antes de escrever. Se dois arquivos não baterem, ache a causa e corrija.",
    envio
      ? `- E-mail: use ${envio}, com os arquivos em anexo. O hub mostra a mensagem à pessoa antes de sair.`
      : e.email
      ? '- Você não recebe a ferramenta de e-mail do hub. Se ela pede para enviar, deixe os arquivos e o texto do e-mail prontos e termine como não concluída, dizendo que esta IA não envia e que dá para trocar a IA da etapa em "Tentar em outra IA".'
      : "- Nenhuma conta de e-mail está ligada a esta etapa. Se ela pede para enviar, deixe os arquivos e o texto do e-mail prontos e termine como não concluída, dizendo que falta conectar o e-mail em Ferramentas.",
    "- Se faltar um dado, use o bom senso: crie, estime ou use um exemplo, e diga no fim o que supôs. Se a pessoa pediu dados fictícios, invente dados plausíveis.",
    "- Responda em português do Brasil.",
    "- Um comando deu erro? Leia o erro, corrija e tente de outro jeito. Não pare no primeiro erro.",
    "- No fim, escreva em poucas linhas o que você fez e onde ficou (os caminhos dos arquivos, a partir da pasta de trabalho). Esse texto é a sua entrega.",
    "- Se algo que a pessoa pediu ficou sem fazer, mesmo depois de tentar outro jeito, termine com <nao_concluida>o que faltou e por quê, com o erro exato</nao_concluida>. Nunca diga que fez o que não fez.",
    e.projeto?.instrucoes?.trim() ? `\n${instrucoesDoProjeto(e.projeto)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** O pedido de uma etapa: o que a pessoa pediu, o plano, o que já foi entregue e a etapa dela. */
export function pedidoDaEtapa(p: {
  pedido: string;
  arquivos?: readonly AnexoDaConversa[] | undefined;
  /** D120: o texto dos arquivos do projeto. */
  doProjeto?: string | undefined;
  historico?: string | undefined;
  plano: PlanoDaSessao;
  etapa: EtapaDoPlano;
  entregas: readonly { titulo: string; via?: string | undefined; texto: string }[];
  recados: readonly string[];
  /** D115: por que a tentativa de antes não deu certo. */
  tentativa?: { motivo: string; erros: readonly string[] } | undefined;
}): string {
  const n = p.plano.etapas.findIndex((e) => e.id === p.etapa.id) + 1;
  const total = p.plano.etapas.length;
  const feitas = new Set(p.entregas.map((e) => e.titulo));
  const planoEmTexto = p.plano.etapas
    .map((e, i) => `${i + 1}. ${e.titulo}${e.id === p.etapa.id ? "  ← a sua etapa" : feitas.has(e.titulo) ? " (feita)" : ""}`)
    .join("\n");
  const arquivos = textoDosArquivos(p.arquivos);
  return [
    `## O pedido da pessoa\n\n${p.pedido}`,
    arquivos ? `## Os arquivos do pedido\n\n${arquivos}` : "",
    p.doProjeto ? `${TITULO_DO_CONTEXTO}\n\n${p.doProjeto}` : "",
    p.historico ? `## A conversa antes do pedido\n\n${p.historico}` : "",
    total > 1 ? `## O plano: ${p.plano.titulo}\n\n${planoEmTexto}` : "",
    p.entregas.length ? `## O que as etapas anteriores entregaram\n\n${p.entregas.map((e) => `### ${e.titulo}${e.via ? ` (${e.via})` : ""}\n${cortar(e.texto, LIMITES_DA_SESSAO.entrega)}`).join("\n\n")}` : "",
    p.recados.length ? `## Recados da pessoa durante a execução (valem mais que o pedido)\n\n${p.recados.map((r, i) => `${i + 1}. ${r}`).join("\n")}` : "",
    `## ${total > 1 ? `A sua etapa (${n} de ${total}): ` : "O que fazer: "}${p.etapa.titulo}\n\n${p.etapa.descricao || p.etapa.titulo}`,
    p.tentativa
      ? `## A tentativa anterior desta etapa não deu certo\n\n${p.tentativa.motivo}${p.tentativa.erros.length ? `\n\nOs erros:\n${p.tentativa.erros.map((x) => `- ${x}`).join("\n")}` : ""}\n\nResolva a causa e vá por outro caminho. Aproveite o que já está pronto na pasta.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** O selo de quem fez ("Codex · gpt-5"), para quem só tem os eventos. */
export const viaDaEscolha = (provedor: Provedor, modelo: string) => viaDoMotor(provedor, modelo);

// ───────────────────────────── os gatilhos ─────────────────────────────

/** D122: o que a IA ouve num plano que começa quando chega um arquivo. */
const SALVAR_FORA_DO_GATILHO = "Salve o que você cria com um nome que não combine com o padrão vigiado (ou fora da pasta vigiada): senão a própria tarefa a faz começar de novo.";

/**
 * D114: o que faz uma conversa agendada rodar sozinha, além do horário. O hub confere sem IA; quando
 * acontece, roda o plano guardado da conversa com o que aconteceu.
 */
export const GatilhoDaSessao = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("arquivo"), pasta: z.string().trim().min(1, "diga a pasta"), padrao: z.string().trim().default("") }),
  z.strictObject({ tipo: z.literal("commit"), repositorio: z.string().trim().min(1, "diga o repositório"), ramo: z.string().trim().default("") }),
  z.strictObject({ tipo: z.literal("conversa"), sessao: z.string().trim().min(1), quando: z.enum(["feita", "falhou", "qualquer"]).default("feita") }),
  z.strictObject({ tipo: z.literal("limite"), falhas_acima_de: z.number().int().min(1).max(1000) }),
  /** D124: um e-mail novo no Gmail, com um filtro obrigatório (o remetente, o assunto ou os dois). */
  z.strictObject({ tipo: z.literal("email"), de: z.string().trim().max(200).default(""), assunto: z.string().trim().max(200).default("") }),
  /** D124: um programa deste computador chama o endereço da tarefa, com a chave dela. */
  z.strictObject({ tipo: z.literal("webhook") }),
]).superRefine((g, ctx) => {
  if (g.tipo === "email" && !g.de && !g.assunto) ctx.addIssue({ code: "custom", message: "Diga o remetente ou uma palavra do assunto: o hub não começa com qualquer e-mail." });
});
export type GatilhoDaSessao = z.infer<typeof GatilhoDaSessao>;

export interface Gatilho {
  id: string;
  /** A conversa cujo plano roda quando o gatilho dispara. */
  sessao: string;
  gatilho: GatilhoDaSessao;
  ativo: boolean;
  criado_em: string;
  /** O que o hub já viu (os arquivos, o último commit, a hora conferida). */
  marcador?: string | undefined;
  /** O último disparo (ou o problema), para a tela. */
  ultimo?: { em: string; texto: string; erro?: boolean | undefined } | undefined;
  /** O fim da última execução cujas mudanças na pasta o hub já absorveu (não disparam de novo). */
  absorvido?: string | undefined;
  /**
   * D122: quantas vezes seguidas disparou por um arquivo que mudou durante a execução anterior. Na
   * segunda, o hub não começa de novo: pode ser a própria tarefa salvando o arquivo que a dispara.
   */
  seguidas?: number | undefined;
  /** D124: o que chegou pelo webhook com a conversa ocupada, esperando a vez (no máximo 10). */
  fila?: string[] | undefined;
}

/** "*.csv", "pedido-*.xlsx; *.pdf": o nome combina com algum dos padrões (vazio: qualquer). */
export function combinaComPadrao(nome: string, padrao: string): boolean {
  if (!padrao.trim()) return true;
  return padrao
    .split(/[,;]\s*/)
    .filter(Boolean)
    .some((p) => new RegExp(`^${p.trim().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i").test(nome));
}

/** O gatilho em palavras ("quando chegar um .csv em ~/Vendas"). */
export function descreverGatilhoDaSessao(g: GatilhoDaSessao, nomeDaSessao: (id: string) => string = (id) => id): string {
  switch (g.tipo) {
    case "arquivo":
      return `quando chegar ou mudar ${g.padrao ? `um arquivo ${g.padrao}` : "um arquivo"} em ${g.pasta}`;
    case "commit":
      return `quando houver um commit novo em ${g.repositorio}${g.ramo ? ` (${g.ramo})` : ""}`;
    case "conversa":
      return `quando "${nomeDaSessao(g.sessao)}" ${g.quando === "feita" ? "terminar" : g.quando === "falhou" ? "falhar" : "terminar ou falhar"}`;
    case "limite":
      return `quando as IAs falharem mais de ${g.falhas_acima_de} vezes em 24 horas`;
    case "email":
      return `quando chegar um e-mail${g.de ? ` de ${g.de}` : ""}${g.assunto ? ` com "${g.assunto}" no assunto` : ""}`;
    case "webhook":
      return "quando um programa deste computador chamar o endereço da tarefa";
  }
}
