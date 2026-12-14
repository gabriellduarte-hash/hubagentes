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
      <p className="dica">Um item novo, ou uma execução com erro, volta a perguntar. Execuções manuais perguntam, a não ser que a tarefa esteja como coordenada.</p>
    </div>
  );
}

/** O fuso deste computador (o do navegador). */
export const fusoDoComputador = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  } catch {
    return "America/Sao_Paulo";
  }
};

/** "America/Sao_Paulo" → "Horário de Brasília" (o nome que o sistema dá), ou o próprio id. */
export function nomeDoFuso(fuso: string): string {
  try {
    const nome = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, timeZoneName: "longGeneric" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value;
    return nome || fuso;
  } catch {
    return fuso;
  }
}

/** Etapa 38: o fuso dito por extenso, e o aviso quando o computador está em outro. */
function FusoDaTarefa({ tarefa }: { tarefa: TarefaHud }) {
  const local = fusoDoComputador();
  return (
    <div className="agenda-fuso">
      <p className="dica">
        Os horários seguem o relógio de <strong>{nomeDoFuso(tarefa.fuso)}</strong> ({tarefa.fuso}), com o horário de verão de lá quando houver.
      </p>
      {local !== tarefa.fuso && (
        <p className="dica dica-aviso">
          Este computador está em {nomeDoFuso(local)}: as datas abaixo aparecem no relógio dele.{" "}
          <button type="button" className="link" onClick={() => useLoja.getState().ajustarAgenda(tarefa.id, { fuso: local })}>
            Usar o fuso deste computador
          </button>
        </p>
      )}
    </div>
  );
}

export function AbaAgenda({ tarefa }: { tarefa: TarefaHud }) {
  const [rascunho, setRascunho] = useState<Agendamento>(tarefa.agendamento);
  const acoes = useLoja.getState;
  const mudou = JSON.stringify(rascunho) !== JSON.stringify(tarefa.agendamento);
  const proximas = proximasFormatadas(tarefa.agendamento, 5, undefined, tarefa.fuso);

  return (
    <div className="aba-pagina">
      <Cartao titulo="Quando esta tarefa roda">
        <AgendaCampos valor={rascunho} aoMudar={setRascunho} />
        <FusoDaTarefa tarefa={tarefa} />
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
        <JaAprovado tarefa={tarefa} />
      </Cartao>

      <Cartao titulo="Se o horário não der certo">
        <label className="campo">
          <span className="rotulo">O HUD de Criação estava desligado no horário</span>
          <select
            value={tarefa.ao_perder ?? "rodar"}
            onChange={(e) => acoes().ajustarAgenda(tarefa.id, { ao_perder: e.target.value as NonNullable<TarefaHud["ao_perder"]> })}
          >
            <option value="rodar">Rodar uma vez quando ele ligar</option>
            <option value="pular">Pular e esperar o próximo horário</option>
            <option value="perguntar">Perguntar para mim na conversa</option>
          </select>
        </label>
        <label className="campo">
          <span className="rotulo">A execução anterior ainda não terminou</span>
          <select
            value={tarefa.se_ocupada ?? "pular"}
            onChange={(e) => acoes().ajustarAgenda(tarefa.id, { se_ocupada: e.target.value as NonNullable<TarefaHud["se_ocupada"]> })}
          >
            <option value="pular">Pular este horário</option>
            <option value="esperar">Esperar ela terminar e rodar logo depois</option>
          </select>
        </label>
        <p className="dica">
          Um atraso de até 15 minutos ainda conta como na hora. Com o hub ligado (<code>npm run hub</code>), quem confere os horários é o servidor, mesmo
          com o navegador fechado. Sem o hub, só com esta página aberta.
        </p>
      </Cartao>
    </div>
  );
}
