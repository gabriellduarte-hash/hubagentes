/**
 * A conversa como chat de IA: cada execução vira um bloco com o carregamento em cima
 * (estado, progresso, o que está acontecendo agora) e a atividade embaixo, uma linha por
 * etapa (material, cada parte, aprovações, resultados).
 *
 * Tudo sai do que já está salvo: os eventos (com execucao_id e no_id) contam a história e,
 * na execução aberta, o plano (vida.execucao ou o fluxo da tarefa) completa as etapas que
 * ainda não começaram. Nada novo é gravado.
 */
import { assuntoDoPedido, type Evento, INSTRUCAO_AVULSA, type Rodada, situacao, type StatusPasso, tituloDaParte } from "@hubagentes/nucleo";
import { catalogo } from "../dados/catalogo";
import type { TarefaHud, VidaTarefa } from "./tipos";

export type StatusAtividade = "pendente" | "trabalhando" | "esperando_voce" | "feito" | "interrompido";
export type TipoAtividade = "entrada" | "parte" | "aprovacao" | "saida";

export interface Atividade {
  noId: string;
  tipo: TipoAtividade;
  /** Rótulo do bloco, ou o título da parte. */
  nome: string;
  /** D82: a receita da parte (o tipo de trabalho). */
  receita?: string | undefined;
  status: StatusAtividade;
  /** O que a parte faz nesta etapa (as instruções do bloco ou o trabalho de sempre da receita). */
  tarefa?: string | undefined;
  padrao?: boolean;
  tentativa: number;
  inicio?: string | undefined;
  fim?: string | undefined;
  /** IA conectada que fez a ação (Claude Code...), quando veio por MCP. */
  via?: string | undefined;
  /** Etapa 27: por que esta IA, quando foi o hub que escolheu ("escolhida para esta etapa: código"). */
  escolha?: string | undefined;
  /** Etapa 23: a IA continuou a conversa de uma tentativa anterior ("continuou a conversa de antes no Codex"). */
  retomada?: string | undefined;
  /** Último pedido de ajuste feito nesta aprovação. */
  ajuste?: string | undefined;
  /** Etapa 26: uma das versões de uma etapa em várias IAs ("versão 1 de 2"). */
  versao?: { n: number; total: number } | undefined;
  /** Etapa 26: o bloco que escolhe entre as versões e, depois da entrega, a linha "Escolhida: …". */
  escolhe?: boolean;
  escolhida?: string | undefined;
  eventos: Evento[];
}

export type EstadoBloco = Rodada["estado"] | "erro";

export interface BlocoExecucao {
  id: string;
  numero: number;
  gatilho: Rodada["gatilho"];
  estado: EstadoBloco;
  aberta: boolean;
  inicio: string;
  fim?: string | undefined;
  /** "Execução #3, iniciada por você." / "...pelo agendamento de hoje às 08:00." */
  abertura?: string | undefined;
  /** A IA conectada por MCP que começou a execução (as etapas são dela, não do hub). */
  iniciadaPor?: string | undefined;
  atividades: Atividade[];
  feitas: number;
  total: number;
  concluida?: Evento | undefined;
  problema?: Evento | undefined;
}

export type ItemConversa = { tipo: "evento"; evento: Evento } | { tipo: "execucao"; bloco: BlocoExecucao };

const DO_PASSO: Record<StatusPasso, StatusAtividade> = {
  pendente: "pendente",
  em_andamento: "trabalhando",
  aguardando_aprovacao: "esperando_voce",
  concluido: "feito",
};

const ABERTAS: readonly Rodada["estado"][] = ["coletando", "em_andamento", "aguardando_voce"];

/** Ordem do fluxo no canvas (para o plano antes de a execução começar de fato). */
function ordemDoCanvas(tarefa: TarefaHud): string[] {
  const grau = new Map(tarefa.nos.map((n) => [n.id, 0]));
  for (const l of tarefa.ligacoes) if (grau.has(l.target)) grau.set(l.target, (grau.get(l.target) ?? 0) + 1);
  const fila = tarefa.nos.filter((n) => grau.get(n.id) === 0).map((n) => n.id);
  const ordem: string[] = [];
  while (fila.length) {
    const id = fila.shift()!;
    ordem.push(id);
    for (const l of tarefa.ligacoes) {
      if (l.source !== id || !grau.has(l.target)) continue;
      grau.set(l.target, grau.get(l.target)! - 1);
      if (grau.get(l.target) === 0) fila.push(l.target);
    }
  }
  // Laços ou blocos soltos: entram no fim, na ordem do canvas.
  for (const n of tarefa.nos) if (!ordem.includes(n.id)) ordem.push(n.id);
  return ordem;
}

