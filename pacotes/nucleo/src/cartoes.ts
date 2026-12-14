/**
 * Etapa 31 (wireframe v0.2, §7): os cartões de operação. Cada uso de ferramenta numa etapa vira um
 * cartão na conversa, com o tipo, o estado, o agente, a IA, a ferramenta, um resumo e os detalhes
 * recolhidos. O cartão muda no lugar: enquanto roda ou espera a pessoa, ele vem do estado ao vivo
 * do hub; quando termina, do evento gravado. Nada de uma mensagem nova a cada mudança.
 *
 * Os estados do §7:
 * - pendente: na fila (a etapa espera a vez da IA);
 * - preparando: o agente monta algo que vai sair do hub (o e-mail, a issue) antes de pedir;
 * - executando: a ferramenta está rodando;
 * - aguardando aprovação: espera a pessoa (fica à vista até a decisão);
 * - concluído, falhou, cancelado (a pessoa negou ou parou) e bloqueado (a política não deixou).
 */
import type { Evento } from "./esquema";

export type TipoDeOperacao = "terminal" | "arquivos" | "pesquisa" | "dados" | "integracao" | "delegacao" | "aprovacao" | "testes" | "entrega";

export type EstadoDaOperacao = "pendente" | "preparando" | "executando" | "aguardando_aprovacao" | "concluido" | "falhou" | "cancelado" | "bloqueado";

export const TIPOS_DE_OPERACAO: Readonly<Record<TipoDeOperacao, string>> = {
  terminal: "Terminal",
  arquivos: "Alteração de arquivos",
  pesquisa: "Pesquisa",
  dados: "Leitura de dados",
  integracao: "Integração externa",
  delegacao: "Delegação",
  aprovacao: "Aprovação",
  testes: "Testes",
  entrega: "Entrega",
};

export const ESTADOS_DA_OPERACAO: Readonly<Record<EstadoDaOperacao, string>> = {
  pendente: "Na fila",
  preparando: "Preparando",
  executando: "Executando",
  aguardando_aprovacao: "Esperando você",
  concluido: "Concluído",
  falhou: "Falhou",
  cancelado: "Cancelado",
  bloqueado: "Bloqueado",
};

/** O nome de cada ferramenta do hub, como o cartão mostra. */
const NOMES: Readonly<Record<string, string>> = {
  ler_arquivo: "Ler arquivo",
  listar_pasta: "Ver a pasta",
  salvar_arquivo: "Salvar arquivo",
  consultar_dados: "Consultar dados",
  fazer_grafico: "Fazer gráfico",
  ler_codigo: "Ler código",
  buscar_codigo: "Buscar no código",
  editar_codigo: "Editar código",
  terminal: "Terminal",
  git: "Git",
  github: "GitHub",
  enviar_email: "Enviar e-mail",
  buscar_web: "Pesquisar na web",
  ler_pagina: "Ler página",
  pedir_ajuda: "Pedir ajuda",
  atualizar_projeto: "Atualizar o projeto",
  buscar_no_projeto: "Buscar no projeto",
  usar_skill: "Usar uma skill",
  codex: "Codex",
};

const GOOGLE: Readonly<Record<string, string>> = { gmail: "Gmail", agenda: "Agenda", drive: "Drive" };

/** "Salvar arquivo", "Gmail · send_message", "Notion · buscar". */
export function nomeDaOperacao(ferramenta: string): string {
  if (ferramenta.startsWith("google__")) {
    const [, servico = "", nome = ""] = ferramenta.split("__");
    return `${GOOGLE[servico] ?? "Google"} · ${nome}`;
  }
  if (ferramenta.startsWith("mcp__")) {
    const partes = ferramenta.split("__");
    return `${partes[1] ?? "MCP"} · ${partes.slice(2).join("__")}`;
  }
  return NOMES[ferramenta] ?? ferramenta;
}

/** Um comando que roda testes (npm test, pytest, vitest, cargo test, go test...). */
const ehTeste = (comando: string) => /\b(test|tests|pytest|vitest|jest|mocha|unittest|rspec|phpunit)\b/i.test(comando);

