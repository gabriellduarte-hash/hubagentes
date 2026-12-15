/**
 * Etapa 28 (wireframe v0.2, §2): o painel da direita da tarefa, com abas. Mostra o que a conversa
 * não mostra de uma vez: o andamento, o plano, quem faz com qual IA, as ferramentas, os arquivos, a
 * atividade recente e o que espera você. Decidir continua na conversa (o cartão de cada pedido
 * tem o alerta e o detalhe); daqui, "Ver e decidir" leva até ele. A troca de IA dá para permitir
 * aqui mesmo, porque o motivo cabe numa linha.
 */
import {
  aprovacoesDaTarefa,
  type Autonomia,
  autonomiaDe,
  NIVEIS_DE_AUTONOMIA,
  daTarefa,
  descreverAprovacao,
  type Evento,
  ferramentasDoCargo,
  formatarQuando,
  modoDoServico,
  modosDosServicos,
  motivoDeFora,
  politicaDe,
  type Provedor,
  servicoDaFerramenta,
} from "@hubagentes/nucleo";
import {
  Activity,
  ArrowLeftRight,
  Check,
  CircleX,
  FileText,
  Info,
  ListOrdered,
  LoaderCircle,
  Paperclip,
  ShieldCheck,
  ShieldEllipsis,
  ListChecks,
  Workflow,
  Wrench,
  X,
} from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { catalogo, nomeDoTrabalho } from "../dados/catalogo";
import { type Atividade, type BlocoExecucao as Bloco, duracao, montarConversa } from "../estado/atividade";
import { ordemDoFluxo, partesDaTarefa, pendenciasDaTarefa, servicosUsados } from "../estado/partesDaTarefa";
import { useLoja } from "../estado/loja";
import { useGatilhos } from "../estado/operacoes";
import { type AbaDoPainel, usePainel } from "../estado/painel";
import type { Aba, TarefaHud, VidaTarefa } from "../estado/tipos";
import { fraseViva, useMotores } from "../motores/conexoes";
import { nomeCurto } from "../motores/provedores";
import { abrirArquivoSalvo } from "../visualizador/Visualizador";
import { proximasFormatadas } from "./AgendaCampos";
import { IconeDaReceita } from "./IconeDaReceita";
import { PartesEIas } from "./PartesEIas";
import { ServicosEditor } from "./ServicosEditor";
import { Segmentado } from "./campos";
import { cx, nomeDoBloco } from "./util";

const VIDA_VAZIA: VidaTarefa = { eventos: [], rodadas: [] };

const ABAS: { aba: AbaDoPainel; rotulo: string; icone: typeof Info }[] = [
  { aba: "detalhes", rotulo: "Detalhes", icone: Info },
  { aba: "plano", rotulo: "Plano", icone: ListOrdered },
  { aba: "partes", rotulo: "Partes e IAs", icone: ListChecks },
  { aba: "ferramentas", rotulo: "Ferramentas e autonomia", icone: Wrench },
  { aba: "arquivos", rotulo: "Arquivos", icone: Paperclip },
  { aba: "atividade", rotulo: "Histórico", icone: Activity },
  { aba: "permissoes", rotulo: "Permissões", icone: ShieldCheck },
];

const ESTADO_CURTO: Record<Bloco["estado"], ReactNode> = {
  coletando: <span className="sinal sinal-esperando" />,
  aguardando_voce: <span className="sinal sinal-esperando" />,
  em_andamento: <LoaderCircle size={13} className="girando" />,
  concluida: <Check size={13} />,
  cancelada: <CircleX size={13} />,
  erro: <CircleX size={13} />,
};

const STATUS_DA_ETAPA: Record<Atividade["status"], string> = {
  pendente: "a fazer",
  trabalhando: "fazendo",
  esperando_voce: "espera você",
  feito: "feito",
  interrompido: "parou",
};

const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).at(-1) ?? caminho;

/** Leva a conversa até a execução (abre a aba Conversa se precisar). */
function focarNaConversa(tarefaId: string, aba: Aba, execucaoId: string) {
  if (aba !== "conversa") useLoja.getState().navegar({ pagina: "tarefa", id: tarefaId, aba: "conversa" });
  usePainel.getState().focar(execucaoId);
}

