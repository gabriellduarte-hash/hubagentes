/**
 * A equipe é fixa: um personagem por cargo (Nix, Patch, Byte...). Aqui cada um mostra o
 * jeito dele, se as perguntas do cargo já foram respondidas e em quais tarefas trabalha.
 * Clicar abre a página do agente (Etapa 11): skills, permissões, rotinas e histórico, com o painel
 * de configuração (respostas, tom e regras valem em todas as tarefas).
 */
import { verificarAgente } from "@hubagentes/nucleo";
import { useShallow } from "zustand/react/shallow";
import { cargoDeFora, cargos } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { Inspetor } from "./Inspetor";
import { nomeCurto } from "../motores/provedores";
import { Personagem } from "./Personagem";
import { corDoCargo, cx, plural } from "./util";

export function PaginaEquipe() {
  const caderno = useLoja((s) => s.caderno);
  const { agentes, tarefas, selecao } = useLoja(
    useShallow((s) => ({ agentes: s.agentes, tarefas: s.tarefas, selecao: s.selecao })),
  );
  const acoes = useLoja.getState;

  return (
    <div className="pagina-com-painel">
      <div className="pagina">
        <header className="pagina-topo">
          <div>
            <span className="sobretitulo">Vale para todas as tarefas</span>
            <h1>Equipe</h1>
            <p className="dica">
              Um personagem por cargo. Responda as perguntas de cada um uma vez; nas tarefas, ele faz o trabalho de sempre
              ou recebe uma instrução específica no bloco.
            </p>
          </div>
        </header>

        <ul className="grade-equipe">
          {cargos.map((cargo) => {
            const agente = agentes.find((a) => a.arquetipo === cargo.id);
            const pendencias = agente
              ? verificarAgente(cargo, agente).length
              : cargo.perguntas.filter((p) => p.obrigatoria).length;
            const onde = agente
              ? tarefas.filter((t) => t.nos.some((n) => n.data.tipo === "agente" && n.data.agente_id === agente.id))
              : [];
            const ativo = !!agente && selecao.tipo === "agente" && selecao.id === agente.id;
            return (
              <li key={cargo.id}>
                <button
                  type="button"
                  className={cx("cartao-agente", ativo && "ativo")}
                  style={corDoCargo(cargo.id)}
                  onClick={() => {
                    // Etapa 11: o cartão abre a página do agente (o personagem entra na equipe se faltar).
                    const id = acoes().chamar(cargo.id);
                    if (id) acoes().navegar({ pagina: "agente", id });
                  }}
                >
                  <span className="cartao-cargo-topo">
                    <span className="avatar avatar-g">
                      <Personagem cargo={cargo.id} tamanho={44} />
                    </span>
                    <span>
                      <strong>{cargo.personagem.nome}</strong>
                      <small>{cargo.nome}</small>
                    </span>
                    {cargoDeFora(cargo.id) && (
                      <span className="etiqueta-extensao" title="Instalado por você em Extensões">
                        extensão
                      </span>
                    )}
                  </span>
                  <span className="lema">{cargo.personagem.lema}</span>
                  <span className="motor-do-agente">
                    {agente?.motor === "manual"
                      ? "Manual: você faz"
                      : agente?.motor
                        ? `${nomeCurto(agente.motor.provedor)} · ${agente.motor.modelo}`
                        : caderno.motor_padrao
                          ? `IA da equipe · ${nomeCurto(caderno.motor_padrao.provedor)}`
                          : "Sem IA: você faz"}
                  </span>
                  <span className={cx("pilula", pendencias ? "pilula-aviso" : "pilula-ok")}>
                    {pendencias ? `Faltam ${plural(pendencias, "resposta", "respostas")}` : "Pronto"}
                  </span>
                  <small className="onde">
                    {onde.length ? `Em ${onde.map((t) => t.nome).join(", ")}` : "Ainda sem tarefa"}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <Inspetor />
    </div>
  );
}
