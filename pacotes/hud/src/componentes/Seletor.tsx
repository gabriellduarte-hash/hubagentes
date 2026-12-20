/**
 * D117: um botão só para a IA e o modelo, com o logo. No Automático, ele mostra a IA que vai rodar
 * de verdade (D116). O menu traz as IAs conectadas e, embaixo, os modelos da escolhida.
 */
import { PROVEDORES, type Provedor, tipoDeIa } from "@hubagentes/nucleo";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type BaseDasIas, baseDasIas, NOTA_DA_IA, nomeDaIa, notaDoModelo } from "../ias";
import { useLoja } from "../loja";
import { Logo } from "./Logo";

export interface OpcaoDoSeletor {
  id: string;
  nome: string;
  nota?: string | undefined;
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

/** A base do "Automático" na conversa aberta (muda junto com o seletor dela e com a página IAs). */
export function useBaseDasIas(): BaseDasIas | undefined {
  const ias = useLoja((s) => s.ias);
  const daConversa = useLoja((s) => s.aberta?.sessao.ia);
  return useMemo(() => baseDasIas(daConversa, ias), [daConversa, ias]);
}

/** O logo e o nome de uma IA, sem menu (a etapa que já rodou). */
export function NomeDaIa(props: { provedor: Provedor | "auto"; modelo?: string | undefined }) {
  return (
    <span className="ia-nome">
      <Logo nome={props.provedor} />
      <span>{nomeDaIa(props.provedor)}</span>
      {props.modelo && props.modelo !== "padrão" ? <span className="ia-modelo">{props.modelo}</span> : null}
    </span>
  );
}

export function SeletorDeIa(props: {
  provedor: Provedor | "auto";
  modelo: string;
  aoMudar: (provedor: Provedor | "auto", modelo: string) => void;
  comAuto?: boolean | undefined;
  /** "da conversa", "da etapa 2": completa o nome do botão para quem usa leitor de tela. */
  rotulo: string;
  /** No Automático, a IA que vai rodar. */
  vai?: Provedor | undefined;
  /** Escolher já faz (tentar de novo noutra IA): o menu fecha sem perguntar o modelo. */
  soIa?: boolean | undefined;
}) {
  const conexoes = useLoja((s) => s.ias.conexoes);
  const modelos = useLoja((s) => (props.provedor === "auto" ? undefined : s.modelos[props.provedor]));
  const carregarModelos = useLoja((s) => s.carregarModelos);
  const [aberto, setAberto] = useState(false);
  const [lugar, setLugar] = useState<{ lado: string; altura?: number }>({ lado: "" });
  const caixa = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const { provedor, modelo } = props;

  useEffect(() => {
    if (!aberto) return;
    if (provedor !== "auto" && !props.soIa) void carregarModelos(provedor);
  }, [aberto, provedor, props.soIa, carregarModelos]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setAberto(false);
      caixa.current?.querySelector("button")?.focus();
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla, true);
    };
  }, [aberto]);

  // O menu abre para onde cabe (dentro da área que rola, ou da janela).
  useLayoutEffect(() => {
    if (!aberto || !caixa.current || !menu.current) return;
    const b = caixa.current.getBoundingClientRect();
    const area = caixa.current.closest(".rolo")?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight, right: window.innerWidth };
    const acima = b.top - area.top - 12;
    const abaixo = area.bottom - b.bottom - 12;
    const cima = abaixo < menu.current.scrollHeight && acima > abaixo;
    setLugar({
      lado: `${cima ? " para-cima" : ""}${b.left + menu.current.offsetWidth > area.right - 12 ? " a-direita" : ""}`,
      altura: Math.max(150, Math.min(420, cima ? acima : abaixo)),
    });
  }, [aberto]);

  const conectadas = conexoes.map((c) => c.provedor).filter((p) => p in PROVEDORES);
  const vai = provedor === "auto" ? props.vai : provedor;
  const listaDeModelos = opcoesDeModelo(provedor, modelos);
  const descricao = provedor === "auto" ? `Automático${vai ? `, agora ${nomeDaIa(vai)}` : ""}` : `${nomeDaIa(provedor)}${modelo ? `, modelo ${modelo}` : ""}`;

  return (
    <div className="seletor-caixa" ref={caixa}>
      <button type="button" className="seletor" aria-haspopup="true" aria-expanded={aberto} aria-label={`IA ${props.rotulo}: ${descricao}`} onClick={() => setAberto(!aberto)}>
        <Logo nome={vai ?? "auto"} />
        <span>{vai ? nomeDaIa(vai) : "Automático"}</span>
        {provedor === "auto" ? vai ? <span className="ia-modelo">auto</span> : null : modelo && modelo !== "padrão" ? <span className="ia-modelo">{modelo}</span> : null}
      </button>
      {aberto ? (
        <div className={`menu seletor-menu${lugar.lado}`} style={{ maxHeight: lugar.altura }} ref={menu}>
          <ul aria-label={`IA ${props.rotulo}`}>
            {opcoesDeIa(conectadas, provedor, props.comAuto !== false).map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  className="opcao"
                  aria-pressed={o.id === provedor}
                  onClick={() => {
                    // Com outra IA, o menu fica: embaixo aparecem os modelos dela.
                    if (o.id === "auto" || props.soIa) setAberto(false);
                    if (o.id !== provedor || props.soIa) props.aoMudar(o.id as Provedor | "auto", "");
                  }}
                >
                  <Logo nome={o.id as Provedor | "auto"} />
                  <span className="opcao-nome">{o.nome}</span>
                  <span className="nota">{o.id === "auto" && props.vai ? `agora: ${nomeDaIa(props.vai)}` : o.nota}</span>
                </button>
              </li>
            ))}
          </ul>
          {provedor !== "auto" && !props.soIa ? (
            <>
              <div className="menu-rotulo">Modelo</div>
              <ul aria-label={`Modelo ${props.rotulo}`}>
                {listaDeModelos.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      className="opcao"
                      aria-pressed={o.id === modelo}
                      onClick={() => {
                        setAberto(false);
                        if (o.id !== modelo) props.aoMudar(provedor, o.id);
                      }}
                    >
                      <span className="opcao-nome">{o.nome}</span>
                      {o.nota ? <span className="nota">{o.nota}</span> : null}
                    </button>
                  </li>
                ))}
                {modelos === undefined ? <li className="menu-espera">carregando os modelos…</li> : null}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
