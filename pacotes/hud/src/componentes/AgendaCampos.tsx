/**
 * Campos de agendamento, sem cron: tipo (manual, semanal, mensal, uma vez), dias, dia do mês,
 * data e hora. Mostra a frase em português do que ficou escolhido.
 */
import {
  Agendamento as EsquemaAgendamento,
  type Agendamento,
  type DiaSemana,
  descreverAgendamento,
  formatarQuando,
  proximosDisparos,
} from "@hubagentes/nucleo";
import { useId } from "react";
import { Segmentado } from "./campos";

const TIPOS = [
  { valor: "manual", rotulo: "Sem horário" },
  { valor: "semanal", rotulo: "Semanal" },
  { valor: "mensal", rotulo: "Mensal" },
  { valor: "uma_vez", rotulo: "Uma vez" },
] as const;

/** Segunda primeiro: é como se pensa a semana de trabalho. */
const DIAS: { dia: DiaSemana; letra: string; nome: string }[] = [
  { dia: "seg", letra: "S", nome: "Segunda" },
  { dia: "ter", letra: "T", nome: "Terça" },
  { dia: "qua", letra: "Q", nome: "Quarta" },
  { dia: "qui", letra: "Q", nome: "Quinta" },
  { dia: "sex", letra: "S", nome: "Sexta" },
  { dia: "sab", letra: "S", nome: "Sábado" },
  { dia: "dom", letra: "D", nome: "Domingo" },
];
const UTEIS: DiaSemana[] = ["seg", "ter", "qua", "qui", "sex"];
const TODOS: DiaSemana[] = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

const doisDigitos = (n: number) => String(n).padStart(2, "0");
function amanha(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
}

/** Ao trocar de tipo, mantém a hora que já estava escolhida. */
function trocarTipo(tipo: Agendamento["tipo"], atual: Agendamento): Agendamento {
  const hora = "hora" in atual ? atual.hora : "08:00";
  switch (tipo) {
    case "manual":
      return { tipo };
    case "semanal":
      return { tipo, dias: atual.tipo === "semanal" ? atual.dias : [...UTEIS], hora };
    case "mensal":
      return { tipo, dia: atual.tipo === "mensal" ? atual.dia : 1, hora };
    case "uma_vez":
      return { tipo, data: atual.tipo === "uma_vez" ? atual.data : amanha(), hora };
  }
}

export const agendamentoValido = (ag: Agendamento) => EsquemaAgendamento.safeParse(ag).success;

export function AgendaCampos({
  valor,
  aoMudar,
  semHorario,
}: {
  valor: Agendamento;
  aoMudar: (ag: Agendamento) => void;
  /** Etapa 38: o resumo quando não há horário (com gatilhos, a tarefa ainda começa sozinha). */
  semHorario?: string | undefined;
}) {
  const idHora = useId();
  const idDia = useId();
  const idData = useId();
  const valido = agendamentoValido(valor);

  function alternarDia(dia: DiaSemana) {
    if (valor.tipo !== "semanal") return;
    const dias = valor.dias.includes(dia) ? valor.dias.filter((d) => d !== dia) : [...valor.dias, dia];
    aoMudar({ ...valor, dias });
  }

  const hora =
    valor.tipo === "manual" ? null : (
      <div className="campo campo-hora">
        <label htmlFor={idHora}>Horário</label>
        <input
          id={idHora}
          type="time"
          value={valor.hora}
          onChange={(e) => e.target.value && aoMudar({ ...valor, hora: e.target.value })}
        />
      </div>
    );

  return (
    <div className="agenda-campos">
      <Segmentado rotulo="Quando rodar" opcoes={TIPOS} valor={valor.tipo} aoMudar={(t) => aoMudar(trocarTipo(t, valor))} />

      {valor.tipo === "semanal" && (
        <div className="agenda-linha">
          <div className="campo">
            <span className="rotulo">Dias</span>
            <div className="dias" role="group" aria-label="Dias da semana">
              {DIAS.map(({ dia, letra, nome }) => (
                <button
                  key={dia}
                  type="button"
                  className="dia"
                  aria-pressed={valor.dias.includes(dia)}
                  aria-label={nome}
                  title={nome}
                  onClick={() => alternarDia(dia)}
                >
                  {letra}
                </button>
              ))}
            </div>
            <div className="atalhos">
              <button type="button" className="chip" onClick={() => aoMudar({ ...valor, dias: [...UTEIS] })}>
                Dias úteis
              </button>
              <button type="button" className="chip" onClick={() => aoMudar({ ...valor, dias: [...TODOS] })}>
                Todo dia
              </button>
            </div>
          </div>
          {hora}
        </div>
      )}

      {valor.tipo === "mensal" && (
        <div className="agenda-linha">
          <div className="campo">
            <label htmlFor={idDia}>Dia do mês</label>
            <select id={idDia} value={valor.dia} onChange={(e) => aoMudar({ ...valor, dia: Number(e.target.value) })}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          {hora}
        </div>
      )}

      {valor.tipo === "uma_vez" && (
        <div className="agenda-linha">
          <div className="campo">
            <label htmlFor={idData}>Data</label>
            <input
              id={idData}
              type="date"
              value={valor.data}
              onChange={(e) => e.target.value && aoMudar({ ...valor, data: e.target.value })}
            />
          </div>
          {hora}
        </div>
      )}

      <p className={valido ? "frase-agenda" : "frase-agenda frase-erro"}>
        {!valido ? "Escolha pelo menos um dia." : valor.tipo === "manual" && semHorario ? semHorario : descreverAgendamento(valor)}
      </p>
    </div>
  );
}

/** As próximas execuções, já formatadas ("amanhã às 08:00"). `fuso`: o da tarefa (Etapa 38). */
export function proximasFormatadas(ag: Agendamento, quantidade: number, agora = new Date(), fuso?: string): string[] {
  if (!agendamentoValido(ag)) return [];
  return proximosDisparos(ag, agora, quantidade, fuso).map((d) => formatarQuando(d, agora));
}
