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
 *
 * Etapa 37 (§4): aprovar só quando há risco. Um pedido feito agora, sem perguntas, dúvidas,
 * pendências nem risco, começa sozinho em poucos segundos (dá para esperar). Com risco, o cartão
 * diz por que pede o OK. "Pedir o meu OK em todo plano" (IAs › Avançado) desliga o começo sozinho.
 */
import {
  distribuir,
  enviosDoRoteiro,
  juntarComIa,
  linhaDaResposta,
  type ModeloDaIa,
  motorDoRoteiro,
  type NecessidadeDoPlano,
  nivelDoRoteiro,
  pendenciasDoPlano,
  type PerguntaDoPlano,
  planoDoPedido,
  politicaDe,
  quandoDe,
  quandoEmPalavras,
  riscosDoPlano,
  type Roteiro,
  roteiroIndividual,
  receitaDoRoteiro,
  necessidadesDaEtapa, nomeDaIa, ORDEM_PROVEDORES, sugerirIa } from "@hubagentes/nucleo";
import { CircleHelp, Clock, LoaderCircle, Mail, MessageCircleQuestion, Paperclip, ShieldCheck, Split, Cpu } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { catalogo, nomeDoTrabalho } from "../dados/catalogo";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { IconeDaReceita } from "./IconeDaReceita";
import { NecessidadesDoPlano, useNecessidadesDoPlano } from "./NecessidadesDoPlano";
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
    // Etapa 37: o planejador do hub (o molde do relatório de dados, ou pelas palavras), com as
    // perguntas que impedem o plano e as correções que ele entende ("use o Claude nos insights").
    const padrao = useLoja.getState().caderno.motor_padrao;
    const modeloDe: ModeloDaIa = (p) => (padrao?.provedor === p ? padrao.modelo : undefined);
    const base = planoDoPedido(pedido, anexos, new Date(), modeloDe);
    const simples = quem.ajustar ? quem.ajustar(base) : base;
    // O molde já é o plano: a IA não precisa refazer (e os números ficam com as ferramentas do hub).
    if (base.origem === "molde") comIa = false;
    setEstado({
      roteiro: quem.fixo
        ? simples
        : distribuir(simples, { catalogo, politica: politicaDe(useLoja.getState().caderno), escolhido: quem.escolhido, sugerido: quem.sugerido, pedido }),
      revisando: comIa,
      pedido,
    });
    if (!comIa) return;
    useMotores
      .getState()
      .roteiro(pedido, anexos, quem.escolhido, quem.sugerido)
      .then((daIa) => {
        const roteiro = juntarComIa(base, daIa, pedido, new Date(), modeloDe);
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

/**
 * Etapa 37: as perguntas que impedem o plano, juntas e numa tela só (no máximo 3). Cada resposta
 * vira uma linha no pedido, e o plano é refeito com ela.
 */
function PerguntasDoPlano({ perguntas, aoResponder }: { perguntas: readonly PerguntaDoPlano[]; aoResponder: (linhas: string[]) => void }) {
  const [respostas, setRespostas] = useState<Record<string, { valor: string; opcao?: number }>>({});
  const id = useId();
  const linhas = perguntas.flatMap((p) => {
    const r = respostas[p.id];
    const linha = r ? linhaDaResposta(p, r.valor, r.opcao) : undefined;
    return linha ? [linha] : [];
  });
  const mudar = (p: PerguntaDoPlano, r: { valor: string; opcao?: number }) => setRespostas((a) => ({ ...a, [p.id]: r }));
  const responder = () => linhas.length && aoResponder(linhas);
  const enter = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      responder();
    }
  };
  return (
    <section className="roteiro-perguntas" aria-label="Antes de montar o plano">
      <span className="rotulo">
        <MessageCircleQuestion size={13} /> Antes, preciso saber
      </span>
      <ol>
        {perguntas.map((p) => {
          const r = respostas[p.id];
          return (
            <li key={p.id}>
              {p.tipo === "escolha" ? <span id={`${id}-${p.id}`}>{p.texto}</span> : <label htmlFor={`${id}-${p.id}`}>{p.texto}</label>}
              {p.tipo === "escolha" ? (
                <div className="roteiro-opcoes" role="radiogroup" aria-labelledby={`${id}-${p.id}`}>
                  {p.opcoes.map((o, i) => (
                    <label key={o.rotulo} className="roteiro-opcao">
                      <input
                        type="radio"
                        name={`${id}-${p.id}`}
                        checked={r?.opcao === i}
                        onChange={() => mudar(p, { valor: r?.opcao === i ? r.valor : "", opcao: i })}
                      />
                      {o.rotulo}
                    </label>
                  ))}
                  {r?.opcao !== undefined && p.opcoes[r.opcao]?.pede && (
                    <input
                      type="text"
                      value={r.valor}
                      placeholder={p.opcoes[r.opcao]!.pede}
                      aria-label={p.opcoes[r.opcao]!.pede}
                      onChange={(e) => mudar(p, { valor: e.target.value, opcao: r.opcao! })}
                      onKeyDown={enter}
                    />
                  )}
                </div>
              ) : (
                <input
                  id={`${id}-${p.id}`}
                  type={p.tipo === "hora" ? "time" : "text"}
                  value={r?.valor ?? ""}
                  placeholder={p.dica}
                  onChange={(e) => mudar(p, { valor: e.target.value })}
                  onKeyDown={enter}
                />
              )}
            </li>
          );
        })}
      </ol>
      <div className="linha-botoes">
        <button type="button" className="botao botao-primario botao-p" disabled={!linhas.length} onClick={responder}>
          Responder
        </button>
        {linhas.length > 0 && linhas.length < perguntas.length && <small className="dica">O que ficar sem resposta, pergunto de novo.</small>}
      </div>
    </section>
  );
}

