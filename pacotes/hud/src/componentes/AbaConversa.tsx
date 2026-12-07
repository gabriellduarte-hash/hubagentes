/**
 * A conversa da tarefa, como um chat de IA: cada execução é um bloco com o carregamento
 * em cima e a atividade embaixo (BlocoExecucao). Entre os blocos, os eventos soltos da
 * tarefa (criada, agendamento, horários perdidos, notas) aparecem como linhas do registro.
 *
 * Quem faz as etapas é a IA do hub (Etapa 27: se a do agente não estiver conectada, o hub escolhe
 * outra), ou a IA conectada por MCP. O modo manual (copiar as instruções, colar a resposta no
 * campo de baixo) fica para quando não há IA, ou quando a pessoa pede "Fazer à mão".
 */
import {
  chaveDaEtapa,
  daTarefa,
  escolherIa,
  emailsDoPedido,
  type Evento,
  formatarQuando,
  motorEfetivo,
  necessidadesDaEtapa,
  politicaDe,
  type Provedor,
  type Roteiro,
  roteiroSimples,
} from "@hubagentes/nucleo";
import { ArrowUp, CalendarClock, Check, CircleX, Info, LoaderCircle, PanelRight, Play, StickyNote, Users } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { catalogo } from "../dados/catalogo";
import { type BlocoExecucao as Bloco, duracao, montarConversa } from "../estado/atividade";
import { type ModoEnvio, useLoja } from "../estado/loja";
import { aprovacoesPendentes, entradaPendente, etapasAtuais } from "../estado/rodar";
import type { TarefaHud, VidaTarefa } from "../estado/tipos";
import { proximasFormatadas } from "./AgendaCampos";
import { fraseViva, iaFazSozinha, useMotores } from "../motores/conexoes";
import { nomeCurto, conversaPorChat } from "../motores/provedores";
import { materialCom, referenciasDosAnexos } from "../arquivos/ler";
import { BotaoAnexar, ListaAnexos, useAnexos } from "./Anexos";
import { BlocoExecucao } from "./BlocoExecucao";
import { RoteiroProposto, useRoteiro } from "./RoteiroProposto";
import { EnvioProposto } from "./SaidaFinal";
import { armazenamento } from "../estado/armazenamento";
import { cx } from "./util";

