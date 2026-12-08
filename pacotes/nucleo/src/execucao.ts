/**
 * Máquina de execução. Não chama IA nenhuma: só sabe qual é a próxima tarefa, guarda o
 * que cada agente entregou e para nas aprovações. Quem faz o trabalho é a IA anfitriã
 * (Claude, Gemini, ChatGPT...) chamando, em laço:
 *
 *   proximaEtapa → (a IA trabalha como aquele agente) → entregar → proximaEtapa → ...
 *
 * Todas as funções são puras: recebem uma Execucao e devolvem outra, sem alterar a original.
 * Isso deixa o estado fácil de salvar, testar e retomar em outro chat ou em outra IA.
 */
import type { Catalogo } from "./catalogo";
import { descendentes, mapearLigacoes, nomeDoNo, validarPlanta } from "./compilador";
import type { Execucao, No, Passo, Planta, Roteiro, StatusPasso } from "./esquema";
import { ErroHub } from "./erros";
import { tarefaDoBloco } from "./equipe";
import type { Formato } from "./formatos";
import { type EntradaRecebida, montarInstrucoes, montarPedido, type TextoMontado } from "./montador";
import { partesDoNo, versaoPossivel } from "./orquestracao";
import { skillsDoAgente } from "./skills";
import { origemDaVersao } from "./variasIas";

/** Uma etapa: o que um agente precisa fazer agora, com as instruções montadas. */
export interface Etapa {
  no_id: string;
  /** 1 na primeira vez; sobe a cada ajuste pedido. */
  tentativa: number;
  agente: { id: string; nome: string; cargo: string; icone: string };
  /** O que o agente faz nesta etapa: a instrução do bloco ou o trabalho de sempre do cargo. */
  tarefa: string;
  /** true quando o bloco não tem instrução específica (vale o trabalho de sempre). */
  padrao: boolean;
  /** Quem o agente é (estável entre tarefas). */
  instrucoes: TextoMontado;
  /** O que fazer agora, com o material recebido. */
  pedido: TextoMontado;
}

export interface PedidoAprovacao {
  no_id: string;
  rotulo: string;
  /** Quem produziu o que está sendo aprovado. */
  de: string;
  conteudo: string;
}

export interface SaidaFinal {
  no_id: string;
  rotulo: string;
  formato: "texto" | "email" | "planilha" | "documento";
  conteudo: string;
  /** Para quem mandar por e-mail, quando o bloco de saída pede. */
  enviar_para?: string;
}

export type Resposta =
  | { tipo: "etapa"; etapa: Etapa }
  | { tipo: "aguardando_aprovacao"; aprovacoes: PedidoAprovacao[] }
  | { tipo: "concluida"; saidas: SaidaFinal[] };

export interface Situacao {
  no_id: string;
  tipo: No["tipo"];
  nome: string;
  status: StatusPasso;
  entregas: number;
}

/**
 * Em que formato a entrega de um agente vai parar: segue as ligações passando por
 * aprovações até chegar a uma saída. Se chega a outro agente, não há formato a pedir.
 */
export function formatoDaEntrega(planta: Pick<Planta, "fluxo">, noId: string): Formato | undefined {
  const nos = new Map(planta.fluxo.nos.map((n) => [n.id, n]));
  const { sucessores } = mapearLigacoes(planta as Planta);
  const achados = new Set<Formato>();
  const vistos = new Set<string>();
  const fila = [...(sucessores.get(noId) ?? [])];
  while (fila.length) {
    const atual = fila.shift()!;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    const n = nos.get(atual);
    if (n?.tipo === "saida") achados.add(n.formato);
    else if (n?.tipo === "aprovacao") fila.push(...(sucessores.get(atual) ?? []));
  }
  return (["planilha", "email", "documento"] as const).find((f) => achados.has(f));
}

// ───────────────────────────── contexto interno ─────────────────────────────

