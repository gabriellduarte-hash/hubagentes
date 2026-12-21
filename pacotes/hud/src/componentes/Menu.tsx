/** O que abre em cima da tela e fecha com Esc ou com um clique fora: o menu ⋯ e o campo que troca um nome. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Desenho, Reticencias } from "./icones";

/**
 * Um botão que abre uma lista. `children` recebe o fechar, e só existe com o menu aberto (o que ele
 * lembrava, como "Apagar mesmo", some ao fechar).
 */
export function Menu(props: {
  rotulo: string;
  /** `classe`: outro botão (o "Adicionar ▾" verde, D131); `seta`: o ▾ depois do texto. */
  botao?: { texto: string; titulo?: string | undefined; classe?: string | undefined; seta?: boolean | undefined };
  lado?: "a-direita" | "para-cima";
  children: (fechar: () => void) => ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla, true);
    };
  }, [aberto]);
  return (
    <div className="menu-caixa" ref={caixa}>
      {props.botao ? (
        <button type="button" className={props.botao.classe ?? "texto-botao"} aria-label={props.rotulo} aria-expanded={aberto} title={props.botao.titulo} onClick={() => setAberto(!aberto)}>
          {props.botao.texto}
          {props.botao.seta ? <Desenho nome="baixo" tam={14} /> : null}
        </button>
      ) : (
        <button type="button" className="botao-icone" aria-label={props.rotulo} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
          <Reticencias />
        </button>
      )}
      {aberto ? (
        <ul className={`menu ${props.lado ?? "a-direita"}`} aria-label={props.rotulo}>
          {props.children(() => setAberto(false))}
        </ul>
      ) : null}
    </div>
  );
}

export function Opcao(props: { nome: string; nota?: string | undefined; atual?: boolean | undefined; aoEscolher: () => void }) {
  return (
    <li>
      <button type="button" className="opcao" aria-pressed={props.atual} onClick={props.aoEscolher}>
        <span className="opcao-nome">{props.nome}</span>
        {props.nota ? <span className="nota">{props.nota}</span> : null}
      </button>
    </li>
  );
}

/** O nome no título; "Renomear" troca ele por um campo (Enter salva, Esc desiste). */
export function NomeNoTitulo(props: { nome: string; rotulo: string; editando: boolean; aoSalvar: (nome: string) => void; aoFechar: () => void }) {
  const [texto, setTexto] = useState(props.nome);
  useEffect(() => setTexto(props.nome), [props.nome]);
  if (!props.editando) return <h1>{props.nome}</h1>;
  const salvar = () => {
    props.aoFechar();
    const novo = texto.trim();
    if (novo && novo !== props.nome) props.aoSalvar(novo);
    else setTexto(props.nome);
  };
  return (
    <input
      className="titulo-campo"
      aria-label={props.rotulo}
      value={texto}
      autoFocus
      onFocus={(e) => e.target.select()}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={salvar}
      onKeyDown={(e) => {
        if (e.key === "Enter") salvar();
        if (e.key === "Escape") {
          e.preventDefault();
          setTexto(props.nome);
          props.aoFechar();
        }
      }}
    />
  );
}
