/**
 * Etapa 44: a IA e o modelo de uma etapa, em seletores só de texto (o valor atual com um fundo
 * leve, como no Claude). Tudo começa em "Automático": o hub escolhe a IA pelas regras (e o
 * modelo padrão dela). Os modelos vêm da própria IA: o Codex pelo model/list, o agy pelo
 * `agy models`, o Claude Code pelos apelidos (opus, sonnet, haiku), as outras pela API.
 */
import { MODELOS_CLAUDE, type Motor, nomeCurto } from "@hubagentes/nucleo";
import { Check, ChevronDown, LoaderCircle } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { type ModeloIa, ORDEM_PROVEDORES, type Provedor, PROVEDORES } from "../motores/provedores";
import { cx } from "./util";

export interface OpcaoDoSeletor {
  id: string;
  nome: string;
  nota?: string | undefined;
}

/** O nome que a pessoa reconhece no seletor (o Codex pelo nome do programa). */
export const nomeNoSeletor = (p: Provedor) => (p === "codex" ? "Codex" : nomeCurto(p));

/** Uma nota curta de como a IA se paga. */
function notaDaIa(p: Provedor): string {
  const plano = PROVEDORES[p].plano;
  if (p === "codex") return "conta ChatGPT";
  if (p === "claude_code") return "conta Claude";
  if (p === "antigravity") return "conta Google";
  if (p === "acp") return "conta do agente";
  return plano === "gratis" ? "grátis" : plano === "local" ? "no computador" : plano === "assinatura" ? "seu plano" : "pago por uso";
}

/** O modelo que "Automático" usa numa IA, quando dá para saber sem perguntar a ela. */
export function modeloAutomatico(p: Provedor, padrao: Motor | undefined): string | undefined {
  if (padrao?.provedor === p) return padrao.modelo;
  if (p === "claude") return MODELOS_CLAUDE[0]?.id;
  return PROVEDORES[p].modeloExtra?.id;
}

/** A lista de modelos de cada IA, pedida uma vez por sessão (some se der erro, para tentar de novo). */
const listas = new Map<Provedor, Promise<ModeloIa[]>>();
export function modelosDaIa(p: Provedor): Promise<ModeloIa[]> {
  let lista = listas.get(p);
  if (!lista) {
    lista = useMotores.getState().modelos(p);
    listas.set(p, lista);
    lista.catch(() => listas.delete(p));
  }
  return lista;
}

