/**
 * Etapa 28 (wireframe v0.2, §12): a Agenda. Tudo o que roda sozinho num lugar só: as próximas
 * execuções dos próximos 7 dias e as tarefas agendadas, com pausar e mudar o horário. Funciona com
 * ou sem o hub (os horários vêm das tarefas). Os gatilhos (reagir a um commit, a um arquivo) ficam
 * na aba Agendamento de cada tarefa, e a página "Começam sozinhas" mostra os dois juntos (D96).
 */
import { descreverAgendamento, formatarQuando, proximosDisparos } from "@hubagentes/nucleo";
import { CalendarClock, Check, CircleX, Pause, Play, Zap } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useLoja } from "../estado/loja";
import type { TarefaHud } from "../estado/tipos";
import { cx, plural } from "./util";

const SEMANA = 7 * 86_400_000;
const POR_TAREFA = 14;

const doisDigitos = (n: number) => String(n).padStart(2, "0");
const hora = (d: Date) => `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;

function rotuloDoDia(d: Date, agora: Date): string {
  return formatarQuando(d, agora)
    .replace(/ às \d\d:\d\d$/, "")
    .replace(/^./, (c) => c.toUpperCase());
}

/** As execuções previstas para os próximos 7 dias, em ordem. */
export function proximasDaSemana(tarefas: readonly TarefaHud[], agora: Date) {
  const ate = agora.getTime() + SEMANA;
  return tarefas
    .filter((t) => t.ativa && t.agendamento.tipo !== "manual")
    .flatMap((t) => proximosDisparos(t.agendamento, agora, POR_TAREFA, t.fuso).filter((d) => d.getTime() <= ate).map((quando) => ({ tarefa: t, quando })))
    .sort((a, b) => a.quando.getTime() - b.quando.getTime());
}

export function PaginaAgenda() {
  const { tarefas, vidas } = useLoja(useShallow((s) => ({ tarefas: s.tarefas, vidas: s.vidas })));
  const acoes = useLoja.getState;
  const agora = new Date();
  const agendadas = tarefas.filter((t) => t.agendamento.tipo !== "manual");
  const proximas = proximasDaSemana(tarefas, agora);
  const dias = new Map<string, typeof proximas>();
  for (const p of proximas) {
    const dia = p.quando.toDateString();
    dias.set(dia, [...(dias.get(dia) ?? []), p]);
  }
  const abrir = (t: TarefaHud, aba: "conversa" | "agenda" = "conversa") => acoes().navegar({ pagina: "tarefa", id: t.id, aba });

  return (
    <div className="pagina pagina-agenda">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">O que roda sozinho</span>
          <h1>Agenda</h1>
          <p className="dica">
            As tarefas agendadas e as próximas execuções. No horário, o hub começa sozinho; o que precisa de você (material,
            aprovação, permissão) espera na conversa da tarefa.
          </p>
        </div>
        <button type="button" className="botao botao-fantasma botao-p" onClick={() => acoes().navegar({ pagina: "operacoes" })}>
          <Zap size={13} /> Começam sozinhas
        </button>
      </header>

      {agendadas.length === 0 ? (
        <div className="cartao vazio-agenda">
          <CalendarClock size={18} />
          <div>
            <strong>Nenhuma tarefa agendada.</strong>
            <p className="dica">
              Numa tarefa, abra a aba Agendamento e escolha os dias e o horário. Ou escreva no pedido, por exemplo
              {" \"toda segunda às 8h\""}: o roteiro propõe o agendamento.
            </p>
          </div>
        </div>
      ) : (
        <div className="pilha">
          <section aria-label="Próximos 7 dias">
            <h2 className="secao-titulo">Próximos 7 dias</h2>
            {proximas.length === 0 ? (
              <p className="dica">Nada nos próximos 7 dias{agendadas.some((t) => !t.ativa) ? ": há tarefas pausadas." : "."}</p>
            ) : (
              <ol className="agenda-dias">
                {[...dias.entries()].map(([dia, itens]) => (
                  <li key={dia}>
                    <span className="agenda-dia">{rotuloDoDia(itens[0]!.quando, agora)}</span>
                    <ul>
                      {itens.map(({ tarefa, quando }) => (
                        <li key={`${tarefa.id}:${quando.getTime()}`}>
                          <button type="button" className="agenda-item" onClick={() => abrir(tarefa)}>
                            <time>{hora(quando)}</time>
                            <span>{tarefa.nome || "Tarefa sem nome"}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section aria-label="Tarefas agendadas">
            <h2 className="secao-titulo">
              Tarefas agendadas <span>{agendadas.length}</span>
            </h2>
            <ul className="lista-operacoes">
              {agendadas.map((t) => {
                const ultima = vidas[t.id]?.rodadas.findLast((r) => r.gatilho === "agendamento");
                const proxima = t.ativa ? proximosDisparos(t.agendamento, agora, 1, t.fuso)[0] : undefined;
                return (
                  <li key={t.id} className={cx("cartao operacao", !t.ativa && "pausada")}>
                    <div className="operacao-topo">
                      <div>
                        <strong>{t.nome || "Tarefa sem nome"}</strong>
                        <small>
                          {descreverAgendamento(t.agendamento)}
                          {t.ativa ? (proxima ? ` · próxima: ${formatarQuando(proxima, agora)}` : " · sem horário pela frente") : " · pausada"}
                        </small>
                        {ultima && (
                          <small className={cx("agenda-ultima", ultima.estado === "cancelada" && "agenda-ultima-falhou")}>
                            {ultima.estado === "concluida" ? <Check size={12} /> : ultima.estado === "cancelada" ? <CircleX size={12} /> : null}
                            Última no horário: #{ultima.numero}, {formatarQuando(new Date(ultima.iniciada_em), agora)}
                            {ultima.estado === "concluida" ? ", concluída" : ultima.estado === "cancelada" ? ", cancelada" : ", em aberto"}
                          </small>
                        )}
                      </div>
                      <span className="acoes">
                        <button type="button" className="botao botao-p" onClick={() => acoes().alternarAtiva(t.id)}>
                          {t.ativa ? <Pause size={13} /> : <Play size={13} />} {t.ativa ? "Pausar" : "Retomar"}
                        </button>
                        <button type="button" className="botao botao-fantasma botao-p" onClick={() => abrir(t, "agenda")}>
                          Mudar horário
                        </button>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="dica">
              {plural(agendadas.filter((t) => t.ativa).length, "tarefa ativa", "tarefas ativas")}
              {agendadas.some((t) => !t.ativa) ? `, ${plural(agendadas.filter((t) => !t.ativa).length, "pausada", "pausadas")}` : ""}.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
