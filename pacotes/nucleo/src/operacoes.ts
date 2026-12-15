/**
 * Operações e gatilhos (Etapa 19, D54, D55): uma responsabilidade contínua, que reage a
 * eventos sem gastar IA à toa. O hub confere os gatilhos (sem IA); a IA só entra quando a ação
 * pede (uma tarefa) ou quando um comando falha.
 *
 * - **Operação:** nome, objetivo, gatilho, regras, ação, ativa ou pausada (D82: sem agente dono).
 *   Etapa 38 (D96): para a pessoa, a operação é o gatilho de uma tarefa ("começa quando…"). Ela
 *   cria e vê o gatilho na própria tarefa; a operação fica por dentro, com o marcador e a janela.
 * - **Gatilhos:** arquivo novo ou mudado numa pasta; commit novo num repositório; execução de uma
 *   tarefa que terminou (ou falhou); falhas acima de um limite. O horário é o da tarefa (o
 *   agendamento): a página "Começam sozinhas" mostra os dois juntos.
 * - **Regras locais, antes de qualquer IA:** filtrar pelo nome do arquivo ou pelo ramo; não
 *   repetir o mesmo evento (o marcador); juntar os eventos de uma janela de tempo.
 * - **Ações:** rodar uma tarefa com o evento como material; ou verificar, que roda um comando (os
 *   testes) sem IA e só chama a tarefa de correção se ele falhar.
 */
import { z } from "zod";
import type { Agendamento, Tarefa } from "./esquema";
import type { Modelo } from "./modelos";

const texto = z.string().trim().min(1, "não pode ficar vazio");
const caminho = z.string().trim().min(1, "diga a pasta");

export const GatilhoDaOperacao = z.discriminatedUnion("tipo", [
  z.strictObject({
    tipo: z.literal("arquivo"),
    pasta: caminho,
    /** "*.csv", "pedido-*.xlsx"... Vazio: qualquer arquivo. */
    padrao: z.string().trim().default(""),
  }),
  z.strictObject({
    tipo: z.literal("commit"),
    repositorio: caminho,
    /** Vazio: o ramo em que o repositório está. */
    ramo: z.string().trim().default(""),
  }),
  z.strictObject({
    tipo: z.literal("execucao"),
    tarefa: texto,
    quando: z.enum(["concluida", "falhou", "qualquer"]).default("concluida"),
  }),
  z.strictObject({
    tipo: z.literal("limite"),
    /** Mais falhas de IA que isto nas últimas 24 horas. */
    falhas_acima_de: z.number().int().min(1).max(1000),
  }),
]);
export type GatilhoDaOperacao = z.infer<typeof GatilhoDaOperacao>;

export const AcaoDaOperacao = z.discriminatedUnion("tipo", [
  /** Roda a tarefa com o que aconteceu como material. */
  z.strictObject({ tipo: z.literal("tarefa"), tarefa: texto }),
  /**
   * Roda o comando (os testes) sem IA, na pasta do gatilho. Passou: só registra. Falhou: roda a
   * tarefa de correção, com a saída do comando; quando ela termina, verifica de novo.
   */
  z.strictObject({ tipo: z.literal("verificar"), comando: texto, tarefa_se_falhar: z.string().trim().optional() }),
]);
export type AcaoDaOperacao = z.infer<typeof AcaoDaOperacao>;

export const Operacao = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/),
  nome: texto,
  /** Para quê: o objetivo que a operação acompanha. */
  objetivo: z.string().trim().default(""),
  projeto: z.string().optional(),
  ativa: z.boolean().default(true),
  criada_em: texto,
  gatilho: GatilhoDaOperacao,
  acao: AcaoDaOperacao,
  /** Juntar os eventos desta janela (segundos) num só, antes de agir. */
  janela_segundos: z.number().int().min(0).max(3600).default(0),
  /** O estado do hub: o marcador (o último commit, os arquivos vistos, a hora conferida). */
  estado: z
    .strictObject({
      marcador: z.string().optional(),
      /** Eventos esperando a janela fechar. */
      pendentes: z.array(z.strictObject({ em: texto, texto: z.string(), chave: z.string() })).default([]),
      /** A tarefa de correção: a hora em que a última execução dela foi vista (para verificar de novo). */
      correcao_vista: z.string().optional(),
      ultima_acao: z.string().optional(),
    })
    .default({ pendentes: [] }),
});
export type Operacao = z.infer<typeof Operacao>;
export type NovaOperacao = z.input<typeof Operacao>;