/** O tipo de uma operação, pela ferramenta (e pelo comando, no terminal). */
export function tipoDaOperacao(ferramenta: string, comando?: string): TipoDeOperacao {
  if (ferramenta === "terminal") return comando && ehTeste(comando) ? "testes" : "terminal";
  if (ferramenta === "pedir_ajuda") return "delegacao";
  if (ferramenta === "codex") return "aprovacao";
  if (["salvar_arquivo", "editar_codigo", "atualizar_projeto", "git"].includes(ferramenta)) return "arquivos";
  if (["buscar_web", "ler_pagina", "buscar_no_projeto"].includes(ferramenta)) return "pesquisa";
  if (["ler_arquivo", "listar_pasta", "ler_codigo", "buscar_codigo", "consultar_dados", "fazer_grafico", "usar_skill"].includes(ferramenta)) return "dados";
  return "integracao";
}

/** As ferramentas que montam algo para sair do hub e pedem antes de enviar (o estado "preparando"). */
const PREPARAM = new Set(["enviar_email", "github"]);

export interface CartaoDeOperacao {
  /** O id do evento (o cartão gravado) ou "vivo" (o que roda agora). */
  id: string;
  tipo: TipoDeOperacao;
  estado: EstadoDaOperacao;
  ferramenta: string;
  /** "Salvar arquivo", "Pesquisar na web". */
  nome: string;
  /** A primeira linha do que aconteceu. */
  resumo: string;
  /** O resto (o diff, a saída do comando, os parâmetros), para os detalhes. */
  detalhes: { rotulo: string; texto: string }[];
  /** O arquivo, o endereço, a consulta. */
  alvo?: string | undefined;
  /** A IA que fez ("Groq · llama"). */
  via?: string | undefined;
  /** Como a permissão foi: "você permitiu", "seguiu pela aprovação de antes", "você negou". */
  permissao?: string | undefined;
  /** Um arquivo para abrir no visualizador. */
  arquivo?: string | undefined;
  em: string;
  /** Aberto de saída: pede uma decisão ou deu erro. */
  aberto: boolean;
}

const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

/** O estado de um uso gravado. */
function estadoDoUso(dados: Record<string, unknown> | undefined): EstadoDaOperacao {
  if (dados?.ok !== false) return "concluido";
  if (dados.bloqueada === true) return "bloqueado";
  const permissao = dados.permissao as { resposta?: unknown } | undefined;
  if (permissao?.resposta === false || dados.interrompida === true) return "cancelado";
  return "falhou";
}

const PERMISSAO: Readonly<Record<string, string>> = { true: "Você permitiu", false: "Você não permitiu", antes: "Seguiu pela aprovação de antes" };