function contexto(ex: Execucao, catalogo?: Catalogo) {
  const { planta } = ex;
  const nos = new Map(planta.fluxo.nos.map((n) => [n.id, n]));
  const { antecessores, sucessores } = mapearLigacoes(planta);

  const no = (id: string): No => {
    const n = nos.get(id);
    if (!n) throw new ErroHub(`O bloco "${id}" não existe nesta execução.`);
    return n;
  };
  const passo = (id: string): Passo => {
    const p = ex.passos[id];
    if (!p) throw new ErroHub(`O bloco "${id}" não existe nesta execução.`);
    return p;
  };
  const antes = (id: string) => antecessores.get(id) ?? [];

  const cargoDe = (agenteId: string) => {
    const agente = planta.agentes.find((a) => a.id === agenteId);
    if (!agente) throw new ErroHub(`O agente "${agenteId}" não está na equipe.`);
    const arquetipo = catalogo?.get(agente.arquetipo);
    if (catalogo && !arquetipo) throw new ErroHub(`O cargo "${agente.arquetipo}" não está no catálogo.`);
    return { agente, arquetipo };
  };

  /** Rótulo de quem produziu o conteúdo do bloco `id`. */
  const origemDe = (id: string): string => {
    const n = no(id);
    switch (n.tipo) {
      case "agente": {
        const { agente, arquetipo } = cargoDe(n.agente_id);
        // Etapa 26: a versão diz qual é e com que IA foi feita (o Hex precisa saber para escolher).
        return origemDaVersao(arquetipo ? `${agente.nome} (${arquetipo.nome})` : agente.nome, n);
      }
      case "aprovacao": {
        const [origem] = antes(id);
        return origem ? `${origemDe(origem)}, aprovado por você` : n.rotulo;
      }
      default:
        return n.rotulo;
    }
  };

  const entradasPara = (id: string): EntradaRecebida[] =>
    antes(id).map((a) => ({ origem: origemDe(a), conteudo: passo(a).resultado ?? "" }));

  const etapa = (id: string): Etapa => {
    const n = no(id);
    if (n.tipo !== "agente") throw new ErroHub(`"${nomeDoNo(n, planta)}" não é um agente.`);
    const { agente, arquetipo } = cargoDe(n.agente_id);
    if (!arquetipo) throw new ErroHub("O catálogo de cargos é necessário para montar a tarefa.");
    const p = passo(id);
    return {
      no_id: id,
      tentativa: p.entregas + 1,
      agente: { id: agente.id, nome: agente.nome, cargo: arquetipo.nome, icone: arquetipo.icone },
      tarefa: tarefaDoBloco(n, arquetipo),
      padrao: !n.tarefa.trim(),
      instrucoes: montarInstrucoes(arquetipo, agente, planta.caderno, catalogo ? skillsDoAgente(catalogo, agente) : []),
      pedido: montarPedido({
        tarefa: tarefaDoBloco(n, arquetipo),
        entradas: entradasPara(id),
        ajustes: p.ajustes,
        anterior: p.anterior,
        checklist: arquetipo.checklist,
        formato: formatoDaEntrega(planta, id),
        roteiro: ex.roteiro,
        conversa: ex.conversa,
        // D38: no fluxo da equipe, cada bloco faz só a etapa dele do roteiro.
        // Etapa 26: a versão faz a mesma parte do bloco de origem.
        partes: ex.roteiro ? partesDoNo(ex.roteiro, n.versao_de?.de ?? id) : undefined,
        // D44: quem envia o e-mail sozinho é quem tem a ferramenta (desde a D50, também no Codex,
        // que recebe as ferramentas do hub). Os outros entregam, e o hub envia com a confirmação.
        envia: arquetipo.ferramentas.includes("enviar_email"),
        quem: (cargo) => {
          const a = planta.agentes.find((x) => x.arquetipo === cargo);
          const c = catalogo?.get(cargo);
          return a ? (c ? `${a.nome} (${c.nome})` : a.nome) : (c ? `${c.personagem.nome} (${c.nome})` : cargo);
        },
      }),
    };
  };

  const pedidoAprovacao = (id: string): PedidoAprovacao => {
    // Etapa 22: a revisão segurada espera a pessoa com o texto dela mesma (as notas).
    if (no(id).tipo === "agente") {
      return { no_id: id, rotulo: nomeDoNo(no(id), planta), de: origemDe(id), conteudo: passo(id).resultado ?? "" };
    }
    const [origem] = antes(id);
    return {
      no_id: id,
      rotulo: nomeDoNo(no(id), planta),
      de: origem ? origemDe(origem) : "",
      conteudo: origem ? (passo(origem).resultado ?? "") : "",
    };
  };

  /**
   * Etapa 22: quem fez o trabalho que a revisão `id` confere: os agentes antes dela que nenhum
   * outro agente antes dela usou (os últimos a mexer no material).
   */
  const produtores = (id: string): string[] => {
    const agentes = antes(id).filter((a) => no(a).tipo === "agente");
    return agentes.filter((a) => !agentes.some((b) => b !== a && antes(b).includes(a)));
  };

  return { planta, no, passo, antes, sucessores, entradasPara, etapa, pedidoAprovacao, produtores, origemDe };
}

