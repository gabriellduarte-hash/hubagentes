/**
 * "Entendi assim" (D37; D38): antes de começar, o roteiro do pedido em poucas linhas, as etapas
 * numeradas, quem faz cada uma, para quem vai e quando. A pessoa confirma, corrige ou cancela.
 * O roteiro inteiro vai para os agentes; aqui só aparece o que precisa ser conferido.
 *
 * Orquestrador unificado (D38): o mesmo cartão serve para um agente só (individual) e para a
 * equipe. Quando a equipe divide, cada etapa mostra quem faz; etapas que não dependem uma da
 * outra começam juntas; a revisão do Hex antes de algo sair aparece marcada (é da política).
 *
 * Primeiro aparece o roteiro simples (pelas palavras do pedido, na hora); com uma IA conectada,
 * a versão da IA chega em seguida e toma o lugar. Dá para começar antes dela chegar.
 */
import {
  cargoDoRoteiro,
  distribuir,
  enviosDoRoteiro,
  nivelDoRoteiro,
  politicaDe,
  quandoDe,
  quandoEmPalavras,
  type Roteiro,
  roteiroIndividual,
  roteiroSimples, necessidadesDaEtapa, nomeDaIa, ORDEM_PROVEDORES, sugerirIa } from "@hubagentes/nucleo";
import { CircleHelp, Clock, LoaderCircle, Mail, Paperclip, ShieldCheck, Users, Cpu } from "lucide-react";
import { useRef, useState } from "react";
import { catalogo, cargos } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { Personagem } from "./Personagem";
import { corDoCargo } from "./util";

export interface EstadoRoteiro {
  roteiro: Roteiro;
  /** A IA ainda está montando a versão dela. */
  revisando: boolean;
  aviso?: string;
}

/**
 * Quem faz (D38):
 * - escolhido: a pessoa escolheu um agente (ele faz o trabalho; o envio e a revisão seguem as regras);
 * - sugerido: no automático, o palpite pelo pedido, para o que a IA não distribuir;
 * - fixo: numa tarefa que já existe, o agente dela faz tudo (o fluxo da tarefa não muda).
 */
export interface QuemFazORoteiro {
  escolhido?: string | undefined;
  sugerido?: string | undefined;
  fixo?: boolean;
  /** Etapa 29: ajusta o roteiro pelas palavras antes de dividir (o plano novo pelos nomes citados). */
  ajustar?: ((roteiro: Roteiro) => Roteiro) | undefined;
}

export function useRoteiro() {
  const [estado, setEstado] = useState<EstadoRoteiro | null>(null);
  const vez = useRef(0);

  function abrir(pedido: string, anexos: readonly string[], quem: QuemFazORoteiro, comIa: boolean) {
    const minha = ++vez.current;
    const simples = quem.ajustar ? quem.ajustar(roteiroSimples(pedido, anexos)) : roteiroSimples(pedido, anexos);
    setEstado({
      roteiro: quem.fixo
        ? simples
        : distribuir(simples, { catalogo, politica: politicaDe(useLoja.getState().caderno), escolhido: quem.escolhido, sugerido: quem.sugerido }),
      revisando: comIa,
    });
    if (!comIa) return;
    useMotores
      .getState()
      .roteiro(pedido, anexos, quem.escolhido, quem.sugerido)
      .then((roteiro) => {
        if (minha === vez.current) setEstado({ roteiro: quem.fixo ? roteiroIndividual(roteiro) : roteiro, revisando: false });
      })
      .catch(() => {
        if (minha === vez.current) {
          setEstado((e) => e && { ...e, revisando: false, aviso: "A IA não respondeu a tempo: este é o roteiro pelas palavras do pedido." });
        }
      });
  }

  function fechar() {
    vez.current++;
    setEstado(null);
  }

  return { estado, abrir, fechar };
}

/** O mesmo roteiro, para fazer agora (quando a pessoa prefere não agendar). */
const paraAgora = (r: Roteiro): Roteiro => ({ ...r, quando: { tipo: "agora", descricao: "Agora" } });

