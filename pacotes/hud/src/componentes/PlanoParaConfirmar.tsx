/**
 * Etapa 29 (wireframe v0.2, §4.3): no modo Assistido, antes de começar, quem faz o quê e com que
 * IA. A pessoa começa, muda a equipe (aba "Equipe e IAs" do painel) ou cancela. Nos modos
 * Automático e Manual, o pedido começa direto.
 */
import { MODOS_DA_TAREFA } from "@hubagentes/nucleo";
import { Cpu, Users } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { catalogo } from "../dados/catalogo";
import { iaPrevista, ordemDoFluxo } from "../estado/equipeDaTarefa";
import { useLoja } from "../estado/loja";
import { usePainel } from "../estado/painel";
import type { TarefaHud } from "../estado/tipos";
import { useMotores } from "../motores/conexoes";
import { Personagem } from "./Personagem";
import { corDoCargo, cx } from "./util";

/** A primeira linha do papel, curta: o cartão é para conferir, não para ler tudo. */
const resumo = (texto: string) => {
  const linha = texto.split("\n").find((l) => l.trim())?.trim() ?? "";
  return linha.length > 110 ? `${linha.slice(0, 107)}…` : linha;
};

export function PlanoParaConfirmar(props: { tarefa: TarefaHud; aoComecar: () => void; aoCancelar: () => void }) {
  const { tarefa } = props;
  const agentes = useLoja((s) => s.agentes);
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes, historico: s.historico })));
  const etapas = ordemDoFluxo(tarefa).flatMap(({ id }) => {
    const dados = tarefa.nos.find((n) => n.id === id)?.data;
    if (dados?.tipo !== "agente") return [];
    const agente = agentes.find((a) => a.id === dados.agente_id);
    if (!agente) return [];
    return [{ id, agente, papel: resumo(dados.tarefa), prevista: iaPrevista(dados.motor, agente, caderno, ia, tarefa.modo) }];
  });
  const pedemPermissao = etapas.filter((e) => e.prevista.permissao).length;

  return (
    <section className="roteiro plano-confirmar" aria-label="Quem faz o quê">
      <header className="roteiro-topo">
        <span className="quem-faz-avatar roteiro-equipe">
          <Users size={13} strokeWidth={1.75} />
        </span>
        <strong>Antes de começar: quem faz o quê</strong>
        <small className="dica">modo {MODOS_DA_TAREFA.assistido.nome}</small>
      </header>
      <ol className="roteiro-etapas">
        {etapas.map((e) => (
          <li key={e.id}>
            <span className="roteiro-quem" style={corDoCargo(e.agente.arquetipo)}>
              <span className="quem-faz-avatar">
                <Personagem cargo={e.agente.arquetipo} tamanho={12} />
              </span>
              {e.agente.nome}
              <small className="dica">{catalogo.get(e.agente.arquetipo)?.nome}</small>
            </span>
            {e.papel && <span>{e.papel}</span>}
            <span className={cx("roteiro-ia", e.prevista.permissao && "roteiro-ia-aviso")}>
              <Cpu size={11} /> com {e.prevista.ia}
              {e.prevista.motivo ? ` · ${e.prevista.motivo}` : ""}
            </span>
          </li>
        ))}
      </ol>
      <p className="dica">
        {pedemPermissao > 0
          ? `${pedemPermissao === 1 ? "Uma etapa vai" : `${pedemPermissao} etapas vão`} com uma IA diferente da escolhida: o hub pergunta antes de trocar. `
          : ""}
        No modo {MODOS_DA_TAREFA.assistido.nome}, qualquer troca de IA no meio da execução espera você.
      </p>
      <div className="linha-botoes">
        <button type="button" className="botao botao-primario botao-p" onClick={props.aoComecar} disabled={!etapas.length}>
          Começar
        </button>
        <button type="button" className="botao botao-p" onClick={() => usePainel.getState().mostrar("agentes")}>
          Mudar a equipe
        </button>
        <button type="button" className="link" onClick={props.aoCancelar}>
          Cancelar
        </button>
      </div>
    </section>
  );
}