/** Junta o que chega numa saída. Com uma origem só, o conteúdo vai puro. */
function juntar(entradas: readonly EntradaRecebida[]): string {
  if (entradas.length === 1) return entradas[0]?.conteudo ?? "";
  return entradas.map((e) => `### ${e.origem}\n${e.conteudo}`).join("\n\n");
}

function saidasFinais(ex: Execucao): SaidaFinal[] {
  return ex.planta.fluxo.nos.flatMap((n) =>
    n.tipo === "saida"
      ? [
          {
            no_id: n.id,
            rotulo: n.rotulo,
            formato: n.formato,
            conteudo: ex.passos[n.id]?.resultado ?? "",
            ...(n.enviar_para?.trim() ? { enviar_para: n.enviar_para.trim() } : {}),
          },
        ]
      : [],
  );
}

function exigirEmAndamento(ex: Execucao) {
  if (ex.estado === "concluida") throw new ErroHub("Esta execução já terminou.");
  if (ex.estado === "cancelada") throw new ErroHub("Esta execução foi cancelada.");
}

// ───────────────────────────── API pública ─────────────────────────────

/**
 * Começa uma execução. `entradas` traz o conteúdo de cada bloco de entrada: { id_do_bloco: texto }.
 * Recusa planta com erro ou entrada vazia, listando tudo o que falta de uma vez.
 */
export function iniciarExecucao(
  planta: Planta,
  entradas: Readonly<Record<string, string>>,
  catalogo: Catalogo,
  opcoes: { id?: string; agora?: string; roteiro?: Roteiro | undefined; paralelas?: number | undefined; conversa?: string | undefined } = {},
): Execucao {
  const validacao = validarPlanta(planta, catalogo);
  if (!validacao.plano) {
    throw new ErroHub(
      "A planta tem problemas e não pode ser executada.",
      validacao.problemas.filter((p) => p.nivel === "erro").map((p) => p.mensagem),
    );
  }
  const vazias = planta.fluxo.nos.filter((n) => n.tipo === "entrada" && !entradas[n.id]?.trim());
  if (vazias.length) {
    throw new ErroHub(
      "Preencha as entradas antes de executar.",
      vazias.map((n) => `"${nomeDoNo(n, planta)}" está vazia`),
    );
  }

  const passos: Record<string, Passo> = {};
  for (const n of planta.fluxo.nos) {
    passos[n.id] =
      n.tipo === "entrada"
        ? { status: "concluido", resultado: entradas[n.id]?.trim() ?? "", ajustes: [], entregas: 0 }
        : { status: "pendente", ajustes: [], entregas: 0 };
  }

  return {
    versao: 1,
    id: opcoes.id ?? crypto.randomUUID(),
    iniciada_em: opcoes.agora ?? new Date().toISOString(),
    estado: "em_andamento",
    planta: structuredClone(planta),
    ordem: validacao.plano.ordem,
    passos,
    ...(opcoes.roteiro ? { roteiro: opcoes.roteiro } : {}),
    ...(opcoes.paralelas && opcoes.paralelas > 1 ? { paralelas: Math.min(8, Math.floor(opcoes.paralelas)) } : {}),
    ...(opcoes.conversa?.trim() ? { conversa: opcoes.conversa.trim() } : {}),
  };
}

