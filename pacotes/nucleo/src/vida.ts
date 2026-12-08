/**
 * A vida de uma tarefa: conduz a máquina de execução e registra cada passo como evento
 * da conversa (que também é o log). O HUD usa estas funções no modo manual; o servidor
 * MCP usa as mesmas quando uma IA conectada faz o trabalho. Mesma lógica, mesmo registro.
 *
 * Funções puras: recebem a vida e um contexto (com "agora" e um gerador de ids) e
 * devolvem a vida nova. Erros de uso viram ErroHub, com mensagem para gente.
 */
import { disparosEntre, formatarQuando } from "./agendamento";
import type { Catalogo } from "./catalogo";
import { diagnosticarPlanta } from "./diagnostico";
import { ErroHub } from "./erros";
import { tarefaDoBloco } from "./equipe";
import { plantaDaTarefa } from "./espaco";
import type { Agente, Caderno, Evento, Execucao, Fluxo, Motor, No, Rodada, Tarefa, TipoEvento, Vida } from "./esquema";
import { AnexoDoPedido, Planta as EsquemaPlanta, Roteiro as EsquemaRoteiro, type Planta, type Roteiro } from "./esquema";
import {
  decidir,
  devolverPelaRevisao,
  entregar,
  type Etapa,
  etapasEmAndamento,
  iniciarExecucao,
  produtoresDaRevisao,
  proximaEtapa,
  segurarRevisao,
} from "./execucao";
import { ajusteDaRevisao, notasDaRevisao, pedeAjuste, REVISOR, versaoPossivel } from "./orquestracao";
import { paralelasDaPlanta, politicaDe } from "./politica";
import { expandirVariasIas, separarEscolha } from "./variasIas";

export interface ContextoVida {
  agora: Date;
  novoId: () => string;
  catalogo: Catalogo;
  tarefa: Tarefa;
  caderno: Caderno;
  agentes: readonly Agente[];
  /** Quem está agindo, quando não é a pessoa no HUD (ex.: "Claude Code"). Vai para o registro. */
  via?: string | undefined;
  /**
   * Etapa 19: o que começou a execução, quando não foi a pessoa nem uma IA ("a operação X"). Só
   * para o texto: diferente de `via`, não diz que uma IA conectada está fazendo as etapas.
   */
  origem?: string | undefined;
  /**
   * O executor do hub faz as etapas (D38): ramos independentes do fluxo podem rodar juntos, até o
   * limite da política. Sem isso (navegador sem hub, IA conectada por MCP), uma etapa de cada vez.
   */
  paralelo?: boolean | undefined;
}

export type NoEntrada = Extract<No, { tipo: "entrada" }>;

/** Para não estourar o armazenamento com anos de registro. */
const LIMITE_EVENTOS = 800;
const LIMITE_RODADAS = 200;

export const vidaNova = (): Vida => ({ eventos: [], rodadas: [] });

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Eventos que são ações de alguém (e por isso levam o "via"). Os outros são o fluxo andando. */
const ACOES: ReadonlySet<TipoEvento> = new Set<TipoEvento>([
  "execucao_iniciada",
  "entrada",
  "entrega",
  "aprovado",
  "ajuste",
  "nota",
  "cancelada",
]);

function evento(
  ctx: ContextoVida,
  tipo: TipoEvento,
  autor: string,
  texto: string,
  extra: Pick<Evento, "execucao_id" | "no_id" | "dados"> = {},
): Evento {
  const dados = ctx.via && ACOES.has(tipo) ? { ...extra.dados, via: ctx.via } : extra.dados;
  return { id: ctx.novoId(), em: ctx.agora.toISOString(), tipo, autor, texto, ...extra, ...(dados ? { dados } : {}) };
}

const registrar = (vida: Vida, ...novos: Evento[]): Vida => ({
  ...vida,
  eventos: [...vida.eventos, ...novos].slice(-LIMITE_EVENTOS),
});

const mudarRodada = (vida: Vida, id: string, mudanca: Partial<Rodada>): Vida => ({
  ...vida,
  rodadas: vida.rodadas.map((r) => (r.id === id ? { ...r, ...mudanca } : r)),
});

/** Registra um evento da tarefa que não pertence a uma execução (criada, pausada...). */
export function registrarNaTarefa(vida: Vida, ctx: ContextoVida, tipo: TipoEvento, texto: string, extra: Pick<Evento, "execucao_id" | "no_id" | "dados"> = {}): Vida {
  return registrar(vida, evento(ctx, tipo, "sistema", texto, extra));
}

/**
 * Registra o uso de uma ferramenta na execução aberta, na etapa do agente (etapa 3 do roteiro).
 * Não muda o estado da execução: é só o rastro do que o agente fez (leu, salvou, pediu).
 */
