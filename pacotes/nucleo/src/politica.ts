/**
 * Política de orquestração (D38): os limites que o hub respeita ao dividir o trabalho em partes.
 * Fica no caderno, então o painel e o hub leem a mesma. Tudo é ajustável em IAs > Avançado; sem
 * nada salvo, valem os padrões daqui.
 *
 * - simultaneas: quantas etapas rodam ao mesmo tempo em cada tipo de IA. A do computador
 *   (Ollama) faz uma de cada vez (o processador é um só); as da nuvem aguentam mais; as de
 *   assinatura (Codex, Claude Code) rodam uma de cada vez para não esbarrar no limite do plano.
 * - profundidade: até quantos níveis de ajuda (1: a parte pede ajuda a outra IA; 2: essa
 *   também pode pedir a uma terceira).
 * - ajudas: quantas vezes cada parte pode pedir ajuda.
 * - tentativas: quantas vezes o hub tenta de novo sozinho quando a IA falha de um jeito que
 *   costuma passar (fora do ar, limite por minuto).
 * - revisao_externa: o que sai do hub (e-mail) passa antes por uma revisão.
 * - revisao_importante (Etapa 39): outra IA revisa os textos importantes (contrato, proposta…).
 * - orcamento_tokens: limite de tokens por execução (0 = sem limite).
 * - contexto_ollama: o contexto do Ollama da pessoa (Etapa 17), para o hub cortar de propósito.
 * - partes_por_tarefa (D44, D82): no máximo quantas partes de uma execução ao mesmo tempo,
 *   qualquer que seja a IA (o perfil inicial do roteiro de conectores: 4).
 */
import { type Caderno, type Planta, Politica, type ProvedorMotor } from "./esquema";
import { motorEfetivo } from "./ia";

export const POLITICA_PADRAO: Politica = Politica.parse({});

/** A política, com os padrões no que não foi ajustado. */
export const politicaDe = (caderno: Pick<Caderno, "politica"> | undefined): Politica => Politica.parse(caderno?.politica ?? {});

export type TipoDeIa = keyof Politica["simultaneas"];

/** Em que tipo de IA o provedor roda: no computador, na nuvem com chave, ou numa assinatura. */
export function tipoDeIa(provedor: ProvedorMotor): TipoDeIa {
  if (provedor === "ollama") return "local";
  // Etapa 43: o Antigravity (agy) também usa a conta da pessoa (a Google).
  // Etapa 49: um agente ACP também usa a conta dele.
  if (provedor === "codex" || provedor === "claude_code" || provedor === "antigravity" || provedor === "acp") return "assinatura";
  return "nuvem";
}

/** Quantas etapas deste provedor podem rodar ao mesmo tempo (no hub inteiro). */
export const simultaneasDo = (provedor: ProvedorMotor, politica: Politica) => politica.simultaneas[tipoDeIa(provedor)];

/**
 * Quantas partes de uma execução podem estar em andamento ao mesmo tempo: o maior limite entre
 * as IAs das partes do fluxo (o hub ainda segura cada IA no limite dela). Parte sem IA (feita
 * por uma IA conectada por MCP) faz uma de cada vez.
 */
export function paralelasDaPlanta(planta: Pick<Planta, "fluxo">, ctx: { caderno: Pick<Caderno, "motor_padrao" | "politica"> }): number {
  const politica = politicaDe(ctx.caderno);
  let maior = 1;
  for (const no of planta.fluxo.nos) {
    if (no.tipo !== "parte") continue;
    const motor = motorEfetivo(no, ctx.caderno);
    if (motor) maior = Math.max(maior, simultaneasDo(motor.provedor, politica));
  }
  return Math.min(maior, politica.partes_por_tarefa);
}