/**
 * O que fazer agora. Pode ser chamada quantas vezes quiser: se há uma etapa em andamento,
 * devolve a mesma de novo (é assim que um chat que caiu retoma de onde parou).
 *
 * Enquanto uma aprovação espera o usuário, os outros ramos do fluxo continuam andando.
 *
 * Etapas em paralelo (D38): com `paralelas` maior que 1 na execução, ramos independentes
 * começam juntos, até esse limite. A resposta traz a primeira em andamento; todas estão em
 * `etapasEmAndamento`. Com 1 (o padrão), é uma de cada vez, como sempre foi.
 */
export function proximaEtapa(execucao: Execucao, catalogo: Catalogo): { execucao: Execucao; resposta: Resposta } {
  const ex = structuredClone(execucao);
  if (ex.estado === "concluida") return { execucao: ex, resposta: { tipo: "concluida", saidas: saidasFinais(ex) } };
  exigirEmAndamento(ex);

  const ctx = contexto(ex, catalogo);
  const limite = Math.max(1, ex.paralelas ?? 1);
  let ocupadas = ex.ordem.filter((id) => ctx.passo(id).status === "em_andamento").length;

  while (ocupadas < limite) {
    const pronto = ex.ordem.find(
      (id) => ctx.passo(id).status === "pendente" && ctx.antes(id).every((a) => ctx.passo(a).status === "concluido"),
    );
    if (!pronto) break;

    const p = ctx.passo(pronto);
    const n = ctx.no(pronto);
    if (n.tipo === "agente") {
      p.status = "em_andamento";
      ocupadas++;
    } else if (n.tipo === "aprovacao") {
      p.status = "aguardando_aprovacao";
    } else if (n.tipo === "saida") {
      p.status = "concluido";
      p.resultado = juntar(ctx.entradasPara(pronto));
    } else {
      throw new ErroHub(`A entrada "${n.rotulo}" deveria ter começado preenchida.`);
    }
  }

  const emAndamento = ex.ordem.find((id) => ctx.passo(id).status === "em_andamento");
  if (emAndamento) return { execucao: ex, resposta: { tipo: "etapa", etapa: ctx.etapa(emAndamento) } };

  const aguardando = ex.ordem.filter((id) => ctx.passo(id).status === "aguardando_aprovacao");
  if (aguardando.length) {
    return { execucao: ex, resposta: { tipo: "aguardando_aprovacao", aprovacoes: aguardando.map(ctx.pedidoAprovacao) } };
  }
  if (ex.ordem.every((id) => ctx.passo(id).status === "concluido")) {
    ex.estado = "concluida";
    return { execucao: ex, resposta: { tipo: "concluida", saidas: saidasFinais(ex) } };
  }
  throw new ErroHub("A execução travou: há blocos esperando algo que nunca vai acontecer.");
}

/** Todas as etapas em andamento agora, na ordem do fluxo (mais de uma quando há ramos em paralelo). */
export function etapasEmAndamento(execucao: Execucao, catalogo: Catalogo): Etapa[] {
  if (execucao.estado !== "em_andamento") return [];
  const ctx = contexto(execucao, catalogo);
  return execucao.ordem.filter((id) => ctx.passo(id).status === "em_andamento").map(ctx.etapa);
}