export function registrarFerramenta(
  vida: Vida,
  ctx: ContextoVida,
  uso: { no_id: string; agente_id: string; texto: string; dados: Record<string, unknown> },
): Vida {
  const execucao_id = vida.execucao?.id;
  if (!execucao_id) return vida;
  return registrar(vida, evento(ctx, "ferramenta", uso.agente_id, uso.texto, { execucao_id, no_id: uso.no_id, dados: uso.dados }));
}

const ESTADOS_ABERTOS: readonly Rodada["estado"][] = ["coletando", "em_andamento", "aguardando_voce"];

/** Os anexos com original guardado no hub que entraram numa execução (D35). */
export function anexosDaExecucao(vida: Vida | undefined, execucaoId: string): AnexoDoPedido[] {
  const vistos = new Set<string>();
  const anexos: AnexoDoPedido[] = [];
  for (const e of vida?.eventos ?? []) {
    if (e.tipo !== "entrada" || e.execucao_id !== execucaoId || !Array.isArray(e.dados?.anexos)) continue;
    for (const bruto of e.dados.anexos) {
      const r = AnexoDoPedido.safeParse(bruto);
      if (r.success && !vistos.has(r.data.nome)) {
        vistos.add(r.data.nome);
        anexos.push(r.data);
      }
    }
  }
  return anexos;
}

export function rodadaAberta(vida: Vida): Rodada | undefined {
  return vida.rodadas.findLast((r) => ESTADOS_ABERTOS.includes(r.estado));
}

export function entradasDaTarefa(tarefa: Pick<Tarefa, "fluxo">): NoEntrada[] {
  return tarefa.fluxo.nos.filter((n): n is NoEntrada => n.tipo === "entrada");
}

/** A entrada cujo material está sendo pedido agora, se houver. */
export function entradaPendente(vida: Vida, tarefa: Pick<Tarefa, "fluxo">): NoEntrada | undefined {
  const coleta = vida.coleta;
  if (!coleta) return undefined;
  return entradasDaTarefa(tarefa).find((e) => !(e.id in coleta.valores));
}

/** A etapa em andamento (um agente esperando a entrega), com as instruções montadas. */
export function etapaAtual(vida: Vida, catalogo: Catalogo): Etapa | undefined {
  const ex = vida.execucao;
  if (!ex || ex.estado !== "em_andamento") return undefined;
  if (!ex.ordem.some((id) => ex.passos[id]?.status === "em_andamento")) return undefined;
  const { resposta } = proximaEtapa(ex, catalogo); // com etapa em andamento, só repete a mesma
  return resposta.tipo === "etapa" ? resposta.etapa : undefined;
}

/** A chave de uma etapa no executor e no painel (D38: uma tarefa pode ter várias rodando). */
export const chaveDaEtapa = (tarefaId: string, noId: string) => `${tarefaId}::${noId}`;

/** O que for desta tarefa num mapa por etapa (trabalhos, falhas, pedidos de permissão). */
export function daTarefa<T>(mapa: Readonly<Record<string, T>>, tarefaId: string): T[] {
  const prefixo = `${tarefaId}::`;
  return Object.entries(mapa).flatMap(([chave, valor]) => (chave.startsWith(prefixo) ? [valor] : []));
}

/** Todas as etapas em andamento (D38: mais de uma quando ramos independentes rodam juntos). */
export function etapasAtuais(vida: Vida, catalogo: Catalogo): Etapa[] {
  return vida.execucao ? etapasEmAndamento(vida.execucao, catalogo) : [];
}

/** Aprovações esperando decisão, na ordem do fluxo. */
export function aprovacoesPendentes(vida: Vida): string[] {
  const ex = vida.execucao;
  return ex ? ex.ordem.filter((id) => ex.passos[id]?.status === "aguardando_aprovacao") : [];
}

/** A planta da tarefa, pronta para executar, ou a lista de problemas que impedem. */
export function prepararPlanta(ctx: Pick<ContextoVida, "tarefa" | "caderno" | "agentes" | "catalogo">):
  | { planta: Planta }
  | { problemas: string[] } {
  // Etapa 26: os blocos em várias IAs viram as versões e o bloco do Hex que escolhe.
  const planta = expandirVariasIas(plantaDaTarefa({ caderno: ctx.caderno, agentes: ctx.agentes }, ctx.tarefa), ctx.catalogo, ctx.agentes);
  const erros = diagnosticarPlanta(planta, ctx.catalogo).filter((p) => p.nivel === "erro");
  if (erros.length) return { problemas: erros.map((p) => p.mensagem) };
  return { planta: EsquemaPlanta.parse(planta) };
}