export type TipoDeEventoDaOperacao = "gatilho" | "acao" | "verificacao" | "pulado" | "erro" | "pausada" | "ativada";

export interface EventoDaOperacao {
  id: number;
  operacao_id: string;
  em: string;
  tipo: TipoDeEventoDaOperacao;
  texto: string;
  dados?: Record<string, unknown>;
}

// ─── palavras ───

export function descreverGatilho(g: GatilhoDaOperacao, nomeDaTarefa: (id: string) => string = (id) => id): string {
  switch (g.tipo) {
    case "arquivo":
      return `Arquivo novo ou mudado em ${g.pasta}${g.padrao ? ` (${g.padrao})` : ""}`;
    case "commit":
      return `Commit novo em ${g.repositorio}${g.ramo ? ` (${g.ramo})` : ""}`;
    case "execucao":
      return `Quando "${nomeDaTarefa(g.tarefa)}" ${g.quando === "concluida" ? "terminar bem" : g.quando === "falhou" ? "falhar" : "terminar"}`;
    case "limite":
      return `Mais de ${g.falhas_acima_de} ${g.falhas_acima_de === 1 ? "falha" : "falhas"} de IA em 24 horas`;
  }
}

export function descreverAcao(a: AcaoDaOperacao, nomeDaTarefa: (id: string) => string = (id) => id): string {
  if (a.tipo === "tarefa") return `Roda "${nomeDaTarefa(a.tarefa)}" com o que aconteceu`;
  return `Roda \`${a.comando}\` sem IA${a.tarefa_se_falhar ? `; se falhar, "${nomeDaTarefa(a.tarefa_se_falhar)}"` : ""}`;
}

