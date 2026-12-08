/**
 * Política de orquestração (D38): os limites que o hub respeita ao dividir o trabalho da equipe.
 * Fica no caderno da equipe, então o painel e o hub leem a mesma. Tudo é ajustável em
 * IA da equipe > Avançado; sem nada salvo, valem os padrões daqui.
 *
 * - simultaneas: quantas etapas rodam ao mesmo tempo em cada tipo de IA. A do computador
 *   (Ollama) faz uma de cada vez (o processador é um só); as da nuvem aguentam mais; as de
 *   assinatura (Codex, Claude Code) rodam uma de cada vez para não esbarrar no limite do plano.
 * - profundidade: até quantos níveis de ajuda (1: o agente pede a um colega; 2: o colega
 *   também pode pedir a um terceiro).
 * - ajudas: quantas vezes cada agente pode pedir ajuda numa etapa.
 * - tentativas: quantas vezes o hub tenta de novo sozinho quando a IA falha de um jeito que
 *   costuma passar (fora do ar, limite por minuto).
 * - revisao_externa: o que sai do hub (e-mail) passa antes pela revisão do Hex.
 * - orcamento_tokens: limite de tokens por execução (0 = sem limite).
 * - contexto_ollama: o contexto do Ollama da pessoa (Etapa 17), para o hub cortar de propósito.
 * - agentes_por_tarefa (D44): no máximo quantas etapas de uma execução ao mesmo tempo, qualquer
 *   que seja a IA (o perfil inicial do roteiro de conectores: 4).
 */
import { type Agente, type Caderno, type Planta, Politica, type ProvedorMotor } from "./esquema";
import { motorEfetivo } from "./ia";

export const POLITICA_PADRAO: Politica = Politica.parse({});

/** A política da equipe, com os padrões no que não foi ajustado. */
export const politicaDe = (caderno: Pick<Caderno, "politica"> | undefined): Politica => Politica.parse(caderno?.politica ?? {});

export type TipoDeIa = keyof Politica["simultaneas"];

/** Em que tipo de IA o provedor roda: no computador, na nuvem com chave, ou numa assinatura. */
export function tipoDeIa(provedor: ProvedorMotor): TipoDeIa {
  if (provedor === "ollama") return "local";
  if (provedor === "codex" || provedor === "claude_code") return "assinatura";
  // Etapa 24: o Antigravity usa a chave do Gemini, na nuvem.
  return "nuvem";
}

/** Quantas etapas deste provedor podem rodar ao mesmo tempo (no hub inteiro). */
export const simultaneasDo = (provedor: ProvedorMotor, politica: Politica) => politica.simultaneas[tipoDeIa(provedor)];

/**
 * Quantas etapas de uma execução podem estar em andamento ao mesmo tempo: o maior limite entre
 * as IAs dos agentes do fluxo (o hub ainda segura cada IA no limite dela). Agente sem IA (manual,
 * ou feito por uma IA conectada por MCP) faz uma de cada vez.
 */
export function paralelasDaPlanta(
  planta: Pick<Planta, "fluxo" | "agentes">,
  ctx: { caderno: Pick<Caderno, "motor_padrao" | "politica">; agentes: readonly Pick<Agente, "id" | "motor">[] },
): number {
  const politica = politicaDe(ctx.caderno);
  let maior = 1;
  for (const no of planta.fluxo.nos) {
    if (no.tipo !== "agente") continue;
    const agente = ctx.agentes.find((a) => a.id === no.agente_id) ?? planta.agentes.find((a) => a.id === no.agente_id);
    const motor = motorEfetivo(agente, ctx.caderno);
    if (motor) maior = Math.max(maior, simultaneasDo(motor.provedor, politica));
  }
  return Math.min(maior, politica.agentes_por_tarefa);
}
