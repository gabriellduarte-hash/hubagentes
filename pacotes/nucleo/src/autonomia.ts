/**
 * Autonomia e aprovação prévia (Etapa 18, D54, D55). A autonomia é uma política do hub, não uma
 * instrução no prompt: quem decide se algo segue sem perguntar é o hub, antes de cada ferramenta.
 *
 * - **Categorias:** cada pedido de permissão é leitura, escrita, envio externo ou destrutivo.
 *   Destrutivo (um comando fora da lista segura do terminal) sempre pergunta; nunca vira aprovação
 *   prévia.
 * - **Aprovação prévia:** o que a pessoa já aprovou numa tarefa (o destinatário, o arquivo, o
 *   servidor) pode seguir sem perguntar, conforme a autonomia da tarefa:
 *   - reativo: nunca;
 *   - assistido (o padrão, D55): só nas execuções do agendamento (no horário, ninguém está olhando);
 *   - coordenado: em qualquer execução.
 * - **A regra da D55:** numa tarefa agendada, se uma execução teve todos os pedidos permitidos e
 *   terminou sem erro, o que foi permitido vira aprovação prévia; as próximas seguem sozinhas para
 *   esses mesmos itens. Um item novo pergunta. Uma execução com erro (ou com algo negado) desfaz o
 *   que foi aprendido: a seguinte volta a perguntar.
 */
import type { AprovacaoPrevia, Arquetipo, Autonomia, Evento, Tarefa, Vida } from "./esquema";

export type CategoriaDePedido = "leitura" | "escrita" | "envio" | "destrutiva";

export const NIVEIS_DE_AUTONOMIA: Record<Autonomia, { nome: string; descricao: string; disponivel: boolean }> = {
  reativo: {
    nome: "Reativo",
    descricao: "Trabalha só quando você pede. Não pede ajuda em outro tipo de trabalho e pergunta tudo o que sai do hub ou muda algo, sempre.",
    disponivel: true,
  },
  assistido: {
    nome: "Assistido",
    descricao:
      "O padrão. Prepara e sugere; o que sai do hub ou muda algo espera você. Numa tarefa agendada, o que você já aprovou segue sozinho no horário.",
    disponivel: true,
  },
  coordenado: {
    nome: "Coordenado",
    descricao: "O que você já aprovou numa tarefa segue sem perguntar em qualquer execução dela. O resto pergunta.",
    disponivel: true,
  },
  autonomo: {
    nome: "Autônomo",
    descricao: "Acompanha objetivos e decide dentro da política. Chega com as operações.",
    disponivel: false,
  },
};

/** A autonomia que vale: a da tarefa, se a pessoa escolheu; senão a da receita (D82). Autônomo ainda vale como coordenado. */
export function autonomiaDe(tarefa: Pick<Tarefa, "autonomia"> | undefined, receita: Pick<Arquetipo, "autonomia"> | undefined): Autonomia {
  const escolhida = tarefa?.autonomia ?? receita?.autonomia ?? "assistido";
  return escolhida === "autonomo" ? "coordenado" : escolhida;
}

export interface PedidoParaAutonomia {
  ferramenta: string;
  acao: string;
  /** O caminho, o destinatário ou o servidor (o `caminho` do pedido de permissão). */
  caminho: string;
  detalhe?: string | undefined;
  /** D36: algo merece atenção (um destinatário que não está no pedido): sempre pergunta. */
  alerta?: string | undefined;
}

/** A categoria de um pedido de permissão. */
export function categoriaDoPedido(p: Pick<PedidoParaAutonomia, "ferramenta" | "acao">): CategoriaDePedido {
  if (p.ferramenta === "terminal") return "destrutiva";
  if (p.ferramenta === "enviar_email" || p.ferramenta === "github" || p.ferramenta.startsWith("mcp__") || p.acao === "enviar") return "envio";
  if (p.acao === "ler" || p.acao === "listar") return "leitura";
  return "escrita";
}

const emails = (texto: string) => (texto.toLowerCase().match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []).sort();

/** Os itens de um pedido: um por destinatário no e-mail; senão, o caminho (e o detalhe no terminal). */
export function itensDoPedido(p: PedidoParaAutonomia): Pick<AprovacaoPrevia, "ferramenta" | "acao" | "alvo" | "detalhe">[] {
  if (p.ferramenta === "enviar_email") {
    const destinos = emails(p.caminho);
    return (destinos.length ? destinos : [p.caminho.trim().toLowerCase()]).map((alvo) => ({ ferramenta: p.ferramenta, acao: p.acao, alvo }));
  }
  return [{ ferramenta: p.ferramenta, acao: p.acao, alvo: p.caminho.trim(), ...(p.ferramenta === "terminal" && p.detalhe ? { detalhe: p.detalhe } : {}) }];
}

const mesmoItem = (a: Pick<AprovacaoPrevia, "ferramenta" | "acao" | "alvo" | "detalhe">, b: Pick<AprovacaoPrevia, "ferramenta" | "acao" | "alvo" | "detalhe">) =>
  a.ferramenta === b.ferramenta && a.acao === b.acao && a.alvo === b.alvo && (a.detalhe ?? "") === (b.detalhe ?? "");