/** Um seletor: o valor atual, com fundo leve; um clique abre as opções. */
export function Seletor(props: {
  rotulo: string;
  valor: string;
  opcoes: readonly OpcaoDoSeletor[];
  atual: string;
  aoEscolher: (id: string) => void;
  /** Sem escolha a fazer: só o valor, sem fundo. */
  fixo?: boolean;
  carregando?: boolean;
  aoAbrir?: (() => void) | undefined;
  rodape?: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  if (props.fixo) {
    return (
      <span className="seletor seletor-fixo" aria-label={`${props.rotulo}: ${props.valor}`}>
        {props.valor}
      </span>
    );
  }
  return (
    <span className="seletor-caixa" ref={caixa}>
      <button
        type="button"
        className={cx("seletor", aberto && "aberto")}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        aria-label={`${props.rotulo}: ${props.valor}`}
        title={props.rotulo}
        onClick={() => {
          if (!aberto) props.aoAbrir?.();
          setAberto(!aberto);
        }}
      >
        {props.valor}
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      {aberto && (
        <div className="seletor-menu" id={id} role="listbox" aria-label={props.rotulo}>
          {props.carregando && (
            <p className="seletor-carregando">
              <LoaderCircle size={12} className="girando" /> buscando os modelos…
            </p>
          )}
          {props.opcoes.map((o) => (
            <button
              key={o.id}
              type="button"
              role="option"
              aria-selected={o.id === props.atual}
              className={cx("seletor-opcao", o.id === props.atual && "atual")}
              onClick={() => {
                setAberto(false);
                if (o.id !== props.atual) props.aoEscolher(o.id);
              }}
            >
              <span className="seletor-opcao-nome">{o.nome}</span>
              {o.nota && <span className="seletor-opcao-nota">{o.nota}</span>}
              {o.id === props.atual && <Check size={13} className="seletor-check" aria-hidden="true" />}
            </button>
          ))}
          {props.rodape}
        </div>
      )}
    </span>
  );
}

/**
 * A escolha de uma etapa: sem motor, "Automático"; com motor, a IA e o modelo. `modeloAuto`: o
 * modelo é o que "Automático" usa (o padrão da IA), não um que a pessoa escolheu.
 */
export interface EscolhaDeIa {
  motor?: Motor | undefined;
  modeloAuto: boolean;
}

/** Os dois seletores de uma etapa: a IA (Automático ou uma conectada) e o modelo dela. */
export function SeletoresDeIa(props: {
  escolha: EscolhaDeIa;
  aoMudar: (escolha: EscolhaDeIa) => void;
  /** O palpite do hub para "Automático" ("Claude Code, bom com código"). */
  sugestao?: string | undefined;
  aoAbrir?: (() => void) | undefined;
}) {
  const conexoes = useMotores((s) => s.conexoes);
  const conectadas = ORDEM_PROVEDORES.filter((p) => conexoes[p]);
  const motor = props.escolha.motor;
  const [modelos, setModelos] = useState<ModeloIa[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // A lista do modelo só quando a pessoa abre o seletor (ou já escolheu um modelo: para o nome).
  const carregar = (p: Provedor) => {
    setCarregando(true);
    setErro(null);
    modelosDaIa(p)
      .then((l) => setModelos(l))
      .catch(() => setErro(`Não consegui a lista de modelos do ${nomeNoSeletor(p)}.`))
      .finally(() => setCarregando(false));
  };
  const provedor = motor?.provedor;
  useEffect(() => {
    setModelos(null);
    if (provedor && !props.escolha.modeloAuto) carregar(provedor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provedor]);

  const opcoesIa: OpcaoDoSeletor[] = [
    { id: "auto", nome: "Automático", nota: props.sugestao ?? "o hub escolhe" },
    ...conectadas.map((p) => ({ id: p, nome: nomeNoSeletor(p), nota: notaDaIa(p) })),
  ];
  // Uma IA escolhida que se desconectou continua na lista (para a pessoa ver o que estava).
  if (provedor && !conectadas.includes(provedor)) opcoesIa.push({ id: provedor, nome: nomeNoSeletor(provedor), nota: "desconectada" });

  async function escolherIa(id: string) {
    if (id === "auto") return props.aoMudar({ modeloAuto: true });
    const p = id as Provedor;
    const padraoDaEquipe = useLoja.getState().caderno.motor_padrao;
    const auto = modeloAutomatico(p, padraoDaEquipe);
    if (auto) return props.aoMudar({ motor: { provedor: p, modelo: auto }, modeloAuto: true });
    // Sem um padrão conhecido: o primeiro da lista da IA (a recomendada vem primeiro).
    try {
      const lista = await modelosDaIa(p);
      if (!lista[0]) throw new Error("vazia");
      props.aoMudar({ motor: { provedor: p, modelo: lista[0].id }, modeloAuto: true });
    } catch {
      setErro(`Não consegui a lista de modelos do ${nomeNoSeletor(p)}.`);
    }
  }

  const nomeDoModelo = (id: string) => modelos?.find((m) => m.id === id)?.nome ?? id;
  const opcoesModelo: OpcaoDoSeletor[] = motor
    ? [
        { id: "auto", nome: "Automático", nota: motor.modelo === "padrão" ? "o padrão da conta" : props.escolha.modeloAuto ? motor.modelo : "o padrão da IA" },
        ...(modelos ?? [])
          .filter((m) => m.id !== "padrão")
          .slice(0, 40)
          .map((m) => {
            const nome = m.nome?.trim() || m.id;
            // O id só como nota quando o nome não o mostra ("Opus" já diz "opus").
            const idNaNota = !nome.toLowerCase().includes(m.id.toLowerCase());
            return { id: m.id, nome, nota: idNaNota ? m.id : m.gratis ? "grátis" : undefined };
          }),
      ]
    : [];

  function escolherModelo(id: string) {
    if (!motor) return;
    if (id === "auto") {
      const auto = modeloAutomatico(motor.provedor, useLoja.getState().caderno.motor_padrao) ?? modelos?.[0]?.id ?? motor.modelo;
      return props.aoMudar({ motor: { provedor: motor.provedor, modelo: auto }, modeloAuto: true });
    }
    props.aoMudar({ motor: { provedor: motor.provedor, modelo: id }, modeloAuto: false });
  }

  return (
    <span className="seletores-ia">
      <Seletor
        rotulo="IA desta etapa"
        valor={motor ? nomeNoSeletor(motor.provedor) : "Automático"}
        opcoes={opcoesIa}
        atual={motor?.provedor ?? "auto"}
        aoEscolher={(id) => void escolherIa(id)}
        aoAbrir={props.aoAbrir}
        fixo={conectadas.length === 0 && !motor}
      />
      <Seletor
        rotulo="Modelo"
        valor={!motor || props.escolha.modeloAuto ? "Automático" : nomeDoModelo(motor.modelo)}
        opcoes={opcoesModelo}
        atual={!motor || props.escolha.modeloAuto ? "auto" : motor.modelo}
        aoEscolher={escolherModelo}
        fixo={!motor}
        carregando={carregando}
        aoAbrir={() => {
          props.aoAbrir?.();
          if (motor && !modelos && !carregando) carregar(motor.provedor);
        }}
      />
      {erro && <small className="dica dica-aviso seletores-erro">{erro}</small>}
    </span>
  );
}