/** Nome de quem produziu o conteúdo de um bloco: "Ana (Assistente Executivo)". */
export function nomeDoAutor(ex: Execucao, noId: string, catalogo: Catalogo): string {
  const no = ex.planta.fluxo.nos.find((n) => n.id === noId);
  if (!no) return noId;
  if (no.tipo !== "agente") return no.rotulo;
  const agente = ex.planta.agentes.find((a) => a.id === no.agente_id);
  const cargo = agente && catalogo.get(agente.arquetipo);
  return cargo ? `${agente.nome} (${cargo.nome})` : (agente?.nome ?? no.agente_id);
}

/**
 * Pede a próxima etapa ao núcleo e registra o que mudou: agente que começou a trabalhar,
 * aprovação que passou a esperar, execução que terminou.
 */
function avancar(vida: Vida, ctx: ContextoVida): Vida {
  const antes = vida.execucao;
  if (!antes) return vida;
  const { execucao, resposta } = proximaEtapa(antes, ctx.catalogo);
  let nova: Vida = { ...vida, execucao };
  const extra = { execucao_id: execucao.id };

  for (const id of execucao.ordem) {
    const de = antes.passos[id]?.status;
    const para = execucao.passos[id]?.status;
    if (de === para) continue;
    const no = execucao.planta.fluxo.nos.find((n) => n.id === id);
    if (no?.tipo === "agente" && para === "em_andamento") {
      const tentativa = (execucao.passos[id]?.entregas ?? 0) + 1;
      const cargo = ctx.catalogo.get(execucao.planta.agentes.find((a) => a.id === no.agente_id)?.arquetipo ?? "");
      const padrao = !no.tarefa.trim();
      nova = registrar(
        nova,
        evento(ctx, "etapa", no.agente_id, tarefaDoBloco(no, cargo), {
          ...extra,
          no_id: id,
          // Etapa 26: a versão (n de total) e o bloco que escolhe, para o rastro dizer qual é qual.
          dados: { tentativa, ...(padrao ? { padrao } : {}), ...(no.versao_de ? { versao: { n: no.versao_de.n, total: no.versao_de.total } } : {}), ...(no.escolhe ? { escolhe: true } : {}) },
        }),
      );
    }
    if (no?.tipo === "aprovacao" && para === "aguardando_aprovacao") {
      const origem = execucao.planta.fluxo.ligacoes.find((l) => l.para === id)?.de;
      const conteudo = origem ? (execucao.passos[origem]?.resultado ?? "") : "";
      const autor = origem ? nomeDoAutor(execucao, origem, ctx.catalogo) : "";
      nova = registrar(
        nova,
        evento(ctx, "aprovacao_pedida", "sistema", `${no.rotulo}: aprove ou peça ajuste.`, {
          ...extra,
          no_id: id,
          dados: { de: autor, conteudo },
        }),
      );
    }
  }

  const numero = nova.rodadas.find((r) => r.id === execucao.id)?.numero ?? 0;
  if (resposta.tipo === "concluida") {
    const { execucao: _fechada, ...semExecucao } = nova;
    nova = mudarRodada(semExecucao, execucao.id, {
      estado: "concluida",
      terminada_em: ctx.agora.toISOString(),
      resumo: plural(resposta.saidas.length, "resultado", "resultados"),
    });
    return registrar(
      nova,
      evento(ctx, "concluida", "sistema", `Execução #${numero} concluída.`, { ...extra, dados: { saidas: resposta.saidas } }),
    );
  }
  return mudarRodada(nova, execucao.id, { estado: resposta.tipo === "etapa" ? "em_andamento" : "aguardando_voce" });
}

/**
 * Etapa 29: "@Patch ...": a execução vai só para este agente. O fluxo fica com o material (as
 * entradas da tarefa), o bloco do agente (o primeiro dele na tarefa, com a IA escolhida, ou um
 * novo) e uma resposta em texto. A conversa anterior vai junto, como em qualquer execução.
 */
export function fluxoDireto(fluxo: Fluxo, agente: Pick<Agente, "id" | "nome">): Fluxo {
  const entradas = fluxo.nos.filter((n) => n.tipo === "entrada");
  const doAgente = fluxo.nos.find((n) => n.tipo === "agente" && n.agente_id === agente.id);
  const tarefa = `Atenda o pedido de agora: ele veio direto para você (@${agente.nome}). Use a conversa até aqui se ajudar.`;
  const bloco: No =
    doAgente?.tipo === "agente"
      ? { ...doAgente, tarefa }
      : { id: "direto", tipo: "agente", agente_id: agente.id, tarefa };
  const idsUsados = new Set([...entradas.map((n) => n.id), bloco.id]);
  const saida: No = { id: idsUsados.has("resposta") ? "resposta-direta" : "resposta", tipo: "saida", rotulo: `Resposta de ${agente.nome}`, formato: "texto" };
  return {
    nos: [...entradas, bloco, saida],
    ligacoes: [...entradas.map((n) => ({ de: n.id, para: bloco.id })), { de: bloco.id, para: saida.id }],
  };
}