function Detalhes({ tarefa, aba, blocos }: { tarefa: TarefaHud; aba: Aba; blocos: readonly Bloco[] }) {
  const motorPrincipal = useLoja((s) => s.caderno.motor_padrao);
  const iaPrincipal = useMotores((s) => (motorPrincipal && s.conexoes[motorPrincipal.provedor] ? motorPrincipal : undefined));
  const conectado = useLoja((s) => s.conexao !== "local");
  // Etapa 27: com o hub, qualquer IA conectada faz as etapas (o hub escolhe por etapa).
  const outrasIas = useMotores(useShallow((s) => (s.modo === "hub" ? (Object.keys(s.conexoes) as Provedor[]) : [])));
  const automatica = useLoja((s) => politicaDe(s.caderno).escolha_ia === "automatica");
  const aberto = blocos.find((b) => b.aberta);
  const trabalho = useMotores((s) => daTarefa(s.trabalhos, tarefa.id)[0]);
  const falha = useMotores((s) => daTarefa(s.falhas, tarefa.id)[0]);
  const frase = aberto ? fraseViva(aberto, trabalho, falha) : undefined;
  const proximas = tarefa.ativa ? proximasFormatadas(tarefa.agendamento, 1, undefined, tarefa.fuso) : [];
  // Etapa 38 (D96): com gatilhos, a tarefa sem horário ainda começa sozinha.
  const gatilhos = useGatilhos(30_000).dados?.operacoes.filter((o) => o.tarefa_id === tarefa.id && o.ativa).length ?? 0;
  const recentes = [...blocos].reverse().slice(0, 8);
  const focar = (id: string) => focarNaConversa(tarefa.id, aba, id);
  return (
    <>
      {tarefa.descricao.trim() && <p className="painel-descricao">{tarefa.descricao}</p>}
      <h3 className="secao-titulo">Agora</h3>
      {aberto ? (
        <button type="button" className="agora-cartao" onClick={() => focar(aberto.id)}>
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
        {tarefa.agendamento.tipo === "manual" && gatilhos && tarefa.ativa
          ? `Quando ${gatilhos === 1 ? "o gatilho disparar" : `um dos ${gatilhos} gatilhos disparar`}.`
          : tarefa.agendamento.tipo === "manual"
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
                <button type="button" className={cx("historico-item", `exec-estado-${b.estado}`)} onClick={() => focar(b.id)}>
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
        {iaPrincipal ? (
          <p>
            <strong>O hub trabalha com {nomeCurto(iaPrincipal.provedor)}.</strong> As partes saem sozinhas
            {conectado ? ", mesmo com o painel fechado" : " enquanto o painel estiver aberto"}. Material e aprovações ficam
            com você.
            {automatica && outrasIas.length > 1 && " Quando outra IA conectada combina mais com uma etapa (código, imagens, material longo), ela faz essa etapa."}
          </p>
        ) : outrasIas.length ? (
          <p>
            <strong>Ainda não há uma IA principal.</strong> O hub faz cada etapa com a IA conectada que mais combina
            com ela ({outrasIas.map(nomeCurto).join(", ")}), e a conversa diz qual foi.{" "}
            <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "motores" })}>
              Escolher a IA principal
            </button>
          </p>
        ) : (
          <p>
            <strong>Nenhuma IA conectada.</strong> Conecte uma e o hub faz as partes sozinho.{" "}
            <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "motores" })}>
              Conectar uma IA grátis
            </button>
            {conectado ? (
              <>
                {" "}
                ou peça para a sua IA conectada por MCP: {`"rode a tarefa ${tarefa.nome} do HUD de Criação"`}.
              </>
            ) : (
              "."
            )}
          </p>
        )}
      </div>
    </>
  );
}

