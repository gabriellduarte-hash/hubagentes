/**
 * D114: o HUD de Criação como uma camada que une as IAs da pessoa. À esquerda, as conversas; no
 * meio, a conversa (como num CLI) ou Conectar. Sem o hub ligado, não há o que mostrar.
 */
import { useEffect } from "react";
import { Conectar, concluirOpenRouter } from "./componentes/Conectar";
import { Conversa } from "./componentes/Conversa";
import { Fechar } from "./componentes/icones";
import { Lateral } from "./componentes/Lateral";
import { useLoja } from "./loja";

export function App() {
  const ligado = useLoja((s) => s.ligado);
  const rota = useLoja((s) => s.rota);
  const aviso = useLoja((s) => s.aviso);

  useEffect(() => {
    void useLoja
      .getState()
      .iniciar()
      .then(() => concluirOpenRouter());
  }, []);

  // O aviso some sozinho depois de um tempo.
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => useLoja.getState().avisar(undefined), 8000);
    return () => clearTimeout(t);
  }, [aviso]);

  if (ligado === false) {
    return (
      <div className="tela-cheia">
        <section className="cartao-plano">
          <span className="rotulo">HUD de Criação</span>
          <h2>O hub não está ligado</h2>
          <p>Abra o app do HUD de Criação (ou rode npm run hub no terminal) e recarregue esta página.</p>
          <div className="acoes">
            <span className="mola" />
            <button type="button" className="botao-p" onClick={() => location.reload()}>
              Tentar de novo
            </button>
          </div>
        </section>
      </div>
    );
  }
  if (ligado === undefined) return <div className="tela-cheia" aria-busy="true" />;

  return (
    <div className="app">
      <Lateral />
      <div className="principal">{rota.tela === "conectar" ? <Conectar /> : <Conversa />}</div>
      {aviso ? (
        <div className="aviso" role="status">
          <span>{aviso}</span>
          <button type="button" aria-label="Fechar o aviso" onClick={() => useLoja.getState().avisar(undefined)}>
            <Fechar />
          </button>
        </div>
      ) : null}
    </div>
  );
}