function iniciar(vida: Vida, ctx: ContextoVida): Vida {
  const coleta = vida.coleta;
  if (!coleta) return vida;
  const { coleta: _feita, ...semColeta } = vida;
  // Etapa 29: a execução dirigida a um agente roda só com ele.
  const dirigido = coleta.para ? ctx.agentes.find((a) => a.id === coleta.para) : undefined;
  if (dirigido) ctx = { ...ctx, tarefa: { ...ctx.tarefa, fluxo: fluxoDireto(ctx.tarefa.fluxo, dirigido) } };
  const preparo = prepararPlanta(ctx);
  if ("problemas" in preparo) {
    const cancelada = mudarRodada(semColeta, coleta.rodada_id, {
      estado: "cancelada",
      terminada_em: ctx.agora.toISOString(),
      resumo: "O fluxo tinha problemas",
    });
    return registrar(
      cancelada,
      evento(ctx, "erro", "sistema", "O fluxo mudou e agora tem problemas. Resolva e execute de novo.", {
        execucao_id: coleta.rodada_id,
        dados: { problemas: preparo.problemas },
      }),
    );
  }
  // Etapa 27: a execução que a pessoa começou continua a conversa (a do agendamento começa limpa).
  const gatilho = vida.rodadas.find((r) => r.id === coleta.rodada_id)?.gatilho;
  const execucao = iniciarExecucao(preparo.planta, coleta.valores, ctx.catalogo, {
    id: coleta.rodada_id,
    agora: ctx.agora.toISOString(),
    roteiro: coleta.roteiro,
    paralelas: ctx.paralelo && !ctx.via ? paralelasDaPlanta(preparo.planta, ctx) : 1,
    conversa: gatilho === "manual" ? conversaAnterior(vida, politicaDe(ctx.caderno).conversa_execucoes) : undefined,
  });
  return avancar(mudarRodada({ ...semColeta, execucao }, coleta.rodada_id, { estado: "em_andamento" }), ctx);
}

/** Etapa 27: quantas execuções anteriores a conversa leva, e até quantos caracteres de cada parte. */
/**
 * Etapa 27 (D68): a memória da conversa. Quantas execuções ela lembra vem da política
 * (`conversa_execucoes`, padrão 10). As `inteiras` mais recentes vão com o pedido e o resultado
 * longos; as mais antigas, resumidas. O total tem um teto, para o gasto de contexto não crescer
 * com o número de execuções.
 */
export const CONVERSA = {
  inteiras: 2,
  pedido: 1_500,
  resultado: 4_000,
  pedidoAntigo: 300,
  resultadoAntigo: 600,
  /** Em caracteres (uns 5,5 mil tokens): passou, as mais antigas saem primeiro. */
  total: 20_000,
};

const encurtar = (texto: string, limite: number) =>
  texto.length <= limite ? texto : `${texto.slice(0, limite).replace(/\s+\S*$/, "")} […]`;

/**
 * Etapa 27: a conversa até aqui, para a mensagem nova continuar como num chat: o pedido e o
 * resultado das últimas execuções concluídas da tarefa (as mais antigas resumidas). Sem nenhuma,
 * undefined.
 */
export function conversaAnterior(vida: Vida, quantas = 10): string | undefined {
  if (quantas <= 0) return undefined;
  const escolhidas = vida.rodadas.filter((r) => r.estado === "concluida").slice(-quantas);
  const partes = escolhidas.flatMap((r, i) => {
    const inteira = i >= escolhidas.length - CONVERSA.inteiras;
    const pedido = vida.eventos
      .filter((e) => e.tipo === "entrada" && e.execucao_id === r.id)
      .map((e) => e.texto.trim())
      .join("\n\n");
    const fim = vida.eventos.findLast((e) => e.tipo === "concluida" && e.execucao_id === r.id);
    const saidas = Array.isArray(fim?.dados?.saidas) ? (fim.dados.saidas as { conteudo?: unknown }[]) : [];
    const resultado = saidas
      .map((x) => (typeof x.conteudo === "string" ? x.conteudo.trim() : ""))
      .filter(Boolean)
      .join("\n\n");
    if (!pedido && !resultado) return [];
    return [
      [
        `### Execução #${r.numero}${inteira ? "" : " (resumida)"}`,
        `Pedido: ${pedido ? encurtar(pedido, inteira ? CONVERSA.pedido : CONVERSA.pedidoAntigo) : "(sem texto)"}`,
        "Resultado:",
        resultado ? encurtar(resultado, inteira ? CONVERSA.resultado : CONVERSA.resultadoAntigo) : "(sem resultado)",
      ].join("\n"),
    ];
  });
  // O teto: as mais antigas saem até caber (as duas inteiras cabem sempre: 11 mil caracteres).
  while (partes.length > 1 && partes.join("\n\n").length > CONVERSA.total) partes.shift();
  return partes.length ? partes.join("\n\n") : undefined;
}

