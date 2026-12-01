import type { Agendamento } from "@hubagentes/nucleo";
import { CalendarClock, MailCheck, Pause, Play } from "lucide-react";
import { useState } from "react";
import { useLoja } from "../estado/loja";
import type { TarefaHud } from "../estado/tipos";
import { AgendaCampos, agendamentoValido, proximasFormatadas } from "./AgendaCampos";
import { Cartao } from "./campos";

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
        {tarefa.envio_aprovado && (
          <div className="envio-aprovado">
            <p>
              <MailCheck size={14} /> No horário, o e-mail para <strong>{tarefa.envio_aprovado.para.join(", ")}</strong> sai sem perguntar: você aprovou ao
              agendar. Outro endereço, ou uma execução manual, pergunta.
            </p>
            <button type="button" className="botao botao-p" onClick={() => acoes().esquecerEnvioAprovado(tarefa.id)}>
              Pedir confirmação de novo
            </button>
          </div>
        )}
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
