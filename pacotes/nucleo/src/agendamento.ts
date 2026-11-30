/**
 * Cálculo de horários de um agendamento. Tudo no horário local de quem roda o código
 * (no HUD, o do navegador). O fuso fica guardado na tarefa para o servidor usar depois.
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

function naHora(ano: number, mes: number, dia: number, hora: string): Date {
  const [h, m] = hora.split(":").map(Number);
  return new Date(ano, mes, dia, h ?? 0, m ?? 0, 0, 0);
}

const ultimoDiaDoMes = (ano: number, mes: number) => new Date(ano, mes + 1, 0).getDate();

/** O próximo disparo estritamente depois de `depois`, ou null se não houver. */
function proximo(ag: Agendamento, depois: Date): Date | null {
  switch (ag.tipo) {
    case "manual":
      return null;
    case "uma_vez": {
      const [a, m, d] = ag.data.split("-").map(Number);
      const quando = naHora(a ?? 0, (m ?? 1) - 1, d ?? 1, ag.hora);
      return quando > depois ? quando : null;
    }
    case "semanal": {
      for (let i = 0; i <= 7; i++) {
        const quando = naHora(depois.getFullYear(), depois.getMonth(), depois.getDate() + i, ag.hora);
        const dia = DIAS_DA_SEMANA[quando.getDay()];
        if (quando > depois && dia && ag.dias.includes(dia)) return quando;
      }
      return null;
    }
    case "mensal": {
      for (let i = 0; i <= 2; i++) {
        const ano = depois.getFullYear();
        const mes = depois.getMonth() + i;
        const dia = Math.min(ag.dia, ultimoDiaDoMes(ano, mes));
        const quando = naHora(ano, mes, dia, ag.hora);
        if (quando > depois) return quando;
      }
      return null;
    }
  }
}

/** Os próximos `quantidade` disparos depois de `depois`. */
export function proximosDisparos(ag: Agendamento, depois: Date, quantidade = 1): Date[] {
  const lista: Date[] = [];
  let cursor = depois;
  while (lista.length < quantidade) {
    const quando = proximo(ag, cursor);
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
export function disparosEntre(ag: Agendamento, desde: Date, ate: Date, limite = 366): Date[] {
  const lista: Date[] = [];
  let cursor = desde;
  while (lista.length < limite) {
    const quando = proximo(ag, cursor);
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