/** Pede o material da próxima entrada; se não falta nenhum, começa a execução. */
function pedirOuIniciar(vida: Vida, ctx: ContextoVida): Vida {
  const falta = entradaPendente(vida, ctx.tarefa);
  if (!falta || !vida.coleta) return iniciar(vida, ctx);
  const detalhe = falta.descricao ? ` ${falta.descricao}` : "";
  return registrar(
    vida,
    evento(ctx, "pedido_entrada", "sistema", `Para começar, preciso de: ${falta.rotulo}.${detalhe}`, {
      execucao_id: vida.coleta.rodada_id,
      no_id: falta.id,
    }),
  );
}

/** Começa uma execução: primeiro coleta o material das entradas, depois roda. */
export function comecarRodada(
  vida: Vida,
  ctx: ContextoVida,
  gatilho: Rodada["gatilho"] = "manual",
  horario?: Date,
): Vida {
  const aberta = rodadaAberta(vida);
  if (aberta) {
    throw new ErroHub(`A execução #${aberta.numero} ainda está aberta. Termine ou cancele antes de começar outra.`);
  }
  const preparo = prepararPlanta(ctx);
  const quando = horario ? formatarQuando(horario, ctx.agora) : "";
  if ("problemas" in preparo) {
    const motivo = `o fluxo tem ${plural(preparo.problemas.length, "problema", "problemas")} para resolver.`;
    return registrar(
      vida,
      evento(ctx, "erro", "sistema", horario ? `O horário de ${quando} não rodou: ${motivo}` : `Não deu para executar: ${motivo}`, {
        dados: { problemas: preparo.problemas },
      }),
    );
  }

  const id = ctx.novoId();
  const numero = vida.rodadas.length + 1;
  const rodada: Rodada = {
    id,
    numero,
    gatilho,
    ...(horario ? { horario: horario.toISOString() } : {}),
    iniciada_em: ctx.agora.toISOString(),
    estado: "coletando",
  };
  const quem = ctx.origem ?? ctx.via ?? "você";
  const nova = registrar(
    { ...vida, rodadas: [...vida.rodadas, rodada].slice(-LIMITE_RODADAS), coleta: { rodada_id: id, valores: {} } },
    gatilho === "agendamento"
      ? evento(ctx, "disparo", "sistema", `Execução #${numero}, pelo agendamento de ${quando}.`, { execucao_id: id })
      : gatilho === "operacao"
        ? evento(ctx, "execucao_iniciada", "sistema", `Execução #${numero}, iniciada pela ${quem}.`, { execucao_id: id, dados: { operacao: true } })
        : evento(ctx, "execucao_iniciada", "voce", `Execução #${numero}, iniciada por ${quem}.`, { execucao_id: id }),
  );
  return pedirOuIniciar(nova, ctx);
}

/**
 * O material chegou. `anexos`: os arquivos anexados cujo original ficou guardado no hub (D35);
 * o texto deles já está em `texto`.
 */
export function receberEntrada(
  vida: Vida,
  ctx: ContextoVida,
  texto: string,
  anexos: readonly AnexoDoPedido[] = [],
  roteiro?: Roteiro,
  /** Etapa 29: o id do agente a quem o pedido vai direto ("@Patch ..."). */
  para?: string,
): Vida {
  const falta = entradaPendente(vida, ctx.tarefa);
  if (!vida.coleta || !falta) throw new ErroHub("Nenhum material está sendo pedido agora.");
  const conteudo = texto.trim();
  if (!conteudo) throw new ErroHub("Cole o material antes de enviar.");
  const dirigido = para ? ctx.agentes.find((a) => a.id === para) : undefined;
  if (para && !dirigido) throw new ErroHub("Esse agente não está na equipe.");
  // O roteiro confirmado (D37) vai junto com o material e entra na execução quando ela começa.
  const roteiroValido = roteiro ? EsquemaRoteiro.safeParse(roteiro) : undefined;
  const coleta = {
    ...vida.coleta,
    valores: { ...vida.coleta.valores, [falta.id]: conteudo },
    ...(roteiroValido?.success ? { roteiro: roteiroValido.data } : {}),
    ...(dirigido ? { para: dirigido.id } : {}),
  };
  const validos = anexos.filter((a) => AnexoDoPedido.safeParse(a).success);
  const nova = registrar(
    { ...vida, coleta },
    evento(ctx, "entrada", "voce", conteudo, {
      execucao_id: coleta.rodada_id,
      no_id: falta.id,
      dados: {
        rotulo: falta.rotulo,
        ...(validos.length ? { anexos: validos.map(({ id, nome, tamanho }) => ({ id, nome, tamanho })) } : {}),
        ...(roteiroValido?.success ? { roteiro: roteiroValido.data } : {}),
        ...(dirigido ? { para: dirigido.id, para_nome: dirigido.nome } : {}),
      },
    }),
  );
  return pedirOuIniciar(nova, ctx);
}

