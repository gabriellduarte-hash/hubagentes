import { daTarefa, descreverAgendamento, MODOS_DA_TAREFA, politicaDe, resumoDosServicos, SERVICOS } from "@hubagentes/nucleo";
import {
  CalendarClock,
  CircleX,
  LoaderCircle,
  MessagesSquare,
  PanelRight,
  Pause,
  Play,
  ScrollText,
  ShieldEllipsis,
  Trash,
  TriangleExclamationPoint,
  Users,
  Workflow,
  Wrench,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { ProvedorDiagnostico, useDiagnostico } from "../estado/contexto";
import { blocoAberto } from "../estado/atividade";
import { membrosDaTarefa, pendenciasDaTarefa } from "../estado/equipeDaTarefa";
import { usePainel } from "../estado/painel";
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
import { PainelDaTarefa } from "./PainelDaTarefa";
import { Pecas } from "./Pecas";
import { ProjetoDaTarefa } from "./PaginaProjetos";
import { cx, plural } from "./util";

const ABAS: { aba: Aba; rotulo: string; icone: typeof Workflow }[] = [
  { aba: "conversa", rotulo: "Conversa", icone: MessagesSquare },
  { aba: "fluxo", rotulo: "Fluxo", icone: Workflow },
  { aba: "agenda", rotulo: "Agendamento", icone: CalendarClock },
  { aba: "registro", rotulo: "Registro", icone: ScrollText },
];

/**
 * Etapa 28 (§2 e §5.8 do wireframe): a equipe e as IAs numa linha, no topo. É a previsão (o hub
 * decide ao começar cada etapa); o detalhe fica na aba "Agentes e IAs" do painel.
 */
function ResumoDaEquipe({ tarefa }: { tarefa: TarefaHud }) {
  const agentes = useLoja((s) => s.agentes);
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes, historico: s.historico })));
  const membros = membrosDaTarefa(tarefa, agentes, caderno, ia);
  if (!membros.length) return null;
  const ias = [...new Set(membros.map((m) => m.ia))];
  // Etapa 29: o modo da tarefa (Automático, Assistido, Manual) aparece junto.
  const modo = MODOS_DA_TAREFA[tarefa.modo ?? "automatico"];
  const automatica = politicaDe(caderno).escolha_ia === "automatica";
  // Etapa 26: as etapas feitas em várias IAs (o Hex escolhe a melhor).
  const emVarias = tarefa.nos.filter((n) => n.data.tipo === "agente" && (n.data.varias_ias?.length ?? 0) >= 2).length;
  const varias = emVarias ? ` · ${emVarias === 1 ? "1 etapa" : `${emVarias} etapas`} em várias IAs` : "";
  return (
    <button
      type="button"
      className="meta meta-botao resumo-equipe"
      title={`${membros.map((m) => `${m.agente.nome}: ${m.ia}`).join(" · ")}\nModo ${modo.nome}: ${modo.descricao}${tarefa.modo !== "manual" && !automatica ? " (Só a IA da equipe, na página IA.)" : ""}\nPara mudar, abra Equipe e IAs.`}
      onClick={() => usePainel.getState().mostrar("agentes")}
    >
      <Users size={13} />
      <span className="resumo-equipe-nomes">{membros.map((m) => m.agente.nome).join(" → ")}</span>
      <span className="resumo-equipe-ias">
        {ias.length === 1 && membros.length > 1 && ias[0] !== "sem IA" ? `todos com ${ias[0]}` : ias.join(", ")}
        {varias} · {modo.nome}
      </span>
    </button>
  );
}

/**
 * Etapa 30 (§8, "controle rápido"): os serviços que não estão no automático nesta tarefa. Abre o
 * painel em Ferramentas e autonomia. Tudo automático: nada aparece.
 */
function ServicosRestritos({ tarefa }: { tarefa: TarefaHud }) {
  const caderno = useLoja((s) => s.caderno);
  const { manuais, bloqueados } = resumoDosServicos({ caderno, tarefa });
  if (!manuais.length && !bloqueados.length) return null;
  const nomes = (lista: readonly (keyof typeof SERVICOS)[]) => lista.map((s) => SERVICOS[s].nome).join(", ");
  const partes = [manuais.length ? `${manuais.length} em manual` : "", bloqueados.length ? `${bloqueados.length} ${bloqueados.length === 1 ? "bloqueado" : "bloqueados"}` : ""].filter(Boolean);
  return (
    <button
      type="button"
      className="pilula pilula-servicos"
      title={[manuais.length ? `Em manual (pergunta a cada uso): ${nomes(manuais)}` : "", bloqueados.length ? `Bloqueados: ${nomes(bloqueados)}` : ""].filter(Boolean).join("\n")}
      onClick={() => usePainel.getState().mostrar("ferramentas")}
    >
      <Wrench size={11} />
      {partes.join(" · ")}
    </button>
  );
}

/** O que espera você nesta tarefa (material, aprovações, permissões): abre o painel em Permissões. */
function Pendentes({ tarefa }: { tarefa: TarefaHud }) {
  const vida = useLoja((s) => s.vidas[tarefa.id]);
  const { pedidos, falhas } = useMotores(useShallow((s) => ({ pedidos: s.pedidos, falhas: s.falhas })));
  const total = pendenciasDaTarefa(tarefa, vida, pedidos, falhas).total;
  if (!total) return null;
  return (
    <button type="button" className="pilula pilula-aviso" title="Ver o que espera você" onClick={() => usePainel.getState().mostrar("permissoes")}>
      <ShieldEllipsis size={11} />
      {total === 1 ? "1 esperando você" : `${total} esperando você`}
    </button>
  );
}

function Cabecalho({ tarefa, aba }: { tarefa: TarefaHud; aba: Aba }) {
  const painelAberto = usePainel((s) => s.aberto);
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
        <ResumoDaEquipe tarefa={tarefa} />
        <ServicosRestritos tarefa={tarefa} />
        <Pendentes tarefa={tarefa} />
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
        {aba !== "fluxo" && (
          <button
            type="button"
            className={cx("aba-pagina-botao painel-alternar", painelAberto && "ligado")}
            aria-pressed={painelAberto}
            title={painelAberto ? "Esconder o painel" : "Painel: detalhes, plano, agentes e IAs, arquivos, permissões"}
            onClick={() => usePainel.getState().alternar()}
          >
            <PanelRight size={14} />
            Painel
          </button>
        )}
      </nav>
    </header>
  );
}

export function PaginaTarefa({ id, aba }: { id: string; aba: Aba }) {
  const tarefa = useLoja((s) => s.tarefas.find((t) => t.id === id));
  const navegar = useLoja((s) => s.navegar);
  // No fluxo, a direita é do inspetor do bloco: o painel fica para as outras abas.
  const comPainel = usePainel((s) => s.aberto) && aba !== "fluxo";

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
        <div className={cx("tarefa-corpo", comPainel && "com-painel")}>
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
          {comPainel && <PainelDaTarefa tarefa={tarefa} aba={aba} />}
        </div>
      </div>
    </ProvedorDiagnostico>
  );
}
