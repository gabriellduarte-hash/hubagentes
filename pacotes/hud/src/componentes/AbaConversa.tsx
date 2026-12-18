/**
 * A conversa da tarefa, como um chat de IA: cada execução é um bloco com o carregamento
 * em cima e a atividade embaixo (BlocoExecucao). Entre os blocos, os eventos soltos da
 * tarefa (criada, agendamento, horários perdidos, notas) aparecem como linhas do registro.
 *
 * Quem faz as etapas é a IA do hub (Etapa 27: se a da parte não estiver conectada, o hub escolhe
 * outra), ou a IA conectada por MCP. O modo manual (copiar as instruções, colar a resposta no
 * campo de baixo) fica para quando não há IA, ou quando a pessoa pede "Fazer à mão".
 *
 * Etapa 46 (D106): com o hub, o campo também conversa. Pela leitura das palavras, a mensagem é
 * respondida (uma pergunta, uma ideia, uma conversa sobre a entrega: a IA responde sem fazer
 * trabalho) ou vira trabalho (o pedido de sempre); um clique troca antes de enviar. Durante a
 * execução, o campo é o recado para a IA (a etapa recomeça com ele) ou uma pergunta, respondida
 * sem parar o trabalho.
 */
import {
  chaveDaEtapa,
  emailsDoPedido,
  type Evento,
  formatarQuando,
  type Intencao,
  intencaoDaMensagem,
  mensagemDoEvento,
  motorEfetivo,
  PORTA_DE_ENTRADA,
  rodadaAberta,
  type Roteiro,
  roteiroSimples,
} from "@hubagentes/nucleo";
import { ArrowUp, CalendarClock, CircleX, Info, Play, StickyNote } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { catalogo } from "../dados/catalogo";
import { type BlocoExecucao as Bloco, montarConversa } from "../estado/atividade";
import { pedidoDeMudarPlano } from "../estado/campo";
import { type ModoEnvio, useLoja } from "../estado/loja";
import { aprovacoesPendentes, entradaPendente, etapasAtuais } from "../estado/rodar";
import type { TarefaHud, VidaTarefa } from "../estado/tipos";
import { usePainel } from "../estado/painel";
import { conversar, iaFazSozinha, mandarRecado, pararConversa, useMotores } from "../motores/conexoes";
import { conversaPorChat } from "../motores/provedores";
import { type Anexo, materialCom, referenciasDosAnexos } from "../arquivos/ler";
import { BotaoAnexar, ListaAnexos, useAnexos } from "./Anexos";
import { BlocoExecucao } from "./BlocoExecucao";
import { IntencaoDoCampo, PerguntaNaConversa, RespostaChegando, RespostaNaConversa } from "./Conversa";
import { RoteiroProposto, useRoteiro } from "./RoteiroProposto";
import { sugerirReceita } from "./PedidoRapido";
import { EnvioProposto } from "./SaidaFinal";
import { PlanoParaConfirmar } from "./PlanoParaConfirmar";
import { cx } from "./util";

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
  lado: "ia" | "voce" | "hub";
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
  /** Etapa 46: a resposta da conversa chegando nesta tarefa. */
  const respondendoAgora = useMotores((s) => s.respostas[tarefa.id]);
  const entrada = entradaPendente(vida, tarefa);
  const aprovacoes = aprovacoesPendentes(vida);
  const itens = useMemo(() => montarConversa(vida, tarefa), [vida, tarefa]);
  const blocos = useMemo(() => itens.flatMap((i) => (i.tipo === "execucao" ? [i.bloco] : [])), [itens]);
  const aberto = blocos.find((b) => b.aberta);
  // Etapa 27: o campo de baixo só vira "cole a resposta" na etapa que ninguém faz sozinho (sem IA,
  // parte no modo manual) ou que a pessoa pediu para fazer à mão. As outras a IA faz.
  const iaFaz = (e: (typeof etapas)[number]) => {
    if (trabalhosDaIa[chaveDaEtapa(tarefa.id, e.no_id)] || aberto?.iniciadaPor) return true;
    const no = vida.execucao?.planta.fluxo.nos.find((n) => n.id === e.no_id);
    const parte = no?.tipo === "parte" ? no : undefined;
    return iaFazSozinha({ modo: modoIa, conexoes: conexoesIa }, parte, motorEfetivo(parte, caderno));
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
  }, [vida.eventos.length, !!respondendoAgora]);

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
    return no && no.data.tipo !== "parte" ? no.data.rotulo : "aprovação";
  };
  // Etapa 22: a revisão que não liberou espera uma resposta (o que falta), não um "ajuste".
  const respondendoRevisao = !!ajusteValido && vida.execucao?.planta.fluxo.nos.find((n) => n.id === ajusteValido)?.tipo === "parte";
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

  // Etapa 46 (D106): com o hub, o campo conversa e, durante a execução, manda recados para a IA.
  const conversa = modoIa === "hub";
  const primeiraEntrada = tarefa.nos.find((n) => n.data.tipo === "entrada");
  const rotuloDaEntrada = primeiraEntrada?.data.tipo === "entrada" ? primeiraEntrada.data.rotulo : "material";
  const composer: { modo: ModoEnvio | "comecar" | "recado"; rotulo: string; marcador: string; botao: string; noId?: string } = entrada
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
            rotulo: `Entrega de: ${etapa.parte.titulo}`,
            marcador: `Cole aqui o que a IA respondeu para "${etapa.parte.titulo}"`,
            botao: "Entregar",
            noId: etapa.no_id,
          }
        : !aberto && !anotando
          ? temConcluida
            ? {
                // Etapa 27: como num chat, a mensagem continua a conversa (a IA recebe o pedido
                // e o resultado anteriores).
                modo: "comecar",
                rotulo: "Continuar a conversa",
                marcador: "Peça o próximo passo ou um ajuste: a IA recebe o pedido e o resultado anteriores",
                botao: "Enviar",
              }
            : {
                // Como num chat: o que você escreve ou anexa já começa a próxima execução.
                modo: "comecar",
                rotulo: `Novo pedido · ${rotuloDaEntrada}`,
                marcador: "Escreva o pedido ou anexe arquivos (\"mude o plano:\" refaz o plano)",
                botao: "Começar",
              }
          : aberto && conversa && !anotando
            ? {
                // Etapa 46: o recado vai para a IA na hora; a pergunta é respondida sem parar.
                modo: "recado",
                rotulo: "Recado para a IA · a etapa recomeça já com ele",
                marcador: "Mande um recado (\"use só os urgentes\") ou pergunte algo: a pergunta é respondida sem parar o trabalho",
                botao: "Mandar recado",
              }
            : {
              modo: "nota",
              rotulo: aberto ? "Execução em andamento · nota no registro" : "Nota no registro",
              marcador: "Escreva uma nota (fica no registro e não vai para nenhuma IA)",
              botao: "Anotar",
            };
  const material = materialCom(texto, anexos.anexos);

  // D37: um pedido novo numa tarefa de uma parte só passa pelo roteiro ("Entendi assim").
  const roteiro = useRoteiro();
  const partesDoFluxo = tarefa.nos.flatMap((n) => (n.data.tipo === "parte" ? [n.data] : []));
  const parteUnica = partesDoFluxo.length === 1 ? partesDoFluxo[0] : undefined;
  const motorUnico = motorEfetivo(parteUnica, caderno);
  const iaDoUnico = !!motorUnico && !!conexoesIa[motorUnico.provedor] && conversaPorChat(motorUnico.provedor);
  const nomesDosAnexos = anexos.anexos.map((a) => a.nome);

  // Etapa 29: "mude o plano: …" refaz o plano da tarefa; no modo Assistido, o pedido mostra antes
  // o que cada parte faz.
  const [mudandoPlano, setMudandoPlano] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const pedindo = composer.modo === "comecar";
  // Etapa 46 (D106): com o hub, a mensagem pode ser conversa (a IA responde, sem trabalho) ou
  // trabalho (durante a execução, o recado). O hub lê pelas palavras; o que a pessoa escolher manda.
  const recadando = composer.modo === "recado";
  const [escolha, setEscolha] = useState<Intencao | undefined>();
  const leitura =
    (pedindo || recadando) && conversa && material.trim()
      ? intencaoDaMensagem(texto, { lugar: "tarefa", entregue: temConcluida, executando: recadando, anexos: anexos.anexos.length })
      : undefined;
  const respondendo = !!leitura && (escolha ?? leitura.intencao) === "conversa";
  const novoPlano = pedindo && !respondendo ? pedidoDeMudarPlano(texto) : undefined;
  // Quem monta o plano novo é a IA principal, como no pedido rápido (D38).
  const motorDoPlano = motorEfetivo(undefined, caderno);
  const iaDoPlano = !!motorDoPlano && !!conexoesIa[motorDoPlano.provedor] && conversaPorChat(motorDoPlano.provedor);
  const rotulo = respondendo
    ? recadando
      ? "Pergunta · a IA responde sem parar a execução"
      : "Conversa · a IA responde aqui, sem fazer trabalho"
    : novoPlano
      ? "Mudar o plano · o hub propõe um plano novo e você confirma"
      : conversa && pedindo && temConcluida
        ? "Próximo passo · a IA recebe o pedido e o resultado anteriores"
        : composer.rotulo;
  const botao = respondendo ? "Enviar" : novoPlano ? "Ver o plano novo" : conversa && pedindo && temConcluida ? "Fazer" : composer.botao;
  const marcador =
    conversa && pedindo
      ? temConcluida
        ? "Pergunte, discuta a entrega ou peça o próximo passo: o hub separa a conversa do trabalho"
        : "Escreva o pedido, anexe arquivos ou só pergunte algo (\"mude o plano:\" refaz o plano)"
      : composer.marcador;

  function limparCampo() {
    setTexto("");
    anexos.limpar();
    setAjusteEm(null);
    setAMaoEm(null);
    setAnotando(false);
    setMudandoPlano(false);
    setConfirmando(false);
    setEscolha(undefined);
  }

  /** O plano novo: o tipo de trabalho pelo palpite das palavras, para o que a IA não dividir (D38). */
  const quemFazOPlano = (pedido: string) => ({ sugerido: sugerirReceita(pedido) });

  function cancelarRoteiro() {
    roteiro.fechar();
    setMudandoPlano(false);
  }

  /** Etapa 46: a mensagem vai para a IA como conversa (fica nesta tarefa, entre as execuções). */
  async function perguntar() {
    if (!material.trim() || anexos.lendo) return;
    try {
      await conversar({
        tarefa_id: tarefa.id,
        mensagem: texto.trim() || "Sobre os arquivos anexados.",
        material: anexos.anexos.length ? material : undefined,
        anexos: nomesDosAnexos,
        arquivos: anexos.anexos,
      });
      limparCampo();
    } catch (erro) {
      acoes().avisar(erro instanceof Error ? erro.message : String(erro), "erro");
    }
  }

  function soResponder() {
    cancelarRoteiro();
    setConfirmando(false);
    setEscolha("conversa");
    void perguntar();
  }

  // "Fazer como tarefa" numa resposta: o pedido entra no campo e segue o caminho de sempre
  // (o roteiro, o "Assistido"), já no render seguinte, com o texto novo.
  const [enviarJa, setEnviarJa] = useState(false);
  useEffect(() => {
    if (!enviarJa) return;
    setEnviarJa(false);
    enviar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enviarJa]);

  /** Etapa 48: com os arquivos da pergunta (o texto e o original guardado no hub). */
  function fazerComoTarefa(pedido: string, arquivos?: readonly Anexo[]) {
    setTexto(pedido);
    anexos.trocar(arquivos ?? []);
    setEscolha("tarefa");
    setEnviarJa(true);
  }

  /**
   * Etapa 46: o recado vai para a IA da etapa que roda (ela recomeça com ele) e para as próximas.
   * Etapa 48: sem etapa rodando no hub (a IA conectada por MCP, ou a etapa esperando), ele fica
   * anotado e a IA recebe ao pegar ou entregar a etapa.
   */
  async function recado() {
    if (!material.trim() || anexos.lendo) return;
    try {
      const r = await mandarRecado(tarefa.id, material);
      if (!r.recomecadas) acoes().avisar("Recado anotado: a IA recebe ao pegar ou entregar a etapa.");
      limparCampo();
    } catch (erro) {
      acoes().avisar(erro instanceof Error ? erro.message : String(erro), "erro");
    }
  }

  function enviar() {
    if (!material.trim() || anexos.lendo) return;
    if ((pedindo || recadando) && respondendo) {
      void perguntar();
      return;
    }
    if (composer.modo === "recado") {
      void recado();
      return;
    }
    if (roteiro.estado) return;
    if (pedindo && novoPlano) {
      setMudandoPlano(true);
      setConfirmando(false);
      roteiro.abrir(materialCom(novoPlano, anexos.anexos), nomesDosAnexos, quemFazOPlano(novoPlano), iaDoPlano);
      return;
    }
    if (pedindo && parteUnica) {
      roteiro.abrir(material, nomesDosAnexos, { escolhido: parteUnica.receita, fixo: true }, iaDoUnico);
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
    // D44: só enviar, sem nada novo a fazer: o hub propõe enviar o último resultado (não roda a
    // parte de novo, que poderia "entregar" uma mensagem no lugar do arquivo).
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
    if (!parteUnica) return;
    roteiro.fechar();
    if (acoes().agendarDoRoteiro({ receita: parteUnica.receita, roteiro: confirmado, material: texto })) limparCampo();
  }

  const corrigirRoteiro = (correcao: string) => refazerRoteiro(`Correção: ${correcao}`);
  /** Etapa 37: as respostas às perguntas do plano entram no pedido, como a correção. */
  const responderRoteiro = (linhas: string[]) => refazerRoteiro(linhas.join("\n"));

  function refazerRoteiro(acrescimo: string) {
    const novo = `${texto.trim()}\n\n${acrescimo}`;
    if (mudandoPlano) {
      setTexto(novo);
      const pedido = pedidoDeMudarPlano(novo) ?? novo;
      roteiro.abrir(materialCom(pedido, anexos.anexos), nomesDosAnexos, quemFazOPlano(pedido), iaDoPlano);
      return;
    }
    if (!parteUnica) return;
    setTexto(novo);
    roteiro.abrir(materialCom(novo, anexos.anexos), nomesDosAnexos, { escolhido: parteUnica.receita, fixo: true }, iaDoUnico);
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
      case "pergunta":
      case "resposta": {
        // Etapa 46: a conversa (sem execução): a pergunta e a resposta da IA.
        const m = mensagemDoEvento(ev);
        if (!m) return null;
        if (m.autor === "voce") return <PerguntaNaConversa m={m} />;
        const doEvento = vida.eventos.find((e) => e.id === ev.dados?.pergunta);
        const pergunta = doEvento ? mensagemDoEvento(doEvento) : undefined;
        return (
          <RespostaNaConversa
            m={m}
            aoFazerComoTarefa={pedindo && !roteiro.estado ? (sugerido) => fazerComoTarefa(sugerido ?? pergunta?.texto ?? m.texto, pergunta?.arquivos) : undefined}
          />
        );
      }
      case "perdida":
      case "pulada": {
        // Etapa 38 ("perguntar"): o horário perdido ainda espera a decisão: os dois botões.
        const pergunta = typeof ev.dados?.horario_perdido === "string" && ev.dados.horario_perdido === vida.horario_perdido && !rodadaAberta(vida);
        return (
          <>
            <LinhaSistema ev={ev} icone={<CalendarClock size={13} />} tom="aviso" />
            {pergunta && (
              <div className="linha-botoes horario-perdido">
                <button type="button" className="botao botao-primario botao-p" onClick={() => acoes().decidirHorarioPerdido(tarefa.id, true)}>
                  Rodar agora
                </button>
                <button type="button" className="botao botao-p" onClick={() => acoes().decidirHorarioPerdido(tarefa.id, false)}>
                  Esperar o próximo
                </button>
              </div>
            )}
          </>
        );
      }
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
              <p>{conversa ? "Escreva um pedido ou pergunte algo embaixo: as execuções e a conversa aparecem aqui." : "Escreva um pedido embaixo: cada execução aparece aqui."}</p>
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
          {respondendoAgora && <RespostaChegando r={respondendoAgora} aoParar={() => void pararConversa(tarefa.id)} />}
          <div ref={fim} />
        </div>

        <div className="compositor">
          {roteiro.estado && mudandoPlano && (
            <RoteiroProposto
              estado={roteiro.estado}
              receita={PORTA_DE_ENTRADA}
              temAnexos={anexos.anexos.length > 0}
              aoComecar={comecarComPlanoNovo}
              aoAgendar={agendarComPlanoNovo}
              aoCorrigir={corrigirRoteiro}
              aoResponder={responderRoteiro}
              aoCancelar={cancelarRoteiro}
              aoVerNoCanvas={verPlanoNovo}
              aoSoResponder={conversa ? soResponder : undefined}
            />
          )}
          {roteiro.estado && !mudandoPlano && parteUnica && (
            <RoteiroProposto
              estado={roteiro.estado}
              receita={parteUnica.receita}
              temAnexos={anexos.anexos.length > 0}
              aoComecar={comecarComRoteiro}
              aoAgendar={agendarComRoteiro}
              aoCorrigir={corrigirRoteiro}
              aoResponder={responderRoteiro}
              aoCancelar={roteiro.fechar}
              comecarSozinho={(tarefa.modo ?? "automatico") === "automatico"}
              aoSoResponder={conversa ? soResponder : undefined}
            />
          )}
          {confirmando && pedindo && !roteiro.estado && (
            <PlanoParaConfirmar tarefa={tarefa} aoComecar={comecarConfirmado} aoCancelar={() => setConfirmando(false)} />
          )}
          <div className={cx("compositor-caixa", `modo-${respondendo ? "conversa" : composer.modo}`, anexos.arrastando && "arrastando")} {...anexos.soltar}>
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
              {(composer.modo === "comecar" || composer.modo === "recado") && (
                <button type="button" className="link" onClick={() => setAnotando(true)}>
                  ou anotar no registro
                </button>
              )}
              {composer.modo === "nota" && aberto && conversa && (
                <button type="button" className="link" onClick={() => setAnotando(false)}>
                  voltar ao recado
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
              placeholder={marcador}
              rows={composer.modo === "nota" ? 1 : composer.modo === "recado" ? 2 : 3}
              onChange={(e) => {
                setTexto(e.target.value);
                if (!e.target.value.trim()) setEscolha(undefined);
                if (roteiro.estado) cancelarRoteiro();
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
                {leitura && <IntencaoDoCampo lida={leitura.intencao} escolhida={escolha} aoEscolher={setEscolha} fazer={recadando ? "Recado" : temConcluida ? "Fazer" : "Fazer como tarefa"} />}
                {!aberto && composer.modo === "comecar" && !material.trim() && (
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
