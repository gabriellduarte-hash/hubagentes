/**
 * Etapa 28 (wireframe v0.2, §2): a barra de status, embaixo de todas as páginas, como numa IDE.
 * Execuções em andamento, o que espera você, as IAs conectadas e os avisos. Cada item leva até o
 * lugar certo. Em tela estreita ela some (o menu já mostra o essencial).
 */
import { type Agente, daTarefa, type Provedor } from "@hubagentes/nucleo";
import { CircleAlert, Cpu, LoaderCircle, ShieldEllipsis } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { blocoAberto } from "../estado/atividade";
import { pendenciasDaTarefa } from "../estado/equipeDaTarefa";
import { useLoja } from "../estado/loja";
import { usePainel } from "../estado/painel";
import type { TarefaHud, VidaTarefa } from "../estado/tipos";
import { type Falha, type PedidoPermissao, useMotores } from "../motores/conexoes";
import { nomeCurto } from "../motores/provedores";
import { cx, plural } from "./util";

export interface ResumoDoStatus {
  executando: TarefaHud[];
  esperando: { tarefa: TarefaHud; total: number }[];
  /** Etapas paradas por erro de IA (sem uma troca para permitir). */
  paradas: TarefaHud[];
}

export function resumoDoStatus(
  tarefas: readonly TarefaHud[],
  vidas: Record<string, VidaTarefa>,
  agentes: readonly Agente[],
  pedidos: Record<string, PedidoPermissao>,
  falhas: Record<string, Falha>,
): ResumoDoStatus {
  const r: ResumoDoStatus = { executando: [], esperando: [], paradas: [] };
  for (const t of tarefas) {
    const vida = vidas[t.id];
    const aberto = blocoAberto(vida, t, agentes);
    const pend = pendenciasDaTarefa(t, vida, pedidos, falhas);
    const parada = daTarefa(falhas, t.id).some((f) => !f.alternativa);
    if (aberto?.estado === "em_andamento" && !parada && !pend.total) r.executando.push(t);
    if (pend.total) r.esperando.push({ tarefa: t, total: pend.total });
    if (parada) r.paradas.push(t);
  }
  return r;
}

export function BarraDeStatus() {
  const { tarefas, vidas, agentes, conexao, rota } = useLoja(
    useShallow((s) => ({ tarefas: s.tarefas, vidas: s.vidas, agentes: s.agentes, conexao: s.conexao, rota: s.rota })),
  );
  const { pedidos, falhas, conexoes, pronto } = useMotores(useShallow((s) => ({ pedidos: s.pedidos, falhas: s.falhas, conexoes: s.conexoes, pronto: s.pronto })));
  const ias = (Object.keys(conexoes) as Provedor[]).filter((p) => conexoes[p]);
  const r = resumoDoStatus(tarefas, vidas, agentes, pedidos, falhas);
  const esperandoTotal = r.esperando.reduce((n, e) => n + e.total, 0);
  const acoes = useLoja.getState;
  const abrir = (t: TarefaHud, painel = false) => {
    acoes().navegar({ pagina: "tarefa", id: t.id, aba: "conversa" });
    if (painel) usePainel.getState().mostrar("permissoes");
  };
  // Clicar de novo vai para a próxima da lista (a que não é a aberta agora).
  const proxima = <T,>(lista: readonly T[], tarefa: (x: T) => TarefaHud) =>
    lista.find((x) => !(rota.pagina === "tarefa" && rota.id === tarefa(x).id)) ?? lista[0];

  return (
    <footer className="barra-status" aria-label="Situação do hub">
      {/* O hub ligado é o normal: a barra só fala dele quando falta (o menu mostra sempre). */}
      {conexao !== "conectado" && (
        <span className={cx("barra-item", "barra-aviso", `conexao-${conexao}`)} title={conexao === "local" ? "Sem o hub: a equipe trabalha só com esta página aberta." : "O hub não respondeu: tentando de novo."}>
          <span className="ponto" />
          {conexao === "local" ? "Só neste navegador" : "Reconectando ao hub…"}
        </span>
      )}
      {r.executando.length > 0 && (
        <button type="button" className="barra-item" title={r.executando.map((t) => t.nome).join(", ")} onClick={() => abrir(proxima(r.executando, (t) => t)!)}>
          <LoaderCircle size={12} className="girando" />
          {plural(r.executando.length, "executando", "executando")}
        </button>
      )}
      {esperandoTotal > 0 && (
        <button
          type="button"
          className="barra-item barra-aviso"
          title={r.esperando.map((e) => `${e.tarefa.nome}: ${e.total}`).join(" · ")}
          onClick={() => abrir(proxima(r.esperando, (e) => e.tarefa)!.tarefa, true)}
        >
          <ShieldEllipsis size={12} />
          {plural(esperandoTotal, "esperando você", "esperando você")}
        </button>
      )}
      {r.paradas.length > 0 && (
        <button type="button" className="barra-item barra-erro" title={r.paradas.map((t) => t.nome).join(", ")} onClick={() => abrir(proxima(r.paradas, (t) => t)!)}>
          <CircleAlert size={12} />
          {plural(r.paradas.length, "etapa parada", "etapas paradas")}
        </button>
      )}
      <span className="barra-espaco" />
      {pronto && (
        <button
          type="button"
          className={cx("barra-item", !ias.length && "barra-aviso")}
          title={ias.length ? `IAs conectadas: ${ias.map(nomeCurto).join(", ")}` : "Nenhuma IA conectada: as etapas esperam você"}
          onClick={() => acoes().navegar({ pagina: "motores" })}
        >
          <Cpu size={12} />
          {ias.length ? (ias.length <= 2 ? ias.map(nomeCurto).join(", ") : plural(ias.length, "IA conectada", "IAs conectadas")) : "Conectar uma IA"}
        </button>
      )}
    </footer>
  );
}
