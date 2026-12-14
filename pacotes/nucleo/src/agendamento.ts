/**
 * Cálculo de horários de um agendamento. Sem fuso, no horário local de quem roda o código (no
 * HUD, o do navegador). Etapa 38: com o fuso da tarefa (IANA, "America/Sao_Paulo"), no relógio
 * desse fuso, com o horário de verão dele, esteja o computador onde estiver.
 *
 * - Um horário que não existe (o relógio pula na entrada do horário de verão) roda logo depois do
 *   pulo: "02:30" num dia em que o relógio vai de 02:00 para 03:00 vira 03:30.
 * - Um horário que acontece duas vezes (a saída do horário de verão) roda na primeira.
 *
 * Funções puras: recebem "agora" como parâmetro, então os testes não dependem do relógio.
 */
import { type Agendamento, DIAS_DA_SEMANA, type DiaSemana } from "./esquema";

const NOME_DIA: Record<DiaSemana, string> = {
  dom: "dom",
  seg: "seg",
  ter: "ter",
  qua: "qua",
  qui: "qui",
  sex: "sex",
  sab: "sáb",
};

const DIAS_UTEIS: readonly DiaSemana[] = ["seg", "ter", "qua", "qui", "sex"];

const ultimoDiaDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();

const formatadores = new Map<string, Intl.DateTimeFormat>();

/** O fuso existe neste sistema? ("America/Sao_Paulo" sim; "Marte/Olimpo" não.) */
export function fusoValido(fuso: string | undefined): fuso is string {
  if (!fuso) return false;
  try {
    relogioDe(fuso);
    return true;
  } catch {
    return false;
  }
}

function relogioDe(fuso: string): Intl.DateTimeFormat {
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: fuso,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatadores.set(fuso, f);
  }
  return f;
}

/** O relógio de parede no fuso, num instante: ano, mês (0-11), dia, hora, minuto. */
function paredeNoFuso(instante: Date, fuso: string): { ano: number; mes: number; dia: number; hora: number; minuto: number; segundo: number } {
  const p: Record<string, number> = {};
  for (const parte of relogioDe(fuso).formatToParts(instante)) if (parte.type !== "literal") p[parte.type] = Number(parte.value);
  return { ano: p.year ?? 1970, mes: (p.month ?? 1) - 1, dia: p.day ?? 1, hora: (p.hour ?? 0) % 24, minuto: p.minute ?? 0, segundo: p.second ?? 0 };
}

/** Quantos milissegundos o fuso está à frente do UTC, num instante. */
function deslocamento(instante: Date, fuso: string): number {
  const w = paredeNoFuso(instante, fuso);
  return Date.UTC(w.ano, w.mes, w.dia, w.hora, w.minuto, w.segundo) - Math.floor(instante.getTime() / 1000) * 1000;
}

/** O instante em que o relógio do fuso marca essa data e hora (veja o topo: pulo e repetição). */
function naHoraNoFuso(ano: number, mes: number, dia: number, h: number, m: number, fuso: string): Date {
  const parede = Date.UTC(ano, mes, dia, h, m);
  // Os dois deslocamentos possíveis perto desse horário (antes e depois de uma mudança).
  const antes = deslocamento(new Date(parede - 86_400_000), fuso);
  const depois = deslocamento(new Date(parede + 86_400_000), fuso);
  const candidatos = [...new Set([antes, depois])]
    .map((d) => parede - d)
    .filter((t) => deslocamento(new Date(t), fuso) === parede - t)
    .sort((a, b) => a - b);
  // Existe (uma vez ou duas): a primeira. Não existe (o pulo): o mesmo horário com o deslocamento de antes, que cai depois do pulo.
  return new Date(candidatos[0] ?? parede - antes);
}

function naHora(ano: number, mes: number, dia: number, hora: string, fuso?: string): Date {
  const [h, m] = hora.split(":").map(Number);
  if (fuso) return naHoraNoFuso(ano, mes, dia, h ?? 0, m ?? 0, fuso);
  return new Date(ano, mes, dia, h ?? 0, m ?? 0, 0, 0);
}

/** A data (ano, mês, dia) de `instante` no relógio do fuso, ou no local sem fuso. */
function dataDe(instante: Date, fuso?: string): { ano: number; mes: number; dia: number } {
  if (fuso) return paredeNoFuso(instante, fuso);
  return { ano: instante.getFullYear(), mes: instante.getMonth(), dia: instante.getDate() };
}

/** O dia da semana de uma data do calendário (sem fuso: o calendário é o mesmo em todo lugar). */
const diaDaSemana = (ano: number, mes: number, dia: number) => DIAS_DA_SEMANA[new Date(Date.UTC(ano, mes, dia)).getUTCDay()];