const via = (ev: Evento) => (typeof ev.dados?.via === "string" ? ev.dados.via : undefined);

function montarBloco(
  rodada: Rodada,
  eventos: readonly Evento[],
  vida: VidaTarefa,
  tarefa: TarefaHud,
): BlocoExecucao {
  const linhas = new Map<string, Atividade>();
  const nova = (noId: string, tipo: TipoAtividade, nome: string, receita?: string): Atividade => {
    const a: Atividade = { noId, tipo, nome, receita, status: "pendente", tentativa: 1, eventos: [] };
    linhas.set(noId, a);
    return a;
  };
  const noDoCanvas = (id: string) => tarefa.nos.find((n) => n.id === id);
  const rotuloDoCanvas = (id: string, reserva: string) => {
    const n = noDoCanvas(id);
    return n && n.data.tipo !== "parte" ? n.data.rotulo || reserva : reserva;
  };
  /** O nome da parte: o do evento "etapa" (como era na hora), o do fluxo, ou o da receita. */
  const nomeDaParte = (id: string, ev?: Evento) => {
    if (typeof ev?.dados?.titulo === "string" && ev.dados.titulo.trim()) return ev.dados.titulo.trim();
    const n = noDoCanvas(id);
    if (n?.data.tipo === "parte") return tituloDaParte(n.data, catalogo.get(n.data.receita));
    return (ev && catalogo.get(ev.autor)?.nome) || "Parte";
  };

  // 1) O plano, quando a execução está aberta: mostra também o que ainda não começou.
  const plano = new Map<string, StatusAtividade>();
  if (vida.execucao?.id === rodada.id) {
    const ex = vida.execucao;
    for (const s of situacao(ex)) {
      const no = ex.planta.fluxo.nos.find((n) => n.id === s.no_id);
      const parte = no?.tipo === "parte" ? no : undefined;
      const linha = nova(s.no_id, s.tipo, parte ? tituloDaParte(parte, catalogo.get(parte.receita)) : s.nome, parte?.receita);
      // D53: a etapa que ainda não começou já diz o que vai fazer ("na fila · …").
      if (parte?.instrucoes.trim()) linha.tarefa ??= parte.instrucoes;
      if (parte?.versao_de) linha.versao = { n: parte.versao_de.n, total: parte.versao_de.total };
      if (parte?.escolhe) linha.escolhe = true;
      plano.set(s.no_id, DO_PASSO[s.status]);
    }
  } else if (vida.coleta?.rodada_id === rodada.id) {
    const recebidas = vida.coleta.valores;
    let pedindo = false;
    for (const id of ordemDoCanvas(tarefa)) {
      const no = noDoCanvas(id)!;
      const d = no.data;
      if (d.tipo === "parte") {
        const linha = nova(id, "parte", tituloDaParte(d, catalogo.get(d.receita)), d.receita);
        if (d.instrucoes.trim()) linha.tarefa ??= d.instrucoes;
        plano.set(id, "pendente");
      } else {
        nova(id, d.tipo, d.rotulo || "Sem nome");
        let status: StatusAtividade = "pendente";
        if (d.tipo === "entrada") {
          if (id in recebidas) status = "feito";
          else if (!pedindo) {
            status = "esperando_voce";
            pedindo = true;
          }
        }
        plano.set(id, status);
      }
    }
  }

  // 2) Os eventos contam o que aconteceu (e criam as linhas das execuções antigas).
  let abertura: string | undefined;
  let iniciadaPor: string | undefined;
  let concluida: Evento | undefined;
  let problema: Evento | undefined;
  for (const ev of eventos) {
    const id = ev.no_id;
    switch (ev.tipo) {
      case "execucao_iniciada":
      case "disparo":
        abertura = ev.texto;
        if (ev.tipo === "execucao_iniciada") iniciadaPor = via(ev);
        break;
      case "pedido_entrada":
      case "entrada": {
        if (!id) break;
        const nome = typeof ev.dados?.rotulo === "string" ? ev.dados.rotulo : rotuloDoCanvas(id, "Material");
        const a = linhas.get(id) ?? nova(id, "entrada", nome);
        a.eventos.push(ev);
        if (ev.tipo === "pedido_entrada") {
          a.inicio = ev.em;
          a.status = "esperando_voce";
        } else {
          a.inicio ??= ev.em;
          a.fim = ev.em;
          a.status = "feito";
          a.via = via(ev);
        }
        break;
      }
      case "etapa":
      case "entrega": {
        if (!id) break;
        const a = linhas.get(id) ?? nova(id, "parte", nomeDaParte(id, ev), catalogo.has(ev.autor) ? ev.autor : undefined);
        a.eventos.push(ev);
        if (ev.tipo === "etapa") {
          a.tarefa = ev.texto;
          a.padrao = !!ev.dados?.padrao;
          const versao = ev.dados?.versao as { n?: unknown; total?: unknown } | undefined;
          if (typeof versao?.n === "number" && typeof versao.total === "number") a.versao = { n: versao.n, total: versao.total };
          if (ev.dados?.escolhe === true) a.escolhe = true;
          a.tentativa = Number(ev.dados?.tentativa ?? 1);
          a.inicio = ev.em;
          a.fim = undefined;
          a.status = "trabalhando";
        } else {
          a.fim = ev.em;
          a.status = "feito";
          a.via = via(ev);
          a.escolha = typeof ev.dados?.escolha === "string" ? ev.dados.escolha : undefined;
          a.retomada = typeof ev.dados?.retomada === "string" ? ev.dados.retomada : undefined;
          a.escolhida = typeof ev.dados?.versao_escolhida === "string" ? ev.dados.versao_escolhida : undefined;
        }
        break;
      }
      case "ferramenta": {
        // O uso de uma ferramenta fica na linha da parte que usou (etapa 3).
        const a = id ? linhas.get(id) : undefined;
        if (a) a.eventos.push(ev);
        break;
      }
      case "nota": {
        // Etapa 27: a nota de uma etapa (a troca de IA, a retomada) fica na linha dela.
        const a = id ? linhas.get(id) : undefined;
        if (a) a.eventos.push(ev);
        break;
      }
      case "aprovacao_pedida":
      case "aprovado":
      case "ajuste": {
        if (!id) break;
        const nome = rotuloDoCanvas(id, ev.texto.split(": aprove")[0] || "Aprovação");
        const a = linhas.get(id) ?? nova(id, "aprovacao", nome);
        a.eventos.push(ev);
        if (ev.tipo === "aprovacao_pedida") {
          a.inicio = ev.em;
          a.fim = undefined;
          a.status = "esperando_voce";
        } else if (ev.tipo === "aprovado") {
          a.fim = ev.em;
          a.status = "feito";
          a.via = via(ev);
        } else {
          a.ajuste = ev.texto;
          a.via = via(ev);
          a.status = "pendente";
        }
        break;
      }
      case "concluida": {
        concluida = ev;
        const saidas = (ev.dados?.saidas ?? []) as { no_id: string; rotulo: string }[];
        for (const s of saidas) {
          const a = linhas.get(s.no_id) ?? nova(s.no_id, "saida", s.rotulo);
          a.status = "feito";
          a.fim = ev.em;
        }
        break;
      }
      case "cancelada":
        for (const a of linhas.values()) {
          if (a.status === "trabalhando" || a.status === "esperando_voce") a.status = "interrompido";
        }
        break;
      case "erro":
        problema = ev;
        break;
      default:
        break;
    }
  }

  // 3) Na execução aberta, quem manda no estado de cada etapa é o plano.
  for (const [id, status] of plano) {
    const a = linhas.get(id);
    if (a) a.status = status;
  }

  const atividades = [...linhas.values()];
  const aberta = ABERTAS.includes(rodada.estado);
  return {
    id: rodada.id,
    numero: rodada.numero,
    gatilho: rodada.gatilho,
    estado: problema && !aberta ? "erro" : rodada.estado,
    aberta,
    inicio: rodada.iniciada_em,
    fim: rodada.terminada_em,
    abertura,
    iniciadaPor,
    atividades,
    feitas: atividades.filter((a) => a.status === "feito").length,
    total: atividades.length,
    concluida,
    problema,
  };
}

