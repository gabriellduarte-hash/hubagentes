/**
 * Painel "Peças", flutuando no canto do canvas: caderno, blocos e a equipe.
 * A equipe é fixa: um personagem por cargo (Nix, Patch...). Clicar ou arrastar põe o
 * personagem no fluxo; ele pode aparecer em quantas etapas precisar.
 */
import { verificarAgente } from "@hubagentes/nucleo";
import { Building, ChevronRight, GripVertical, Inbox, PanelLeftClose, Puzzle, Table2, UserCheck } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { cargos } from "../dados/catalogo";
import { type BlocoSimples, tarefaAtual, useLoja } from "../estado/loja";
import type { NoCanvas } from "../estado/tipos";
import { iniciarArraste } from "./arraste";
import { useCentroDoCanvas } from "./Canvas";
import { Personagem } from "./Personagem";
import { corDoCargo, cx, plural } from "./util";

const BLOCOS: { tipo: BlocoSimples; rotulo: string; dica: string; icone: typeof Inbox }[] = [
  { tipo: "entrada", rotulo: "Entrada", dica: "O material que você entrega ao executar", icone: Inbox },
  { tipo: "aprovacao", rotulo: "Aprovação", dica: "Você revisa antes de seguir", icone: UserCheck },
  { tipo: "saida", rotulo: "Saída", dica: "O resultado final", icone: Table2 },
];

const SEM_NOS: NoCanvas[] = [];

export function Pecas() {
  const { agentes, nos, empresa, selecao, abertas } = useLoja(
    useShallow((s) => ({
      agentes: s.agentes,
      nos: tarefaAtual(s)?.nos ?? SEM_NOS,
      empresa: s.caderno.empresa,
      selecao: s.selecao,
      abertas: s.pecasAbertas,
    })),
  );
  const acoes = useLoja.getState;
  const centro = useCentroDoCanvas();
  const usos = new Map<string, number>();
  for (const n of nos) {
    if (n.data.tipo === "agente") usos.set(n.data.agente_id, (usos.get(n.data.agente_id) ?? 0) + 1);
  }

  if (!abertas) {
    return (
      <button type="button" className="botao botao-flutuante pecas-fechado" onClick={() => acoes().alternarPecas(true)}>
        <Puzzle size={14} /> Peças
      </button>
    );
  }

  return (
    <aside className="pecas" aria-label="Peças">
      <header className="pecas-topo">
        <strong>
          <Puzzle size={14} /> Peças
        </strong>
        <button
          type="button"
          className="botao botao-icone botao-fantasma"
          aria-label="Recolher peças"
          onClick={() => acoes().alternarPecas(false)}
        >
          <PanelLeftClose size={15} />
        </button>
      </header>

      <div className="pecas-corpo">
        <button type="button" className="cartao-caderno" onClick={() => acoes().navegar({ pagina: "caderno" })}>
          <span className="cartao-caderno-icone">
            <Building size={15} />
          </span>
          <span className="cartao-caderno-texto">
            <strong>Caderno da empresa</strong>
            <small>{empresa || "Empresa sem nome"}</small>
          </span>
          <ChevronRight size={14} />
        </button>

        <section>
          <h2 className="secao-titulo">Blocos</h2>
          <ul className="lista-blocos">
            {BLOCOS.map(({ tipo, rotulo, dica, icone: Icone }) => (
              <li key={tipo}>
                <button
                  type="button"
                  className={cx("peca", `peca-${tipo}`)}
                  draggable
                  onDragStart={(e) => iniciarArraste(e, { tipo: "bloco", bloco: tipo })}
                  onClick={() => acoes().adicionarBloco(tipo, centro())}
                  title={`${dica}. Clique ou arraste para o canvas.`}
                >
                  <Icone size={15} />
                  <span>{rotulo}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="secao-titulo">
            Equipe <span>clique ou arraste</span>
          </h2>
          <ul className="lista-equipe">
            {cargos.map((cargo) => {
              const agente = agentes.find((a) => a.arquetipo === cargo.id);
              const pendencias = agente ? verificarAgente(cargo, agente).length : cargo.perguntas.filter((p) => p.obrigatoria).length;
              const n = agente ? (usos.get(agente.id) ?? 0) : 0;
              const ativo = !!agente && selecao.tipo === "agente" && selecao.id === agente.id;
              return (
                <li key={cargo.id}>
                  <button
                    type="button"
                    className={cx("membro", ativo && "ativo")}
                    style={corDoCargo(cargo.id)}
                    draggable
                    onDragStart={(e) => iniciarArraste(e, { tipo: "cargo", id: cargo.id })}
                    onClick={() => acoes().chamar(cargo.id, centro())}
                    title={`${cargo.personagem.lema}\nClique ou arraste para dar uma etapa a ${cargo.personagem.nome}.`}
                  >
                    <span className="avatar avatar-p">
                      <Personagem cargo={cargo.id} tamanho={26} />
                    </span>
                    <span className="membro-texto">
                      <strong>{cargo.personagem.nome}</strong>
                      <small>
                        {cargo.nome}
                        {n ? ` · ${plural(n, "etapa aqui", "etapas aqui")}` : ""}
                      </small>
                    </span>
                    <span
                      className={cx("ponto", pendencias ? "ponto-aviso" : "ponto-ok")}
                      title={pendencias ? `Faltam ${plural(pendencias, "resposta", "respostas")}` : "Pronto"}
                    />
                    <GripVertical size={14} className="pega" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </aside>
  );
}
