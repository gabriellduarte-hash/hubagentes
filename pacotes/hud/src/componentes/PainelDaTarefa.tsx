/**
 * Etapa 28 (wireframe v0.2, §2): o painel da direita da tarefa, com abas. Mostra o que a conversa
 * não mostra de uma vez: o andamento, o plano, quem faz com qual IA, as ferramentas, os arquivos, a
 * atividade recente e o que espera você. Decidir continua na conversa (o cartão de cada pedido
 * tem o alerta e o detalhe); daqui, "Ver e decidir" leva até ele. A troca de IA dá para permitir
 * aqui mesmo, porque o motivo cabe numa linha.
 */
import {
  aprovacoesDaTarefa,
  daTarefa,
  descreverAprovacao,
  type Evento,
  ferramentasDoCargo,
  formatarQuando,
  NIVEIS_DE_AUTONOMIA,
  politicaDe,
  type Provedor,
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
  Users,
  Workflow,
  Wrench,
  X,
} from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { catalogo } from "../dados/catalogo";
import { type Atividade, type BlocoExecucao as Bloco, duracao, montarConversa } from "../estado/atividade";
import { membrosDaTarefa, pendenciasDaTarefa } from "../estado/equipeDaTarefa";
import { useLoja } from "../estado/loja";
import { type AbaDoPainel, usePainel } from "../estado/painel";
import type { Aba, TarefaHud, VidaTarefa } from "../estado/tipos";
import { fraseViva, useMotores } from "../motores/conexoes";
import { nomeCurto } from "../motores/provedores";
import { abrirArquivoSalvo } from "../visualizador/Visualizador";
import { proximasFormatadas } from "./AgendaCampos";
import { Personagem } from "./Personagem";
import { cx } from "./util";

const VIDA_VAZIA: VidaTarefa = { eventos: [], rodadas: [] };

const ABAS: { aba: AbaDoPainel; rotulo: string; icone: typeof Info }[] = [
  { aba: "detalhes", rotulo: "Detalhes", icone: Info },
  { aba: "plano", rotulo: "Plano", icone: ListOrdered },
  { aba: "agentes", rotulo: "Agentes e IAs", icone: Users },
  { aba: "ferramentas", rotulo: "Ferramentas", icone: Wrench },
  { aba: "arquivos", rotulo: "Arquivos", icone: Paperclip },
  { aba: "atividade", rotulo: "Atividade", icone: Activity },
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

/** Os blocos do fluxo na ordem em que rodam (quem não depende de ninguém primeiro). */
export function ordemDoFluxo(tarefa: Pick<TarefaHud, "nos" | "ligacoes">): { id: string; antes: string[] }[] {
  const antes = new Map(tarefa.nos.map((n) => [n.id, [] as string[]]));
  for (const l of tarefa.ligacoes) antes.get(l.target)?.push(l.source);
  const pos = (id: string) => tarefa.nos.find((n) => n.id === id)?.position ?? { x: 0, y: 0 };
  const porPosicao = (a: string, b: string) => pos(a).y - pos(b).y || pos(a).x - pos(b).x;
  const feitos = new Set<string>();
  const ordem: { id: string; antes: string[] }[] = [];
  while (ordem.length < tarefa.nos.length) {
    const prontos = tarefa.nos
      .map((n) => n.id)
      .filter((id) => !feitos.has(id) && (antes.get(id) ?? []).every((a) => feitos.has(a) || !antes.has(a)))
      .sort(porPosicao);
    // Um ciclo (o validador já avisa): segue pela posição para não travar.
    const proximos = prontos.length ? prontos : tarefa.nos.map((n) => n.id).filter((id) => !feitos.has(id)).sort(porPosicao).slice(0, 1);
    for (const id of proximos) {
      feitos.add(id);
      ordem.push({ id, antes: antes.get(id) ?? [] });
    }
  }
  return ordem;
}

function Detalhes({ tarefa, aba, blocos }: { tarefa: TarefaHud; aba: Aba; blocos: readonly Bloco[] }) {
  const motorEquipe = useLoja((s) => s.caderno.motor_padrao);
  const iaDaEquipe = useMotores((s) => (motorEquipe && s.conexoes[motorEquipe.provedor] ? motorEquipe : undefined));
  const conectado = useLoja((s) => s.conexao !== "local");
  // Etapa 27: com o hub, qualquer IA conectada faz as etapas (o hub escolhe por etapa).
  const outrasIas = useMotores(useShallow((s) => (s.modo === "hub" ? (Object.keys(s.conexoes) as Provedor[]) : [])));
  const automatica = useLoja((s) => politicaDe(s.caderno).escolha_ia === "automatica");
  const aberto = blocos.find((b) => b.aberta);
  const trabalho = useMotores((s) => daTarefa(s.trabalhos, tarefa.id)[0]);
  const falha = useMotores((s) => daTarefa(s.falhas, tarefa.id)[0]);
  const frase = aberto ? fraseViva(aberto, trabalho, falha) : undefined;
  const proximas = tarefa.ativa ? proximasFormatadas(tarefa.agendamento, 1) : [];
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
    </>
  );
}

