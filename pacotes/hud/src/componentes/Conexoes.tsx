import { ArrowLeft, ArrowRight } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { tarefaAtual, useLoja } from "../estado/loja";
import type { LigacaoCanvas, NoCanvas } from "../estado/tipos";
import { nomeDoBloco } from "./util";

const SEM_NOS: NoCanvas[] = [];
const SEM_LIGACOES: LigacaoCanvas[] = [];

/** "Recebe de" e "Entrega para" de um bloco; clicar num nome seleciona aquele bloco. */
export function Conexoes({ noId }: { noId: string }) {
  const { nos, ligacoes, agentes } = useLoja(
    useShallow((s) => {
      const tarefa = tarefaAtual(s);
      return { nos: tarefa?.nos ?? SEM_NOS, ligacoes: tarefa?.ligacoes ?? SEM_LIGACOES, agentes: s.agentes };
    }),
  );
  const selecionar = useLoja((s) => s.selecionar);
  const lista = (ids: string[]) =>
    ids.length === 0 ? (
      <span className="vazio">ninguém</span>
    ) : (
      ids.map((id) => (
        <button key={id} type="button" className="chip" onClick={() => selecionar({ tipo: "no", id })}>
          {nomeDoBloco(
            nos.find((n) => n.id === id),
            agentes,
          )}
        </button>
      ))
    );
  return (
    <div className="conexoes">
      <div>
        <span className="rotulo">
          <ArrowLeft size={12} /> Recebe de
        </span>
        <div className="chips">{lista(ligacoes.filter((l) => l.target === noId).map((l) => l.source))}</div>
      </div>
      <div>
        <span className="rotulo">
          <ArrowRight size={12} /> Entrega para
        </span>
        <div className="chips">{lista(ligacoes.filter((l) => l.source === noId).map((l) => l.target))}</div>
      </div>
    </div>
  );
}
