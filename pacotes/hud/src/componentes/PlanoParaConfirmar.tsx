/**
 * Etapa 29 (wireframe v0.2, §4.3): no modo Assistido, antes de começar, as partes e com que IA
 * cada uma vai. A pessoa começa, muda as partes (aba "Partes e IAs" do painel) ou cancela. Nos
 * modos Automático e Manual, o pedido começa direto.
 */
import { MODOS_DA_TAREFA, tituloDaParte } from "@hubagentes/nucleo";
import { Cpu, ListChecks } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { catalogo, nomeDoTrabalho } from "../dados/catalogo";
import { iaPrevista, ordemDoFluxo } from "../estado/partesDaTarefa";
import { useLoja } from "../estado/loja";
import { usePainel } from "../estado/painel";
import type { TarefaHud } from "../estado/tipos";
import { useMotores } from "../motores/conexoes";
import { IconeDaReceita } from "./IconeDaReceita";
import { corDaReceita, cx } from "./util";

export function PlanoParaConfirmar(props: { tarefa: TarefaHud; aoComecar: () => void; aoCancelar: () => void }) {
  const { tarefa } = props;
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes, historico: s.historico })));
  const etapas = ordemDoFluxo(tarefa).flatMap(({ id }) => {
    const dados = tarefa.nos.find((n) => n.id === id)?.data;
    if (dados?.tipo !== "parte") return [];
    return [
      {
        id,
        receita: dados.receita,
        titulo: tituloDaParte(dados, catalogo.get(dados.receita)),
        prevista: iaPrevista(dados.motor, dados.receita, caderno, ia, tarefa.modo),
      },
    ];
  });
  const pedemPermissao = etapas.filter((e) => e.prevista.permissao).length;

  return (
    <section className="roteiro plano-confirmar" aria-label="As partes do trabalho">
      <header className="roteiro-topo">
        <span className="quem-faz-avatar roteiro-equipe">
          <ListChecks size={13} strokeWidth={1.75} />
        </span>
        <strong>Antes de começar: as partes do trabalho</strong>
        <small className="dica">modo {MODOS_DA_TAREFA.assistido.nome}</small>
      </header>
      <ol className="roteiro-etapas">
        {etapas.map((e) => (
          <li key={e.id}>
            <span className="roteiro-quem" style={corDaReceita(e.receita)}>
              <span className="quem-faz-avatar">
                <IconeDaReceita receita={e.receita} tamanho={12} />
              </span>
              {e.titulo}
              <small className="dica">{nomeDoTrabalho(e.receita)}</small>
            </span>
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
        <button type="button" className="botao botao-p" onClick={() => usePainel.getState().mostrar("partes")}>
          Mudar as partes
        </button>
        <button type="button" className="link" onClick={props.aoCancelar}>
          Cancelar
        </button>
      </div>
    </section>
  );
}
