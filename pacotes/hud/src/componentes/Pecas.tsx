/**
 * Painel "Peças", flutuando no canto do canvas: caderno, blocos e as partes.
 * D82: sem equipe. Uma parte é um pedaço do trabalho com um tipo (a receita: pesquisa, dados,
 * código...). Clicar ou arrastar põe uma parte daquele tipo no fluxo; o título e as instruções
 * se ajustam no inspetor.
 */
import { Building, ChevronRight, GripVertical, Inbox, PanelLeftClose, Puzzle, Table2, UserCheck } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { nomeDoTrabalho, receitas } from "../dados/catalogo";
import { type BlocoSimples, tarefaAtual, useLoja } from "../estado/loja";
import type { NoCanvas } from "../estado/tipos";
import { iniciarArraste } from "./arraste";
import { useCentroDoCanvas } from "./Canvas";
import { IconeDaReceita } from "./IconeDaReceita";
import { corDaReceita, cx, plural } from "./util";

const BLOCOS: { tipo: BlocoSimples; rotulo: string; dica: string; icone: typeof Inbox }[] = [
  { tipo: "entrada", rotulo: "Entrada", dica: "O material que você entrega ao executar", icone: Inbox },
  { tipo: "aprovacao", rotulo: "Aprovação", dica: "Você revisa antes de seguir", icone: UserCheck },
  { tipo: "saida", rotulo: "Saída", dica: "O resultado final", icone: Table2 },
];

const SEM_NOS: NoCanvas[] = [];

export function Pecas() {
  const { nos, empresa, abertas } = useLoja(
    useShallow((s) => ({
      nos: tarefaAtual(s)?.nos ?? SEM_NOS,
      empresa: s.caderno.empresa,
      abertas: s.pecasAbertas,
    })),
  );
  const acoes = useLoja.getState;
  const centro = useCentroDoCanvas();
  const usos = new Map<string, number>();
  for (const n of nos) {
    if (n.data.tipo === "parte") usos.set(n.data.receita, (usos.get(n.data.receita) ?? 0) + 1);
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
            <strong>Preferências</strong>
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
            Partes <span>clique ou arraste</span>
          </h2>
          <ul className="lista-equipe">
            {receitas.map((receita) => {
              const n = usos.get(receita.id) ?? 0;
              return (
                <li key={receita.id}>
                  <button
                    type="button"
                    className="membro"
                    style={corDaReceita(receita.id)}
                    draggable
                    onDragStart={(e) => iniciarArraste(e, { tipo: "parte", receita: receita.id })}
                    onClick={() => acoes().adicionarBloco("parte", centro(), receita.id)}
                    title={`${receita.descricao}\nClique ou arraste para pôr uma parte deste tipo no fluxo.`}
                  >
                    <span className="avatar avatar-p">
                      <IconeDaReceita receita={receita.id} tamanho={15} />
                    </span>
                    <span className="membro-texto">
                      <strong>{nomeDoTrabalho(receita.id)}</strong>
                      <small>{n ? plural(n, "parte aqui", "partes aqui") : receita.descricao}</small>
                    </span>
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