/**
 * `extras`: dados a mais na entrega (D36: o aviso do hub quando o agente diz que fez o que não fez).
 * `noId`: qual etapa (D38, com etapas em paralelo); sem ele, a primeira em andamento.
 */
export function entregarEtapa(
  vida: Vida,
  ctx: ContextoVida,
  texto: string,
  extras: Record<string, unknown> = {},
  noId?: string,
): Vida {
  const etapa = noId ? etapasAtuais(vida, ctx.catalogo).find((e) => e.no_id === noId) : etapaAtual(vida, ctx.catalogo);
  if (!etapa || !vida.execucao) throw new ErroHub("Nenhum agente está esperando entrega agora.");
  const conteudo = texto.trim();
  if (!conteudo) throw new ErroHub("Cole a resposta antes de entregar.");
  // Etapa 26: no bloco que escolhe entre as versões, a linha "Escolhida: …" fica na conversa e só a
  // versão segue adiante.
  const escolhe = noDaExecucao(vida.execucao, etapa.no_id)?.escolhe === true;
  const separada = escolhe ? separarEscolha(conteudo) : undefined;
  const execucao = entregar(vida.execucao, etapa.no_id, separada?.versao ?? conteudo);
  const nova = registrar(
    { ...vida, execucao },
    evento(ctx, "entrega", etapa.agente.id, conteudo, {
      execucao_id: execucao.id,
      no_id: etapa.no_id,
      dados: { ...extras, tentativa: etapa.tentativa, ...(separada?.escolha ? { versao_escolhida: separada.escolha } : {}) },
    }),
  );
  return avancar(depoisDaRevisao(nova, ctx, etapa.no_id, conteudo), ctx);
}

/** O bloco de agente da execução (ou nada). */
function noDaExecucao(ex: Execucao, noId: string) {
  const no = ex.planta.fluxo.nos.find((n) => n.id === noId);
  return no?.tipo === "agente" ? no : undefined;
}

/** O agente de um bloco, quando o bloco é de agente. */
function agenteDoNo(ex: Execucao, noId: string): Agente | undefined {
  const no = ex.planta.fluxo.nos.find((n) => n.id === noId);
  return no?.tipo === "agente" ? ex.planta.agentes.find((a) => a.id === no.agente_id) : undefined;
}

/** "A", "A e B", "A, B e C". */
const emLista = (nomes: readonly string[]) =>
  nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : (nomes[0] ?? "");

/**
 * Etapa 22: o ajuste que vai para quem fez o trabalho. Quem não pesquisa na web é lembrado de
 * pedir a quem pesquisa (se alguém na equipe pesquisa).
 */
function ajusteParaQuemFez(ex: Execucao, ctx: ContextoVida, revisao: string, notas: string, resposta?: string) {
  const revisor = nomeDoAutor(ex, revisao, ctx.catalogo);
  const alguemPesquisa = [...ctx.catalogo.values()].some((c) => c.capacidades.some((x) => x.startsWith("pesquisa.")));
  return (produtor: string) => {
    const cargo = ctx.catalogo.get(agenteDoNo(ex, produtor)?.arquetipo ?? "");
    const pesquisa = alguemPesquisa && !cargo?.ferramentas.includes("buscar_web");
    return ajusteDaRevisao(notas, { revisor, pesquisa, ...(resposta ? { resposta } : {}) });
  };
}

/**
 * Etapa 22: a revisão do Hex pediu ajuste. Em vez de parar e deixar a pessoa levar o recado de
 * um agente para o outro, o hub devolve o trabalho com as notas a quem fez (até as voltas da
 * política). Acabaram as voltas: a revisão espera a pessoa decidir (seguir com a versão
 * possível, responder o que falta ou não enviar), com um clique.
 */
