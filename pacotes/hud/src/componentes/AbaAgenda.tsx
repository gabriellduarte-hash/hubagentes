import { type Agendamento, aprovacoesDaTarefa, descreverAprovacao, formatarQuando, oQueSaiu } from "@hubagentes/nucleo";
import { CalendarClock, FileText, MailCheck, Pause, Play, X } from "lucide-react";
import { useState } from "react";
import { armazenamento } from "../estado/armazenamento";
import { AVISAR_NO_COMPUTADOR, avisarNoComputadorLigado } from "../estado/avisoDePronto";
import { useLoja } from "../estado/loja";
import { useGatilhos } from "../estado/operacoes";
import { usePainel } from "../estado/painel";
import type { TarefaHud } from "../estado/tipos";
import { abrirArquivoSalvo } from "../visualizador/Visualizador";
import { AgendaCampos, agendamentoValido, proximasFormatadas } from "./AgendaCampos";
import { Cartao } from "./campos";
import { GatilhosDaTarefa } from "./GatilhosDaTarefa";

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

const GATILHO_CURTO = { agendamento: "pelo horário", operacao: "por um gatilho", manual: "você pediu" } as const;

/** Etapa 38: o histórico simples. Cada execução que terminou, com o que saiu dela. */
function OQueSaiu({ tarefa }: { tarefa: TarefaHud }) {
  const vida = useLoja((s) => s.vidas[tarefa.id]);
  const saidas = vida ? oQueSaiu(vida, 8) : [];
  const ver = (execucaoId: string) => {
    useLoja.getState().navegar({ pagina: "tarefa", id: tarefa.id, aba: "conversa" });
    usePainel.getState().focar(execucaoId);
  };
  return (
    <Cartao titulo="O que saiu">
      {saidas.length === 0 ? (
        <p className="dica">Nenhuma execução terminou ainda. Cada uma que terminar aparece aqui, com a entrega.</p>
      ) : (
        <ul className="o-que-saiu">
          {saidas.map((s) => (
            <li key={s.execucao_id} className={s.estado === "cancelada" ? "o-que-saiu-cancelada" : undefined}>
              <div className="o-que-saiu-topo">
                <strong>{formatarQuando(new Date(s.quando), new Date())}</strong>
                <span className="dica">
                  #{s.numero} · {GATILHO_CURTO[s.gatilho]}
                </span>
                <button type="button" className="link" onClick={() => ver(s.execucao_id)}>
                  Ver
                </button>
              </div>
              {s.estado === "cancelada" ? (
                <p className="dica">Não saiu nada: {s.motivo}</p>
              ) : (
                <>
                  {s.resumo && <p>{s.resumo}</p>}
                  {s.entregues.length > 0 && (
                    // Etapa 40: o que a IA entregou (o PDF do report) abre direto daqui.
                    <p className="o-que-saiu-arquivos">
                      <FileText size={13} />
                      {s.entregues.map((e, i) => (
                        <span key={e.caminho}>
                          {i > 0 && ", "}
                          <button type="button" className="link" title={e.caminho} onClick={() => void abrirArquivoSalvo(e.caminho)}>
                            {e.nome}
                          </button>
                        </span>
                      ))}
                    </p>
                  )}
                  {s.arquivos.length > 0 && (
                    <p className="o-que-saiu-arquivos">
                      <FileText size={13} /> {s.arquivos.join(", ")}
                    </p>
                  )}
                  {!s.resumo && s.arquivos.length === 0 && s.entregues.length === 0 && <p className="dica">A entrega está na conversa.</p>}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

/** Etapa 38: a notificação do computador quando uma execução que começou sozinha fica pronta. */
function AvisarNoComputador() {
  const [ligado, setLigado] = useState(avisarNoComputadorLigado);
  const [problema, setProblema] = useState("");
  async function mudar(querer: boolean) {
    setProblema("");
    if (!querer) {
      armazenamento.gravar(AVISAR_NO_COMPUTADOR, "nao");
      setLigado(false);
      return;
    }
    if (typeof Notification === "undefined") {
      setProblema("Este navegador não mostra notificações. O aviso continua aparecendo aqui na tela.");
      return;
    }
    const permissao = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permissao !== "granted") {
      setProblema("O navegador não deixou mostrar notificações. Libere nas configurações do site e tente de novo.");
      return;
    }
    armazenamento.gravar(AVISAR_NO_COMPUTADOR, "sim");
    setLigado(true);
  }
  return (
    <>
      <label className="opcao-linha">
        <input type="checkbox" checked={ligado} onChange={(e) => void mudar(e.target.checked)} />
        <span>
          <strong>Avisar no computador quando ficar pronta</strong>
          <small className="dica">
            Quando uma execução que começou sozinha termina, o HUD de Criação mostra um aviso com a entrega. Marcando aqui, também aparece uma
            notificação do computador (vale para todas as tarefas).
          </small>
        </span>
      </label>
      {problema && <p className="dica dica-aviso">{problema}</p>}
    </>
  );
}

export function AbaAgenda({ tarefa }: { tarefa: TarefaHud }) {
  const [rascunho, setRascunho] = useState<Agendamento>(tarefa.agendamento);
  const acoes = useLoja.getState;
  const mudou = JSON.stringify(rascunho) !== JSON.stringify(tarefa.agendamento);
  const proximas = proximasFormatadas(tarefa.agendamento, 5, undefined, tarefa.fuso);
  // Etapa 38 (D96): os gatilhos desta tarefa (do hub).
  const { conectado, dados, erro, ler } = useGatilhos();
  const gatilhos = dados?.operacoes.filter((o) => o.tarefa_id === tarefa.id) ?? [];
  const comecaSozinha = tarefa.agendamento.tipo !== "manual" || gatilhos.length > 0;

  return (
    <div className="aba-pagina">
      <Cartao titulo="Quando esta tarefa roda">
        <AgendaCampos valor={rascunho} aoMudar={setRascunho} semHorario={gatilhos.length ? "Sem horário: começa pelos gatilhos" : undefined} />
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
          comecaSozinha && (
            <button type="button" className="botao" onClick={() => acoes().alternarAtiva(tarefa.id)}>
              {tarefa.ativa ? <Pause size={14} /> : <Play size={14} />}
              {tarefa.ativa ? "Pausar" : "Retomar"}
            </button>
          )
        }
      >
        {!comecaSozinha ? (
          <p className="dica">Esta tarefa só roda quando você clica em "Executar agora".</p>
        ) : !tarefa.ativa ? (
          <p className="dica">Pausada. Os horários e os gatilhos não começam a tarefa até você retomar.</p>
        ) : tarefa.agendamento.tipo === "manual" ? (
          <p className="dica">Sem horário: começa pelos gatilhos abaixo (ou quando você clica em "Executar agora").</p>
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

      <GatilhosDaTarefa tarefa={tarefa} conectado={conectado} gatilhos={gatilhos} erro={erro} aoMudar={() => void ler()} />

      <OQueSaiu tarefa={tarefa} />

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
        <AvisarNoComputador />
      </Cartao>
    </div>
  );
}
