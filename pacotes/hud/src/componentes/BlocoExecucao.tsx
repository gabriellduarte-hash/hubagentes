/**
 * Uma execução na conversa, como um turno de chat de IA: em cima, o carregamento (estado,
 * "2 de 6 etapas", barra por etapa, cronômetro e a frase do que está acontecendo, com o
 * brilho de "pensando"); embaixo, a atividade, uma linha por etapa. Só a etapa da vez vem
 * aberta (v5, D33). D53: como num chat de IA, cada etapa mostra o que a IA faz numa linha
 * (não a instrução que ele recebeu) e, enquanto trabalha, o rastro ao vivo: as ações, o que faz
 * agora ("Pesquisando na web…", "Escrevendo") e o texto chegando.
 */
import { campoVazio, cartaoDoUso, cartoesDaEtapa, chaveDaEtapa, daTarefa, emailsDoPedido, type Etapa, markdownParaHtml, MODOS_DA_TAREFA, motorEfetivo, politicaDe, type RegistroDaEtapa, Roteiro, simultaneasDo } from "@hubagentes/nucleo";
import {
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleDashed,
  CircleX,
  FileOutput,
  FileText,
  Inbox,
  LoaderCircle,
  Paperclip,
  ShieldCheck,
  ShieldEllipsis,
  Square,
  UserCheck,
  TriangleAlert,
  Maximize2,
  MessageSquare,
  Reply,
  Send,
  Undo2,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { nomeDoTrabalho } from "../dados/catalogo";
import { armazenamento } from "../estado/armazenamento";
import { type Atividade, type BlocoExecucao as Bloco, duracao, resumoDaEtapa, type StatusAtividade } from "../estado/atividade";
import { useLoja } from "../estado/loja";
import type { TarefaHud } from "../estado/tipos";
import { fazendoAgora, fraseViva, iaFazSozinha, type PedidoPermissao, type Trabalho, useMotores } from "../motores/conexoes";
import { ListaDeCartoes, resumoDosCartoes } from "./CartoesDeOperacao";
import { nomeCurto, PROVEDORES, rotuloDoMotor } from "../motores/provedores";
import { IconeDaReceita } from "./IconeDaReceita";
import { copiaDaNota, NotaDaCopia } from "./NotaDaCopia";
import { PreviaInstrucoes } from "./PreviaInstrucoes";
import { TerminalDaExecucao } from "./TerminalDaExecucao";
import { type DadosSaida, SaidaFinal } from "./SaidaFinal";
import { abrirArquivoSalvo, useVisualizador } from "../visualizador/Visualizador";
import { BotaoCopiar, TextoLongo } from "./Textos";
import { corDaReceita, cx } from "./util";
import { ehRecado } from "../estado/terminal";


/** Etapa 45: como a pessoa prefere ver as execuções (o navegador lembra). */
const VISTA = "hubagentes:vista-da-execucao";
type Vista = "terminal" | "etapas";
const vistaLembrada = (): Vista => (armazenamento.ler(VISTA) === "etapas" ? "etapas" : "terminal");

/** Sem execução aberta: nada a mostrar (o mesmo objeto, para o seletor não mudar à toa). */
const SEM_NADA = {} as Record<string, never>;

const doisDigitos = (n: number) => String(n).padStart(2, "0");
const horaCurta = (iso: string) => {
  const d = new Date(iso);
  return `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
};

/** Relógio que anda sozinho (só enquanto `ativo`), para o cronômetro da execução aberta. */
function useAgora(ativo: boolean, intervalo = 1000): Date {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    if (!ativo) return;
    const id = setInterval(() => setAgora(new Date()), intervalo);
    return () => clearInterval(id);
  }, [ativo, intervalo]);
  return agora;
}

const ESTADO: Record<Bloco["estado"], { rotulo: string; icone: ReactNode }> = {
  coletando: { rotulo: "Esperando você", icone: <span className="sinal sinal-esperando" /> },
  aguardando_voce: { rotulo: "Esperando você", icone: <span className="sinal sinal-esperando" /> },
  em_andamento: { rotulo: "Executando", icone: <LoaderCircle size={14} className="girando" /> },
  concluida: { rotulo: "Concluída", icone: <Check size={14} /> },
  cancelada: { rotulo: "Cancelada", icone: <CircleX size={14} /> },
  erro: { rotulo: "Com problema", icone: <CircleX size={14} /> },
};

const ICONE_STATUS: Record<StatusAtividade, ReactNode> = {
  pendente: <CircleDashed size={14} />,
  trabalhando: <LoaderCircle size={14} className="girando" />,
  esperando_voce: <span className="sinal sinal-esperando" />,
  feito: <Check size={14} />,
  interrompido: <CircleX size={14} />,
};

const ROTULO_STATUS: Record<StatusAtividade, string> = {
  pendente: "na fila",
  trabalhando: "trabalhando",
  esperando_voce: "esperando você",
  feito: "feito",
  interrompido: "interrompido",
};

/** Título e linha de apoio de cada etapa, no jeito de um registro de IA. */
function textos(a: Atividade, pedido?: string): { titulo: ReactNode; apoio?: string | undefined } {
  switch (a.tipo) {
    case "entrada":
      if (a.status === "feito") return { titulo: "Material recebido", apoio: a.nome };
      if (a.status === "esperando_voce") return { titulo: "Esperando o material", apoio: a.nome };
      return { titulo: a.nome, apoio: "material de entrada" };
    case "parte": {
      // D53: o que a etapa é, numa linha (não a instrução inteira).
      const trabalho = nomeDoTrabalho(a.receita);
      const resumo = a.padrao ? undefined : resumoDaEtapa(a.tarefa, pedido);
      if (a.status === "pendente") return { titulo: a.nome, apoio: resumo ? `na fila · ${resumo}` : "na fila" };
      // Etapa 22: a revisão não liberou e espera a pessoa.
      if (a.status === "esperando_voce") return { titulo: a.nome, apoio: "não liberou · decida como seguir" };
      // Etapa 26: qual versão é esta, e o que quem escolhe escolheu.
      if (a.escolhida) return { titulo: a.nome, apoio: a.escolhida };
      if (a.versao) return { titulo: a.nome, apoio: [`versão ${a.versao.n} de ${a.versao.total}`, resumo].filter(Boolean).join(" · ") };
      return { titulo: a.nome, apoio: resumo ?? trabalho };
    }
    case "aprovacao":
      if (a.status === "esperando_voce") return { titulo: "Sua aprovação", apoio: a.nome };
      if (a.status === "feito") return { titulo: "Aprovado por você", apoio: a.nome };
      return { titulo: a.nome, apoio: a.ajuste ? `Ajuste pedido: ${a.ajuste}` : "aprovação" };
    case "saida":
      return a.status === "feito" ? { titulo: "Resultado pronto", apoio: a.nome } : { titulo: a.nome, apoio: "resultado" };
  }
}

function IconeDaAtividade({ a }: { a: Atividade }) {
  if (a.tipo === "parte") {
    return <IconeDaReceita receita={a.receita} tamanho={15} estado={a.status === "trabalhando" ? "trabalhando" : "parado"} />;
  }
  if (a.tipo === "entrada") return <Inbox size={15} />;
  if (a.tipo === "aprovacao") return <UserCheck size={15} />;
  return <FileOutput size={15} />;
}

function LinhaAtividade(props: { a: Atividade; ativa: boolean; agora: Date; pedido?: string; children?: ReactNode }) {
  const { a, ativa } = props;
  // Abre sozinha quando é a vez dela; depois, quem manda é o clique.
  const [escolha, setEscolha] = useState<boolean | undefined>();
  const aberta = escolha ?? ativa;
  const { titulo, apoio } = textos(a, props.pedido);
  const tempo = a.inicio && (a.fim || a.status === "trabalhando") ? duracao(a.inicio, a.fim ?? props.agora) : undefined;
  const temCorpo = !!props.children;
  // Etapa 33: com a linha fechada, o aviso de que a parte mudou arquivos (e dá para desfazer).
  const desfeitas = new Set(a.eventos.map((e) => e.dados?.desfeita).filter((x): x is string => typeof x === "string"));
  const aDesfazer = a.eventos.reduce((n, e) => {
    const c = e.tipo === "nota" ? copiaDaNota(e) : undefined;
    return c && !desfeitas.has(c.id) ? n + c.total : n;
  }, 0);
  return (
    <li className={cx("atividade", `atividade-${a.status}`, ativa && "atividade-ativa")} style={corDaReceita(a.receita)}>
      <button
        type="button"
        className="atividade-topo"
        aria-expanded={temCorpo ? aberta : undefined}
        disabled={!temCorpo}
        onClick={() => setEscolha(!aberta)}
      >
        <span className="atividade-icone">
          <IconeDaAtividade a={a} />
        </span>
        <span className="atividade-texto">
          <strong>{titulo}</strong>
          {apoio && <small>{apoio}</small>}
        </span>
        <span className="atividade-meta">
          {a.via && (
            <span className="via" title={[a.escolha && `A IA desta etapa: ${a.escolha}`, a.retomada && `A IA ${a.retomada}.`].filter(Boolean).join("\n") || undefined}>
              via {a.via}
              {a.escolha ? " · escolha do hub" : ""}
              {a.retomada ? " · continuou a conversa" : ""}
            </span>
          )}
          {a.tentativa > 1 && <span className="via">tentativa {a.tentativa}</span>}
          {aDesfazer > 0 && !aberta && (
            <span className="via" title="Abra para ver os arquivos e, se quiser, desfazer">
              {aDesfazer === 1 ? "1 arquivo mudou" : `${aDesfazer.toLocaleString("pt-BR")} arquivos mudaram`}
            </span>
          )}
          {tempo && <time>{tempo}</time>}
          <span className="atividade-status" title={ROTULO_STATUS[a.status]}>
            {ICONE_STATUS[a.status]}
          </span>
          {temCorpo && <ChevronDown size={14} className="seta" />}
        </span>
      </button>
      {aberta && temCorpo && <div className="atividade-corpo">{props.children}</div>}
    </li>
  );
}

/**
 * Etapa 22: a revisão não liberou nem depois das voltas automáticas. Em vez de a pessoa levar o
 * recado de uma parte para a outra, ela decide aqui, com um clique.
 */
function DecisaoDaRevisao(props: { pedido: Atividade["eventos"][number]; aoAprovar: () => void; aoResponder: () => void; aoParar: () => void }) {
  const d = props.pedido.dados ?? {};
  const de = typeof d.de === "string" ? d.de : "A revisão";
  const voltas = Number(d.voltas ?? 0);
  const envia = d.envia === true;
  const versao = typeof d.versao === "string" ? d.versao : undefined;
  return (
    <div className="revisao-decisao" role="group" aria-label="Decidir depois da revisão">
      <p>
        <strong>
          {de} não liberou {envia ? "o envio" : "o resultado"}
        </strong>
        {voltas > 0 ? `, mesmo depois de ${voltas} ${voltas === 1 ? "volta" : "voltas"} de ajuste automático` : ""}. O que falta:
      </p>
      {typeof d.conteudo === "string" && <TextoLongo texto={d.conteudo} linhas={6} markdown />}
      {versao && (
        <details>
          <summary>Ver a versão que pode sair agora</summary>
          <TextoLongo texto={versao} linhas={8} markdown />
        </details>
      )}
      <div className="acoes-balao">
        <button type="button" className="botao botao-primario" onClick={props.aoAprovar}>
          <Send size={14} /> {versao ? (envia ? "Enviar a versão possível" : "Seguir com a versão possível") : envia ? "Enviar como está" : "Seguir como está"}
        </button>
        <button type="button" className="botao" onClick={props.aoResponder}>
          <Reply size={14} /> Responder o que falta
        </button>
        <button type="button" className="botao botao-fantasma" onClick={props.aoParar}>
          {envia ? "Não enviar" : "Parar aqui"}
        </button>
      </div>
      <p className="dica">Responder: a sua resposta vai direto para quem fez o trabalho, e a revisão confere de novo.</p>
    </div>
  );
}

/** O roteiro que a pessoa confirmou (D37), recolhido em "Material recebido". */
function roteiroDaEntrada(bruto: unknown): ReactNode {
  const r = Roteiro.safeParse(bruto);
  if (!r.success) return null;
  return (
    <details className="atividade-pedido roteiro-confirmado">
      <summary>Roteiro confirmado</summary>
      <ol>
        {r.data.etapas.map((e, i) => (
          <li key={`${i}-${e.descricao}`}>
            {e.descricao}
            {e.para.length ? ` → ${e.para.join(", ")}` : ""}
          </li>
        ))}
      </ol>
      <p className="dica">Quando: {r.data.quando.descricao}</p>
    </details>
  );
}

/** O texto da IA chegando ao vivo (streaming), já formatado (D53, como num chat), sempre mostrando o fim. */
function AoVivo({ texto }: { texto: string }) {
  const caixa = useRef<HTMLDivElement>(null);
  const html = useMemo(() => markdownParaHtml(texto, { email: false }), [texto]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola a cada pedaço novo
  useEffect(() => {
    const c = caixa.current;
    if (c) c.scrollTop = c.scrollHeight;
  }, [texto]);
  return (
    <div className="ao-vivo ao-vivo-md" ref={caixa} aria-live="off">
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: o núcleo escapa tudo e só gera marcas conhecidas */}
      <div className="texto-corpo md" dangerouslySetInnerHTML={{ __html: html }} />
      <span className="cursor-vivo" aria-hidden="true" />
    </div>
  );
}

type Uso = Atividade["eventos"][number];

/** Etapa 16: a etapa fez algo (uma ferramenta deu certo) depois da última entrega dela. */
function jaFezAlgo(a: Atividade): boolean {
  const ultima = a.eventos.findLastIndex((e) => e.tipo === "entrega");
  return a.eventos.slice(ultima + 1).some((e) => e.tipo === "ferramenta" && e.dados?.ok === true);
}

const ROTULOS_DO_REGISTRO: [keyof RegistroDaEtapa, string][] = [
  ["mudou", "Mudou"],
  ["arquivos", "Arquivos"],
  ["testes", "Testes"],
  ["pendencias", "Pendências"],
];

/** Etapa 16: o registro que a IA deixou no fim da entrega (o hub tirou do resultado). */
function RegistroDaEntrega({ registro }: { registro: RegistroDaEtapa }) {
  const linhas = ROTULOS_DO_REGISTRO.filter(([k]) => !campoVazio(registro[k]));
  if (!linhas.length) return null;
  return (
    <dl className="registro-etapa" aria-label="Registro da etapa">
      {linhas.map(([k, rotulo]) => (
        <div key={k}>
          <dt>{rotulo}</dt>
          <dd>{registro[k]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Resumo quer salvar ~/relatorio.md": o pedido de permissão numa linha. */
function fraseDoPedido(pedido: PedidoPermissao): string {
  const verbo =
    pedido.verbo ??
    (pedido.ferramenta === "git" && pedido.acao === "escrever"
      ? "fazer um commit em"
      : pedido.ferramenta === "enviar_email"
        ? "enviar um e-mail para"
        : pedido.ferramenta === "github"
          ? "publicar no GitHub em"
          : pedido.acao === "executar"
            ? "rodar um comando em"
            : pedido.acao === "editar"
              ? "editar"
              : pedido.acao === "escrever"
                ? "salvar"
                : pedido.acao === "listar"
                  ? "ver a pasta"
                  : "abrir");
  return `${pedido.parte} quer ${verbo} ${pedido.caminho}`;
}

/**
 * D53: a IA trabalhando, como num chat de IA: as operações que já fez (as últimas à vista), o
 * que faz agora e o texto chegando ao vivo. Etapa 31: cada operação é um cartão; o de agora
 * (executando, esperando você) fica no fim da lista e vira o gravado quando termina.
 */
function RastroAoVivo({
  usos,
  trabalho,
  pedido,
  parte,
  acoesDoPedido,
  aoParar,
}: {
  usos: readonly Uso[];
  trabalho: Trabalho;
  pedido?: PedidoPermissao | undefined;
  parte: string;
  acoesDoPedido?: ReactNode;
  aoParar: () => void;
}) {
  const via = rotuloDoMotor(trabalho.provedor, trabalho.modelo);
  const cartoes = cartoesDaEtapa(usos, {
    fase: trabalho.fase ?? "pensando",
    ferramenta: trabalho.ferramenta,
    alvo: trabalho.alvo,
    frase: pedido ? fraseDoPedido(pedido) : fazendoAgora(trabalho),
    via,
    desde: pedido?.desde ?? new Date().toISOString(),
    pedido,
  });
  const antes = cartoes.slice(0, -4);
  const recentes = cartoes.slice(-4);
  const vivo = cartoes.at(-1)?.id === "vivo";
  const abrir = (caminho: string) => void abrirArquivoSalvo(caminho);
  return (
    <div className="rastro-vivo">
      {antes.length > 0 && (
        <details className="usos">
          <summary>{resumoDosCartoes(antes)} antes</summary>
          <ListaDeCartoes cartoes={antes} parte={parte} aoAbrirArquivo={abrir} />
        </details>
      )}
      {recentes.length > 0 && (
        <ListaDeCartoes
          cartoes={recentes}
          parte={parte}
          aoVivo
          aoAbrirArquivo={abrir}
          acoesDoVivo={
            pedido ? (
              acoesDoPedido
            ) : (
              <div className="acoes-balao">
                <button type="button" className="botao botao-p" onClick={aoParar}>
                  <Square size={11} /> Parar esta etapa
                </button>
              </div>
            )
          }
        />
      )}
      {!vivo && (
        <p className="rastro-vivo-agora" role="status">
          <LoaderCircle size={13} className="girando" />
          <span className="brilho-texto">{fazendoAgora(trabalho)}…</span>
          <small title={trabalho.escolha ? `A IA desta etapa: ${trabalho.escolha}` : undefined}>
            {via}
            {trabalho.escolha ? ` · ${trabalho.escolha}` : ""}
            {trabalho.sessao?.retomada ? " · continuando a conversa de antes" : ""}
          </small>
          <button type="button" className="link rastro-parar" onClick={aoParar} title="Interrompe só esta etapa. Ela fica parada, com Tentar de novo.">
            Parar
          </button>
        </p>
      )}
      {trabalho.parcial?.trim() && <AoVivo texto={trabalho.parcial} />}
    </div>
  );
}

/**
 * Passa o resultado adiante: escolhida a tarefa, a conversa dela abre com o resultado já
 * anexado no campo de baixo, pronto para "Começar".
 */
function MandarParaOutra({ bloco, tarefa, saidas }: { bloco: Bloco; tarefa: TarefaHud; saidas: readonly DadosSaida[] }) {
  const outras = useLoja(useShallow((s) => s.tarefas.filter((t) => t.id !== tarefa.id)));
  if (!outras.length) return null;
  function mandar(destino: string) {
    const acoes = useLoja.getState();
    acoes.deixarRascunho(destino, {
      texto: "",
      anexos: saidas.map((s) => ({
        nome: `${s.rotulo} (${tarefa.nome}, execução #${bloco.numero})`,
        texto: s.conteudo,
      })),
    });
    acoes.navegar({ pagina: "tarefa", id: destino, aba: "conversa" });
  }
  return (
    <label className="mandar-para">
      <span>Mandar para</span>
      <select value="" onChange={(e) => e.target.value && mandar(e.target.value)} aria-label="Mandar o resultado para outra tarefa">
        <option value="">outra tarefa…</option>
        {outras.map((t) => (
          <option key={t.id} value={t.id}>
            {t.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

export function BlocoExecucao(props: {
  bloco: Bloco;
  tarefa: TarefaHud;
  expandido: boolean;
  aoAlternar: () => void;
  /** As etapas em andamento (D38: mais de uma com ramos em paralelo). */
  etapas: readonly Etapa[];
  aprovacoes: readonly string[];
  aoPedirAjuste: (noId: string) => void;
  /** Etapa 27: a pessoa quer responder esta etapa à mão (o campo de baixo vira a entrega dela). */
  aoFazerAMao: (noId: string) => void;
}) {
  const { bloco, tarefa } = props;
  const acoes = useLoja.getState;
  const agora = useAgora(bloco.aberta);
  const [verInstrucoes, setVerInstrucoes] = useState(false);
  // Etapa 45: Terminal (como no CLI) ou Etapas (a lista de antes).
  const [vista, setVista] = useState<Vista>(vistaLembrada);
  const escolherVista = (v: Vista) => {
    setVista(v);
    armazenamento.gravar(VISTA, v);
  };
  // D38: com ramos em paralelo, cada etapa tem o seu trabalho, a sua falha e o seu pedido.
  const trabalhos = useMotores((s) => (bloco.aberta ? s.trabalhos : SEM_NADA));
  const falhas = useMotores((s) => (bloco.aberta ? s.falhas : SEM_NADA));
  const pedidos = useMotores((s) => (bloco.aberta ? s.pedidos : SEM_NADA));
  const trabalho = daTarefa(trabalhos, tarefa.id)[0];
  const falha = daTarefa(falhas, tarefa.id)[0];
  const conexoes = useMotores((s) => s.conexoes);
  const modo = useMotores((s) => s.modo);
  const algumaIa = Object.keys(conexoes).length > 0;
  const caderno = useLoja((s) => s.caderno);
  // A parte da atividade (no plano da execução aberta; senão, no fluxo da tarefa): a IA dela.
  const nosDaExecucao = useLoja((s) => (bloco.aberta ? s.vidas[tarefa.id]?.execucao?.planta.fluxo.nos : undefined));
  const parteDe = (a: Atividade) => {
    if (a.tipo !== "parte") return undefined;
    const no = nosDaExecucao?.find((n) => n.id === a.noId);
    if (no?.tipo === "parte") return no;
    const doFluxo = tarefa.nos.find((n) => n.id === a.noId)?.data;
    return doFluxo?.tipo === "parte" ? doFluxo : undefined;
  };
  const estado = ESTADO[bloco.estado];
  // A frase do momento sabe dos motores: quem está trabalhando em qual, e quem parou.
  const frase = fraseViva(bloco, trabalho, falha, daTarefa(trabalhos, tarefa.id));
  const gatilho = bloco.abertura?.replace(/^Execução #\d+,\s*/, "").replace(/\.$/, "");
  const tempo = bloco.aberta ? duracao(bloco.inicio, agora) : bloco.fim ? duracao(bloco.inicio, bloco.fim) : undefined;
  const saidas = (bloco.concluida?.dados?.saidas ?? []) as DadosSaida[];
  // Os endereços que a pessoa escreveu no pedido (D36): o "Enviar por e-mail" já vem com eles e
  // avisa se o destino digitado for outro.
  const pedidoDaExecucao = bloco.atividades
    .filter((a) => a.tipo === "entrada")
    .flatMap((a) => a.eventos.filter((e) => e.tipo === "entrada").map((e) => e.texto))
    .join("\n\n");
  const emailsDaExecucao = emailsDoPedido(pedidoDaExecucao);
  // D44: o que já foi enviado deste resultado: pelo "Enviar agora" (nota do hub) ou pela IA
  // com a ferramenta (a parte que envia, no trabalho dividido). Assim o resultado não oferece enviar de novo.
  const eventosDaTarefa = useLoja((s) => s.vidas[tarefa.id]?.eventos);
  const enviadosPeloHub = (eventosDaTarefa ?? []).flatMap((e) => {
    const envio = e.tipo === "nota" ? (e.dados?.envio as { execucao_id?: string; no_id?: string; para?: string } | undefined) : undefined;
    return envio?.execucao_id === bloco.id ? [{ no_id: envio.no_id ?? "", para: envio.para ?? "" }] : [];
  });
  const enviadosPelaIa = bloco.atividades.flatMap((a) =>
    a.eventos
      .filter((e) => e.tipo === "ferramenta" && e.dados?.ferramenta === "enviar_email" && e.dados?.ok === true)
      .map(() => ({ para: "", quem: a.tipo === "parte" ? a.nome : undefined })),
  );
  const enviadosDe = (noId: string) => [...enviadosPeloHub.filter((e) => e.no_id === noId), ...enviadosPelaIa];
  const salvos = (bloco.concluida?.dados?.arquivos ?? []) as string[];
  // D53: os arquivos que as IAs salvaram (salvar_arquivo), para abrir no visualizador.
  const arquivosSalvos = [
    ...new Set(
      bloco.atividades.flatMap((a) =>
        a.eventos.filter((e) => e.tipo === "ferramenta" && e.dados?.ok === true && typeof e.dados?.arquivo === "string").map((e) => String(e.dados!.arquivo)),
      ),
    ),
  ];

  // Etapa 15: as propostas que as IAs deixaram no projeto (a pessoa aceita na página dele).
  const usosNoProjeto = bloco.atividades.flatMap((a) => a.eventos.filter((e) => e.tipo === "ferramenta" && e.dados?.ferramenta === "atualizar_projeto" && e.dados?.ok === true));
  const projetoDoBloco = typeof usosNoProjeto[0]?.dados?.projeto === "string" ? String(usosNoProjeto[0].dados.projeto) : undefined;
  const propostasNoProjeto = usosNoProjeto.filter((e) => typeof e.dados?.arquivo !== "string").length;

  /** O alerta e os botões de um pedido de permissão (no cartão da operação ou sozinhos). */
  function acoesDoPedido(pedido: PedidoPermissao): ReactNode {
    const responder = (permitir: boolean, lembrar = false) => void useMotores.getState().responderPermissao(tarefa.id, pedido.id, permitir, lembrar);
    return (
      <>
        {pedido.alerta && (
          <p className="permissao-alerta">
            <TriangleAlert size={14} /> {pedido.alerta}
          </p>
        )}
        <div className="acoes-balao">
          <button type="button" className={pedido.rotulos ? "botao botao-p" : "botao botao-primario botao-p"} onClick={() => responder(true)}>
            {pedido.rotulos?.sim ?? "Permitir"}
          </button>
          {pedido.sempre !== undefined
            ? pedido.sempre && (
                <button type="button" className="botao botao-p" onClick={() => responder(true, true)}>
                  {pedido.sempre}
                </button>
              )
            : pedido.ferramenta !== "git" &&
              pedido.acao !== "executar" && (
                <button type="button" className="botao botao-p" onClick={() => responder(true, true)}>
                  Sempre nesta pasta
                </button>
              )}
          <button type="button" className={pedido.rotulos ? "botao botao-p" : "botao botao-perigo botao-p"} onClick={() => responder(false)}>
            {pedido.rotulos?.nao ?? "Negar"}
          </button>
        </div>
      </>
    );
  }

  /** Etapa 31: o "Parar" de uma etapa (só ela; a execução segue esperando o "Tentar de novo"). */
  const pararEtapa = (noId: string) =>
    void useMotores
      .getState()
      .interromper(tarefa.id, noId)
      .catch((e: unknown) => acoes().avisar(e instanceof Error ? e.message : String(e), "erro"));

  /** O que a IA da parte está fazendo nesta etapa, ou por que ninguém está (e o que fazer). */
  function avisoDoMotor(a: Atividade): ReactNode {
    if (a.tipo !== "parte") return null;
    const chaveEtapa = chaveDaEtapa(tarefa.id, a.noId);
    const pedido = pedidos[chaveEtapa];
    const falha = falhas[chaveEtapa];
    const trabalho = trabalhos[chaveEtapa];
    const parte = parteDe(a);
    const motor = motorEfetivo(parte, caderno);
    const irParaIa = () => acoes().navegar({ pagina: "motores" });
    if (pedido) {
      // Etapa 31: com a etapa rodando, o pedido é o cartão da operação, no rastro (no lugar).
      if (trabalhos[chaveEtapa] && a.status === "trabalhando") return null;
      return (
        <div className="permissao" role="alert">
          <strong>
            <ShieldEllipsis size={15} /> {fraseDoPedido(pedido)}
          </strong>
          {pedido.detalhe && <pre className="permissao-detalhe">{pedido.detalhe}</pre>}
          <small className="dica">{pedido.motivo}</small>
          {acoesDoPedido(pedido)}
        </div>
      );
    }
    if (falha?.alternativa) {
      // Etapa 27: a única IA que pode fazer a etapa muda os dados de lugar ou o custo. Um clique.
      const outra = falha.alternativa;
      const nomeOutra = nomeCurto(outra.provedor);
      const fazer = () =>
        void useMotores
          .getState()
          .trocarIa(tarefa.id, a.noId, outra.provedor)
          .catch((e: unknown) => acoes().avisar(e instanceof Error ? e.message : String(e), "erro"));
      return (
        <div className="permissao" role="alert">
          <strong>
            <ShieldEllipsis size={15} /> Posso fazer esta etapa com {nomeOutra}?
          </strong>
          <p>{falha.mensagem}</p>
          <small className="dica">
            {nomeOutra} combina com esta etapa: {outra.motivo}.{" "}
            {outra.permissao === "modo"
              ? `No modo ${MODOS_DA_TAREFA[tarefa.modo ?? "automatico"].nome} desta tarefa, o hub não troca de IA sem você (dá para mudar em Partes e IAs). Vale para esta execução.`
              : "Vale para esta execução; as próximas perguntam de novo."}
          </small>
          <div className="acoes-balao">
            <button type="button" className="botao botao-primario botao-p" onClick={fazer}>
              Fazer com {nomeOutra}
            </button>
            {/* A IA falhou de verdade (não é só "não está conectada"): dá para tentar com ela de novo. */}
            {outra.permissao === "modo" && falha.tipo !== "config" && (
              <button type="button" className="botao botao-p" onClick={() => useMotores.getState().tentarDeNovo(tarefa.id)}>
                Tentar com {nomeCurto(falha.provedor)} de novo
              </button>
            )}
            <button type="button" className="botao botao-p" onClick={irParaIa}>
              Conectar outra IA
            </button>
          </div>
        </div>
      );
    }
    if (falha) {
      const nome = nomeCurto(falha.provedor);
      return (
        <div className="motor-falha" role="alert">
          <strong>
            {nome} não fez esta etapa: {falha.mensagem}
          </strong>
          {falha.ajuda && (
            <p className="ia-ajuda">
              {falha.ajuda.texto}{" "}
              {falha.ajuda.link && (
                <a className="link" href={falha.ajuda.link} target="_blank" rel="noreferrer">
                  {falha.ajuda.rotulo ?? "Abrir"} <ArrowUpRight size={12} />
                </a>
              )}
            </p>
          )}
          <div className="acoes-balao">
            <button type="button" className="botao botao-primario botao-p" onClick={() => useMotores.getState().tentarDeNovo(tarefa.id)}>
              {/* Etapa 16: a etapa já fez algo antes de falhar? Ela recomeça com o checkpoint. */}
              {jaFezAlgo(a) ? "Retomar de onde parou" : "Tentar de novo"}
            </button>
            <button type="button" className="botao botao-p" onClick={irParaIa}>
              Trocar a IA
            </button>
          </div>
        </div>
      );
    }
    // D53: o trabalho em andamento aparece no rastro ao vivo (RastroAoVivo).
    if (trabalho) return null;
    if (bloco.iniciadaPor) {
      return (
        <p className="motor-aviso">Com {bloco.iniciadaPor} (MCP).</p>
      );
    }
    // D38: a IA está no limite de etapas ao mesmo tempo; esta espera a vez (começa sozinha).
    if (motor && conexoes[motor.provedor] && Object.values(trabalhos).some((t) => t.provedor === motor.provedor)) {
      const vagas = simultaneasDo(motor.provedor, politicaDe(caderno));
      return (
        <p className="motor-aviso">
          Na fila: {nomeCurto(motor.provedor)} faz {vagas === 1 ? "uma etapa por vez" : `${vagas} etapas por vez`}. Esta começa sozinha quando abrir a vez.
        </p>
      );
    }
    // Etapa 27: com o hub e alguma IA conectada, a etapa começa sozinha (se a da parte não
    // estiver conectada, o hub escolhe outra e a conversa diz).
    if (iaFazSozinha({ modo, conexoes }, parte, motor)) return null;
    if (motor && !conexoes[motor.provedor]) {
      return (
        <p className="motor-aviso motor-aviso-desligado">
          {nomeCurto(motor.provedor)} não está conectada.{" "}
          <button type="button" className="link" onClick={irParaIa}>
            Conectar
          </button>
        </p>
      );
    }
    if (!motor) {
      return (
        <p className="motor-aviso motor-aviso-desligado">
          Nenhuma IA conectada: conecte uma e o hub faz esta etapa sozinho.{" "}
          <button type="button" className="link" onClick={irParaIa}>
            Conectar uma IA
          </button>
        </p>
      );
    }
    return null;
  }

  /**
   * Etapa 27: quando a pessoa vê o "fazer à mão". Sem IA que faça a etapa, sempre; com IA, só se
   * a etapa parou (uma falha), e recolhido. Etapa de execução começada por MCP é da IA de fora.
   */
  function fazAMao(a: Atividade): boolean {
    if (bloco.iniciadaPor) return false;
    if (!iaFazSozinha({ modo, conexoes }, parteDe(a), motorEfetivo(parteDe(a), caderno))) return true;
    return !!falhas[chaveDaEtapa(tarefa.id, a.noId)];
  }

  function manual(etapaAqui: Etapa): ReactNode {
    return (
      <>
        <div className="acoes-balao">
          <BotaoCopiar texto={`${etapaAqui.instrucoes.texto}\n\n---\n\n${etapaAqui.pedido.texto}`} rotulo="Copiar instruções" />
          <button type="button" className="botao botao-fantasma botao-p" onClick={() => setVerInstrucoes(!verInstrucoes)}>
            {verInstrucoes ? "Esconder" : "Ver instruções"}
          </button>
          <button type="button" className="botao botao-fantasma botao-p" onClick={() => props.aoFazerAMao(etapaAqui.no_id)}>
            Responder à mão
          </button>
        </div>
        <p className="dica">Cole as instruções numa IA de chat e traga a resposta no campo de baixo.</p>
        {verInstrucoes && (
          <PreviaInstrucoes
            partes={[
              { titulo: `O trabalho: ${etapaAqui.parte.titulo}`, texto: etapaAqui.instrucoes },
              { titulo: "Pedido desta etapa", texto: etapaAqui.pedido },
            ]}
          />
        )}
      </>
    );
  }

  function corpo(a: Atividade): ReactNode {
    const etapaAqui = bloco.aberta ? props.etapas.find((e) => e.no_id === a.noId) : undefined;
    const ativaParte = !!etapaAqui;
    const trabalho = trabalhos[chaveDaEtapa(tarefa.id, a.noId)];
    switch (a.tipo) {
      case "entrada": {
        const entrada = a.eventos.findLast((e) => e.tipo === "entrada");
        if (entrada) {
          // Os arquivos anexados (D35): o original ficou guardado no hub para a IA usar.
          const anexos = Array.isArray(entrada.dados?.anexos) ? (entrada.dados.anexos as { nome?: unknown }[]).filter((x) => typeof x.nome === "string") : [];
          return (
            <>
              {anexos.length > 0 && (
                <ul className="anexos" aria-label="Arquivos anexados">
                  {anexos.map((x) => (
                    <li key={String(x.nome)} className="anexo anexo-fixo" title="O original está guardado no hub: a IA pode anexar num e-mail ou consultar">
                      <Paperclip size={12} />
                      <span>{String(x.nome)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <TextoLongo texto={entrada.texto} linhas={4} />
              {roteiroDaEntrada(entrada.dados?.roteiro)}
            </>
          );
        }
        return a.status === "esperando_voce" ? <p className="dica">Cole o material no campo lá embaixo e envie.</p> : null;
      }
      case "parte": {
        const entregas = a.eventos.filter((e) => e.tipo === "entrega");
        const usos = a.eventos.filter((e) => e.tipo === "ferramenta");
        // Etapa 27: o que o hub decidiu na etapa (a troca de IA, a retomada), na ordem.
        const notasDaEtapa = a.eventos.filter((e) => e.tipo === "nota");
        // Etapa 33: o que a parte mudou nas pastas (com o "Desfazer") vem depois da entrega.
        const daCopia = (e: (typeof notasDaEtapa)[number]) => !!copiaDaNota(e) || typeof e.dados?.desfeita === "string";
        const notasAntes = notasDaEtapa.filter((e) => !daCopia(e));
        const notasDaCopia = notasDaEtapa.filter(daCopia);
        const desfeitas = new Set(notasDaCopia.map((e) => e.dados?.desfeita).filter((x): x is string => typeof x === "string"));
        // Etapa 22: entregas, devoluções da revisão e decisões da pessoa, na ordem em que aconteceram.
        const historia = a.eventos.filter((e) => e.tipo === "entrega" || e.tipo === "ajuste" || e.tipo === "aprovado");
        const segurada = bloco.aberta && props.aprovacoes.includes(a.noId) ? a.eventos.findLast((e) => e.tipo === "aprovacao_pedida") : undefined;
        // D53: enquanto trabalha, o rastro ao vivo (como num chat de IA); depois, as ações recolhidas.
        // D38: com ramos em paralelo, cada etapa tem o trabalho dela.
        const daEtapa = trabalhos[chaveDaEtapa(tarefa.id, a.noId)];
        const aqui = daEtapa && a.status === "trabalhando" ? daEtapa : undefined;
        const pedidoAqui = aqui ? pedidos[chaveDaEtapa(tarefa.id, a.noId)] : undefined;
        if (!entregas.length && !usos.length && !ativaParte && !aqui && !notasDaEtapa.length) return null;
        return (
          <>
            {notasAntes.map((e) => (
              // Etapa 46: o recado da pessoa aparece como dela (não como uma decisão do hub).
              <p key={e.id} className={cx("revisao-volta nota-da-etapa", ehRecado(e) && "nota-recado")}>
                {ehRecado(e) ? <MessageSquare size={13} /> : <ArrowLeftRight size={13} />} {e.texto}
              </p>
            ))}
            {aqui ? (
              <RastroAoVivo
                usos={usos}
                trabalho={aqui}
                pedido={pedidoAqui}
                parte={a.nome}
                acoesDoPedido={pedidoAqui ? acoesDoPedido(pedidoAqui) : undefined}
                aoParar={() => pararEtapa(a.noId)}
              />
            ) : (
              usos.length > 0 && (
                <details className="usos">
                  <summary>{resumoDosCartoes(usos.map(cartaoDoUso))}</summary>
                  <ListaDeCartoes cartoes={usos.map(cartaoDoUso)} parte={a.nome} aoAbrirArquivo={(c) => void abrirArquivoSalvo(c)} />
                </details>
              )
            )}
            {historia.map((e) =>
              e.tipo === "ajuste" ? (
                <div key={e.id} className="revisao-volta">
                  <p>
                    <Reply size={13} /> {e.autor === "voce" ? `Você respondeu: ${e.texto}` : e.texto}
                    {e.autor === "voce" && Array.isArray(e.dados?.devolvido_para) && e.dados.devolvido_para.length
                      ? ` (foi para ${(e.dados.devolvido_para as string[]).join(", ")})`
                      : ""}
                  </p>
                  {typeof e.dados?.notas === "string" && (
                    <details>
                      <summary>O que a revisão apontou</summary>
                      <TextoLongo texto={e.dados.notas} linhas={6} markdown />
                    </details>
                  )}
                </div>
              ) : e.tipo === "aprovado" ? (
                <p key={e.id} className="revisao-volta">
                  <Check size={13} /> Você decidiu: {e.texto}
                </p>
              ) : (
              <div key={e.id} className="atividade-entrega">
                {typeof e.dados?.aviso === "string" && (
                  <p className="entrega-aviso" role="note">
                    <TriangleAlert size={14} /> {e.dados.aviso}
                  </p>
                )}
                <span className="entrega-topo">
                  <span className="rotulo-mono">
                    Entrega{Number(e.dados?.tentativa ?? 1) > 1 ? ` · tentativa ${String(e.dados?.tentativa)}` : ""} · {horaCurta(e.em)}
                  </span>
                  <button
                    type="button"
                    className="link"
                    onClick={() => useVisualizador.getState().abrir({ titulo: `Entrega de ${a.nome}`, conteudo: e.texto, origem: `${tarefa.nome} · execução #${bloco.numero}` })}
                  >
                    <Maximize2 size={12} /> Ver
                  </button>
                </span>
                <TextoLongo texto={e.texto} linhas={5} markdown />
                {e.dados?.registro ? <RegistroDaEntrega registro={e.dados.registro as RegistroDaEtapa} /> : null}
                {Array.isArray(e.dados?.conferido) && e.dados.conferido.length > 0 && (
                  // Etapa 39: o que o hub conferiu sozinho (o arquivo abre, os testes passaram).
                  <p className="entrega-conferido">
                    <ShieldCheck size={13} /> Conferido pelo hub: {(e.dados.conferido as string[]).join(" · ")}
                  </p>
                )}
              </div>
              ),
            )}
            {notasDaCopia.map((e) =>
              copiaDaNota(e) ? (
                <NotaDaCopia key={e.id} tarefaId={tarefa.id} evento={e} desfeita={desfeitas.has(copiaDaNota(e)!.id)} />
              ) : (
                <p key={e.id} className="revisao-volta nota-da-etapa">
                  <Undo2 size={13} /> {e.texto}
                </p>
              ),
            )}
            {segurada && <DecisaoDaRevisao pedido={segurada} aoAprovar={() => acoes().aprovar(tarefa.id, a.noId)} aoResponder={() => props.aoPedirAjuste(a.noId)} aoParar={() => acoes().pararNaRevisao(tarefa.id, a.noId)} />}
            {ativaParte && avisoDoMotor(a)}
            {etapaAqui && !trabalho && fazAMao(a) && (
              // Etapa 27: o modo manual só aparece de cara quando nenhuma IA pode fazer a etapa
              // (sem IA conectada, ou a parte no modo manual). Com IA, fica recolhido no "Fazer à mão".
              <div className="atividade-acoes">
                {iaFazSozinha({ modo, conexoes }, parteDe(a), motorEfetivo(parteDe(a), caderno)) ? (
                  <details className="a-mao">
                    <summary>Fazer à mão</summary>
                    {manual(etapaAqui)}
                  </details>
                ) : (
                  manual(etapaAqui)
                )}
              </div>
            )}
          </>
        );
      }
      case "aprovacao": {
        const pedido = a.eventos.findLast((e) => e.tipo === "aprovacao_pedida");
        const ajustes = a.eventos.filter((e) => e.tipo === "ajuste");
        const pendente = bloco.aberta && props.aprovacoes.includes(a.noId);
        if (!pedido && !ajustes.length) return null;
        return (
          <>
            {ajustes.map((e) => (
              <p key={e.id} className="atividade-ajuste">
                <span className="rotulo-mono">Ajuste pedido · {horaCurta(e.em)}</span> {e.texto}
              </p>
            ))}
            {pedido && a.status !== "pendente" && (
              <>
                {pedido.dados?.de ? <p className="dica">Entregue por {String(pedido.dados.de)}:</p> : null}
                {typeof pedido.dados?.conteudo === "string" && <TextoLongo texto={pedido.dados.conteudo} linhas={6} markdown />}
              </>
            )}
            {pendente && (
              <div className="acoes-balao">
                <button type="button" className="botao botao-primario" onClick={() => acoes().aprovar(tarefa.id, a.noId)}>
                  <Check size={14} /> Aprovar
                </button>
                <button type="button" className="botao" onClick={() => props.aoPedirAjuste(a.noId)}>
                  Pedir ajuste
                </button>
              </div>
            )}
          </>
        );
      }
      case "saida":
        return null;
    }
  }

  /**
   * Etapa 45: no terminal, o que pede a pessoa em cada etapa (o resto do desenho é do terminal):
   * as notas do hub, a cópia com o "Desfazer", a revisão que não liberou, a falha, o "fazer à mão"
   * e, nas outras etapas, o mesmo corpo das Etapas (o material, a aprovação).
   */
  function extrasNoTerminal(a: Atividade): ReactNode {
    if (a.tipo === "saida") return null;
    if (a.tipo !== "parte") return a.status === "feito" && a.tipo === "entrada" ? null : corpo(a);
    const etapaAqui = bloco.aberta ? props.etapas.find((e) => e.no_id === a.noId) : undefined;
    const notas = a.eventos.filter((e) => e.tipo === "nota");
    const daCopia = (e: (typeof notas)[number]) => !!copiaDaNota(e) || typeof e.dados?.desfeita === "string";
    const desfeitas = new Set(notas.map((e) => e.dados?.desfeita).filter((x): x is string => typeof x === "string"));
    const segurada = bloco.aberta && props.aprovacoes.includes(a.noId) ? a.eventos.findLast((e) => e.tipo === "aprovacao_pedida") : undefined;
    const ajustes = a.eventos.filter((e) => e.tipo === "ajuste" || e.tipo === "aprovado");
    return (
      <>
        {notas
          .filter((e) => !daCopia(e))
          // Etapa 46: os recados já aparecem entre as ações, na ordem.
          .filter((e) => !ehRecado(e))
          .map((e) => (
            <p key={e.id} className="term-nota">
              · {e.texto}
            </p>
          ))}
        {ajustes.map((e) => (
          <p key={e.id} className="term-nota">
            · {e.tipo === "aprovado" ? `Você decidiu: ${e.texto}` : e.autor === "voce" ? `Você respondeu: ${e.texto}` : e.texto}
          </p>
        ))}
        {notas.filter(daCopia).map((e) =>
          copiaDaNota(e) ? (
            <NotaDaCopia key={e.id} tarefaId={tarefa.id} evento={e} desfeita={desfeitas.has(copiaDaNota(e)!.id)} />
          ) : (
            <p key={e.id} className="term-nota">
              · {e.texto}
            </p>
          ),
        )}
        {segurada && <DecisaoDaRevisao pedido={segurada} aoAprovar={() => acoes().aprovar(tarefa.id, a.noId)} aoResponder={() => props.aoPedirAjuste(a.noId)} aoParar={() => acoes().pararNaRevisao(tarefa.id, a.noId)} />}
        {etapaAqui && avisoDoMotor(a)}
        {etapaAqui && !trabalhos[chaveDaEtapa(tarefa.id, a.noId)] && fazAMao(a) && (
          <div className="atividade-acoes">
            {iaFazSozinha({ modo, conexoes }, parteDe(a), motorEfetivo(parteDe(a), caderno)) ? (
              <details className="a-mao">
                <summary>Fazer à mão</summary>
                {manual(etapaAqui)}
              </details>
            ) : (
              manual(etapaAqui)
            )}
          </div>
        )}
      </>
    );
  }

  const trabalhoDe = useCallback((noId: string) => trabalhos[chaveDaEtapa(tarefa.id, noId)], [trabalhos, tarefa.id]);
  const pedidoDe = useCallback((noId: string) => pedidos[chaveDaEtapa(tarefa.id, noId)], [pedidos, tarefa.id]);
  const terminal = props.expandido && vista === "terminal" && (
    <TerminalDaExecucao
      bloco={bloco}
      agora={agora}
      pedido={pedidoDaExecucao}
      trabalhoDe={trabalhoDe}
      pedidoDe={pedidoDe}
      acoesDoPedido={acoesDoPedido}
      extrasDa={extrasNoTerminal}
      aoParar={pararEtapa}
      aoAbrirArquivo={(c) => void abrirArquivoSalvo(c)}
      vivo={(texto) => <AoVivo texto={texto} />}
    />
  );
  const trocaDeVista = props.expandido && (
    <div className="exec-vista">
      <div className="segmentado segmentado-p" role="group" aria-label="Como ver a execução">
        <button type="button" aria-pressed={vista === "terminal"} onClick={() => escolherVista("terminal")}>
          Terminal
        </button>
        <button type="button" aria-pressed={vista === "etapas"} onClick={() => escolherVista("etapas")}>
          Etapas
        </button>
      </div>
    </div>
  );

  // Etapa 37 (§4): terminada com resultado, a entrega vem primeiro e o caminho fica recolhido.
  const entregue = !bloco.aberta && saidas.length > 0;
  // O caminho só é montado com o bloco aberto (a conversa tem muitas execuções fechadas).
  const trilha = props.expandido && vista === "etapas" && (
    <ol className="exec-atividades">
      {bloco.atividades.map((a) => {
        const ativa =
          bloco.aberta &&
          (a.status === "esperando_voce" || (a.tipo === "parte" && props.etapas.some((e) => e.no_id === a.noId)));
        return (
          <LinhaAtividade key={a.noId} a={a} ativa={ativa} agora={agora} pedido={pedidoDaExecucao}>
            {corpo(a)}
          </LinhaAtividade>
        );
      })}
    </ol>
  );
  const problema = bloco.problema && (
    <div className="exec-problema">
      <p>
        <CircleX size={14} /> {bloco.problema.texto}
      </p>
      {Array.isArray(bloco.problema.dados?.problemas) && (
        <ul>
          {(bloco.problema.dados.problemas as string[]).map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
  const arquivos = arquivosSalvos.length > 0 && (
    <div className="exec-arquivos">
      <span className="rotulo-mono">Arquivos salvos</span>
      <ul>
        {arquivosSalvos.map((caminho) => (
          <li key={caminho}>
            <FileText size={13} />
            <span title={caminho}>{caminho.split(/[\\/]/).at(-1)}</span>
            <button type="button" className="link" onClick={() => void abrirArquivoSalvo(caminho)}>
              Ver
            </button>
            <a className="link" href={`/api/arquivo/bruto?caminho=${encodeURIComponent(caminho)}`} download>
              Baixar
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
  const noProjeto = projetoDoBloco && (
    <div className="exec-arquivos">
      <span className="rotulo-mono">No projeto</span>
      <p className="dica">
        {propostasNoProjeto
          ? `As IAs deixaram ${propostasNoProjeto === 1 ? "uma proposta" : `${propostasNoProjeto} propostas`} na pasta de conhecimento: aceite ou descarte na página do projeto.`
          : "As IAs atualizaram a pasta de conhecimento do projeto."}{" "}
        <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "projeto", id: projetoDoBloco })}>
          Abrir o projeto
        </button>
      </p>
    </div>
  );
  const resultado = saidas.length > 0 && (
    <div className="exec-resultado">
      <div className="exec-resultado-topo">
        <span className="rotulo-mono">Resultado</span>
        <MandarParaOutra bloco={bloco} tarefa={tarefa} saidas={saidas} />
      </div>
      {saidas.map((s) => (
        <SaidaFinal
          key={s.no_id}
          saida={s}
          salvos={salvos}
          tarefa={tarefa.nome}
          onde={{ tarefaId: tarefa.id, execucaoId: bloco.id }}
          emailsDoPedido={emailsDaExecucao}
          pedido={pedidoDaExecucao}
          enviados={enviadosDe(s.no_id)}
        />
      ))}
    </div>
  );

  return (
    <section className="exec" data-estado={bloco.estado} id={`exec-${bloco.id}`} aria-label={`Execução ${bloco.numero}`}>
      {/* O carregamento fica preso no topo enquanto a atividade rola por baixo. */}
      <div className="exec-cabeca">
        <button type="button" className="exec-topo" aria-expanded={props.expandido} onClick={props.aoAlternar}>
          <span className={cx("exec-estado", `exec-estado-${bloco.estado}`)}>
            {estado.icone}
            {estado.rotulo}
          </span>
          <strong>Execução #{bloco.numero}</strong>
          {gatilho && <span className="exec-gatilho">{gatilho}</span>}
          <span className="exec-meta">
            <span>
              {bloco.feitas} de {bloco.total} etapas
            </span>
            <time dateTime={bloco.inicio}>
              {horaCurta(bloco.inicio)}
              {tempo ? ` · ${tempo}` : ""}
            </time>
            <ChevronDown size={15} className="seta" />
          </span>
        </button>

        <div className="exec-barra" aria-hidden="true">
          {bloco.atividades.map((a) => (
            <span key={a.noId} className={`seg seg-${a.status}`} />
          ))}
        </div>

        {bloco.aberta && (
          <div className="exec-agora" role="status">
            <span className={cx("brilho-texto", frase.parada && "frase-parada")}>
            {frase.texto}
            {/[?!.]$/.test(frase.texto) ? "" : frase.parada ? "." : "…"}
          </span>
            <button type="button" className="botao botao-p" onClick={() => acoes().cancelarExecucao(tarefa.id)}>
              <Square size={11} /> Parar
            </button>
          </div>
        )}
      </div>

      {props.expandido &&
        (entregue ? (
          <>
            {problema}
            {resultado}
            {arquivos}
            {noProjeto}
            <details className="exec-caminho">
              <summary>
                Como foi feito · {bloco.total === 1 ? "1 etapa" : `${bloco.total} etapas`}
                {tempo ? ` · ${tempo}` : ""}
              </summary>
              {trocaDeVista}
              {terminal}
              {trilha}
            </details>
          </>
        ) : (
          <>
            {trocaDeVista}
            {terminal}
            {trilha}
            {problema}
            {arquivos}
            {noProjeto}
            {resultado}
          </>
        ))}
    </section>
  );
}
