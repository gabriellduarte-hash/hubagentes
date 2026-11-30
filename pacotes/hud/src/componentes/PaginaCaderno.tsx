import { InspetorCaderno } from "./InspetorCaderno";

/** O caderno da empresa vale para todas as tarefas: é o contexto fixo de todo agente. */
export function PaginaCaderno() {
  return (
    <div className="pagina pagina-estreita">
      <header className="pagina-topo">
        <div>
          <span className="sobretitulo">Vale para todas as tarefas</span>
          <h1>Caderno da empresa</h1>
          <p className="dica">O que todo agente precisa saber: quem é a empresa, regras, termos e documentos.</p>
        </div>
      </header>
      <div className="pilha">
        <InspetorCaderno />
      </div>
    </div>
  );
}
