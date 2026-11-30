/**
 * A definição de um agente (o arquivo `agent/agent.yaml` de um pacote do tipo agent).
 *
 * É o mesmo formato dos cargos desde a etapa 2 (D22), agora como contrato público: os 8 agentes
 * nativos e os de fora usam este esquema (D34). Campos de dados em snake_case, em português,
 * como no resto do hub.
 */
import { z } from "zod";

z.config(z.locales.pt());

/** Texto obrigatório: sem espaços sobrando e não vazio. */
export const texto = z.string().trim().min(1, "não pode ficar vazio");

/** Identificador: minúsculas, números, hífen ou sublinhado (ex.: "ana", "no-1", "pessoas_urgentes"). */
export const identificador = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]*$/, "use só letras minúsculas, números, hífen ou sublinhado");

export const Formalidade = z.enum(["baixa", "media", "alta"]);
export type Formalidade = z.infer<typeof Formalidade>;

/** Pergunta que o hub faz ao usuário no lugar de pedir um prompt. */
export const Pergunta = z.strictObject({
  id: identificador,
  pergunta: texto,
  ajuda: texto.optional(),
  obrigatoria: z.boolean().default(false),
});
export type Pergunta = z.infer<typeof Pergunta>;

/**
 * O personagem de um agente: nome fixo (Nix, Patch...) e o jeito dele numa frase.
 * O nome é um apelido interno do hub; para fora, o agente assina como a empresa orientar.
 */
export const Personagem = z.strictObject({
  nome: texto,
  lema: texto,
});
export type Personagem = z.infer<typeof Personagem>;

/** Perfis de modelo (etapa 4): que tipo de modelo combina com o papel. */
export const PerfilModelo = z.enum(["economico", "equilibrado", "raciocinio", "codigo", "visao", "local"]);
export type PerfilModelo = z.infer<typeof PerfilModelo>;

/** Capacidade: área.ação ("dados.analise"). Cada capacidade pertence a um agente só (D34). */
export const Capacidade = z.string().regex(/^[a-z]+(\.[a-z_]+)+$/, "use area.acao, como dados.analise");

export const Arquetipo = z
  .strictObject({
    /** O papel do agente, único na equipe (D34). Num pacote, é o fim do id do pacote. */
    id: identificador,
    nome: texto,
    personagem: Personagem,
    /** Palavra genérica para o ícone do cartão (agenda, planilha...). */
    icone: texto,
    /** Uma linha para a galeria de cargos. */
    descricao: texto,
    /** O trabalho de sempre: vale nos blocos sem instrução específica. */
    tarefa_padrao: texto,
    personalidade: z.strictObject({ tom: texto, formalidade: Formalidade }),
    missao: texto,
    sabe_fazer: z.array(texto).min(1),
    /** O que esse cargo costuma receber; o HUD usa para sugerir ligações. */
    recebe: z.array(texto).default([]),
    entrega: z.array(texto).min(1),
    /** Limites do cargo. Nenhuma camada acima consegue derrubar. Escritos sem o "nunca" na frente. */
    nunca: z.array(texto).min(1),
    /** O agente confere isso antes de entregar. */
    checklist: z.array(texto).min(1),
    perguntas: z.array(Pergunta).min(1),
    /** O que o cargo oferece à equipe (D20, D22): o orquestrador delega por aqui ("dados.analise"). */
    capacidades: z.array(Capacidade).default([]),
    /** Que tipo de modelo combina com o cargo (etapa 4): econômico, raciocínio, código... */
    perfil_modelo: PerfilModelo.default("equilibrado"),
    /** Ferramentas que o agente pode pedir (etapa 3 em diante). Quem libera é o motor de permissões. */
    ferramentas: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/, "use nome_com_sublinhado")).default([]),
  })
  .refine((a) => new Set(a.perguntas.map((p) => p.id)).size === a.perguntas.length, {
    message: "há perguntas com o mesmo id",
    path: ["perguntas"],
  });
export type Arquetipo = z.infer<typeof Arquetipo>;