/** O próximo disparo estritamente depois de `depois`, ou null se não houver. */
function proximo(ag: Agendamento, depois: Date, fuso?: string): Date | null {
  const hoje = dataDe(depois, fuso);
  switch (ag.tipo) {
    case "manual":
      return null;
    case "uma_vez": {
      const [a, m, d] = ag.data.split("-").map(Number);
      const quando = naHora(a ?? 0, (m ?? 1) - 1, d ?? 1, ag.hora, fuso);
      return quando > depois ? quando : null;
    }
    case "semanal": {
      for (let i = 0; i <= 7; i++) {
        const c = new Date(Date.UTC(hoje.ano, hoje.mes, hoje.dia + i));
        const quando = naHora(c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate(), ag.hora, fuso);
        const dia = diaDaSemana(c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate());
        if (quando > depois && dia && ag.dias.includes(dia)) return quando;
      }
      return null;
    }
    case "mensal": {
      for (let i = 0; i <= 2; i++) {
        const c = new Date(Date.UTC(hoje.ano, hoje.mes + i, 1));
        const ano = c.getUTCFullYear();
        const mes = c.getUTCMonth();
        const quando = naHora(ano, mes, Math.min(ag.dia, ultimoDiaDoMes(ano, mes)), ag.hora, fuso);
        if (quando > depois) return quando;
      }
      return null;
    }
  }
}

/**
 * Os próximos `quantidade` disparos depois de `depois`. `fuso` (Etapa 38): no relógio desse
 * fuso; sem ele (ou um fuso que o sistema não conhece), no relógio local.
 */
export function proximosDisparos(ag: Agendamento, depois: Date, quantidade = 1, fuso?: string): Date[] {
  const z = fusoValido(fuso) ? fuso : undefined;
  const lista: Date[] = [];
  let cursor = depois;
  while (lista.length < quantidade) {
    const quando = proximo(ag, cursor, z);
    if (!quando) break;
    lista.push(quando);
    cursor = quando;
  }
  return lista;
}

/**
 * Disparos que caíram no intervalo (desde, ate]. Serve para descobrir o que venceu
 * enquanto o hubagentes estava fechado. Limitado para não varrer anos de minutos.
 */
export function disparosEntre(ag: Agendamento, desde: Date, ate: Date, limite = 366, fuso?: string): Date[] {
  const z = fusoValido(fuso) ? fuso : undefined;
  const lista: Date[] = [];
  let cursor = desde;
  while (lista.length < limite) {
    const quando = proximo(ag, cursor, z);
    if (!quando || quando > ate) break;
    lista.push(quando);
    cursor = quando;
  }
  return lista;
}

function juntarComE(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

/** Frase curta para humanos: "Dias úteis às 08:00", "Todo dia 5 às 09:00"... */
export function descreverAgendamento(ag: Agendamento): string {
  switch (ag.tipo) {
    case "manual":
      return "Só quando você mandar";
    case "uma_vez": {
      const [a, m, d] = ag.data.split("-");
      return `Uma vez, em ${d}/${m}/${a} às ${ag.hora}`;
    }
    case "mensal":
      return ag.dia > 28
        ? `Todo dia ${ag.dia} (ou o último dia do mês) às ${ag.hora}`
        : `Todo dia ${ag.dia} às ${ag.hora}`;
    case "semanal": {
      const dias = DIAS_DA_SEMANA.filter((d) => ag.dias.includes(d));
      if (dias.length === 7) return `Todo dia às ${ag.hora}`;
      if (dias.length === 5 && DIAS_UTEIS.every((d) => dias.includes(d))) return `Dias úteis às ${ag.hora}`;
      if (dias.length === 2 && dias.includes("sab") && dias.includes("dom")) return `Fins de semana às ${ag.hora}`;
      if (dias.length === 1) return `Toda ${NOME_DIA[dias[0]!]} às ${ag.hora}`;
      return `${juntarComE(dias.map((d) => NOME_DIA[d]))} às ${ag.hora}`.replace(/^./, (c) => c.toUpperCase());
    }
  }
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** "hoje às 08:00", "amanhã às 08:00", "ontem às 08:00" ou "seg, 24/11 às 08:00". */
export function formatarQuando(quando: Date, agora: Date): string {
  const hora = `${doisDigitos(quando.getHours())}:${doisDigitos(quando.getMinutes())}`;
  const inicio = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.round((inicio(quando) - inicio(agora)) / 86_400_000);
  if (dias === 0) return `hoje às ${hora}`;
  if (dias === 1) return `amanhã às ${hora}`;
  if (dias === -1) return `ontem às ${hora}`;
  const dia = NOME_DIA[DIAS_DA_SEMANA[quando.getDay()] ?? "dom"];
  const data = `${doisDigitos(quando.getDate())}/${doisDigitos(quando.getMonth() + 1)}`;
  const ano = quando.getFullYear() !== agora.getFullYear() ? `/${quando.getFullYear()}` : "";
  return `${dia}, ${data}${ano} às ${hora}`;
}