/**
 * A conversa pronta para desenhar: blocos de execução no lugar onde cada execução começou,
 * e os eventos soltos (tarefa criada, agendamento, notas, horários perdidos) entre eles.
 */
export function montarConversa(
  vida: VidaTarefa,
  tarefa: TarefaHud,
): ItemConversa[] {
  const rodadas = new Map(vida.rodadas.map((r) => [r.id, r]));
  const porExecucao = new Map<string, Evento[]>();
  for (const ev of vida.eventos) {
    if (ev.execucao_id && rodadas.has(ev.execucao_id)) {
      const lista = porExecucao.get(ev.execucao_id) ?? [];
      lista.push(ev);
      porExecucao.set(ev.execucao_id, lista);
    }
  }
  const itens: ItemConversa[] = [];
  const postos = new Set<string>();
  for (const ev of vida.eventos) {
    const id = ev.execucao_id;
    if (id && rodadas.has(id)) {
      if (postos.has(id)) continue;
      postos.add(id);
      itens.push({ tipo: "execucao", bloco: montarBloco(rodadas.get(id)!, porExecucao.get(id)!, vida, tarefa) });
    } else {
      itens.push({ tipo: "evento", evento: ev });
    }
  }
  return itens;
}

/** A execução aberta, resumida (para o menu e o cabeçalho da tarefa). */
export function blocoAberto(vida: VidaTarefa | undefined, tarefa: TarefaHud): BlocoExecucao | undefined {
  if (!vida) return undefined;
  const aberta = vida.rodadas.findLast((r) => ABERTAS.includes(r.estado));
  if (!aberta) return undefined;
  const eventos = vida.eventos.filter((e) => e.execucao_id === aberta.id);
  return montarBloco(aberta, eventos, vida, tarefa);
}

