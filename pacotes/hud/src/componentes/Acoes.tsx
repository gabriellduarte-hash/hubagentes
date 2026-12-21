/**
 * D131: as ações de uma linha (testar, tornar principal, desconectar, editar, tirar) viram ícones,
 * cada uma numa coluna fixa: quando uma linha não tem a ação, a coluna fica vazia e as outras não
 * saem do lugar. O nome aparece ao passar o mouse (e é o nome do botão para quem usa leitor de tela).
 */
import type { ReactNode } from "react";
import { Desenho, type NomeDoDesenho } from "./icones";

export function Acoes(props: { children: ReactNode; colunas?: number }) {
  return (
    <div className="acoes-linha" style={{ gridTemplateColumns: `repeat(${props.colunas ?? 3}, 34px)` }}>
      {props.children}
    </div>
  );
}

export function Acao(props: {
  icone: NomeDoDesenho;
  /** O nome da ação: a dica ao passar o mouse e o rótulo do botão. */
  dica: string;
  /** Completa o rótulo para o leitor de tela: "Testar o Codex". */
  de?: string | undefined;
  aoClicar: () => void;
  desativado?: boolean | undefined;
  aberto?: boolean | undefined;
  tom?: "perigo" | undefined;
}) {
  return (
    <button
      type="button"
      className={`acao${props.tom ? ` ${props.tom}` : ""}`}
      data-dica={props.dica}
      aria-label={props.de ? `${props.dica}: ${props.de}` : props.dica}
      aria-expanded={props.aberto}
      disabled={props.desativado}
      onClick={props.aoClicar}
    >
      <Desenho nome={props.icone} tam={18} />
    </button>
  );
}

/** A coluna de uma ação que esta linha não tem. */
export const SemAcao = () => <span className="acao-vazia" aria-hidden="true" />;

/** O "+" verde da galeria: conectar ou adicionar. */
export function Mais(props: { dica: string; de: string; aoClicar: () => void; aberto?: boolean | undefined; desativado?: boolean | undefined }) {
  return (
    <button type="button" className="mais" data-dica={props.dica} aria-label={`${props.dica}: ${props.de}`} aria-expanded={props.aberto} disabled={props.desativado} onClick={props.aoClicar}>
      <Desenho nome={props.aberto ? "fechar" : "mais"} tam={16} />
    </button>
  );
}
