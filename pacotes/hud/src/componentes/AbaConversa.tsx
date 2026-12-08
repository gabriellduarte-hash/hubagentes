/**
 * A conversa da tarefa, como um chat de IA: cada execução é um bloco com o carregamento
 * em cima e a atividade embaixo (BlocoExecucao). Entre os blocos, os eventos soltos da
 * tarefa (criada, agendamento, horários perdidos, notas) aparecem como linhas do registro.
 *
 * Quem faz as etapas é a IA do hub (Etapa 27: se a do agente não estiver conectada, o hub escolhe
 * outra), ou a IA conectada por MCP. O modo manual (copiar as instruções, colar a resposta no
 * campo de baixo) fica para quando não há IA, ou quando a pessoa pede "Fazer à mão".
 */
import { chaveDaEtapa, emailsDoPedido, type Evento, formatarQuando, motorEfetivo, PORTA_DE_ENTRADA, type Roteiro, roteiroSimples } from "@hubagentes/nucleo";
import { ArrowUp, CalendarClock, CircleX, Info, Play, StickyNote } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { cargos, catalogo } from "../dados/catalogo";
import { type BlocoExecucao as Bloco, montarConversa } from "../estado/atividade";
import { mencaoDoTexto, pedidoDeMudarPlano, roteiroPelosNomes, sugestoesDeMencao } from "../estado/campo";
import { type ModoEnvio, useLoja } from "../estado/loja";
import { aprovacoesPendentes, entradaPendente, etapasAtuais } from "../estado/rodar";
import type { TarefaHud, VidaTarefa } from "../estado/tipos";
import { usePainel } from "../estado/painel";
import { iaFazSozinha, useMotores } from "../motores/conexoes";
import { conversaPorChat } from "../motores/provedores";
import { materialCom, referenciasDosAnexos } from "../arquivos/ler";
import { BotaoAnexar, ListaAnexos, useAnexos } from "./Anexos";
import { BlocoExecucao } from "./BlocoExecucao";
import { RoteiroProposto, useRoteiro } from "./RoteiroProposto";
import { sugerirCargo } from "./PedidoRapido";
import { EnvioProposto } from "./SaidaFinal";
import { Personagem } from "./Personagem";
import { PlanoParaConfirmar } from "./PlanoParaConfirmar";
import { corDoCargo, cx } from "./util";