const VIDA_VAZIA: VidaTarefa = { eventos: [], rodadas: [] };
const DETALHES = "hubagentes:conversa-detalhes";
const doisDigitos = (n: number) => String(n).padStart(2, "0");
const horaCurta = (iso: string) => {
  const d = new Date(iso);
  return `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
};
const diaDe = (iso: string) => new Date(iso).toDateString();

function rotuloDoDia(iso: string): string {
  const quando = formatarQuando(new Date(iso), new Date());
  return quando.replace(/ às \d\d:\d\d$/, "").replace(/^./, (c) => c.toUpperCase());
}

function LinhaSistema({ ev, icone, tom }: { ev: Evento; icone: ReactNode; tom?: "aviso" | "erro" }) {
  return (
    <div className={cx("linha-sistema", tom && `linha-${tom}`)}>
      {icone}
      <span>{ev.texto}</span>
      <time>{horaCurta(ev.em)}</time>
    </div>
  );
}

function Balao(props: {
  lado: "agente" | "voce" | "hub";
  autor: ReactNode;
  avatar?: ReactNode;
  estilo?: React.CSSProperties;
  ev: Evento;
  ativo?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cx("mensagem", `mensagem-${props.lado}`, props.ativo && "ativa")} style={props.estilo}>
      {props.avatar}
      <div className="balao">
        <div className="balao-topo">
          {props.autor}
          <time>{horaCurta(props.ev.em)}</time>
        </div>
        {props.children}
      </div>
    </div>
  );
}

const ESTADO_CURTO: Record<Bloco["estado"], ReactNode> = {
  coletando: <span className="sinal sinal-esperando" />,
  aguardando_voce: <span className="sinal sinal-esperando" />,
  em_andamento: <LoaderCircle size={13} className="girando" />,
  concluida: <Check size={13} />,
  cancelada: <CircleX size={13} />,
  erro: <CircleX size={13} />,
};

function Andamento(props: { tarefa: TarefaHud; blocos: readonly Bloco[]; aoFocar: (id: string) => void }) {
  const motorEquipe = useLoja((s) => s.caderno.motor_padrao);
  const iaDaEquipe = useMotores((s) => (motorEquipe && s.conexoes[motorEquipe.provedor] ? motorEquipe : undefined));
  const { tarefa, blocos } = props;
  const conectado = useLoja((s) => s.conexao !== "local");
  // Etapa 27: com o hub, qualquer IA conectada faz as etapas (o hub escolhe por etapa).
  const outrasIas = useMotores((s) => (s.modo === "hub" ? (Object.keys(s.conexoes) as Provedor[]) : []));
  const automatica = useLoja((s) => politicaDe(s.caderno).escolha_ia === "automatica");
  const aberto = blocos.find((b) => b.aberta);
  const trabalho = useMotores((s) => daTarefa(s.trabalhos, tarefa.id)[0]);
  const falha = useMotores((s) => daTarefa(s.falhas, tarefa.id)[0]);
  const frase = aberto ? fraseViva(aberto, trabalho, falha) : undefined;
  const proximas = tarefa.ativa ? proximasFormatadas(tarefa.agendamento, 1) : [];
  const recentes = [...blocos].reverse().slice(0, 8);
  return (
    <aside className="andamento">
      <h3 className="secao-titulo">Agora</h3>
      {aberto ? (
        <button type="button" className="agora-cartao" onClick={() => props.aoFocar(aberto.id)}>
          <span className="agora-linha">
            {ESTADO_CURTO[aberto.estado]}
            <strong>Execução #{aberto.numero}</strong>
            <span>
              {aberto.feitas}/{aberto.total}
            </span>
          </span>
          <span className="exec-barra" aria-hidden="true">
            {aberto.atividades.map((a) => (
              <span key={a.noId} className={`seg seg-${a.status}`} />
            ))}
          </span>
          <small className={cx(frase?.parada && "frase-parada")}>{frase?.texto}</small>
        </button>
      ) : (
        <p className="dica">Nenhuma execução aberta.</p>
      )}

      <h3 className="secao-titulo">Próxima execução</h3>
      <p className="dica">
        {tarefa.agendamento.tipo === "manual"
          ? "Só quando você mandar."
          : !tarefa.ativa
            ? "Agendamento pausado."
            : (proximas[0] ?? "Nenhum horário pela frente.")}
      </p>

      {recentes.length > 0 && (
        <>
          <h3 className="secao-titulo">Execuções</h3>
          <ul className="historico-exec">
            {recentes.map((b) => (
              <li key={b.id}>
                <button type="button" className={cx("historico-item", `exec-estado-${b.estado}`)} onClick={() => props.aoFocar(b.id)}>
                  {ESTADO_CURTO[b.estado]}
                  <strong>#{b.numero}</strong>
                  <span>{formatarQuando(new Date(b.inicio), new Date())}</span>
                  {b.fim && <small>{duracao(b.inicio, b.fim)}</small>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="modo-manual">
        <Info size={14} />
        {iaDaEquipe ? (
          <p>
            <strong>A equipe trabalha com {nomeCurto(iaDaEquipe.provedor)}.</strong> As etapas dos agentes saem sozinhas
            {conectado ? ", mesmo com o painel fechado" : " enquanto o painel estiver aberto"}. Material e aprovações ficam
            com você.
            {automatica && outrasIas.length > 1 && " Quando outra IA conectada combina mais com uma etapa (código, imagens, material longo), ela faz essa etapa."}
          </p>
        ) : outrasIas.length ? (
          <p>
            <strong>A equipe ainda não tem uma IA escolhida.</strong> O hub faz cada etapa com a IA conectada que mais combina
            com ela ({outrasIas.map(nomeCurto).join(", ")}), e a conversa diz qual foi.{" "}
            <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "motores" })}>
              Escolher a IA da equipe
            </button>
          </p>
        ) : (
          <p>
            <strong>Nenhuma IA conectada.</strong> Conecte uma e a equipe faz as etapas sozinha.{" "}
            <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "motores" })}>
              Conectar uma IA grátis
            </button>
            {conectado ? (
              <>
                {" "}
                ou peça para a sua IA conectada por MCP: {`"rode a tarefa ${tarefa.nome} do hubagentes"`}.
              </>
            ) : (
              "."
            )}
          </p>
        )}
      </div>
    </aside>
  );
}

/**
 * Etapa 27 (§5.8 do wireframe): quem está na tarefa e com que IA cada um vai trabalhar, numa
 * linha. É a previsão: a IA própria do bloco ou do agente; senão a da equipe, ou outra conectada
 * que combine claramente mais (no automático). O hub decide de verdade ao começar cada etapa.
 */
function ResumoDaEquipe({ tarefa }: { tarefa: TarefaHud }) {
  const agentes = useLoja((s) => s.agentes);
  const caderno = useLoja((s) => s.caderno);
  const modo = useMotores((s) => s.modo);
  const conexoes = useMotores((s) => s.conexoes);
  const conectadas = (Object.keys(conexoes) as Provedor[]).filter((p) => conexoes[p]);
  const automatica = politicaDe(caderno).escolha_ia === "automatica";
  const equipe = caderno.motor_padrao && conexoes[caderno.motor_padrao.provedor] ? caderno.motor_padrao.provedor : undefined;
  const vistos = new Set<string>();
  const membros = tarefa.nos.flatMap((n) => {
    if (n.data.tipo !== "agente" || vistos.has(n.data.agente_id)) return [];
    vistos.add(n.data.agente_id);
    const agente = agentes.find((a) => a.id === (n.data.tipo === "agente" ? n.data.agente_id : ""));
    if (!agente) return [];
    const proprio = n.data.motor ?? (agente.motor === "manual" ? undefined : agente.motor);
    let ia: string;
    if (agente.motor === "manual") ia = "à mão";
    else if (proprio && conexoes[proprio.provedor]) ia = nomeCurto(proprio.provedor);
    else if (modo !== "hub") ia = proprio ? `${nomeCurto(proprio.provedor)} (desconectada)` : equipe ? nomeCurto(equipe) : "à mão";
    else {
      const nec = necessidadesDaEtapa(catalogo.get(agente.arquetipo));
      const escolhida =
        equipe && !proprio
          ? automatica
            ? escolherIa(nec, conectadas, { preferida: equipe, de: equipe })
            : { provedor: equipe }
          : escolherIa(nec, conectadas, { preferida: equipe, de: proprio?.provedor });
      ia = escolhida ? `${nomeCurto(escolhida.provedor)}${"permissao" in escolhida && escolhida.permissao ? " (pede permissão)" : ""}` : "sem IA";
    }
    return [{ id: agente.id, nome: agente.nome, ia }];
  });
  if (!membros.length) return null;
  const ias = [...new Set(membros.map((m) => m.ia))];
  return (
    <button
      type="button"
      className="resumo-equipe"
      title="Quem faz cada parte e com qual IA. Para mudar, abra a página IA."
      onClick={() => useLoja.getState().navegar({ pagina: "motores" })}
    >
      <Users size={13} />
      <span>
        {membros.map((m, i) => (
          <span key={m.id}>
            {i > 0 && " → "}
            <strong>{m.nome}</strong> {ias.length > 1 || membros.length === 1 ? <small>{m.ia}</small> : null}
          </span>
        ))}
      </span>
      {ias.length === 1 && membros.length > 1 && <small>todos com {ias[0]}</small>}
      <small className="resumo-equipe-modo">{automatica ? "escolha automática" : "só a IA da equipe"}</small>
    </button>
  );
}

export function AbaConversa({ tarefa }: { tarefa: TarefaHud }) {
  const vida = useLoja((s) => s.vidas[tarefa.id]) ?? VIDA_VAZIA;
  const agentes = useLoja((s) => s.agentes);
  const acoes = useLoja.getState;
  const [texto, setTexto] = useState("");
  const anexos = useAnexos();
  /** Sem execução aberta, o campo começa uma; "anotar" troca para nota no registro. */
  const [anotando, setAnotando] = useState(false);
  const [ajusteEm, setAjusteEm] = useState<string | null>(null);
  /** Etapa 27: a etapa que a pessoa escolheu responder à mão ("Fazer à mão" no bloco). */
  const [aMaoEm, setAMaoEm] = useState<string | null>(null);
  /** Blocos abertos ou fechados à mão; sem escolha, ficam abertos a execução em curso, a última e a última concluída. */
  const [alternados, setAlternados] = useState<Record<string, boolean>>({});
  const fim = useRef<HTMLDivElement>(null);
  /** O painel da direita (agora, próximas, histórico) fica escondido; um botão abre (v5). */
  const [detalhes, setDetalhes] = useState(() => armazenamento.ler(DETALHES) === "sim");
  const alternarDetalhes = () => {
    armazenamento.gravar(DETALHES, detalhes ? "nao" : "sim");
    setDetalhes(!detalhes);
  };

  // D38: com ramos em paralelo, várias etapas andam juntas. O campo de baixo serve à primeira
  // que a IA do hub não está fazendo (a do modo manual); o bloco mostra todas.
  const etapas = useMemo(() => etapasAtuais(vida, catalogo), [vida]);
  const trabalhosDaIa = useMotores((s) => s.trabalhos);
  const modoIa = useMotores((s) => s.modo);
  const conexoesIa = useMotores((s) => s.conexoes);
  const caderno = useLoja((s) => s.caderno);
  const entrada = entradaPendente(vida, tarefa);
  const aprovacoes = aprovacoesPendentes(vida);
  const itens = useMemo(() => montarConversa(vida, tarefa, agentes), [vida, tarefa, agentes]);
  const blocos = useMemo(() => itens.flatMap((i) => (i.tipo === "execucao" ? [i.bloco] : [])), [itens]);
  const aberto = blocos.find((b) => b.aberta);
  // Etapa 27: o campo de baixo só vira "cole a resposta" na etapa que ninguém faz sozinho (sem IA,
  // agente no modo manual) ou que a pessoa pediu para fazer à mão. As outras a IA faz.
  const iaFaz = (e: (typeof etapas)[number]) => {
    if (trabalhosDaIa[chaveDaEtapa(tarefa.id, e.no_id)] || aberto?.iniciadaPor) return true;
    const agente = agentes.find((a) => a.id === e.agente.id);
    return iaFazSozinha({ modo: modoIa, conexoes: conexoesIa }, agente, motorEfetivo(agente, caderno));
  };
  const etapa = etapas.find((e) => e.no_id === aMaoEm) ?? etapas.find((e) => !iaFaz(e));
  const temConcluida = blocos.some((b) => b.estado === "concluida");
  const ultimoBloco = blocos.at(-1)?.id;
  // O último resultado bom fica à vista mesmo se depois veio uma tentativa cancelada.
  const ultimaConcluida = blocos.findLast((b) => b.estado === "concluida")?.id;
  const expandido = (b: Bloco) => alternados[b.id] ?? (b.aberta || b.id === ultimoBloco || b.id === ultimaConcluida);

  function focar(id: string) {
    setAlternados((a) => ({ ...a, [id]: true }));
    requestAnimationFrame(() => document.getElementById(`exec-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function fazerAMao(noId: string) {
    setAMaoEm(noId);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".compositor-caixa textarea")?.focus());
  }

  function pedirAjuste(noId: string) {
    setAjusteEm(noId);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".compositor-caixa textarea")?.focus());
  }

  // Desce até a última mensagem quando chega coisa nova.
  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [vida.eventos.length]);

  // O campo de baixo muda de função conforme o momento da execução.
  const ajusteValido = ajusteEm && aprovacoes.includes(ajusteEm) ? ajusteEm : null;
  const rotuloAprovacao = (noId: string) => {
    const no = tarefa.nos.find((n) => n.id === noId);
    return no && no.data.tipo !== "agente" ? no.data.rotulo : "aprovação";
  };
  // Etapa 22: a revisão que não liberou espera uma resposta (o que falta), não um "ajuste".
  const respondendoRevisao = !!ajusteValido && vida.execucao?.planta.fluxo.nos.find((n) => n.id === ajusteValido)?.tipo === "agente";
  // Material deixado por "mandar para outra tarefa": entra no campo ao abrir a conversa.
  const temRascunho = useLoja((s) => !!s.rascunhos[tarefa.id]);
  useEffect(() => {
    const rascunho = acoes().tirarRascunho(tarefa.id);
    if (!rascunho) return;
    setTexto(rascunho.texto);
    anexos.definir(rascunho.anexos);
    setAnotando(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarefa.id, temRascunho]);

  const primeiraEntrada = tarefa.nos.find((n) => n.data.tipo === "entrada");
  const rotuloDaEntrada = primeiraEntrada?.data.tipo === "entrada" ? primeiraEntrada.data.rotulo : "material";
  const composer: { modo: ModoEnvio | "comecar"; rotulo: string; marcador: string; botao: string; noId?: string } = entrada
    ? {
        modo: "entrada",
        rotulo: `Material para: ${entrada.rotulo}`,
        marcador: `Cole aqui: ${entrada.rotulo}`,
        botao: "Enviar material",
      }
    : ajusteValido
      ? respondendoRevisao
        ? {
            modo: "ajuste",
            rotulo: "Responder à revisão: vai direto para quem fez o trabalho",
            marcador: "O que falta? Ex.: os links de compra, os modelos certos, ou \"tire a seleção de modelos\"",
            botao: "Responder",
            noId: ajusteValido,
          }
        : {
            modo: "ajuste",
            rotulo: `Pedir ajuste em: ${rotuloAprovacao(ajusteValido)}`,
            marcador: "O que precisa mudar?",
            botao: "Pedir ajuste",
            noId: ajusteValido,
          }
      : etapa
        ? {
            modo: "entrega",
            rotulo: `Entrega de ${etapa.agente.nome} (${etapa.agente.cargo})`,
            marcador: `Cole aqui o que a IA respondeu como ${etapa.agente.nome}`,
            botao: "Entregar",
            noId: etapa.no_id,
          }
        : !aberto && !anotando
          ? temConcluida
            ? {
                // Etapa 27: como num chat, a mensagem continua a conversa (a equipe recebe o pedido
                // e o resultado anteriores).
                modo: "comecar",
                rotulo: "Continuar a conversa",
                marcador: "Peça o próximo passo ou um ajuste: a equipe recebe o pedido e o resultado anteriores",
                botao: "Enviar",
              }
            : {
                // Como num chat: o que você escreve ou anexa já começa a próxima execução.
                modo: "comecar",
                rotulo: `Novo pedido · ${rotuloDaEntrada}`,
                marcador: "Escreva o pedido ou anexe arquivos: eles viram o material da próxima execução",
                botao: "Começar",
              }
          : {
              modo: "nota",
              rotulo: aberto ? "Execução em andamento · nota no registro" : "Nota no registro",
              marcador: "Escreva uma nota (fica no registro e não vai para nenhuma IA)",
              botao: "Anotar",
            };
  const material = materialCom(texto, anexos.anexos);

  // D37: um pedido novo numa tarefa de um agente só passa pelo roteiro ("Entendi assim").
  const roteiro = useRoteiro();
  const agentesDoFluxo = tarefa.nos.flatMap((n) => (n.data.tipo === "agente" ? [n.data.agente_id] : []));
  const agenteUnico = agentesDoFluxo.length === 1 ? agentes.find((a) => a.id === agentesDoFluxo[0]) : undefined;
  const motorUnico = motorEfetivo(agenteUnico, caderno);
  const iaDoUnico = !!motorUnico && !!conexoesIa[motorUnico.provedor] && conversaPorChat(motorUnico.provedor);
  const nomesDosAnexos = anexos.anexos.map((a) => a.nome);

  function limparCampo() {
    setTexto("");
    anexos.limpar();
    setAjusteEm(null);
    setAMaoEm(null);
    setAnotando(false);
  }

  function enviar() {
    if (!material.trim() || anexos.lendo || roteiro.estado) return;
    if (composer.modo === "comecar" && agenteUnico) {
      roteiro.abrir(material, nomesDosAnexos, { escolhido: agenteUnico.arquetipo, fixo: true }, iaDoUnico);
      return;
    }
    const ok =
      composer.modo === "comecar"
        ? acoes().comecarCom(tarefa.id, material, referenciasDosAnexos(anexos.anexos))
        : acoes().enviar(tarefa.id, composer.modo, material, composer.noId, composer.modo === "entrada" ? { anexos: referenciasDosAnexos(anexos.anexos) } : undefined);
    if (ok) limparCampo();
  }

  function comecarComRoteiro(confirmado: Roteiro) {
    roteiro.fechar();
    // D44: só enviar, sem nada novo a fazer: o hub propõe enviar o último resultado (não roda o
    // agente de novo, que poderia "entregar" uma mensagem no lugar do arquivo).
    // A IA do roteiro às vezes põe um "fazer" genérico: o pedido pelas palavras também conta.
    const soEnvia = (r: Roteiro) => r.etapas.length > 0 && r.etapas.every((e) => e.tipo === "enviar_email");
    const soEnvio = soEnvia(confirmado) || soEnvia(roteiroSimples(texto));
    const para = [...confirmado.etapas.flatMap((e) => e.para), ...emailsDoPedido(texto)];
    if (soEnvio && !anexos.anexos.length && acoes().proporEnvio(tarefa.id, para)) {
      limparCampo();
      return;
    }
    if (acoes().comecarCom(tarefa.id, material, referenciasDosAnexos(anexos.anexos), confirmado)) limparCampo();
  }

  function agendarComRoteiro(confirmado: Roteiro) {
    if (!agenteUnico) return;
    roteiro.fechar();
    if (acoes().agendarDoRoteiro({ cargoId: agenteUnico.arquetipo, roteiro: confirmado, material: texto })) limparCampo();
  }

  function corrigirRoteiro(correcao: string) {
    if (!agenteUnico) return;
    const novo = `${texto.trim()}\n\nCorreção: ${correcao}`;
    setTexto(novo);
    roteiro.abrir(materialCom(novo, anexos.anexos), nomesDosAnexos, { escolhido: agenteUnico.arquetipo, fixo: true }, iaDoUnico);
  }

  /** Eventos fora de uma execução (os de dentro estão no bloco). */
  function renderizar(ev: Evento): ReactNode {
    const via = typeof ev.dados?.via === "string" ? ev.dados.via : undefined;
    switch (ev.tipo) {
      case "nota": {
        // D44: a proposta de enviar o último resultado vira a confirmação, aqui na conversa.
        const proposta = ev.dados?.envio_proposto as { execucao_id: string; para: string } | undefined;
        if (proposta) return <EnvioProposto ev={ev} proposta={proposta} tarefa={tarefa} />;
        return (
          <Balao lado="voce" ev={ev} autor={<strong><StickyNote size={12} /> Nota{via ? ` (pelo ${via})` : ""}</strong>}>
            <p>{ev.texto}</p>
          </Balao>
        );
      }
      case "erro": {
        const problemas = (ev.dados?.problemas ?? []) as string[];
        return (
          <div className="cartao-erro">
            <div className="cartao-concluida-topo">
              <CircleX size={16} />
              <strong>{ev.texto}</strong>
              <time>{horaCurta(ev.em)}</time>
            </div>
            {problemas.length > 0 && (
              <ul>
                {problemas.map((p, j) => (
                  <li key={j}>{p}</li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="botao"
              onClick={() => {
                acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "fluxo" });
                acoes().selecionar({ tipo: "geral" });
              }}
            >
              Abrir o fluxo
            </button>
          </div>
        );
      }
      case "perdida":
      case "pulada":
        return <LinhaSistema ev={ev} icone={<CalendarClock size={13} />} tom="aviso" />;
      default:
        return <LinhaSistema ev={ev} icone={<Info size={13} />} />;
    }
  }

  const quandoDe = (i: (typeof itens)[number]) => (i.tipo === "evento" ? i.evento.em : i.bloco.inicio);
  const chaveDe = (i: (typeof itens)[number]) => (i.tipo === "evento" ? i.evento.id : `exec-${i.bloco.id}`);

  return (
    <div className={cx("conversa-layout", detalhes && "com-detalhes")}>
      <div className="conversa">
        <button
          type="button"
          className={cx("botao botao-icone botao-fantasma conversa-detalhes-botao", detalhes && "ligado")}
          aria-pressed={detalhes}
          aria-label="Detalhes da tarefa"
          title={detalhes ? "Esconder os detalhes" : "Detalhes: agora, próxima execução e histórico"}
          onClick={alternarDetalhes}
        >
          <PanelRight size={15} />
        </button>
        <ResumoDaEquipe tarefa={tarefa} />
        <div className="mensagens">
          {vida.eventos.length === 0 && (
            <div className="conversa-vazia">
              <strong>Nada por aqui ainda.</strong>
              <p>Escreva um pedido embaixo: cada execução aparece aqui.</p>
            </div>
          )}
          {itens.map((item, i) => (
            <div key={chaveDe(item)}>
              {(i === 0 || diaDe(quandoDe(item)) !== diaDe(quandoDe(itens[i - 1]!))) && (
                <div className="separador-dia">{rotuloDoDia(quandoDe(item))}</div>
              )}
              {item.tipo === "evento" ? (
                renderizar(item.evento)
              ) : (
                <BlocoExecucao
                  bloco={item.bloco}
                  tarefa={tarefa}
                  expandido={expandido(item.bloco)}
                  aoAlternar={() => setAlternados((a) => ({ ...a, [item.bloco.id]: !expandido(item.bloco) }))}
                  etapas={etapas}
                  aprovacoes={aprovacoes}
                  aoPedirAjuste={pedirAjuste}
                  aoFazerAMao={fazerAMao}
                />
              )}
            </div>
          ))}
          <div ref={fim} />
        </div>

        <div className="compositor">
          {roteiro.estado && agenteUnico && (
            <RoteiroProposto
              estado={roteiro.estado}
              cargoId={agenteUnico.arquetipo}
              temAnexos={anexos.anexos.length > 0}
              aoComecar={comecarComRoteiro}
              aoAgendar={agendarComRoteiro}
              aoCorrigir={corrigirRoteiro}
              aoCancelar={roteiro.fechar}
            />
          )}
          <div className={cx("compositor-caixa", `modo-${composer.modo}`, anexos.arrastando && "arrastando")} {...anexos.soltar}>
            <span className="compositor-rotulo">
              {composer.rotulo}
              {composer.modo === "ajuste" && (
                <button type="button" className="link" onClick={() => setAjusteEm(null)}>
                  cancelar
                </button>
              )}
              {composer.modo === "entrega" && aMaoEm && (
                <button type="button" className="link" onClick={() => setAMaoEm(null)}>
                  cancelar
                </button>
              )}
              {composer.modo === "comecar" && (
                <button type="button" className="link" onClick={() => setAnotando(true)}>
                  ou anotar no registro
                </button>
              )}
              {composer.modo === "nota" && !aberto && (
                <button type="button" className="link" onClick={() => setAnotando(false)}>
                  voltar ao pedido
                </button>
              )}
            </span>
            <textarea
              value={texto}
              placeholder={composer.marcador}
              rows={composer.modo === "nota" ? 1 : 3}
              onChange={(e) => {
                setTexto(e.target.value);
                if (roteiro.estado) roteiro.fechar();
              }}
              onKeyDown={(e) => {
                // Como num chat: Enter envia, Shift + Enter quebra a linha.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  enviar();
                }
              }}
            />
            <ListaAnexos anexos={anexos.anexos} lendo={anexos.lendo} remover={anexos.remover} />
            <div className="compositor-pe">
              <span className="compositor-pe-esq">
                <BotaoAnexar rotulo="" aoEscolher={(arquivos) => void anexos.adicionar(arquivos)} />
                {!aberto && composer.modo === "comecar" && (
                  <button
                    type="button"
                    className="botao botao-fantasma botao-p"
                    title="Abrir a execução e colar o material depois"
                    onClick={() => acoes().executar(tarefa.id)}
                  >
                    <Play size={13} /> Executar sem material
                  </button>
                )}
              </span>
              <button type="button" className="botao botao-primario botao-p compositor-enviar" disabled={!material.trim() || anexos.lendo} onClick={enviar} title={`${composer.botao} (Enter)`}>
                {composer.botao} <ArrowUp size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>
      {detalhes && <Andamento tarefa={tarefa} blocos={blocos} aoFocar={focar} />}
    </div>
  );
}
