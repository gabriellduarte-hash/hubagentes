/**
 * Janela "Criar tarefa": nome, modelo de partida, os tipos de trabalho das partes e quando rodar.
 */
import { type Agendamento, MODELO_EM_BRANCO, MODELOS, modeloDaReceita, receitasDoModelo } from "@hubagentes/nucleo";
import { FilePlus, X } from "lucide-react";
import { useId, useState } from "react";
import { nomeDoTrabalho } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { AgendaCampos, agendamentoValido } from "./AgendaCampos";
import { IconeDaReceita } from "./IconeDaReceita";
import { corDaReceita, cx } from "./util";

const TODOS = [...MODELOS, MODELO_EM_BRANCO];

function Janela({ receita, projeto: projetoInicial }: { receita?: string | undefined; projeto?: string | undefined }) {
  const inicial = (receita && modeloDaReceita(receita)) || MODELOS[0] || MODELO_EM_BRANCO;
  const [modeloId, setModeloId] = useState(inicial.id);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [agendamento, setAgendamento] = useState<Agendamento>(inicial.agendamento);
  // Etapa 15: a tarefa pode nascer num projeto (aberta da página dele, já vem escolhido).
  const projetos = useLoja((s) => s.projetos);
  const [projeto, setProjeto] = useState(projetoInicial ?? "");
  const { criarTarefa, fecharCriacao } = useLoja.getState();
  const idNome = useId();
  const idDescricao = useId();
  const idProjeto = useId();

  const modelo = TODOS.find((m) => m.id === modeloId) ?? MODELO_EM_BRANCO;
  const tipos = [...new Set(receitasDoModelo(modelo))];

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
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={m.id === modeloId}
                    className={cx("modelo", m.id === modeloId && "escolhido")}
                    style={corDaReceita(m.receita)}
                    onClick={() => escolher(m.id)}
                  >
                    <span className="avatar avatar-p">
                      {m.receita ? <IconeDaReceita receita={m.receita} tamanho={15} /> : <FilePlus size={14} />}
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

          {tipos.length > 0 && (
            <div className="campo">
              <span className="rotulo">Tipos de trabalho</span>
              <div className="chips">
                {tipos.map((r) => (
                  <span key={r} className={cx("chip", "chip-estatico")} style={corDaReceita(r)}>
                    <IconeDaReceita receita={r} tamanho={13} /> {nomeDoTrabalho(r)}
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
  return <Janela receita={criacao.receita} projeto={criacao.projeto} />;
}
