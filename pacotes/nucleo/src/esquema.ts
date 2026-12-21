/**
 * Formato dos dados do hub que vêm de fora (o painel, o banco, as IAs): validados com zod, e o
 * tipo TypeScript sai do mesmo esquema (z.infer), para o código e os dados nunca divergirem.
 *
 * D114: o hub é uma camada que une as IAs (conversa, plano e execução, como num CLI). As
 * conversas e os eventos delas ficam em sessao.ts; aqui, só os tipos básicos.
 */
import { z } from "zod";

// Mensagens de validação em português.
z.config(z.locales.pt());

export const texto = z.string().trim().min(1, "não pode ficar vazio");

// ───────────────────────────── As IAs ─────────────────────────────────────────────────────────────

/**
 * As IAs que o hub conecta, com a conta da pessoa. A chave nunca fica aqui: vai para o cofre do
 * sistema (cofre.ts).
 */
export const ProvedorMotor = z.enum(["openrouter", "gemini", "groq", "grok", "github", "mistral", "ollama", "openai", "codex", "claude", "claude_code", "antigravity", "acp"]);
export type ProvedorMotor = z.infer<typeof ProvedorMotor>;

// ───────────────────────────── Agendamento ─────────────────────────────────────────────────────────

/** Na mesma ordem de Date.getDay(): 0 = domingo. */
export const DIAS_DA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
export const DiaSemana = z.enum(DIAS_DA_SEMANA);
export type DiaSemana = z.infer<typeof DiaSemana>;

const Hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use o formato HH:MM, ex.: 08:00");
const Data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use o formato AAAA-MM-DD");

/**
 * Quando a tarefa roda. Pensado para quem não conhece cron:
 * - manual: só quando o usuário mandar;
 * - semanal: nos dias marcados, num horário (todos os dias = "todo dia");
 * - mensal: num dia do mês (dia 31 em mês curto = último dia do mês);
 * - uma_vez: numa data e hora.
 */
export const Agendamento = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("manual") }),
  z.strictObject({
    tipo: z.literal("semanal"),
    dias: z.array(DiaSemana).min(1, "escolha pelo menos um dia"),
    hora: Hora,
  }),
  z.strictObject({ tipo: z.literal("mensal"), dia: z.number().int().min(1).max(31), hora: Hora }),
  z.strictObject({ tipo: z.literal("uma_vez"), data: Data, hora: Hora }),
]);
export type Agendamento = z.infer<typeof Agendamento>;

// ───────────────────────────── Anexos ──────────────────────────────────────────────────────────────

/**
 * Etapa 48: um arquivo de uma pergunta da conversa, guardado com ela: o texto que o painel leu e,
 * com o hub, a referência ao original (D35).
 */
export const AnexoDaConversa = z.strictObject({
  nome: texto,
  texto: z.string(),
  aviso: z.string().optional(),
  original: z
    .strictObject({
      id: z.string().regex(/^[0-9a-f]{64}$/),
      tamanho: z.number().int().nonnegative(),
    })
    .optional(),
});
export type AnexoDaConversa = z.infer<typeof AnexoDaConversa>;
