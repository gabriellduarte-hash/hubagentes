/**
 * Limites de consumo (etapa 4, arquitetura §9 e §17): a pessoa decide quantas chamadas e
 * quantos tokens a equipe pode gastar por dia e por mês. Quando passa, a etapa para com o
 * motivo, como uma cota que acabou, e espera a pessoa aumentar o limite ou o dia virar.
 *
 * Ficam em `<dados>/config.json`: são deste computador, como as pastas autorizadas.
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Armazem } from "./armazem";

export interface Limites {
  chamadas_por_dia?: number | undefined;
  tokens_por_dia?: number | undefined;
  tokens_por_mes?: number | undefined;
}

const arquivoDe = (pasta: string) => join(pasta, "config.json");

export function lerLimites(pasta: string): Limites {
  try {
    const dados = JSON.parse(readFileSync(arquivoDe(pasta), "utf8")) as { limites?: Limites };
    return dados.limites ?? {};
  } catch {
    return {};
  }
}

const positivo = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined);

export function gravarLimites(pasta: string, limites: Limites): Limites {
  const limpos: Limites = {
    chamadas_por_dia: positivo(limites.chamadas_por_dia),
    tokens_por_dia: positivo(limites.tokens_por_dia),
    tokens_por_mes: positivo(limites.tokens_por_mes),
  };
  let atual: Record<string, unknown> = {};
  try {
    atual = JSON.parse(readFileSync(arquivoDe(pasta), "utf8")) as Record<string, unknown>;
  } catch {
    atual = {};
  }
  const tmp = `${arquivoDe(pasta)}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ ...atual, limites: limpos }, null, 2)}\n`);
  renameSync(tmp, arquivoDe(pasta));
  return limpos;
}

/** Começo do dia e do mês no horário deste computador. */
export function inicios(agora: Date) {
  const dia = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const mes = new Date(agora.getFullYear(), agora.getMonth(), 1);
  return { dia: dia.toISOString(), mes: mes.toISOString() };
}

const numero = (n: number) => n.toLocaleString("pt-BR");
const de = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;

/** O motivo, se algum limite já foi atingido; undefined se pode seguir. */
export function limiteAtingido(armazem: Armazem, limites: Limites, agora: Date): string | undefined {
  if (!limites.chamadas_por_dia && !limites.tokens_por_dia && !limites.tokens_por_mes) return undefined;
  const { dia, mes } = inicios(agora);
  const soma = (linhas: ReturnType<Armazem["consumo"]>) =>
    linhas.reduce((t, l) => ({ chamadas: t.chamadas + l.chamadas, tokens: t.tokens + l.entrada + l.saida }), { chamadas: 0, tokens: 0 });
  const hoje = soma(armazem.consumo(dia));
  if (limites.chamadas_por_dia && hoje.chamadas >= limites.chamadas_por_dia) {
    return `Chegou o limite de ${de(limites.chamadas_por_dia, "etapa", "etapas")} por dia que você definiu.`;
  }
  if (limites.tokens_por_dia && hoje.tokens >= limites.tokens_por_dia) {
    return `Chegou o limite de ${de(limites.tokens_por_dia, "token", "tokens")} por dia que você definiu.`;
  }
  if (limites.tokens_por_mes && soma(armazem.consumo(mes)).tokens >= limites.tokens_por_mes) {
    return `Chegou o limite de ${de(limites.tokens_por_mes, "token", "tokens")} por mês que você definiu.`;
  }
  return undefined;
}