function Plano({ tarefa, blocos }: { tarefa: TarefaHud; blocos: readonly Bloco[] }) {
  const ordem = useMemo(() => ordemDoFluxo(tarefa), [tarefa]);
  // O estado de cada etapa: o da execução aberta; sem ela, o da última.
  const bloco = blocos.find((b) => b.aberta) ?? blocos.at(-1);
  const nome = (id: string) => nomeDoBloco(tarefa.nos.find((n) => n.id === id));
  if (!ordem.length) return <p className="dica">O fluxo está vazio. Abra a aba Fluxo para montar o trabalho.</p>;
  const sozinha = tarefa.agendamento.tipo !== "manual";
  return (
    <>
      {/* Etapa 38: o plano aprovado é o modelo das execuções que começam sozinhas. */}
      {tarefa.plano && (
        <div className="painel-plano-aprovado">
          <p className="dica">
            {sozinha ? "O plano que você aprovou. Cada execução pelo horário segue ele:" : "O plano que você aprovou:"}
          </p>
          <ol>
            {tarefa.plano.etapas.map((e, i) => (
              <li key={`${i}-${e.descricao}`}>{e.descricao}</li>
            ))}
          </ol>
          <p className="dica">Para mudar, escreva na conversa: "mude o plano: …".</p>
        </div>
      )}
      {bloco && (
        <p className="dica">
          Situação da execução #{bloco.numero}
          {bloco.aberta ? " (em aberto)" : ""}.
        </p>
      )}
      <ol className="painel-plano">
        {ordem.map(({ id, antes }, i) => {
          const no = tarefa.nos.find((n) => n.id === id)!;
          const atividade = bloco?.atividades.find((a) => a.noId === id);
          const receita = no.data.tipo === "parte" ? no.data.receita : undefined;
          const anterior = ordem[i - 1]?.id;
          const dependencias = antes.length > 1 || (antes.length === 1 && antes[0] !== anterior) ? antes : [];
          // A instrução só aparece quando o título é outro (sem título, o título já é o começo dela).
          const instrucao = no.data.tipo === "parte" ? (no.data.titulo?.trim() ? no.data.instrucoes.trim() : "") : no.data.tipo === "entrada" ? (no.data.descricao ?? "") : "";
          return (
            <li key={id} className={cx("painel-etapa", atividade && `etapa-${atividade.status}`)}>
              <span className="painel-etapa-numero">{i + 1}</span>
              <div>
                <span className="painel-etapa-topo">
                  {receita ? <IconeDaReceita receita={receita} tamanho={13} /> : null}
                  <strong>{nome(id)}</strong>
                  {receita && <small>{nomeDoTrabalho(receita)}</small>}
                  {no.data.tipo === "aprovacao" && <small>você aprova</small>}
                  {no.data.tipo === "entrada" && <small>material</small>}
                  {no.data.tipo === "saida" && <small>resultado</small>}
                </span>
                {instrucao ? (
                  <span className="painel-etapa-texto">{instrucao.length > 140 ? `${instrucao.slice(0, 140)}…` : instrucao}</span>
                ) : null}
                {dependencias.length > 0 && <small className="painel-etapa-depende">depois de {dependencias.map(nome).join(" e ")}</small>}
              </div>
              {atividade && <span className={cx("painel-etapa-status", `status-${atividade.status}`)}>{STATUS_DA_ETAPA[atividade.status]}</span>}
            </li>
          );
        })}
      </ol>
      <button type="button" className="botao botao-fantasma botao-p" onClick={() => useLoja.getState().navegar({ pagina: "tarefa", id: tarefa.id, aba: "fluxo" })}>
        <Workflow size={13} /> Editar o fluxo
      </button>
    </>
  );
}

/**
 * Etapa 30 (wireframe v0.2, §6 e §8): o que as partes desta tarefa podem usar de cada serviço, e
 * as ferramentas de cada uma. Vale o mais restrito entre as regras gerais e a tarefa; desligar uma
 * ferramenta só numa parte fica no editor de "Partes e IAs".
 */
