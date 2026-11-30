import { describe, expect, it } from "vitest";
import { type Agendamento, Agendamento as EsquemaAgendamento, descreverAgendamento, disparosEntre, formatarQuando, proximosDisparos } from "../src/index";

// Datas no horário local, como o HUD usa. 24/11/2026 é uma terça-feira.
const em = (ano: number, mes: number, dia: number, h = 0, m = 0) => new Date(ano, mes - 1, dia, h, m);
const texto = (d: Date) =>
  `${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

const DIAS_UTEIS: Agendamento = { tipo: "semanal", dias: ["seg", "ter", "qua", "qui", "sex"], hora: "08:00" };

describe("proximosDisparos", () => {
  it("manual nunca dispara", () => {
    expect(proximosDisparos({ tipo: "manual" }, em(2026, 11, 24), 3)).toEqual([]);
  });

  it("dias úteis pulam o fim de semana", () => {
    const lista = proximosDisparos(DIAS_UTEIS, em(2026, 11, 26, 9, 0), 4).map(texto); // quinta 09:00
    expect(lista).toEqual(["27/11 08:00", "30/11 08:00", "1/12 08:00", "2/12 08:00"]);
  });

  it("no mesmo dia, antes do horário, ainda vale hoje", () => {
    expect(proximosDisparos(DIAS_UTEIS, em(2026, 11, 24, 7, 59), 1).map(texto)).toEqual(["24/11 08:00"]);
  });

  it("exatamente no horário conta como já disparado", () => {
    expect(proximosDisparos(DIAS_UTEIS, em(2026, 11, 24, 8, 0), 1).map(texto)).toEqual(["25/11 08:00"]);
  });

  it("dia 31 cai no último dia dos meses curtos", () => {
    const lista = proximosDisparos({ tipo: "mensal", dia: 31, hora: "18:00" }, em(2027, 1, 31, 19), 3).map(texto);
    expect(lista).toEqual(["28/2 18:00", "31/3 18:00", "30/4 18:00"]);
  });

  it("uma vez: só no futuro", () => {
    const ag: Agendamento = { tipo: "uma_vez", data: "2026-12-01", hora: "14:30" };
    expect(proximosDisparos(ag, em(2026, 11, 24), 3).map(texto)).toEqual(["1/12 14:30"]);
    expect(proximosDisparos(ag, em(2026, 12, 2), 3)).toEqual([]);
  });

  it("vira o ano", () => {
    const lista = proximosDisparos({ tipo: "semanal", dias: ["qui"], hora: "10:00" }, em(2026, 12, 30), 2);
    expect(lista.map((d) => d.toDateString())).toEqual([em(2026, 12, 31).toDateString(), em(2027, 1, 7).toDateString()]);
  });
});

describe("disparosEntre", () => {
  it("lista o que venceu enquanto o hub estava fechado, no intervalo (desde, até]", () => {
    const lista = disparosEntre(DIAS_UTEIS, em(2026, 11, 20, 8, 0), em(2026, 11, 24, 8, 0)).map(texto); // sexta → terça
    expect(lista).toEqual(["23/11 08:00", "24/11 08:00"]);
  });

  it("nada venceu", () => {
    expect(disparosEntre(DIAS_UTEIS, em(2026, 11, 24, 8, 1), em(2026, 11, 24, 23, 0))).toEqual([]);
  });

  it("tem limite para não varrer anos", () => {
    const todoDia: Agendamento = { tipo: "semanal", dias: ["dom", "seg", "ter", "qua", "qui", "sex", "sab"], hora: "08:00" };
    expect(disparosEntre(todoDia, em(2020, 1, 1), em(2026, 1, 1), 10)).toHaveLength(10);
  });
});

describe("descreverAgendamento", () => {
  it.each<[Agendamento, string]>([
    [{ tipo: "manual" }, "Só quando você mandar"],
    [DIAS_UTEIS, "Dias úteis às 08:00"],
    [{ tipo: "semanal", dias: ["sab", "dom"], hora: "10:00" }, "Fins de semana às 10:00"],
    [{ tipo: "semanal", dias: ["dom", "seg", "ter", "qua", "qui", "sex", "sab"], hora: "07:30" }, "Todo dia às 07:30"],
    [{ tipo: "semanal", dias: ["sex"], hora: "16:00" }, "Toda sex às 16:00"],
    [{ tipo: "semanal", dias: ["sex", "seg", "qua"], hora: "09:00" }, "Seg, qua e sex às 09:00"],
    [{ tipo: "mensal", dia: 5, hora: "09:00" }, "Todo dia 5 às 09:00"],
    [{ tipo: "mensal", dia: 31, hora: "18:00" }, "Todo dia 31 (ou o último dia do mês) às 18:00"],
    [{ tipo: "uma_vez", data: "2026-12-01", hora: "14:30" }, "Uma vez, em 01/12/2026 às 14:30"],
  ])("%j → %s", (ag, esperado) => {
    expect(descreverAgendamento(ag)).toBe(esperado);
  });
});

describe("formatarQuando", () => {
  const agora = em(2026, 11, 24, 12, 0);
  it.each([
    [em(2026, 11, 24, 8, 0), "hoje às 08:00"],
    [em(2026, 11, 25, 8, 0), "amanhã às 08:00"],
    [em(2026, 11, 23, 8, 0), "ontem às 08:00"],
    [em(2026, 11, 27, 16, 5), "sex, 27/11 às 16:05"],
    [em(2027, 1, 4, 9, 0), "seg, 04/01/2027 às 09:00"],
  ])("%s", (quando, esperado) => {
    expect(formatarQuando(quando, agora)).toBe(esperado);
  });
});

describe("esquema do agendamento", () => {
  it("recusa hora fora do formato e semana sem dias", () => {
    expect(EsquemaAgendamento.safeParse({ tipo: "semanal", dias: ["seg"], hora: "8h" }).success).toBe(false);
    expect(EsquemaAgendamento.safeParse({ tipo: "semanal", dias: [], hora: "08:00" }).success).toBe(false);
    expect(EsquemaAgendamento.safeParse({ tipo: "mensal", dia: 32, hora: "08:00" }).success).toBe(false);
  });
});