function depoisDaRevisao(vida: Vida, ctx: ContextoVida, noId: string, conteudo: string): Vida {
  const ex = vida.execucao;
  // Etapa 26: o Hex que escolhe entre as versões não revisa (não devolve nem segura).
  if (!ex || !pedeAjuste(conteudo) || agenteDoNo(ex, noId)?.arquetipo !== REVISOR || noDaExecucao(ex, noId)?.escolhe) return vida;
  const revisor = agenteDoNo(ex, noId)!;
  const notas = notasDaRevisao(conteudo) || conteudo;
  const voltas = ex.passos[noId]?.voltas ?? 0;
  const limite = politicaDe(ctx.caderno).voltas_revisao;
  const produtores = produtoresDaRevisao(ex, noId);
  const extra = { execucao_id: ex.id, no_id: noId };

  if (produtores.length && voltas < limite) {
    const execucao = devolverPelaRevisao(ex, noId, ajusteParaQuemFez(ex, ctx, noId, notas));
    const nomes = produtores.map((id) => nomeDoAutor(ex, id, ctx.catalogo));
    return registrar(
      { ...vida, execucao },
      evento(ctx, "ajuste", revisor.id, `Devolvi para ${emLista(nomes)} ajustar (volta ${voltas + 1} de ${limite}).`, {
        ...extra,
        dados: { devolvido_para: nomes, volta: voltas + 1, limite, notas },
      }),
    );
  }

  const execucao = segurarRevisao(ex, noId);
  const depois = descendentesDe(ex, noId);
  const envia = depois.some((id) => ctx.catalogo.get(agenteDoNo(ex, id)?.arquetipo ?? "")?.ferramentas.includes("enviar_email"));
  const versao = versaoPossivel(conteudo);
  return registrar(
    { ...vida, execucao },
    evento(ctx, "aprovacao_pedida", "sistema", `${nomeDoAutor(ex, noId, ctx.catalogo)} não liberou: decida como seguir.`, {
      ...extra,
      dados: { de: nomeDoAutor(ex, noId, ctx.catalogo), conteudo: notas, revisao: true, voltas, envia, ...(versao ? { versao } : {}) },
    }),
  );
}

/** Os blocos que vêm depois de `noId` no fluxo. */
function descendentesDe(ex: Execucao, noId: string): string[] {
  const vistos = new Set<string>();
  const fila = [noId];
  while (fila.length) {
    const atual = fila.shift()!;
    for (const l of ex.planta.fluxo.ligacoes) {
      if (l.de === atual && !vistos.has(l.para)) {
        vistos.add(l.para);
        fila.push(l.para);
      }
    }
  }
  return [...vistos];
}

export function decidirAprovacao(
  vida: Vida,
  ctx: ContextoVida,
  noId: string,
  decisao: "aprovar" | "ajustar" | "encerrar",
  comentario = "",
): Vida {
  if (!vida.execucao) throw new ErroHub("Não há execução aberta.");
  const ex = vida.execucao;
  // Etapa 22: a revisão segurada (um agente esperando a pessoa).
  if (agenteDoNo(ex, noId) && ex.passos[noId]?.status === "aguardando_aprovacao") {
    const extra = { execucao_id: ex.id, no_id: noId };
    if (decisao === "ajustar") {
      const resposta = comentario.trim();
      if (!resposta) throw new ErroHub("Diga o que falta para a equipe refazer.");
      const notas = notasDaRevisao(ex.passos[noId]?.resultado ?? "");
      const execucao = devolverPelaRevisao(ex, noId, ajusteParaQuemFez(ex, ctx, noId, notas, resposta), false);
      const nomes = produtoresDaRevisao(ex, noId).map((id) => nomeDoAutor(ex, id, ctx.catalogo));
      return avancar(
        registrar({ ...vida, execucao }, evento(ctx, "ajuste", "voce", resposta, { ...extra, dados: { devolvido_para: nomes } })),
        ctx,
      );
    }
    const execucao = decidir(ex, noId, decisao);
    const texto = decisao === "aprovar" ? "Seguir com a versão que pode sair." : "Não seguir: o material fica no resultado.";
    return avancar(registrar({ ...vida, execucao }, evento(ctx, "aprovado", "voce", texto, { ...extra, dados: { decisao } })), ctx);
  }
  if (decisao === "encerrar") throw new ErroHub("Parar sem enviar só vale para a revisão que está esperando você.");
  const execucao = decidir(vida.execucao, noId, decisao, comentario);
  const nova = registrar(
    { ...vida, execucao },
    evento(ctx, decisao === "aprovar" ? "aprovado" : "ajuste", "voce", decisao === "aprovar" ? "Aprovado." : comentario.trim(), {
      execucao_id: execucao.id,
      no_id: noId,
    }),
  );
  return avancar(nova, ctx);
}

/**
 * Etapa 29: a pessoa trocou a IA de um bloco com a execução em andamento. A troca vale para os
 * blocos dele que ainda não começaram (o que já começou segue com a IA de antes), e a conversa
 * diz o que muda. Nada de sessão portável: a etapa nova recebe pelo hub o pedido e o que as
 * anteriores entregaram. `nomeDaIa`: "Gemini" (sem motor: "a IA escolhida pelo hub").
 */
