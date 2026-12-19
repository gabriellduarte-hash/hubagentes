/**
 * O horário escrito no pedido ("toda segunda às 9h", "todo dia às 8h", "amanhã às 14h"), lido
 * pelas palavras, sem IA. A IA do plano devolve o "quando" como a pessoa disse; o hub transforma
 * no agendamento aqui.
 */
import { descreverAgendamento } from "./agendamento";
import { type Agendamento, DIAS_DA_SEMANA, type DiaSemana } from "./esquema";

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
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** O texto fala de dia, horário ou repetição? */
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

/** O agendamento escrito no texto. Sem hora, ou sem entender, devolve undefined. */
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

const POR_EXTENSO: Record<string, string> = { dom: "domingo", seg: "segunda", ter: "terça", qua: "quarta", qui: "quinta", sex: "sexta", sab: "sábado" };

/** O agendamento numa frase, com os dias por extenso ("Toda segunda às 09:00"). */
export const quandoEmPalavras = (agendamento: Agendamento) =>
  descreverAgendamento(agendamento).replace(/\b(dom|seg|ter|qua|qui|sex|sab)\b/gi, (d) => {
    const cheio = POR_EXTENSO[d.toLowerCase()] ?? d;
    return d[0] === d[0]!.toUpperCase() ? maiuscula(cheio) : cheio;
  });
