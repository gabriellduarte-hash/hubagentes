import { daTarefa, descreverAgendamento } from "@hubagentes/nucleo";
import { CircleX, LoaderCircle, MessagesSquare, Pause, Play, ScrollText, CalendarClock, Trash, TriangleExclamationPoint, Workflow } from "lucide-react";
import { ProvedorDiagnostico, useDiagnostico } from "../estado/contexto";
import { blocoAberto } from "../estado/atividade";
import { fraseViva, useMotores } from "../motores/conexoes";
import { useLoja } from "../estado/loja";
import { rodadaAberta } from "../estado/rodar";
import type { Aba, TarefaHud } from "../estado/tipos";
import { AbaAgenda } from "./AbaAgenda";
import { AbaConversa } from "./AbaConversa";
import { AbaRegistro } from "./AbaRegistro";
import { proximasFormatadas } from "./AgendaCampos";
import { Canvas } from "./Canvas";
import { Inspetor } from "./Inspetor";
import { Pecas } from "./Pecas";
import { ProjetoDaTarefa } from "./PaginaProjetos";
import { cx, plural } from "./util";

const ABAS: { aba: Aba; rotulo: string; icone: typeof Workflow }[] = [
  { aba: "conversa", rotulo: "Conversa", icone: MessagesSquare },
  { aba: "fluxo", rotulo: "Fluxo", icone: Workflow },
  { aba: "agenda", rotulo: "Agendamento", icone: CalendarClock },
  { aba: "registro", rotulo: "Registro", icone: ScrollText },
];

function Cabecalho({ tarefa, aba }: { tarefa: TarefaHud; aba: Aba }) {
  const vida = useLoja((s) => s.vidas[tarefa.id]);
  const acoes = useLoja.getState;
  const { erros, avisos } = useDiagnostico();
  const aberta = vida ? rodadaAberta(vida) : undefined;
  const agentes = useLoja((s) => s.agentes);
  const bloco = aberta ? blocoAberto(vida, tarefa, agentes) : undefined;
  const trabalho = useMotores((s) => daTarefa(s.trabalhos, tarefa.id)[0]);
  const falha = useMotores((s) => daTarefa(s.falhas, tarefa.id)[0]);
  const frase = bloco ? fraseViva(bloco, trabalho, falha) : undefined;
  // Parada por falha de motor conta como "esperando você".
  const estadoPilula = frase?.parada ? "aguardando_voce" : bloco?.estado;
  const proxima = tarefa.ativa ? proximasFormatadas(tarefa.agendamento, 1)[0] : undefined;
  const agendada = tarefa.agendamento.tipo !== "manual";

  return (
    <header className="cabecalho-tarefa">
      <div className="cabecalho-linha">
        <input
          className="nome-tarefa"
          value={tarefa.nome}
          onChange={(e) => acoes().renomearTarefa(tarefa.id, e.target.value)}
          aria-label="Nome da tarefa"
          placeholder="Nome da tarefa"
        />
        <div className="acoes">
          {agendada && (
            <button type="button" className="botao" onClick={() => acoes().alternarAtiva(tarefa.id)}>
              {tarefa.ativa ? <Pause size={14} /> : <Play size={14} />}
              <span>{tarefa.ativa ? "Pausar" : "Retomar"}</span>
            </button>
          )}
          <button
            type="button"
            className="botao"
            disabled={!!aberta}
            title={aberta ? `A execução #${aberta.numero} ainda está aberta` : "Começar uma execução agora"}
            onClick={() => {
              acoes().executar(tarefa.id);
              if (aba !== "conversa") acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "conversa" });
            }}
          >
            <Play size={14} />
            <span>Executar agora</span>
          </button>
          <button
            type="button"
            className="botao botao-icone botao-fantasma"
            aria-label="Excluir tarefa"
            title="Excluir tarefa"
            onClick={() =>
              window.confirm(`Excluir a tarefa "${tarefa.nome}"? A conversa e o registro dela também somem.`) &&
              acoes().excluirTarefa(tarefa.id)
            }
          >
            <Trash size={15} />
          </button>
        </div>
      </div>
      <div className="cabecalho-meta">
        <span className={cx("meta", !tarefa.ativa && agendada && "meta-pausada")}>
          <CalendarClock size={13} />
          {descreverAgendamento(tarefa.agendamento)}
          {agendada && (tarefa.ativa ? (proxima ? ` · próxima: ${proxima}` : "") : " · pausada")}
        </span>
        <ProjetoDaTarefa tarefaId={tarefa.id} projetoId={tarefa.projeto} />
        {bloco && (
          <button
            type="button"
            className={cx("status-exec", `status-exec-${estadoPilula}`)}
            title={frase?.texto}
            onClick={() => acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "conversa" })}
          >
            {estadoPilula === "em_andamento" ? <LoaderCircle size={12} className="girando" /> : <span className="sinal sinal-esperando" />}
            {estadoPilula === "em_andamento" ? "Executando" : frase?.parada ? "Parado" : "Esperando você"} · {bloco.feitas} de{" "}
            {bloco.total}
            <span className="status-exec-barra" aria-hidden="true">
              <span style={{ width: `${(100 * bloco.feitas) / Math.max(1, bloco.total)}%` }} />
            </span>
          </button>
        )}
        {(erros > 0 || avisos > 0) && (
          <button
            type="button"
            className={cx("pilula", erros ? "pilula-erro" : "pilula-aviso")}
            onClick={() => {
              acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "fluxo" });
              acoes().selecionar({ tipo: "geral" });
            }}
            title="Ver no fluxo"
          >
            {erros ? <CircleX size={11} /> : <TriangleExclamationPoint size={11} />}
            {erros ? plural(erros, "erro no fluxo", "erros no fluxo") : plural(avisos, "aviso", "avisos")}
          </button>
        )}
      </div>
      <nav className="abas-pagina" aria-label="Seções da tarefa">
        {ABAS.map(({ aba: a, rotulo, icone: Icone }) => (
          <button
            key={a}
            type="button"
            aria-current={a === aba ? "page" : undefined}
            className={cx("aba-pagina-botao", a === aba && "ativa")}
            onClick={() => acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: a })}
          >
            <Icone size={14} />
            {rotulo}
            {a === "registro" && vida?.rodadas.length ? <span className="contador">{vida.rodadas.length}</span> : null}
          </button>
        ))}
      </nav>
    </header>
  );
}

export function PaginaTarefa({ id, aba }: { id: string; aba: Aba }) {
  const tarefa = useLoja((s) => s.tarefas.find((t) => t.id === id));
  const navegar = useLoja((s) => s.navegar);

  if (!tarefa) {
    return (
      <div className="pagina pagina-estreita">
        <h1>Tarefa não encontrada</h1>
        <p className="dica">Ela pode ter sido excluída.</p>
        <button type="button" className="botao" onClick={() => navegar({ pagina: "inicio" })}>
          Voltar ao início
        </button>
      </div>
    );
  }

  return (
    <ProvedorDiagnostico tarefaId={id}>
      <div className="pagina-tarefa">
        <Cabecalho tarefa={tarefa} aba={aba} />
        <div className="aba-conteudo" key={`${id}:${aba}`}>
          {aba === "conversa" && <AbaConversa tarefa={tarefa} />}
          {aba === "fluxo" && (
            <div className="fluxo area-canvas">
              <Canvas />
              <Pecas />
              <Inspetor />
            </div>
          )}
          {aba === "agenda" && <AbaAgenda tarefa={tarefa} />}
          {aba === "registro" && <AbaRegistro tarefa={tarefa} />}
        </div>
      </div>
    </ProvedorDiagnostico>
  );
}
