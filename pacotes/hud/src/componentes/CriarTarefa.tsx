/**
 * Janela "Criar tarefa": nome, modelo de partida, quem vai trabalhar e quando rodar.
 * Se o modelo pede um cargo que ninguém da equipe tem, o agente é contratado na hora.
 */
import { type Agendamento, cargosDoModelo, MODELO_EM_BRANCO, MODELOS, modeloDoCargo } from "@hubagentes/nucleo";
import { FilePlus, X } from "lucide-react";
import { useId, useState } from "react";
import { catalogo } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { AgendaCampos, agendamentoValido } from "./AgendaCampos";
import { Personagem } from "./Personagem";
import { corDoCargo, cx } from "./util";

const TODOS = [...MODELOS, MODELO_EM_BRANCO];

function Janela({ cargo, projeto: projetoInicial }: { cargo?: string | undefined; projeto?: string | undefined }) {
  const inicial = (cargo && modeloDoCargo(cargo)) || MODELOS[0] || MODELO_EM_BRANCO;
  const [modeloId, setModeloId] = useState(inicial.id);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [agendamento, setAgendamento] = useState<Agendamento>(inicial.agendamento);
  const agentes = useLoja((s) => s.agentes);
  // Etapa 15: a tarefa pode nascer num projeto (aberta da página dele, já vem escolhido).
  const projetos = useLoja((s) => s.projetos);
  const [projeto, setProjeto] = useState(projetoInicial ?? "");
  const { criarTarefa, fecharCriacao } = useLoja.getState();
  const idNome = useId();
  const idDescricao = useId();
  const idProjeto = useId();

  const modelo = TODOS.find((m) => m.id === modeloId) ?? MODELO_EM_BRANCO;
  const equipe = cargosDoModelo(modelo).map((cargoId) => ({
    cargo: catalogo.get(cargoId),
    agente: agentes.find((a) => a.arquetipo === cargoId),
  }));

  function escolher(id: string) {
    const m = TODOS.find((x) => x.id === id);
    if (!m) return;
    setModeloId(id);
    setAgendamento(m.agendamento);
  }

  const criar = () =>
    agendamentoValido(agendamento) && criarTarefa({ nome, descricao, modeloId, agendamento, projeto: projeto || undefined });

  return (
    <div
      className="janela-fundo"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) fecharCriacao();
      }}
    >
      <div className="janela" role="dialog" aria-modal="true" aria-labelledby="titulo-criar">
        <header className="janela-topo">
          <h2 id="titulo-criar">Nova tarefa</h2>
          <button type="button" className="botao botao-icone botao-fantasma" aria-label="Fechar" onClick={fecharCriacao}>
            <X size={16} />
          </button>
        </header>

        <div className="janela-corpo">
          <div className="campo">
            <label htmlFor={idNome}>Nome da tarefa</label>
            <input
              id={idNome}
              value={nome}
              placeholder={modelo.id === MODELO_EM_BRANCO.id ? "Ex.: Ata da reunião de segunda" : modelo.nome}
              onChange={(e) => setNome(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && criar()}
              autoFocus
            />
          </div>
          <div className="campo">
            <label htmlFor={idDescricao}>Para que serve (opcional)</label>
            <input
              id={idDescricao}
              value={descricao}
              placeholder={modelo.descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </div>

          <div className="campo">
            <span className="rotulo">Começar com</span>
            <div className="grade-modelos" role="radiogroup" aria-label="Modelo">
              {TODOS.map((m) => {
                const principal = m.cargo ? catalogo.get(m.cargo) : undefined;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={m.id === modeloId}
                    className={cx("modelo", m.id === modeloId && "escolhido")}
                    style={corDoCargo(m.cargo)}
                    onClick={() => escolher(m.id)}
                  >
                    <span className="avatar avatar-p">
                      {principal ? <Personagem cargo={principal.id} tamanho={26} /> : <FilePlus size={14} />}
                    </span>
                    <span>
                      <strong>{m.nome}</strong>
                      <small>{m.descricao}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {equipe.length > 0 && (
            <div className="campo">
              <span className="rotulo">Quem vai trabalhar</span>
              <div className="chips">
                {equipe.map(({ cargo: c, agente }) => (
                  <span
                    key={c?.id}
                    className={cx("chip", "chip-estatico")}
                    style={corDoCargo(c?.id)}
                    title={agente ? undefined : `Primeira tarefa de ${c?.personagem.nome}: responda as perguntas do cargo na Equipe.`}
                  >
                    <Personagem cargo={c?.id} tamanho={16} /> {c?.personagem.nome} · {c?.nome}
                  </span>
                ))}
              </div>
            </div>
          )}

          {projetos.length > 0 && (
            <div className="campo">
              <label htmlFor={idProjeto}>Projeto (opcional)</label>
              <select id={idProjeto} value={projeto} onChange={(e) => setProjeto(e.target.value)}>
                <option value="">Sem projeto</option>
                {projetos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="campo">
            <span className="rotulo">Quando rodar</span>
            <AgendaCampos valor={agendamento} aoMudar={setAgendamento} />
          </div>
        </div>

        <footer className="janela-pe">
          <button type="button" className="botao botao-fantasma" onClick={fecharCriacao}>
            Cancelar
          </button>
          <button type="button" className="botao botao-primario" disabled={!agendamentoValido(agendamento)} onClick={criar}>
            Criar tarefa
          </button>
        </footer>
      </div>
    </div>
  );
}

export function CriarTarefa() {
  const criacao = useLoja((s) => s.criacao);
  if (!criacao) return null;
  return <Janela cargo={criacao.cargo} projeto={criacao.projeto} />;
}