function Plano({ tarefa, blocos }: { tarefa: TarefaHud; blocos: readonly Bloco[] }) {
  const agentes = useLoja((s) => s.agentes);
  const ordem = useMemo(() => ordemDoFluxo(tarefa), [tarefa]);
  // O estado de cada etapa: o da execução aberta; sem ela, o da última.
  const bloco = blocos.find((b) => b.aberta) ?? blocos.at(-1);
  const nome = (id: string) => {
    const no = tarefa.nos.find((n) => n.id === id);
    if (!no) return id;
    if (no.data.tipo !== "agente") return no.data.rotulo;
    const agenteId = no.data.agente_id;
    return agentes.find((a) => a.id === agenteId)?.nome ?? "Agente";
  };
  if (!ordem.length) return <p className="dica">O fluxo está vazio. Abra a aba Fluxo para montar a equipe.</p>;
  return (
    <>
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
          const agente = no.data.tipo === "agente" ? agentes.find((a) => a.id === (no.data.tipo === "agente" ? no.data.agente_id : "")) : undefined;
          const anterior = ordem[i - 1]?.id;
          const dependencias = antes.length > 1 || (antes.length === 1 && antes[0] !== anterior) ? antes : [];
          const instrucao = no.data.tipo === "agente" ? no.data.tarefa.trim() : no.data.tipo === "entrada" ? (no.data.descricao ?? "") : "";
          return (
            <li key={id} className={cx("painel-etapa", atividade && `etapa-${atividade.status}`)}>
              <span className="painel-etapa-numero">{i + 1}</span>
              <div>
                <span className="painel-etapa-topo">
                  {agente ? <Personagem cargo={agente.arquetipo} tamanho={16} /> : null}
                  <strong>{nome(id)}</strong>
                  {agente && <small>{catalogo.get(agente.arquetipo)?.nome}</small>}
                  {no.data.tipo === "aprovacao" && <small>você aprova</small>}
                  {no.data.tipo === "entrada" && <small>material</small>}
                  {no.data.tipo === "saida" && <small>resultado</small>}
                </span>
                {instrucao ? (
                  <span className="painel-etapa-texto">{instrucao.length > 140 ? `${instrucao.slice(0, 140)}…` : instrucao}</span>
                ) : no.data.tipo === "agente" ? (
                  <span className="painel-etapa-texto">O trabalho de sempre do cargo.</span>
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

function AgentesEIas({ tarefa }: { tarefa: TarefaHud }) {
  const agentes = useLoja((s) => s.agentes);
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes })));
  const membros = membrosDaTarefa(tarefa, agentes, caderno, ia);
  const automatica = politicaDe(caderno).escolha_ia === "automatica";
  const abrirAgente = (id: string) => {
    useLoja.getState().navegar({ pagina: "equipe" });
    useLoja.getState().selecionar({ tipo: "agente", id });
  };
  if (!membros.length) return <p className="dica">Nenhum agente no fluxo ainda.</p>;
  return (
    <>
      <ul className="painel-lista">
        {membros.map((m) => (
          <li key={m.agente.id} className="painel-membro">
            <Personagem cargo={m.agente.arquetipo} tamanho={28} />
            <div>
              <strong>{m.agente.nome}</strong>
              <small>{catalogo.get(m.agente.arquetipo)?.nome}</small>
              <span className={cx("painel-ia", m.permissao && "painel-ia-permissao")}>
                {m.ia}
                {m.motivo && m.motivo !== "a IA da equipe" ? <small> · {m.motivo}</small> : null}
              </span>
              <small title={NIVEIS_DE_AUTONOMIA[m.autonomia].descricao}>Autonomia: {NIVEIS_DE_AUTONOMIA[m.autonomia].nome}</small>
            </div>
            <button type="button" className="link" onClick={() => abrirAgente(m.agente.id)}>
              Abrir
            </button>
          </li>
        ))}
      </ul>
      <p className="dica">
        {automatica
          ? "Escolha automática: cada etapa vai para a IA conectada que mais combina com ela. O hub decide ao começar a etapa, e a conversa diz qual foi."
          : "Só a IA da equipe: todas as etapas sem IA própria vão com ela."}{" "}
        <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: "motores" })}>
          Mudar em IA
        </button>
      </p>
    </>
  );
}