/** Registra o que o agente produziu na etapa em andamento. */
export function entregar(execucao: Execucao, noId: string, resultado: string): Execucao {
  exigirEmAndamento(execucao);
  const ex = structuredClone(execucao);
  const ctx = contexto(ex);
  const p = ctx.passo(noId);
  if (p.status !== "em_andamento") {
    throw new ErroHub(
      `Não há etapa em andamento em "${nomeDoNo(ctx.no(noId), ex.planta)}". ` +
        "Ela pode ter sido reiniciada por um ajuste. Peça a próxima etapa.",
    );
  }
  if (!resultado.trim()) throw new ErroHub("A entrega está vazia.");
  p.status = "concluido";
  p.resultado = resultado.trim();
  p.entregas += 1;
  return ex;
}

/** Etapa 22: quem fez o trabalho que a revisão confere (para o hub devolver e para o texto). */
export function produtoresDaRevisao(execucao: Execucao, noId: string): string[] {
  return contexto(execucao).produtores(noId);
}

/**
 * Etapa 22: a revisão pediu ajuste e o hub devolve o trabalho a quem fez, sem a pessoa copiar
 * nada. Cada um refaz com o ajuste (e a versão anterior); tudo o que dependia volta a pendente,
 * inclusive a própria revisão, que confere de novo. Sem ninguém antes dela, a revisão refaz.
 * `contar`: conta como volta automática (a resposta da pessoa não conta).
 */
export function devolverPelaRevisao(
  execucao: Execucao,
  noId: string,
  ajuste: string | ((produtor: string) => string),
  contar = true,
): Execucao {
  exigirEmAndamento(execucao);
  const ex = structuredClone(execucao);
  const ctx = contexto(ex);
  const revisao = ctx.passo(noId);
  if (ctx.no(noId).tipo !== "agente" || (revisao.status !== "concluido" && revisao.status !== "aguardando_aprovacao")) {
    throw new ErroHub(`"${nomeDoNo(ctx.no(noId), ex.planta)}" não tem revisão para devolver.`);
  }
  const voltas = (revisao.voltas ?? 0) + (contar ? 1 : 0);
  const produtores = ctx.produtores(noId);
  for (const origem of produtores.length ? produtores : [noId]) {
    for (const id of descendentes(origem, ctx.sucessores)) {
      const d = ctx.passo(id);
      d.status = "pendente";
      delete d.resultado;
    }
    const p = ctx.passo(origem);
    if (p.resultado !== undefined) p.anterior = p.resultado;
    delete p.resultado;
    p.status = "pendente";
    p.ajustes.push(typeof ajuste === "string" ? ajuste : ajuste(origem));
  }
  ctx.passo(noId).voltas = voltas;
  return ex;
}

/** Etapa 22: a revisão não liberou e as voltas acabaram: ela espera a decisão da pessoa. */
export function segurarRevisao(execucao: Execucao, noId: string): Execucao {
  exigirEmAndamento(execucao);
  const ex = structuredClone(execucao);
  const ctx = contexto(ex);
  const p = ctx.passo(noId);
  if (ctx.no(noId).tipo !== "agente" || p.status !== "concluido") {
    throw new ErroHub(`"${nomeDoNo(ctx.no(noId), ex.planta)}" não tem revisão entregue para segurar.`);
  }
  p.status = "aguardando_aprovacao";
  return ex;
}

/** O que fica no lugar do que vinha depois da revisão, quando a pessoa decide não seguir. */
export const NAO_SEGUIU = "Não enviado: você decidiu parar depois da revisão. O material está no resultado.";