/** "45s", "3 min", "1 h 05 min". */
export function duracao(inicio: string, fim: string | Date): string {
  const ms = Math.max(0, (typeof fim === "string" ? new Date(fim) : fim).getTime() - new Date(inicio).getTime());
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** A frase do carregamento: o que está acontecendo agora nesta execução. */
export function fraseDoMomento(bloco: BlocoExecucao): string {
  const esperando = bloco.atividades.find((a) => a.status === "esperando_voce");
  if (esperando?.tipo === "entrada") return `Esperando o material: ${esperando.nome}`;
  if (esperando?.tipo === "aprovacao") return `Esperando sua aprovação: ${esperando.nome}`;
  // Etapa 22: a revisão não liberou e espera a pessoa decidir.
  if (esperando?.tipo === "parte") return `A revisão não liberou: decida como seguir`;
  const trabalhando = bloco.atividades.filter((a) => a.status === "trabalhando");
  if (trabalhando.length === 1) return `Trabalhando: ${trabalhando[0]!.nome}`;
  if (trabalhando.length > 1) {
    const nomes = trabalhando.map((a) => a.nome);
    return `Trabalhando em ${nomes.length} partes: ${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
  }
  return "Preparando a próxima etapa";
}

/**
 * D53: a etapa numa linha, para a pessoa ver o que a IA está fazendo (como num chat de IA),
 * e não a instrução inteira que ele recebeu (com as regras internas da revisão e do envio).
 */
export function resumoDaEtapa(tarefa: string | undefined, pedido?: string): string | undefined {
  // O pedido avulso tem uma instrução genérica ("Atenda ao pedido…"): o que ele faz é o pedido.
  if (pedido?.trim() && (!tarefa?.trim() || tarefa.trim() === INSTRUCAO_AVULSA)) return resumoDaEtapa(assuntoDoPedido(pedido) ?? pedido);
  if (tarefa?.trim() === INSTRUCAO_AVULSA) return undefined;
  const texto = tarefa?.split(/\n\s*\n/)[0]?.replace(/\s+/g, " ").trim();
  if (!texto) return undefined;
  // Até o fim da primeira frase ou dos dois-pontos que abrem a explicação.
  const corte = texto.search(/[.:;!?](\s|$)/);
  const frase = (corte > 12 ? texto.slice(0, corte) : texto).trim();
  return frase.length > 110 ? `${frase.slice(0, 107).trimEnd()}…` : frase;
}
