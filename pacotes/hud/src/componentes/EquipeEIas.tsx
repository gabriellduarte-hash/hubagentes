/**
 * Etapa 29 (wireframe v0.2, §5.1 a §5.5): "Equipe e IAs", no painel da tarefa. O modo da tarefa e
 * um editor em lista, etapa por etapa: o agente, o papel (a instrução do bloco), a IA e o modelo,
 * as ferramentas e de quem a etapa depende. "Restaurar sugestões" tira as IAs escolhidas à mão.
 *
 * A IA de cada etapa: sem escolha, o hub escolhe (a previsão aparece embaixo). Com a execução
 * aberta, a troca vale para as etapas dela que ainda não começaram, e a conversa diz o que muda.
 */
import {
  type Agente,
  ferramentasDoCargo,
  type ModeloIa,
  type ModoDaTarefa,
  MODOS_DA_TAREFA,
  type Motor,
  ORDEM_PROVEDORES,
  type Provedor,
} from "@hubagentes/nucleo";
import { RotateCcw, Workflow } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { catalogo } from "../dados/catalogo";
import { iaPrevista, ordemDoFluxo } from "../estado/equipeDaTarefa";
import { useLoja } from "../estado/loja";
import { rodadaAberta } from "../estado/rodar";
import type { TarefaHud } from "../estado/tipos";
import { useMotores } from "../motores/conexoes";
import { nomeCurto } from "../motores/provedores";
import { Segmentado } from "./campos";
import { Personagem } from "./Personagem";

const MODOS: readonly { valor: ModoDaTarefa; rotulo: string }[] = (["automatico", "assistido", "manual"] as const).map((valor) => ({
  valor,
  rotulo: MODOS_DA_TAREFA[valor].nome,
}));

/** Os modelos de uma IA conectada, lidos uma vez por IA enquanto o painel está aberto. */
const modelosLidos = new Map<Provedor, Promise<ModeloIa[]>>();
function useModelos(provedor: Provedor | undefined): ModeloIa[] | null {
  const [modelos, setModelos] = useState<ModeloIa[] | null>(null);
  useEffect(() => {
    setModelos(null);
    if (!provedor) return;
    let vivo = true;
    let lendo = modelosLidos.get(provedor);
    if (!lendo) {
      lendo = useMotores.getState().modelos(provedor);
      modelosLidos.set(provedor, lendo);
      lendo.catch(() => modelosLidos.delete(provedor));
    }
    lendo.then((m) => vivo && setModelos(m)).catch(() => vivo && setModelos([]));
    return () => {
      vivo = false;
    };
  }, [provedor]);
  return modelos;
}

function IaDaEtapa({ tarefa, noId, motor, agente }: { tarefa: TarefaHud; noId: string; motor: Motor | undefined; agente: Agente }) {
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes })));
  const conectadas = ORDEM_PROVEDORES.filter((p) => ia.conexoes[p]);
  const modelos = useModelos(motor && ia.conexoes[motor.provedor] ? motor.provedor : undefined);
  const prevista = iaPrevista(motor, agente, caderno, ia, tarefa.modo);
  const semEscolha = iaPrevista(undefined, agente, caderno, ia, tarefa.modo);
  const mudar = (m: Motor | undefined) => useLoja.getState().mudarIaDaEtapa(tarefa.id, noId, m);

  async function escolher(valor: string) {
    if (!valor) return mudar(undefined);
    const provedor = valor as Provedor;
    const lista = await (modelosLidos.get(provedor) ?? useMotores.getState().modelos(provedor)).catch(() => [] as ModeloIa[]);
    mudar({ provedor, modelo: lista[0]?.id ?? "" });
  }

  if (agente.motor === "manual") {
    return <small className="dica">{agente.nome} está no modo à mão (na página Equipe): esta etapa espera você responder.</small>;
  }
  return (
    <div className="editor-ia">
      <select aria-label={`IA da etapa de ${agente.nome}`} value={motor?.provedor ?? ""} onChange={(e) => void escolher(e.target.value)}>
        <option value="">
          {tarefa.modo === "manual" ? "A do agente ou da equipe" : "Escolha do hub"}: {semEscolha.ia}
        </option>
        {conectadas.map((p) => (
          <option key={p} value={p}>
            {nomeCurto(p)}
          </option>
        ))}
        {motor && !ia.conexoes[motor.provedor] && <option value={motor.provedor}>{nomeCurto(motor.provedor)} (desconectada)</option>}
      </select>
      {motor && modelos && modelos.length > 0 && (
        <select aria-label={`Modelo da etapa de ${agente.nome}`} value={motor.modelo} onChange={(e) => mudar({ ...motor, modelo: e.target.value })}>
          {!modelos.some((m) => m.id === motor.modelo) && <option value={motor.modelo}>{motor.modelo || "o padrão da IA"}</option>}
          {modelos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome || m.id}
            </option>
          ))}
        </select>
      )}
      <small className={prevista.permissao ? "editor-ia-aviso" : "dica"}>
        Vai com {prevista.ia}
        {prevista.motivo && prevista.motivo !== "a que está conectada" ? ` · ${prevista.motivo}` : ""}
      </small>
    </div>
  );
}