/** "junto com a 1", "usa a 1 e a 2": só quando foge da ordem simples (cada uma usa a anterior). */
function ordemDaEtapa(depende: readonly number[] | undefined, numero: number): string | undefined {
  if (!depende || numero === 1) return undefined;
  if (!depende.length) return numero === 2 ? "começa junto com a 1" : "começa junto com as outras";
  if (depende.length === 1 && depende[0] === numero - 1) return undefined;
  return `usa ${depende.length === 1 ? "a" : "as"} ${depende.join(" e ")}`;
}

export function RoteiroProposto(props: {
  estado: EstadoRoteiro;
  /** Quem a pessoa escolheu (ou o palpite): o rosto do cartão quando um agente faz tudo. */
  cargoId: string;
  temAnexos: boolean;
  aoComecar: (roteiro: Roteiro) => void;
  aoAgendar: (roteiro: Roteiro) => void;
  aoCorrigir: (correcao: string) => void;
  aoCancelar: () => void;
  /** Com a equipe: criar a tarefa e ver o fluxo no canvas antes de começar. */
  aoVerNoCanvas?: ((roteiro: Roteiro) => void) | undefined;
}) {
  const { roteiro, revisando, aviso } = props.estado;
  const [corrigindo, setCorrigindo] = useState(false);
  const [correcao, setCorrecao] = useState("");
  const equipe = nivelDoRoteiro(roteiro) === "equipe";
  const quemFaz = cargoDoRoteiro(roteiro) ?? props.cargoId;
  const cargo = cargos.find((c) => c.id === quemFaz);
  const agendado = roteiro.quando.tipo === "agendado" && !!roteiro.quando.agendamento;
  const pessoas = new Set(roteiro.etapas.map((e) => e.cargo)).size;
  // Etapa 21: com mais de uma IA conectada, o hub sugere a IA de cada etapa (só sugestão).
  const conexoes = useMotores((s) => s.conexoes);
  const conectadas = ORDEM_PROVEDORES.filter((p) => conexoes[p]);
  const sugestaoDe = (cargoId: string) => {
    if (conectadas.length < 2) return undefined;
    const s = sugerirIa(necessidadesDaEtapa(cargos.find((c) => c.id === cargoId)), conectadas);
    return s ? `sugestão: ${nomeDaIa(s.provedor)} (${s.motivo})` : undefined;
  };

  const corrigir = () => {
    if (!correcao.trim()) return;
    props.aoCorrigir(correcao.trim());
    setCorrecao("");
    setCorrigindo(false);
  };

  return (
    <section className="roteiro" aria-label="Roteiro do pedido">
      <header className="roteiro-topo">
        {equipe ? (
          <>
            <span className="quem-faz-avatar roteiro-equipe">
              <Users size={13} strokeWidth={1.75} />
            </span>
            <strong>A equipe vai fazer assim</strong>
            <small className="dica">{pessoas} agentes</small>
          </>
        ) : (
          <>
            <span className="quem-faz-avatar" style={corDoCargo(quemFaz)}>
              <Personagem cargo={quemFaz} tamanho={14} />
            </span>
            <strong>{cargo ? `${cargo.personagem.nome} entendeu assim` : "Entendi assim"}</strong>
          </>
        )}
        {revisando ? (
          <span className="roteiro-estado">
            <LoaderCircle size={12} className="girando" /> conferindo com a IA…
          </span>
        ) : null}
      </header>

      <ol className="roteiro-etapas">
        {roteiro.etapas.map((e, i) => {
          const dono = cargos.find((c) => c.id === e.cargo);
          const ordem = equipe ? ordemDaEtapa(e.depende_de, i + 1) : undefined;
          return (
            <li key={`${i}-${e.descricao}`}>
              <span>{e.descricao}</span>
              {e.tipo === "enviar_email" && (
                <span className="roteiro-detalhe">
                  <Mail size={12} /> {e.para.length ? e.para.join(", ") : "sem endereço"}
                  {e.anexar.length > 0 && (
                    <>
                      {" · "}
                      <Paperclip size={12} /> {e.anexar.join(", ")}
                    </>
                  )}
                </span>
              )}
              {equipe && dono && (
                <span className="roteiro-quem" style={corDoCargo(dono.id)}>
                  <span className="quem-faz-avatar">
                    <Personagem cargo={dono.id} tamanho={12} />
                  </span>
                  {dono.personagem.nome}
                  {e.automatica && (
                    <span className="roteiro-tag" title="A política da equipe manda revisar o que sai do hub. Dá para desligar em IA da equipe > Avançado.">
                      <ShieldCheck size={11} /> revisão antes de sair
                    </span>
                  )}
                  {ordem && <span className="roteiro-ordem">· {ordem}</span>}
                </span>
              )}
              {equipe && dono && sugestaoDe(dono.id) && (
                <span className="roteiro-ia" title="A sugestão do hub pelo que a etapa precisa. Para usar, escolha a IA no bloco, no fluxo da tarefa.">
                  <Cpu size={11} /> {sugestaoDe(dono.id)}
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="roteiro-quando">
        <Clock size={13} /> <span>Quando: {roteiro.quando.descricao}</span>
      </p>
      {!agendado && roteiro.quando.sugerido && (
        <p className="roteiro-sugestao">
          O pedido fala em {quandoEmPalavras(roteiro.quando.sugerido).toLowerCase()}.{" "}
          <button type="button" className="link" onClick={() => props.aoAgendar({ ...roteiro, quando: quandoDe(roteiro.quando.sugerido) })}>
            Agendar assim
          </button>
        </p>
      )}
      {agendado && props.temAnexos && (
        <p className="dica">Os arquivos anexados não se repetem no agendamento: a cada vez, o agente trabalha com o texto do pedido.</p>
      )}

      {roteiro.duvidas.length > 0 && (
        <ul className="roteiro-duvidas" aria-label="Dúvidas">
          {roteiro.duvidas.map((d) => (
            <li key={d}>
              <CircleHelp size={13} /> {d}
            </li>
          ))}
        </ul>
      )}
      {aviso && <p className="dica">{aviso}</p>}

      {corrigindo ? (
        <div className="roteiro-corrigir">
          <textarea
            rows={2}
            autoFocus
            value={correcao}
            placeholder="O que mudar? Ex.: mande também para fulano@empresa.com, ou: só às sextas às 18h"
            onChange={(e) => setCorrecao(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                corrigir();
              }
            }}
            aria-label="O que mudar no roteiro"
          />
          <div className="linha-botoes">
            <button type="button" className="botao botao-primario botao-p" disabled={!correcao.trim()} onClick={corrigir}>
              Atualizar o roteiro
            </button>
            <button type="button" className="link" onClick={() => setCorrigindo(false)}>
              Voltar
            </button>
          </div>
        </div>
      ) : (
        <>
        {agendado && enviosDoRoteiro(roteiro).length > 0 && (
          <p className="dica roteiro-aprova">
            Ao agendar, você aprova o envio para {enviosDoRoteiro(roteiro).join(", ")} no horário: o e-mail sai sem perguntar de novo.
          </p>
        )}
        <div className="linha-botoes">
          {agendado ? (
            <>
              <button type="button" className="botao botao-primario botao-p" onClick={() => props.aoAgendar(roteiro)}>
                Agendar
              </button>
              <button type="button" className="botao botao-p" onClick={() => props.aoComecar(paraAgora(roteiro))}>
                Fazer agora
              </button>
            </>
          ) : (
            <button type="button" className="botao botao-primario botao-p" onClick={() => props.aoComecar(roteiro)}>
              Começar
            </button>
          )}
          <button type="button" className="botao botao-p" onClick={() => setCorrigindo(true)}>
            Corrigir
          </button>
          {equipe && props.aoVerNoCanvas && !agendado && (
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => props.aoVerNoCanvas?.(roteiro)}>
              Ver no canvas
            </button>
          )}
          <button type="button" className="link" onClick={props.aoCancelar}>
            Cancelar
          </button>
        </div>
        </>
      )}
    </section>
  );
}
