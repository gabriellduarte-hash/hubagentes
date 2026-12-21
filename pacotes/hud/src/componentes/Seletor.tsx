/**
 * D117: um botão só para a IA e o modelo, com o logo. No Automático, ele mostra a IA que vai rodar
 * de verdade (D116). O menu traz as IAs conectadas (na ordem da página IAs, D131) e, embaixo, os
 * modelos da escolhida. D131: o modelo aparece pelo nome ("Sonnet 5.5", "gpt-5.2-codex"), nunca "padrão".
 */
import { PROVEDORES, type Provedor } from "@hubagentes/nucleo";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type BaseDasIas, baseDasIas, modeloNaTela, NOTA_DA_IA, nomeDaIa, nomeDoModeloNaTela, notaDoAutomatico, notaDoModelo, ordemDasIas } from "../ias";
import { useLoja } from "../loja";
import { Desenho } from "./icones";
import { Logo } from "./Logo";

export interface OpcaoDoSeletor {
  id: string;
  nome: string;
  nota?: string | undefined;
}

/**
 * As IAs que dá para escolher: "Automático" e as conectadas, na ordem em que assumem (D131); a atual
 * aparece mesmo se saiu.
 */
export function opcoesDeIa(conectadas: readonly Provedor[], atual: Provedor | "auto", comAuto: boolean): OpcaoDoSeletor[] {
  const ids = [...conectadas.filter((p) => p in PROVEDORES), ...(atual !== "auto" && atual in PROVEDORES && !conectadas.includes(atual) ? [atual] : [])];
  return [
    ...(comAuto ? [{ id: "auto", nome: "Automático", nota: "o hub escolhe" }] : []),
    ...ids.map((p) => ({ id: p, nome: nomeDaIa(p), nota: conectadas.includes(p) ? NOTA_DA_IA[p] : "desconectada" })),
  ];
}

/**
 * Os modelos de uma IA. O primeiro é o automático dela, com o nome do modelo que ele é de verdade
 * ("Sonnet 5.5 · o da sua conta"); quando o hub ainda não sabe, "Automático". Um modelo da lista que é
 * o mesmo do automático não se repete (a não ser que seja o escolhido).
 */
export function opcoesDeModelo(provedor: Provedor | "auto", lista: readonly { id: string; nome: string }[] | undefined, reais?: Record<string, string>, atual = ""): OpcaoDoSeletor[] {
  if (provedor === "auto") return [{ id: "", nome: "Automático", nota: "o hub escolhe" }];
  const doAutomatico = modeloNaTela(reais, provedor, "");
  // O escolhido aparece sempre, mesmo quando a lista não veio (sem internet, por exemplo).
  const todos = atual && atual !== "padrão" && !(lista ?? []).some((m) => m.id === atual) ? [{ id: atual, nome: atual }, ...(lista ?? [])] : (lista ?? []);
  return [
    { id: "", nome: doAutomatico ?? "Automático", nota: notaDoAutomatico(provedor) },
    ...todos
      .filter((m) => m.id && m.id !== "padrão")
      .map((m) => ({ id: m.id, nome: modeloNaTela(reais, provedor, m.id) ?? nomeDoModeloNaTela(m.id), nota: notaDoModelo(m.id, m.nome) }))
      .filter((o) => !doAutomatico || o.nome !== doAutomatico || o.id === atual),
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
  const reais = useLoja((s) => s.ias.reais);
  const modelo = modeloNaTela(reais, props.provedor, props.modelo);
  return (
    <span className="ia-nome">
      <Logo nome={props.provedor} />
      <span>{nomeDaIa(props.provedor)}</span>
      {modelo ? <span className="ia-modelo">{modelo}</span> : null}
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
  /** No Automático, o modelo da IA que vai rodar ("" = o automático dela). */
  vaiModelo?: string | undefined;
  /** Escolher já faz (tentar de novo noutra IA): o menu fecha sem perguntar o modelo. */
  soIa?: boolean | undefined;
  /** D131: só o modelo (a IA é fixa): o botão mostra o nome do modelo, como na página IAs. */
  soModelo?: boolean | undefined;
}) {
  const ias = useLoja((s) => s.ias);
  const modelos = useLoja((s) => (props.provedor === "auto" ? undefined : s.modelos[props.provedor]));
  const carregarModelos = useLoja((s) => s.carregarModelos);
  const [aberto, setAberto] = useState(false);
  const [lugar, setLugar] = useState<{ lado: string; altura?: number }>({ lado: "" });
  const caixa = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // Uma IA que saiu do hub (D132), numa conversa ou num plano guardado, aparece como o Automático.
  const saiu = props.provedor !== "auto" && !(props.provedor in PROVEDORES);
  const provedor = saiu ? "auto" : props.provedor;
  const modelo = saiu ? "" : props.modelo;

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

  const conectadas = ordemDasIas(ias);
  const vai = provedor === "auto" ? props.vai : provedor;
  const listaDeModelos = opcoesDeModelo(provedor, modelos, ias.reais, modelo);
  const doModelo = provedor === "auto" ? modeloNaTela(ias.reais, vai, props.vaiModelo) : modeloNaTela(ias.reais, provedor, modelo);
  const descricao =
    provedor === "auto"
      ? `Automático${vai ? `, agora ${nomeDaIa(vai)}${doModelo ? ` ${doModelo}` : ""}` : ""}`
      : `${nomeDaIa(provedor)}, modelo ${doModelo ?? "automático"}`;

  return (
    <div className={`seletor-caixa${props.soModelo ? " so-modelo" : ""}`} ref={caixa}>
      <button
        type="button"
        className="seletor"
        aria-haspopup="true"
        aria-expanded={aberto}
        aria-label={props.soModelo ? `Modelo ${props.rotulo}: ${doModelo ?? "automático"}` : `IA ${props.rotulo}: ${descricao}`}
        title={provedor === "auto" && vai ? `Automático: o hub escolheu ${nomeDaIa(vai)}` : undefined}
        onClick={() => setAberto(!aberto)}
      >
        {props.soModelo ? null : (
          <>
            <Logo nome={vai ?? "auto"} />
            <span>{vai ? nomeDaIa(vai) : "Automático"}</span>
          </>
        )}
        {props.soModelo ? <span>{doModelo ?? "Automático"}</span> : doModelo ? <span className="ia-modelo">{doModelo}</span> : null}
        <Desenho nome="baixo" tam={14} />
      </button>
      {aberto ? (
        <div className={`menu seletor-menu${lugar.lado}`} style={{ maxHeight: lugar.altura }} ref={menu}>
          {props.soModelo ? null : (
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
          )}
          {provedor !== "auto" && !props.soIa ? (
            <>
              {props.soModelo ? null : <div className="menu-rotulo">Modelo</div>}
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