/** Um padrão simples de nome: * (qualquer coisa) e ? (um caractere), sem diferença de maiúsculas. */
export function combinaPadrao(nome: string, padrao: string): boolean {
  if (!padrao.trim()) return true;
  return padrao
    .split(/[,;]\s*/)
    .filter(Boolean)
    .some((p) => {
      const re = new RegExp(`^${p.trim().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");
      return re.test(nome);
    });
}

/** O material que a tarefa recebe: o que aconteceu, em palavras. */
export function materialDaOperacao(op: Pick<Operacao, "nome" | "objetivo">, eventos: readonly { texto: string }[], extra?: string): string {
  return [
    `O gatilho "${op.nome}" disparou${op.objetivo ? ` (objetivo: ${op.objetivo})` : ""}.`,
    "",
    "O que aconteceu:",
    ...eventos.map((e) => `- ${e.texto}`),
    ...(extra ? ["", extra] : []),
  ].join("\n");
}

// ─── o primeiro caso: acompanhar um repositório ───

/**
 * A tarefa de correção: uma parte diagnostica e propõe (sem mexer), a pessoa aprova, e então
 * outra aplica e roda os testes de novo.
 */
export function modeloDeCorrecao(nomeDoRepositorio: string, comando: string): Modelo {
  return {
    id: "operacao-correcao",
    nome: `Corrigir os testes de ${nomeDoRepositorio}`,
    descricao: `Quando \`${comando}\` falha depois de um commit, a IA diagnostica, propõe a correção para você aprovar, e aplica.`,
    receita: "desenvolvedor",
    agendamento: { tipo: "manual" },
    etapas: [
      { id: "falha", tipo: "entrada", rotulo: "A falha dos testes", descricao: "O commit e a saída do comando (a operação manda sozinha)." },
      {
        id: "diagnostico",
        tipo: "parte",
        receita: "desenvolvedor",
        titulo: "Achar a causa e propor a correção",
        de: ["falha"],
        instrucoes: `Leia a saída de \`${comando}\` e o código envolvido, ache a causa da falha e proponha a correção como um diff. Não edite nenhum arquivo nesta etapa: a pessoa aprova antes.`,
      },
      { id: "aprovar", tipo: "aprovacao", rotulo: "Aprovar a correção", de: "diagnostico" },
      {
        id: "aplicar",
        tipo: "parte",
        receita: "desenvolvedor",
        titulo: "Aplicar a correção aprovada",
        // Depois da aprovação: só aplica o que a pessoa aprovou.
        de: ["aprovar"],
        instrucoes: `Aplique a correção aprovada (só ela), rode \`${comando}\` e diga se os testes passaram. Não faça commit: isso fica com a pessoa.`,
      },
      { id: "resultado", tipo: "saida", rotulo: "Correção", formato: "texto", de: ["aplicar"] },
    ],
  };
}

// ─── Etapa 38: o gatilho mora na tarefa ───

/**
 * A tarefa que o gatilho começa: a da ação, ou a de correção (na verificação, ela só começa se o
 * comando falhar). Sem tarefa: uma verificação que só registra.
 */
export function tarefaDoGatilho(o: Pick<Operacao, "acao">): string | undefined {
  return o.acao.tipo === "tarefa" ? o.acao.tarefa : o.acao.tarefa_se_falhar || undefined;
}

/** O gatilho dito do ponto de vista da tarefa ("Começa quando…"). */
export function descreverGatilhoDaTarefa(o: Pick<Operacao, "gatilho" | "acao">, nomeDaTarefa: (id: string) => string = (id) => id): string {
  const quando = descreverGatilho(o.gatilho, nomeDaTarefa);
  return o.acao.tipo === "verificar" ? `${quando}: antes, roda \`${o.acao.comando}\` sem IA e só começa se falhar` : quando;
}

/** O nome que o gatilho ganha quando a pessoa não dá um (o próprio gatilho, curto). */
export function nomeDoGatilho(g: GatilhoDaOperacao, nomeDaTarefa: (id: string) => string = (id) => id): string {
  const ultima = (caminho: string) => caminho.trim().replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) || caminho;
  switch (g.tipo) {
    case "arquivo":
      return `Arquivo novo em ${ultima(g.pasta)}${g.padrao ? ` (${g.padrao})` : ""}`;
    case "commit":
      return `Commit novo em ${ultima(g.repositorio)}`;
    case "execucao":
      return `Depois de "${nomeDaTarefa(g.tarefa)}"`;
    case "limite":
      return `Mais de ${g.falhas_acima_de} ${g.falhas_acima_de === 1 ? "falha" : "falhas"} de IA`;
  }
}

/** Uma tarefa que começa sozinha: pelo horário, por um ou mais gatilhos, ou pelos dois. */
export interface TarefaQueComecaSozinha {
  tarefa_id: string;
  nome: string;
  ativa: boolean;
  /** O horário (sem ele: só gatilhos). */
  agendamento?: Agendamento;
  gatilhos: Operacao[];
}

/**
 * Etapa 38: a página "Começam sozinhas". As tarefas com horário ou com gatilho, na ordem das
 * tarefas; e os gatilhos soltos (sem tarefa, ou com uma tarefa que não existe mais).
 */
export function tarefasQueComecamSozinhas(
  tarefas: readonly Pick<Tarefa, "id" | "nome" | "agendamento" | "ativa">[],
  operacoes: readonly Operacao[],
): { tarefas: TarefaQueComecaSozinha[]; soltos: Operacao[] } {
  const ids = new Set(tarefas.map((t) => t.id));
  const lista = tarefas
    .map((t) => ({
      tarefa_id: t.id,
      nome: t.nome,
      ativa: t.ativa,
      ...(t.agendamento.tipo !== "manual" ? { agendamento: t.agendamento } : {}),
      gatilhos: operacoes.filter((o) => tarefaDoGatilho(o) === t.id),
    }))
    .filter((t) => t.agendamento || t.gatilhos.length);
  const soltos = operacoes.filter((o) => {
    const alvo = tarefaDoGatilho(o);
    return !alvo || !ids.has(alvo);
  });
  return { tarefas: lista, soltos };
}