/** As aprovações da tarefa: as da vida e o envio aprovado ao agendar (D53). */
export function aprovacoesDaTarefa(tarefa: Pick<Tarefa, "envio_aprovado">, vida: Pick<Vida, "aprovacoes"> | undefined): AprovacaoPrevia[] {
  const doAgendar: AprovacaoPrevia[] = (tarefa.envio_aprovado?.para ?? []).map((alvo) => ({
    ferramenta: "enviar_email",
    acao: "enviar",
    alvo: alvo.toLowerCase(),
    em: tarefa.envio_aprovado!.em,
    origem: "agendar",
  }));
  return [...doAgendar, ...(vida?.aprovacoes ?? [])];
}

/**
 * O pedido pode seguir sem perguntar? Só se a autonomia deixa nesta execução, o pedido não é
 * destrutivo nem tem alerta, e todos os itens dele já foram aprovados.
 */
export function aprovadoAntes(
  aprovacoes: readonly AprovacaoPrevia[],
  pedido: PedidoParaAutonomia,
  autonomia: Autonomia,
  doAgendamento: boolean,
): boolean {
  if (autonomia === "reativo" || (autonomia === "assistido" && !doAgendamento)) return false;
  if (pedido.alerta || categoriaDoPedido(pedido) === "destrutiva") return false;
  const itens = itensDoPedido(pedido);
  return itens.length > 0 && itens.every((i) => aprovacoes.some((a) => mesmoItem(a, i)));
}

/** O que um evento de ferramenta diz sobre a permissão pedida (gravado pelo hub em `dados.permissao`). */
export interface PermissaoRegistrada extends PedidoParaAutonomia {
  /** true: a pessoa permitiu; false: negou; "antes": seguiu pela aprovação prévia. */
  resposta: boolean | "antes";
}

const permissoesDa = (eventos: readonly Evento[], execucaoId: string): PermissaoRegistrada[] =>
  eventos.filter((e) => e.execucao_id === execucaoId && e.tipo === "ferramenta" && e.dados?.permissao).map((e) => e.dados!.permissao as PermissaoRegistrada);

export interface Aprendizado {
  aprovacoes: AprovacaoPrevia[];
  /** O que entrou e o que saiu, para a nota na conversa. */
  novas: AprovacaoPrevia[];
  desfeitas: AprovacaoPrevia[];
}

/**
 * Depois que uma execução de uma tarefa agendada termina: aprende (tudo permitido, sem erro) ou
 * desfaz o aprendido (erro, cancelada, algo negado). Sem pedidos de permissão, nada muda.
 */
export function aprenderAprovacoes(vida: Vida, execucaoId: string, agora: Date): Aprendizado {
  const atuais = vida.aprovacoes ?? [];
  const daExecucao = vida.eventos.filter((e) => e.execucao_id === execucaoId);
  const fim = daExecucao.findLast((e) => e.tipo === "concluida" || e.tipo === "cancelada");
  const permissoes = permissoesDa(vida.eventos, execucaoId);
  const comErro = !fim || fim.tipo === "cancelada" || daExecucao.some((e) => e.tipo === "erro");
  const negou = permissoes.some((p) => p.resposta === false);
  if (comErro || negou) {
    const desfeitas = atuais.filter((a) => a.origem === "primeira_execucao");
    return { aprovacoes: atuais.filter((a) => a.origem !== "primeira_execucao"), novas: [], desfeitas };
  }
  const novas: AprovacaoPrevia[] = [];
  for (const p of permissoes) {
    if (p.resposta !== true || p.alerta || categoriaDoPedido(p) === "destrutiva" || categoriaDoPedido(p) === "leitura") continue;
    for (const item of itensDoPedido(p)) {
      if ([...atuais, ...novas].some((a) => mesmoItem(a, item))) continue;
      novas.push({ ...item, em: agora.toISOString(), origem: "primeira_execucao", execucao_id: execucaoId });
    }
  }
  return { aprovacoes: [...atuais, ...novas], novas, desfeitas: [] };
}

/** "o envio para ana@x.com", "salvar em ~/relatorio.docx": como a conversa e a agenda mostram um item. */
export function descreverAprovacao(a: Pick<AprovacaoPrevia, "ferramenta" | "acao" | "alvo">): string {
  if (a.ferramenta === "enviar_email") return `o envio para ${a.alvo}`;
  if (a.ferramenta === "git") return `o commit em ${a.alvo}`;
  if (a.ferramenta === "github") return `o GitHub (${a.alvo})`;
  if (a.ferramenta.startsWith("mcp__")) return `a ferramenta ${a.ferramenta.split("__").at(-1)} (${a.alvo})`;
  if (a.acao === "escrever" || a.acao === "editar") return `salvar em ${a.alvo}`;
  return `${a.ferramenta} em ${a.alvo}`;
}