/** Quantos segundos o plano sem risco espera antes de começar sozinho. */
export const SEGUNDOS_SEM_RISCO = 3;

/**
 * O plano pode começar sozinho? Só quando quem chama permite (um pedido feito agora, não uma
 * tarefa em modo assistido), a política deixa, e não há o que a pessoa precise ver: perguntas,
 * dúvidas, conexões pendentes (ou ainda conferindo: null), risco, ou a versão da IA a caminho.
 */
export function comecaSozinho(c: {
  permitido: boolean;
  politica: "risco" | "sempre";
  roteiro: Roteiro;
  riscos: readonly string[];
  necessidades: readonly NecessidadeDoPlano[] | null;
}): boolean {
  if (!c.permitido || c.politica !== "risco" || c.riscos.length) return false;
  if (c.roteiro.perguntas?.length || c.roteiro.duvidas.length || c.roteiro.quando.tipo === "agendado") return false;
  return c.necessidades !== null && pendenciasDoPlano(c.necessidades).length === 0;
}

/** "a, b e c". */
export function emLista(itens: readonly string[]): string {
  return itens.length < 2 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/** Conta de n até 0 enquanto ativa e chama aoFim uma vez; a chave nova recomeça a conta. */
function useContagem(ativa: boolean, chave: string, aoFim: () => void): number | null {
  const [resta, setResta] = useState<number | null>(null);
  const fim = useRef(aoFim);
  fim.current = aoFim;
  useEffect(() => {
    if (!ativa) {
      setResta(null);
      return;
    }
    let n = SEGUNDOS_SEM_RISCO;
    setResta(n);
    const relogio = setInterval(() => {
      n -= 1;
      if (n > 0) return setResta(n);
      clearInterval(relogio);
      setResta(null);
      fim.current();
    }, 1000);
    return () => clearInterval(relogio);
  }, [ativa, chave]);
  return ativa ? resta : null;
}

export function RoteiroProposto(props: {
  estado: EstadoRoteiro;
  /** O tipo de trabalho escolhido (ou o palpite): o ícone do cartão quando uma parte faz tudo. */
  receita: string;
  temAnexos: boolean;
  aoComecar: (roteiro: Roteiro) => void;
  aoAgendar: (roteiro: Roteiro) => void;
  aoCorrigir: (correcao: string) => void;
  /** Etapa 37: as respostas às perguntas do plano, como linhas para o pedido ("Resposta: …"). */
  aoResponder?: ((linhas: string[]) => void) | undefined;
  aoCancelar: () => void;
  /** Dividido em partes: criar a tarefa e ver o fluxo no canvas antes de começar. */
  aoVerNoCanvas?: ((roteiro: Roteiro) => void) | undefined;
  /** Etapa 37: sem risco, começar sozinho em poucos segundos (um pedido feito agora). */
  comecarSozinho?: boolean | undefined;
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

  // Etapa 37: com perguntas que impedem o plano, começar espera as respostas.
  const perguntas = roteiro.perguntas ?? [];
  const esperandoRespostas = perguntas.length > 0 && !!props.aoResponder;
  // "Quem faz" num detalhe: a IA escolhida para as etapas (falando) ou a sugestão do hub.
  // A mesma IA em todas as etapas aparece aqui; escolhida só em algumas, a marca fica em cada uma.
  const doTrabalho = roteiro.etapas.filter((e) => e.tipo !== "enviar_email");
  const iasDasEtapas = new Set(doTrabalho.map((e) => e.motor?.provedor));
  const sugestao = conectadas.length > 1 ? sugerirIa(necessidadesDaEtapa(catalogo.get(quemFaz)), conectadas) : undefined;
  const unica = iasDasEtapas.size === 1 ? [...iasDasEtapas][0] : undefined;
  const iaDoPlano = unica ? nomeDaIa(unica) : iasDasEtapas.size === 1 && sugestao ? nomeDaIa(sugestao.provedor) : undefined;
  const todasComAMesma = !!unica;

  // Etapa 37 (§4): o risco do plano, e o começo sozinho quando não há nenhum.
  const caderno = useLoja((s) => s.caderno);
  const pedido = props.estado.pedido ?? "";
  const necessidades = useNecessidadesDoPlano(roteiro, pedido);
  const riscos = riscosDoPlano(roteiro, pedido, { motor: motorDoRoteiro(roteiro) ?? caderno.motor_padrao });
  const [esperar, setEsperar] = useState(false);
  const sozinho =
    !revisando &&
    !corrigindo &&
    !esperar &&
    comecaSozinho({ permitido: !!props.comecarSozinho, politica: politicaDe(caderno).aprovar_plano, roteiro, riscos, necessidades });
  const resta = useContagem(sozinho, JSON.stringify(roteiro.etapas), () => props.aoComecar(roteiro));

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
            <small className="dica">{tipos > 1 ? `${tipos} tipos de trabalho` : "cada etapa com a sua IA"}</small>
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
              {e.motor && !dividido && !todasComAMesma && (
                <span className="roteiro-detalhe roteiro-ia-da-etapa" title="A IA desta etapa (mude falando: “use o Gemini nos insights”)">
                  <Cpu size={11} /> {nomeDaIa(e.motor.provedor)}
                </span>
              )}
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
              {/* Etapa 37: um tipo de trabalho só (dividido pelas IAs): o tipo não se repete em cada etapa. */}
              {dividido && dono && (tipos > 1 || e.automatica || ordem) && (
                <span className="roteiro-quem" style={corDaReceita(dono)}>
                  <span className="quem-faz-avatar">
                    <IconeDaReceita receita={dono} tamanho={12} />
                  </span>
                  {nomeDoTrabalho(dono)}
                  {e.automatica &&
                    (e.outra_ia ? (
                      // Etapa 39: o pedido pede revisão, ou o trabalho é um texto importante.
                      <span className="roteiro-tag" title="Uma IA diferente da que fez o trabalho revisa (quando há outra conectada). Dá para desligar em IAs > Avançado.">
                        <ShieldCheck size={11} /> outra IA revisa
                      </span>
                    ) : (
                      <span className="roteiro-tag" title="As regras mandam revisar o que sai do hub. Dá para desligar em IAs > Avançado.">
                        <ShieldCheck size={11} /> revisão antes de sair
                      </span>
                    ))}
                  {ordem && <span className="roteiro-ordem">· {ordem}</span>}
                </span>
              )}
              {dividido && e.motor && (
                <span className="roteiro-ia" title="A IA desta etapa, escolhida por você">
                  <Cpu size={11} /> {nomeDaIa(e.motor.provedor)}
                </span>
              )}
              {dividido && dono && !e.motor && sugestaoDe(dono) && (
                <span className="roteiro-ia" title="A sugestão do hub pelo que a etapa precisa. Para usar, escolha a IA na parte, no fluxo da tarefa.">
                  <Cpu size={11} /> {sugestaoDe(dono)}
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="roteiro-quando">
        <Clock size={13} />{" "}
        <span>Quando: {esperandoRespostas && perguntas.some((p) => p.id === "hora") ? "falta o horário (veja a pergunta abaixo)" : roteiro.quando.descricao}</span>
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

      {!dividido && (
        <p className="roteiro-quem-faz dica" title="Para mudar, use Corrigir: “use o Claude”, “use o Gemini nos insights”">
          Quem faz: {nomeDoTrabalho(quemFaz)}
          {iaDoPlano ? ` · ${iaDoPlano}` : ""}
        </p>
      )}

      {perguntas.length > 0 && props.aoResponder && <PerguntasDoPlano key={perguntas.map((p) => p.id).join()} perguntas={perguntas} aoResponder={props.aoResponder} />}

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
            placeholder="O que mudar? Ex.: faça às 9h, use o Claude nos insights, mande também para fulano@empresa.com"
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
        {resta !== null ? (
          <p className="roteiro-sozinho" role="status">
            <Clock size={13} /> Sem risco: começo sozinho em {resta} s.
          </p>
        ) : (
          riscos.length > 0 &&
          !esperandoRespostas && (
            <p className="dica roteiro-risco">
              <ShieldCheck size={13} /> Peço o seu OK porque o plano {emLista(riscos)}.
            </p>
          )
        )}
        {agendado && enviosDoRoteiro(roteiro).length > 0 && (
          <p className="dica roteiro-aprova">
            Ao agendar, você aprova o envio para {enviosDoRoteiro(roteiro).join(", ")} no horário: o e-mail sai sem perguntar de novo.
          </p>
        )}
        <div className="linha-botoes">
          {esperandoRespostas ? null : agendado ? (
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
              {resta !== null ? "Começar agora" : "Começar"}
            </button>
          )}
          {resta !== null && (
            <button type="button" className="botao botao-p" onClick={() => setEsperar(true)}>
              Esperar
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
