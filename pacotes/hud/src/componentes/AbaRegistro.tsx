/**
 * Registro da tarefa: o histórico de execuções (cada uma com situação, gatilho, duração)
 * e, ao abrir uma, o rastro de tudo o que aconteceu nela. Embaixo, os eventos da tarefa
 * que não pertencem a uma execução (criada, agendamento alterado, horários perdidos...).
 */
import { type EstadoRodada, type Evento, formatarQuando, type Rodada } from "@hubagentes/nucleo";
import { CalendarClock, ChevronDown, ChevronRight, Play } from "lucide-react";
import { useState } from "react";
import { useLoja } from "../estado/loja";
import { catalogo, nomeDoTrabalho } from "../dados/catalogo";
import type { TarefaHud, VidaTarefa } from "../estado/tipos";
import { Segmentado } from "./campos";
import { cx } from "./util";

const VIDA_VAZIA: VidaTarefa = { eventos: [], rodadas: [] };

const ESTADO: Record<EstadoRodada, { rotulo: string; classe: string }> = {
  coletando: { rotulo: "Esperando material", classe: "pilula-aviso" },
  em_andamento: { rotulo: "Em andamento", classe: "pilula-info" },
  aguardando_voce: { rotulo: "Esperando você", classe: "pilula-aviso" },
  concluida: { rotulo: "Concluída", classe: "pilula-ok" },
  cancelada: { rotulo: "Cancelada", classe: "pilula-erro" },
};

const FILTROS = [
  { valor: "todas", rotulo: "Todas" },
  { valor: "abertas", rotulo: "Abertas" },
  { valor: "concluida", rotulo: "Concluídas" },
  { valor: "cancelada", rotulo: "Canceladas" },
] as const;
type Filtro = (typeof FILTROS)[number]["valor"];

const ABERTAS: readonly EstadoRodada[] = ["coletando", "em_andamento", "aguardando_voce"];

function duracao(r: Rodada): string {
  if (!r.terminada_em) return "—";
  const minutos = Math.round((Date.parse(r.terminada_em) - Date.parse(r.iniciada_em)) / 60_000);
  if (minutos < 1) return "menos de 1 min";
  if (minutos < 60) return `${minutos} min`;
  return `${Math.floor(minutos / 60)} h ${minutos % 60} min`;
}

const QUEM: Record<string, string> = { sistema: "Sistema", voce: "Você" };

function Rastro({ eventos }: { eventos: Evento[] }) {
  const agora = new Date();
  return (
    <ol className="rastro">
      {eventos.map((ev) => (
        <li key={ev.id}>
          <time>{formatarQuando(new Date(ev.em), agora)}</time>
          <strong>{QUEM[ev.autor] ?? (catalogo.has(ev.autor) ? `IA · ${nomeDoTrabalho(ev.autor)}` : "IA")}</strong>
          <span className="rastro-tipo">{ev.tipo.replace("_", " ")}</span>
          <span className="rastro-texto">{ev.texto.split("\n")[0]}</span>
        </li>
      ))}
    </ol>
  );
}

export function AbaRegistro({ tarefa }: { tarefa: TarefaHud }) {
  const vida = useLoja((s) => s.vidas[tarefa.id]) ?? VIDA_VAZIA;
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [aberta, setAberta] = useState<string | null>(null);
  const agora = new Date();

  const rodadas = [...vida.rodadas]
    .reverse()
    .filter((r) => (filtro === "todas" ? true : filtro === "abertas" ? ABERTAS.includes(r.estado) : r.estado === filtro));
  const daTarefa = vida.eventos.filter((e) => !e.execucao_id).reverse();
  const concluidas = vida.rodadas.filter((r) => r.estado === "concluida").length;

  return (
    <div className="aba-pagina aba-larga">
      <section className="cartao">
        <header className="cartao-topo">
          <h3>Execuções</h3>
          <span className="dica">
            {vida.rodadas.length} no total · {concluidas} concluídas
          </span>
        </header>
        <Segmentado rotulo="Filtrar execuções" opcoes={FILTROS} valor={filtro} aoMudar={setFiltro} pequeno />
        {rodadas.length === 0 ? (
          <p className="dica">Nenhuma execução {filtro === "todas" ? "ainda" : "neste filtro"}.</p>
        ) : (
          <div className="tabela-rodadas" role="table" aria-label="Execuções">
            <div className="linha-rodada cabecalho" role="row">
              <span role="columnheader">#</span>
              <span role="columnheader">Início</span>
              <span role="columnheader">Gatilho</span>
              <span role="columnheader">Situação</span>
              <span role="columnheader">Duração</span>
              <span role="columnheader">Resumo</span>
            </div>
            {rodadas.map((r) => {
              const expandida = aberta === r.id;
              return (
                <div key={r.id} className={cx("rodada", expandida && "expandida")}>
                  <button
                    type="button"
                    className="linha-rodada"
                    role="row"
                    aria-expanded={expandida}
                    onClick={() => setAberta(expandida ? null : r.id)}
                  >
                    <span role="cell" className="numero">
                      {expandida ? <ChevronDown size={13} /> : <ChevronRight size={13} />}#{r.numero}
                    </span>
                    <span role="cell">{formatarQuando(new Date(r.iniciada_em), agora)}</span>
                    <span role="cell" className="gatilho">
                      {r.gatilho === "agendamento" ? <CalendarClock size={13} /> : <Play size={13} />}
                      {r.gatilho === "agendamento" ? "Agendamento" : r.gatilho === "operacao" ? "Operação" : "Manual"}
                    </span>
                    <span role="cell">
                      <span className={cx("pilula", ESTADO[r.estado].classe)}>{ESTADO[r.estado].rotulo}</span>
                    </span>
                    <span role="cell">{duracao(r)}</span>
                    <span role="cell" className="resumo">
                      {r.resumo ?? "—"}
                    </span>
                  </button>
                  {expandida && <Rastro eventos={vida.eventos.filter((e) => e.execucao_id === r.id)} />}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="cartao">
        <header className="cartao-topo">
          <h3>Eventos da tarefa</h3>
        </header>
        {daTarefa.length === 0 ? <p className="dica">Nada por aqui ainda.</p> : <Rastro eventos={daTarefa} />}
      </section>
    </div>
  );
}