function Ferramentas({ tarefa }: { tarefa: TarefaHud }) {
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes, historico: s.historico })));
  const partes = partesDaTarefa(tarefa, caderno, ia);
  const usados = servicosUsados(
    partes.map((m) => catalogo.get(m.receita)),
    caderno,
  );
  const modos = modosDosServicos({ caderno, tarefa });
  return (
    <>
      <div className="campo">
        <span className="rotulo">Autonomia desta tarefa</span>
        <Segmentado
          rotulo="Autonomia desta tarefa"
          opcoes={AUTONOMIAS}
          valor={autonomiaDe(tarefa, undefined)}
          aoMudar={(a) => useLoja.getState().mudarAutonomia(tarefa.id, a)}
          pequeno
        />
        <small className="dica">{NIVEIS_DE_AUTONOMIA[autonomiaDe(tarefa, undefined)].descricao}</small>
      </div>
      <p className="dica">O que as partes desta tarefa podem usar de cada serviço. Um nível nunca libera o que o de cima restringiu.</p>
      <ServicosEditor
        rotulo="Serviços desta tarefa"
        valores={tarefa.servicos}
        acima={(s) => modoDoServico(s, { caderno })}
        usados={usados}
        aoMudar={(s, modo) => useLoja.getState().mudarServicoDaTarefa(tarefa.id, s, modo)}
      />
      {partes.length > 0 && <h3 className="painel-subtitulo">Por parte</h3>}
      <ul className="painel-lista">
        {partes.map((m) => {
          const ferramentas = ferramentasDoCargo(catalogo.get(m.receita)?.ferramentas ?? []);
          return (
            <li key={m.no} className="painel-ferramentas">
              <strong>{m.titulo}</strong>
              {ferramentas.length ? (
                <ul className="painel-etiquetas">
                  {ferramentas.map((f) => {
                    const motivo = motivoDeFora(f.id, modos);
                    const servico = servicoDaFerramenta(f.id);
                    const manual = !motivo && servico && modos[servico].modo === "manual";
                    return (
                      <li key={f.id} className={cx(motivo && "etiqueta-fora", manual && "etiqueta-manual")} title={motivo ?? (manual ? `${f.descricao} (pergunta a cada uso)` : f.descricao)}>
                        {f.nome}
                        {manual && <small> · pergunta</small>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <small className="dica">Só texto: não usa ferramentas.</small>
              )}
            </li>
          );
        })}
      </ul>
      <p className="dica">
        O padrão geral e as pastas liberadas ficam em{" "}
        <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "ferramentas" })}>
          Ferramentas
        </button>
        .
      </p>
    </>
  );
}

interface ArquivoDaTarefa {
  caminho: string;
  tipo: "anexo" | "resultado" | "salvo";
  execucao?: number | undefined;
  em: string;
}

/** Os níveis que já valem (o autônomo chega com as operações). */
const AUTONOMIAS = (Object.keys(NIVEIS_DE_AUTONOMIA) as Autonomia[])
  .filter((a) => NIVEIS_DE_AUTONOMIA[a].disponivel)
  .map((valor) => ({ valor, rotulo: NIVEIS_DE_AUTONOMIA[valor].nome }));

/** Os arquivos da tarefa, os mais novos primeiro: anexados, salvos pelas IAs e os resultados. */
export function arquivosDaTarefa(vida: VidaTarefa): ArquivoDaTarefa[] {
  const numero = new Map(vida.rodadas.map((r) => [r.id, r.numero]));
  const vistos = new Set<string>();
  const lista: ArquivoDaTarefa[] = [];
  const incluir = (caminho: string, tipo: ArquivoDaTarefa["tipo"], ev: Evento) => {
    const chave = `${tipo}:${caminho}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    lista.push({ caminho, tipo, execucao: ev.execucao_id ? numero.get(ev.execucao_id) : undefined, em: ev.em });
  };
  for (const ev of [...vida.eventos].reverse()) {
    if (ev.tipo === "entrada" && Array.isArray(ev.dados?.anexos)) {
      for (const a of ev.dados.anexos as { nome?: unknown }[]) if (typeof a?.nome === "string") incluir(a.nome, "anexo", ev);
    }
    if (ev.tipo === "concluida" && Array.isArray(ev.dados?.arquivos)) {
      for (const c of ev.dados.arquivos) if (typeof c === "string") incluir(c, "resultado", ev);
    }
    if (ev.tipo === "ferramenta" && ev.dados?.ok === true && typeof ev.dados?.arquivo === "string") incluir(ev.dados.arquivo, "salvo", ev);
  }
  return lista;
}

function Arquivos({ vida }: { vida: VidaTarefa }) {
  const temHub = useLoja((s) => s.conexao !== "local");
  const arquivos = useMemo(() => arquivosDaTarefa(vida), [vida]);
  if (!arquivos.length) return <p className="dica">Nenhum arquivo ainda. Os anexos do pedido e o que as IAs salvarem aparecem aqui.</p>;
  const grupos: { tipo: ArquivoDaTarefa["tipo"]; titulo: string }[] = [
    { tipo: "resultado", titulo: "Resultados" },
    { tipo: "salvo", titulo: "Salvos pelas IAs" },
    { tipo: "anexo", titulo: "Anexados por você" },
  ];
  return (
    <>
      {grupos.map(({ tipo, titulo }) => {
        const doGrupo = arquivos.filter((a) => a.tipo === tipo);
        if (!doGrupo.length) return null;
        return (
          <section key={tipo}>
            <h3 className="secao-titulo">{titulo}</h3>
            <ul className="painel-arquivos">
              {doGrupo.map((a) => (
                <li key={a.caminho}>
                  {tipo === "anexo" ? <Paperclip size={13} /> : <FileText size={13} />}
                  <span title={a.caminho}>{nomeDoArquivo(a.caminho)}</span>
                  {a.execucao && <small>#{a.execucao}</small>}
                  {tipo !== "anexo" && temHub && (
                    <span className="painel-arquivo-acoes">
                      <button type="button" className="link" onClick={() => void abrirArquivoSalvo(a.caminho)}>
                        Ver
                      </button>
                      <a className="link" href={`/api/arquivo/bruto?caminho=${encodeURIComponent(a.caminho)}`} download>
                        Baixar
                      </a>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {arquivos.some((a) => a.tipo === "anexo") && (
        <p className="dica">O original de cada anexo fica guardado no hub: a IA pode consultar ou mandar num e-mail.</p>
      )}
    </>
  );
}

function AtividadeRecente({ tarefa, aba, vida }: { tarefa: TarefaHud; aba: Aba; vida: VidaTarefa }) {
  const recentes = vida.eventos.slice(-40).reverse();
  const numero = new Map(vida.rodadas.map((r) => [r.id, r.numero]));
  const agora = new Date();
  const autor = (ev: Evento) => (ev.autor === "voce" ? "Você" : ev.autor === "sistema" ? "Hub" : catalogo.has(ev.autor) ? `IA · ${nomeDoTrabalho(ev.autor)}` : "IA");
  if (!recentes.length) return <p className="dica">Nada ainda.</p>;
  return (
    <ol className="painel-atividade">
      {recentes.map((ev) => {
        // Uma linha de texto: sem as marcas do Markdown (negrito, código, títulos).
        const texto = ev.texto
          .replace(/\*\*|__|`/g, "")
          .replace(/^#+\s*/gm, "")
          .replace(/\s+/g, " ")
          .trim();
        const conteudo = (
          <>
            <span className="painel-atividade-topo">
              <strong>{autor(ev)}</strong>
              {ev.execucao_id && numero.get(ev.execucao_id) && <small>#{numero.get(ev.execucao_id)}</small>}
              <time>{formatarQuando(new Date(ev.em), agora)}</time>
            </span>
            <span>{texto.length > 160 ? `${texto.slice(0, 160)}…` : texto || ev.tipo}</span>
          </>
        );
        return (
          <li key={ev.id} className={cx(`ev-${ev.tipo}`)}>
            {ev.execucao_id ? (
              <button type="button" onClick={() => focarNaConversa(tarefa.id, aba, ev.execucao_id!)}>
                {conteudo}
              </button>
            ) : (
              <div>{conteudo}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Permissoes({ tarefa, aba, vida, blocos }: { tarefa: TarefaHud; aba: Aba; vida: VidaTarefa; blocos: readonly Bloco[] }) {
  const { pedidos, falhas } = useMotores(useShallow((s) => ({ pedidos: s.pedidos, falhas: s.falhas })));
  const p = pendenciasDaTarefa(tarefa, vida, pedidos, falhas);
  const aberto = blocos.find((b) => b.aberta);
  const aprovadas = aprovacoesDaTarefa(tarefa, vida);
  const rotulo = (noId: string) => {
    const no = tarefa.nos.find((n) => n.id === noId);
    return no && no.data.tipo !== "parte" ? no.data.rotulo : "Aprovação";
  };
  const ver = () => aberto && focarNaConversa(tarefa.id, aba, aberto.id);
  return (
    <>
      <h3 className="secao-titulo">Esperando você</h3>
      {p.total === 0 ? (
        <p className="dica">Nada agora.</p>
      ) : (
        <ul className="painel-lista painel-pendencias">
          {p.material && (
            <li>
              <Paperclip size={14} />
              <span>O material da execução: cole ou anexe no campo da conversa.</span>
              <button type="button" className="link" onClick={ver}>
                Ver
              </button>
            </li>
          )}
          {p.aprovacoes.map((id) => (
            <li key={id}>
              <ShieldEllipsis size={14} />
              <span>{rotulo(id)}: aprovar ou pedir ajuste.</span>
              <button type="button" className="link" onClick={ver}>
                Ver e decidir
              </button>
            </li>
          ))}
          {p.pedidos.map((pedido) => (
            <li key={pedido.id}>
              <ShieldEllipsis size={14} />
              <span>
                {pedido.parte} quer usar {pedido.ferramenta === "enviar_email" ? "o e-mail" : pedido.ferramenta.replace(/^mcp__/, "").replace(/__/g, " ")}:{" "}
                <code>{pedido.caminho}</code>
                {pedido.alerta && <small className="permissao-alerta"> {pedido.alerta}</small>}
              </span>
              <button type="button" className="link" onClick={ver}>
                Ver e decidir
              </button>
            </li>
          ))}
          {p.trocas.map((f) =>
            f.alternativa ? (
              <li key={`${f.noId}:${f.tentativa}`}>
                <ArrowLeftRight size={14} />
                <span>
                  {f.mensagem}
                  <span className="painel-pendencia-acoes">
                    <button type="button" className="botao botao-primario botao-p" onClick={() => void useMotores.getState().trocarIa(tarefa.id, f.noId, f.alternativa!.provedor)}>
                      Fazer com {nomeCurto(f.alternativa.provedor)}
                    </button>
                  </span>
                </span>
              </li>
            ) : null,
          )}
        </ul>
      )}

      <h3 className="secao-titulo">Já aprovado nesta tarefa</h3>
      {aprovadas.length ? (
        <ul className="painel-lista painel-aprovadas">
          {aprovadas.map((a, i) => (
            <li key={`${a.ferramenta}:${a.alvo}:${i}`}>
              <Check size={13} />
              <span>
                {descreverAprovacao(a).replace(/^./, (c) => c.toUpperCase())}
                <small> · {a.origem === "agendar" ? "ao agendar" : a.origem === "primeira_execucao" ? "aprendido numa execução" : "você permitiu"}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dica">Nada ainda. Numa tarefa agendada, o que você permitir numa execução sem erro segue sozinho nas próximas.</p>
      )}
      <p className="dica">
        Pastas, serviços e o que sempre pergunta:{" "}
        <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "ferramentas" })}>
          Ferramentas
        </button>
        .
      </p>
    </>
  );
}

export function PainelDaTarefa({ tarefa, aba }: { tarefa: TarefaHud; aba: Aba }) {
  const vida = useLoja((s) => s.vidas[tarefa.id]) ?? VIDA_VAZIA;
  const { abaDoPainel, mostrar, alternar } = usePainel(useShallow((s) => ({ abaDoPainel: s.aba, mostrar: s.mostrar, alternar: s.alternar })));
  const { pedidos, falhas } = useMotores(useShallow((s) => ({ pedidos: s.pedidos, falhas: s.falhas })));
  const pendentes = pendenciasDaTarefa(tarefa, vida, pedidos, falhas).total;
  const blocos = useMemo(
    () => montarConversa(vida, tarefa).flatMap((i) => (i.tipo === "execucao" ? [i.bloco] : [])),
    [vida, tarefa],
  );
  const atual = ABAS.find((a) => a.aba === abaDoPainel) ?? ABAS[0]!;
  return (
    <aside className="painel-tarefa" aria-label="Painel da tarefa">
      <div className="painel-abas" role="tablist" aria-label="Seções do painel">
        {ABAS.map(({ aba: a, rotulo, icone: Icone }) => (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={a === atual.aba}
            aria-label={rotulo}
            title={rotulo}
            className={cx("painel-aba", a === atual.aba && "ativa")}
            onClick={() => mostrar(a)}
          >
            <Icone size={15} strokeWidth={1.75} />
            {a === "permissoes" && pendentes > 0 && <span className="painel-aba-contador">{pendentes}</span>}
          </button>
        ))}
        <button type="button" className="painel-aba painel-fechar" aria-label="Fechar o painel" title="Fechar o painel" onClick={() => alternar(false)}>
          <X size={15} strokeWidth={1.75} />
        </button>
      </div>
      <div className="painel-corpo" role="tabpanel" aria-label={atual.rotulo}>
        <h2 className="painel-titulo">{atual.rotulo}</h2>
        {atual.aba === "detalhes" && <Detalhes tarefa={tarefa} aba={aba} blocos={blocos} />}
        {atual.aba === "plano" && <Plano tarefa={tarefa} blocos={blocos} />}
        {atual.aba === "partes" && <PartesEIas tarefa={tarefa} />}
        {atual.aba === "ferramentas" && <Ferramentas tarefa={tarefa} />}
        {atual.aba === "arquivos" && <Arquivos vida={vida} />}
        {atual.aba === "atividade" && <AtividadeRecente tarefa={tarefa} aba={aba} vida={vida} />}
        {atual.aba === "permissoes" && <Permissoes tarefa={tarefa} aba={aba} vida={vida} blocos={blocos} />}
      </div>
    </aside>
  );
}
