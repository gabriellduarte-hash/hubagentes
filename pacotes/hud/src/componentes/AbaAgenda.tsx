import { type Agendamento, aprovacoesDaTarefa, descreverAprovacao } from "@hubagentes/nucleo";
import { CalendarClock, MailCheck, Pause, Play, X } from "lucide-react";
import { useState } from "react";
import { useLoja } from "../estado/loja";
import type { TarefaHud } from "../estado/tipos";
import { AgendaCampos, agendamentoValido, proximasFormatadas } from "./AgendaCampos";
import { Cartao } from "./campos";

/**
 * Etapa 18 (D55): o que já foi aprovado nesta tarefa. No horário (e, com o agente coordenado,
 * em qualquer execução) isso segue sem perguntar; cada item se desfaz aqui.
 */
function JaAprovado({ tarefa }: { tarefa: TarefaHud }) {
  const vida = useLoja((s) => s.vidas[tarefa.id]);
  const itens = aprovacoesDaTarefa(tarefa, vida);
  const agendada = tarefa.agendamento.tipo !== "manual";
  if (!itens.length) {
    return agendada ? (
      <p className="dica">
        A primeira execução pergunta antes de enviar ou mudar algo. Se você permitir tudo e ela terminar sem erro, as próximas seguem sozinhas para esses
        mesmos itens.
      </p>
    ) : null;
  }
  return (
    <div className="envio-aprovado">
      <p>
        <MailCheck size={14} /> No horário, segue sem perguntar:
      </p>
      <ul className="lista-aprovacoes">
        {itens.map((a) => (
          <li key={`${a.origem}:${a.ferramenta}:${a.alvo}:${a.detalhe ?? ""}`}>
            <span>
              {descreverAprovacao(a)}{" "}
              <small>
                {a.origem === "agendar" ? "(você aprovou ao agendar)" : a.origem === "primeira_execucao" ? "(permitido numa execução sem erro)" : "(você marcou)"}
              </small>
            </span>
            <button type="button" className="botao botao-icone botao-fantasma botao-p" title="Voltar a perguntar" aria-label={`Voltar a perguntar: ${descreverAprovacao(a)}`} onClick={() => useLoja.getState().esquecerAprovacao(tarefa.id, a)}>
              <X size={13} />
            </button>
          </li>
        ))}
      </ul>
      <p className="dica">Um item novo, ou uma execução com erro, volta a perguntar. Execuções manuais perguntam, a não ser que o agente esteja como coordenado.</p>
    </div>
  );
}

export function AbaAgenda({ tarefa }: { tarefa: TarefaHud }) {
  const [rascunho, setRascunho] = useState<Agendamento>(tarefa.agendamento);
  const acoes = useLoja.getState;
  const mudou = JSON.stringify(rascunho) !== JSON.stringify(tarefa.agendamento);
  const proximas = proximasFormatadas(tarefa.agendamento, 5);

  return (
    <div className="aba-pagina">
      <Cartao titulo="Quando esta tarefa roda">
        <AgendaCampos valor={rascunho} aoMudar={setRascunho} />
        <div className="linha-botoes">
          <button
            type="button"
            className="botao botao-primario"
            disabled={!mudou || !agendamentoValido(rascunho)}
            onClick={() => acoes().salvarAgendamento(tarefa.id, rascunho)}
          >
            Salvar agendamento
          </button>
          {mudou && (
            <button type="button" className="botao botao-fantasma" onClick={() => setRascunho(tarefa.agendamento)}>
              Desfazer
            </button>
          )}
        </div>
      </Cartao>

      <Cartao
        titulo="Próximas execuções"
        extra={
          tarefa.agendamento.tipo !== "manual" && (
            <button type="button" className="botao" onClick={() => acoes().alternarAtiva(tarefa.id)}>
              {tarefa.ativa ? <Pause size={14} /> : <Play size={14} />}
              {tarefa.ativa ? "Pausar" : "Retomar"}
            </button>
          )
        }
      >
        {tarefa.agendamento.tipo === "manual" ? (
          <p className="dica">Esta tarefa só roda quando você clica em "Executar agora".</p>
        ) : !tarefa.ativa ? (
          <p className="dica">Pausada. Os horários não disparam até você retomar.</p>
        ) : proximas.length === 0 ? (
          <p className="dica">Nenhum horário pela frente.</p>
        ) : (
          <ol className="proximas">
            {proximas.map((p) => (
              <li key={p}>
                <CalendarClock size={14} /> {p}
              </li>
            ))}
          </ol>
        )}
        <p className="dica">Fuso: {tarefa.fuso}</p>
        <JaAprovado tarefa={tarefa} />
      </Cartao>

      <Cartao titulo="Como os horários funcionam">
        <ul className="explicacao">
          <li>No horário, a conversa da tarefa começa uma execução e pede o material das entradas.</li>
          <li>
            Se o hubagentes estiver desligado no horário, a tarefa roda <strong>uma vez</strong> quando ele voltar, e o
            registro mostra os horários perdidos.
          </li>
          <li>Se a execução anterior ainda estiver aberta, o horário é pulado e fica no registro.</li>
          <li>
            Com o hub ligado (<code>npm run hub</code>), quem confere os horários é o servidor, mesmo com o navegador
            fechado. Sem o hub, só com esta página aberta.
          </li>
        </ul>
      </Cartao>
    </div>
  );
}