export function EquipeEIas({ tarefa }: { tarefa: TarefaHud }) {
  const { agentes, vida } = useLoja(useShallow((s) => ({ agentes: s.agentes, vida: s.vidas[tarefa.id] })));
  const acoes = useLoja.getState;
  const modo = tarefa.modo ?? "automatico";
  const ordem = useMemo(() => ordemDoFluxo(tarefa), [tarefa]);
  const aberta = vida ? rodadaAberta(vida) : undefined;
  const nome = (id: string) => {
    const no = tarefa.nos.find((n) => n.id === id);
    if (!no) return id;
    if (no.data.tipo !== "agente") return no.data.rotulo;
    const agenteId = no.data.agente_id;
    return agentes.find((a) => a.id === agenteId)?.nome ?? "Agente";
  };
  const etapas = ordem.flatMap(({ id, antes }) => {
    const no = tarefa.nos.find((n) => n.id === id);
    if (no?.data.tipo !== "agente") return [];
    const agenteId = no.data.agente_id;
    const agente = agentes.find((a) => a.id === agenteId);
    return agente ? [{ id, antes, dados: no.data, agente }] : [];
  });
  const escolhidas = etapas.filter((e) => e.dados.motor).length;

  return (
    <>
      <div className="editor-modo">
        <Segmentado rotulo="Modo da tarefa" opcoes={MODOS} valor={modo} aoMudar={(m) => acoes().mudarModo(tarefa.id, m)} pequeno />
        <p className="dica">{MODOS_DA_TAREFA[modo].descricao}</p>
      </div>

      {aberta && aberta.estado !== "coletando" && (
        <p className="editor-aviso">
          Execução #{aberta.numero} em andamento: trocar a IA de uma etapa vale para as que ainda não começaram. A etapa recebe pelo
          hub o pedido e o que as anteriores entregaram.
        </p>
      )}

      {etapas.length === 0 ? (
        <p className="dica">Nenhum agente no fluxo ainda. Abra a aba Fluxo para montar a equipe.</p>
      ) : (
        <ol className="editor-etapas">
          {etapas.map(({ id, antes, dados, agente }, i) => {
            const cargo = catalogo.get(agente.arquetipo);
            const ferramentas = ferramentasDoCargo(cargo?.ferramentas ?? []);
            return (
              <li key={id} className="editor-etapa">
                <div className="editor-etapa-topo">
                  <span className="painel-etapa-numero">{i + 1}</span>
                  <Personagem cargo={agente.arquetipo} tamanho={20} />
                  <select
                    aria-label={`Agente da etapa ${i + 1}`}
                    value={agente.id}
                    onChange={(e) => acoes().mudarEtapa(tarefa.id, id, { agente_id: e.target.value })}
                  >
                    {agentes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} · {catalogo.get(a.arquetipo)?.nome ?? a.arquetipo}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="editor-campo">
                  <span>Papel</span>
                  <textarea
                    rows={2}
                    value={dados.tarefa}
                    placeholder={`O trabalho de sempre: ${cargo?.nome ?? "do cargo"}`}
                    onChange={(e) => acoes().mudarEtapa(tarefa.id, id, { tarefa: e.target.value })}
                  />
                </label>
                <div className="editor-campo">
                  <span>IA e modelo</span>
                  <IaDaEtapa tarefa={tarefa} noId={id} motor={dados.motor} agente={agente} />
                </div>
                <div className="editor-campo">
                  <span>Ferramentas</span>
                  {ferramentas.length ? (
                    <ul className="painel-etiquetas">
                      {ferramentas.map((f) => (
                        <li key={f.id} title={f.descricao}>
                          {f.nome}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <small className="dica">Só texto.</small>
                  )}
                </div>
                {antes.length > 0 && <small className="painel-etapa-depende">Depende de {antes.map(nome).join(" e ")}</small>}
              </li>
            );
          })}
        </ol>
      )}

      <div className="editor-rodape">
        <button
          type="button"
          className="botao botao-p"
          disabled={escolhidas === 0}
          title={escolhidas ? "Tira as IAs escolhidas à mão nas etapas: o hub volta a escolher" : "Nenhuma etapa tem IA escolhida à mão"}
          onClick={() => window.confirm(`Tirar a IA escolhida à mão de ${escolhidas === 1 ? "1 etapa" : `${escolhidas} etapas`}?`) && acoes().restaurarSugestoes(tarefa.id)}
        >
          <RotateCcw size={13} /> Restaurar sugestões
        </button>
        <button type="button" className="botao botao-fantasma botao-p" onClick={() => acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "fluxo" })}>
          <Workflow size={13} /> Ordem e ligações no Fluxo
        </button>
      </div>
      <p className="dica">
        Cada etapa recebe pelo hub o material e o que as anteriores entregaram, seja qual for a IA. Para mudar a IA ou a autonomia
        de um agente em todas as tarefas, abra a página Equipe.
      </p>
    </>
  );
}