/** O cartão de um uso de ferramenta gravado na conversa (evento "ferramenta"). */
export function cartaoDoUso(evento: Pick<Evento, "id" | "em" | "texto" | "dados">): CartaoDeOperacao {
  const dados = evento.dados ?? {};
  const ferramenta = texto(dados.ferramenta) ?? "ferramenta";
  const [primeira = "", ...resto] = evento.texto.split("\n");
  const estado = estadoDoUso(dados);
  const comando = /`([^`]+)`/.exec(primeira)?.[1];
  const detalhes: CartaoDeOperacao["detalhes"] = [];
  if (resto.join("\n").trim()) detalhes.push({ rotulo: ferramenta === "editar_codigo" || ferramenta === "git" ? "Diff" : "Mais", texto: resto.join("\n") });
  if (texto(dados.saida)) detalhes.push({ rotulo: "Saída", texto: dados.saida as string });
  if (texto(dados.parametros)) detalhes.push({ rotulo: "Parâmetros", texto: dados.parametros as string });
  const permissao = dados.permissao as { resposta?: unknown } | undefined;
  return {
    id: evento.id,
    tipo: tipoDaOperacao(ferramenta, comando),
    estado,
    ferramenta,
    // Etapa 34: o uso de uma ferramenta própria da IA (o Edit do Claude Code) diz qual foi.
    nome: texto(dados.propria) ? `${nomeDaOperacao(ferramenta)} · ${dados.propria as string} (da própria IA)` : nomeDaOperacao(ferramenta),
    resumo: primeira,
    detalhes,
    alvo: texto(dados.caminho),
    via: texto(dados.via),
    permissao: permissao ? PERMISSAO[String(permissao.resposta)] : undefined,
    arquivo: texto(dados.arquivo),
    em: evento.em,
    // Um erro chama a atenção enquanto a etapa roda (a tela fecha depois que ela termina).
    aberto: estado === "falhou",
  };
}

/** O que o hub está fazendo agora na etapa (o trabalho ao vivo e o pedido de permissão). */
export interface OperacaoAoVivo {
  fase: "pensando" | "ferramenta" | "permissao" | "delegando" | string;
  ferramenta?: string | undefined;
  alvo?: string | undefined;
  /** O que a tela já diz ("Salvando o relatório.docx"). */
  frase: string;
  via?: string | undefined;
  desde: string;
  pedido?:
    | {
        ferramenta: string;
        caminho: string;
        motivo: string;
        detalhe?: string | undefined;
        alerta?: string | undefined;
      }
    | undefined;
}

/** O cartão do que roda agora, ou undefined (a IA só está pensando). */
export function cartaoAoVivo(vivo: OperacaoAoVivo): CartaoDeOperacao | undefined {
  if (vivo.pedido) {
    const ferramenta = vivo.pedido.ferramenta;
    return {
      id: "vivo",
      tipo: tipoDaOperacao(ferramenta, vivo.pedido.detalhe?.replace(/^\$ /, "")),
      estado: "aguardando_aprovacao",
      ferramenta,
      nome: nomeDaOperacao(ferramenta),
      resumo: vivo.frase,
      detalhes: [
        ...(vivo.pedido.detalhe ? [{ rotulo: "O que vai acontecer", texto: vivo.pedido.detalhe }] : []),
        { rotulo: "Por que pergunta", texto: vivo.pedido.motivo },
      ],
      alvo: vivo.pedido.caminho,
      via: vivo.via,
      em: vivo.desde,
      aberto: true,
    };
  }
  const ferramenta = vivo.fase === "delegando" ? "pedir_ajuda" : vivo.ferramenta;
  if ((vivo.fase !== "ferramenta" && vivo.fase !== "delegando") || !ferramenta) return undefined;
  return {
    id: "vivo",
    tipo: tipoDaOperacao(ferramenta),
    estado: PREPARAM.has(ferramenta) || ferramenta.startsWith("google__gmail__") ? "preparando" : "executando",
    ferramenta,
    nome: nomeDaOperacao(ferramenta),
    resumo: vivo.frase,
    detalhes: [],
    alvo: vivo.alvo,
    via: vivo.via,
    em: vivo.desde,
    aberto: false,
  };
}

/** Os cartões de uma etapa: os gravados, na ordem, e o de agora no fim (sem repetir). */
export function cartoesDaEtapa(eventos: readonly Pick<Evento, "id" | "em" | "tipo" | "texto" | "dados">[], vivo?: OperacaoAoVivo): CartaoDeOperacao[] {
  const gravados = eventos.filter((e) => e.tipo === "ferramenta").map(cartaoDoUso);
  const agora = vivo ? cartaoAoVivo(vivo) : undefined;
  return agora ? [...gravados, agora] : gravados;
}

/** Quantos cartões em cada estado (para o resumo "6 operações · 1 falhou"). */
export function contarEstados(cartoes: readonly CartaoDeOperacao[]): Partial<Record<EstadoDaOperacao, number>> {
  const conta: Partial<Record<EstadoDaOperacao, number>> = {};
  for (const c of cartoes) conta[c.estado] = (conta[c.estado] ?? 0) + 1;
  return conta;
}