/**
 * Decisão do usuário numa aprovação.
 * - "aprovar": o conteúdo segue adiante.
 * - "ajustar": o agente refaz com o comentário; tudo que dependia dele volta a pendente,
 *   inclusive ramos que já tinham usado a versão antiga.
 *
 * Etapa 22, na revisão segurada (um agente esperando a pessoa):
 * - "aprovar": segue com a versão que a revisão disse que pode sair (ou, sem ela, o trabalho como está);
 * - "ajustar": a resposta da pessoa volta para quem fez o trabalho (como `devolverPelaRevisao`);
 * - "encerrar": não segue: o que vinha depois (o envio) fica como não enviado.
 */
export function decidir(
  execucao: Execucao,
  noId: string,
  decisao: "aprovar" | "ajustar" | "encerrar",
  comentario = "",
): Execucao {
  exigirEmAndamento(execucao);
  const ex = structuredClone(execucao);
  const ctx = contexto(ex);
  const n = ctx.no(noId);
  const p = ctx.passo(noId);
  if (n.tipo === "agente" && p.status === "aguardando_aprovacao") {
    if (decisao === "ajustar") {
      if (!comentario.trim()) throw new ErroHub("Diga o que falta para a equipe refazer.");
      return devolverPelaRevisao(ex, noId, comentario.trim(), false);
    }
    // O melhor material que há: a versão que a revisão disse que pode sair, ou o trabalho como está.
    const versao =
      versaoPossivel(p.resultado ?? "") ??
      juntar(ctx.produtores(noId).map((id) => ({ origem: ctx.origemDe(id), conteudo: ctx.passo(id).resultado ?? "" }))).trim();
    if (decisao === "encerrar") {
      // O resultado da tarefa (que vem da revisão) fica com o material; o que vinha depois não acontece.
      p.status = "concluido";
      if (versao) p.resultado = versao;
      for (const id of descendentes(noId, ctx.sucessores)) {
        if (ctx.no(id).tipo === "saida") continue;
        const d = ctx.passo(id);
        d.status = "concluido";
        d.resultado = NAO_SEGUIU;
      }
      return ex;
    }
    if (!versao) throw new ErroHub("A revisão não deixou uma versão que possa sair. Responda o que falta ou pare sem enviar.");
    p.status = "concluido";
    p.resultado = versao;
    return ex;
  }
  if (decisao === "encerrar") throw new ErroHub("Parar sem enviar só vale para a revisão que está esperando você.");
  if (n.tipo !== "aprovacao" || p.status !== "aguardando_aprovacao") {
    throw new ErroHub(`"${nomeDoNo(n, ex.planta)}" não está esperando aprovação.`);
  }
  const [origem] = ctx.antes(noId);
  if (!origem) throw new ErroHub(`A aprovação "${n.rotulo}" não está ligada a nenhum agente.`);
  const anterior = ctx.passo(origem);

  if (decisao === "aprovar") {
    p.status = "concluido";
    p.resultado = anterior.resultado ?? "";
    return ex;
  }

  const motivo = comentario.trim();
  if (!motivo) throw new ErroHub("Diga o que precisa mudar para o agente refazer.");
  for (const id of descendentes(origem, ctx.sucessores)) {
    const d = ctx.passo(id);
    d.status = "pendente";
    delete d.resultado;
  }
  if (anterior.resultado !== undefined) anterior.anterior = anterior.resultado;
  delete anterior.resultado;
  anterior.status = "pendente";
  anterior.ajustes.push(motivo);
  return ex;
}

/** Interrompe a execução. Depois disso, ela só pode ser consultada. */
export function cancelarExecucao(execucao: Execucao): Execucao {
  exigirEmAndamento(execucao);
  return { ...structuredClone(execucao), estado: "cancelada" };
}

/** Foto de cada bloco, na ordem de execução. Para o painel e para a tool "status". */
export function situacao(execucao: Execucao): Situacao[] {
  const ctx = contexto(execucao);
  return execucao.ordem.map((id) => {
    const n = ctx.no(id);
    const p = ctx.passo(id);
    return { no_id: id, tipo: n.tipo, nome: nomeDoNo(n, execucao.planta), status: p.status, entregas: p.entregas };
  });
}
