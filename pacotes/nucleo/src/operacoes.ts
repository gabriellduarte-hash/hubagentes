/**
 * Operações e gatilhos (Etapa 19, D54, D55): uma responsabilidade contínua, com dono, que reage a
 * eventos sem gastar IA à toa. O hub confere os gatilhos (sem IA); a IA só entra quando a ação
 * pede (uma tarefa) ou quando um comando falha.
 *
 * - **Operação:** nome, objetivo, dono (um agente), gatilho, regras, ação, ativa ou pausada.
 * - **Gatilhos:** arquivo novo ou mudado numa pasta; commit novo num repositório; execução de uma
 *   tarefa que terminou (ou falhou); falhas acima de um limite. O horário já existe: as tarefas
 *   agendadas aparecem como **rotinas** na mesma página.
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
  /** O agente que responde pela operação (o id do agente). */
  dono: z.string().trim().default(""),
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
    `A operação "${op.nome}" foi disparada${op.objetivo ? ` (objetivo: ${op.objetivo})` : ""}.`,
    "",
    "O que aconteceu:",
    ...eventos.map((e) => `- ${e.texto}`),
    ...(extra ? ["", extra] : []),
  ].join("\n");
}

// ─── o primeiro caso: o Patch acompanha um repositório ───

/**
 * A tarefa de correção do Patch: ele diagnostica e propõe (sem mexer), a pessoa aprova, e então
 * ele aplica e roda os testes de novo.
 */
export function modeloDeCorrecao(nomeDoRepositorio: string, comando: string): Modelo {
  return {
    id: "operacao-correcao",
    nome: `Corrigir os testes de ${nomeDoRepositorio}`,
    descricao: `Quando \`${comando}\` falha depois de um commit, o Patch diagnostica, propõe a correção para você aprovar, e aplica.`,
    cargo: "desenvolvedor",
    agendamento: { tipo: "manual" },
    etapas: [
      { id: "falha", tipo: "entrada", rotulo: "A falha dos testes", descricao: "O commit e a saída do comando (a operação manda sozinha)." },
      {
        id: "diagnostico",
        tipo: "agente",
        cargo: "desenvolvedor",
        de: ["falha"],
        tarefa: `Leia a saída de \`${comando}\` e o código envolvido, ache a causa da falha e proponha a correção como um diff. Não edite nenhum arquivo nesta etapa: a pessoa aprova antes.`,
      },
      { id: "aprovar", tipo: "aprovacao", rotulo: "Aprovar a correção", de: "diagnostico" },
      {
        id: "aplicar",
        tipo: "agente",
        cargo: "desenvolvedor",
        // Depois da aprovação: só aplica o que a pessoa aprovou.
        de: ["aprovar"],
        tarefa: `Aplique a correção aprovada (só ela), rode \`${comando}\` e diga se os testes passaram. Não faça commit: isso fica com a pessoa.`,
      },
      { id: "resultado", tipo: "saida", rotulo: "Correção", formato: "texto", de: ["aplicar"] },
    ],
  };
}

// ─── as rotinas: as tarefas agendadas, na mesma página ───

export interface Rotina {
  tarefa_id: string;
  nome: string;
  agendamento: Agendamento;
  ativa: boolean;
}

export function rotinasDasTarefas(tarefas: readonly Pick<Tarefa, "id" | "nome" | "agendamento" | "ativa">[]): Rotina[] {
  return tarefas
    .filter((t) => t.agendamento.tipo !== "manual")
    .map((t) => ({ tarefa_id: t.id, nome: t.nome, agendamento: t.agendamento, ativa: t.ativa }));
}