function Ferramentas({ tarefa }: { tarefa: TarefaHud }) {
  const agentes = useLoja((s) => s.agentes);
  const caderno = useLoja((s) => s.caderno);
  const ia = useMotores(useShallow((s) => ({ modo: s.modo, conexoes: s.conexoes })));
  const membros = membrosDaTarefa(tarefa, agentes, caderno, ia);
  if (!membros.length) return <p className="dica">Nenhum agente no fluxo ainda.</p>;
  return (
    <>
      <ul className="painel-lista">
        {membros.map((m) => {
          const ferramentas = ferramentasDoCargo(catalogo.get(m.agente.arquetipo)?.ferramentas ?? []);
          return (
            <li key={m.agente.id} className="painel-ferramentas">
              <strong>{m.agente.nome}</strong>
              {ferramentas.length ? (
                <ul className="painel-etiquetas">
                  {ferramentas.map((f) => (
                    <li key={f.id} title={f.descricao}>
                      {f.nome}
                    </li>
                  ))}
                </ul>
              ) : (
                <small className="dica">Só texto: não usa ferramentas.</small>
              )}
            </li>
          );
        })}
      </ul>
      <p className="dica">
        As ferramentas vêm do cargo. Quais pastas e serviços eles podem usar, e o que pergunta antes, fica em{" "}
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

/** Os arquivos da tarefa, os mais novos primeiro: anexados, salvos pela equipe e os resultados. */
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
  if (!arquivos.length) return <p className="dica">Nenhum arquivo ainda. Os anexos do pedido e o que a equipe salvar aparecem aqui.</p>;
  const grupos: { tipo: ArquivoDaTarefa["tipo"]; titulo: string }[] = [
    { tipo: "resultado", titulo: "Resultados" },
    { tipo: "salvo", titulo: "Salvos pela equipe" },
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
        <p className="dica">O original de cada anexo fica guardado no hub: o agente pode consultar ou mandar num e-mail.</p>
      )}
    </>
  );
}

function AtividadeRecente({ tarefa, aba, vida }: { tarefa: TarefaHud; aba: Aba; vida: VidaTarefa }) {
  const agentes = useLoja((s) => s.agentes);
  const recentes = vida.eventos.slice(-40).reverse();
  const numero = new Map(vida.rodadas.map((r) => [r.id, r.numero]));
  const agora = new Date();
  const autor = (ev: Evento) => (ev.autor === "voce" ? "Você" : ev.autor === "sistema" ? "Hub" : (agentes.find((a) => a.id === ev.autor)?.nome ?? ev.autor));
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
    return no && no.data.tipo !== "agente" ? no.data.rotulo : "Aprovação";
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
                {pedido.agente} quer usar {pedido.ferramenta === "enviar_email" ? "o e-mail" : pedido.ferramenta.replace(/^mcp__/, "").replace(/__/g, " ")}:{" "}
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
  const agentes = useLoja((s) => s.agentes);
  const { abaDoPainel, mostrar, alternar } = usePainel(useShallow((s) => ({ abaDoPainel: s.aba, mostrar: s.mostrar, alternar: s.alternar })));
  const { pedidos, falhas } = useMotores(useShallow((s) => ({ pedidos: s.pedidos, falhas: s.falhas })));
  const pendentes = pendenciasDaTarefa(tarefa, vida, pedidos, falhas).total;
  const blocos = useMemo(
    () => montarConversa(vida, tarefa, agentes).flatMap((i) => (i.tipo === "execucao" ? [i.bloco] : [])),
    [vida, tarefa, agentes],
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
        {atual.aba === "agentes" && <AgentesEIas tarefa={tarefa} />}
        {atual.aba === "ferramentas" && <Ferramentas tarefa={tarefa} />}
        {atual.aba === "arquivos" && <Arquivos vida={vida} />}
        {atual.aba === "atividade" && <AtividadeRecente tarefa={tarefa} aba={aba} vida={vida} />}
        {atual.aba === "permissoes" && <Permissoes tarefa={tarefa} aba={aba} vida={vida} blocos={blocos} />}
      </div>
    </aside>
  );
}
