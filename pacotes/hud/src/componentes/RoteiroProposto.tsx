/**
 * "Entendi assim" (D37; D38): antes de começar, o roteiro do pedido em poucas linhas, as etapas
 * numeradas, o tipo de trabalho de cada uma, para quem vai e quando. A pessoa confirma, corrige ou
 * cancela. O roteiro inteiro vai para as IAs; aqui só aparece o que precisa ser conferido.
 *
 * Orquestrador unificado (D38; D82): o mesmo cartão serve para o trabalho numa parte só e para o
 * trabalho dividido em partes. Dividido, cada etapa mostra o tipo de trabalho; etapas que não
 * dependem uma da outra começam juntas; a revisão antes de algo sair aparece marcada (é da política).
 *
 * Primeiro aparece o roteiro simples (pelas palavras do pedido, na hora); com uma IA conectada,
 * a versão da IA chega em seguida e toma o lugar. Dá para começar antes dela chegar.
 *
 * Etapa 36: embaixo do quando, o que o pedido precisa, com o "Conectar" ali mesmo.
 */
import {
  distribuir,
  enviosDoRoteiro,
  nivelDoRoteiro,
  politicaDe,
  quandoDe,
  quandoEmPalavras,
  type Roteiro,
  roteiroIndividual,
  receitaDoRoteiro,
  roteiroSimples, necessidadesDaEtapa, nomeDaIa, ORDEM_PROVEDORES, sugerirIa } from "@hubagentes/nucleo";
import { CircleHelp, Clock, LoaderCircle, Mail, Paperclip, ShieldCheck, Split, Cpu } from "lucide-react";
import { useRef, useState } from "react";
import { catalogo, nomeDoTrabalho } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { IconeDaReceita } from "./IconeDaReceita";
import { NecessidadesDoPlano } from "./NecessidadesDoPlano";
import { corDaReceita } from "./util";

export interface EstadoRoteiro {
  roteiro: Roteiro;
  /** A IA ainda está montando a versão dela. */
  revisando: boolean;
  aviso?: string;
  /** Etapa 36: o pedido, para conferir o que ele precisa (as conexões, as ferramentas). */
  pedido?: string;
}

/**
 * O tipo de trabalho (D38; D82):
 * - escolhido: a pessoa escolheu o tipo de trabalho (vale para tudo; o envio e a revisão seguem as regras);
 * - sugerido: no automático, o palpite pelo pedido, para o que a IA não distribuir;
 * - fixo: numa tarefa que já existe, o fluxo dela faz tudo (não muda).
 */
export interface QuemFazORoteiro {
  escolhido?: string | undefined;
  sugerido?: string | undefined;
  fixo?: boolean;
  /** Etapa 29: ajusta o roteiro pelas palavras antes de dividir. */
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
      pedido,
    });
    if (!comIa) return;
    useMotores
      .getState()
      .roteiro(pedido, anexos, quem.escolhido, quem.sugerido)
      .then((roteiro) => {
        if (minha === vez.current) setEstado({ roteiro: quem.fixo ? roteiroIndividual(roteiro) : roteiro, revisando: false, pedido });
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
  /** O tipo de trabalho escolhido (ou o palpite): o ícone do cartão quando uma parte faz tudo. */
  receita: string;
  temAnexos: boolean;
  aoComecar: (roteiro: Roteiro) => void;
  aoAgendar: (roteiro: Roteiro) => void;
  aoCorrigir: (correcao: string) => void;
  aoCancelar: () => void;
  /** Dividido em partes: criar a tarefa e ver o fluxo no canvas antes de começar. */
  aoVerNoCanvas?: ((roteiro: Roteiro) => void) | undefined;
}) {
  const { roteiro, revisando, aviso } = props.estado;
  const [corrigindo, setCorrigindo] = useState(false);
  const [correcao, setCorrecao] = useState("");
  const dividido = nivelDoRoteiro(roteiro) === "equipe";
  const quemFaz = receitaDoRoteiro(roteiro) ?? props.receita;
  const agendado = roteiro.quando.tipo === "agendado" && !!roteiro.quando.agendamento;
  const tipos = new Set(roteiro.etapas.map((e) => e.receita)).size;
  // Etapa 21: com mais de uma IA conectada, o hub sugere a IA de cada etapa (só sugestão).
  const conexoes = useMotores((s) => s.conexoes);
  const conectadas = ORDEM_PROVEDORES.filter((p) => conexoes[p]);
  const sugestaoDe = (receita: string) => {
    if (conectadas.length < 2) return undefined;
    const s = sugerirIa(necessidadesDaEtapa(catalogo.get(receita)), conectadas);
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
        {dividido ? (
          <>
            <span className="quem-faz-avatar roteiro-equipe">
              <Split size={13} strokeWidth={1.75} />
            </span>
            <strong>Vou dividir assim</strong>
            <small className="dica">{tipos} tipos de trabalho</small>
          </>
        ) : (
          <>
            <span className="quem-faz-avatar" style={corDaReceita(quemFaz)}>
              <IconeDaReceita receita={quemFaz} tamanho={14} />
            </span>
            <strong>Entendi assim</strong>
            <small className="dica">{nomeDoTrabalho(quemFaz)}</small>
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
          const dono = e.receita && catalogo.get(e.receita) ? e.receita : undefined;
          const ordem = dividido ? ordemDaEtapa(e.depende_de, i + 1) : undefined;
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
              {dividido && dono && (
                <span className="roteiro-quem" style={corDaReceita(dono)}>
                  <span className="quem-faz-avatar">
                    <IconeDaReceita receita={dono} tamanho={12} />
                  </span>
                  {nomeDoTrabalho(dono)}
                  {e.automatica && (
                    <span className="roteiro-tag" title="As regras mandam revisar o que sai do hub. Dá para desligar em IAs > Avançado.">
                      <ShieldCheck size={11} /> revisão antes de sair
                    </span>
                  )}
                  {ordem && <span className="roteiro-ordem">· {ordem}</span>}
                </span>
              )}
              {dividido && dono && sugestaoDe(dono) && (
                <span className="roteiro-ia" title="A sugestão do hub pelo que a etapa precisa. Para usar, escolha a IA na parte, no fluxo da tarefa.">
                  <Cpu size={11} /> {sugestaoDe(dono)}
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
        <p className="dica">Os arquivos anexados não se repetem no agendamento: a cada vez, a IA trabalha com o texto do pedido.</p>
      )}

      <NecessidadesDoPlano roteiro={roteiro} pedido={props.estado.pedido ?? ""} />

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
          {dividido && props.aoVerNoCanvas && !agendado && (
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
