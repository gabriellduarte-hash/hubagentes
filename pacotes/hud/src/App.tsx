/**
 * D118: o EQUINOX, uma camada que une as IAs da pessoa. À esquerda, o menu recolhido; no meio, a
 * entrada, a conversa (como num CLI) ou uma das páginas. Sem o hub ligado, não há o que mostrar.
 */
import { NOME_DO_APP } from "@hubagentes/nucleo";
import { useEffect } from "react";
import { Conversa } from "./componentes/Conversa";
import { Ferramentas } from "./componentes/Ferramentas";
import { Skills } from "./componentes/Skills";
import { concluirOpenRouter, Ias } from "./componentes/Ias";
import { Desenho, Simbolo } from "./componentes/icones";
import { Inicio } from "./componentes/Inicio";
import { Lateral } from "./componentes/Lateral";
import { Agendado, Conversas } from "./componentes/Paginas";
import { Projeto, Projetos } from "./componentes/Projetos";
import { type Rota, useLoja } from "./loja";

const TELAS: Record<Rota["tela"], () => React.ReactNode> = {
  nova: Inicio,
  conversa: Conversa,
  conversas: Conversas,
  projetos: Projetos,
  projeto: Projeto,
  agendado: Agendado,
  ias: Ias,
  ferramentas: Ferramentas,
  ferramenta: Ferramentas,
  skills: Skills,
};

export function App() {
  const ligado = useLoja((s) => s.ligado);
  const tela = useLoja((s) => s.rota.tela);
  const aviso = useLoja((s) => s.aviso);
  const fixo = useLoja((s) => s.fixo);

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
        <section>
          <Simbolo tam={28} />
          <h1>O hub não está ligado</h1>
          <p className="prosa">Abra o app {NOME_DO_APP} (ou rode npm run hub no terminal) e tente de novo.</p>
          <button type="button" className="botao-p" onClick={() => location.reload()}>
            Tentar de novo
          </button>
        </section>
      </div>
    );
  }
  if (ligado === undefined) return <div className="tela-cheia" aria-busy="true" />;

  const Tela = TELAS[tela];
  return (
    <div className={`app${fixo ? " menu-fixo" : ""}`}>
      <Lateral />
      <main className="principal">
        <Tela />
      </main>
      {aviso ? (
        <div className="aviso" role="status">
          <span>{aviso}</span>
          <button type="button" className="botao-icone" aria-label="Fechar o aviso" onClick={() => useLoja.getState().avisar(undefined)}>
            <Desenho nome="fechar" tam={16} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