export function trocarIaDaEtapa(vida: Vida, ctx: ContextoVida, noId: string, motor: Motor | undefined, nomeDaIa: string): Vida {
  const ex = vida.execucao;
  const no = ex?.planta.fluxo.nos.find((n) => n.id === noId);
  if (!ex || no?.tipo !== "agente") return vida;
  const quem = ex.planta.agentes.find((a) => a.id === no.agente_id)?.nome ?? "o agente";
  const status = ex.passos[noId]?.status ?? "pendente";
  if (status !== "pendente") {
    return registrar(
      vida,
      evento(ctx, "nota", "sistema", `A etapa de ${quem} já começou e segue com a IA de antes. A troca para ${nomeDaIa} vale a partir da próxima execução.`, {
        execucao_id: ex.id,
        no_id: noId,
      }),
    );
  }
  const nos = ex.planta.fluxo.nos.map((n) => {
    if (n.id !== noId || n.tipo !== "agente") return n;
    const { motor: _antes, ...sem } = n;
    return motor ? { ...sem, motor } : sem;
  });
  const execucao: Execucao = { ...ex, planta: { ...ex.planta, fluxo: { ...ex.planta.fluxo, nos } } };
  return registrar(
    { ...vida, execucao },
    evento(
      ctx,
      "nota",
      "sistema",
      `Você trocou a IA da etapa de ${quem} para ${nomeDaIa}. Vale desta etapa em diante; ela recebe pelo hub o pedido e o que as etapas anteriores entregaram.`,
      { execucao_id: ex.id, no_id: noId, dados: { troca_de_ia: motor?.provedor ?? "automatica" } },
    ),
  );
}

/**
 * Etapa 30: as ferramentas de uma etapa mudaram no meio da execução. Vale para a etapa dela que
 * ainda não começou (a que já começou segue com as de antes); sem nota na conversa.
 */
export function ajustarFerramentasDaEtapa(vida: Vida, noId: string, fora: readonly string[]): Vida {
  const ex = vida.execucao;
  const no = ex?.planta.fluxo.nos.find((n) => n.id === noId);
  if (!ex || no?.tipo !== "agente" || (ex.passos[noId]?.status ?? "pendente") !== "pendente") return vida;
  const nos = ex.planta.fluxo.nos.map((n) => {
    if (n.id !== noId || n.tipo !== "agente") return n;
    const { ferramentas_fora: _antes, ...sem } = n;
    return fora.length ? { ...sem, ferramentas_fora: [...fora] } : sem;
  });
  return { ...vida, execucao: { ...ex, planta: { ...ex.planta, fluxo: { ...ex.planta.fluxo, nos } } } };
}

export function cancelarRodada(vida: Vida, ctx: ContextoVida): Vida {
  const aberta = rodadaAberta(vida);
  if (!aberta) throw new ErroHub("Não há execução aberta.");
  const { execucao: _e, coleta: _c, ...resto } = vida;
  const nova = mudarRodada(resto, aberta.id, {
    estado: "cancelada",
    terminada_em: ctx.agora.toISOString(),
    resumo: ctx.via ? `Cancelada por ${ctx.via}` : "Cancelada por você",
  });
  return registrar(nova, evento(ctx, "cancelada", "voce", `Execução #${aberta.numero} cancelada.`, { execucao_id: aberta.id }));
}

export function anotar(vida: Vida, ctx: ContextoVida, texto: string): Vida {
  const nota = texto.trim();
  if (!nota) throw new ErroHub("A nota está vazia.");
  return registrar(vida, evento(ctx, "nota", "voce", nota));
}

/**
 * Confere se algum horário venceu desde a última conferência. Se venceram vários
 * (ninguém estava olhando), roda uma vez só e registra os perdidos.
 * Se já há execução aberta, o horário é pulado e registrado.
 */
export function conferirAgenda(vida: Vida, ctx: ContextoVida): { vida: Vida; disparou: boolean } {
  const { tarefa, agora } = ctx;
  if (!tarefa.ativa || tarefa.agendamento.tipo === "manual") return { vida, disparou: false };
  const desde = new Date(vida.conferido_ate ?? tarefa.criada_em);
  const vencidos = disparosEntre(tarefa.agendamento, desde, agora);
  const ultimo = vencidos.at(-1);
  if (!ultimo) return { vida, disparou: false };

  let nova: Vida = { ...vida, conferido_ate: agora.toISOString() };
  const perdidos = vencidos.slice(0, -1);
  if (perdidos.length) {
    const lista = perdidos.slice(-3).map((d) => formatarQuando(d, agora));
    const mais = perdidos.length > 3 ? ` e mais ${perdidos.length - 3}` : "";
    nova = registrarNaTarefa(
      nova,
      ctx,
      "perdida",
      `${plural(perdidos.length, "horário passou", "horários passaram")} com o hubagentes desligado (${lista.join(", ")}${mais}). Rodando só uma vez agora.`,
    );
  }
  const aberta = rodadaAberta(nova);
  if (aberta) {
    nova = registrarNaTarefa(
      nova,
      ctx,
      "pulada",
      `O horário de ${formatarQuando(ultimo, agora)} foi pulado: a execução #${aberta.numero} ainda está aberta.`,
    );
    return { vida: nova, disparou: false };
  }
  return { vida: comecarRodada(nova, ctx, "agendamento", ultimo), disparou: true };
}
