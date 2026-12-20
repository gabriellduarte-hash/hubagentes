/**
 * Os seletores do protótipo: um botão com o valor e um menu com o nome e a nota de cada opção.
 * Claros no plano e na conversa; escuros dentro do terminal (a classe "escuro" num pai).
 */
import { PROVEDORES, type Provedor, tipoDeIa } from "@hubagentes/nucleo";
import { useEffect, useMemo, useRef, useState } from "react";
import { type BaseDasIas, baseDasIas, NOTA_DA_IA, nomeDaIa, notaDoModelo } from "../ias";
import { useLoja } from "../loja";

export interface OpcaoDoSeletor {
  id: string;
  nome: string;
  nota?: string | undefined;
}

export function Seletor(props: {
  rotulo: string;
  valor: string;
  extra?: string | undefined;
  opcoes: readonly OpcaoDoSeletor[];
  atual: string;
  aoEscolher: (id: string) => void;
  aoAbrir?: (() => void) | undefined;
  desativado?: boolean | undefined;
  paraCima?: boolean | undefined;
  aEsquerda?: boolean | undefined;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAberto(false);
      }
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla, true);
    };
  }, [aberto]);
  return (
    <div className="seletor-caixa" ref={caixa}>
      <button
        type="button"
        className="seletor"
        aria-haspopup="true"
        aria-expanded={aberto}
        aria-label={`${props.rotulo}: ${props.valor}${props.extra ? ` ${props.extra}` : ""}`}
        disabled={props.desativado}
        onClick={() => {
          if (!aberto) props.aoAbrir?.();
          setAberto(!aberto);
        }}
      >
        {props.valor}
        {props.extra ? <span className="extra"> {props.extra}</span> : null}
      </button>
      {aberto ? (
        <ul className={`menu${props.paraCima ? " para-cima" : ""}${props.aEsquerda ? " a-esquerda" : ""}`} aria-label={props.rotulo}>
          {props.opcoes.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                className="opcao"
                aria-pressed={o.id === props.atual}
                onClick={() => {
                  setAberto(false);
                  if (o.id !== props.atual) props.aoEscolher(o.id);
                }}
              >
                <span>{o.nome}</span>
                {o.nota ? <span className="nota">{o.nota}</span> : null}
              </button>
            </li>
          ))}
          {props.opcoes.length === 0 ? (
            <li>
              <span className="opcao" style={{ cursor: "default" }}>
                Carregando…
              </span>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

const ORDEM: Provedor[] = ["codex", "claude_code", "antigravity", "acp", "ollama", "claude", "openai", "gemini", "openrouter", "groq", "mistral", "github"];

/** As IAs que dá para escolher: "Automático" e as conectadas (a atual aparece mesmo se saiu). */
export function opcoesDeIa(conectadas: readonly Provedor[], atual: Provedor | "auto", comAuto: boolean): OpcaoDoSeletor[] {
  const ids = ORDEM.filter((p) => conectadas.includes(p) || p === atual);
  return [
    ...(comAuto ? [{ id: "auto", nome: "Automático", nota: "o hub escolhe" }] : []),
    ...ids.map((p) => ({ id: p, nome: nomeDaIa(p), nota: conectadas.includes(p) ? NOTA_DA_IA[p] : "desconectada" })),
  ];
}

/** Os modelos de uma IA: "Automático" (o padrão dela) e a lista que ela dá. */
export function opcoesDeModelo(provedor: Provedor | "auto", lista: readonly { id: string; nome: string }[] | undefined): OpcaoDoSeletor[] {
  if (provedor === "auto") return [{ id: "", nome: "Automático", nota: "o hub escolhe" }];
  const padrao = tipoDeIa(provedor) === "assinatura" ? "o padrão da conta" : "o recomendado";
  return [
    { id: "", nome: "Automático", nota: padrao },
    ...(lista ?? []).filter((m) => m.id && m.id !== "padrão").map((m) => ({ id: m.id, nome: m.id, nota: notaDoModelo(m.id, m.nome) })),
  ];
}

/** A base do "Automático" na conversa aberta (muda junto com o seletor dela e com Conectar). */
export function useBaseDasIas(): BaseDasIas | undefined {
  const ias = useLoja((s) => s.ias);
  const daConversa = useLoja((s) => s.aberta?.sessao.ia);
  return useMemo(() => baseDasIas(daConversa, ias), [daConversa, ias]);
}

/** O par "IA · modelo" ligado ao hub (as conectadas e os modelos de cada uma). */
export function SeletoresDeIa(props: {
  provedor: Provedor | "auto";
  modelo: string;
  aoMudar: (provedor: Provedor | "auto", modelo: string) => void;
  comAuto?: boolean | undefined;
  desativado?: boolean | undefined;
  paraCima?: boolean | undefined;
  rotulo?: string | undefined;
  /** D116: no Automático, a IA que vai rodar ("Automático · Codex"). */
  vai?: Provedor | undefined;
}) {
  const conexoes = useLoja((s) => s.ias.conexoes);
  const modelos = useLoja((s) => (props.provedor === "auto" ? undefined : s.modelos[props.provedor]));
  const carregarModelos = useLoja((s) => s.carregarModelos);
  const conectadas = conexoes.map((c) => c.provedor).filter((p) => p in PROVEDORES);
  const comAuto = props.comAuto !== false;
  const rotulo = props.rotulo ?? "desta etapa";
  return (
    <div className="seletores">
      <Seletor
        rotulo={`IA ${rotulo}`}
        valor={nomeDaIa(props.provedor)}
        extra={props.provedor === "auto" && props.vai ? `· ${nomeDaIa(props.vai)}` : undefined}
        opcoes={opcoesDeIa(conectadas, props.provedor, comAuto)}
        atual={props.provedor}
        aoEscolher={(id) => props.aoMudar(id as Provedor | "auto", "")}
        desativado={props.desativado}
        paraCima={props.paraCima}
      />
      <Seletor
        rotulo={`Modelo ${rotulo}`}
        valor={props.modelo || "Automático"}
        opcoes={opcoesDeModelo(props.provedor, modelos)}
        atual={props.modelo}
        aoAbrir={() => {
          if (props.provedor !== "auto") void carregarModelos(props.provedor);
        }}
        aoEscolher={(id) => props.aoMudar(props.provedor, id)}
        desativado={props.desativado || props.provedor === "auto"}
        paraCima={props.paraCima}
      />
    </div>
  );
}