const VIDA_VAZIA: VidaTarefa = { eventos: [], rodadas: [] };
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
  /** Etapa 28: o painel da direita (na página da tarefa) pede para mostrar uma execução. */
  const foco = usePainel((s) => s.foco);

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

  useEffect(() => {
    if (!foco) return;
    focar(foco);
    usePainel.getState().focar(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco]);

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
                marcador: "Peça o próximo passo ou um ajuste: a equipe recebe o pedido e o resultado anteriores. @Nome fala só com um agente",
                botao: "Enviar",
              }
            : {
                // Como num chat: o que você escreve ou anexa já começa a próxima execução.
                modo: "comecar",
                rotulo: `Novo pedido · ${rotuloDaEntrada}`,
                marcador: "Escreva o pedido ou anexe arquivos (@Nome fala só com um agente; \"mude o plano:\" refaz o plano)",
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

  // Etapa 29: "@Patch faça X" fala só com o Patch; "mude o plano: …" refaz o plano da tarefa;
  // no modo Assistido, o pedido mostra antes quem faz o quê.
  const [mudandoPlano, setMudandoPlano] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const pedindo = composer.modo === "comecar";
  const mencao = pedindo ? mencaoDoTexto(texto, agentes) : undefined;
  const novoPlano = pedindo && !mencao ? pedidoDeMudarPlano(texto) : undefined;
  const sugestoes = pedindo ? sugestoesDeMencao(texto, agentes, agentesDoFluxo) : [];
  // Quem monta o plano novo é a IA do Dot, como no pedido rápido (D38).
  const motorDoPlano = motorEfetivo(agentes.find((a) => a.arquetipo === PORTA_DE_ENTRADA), caderno);
  const iaDoPlano = !!motorDoPlano && !!conexoesIa[motorDoPlano.provedor] && conversaPorChat(motorDoPlano.provedor);
  const rotulo = mencao
    ? `Só para ${mencao.agente.nome} · a execução roda só com esse agente, com a conversa até aqui`
    : novoPlano
      ? "Mudar o plano · a equipe propõe um plano novo e você confirma"
      : composer.rotulo;
  const botao = mencao ? `Enviar para ${mencao.agente.nome}` : novoPlano ? "Ver o plano novo" : composer.botao;

  function limparCampo() {
    setTexto("");
    anexos.limpar();
    setAjusteEm(null);
    setAMaoEm(null);
    setAnotando(false);
    setMudandoPlano(false);
    setConfirmando(false);
  }

  function completarMencao(nome: string) {
    setTexto(`@${nome} `);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".compositor-caixa textarea")?.focus());
  }

  /** O plano novo: sem IA, pelos agentes citados no pedido; senão, o palpite pelas palavras (D38). */
  const quemFazOPlano = (pedido: string) => ({
    sugerido: sugerirCargo(pedido),
    ajustar: (r: Roteiro) =>
      roteiroPelosNomes(r, pedido, [
        ...agentes,
        ...cargos.filter((c) => !agentes.some((a) => a.arquetipo === c.id)).map((c) => ({ nome: c.personagem.nome, arquetipo: c.id })),
      ]),
  });

  function cancelarRoteiro() {
    roteiro.fechar();
    setMudandoPlano(false);
  }

  function enviar() {
    if (!material.trim() || anexos.lendo || roteiro.estado) return;
    if (pedindo && novoPlano) {
      setMudandoPlano(true);
      setConfirmando(false);
      roteiro.abrir(materialCom(novoPlano, anexos.anexos), nomesDosAnexos, quemFazOPlano(novoPlano), iaDoPlano);
      return;
    }
    if (pedindo && mencao) {
      if (!mencao.resto.trim() && !anexos.anexos.length) {
        acoes().avisar(`Escreva o pedido para ${mencao.agente.nome} depois do nome.`, "erro");
        return;
      }
      const ok = acoes().comecarCom(tarefa.id, materialCom(mencao.resto, anexos.anexos), referenciasDosAnexos(anexos.anexos), undefined, mencao.agente.id);
      if (ok) limparCampo();
      return;
    }
    if (pedindo && agenteUnico) {
      roteiro.abrir(material, nomesDosAnexos, { escolhido: agenteUnico.arquetipo, fixo: true }, iaDoUnico);
      return;
    }
    if (pedindo && tarefa.modo === "assistido" && !confirmando) {
      setConfirmando(true);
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
    const novo = `${texto.trim()}\n\nCorreção: ${correcao}`;
    if (mudandoPlano) {
      setTexto(novo);
      const pedido = pedidoDeMudarPlano(novo) ?? novo;
      roteiro.abrir(materialCom(pedido, anexos.anexos), nomesDosAnexos, quemFazOPlano(pedido), iaDoPlano);
      return;
    }
    if (!agenteUnico) return;
    setTexto(novo);
    roteiro.abrir(materialCom(novo, anexos.anexos), nomesDosAnexos, { escolhido: agenteUnico.arquetipo, fixo: true }, iaDoUnico);
  }

  /** O pedido do plano novo, sem o "mude o plano:" da frente. */
  const pedidoDoPlano = () => pedidoDeMudarPlano(texto) ?? texto.trim();

  function comecarComPlanoNovo(confirmado: Roteiro) {
    const pedido = materialCom(pedidoDoPlano(), anexos.anexos);
    cancelarRoteiro();
    if (!acoes().refazerPlano(tarefa.id, confirmado, pedido)) return;
    if (acoes().comecarCom(tarefa.id, pedido, referenciasDosAnexos(anexos.anexos), confirmado)) limparCampo();
  }

  function agendarComPlanoNovo(confirmado: Roteiro) {
    // Os anexos não se repetem no agendamento (o cartão avisa): vai o texto do pedido.
    cancelarRoteiro();
    if (acoes().refazerPlano(tarefa.id, confirmado, pedidoDoPlano(), { agendar: true })) limparCampo();
  }

  function verPlanoNovo(confirmado: Roteiro) {
    const pedido = materialCom(pedidoDoPlano(), anexos.anexos);
    cancelarRoteiro();
    if (!acoes().refazerPlano(tarefa.id, confirmado, pedido)) return;
    // O pedido fica no campo para começar depois de olhar o fluxo.
    acoes().deixarRascunho(tarefa.id, { texto: pedidoDoPlano(), anexos: anexos.anexos });
    limparCampo();
    acoes().navegar({ pagina: "tarefa", id: tarefa.id, aba: "fluxo" });
  }

  function comecarConfirmado() {
    setConfirmando(false);
    if (acoes().comecarCom(tarefa.id, material, referenciasDosAnexos(anexos.anexos))) limparCampo();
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
    <div className="conversa-layout">
      <div className="conversa">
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
          {roteiro.estado && mudandoPlano && (
            <RoteiroProposto
              estado={roteiro.estado}
              cargoId={PORTA_DE_ENTRADA}
              temAnexos={anexos.anexos.length > 0}
              aoComecar={comecarComPlanoNovo}
              aoAgendar={agendarComPlanoNovo}
              aoCorrigir={corrigirRoteiro}
              aoCancelar={cancelarRoteiro}
              aoVerNoCanvas={verPlanoNovo}
            />
          )}
          {roteiro.estado && !mudandoPlano && agenteUnico && (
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
          {confirmando && pedindo && !roteiro.estado && (
            <PlanoParaConfirmar tarefa={tarefa} aoComecar={comecarConfirmado} aoCancelar={() => setConfirmando(false)} />
          )}
          <div className={cx("compositor-caixa", `modo-${composer.modo}`, anexos.arrastando && "arrastando")} {...anexos.soltar}>
            <span className="compositor-rotulo">
              {rotulo}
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
                if (roteiro.estado) cancelarRoteiro();
              }}
              onKeyDown={(e) => {
                // "@pa" + Tab ou Enter: completa com o primeiro agente da lista.
                const primeira = sugestoes[0];
                if (primeira && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  completarMencao(primeira.nome);
                  return;
                }
                // Como num chat: Enter envia, Shift + Enter quebra a linha.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  enviar();
                }
              }}
            />
            {sugestoes.length > 0 && (
              <div className="mencoes" role="listbox" aria-label="Falar só com">
                {sugestoes.map((a) => (
                  <button key={a.id} type="button" role="option" aria-selected={a.id === sugestoes[0]?.id} className="mencao" style={corDoCargo(a.arquetipo)} onClick={() => completarMencao(a.nome)}>
                    <span className="quem-faz-avatar">
                      <Personagem cargo={a.arquetipo} tamanho={12} />
                    </span>
                    {a.nome}
                    <small>{agentesDoFluxo.includes(a.id) ? "nesta tarefa" : catalogo.get(a.arquetipo)?.nome}</small>
                  </button>
                ))}
              </div>
            )}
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
              <button type="button" className="botao botao-primario botao-p compositor-enviar" disabled={!material.trim() || anexos.lendo} onClick={enviar} title={`${botao} (Enter)`}>
                {botao} <ArrowUp size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
