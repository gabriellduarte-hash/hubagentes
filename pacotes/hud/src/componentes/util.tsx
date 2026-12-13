import { tituloDaParte } from "@hubagentes/nucleo";
import { FileOutput, FileText, Mail, Table2 } from "lucide-react";
import type { CSSProperties } from "react";
import { catalogo } from "../dados/catalogo";
import type { NoCanvas } from "../estado/tipos";

/** Junta classes CSS ignorando as falsas. */
export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(" ");

/**
 * Cor de cada receita (o tipo de trabalho), da paleta de destaque (estilos.css). Vira --tom: o
 * ponto da etiqueta no canvas e os ícones das partes (com --sobre-tom como cor do texto por cima).
 * O resto é preto e branco.
 */
const CORES_DA_RECEITA: Record<string, { tom: string; sobre: string }> = {
  pesquisador: { tom: "var(--azul)", sobre: "#fff" },
  desenvolvedor: { tom: "var(--verde)", sobre: "#0a0a0a" },
  "criador-conteudo": { tom: "var(--rosa)", sobre: "#0a0a0a" },
  "analista-dados": { tom: "var(--amarelo)", sobre: "#0a0a0a" },
  estrategista: { tom: "var(--roxo)", sobre: "#fff" },
  "revisor-qualidade": { tom: "var(--laranja)", sobre: "#0a0a0a" },
  "investigador-tecnico": { tom: "var(--turquesa)", sobre: "#0a0a0a" },
  "assistente-geral": { tom: "var(--marrom)", sobre: "#fff" },
};
const SEM_COR = { tom: "var(--cinza)", sobre: "#0a0a0a" };

/** A cor de destaque da receita, como valor CSS ("var(--azul)"). */
export const tomDaReceita = (receita?: string): string => (receita ? CORES_DA_RECEITA[receita]?.tom : undefined) ?? SEM_COR.tom;

/** --tom (a cor) e --sobre-tom (o texto legível por cima dela, preto ou branco, 4.5:1 ou mais). */
export const corDaReceita = (receita?: string): CSSProperties => {
  const { tom, sobre } = (receita && CORES_DA_RECEITA[receita]) || SEM_COR;
  return { "--tom": tom, "--sobre-tom": sobre } as CSSProperties;
};

export const FORMATOS = {
  texto: { rotulo: "Texto", icone: FileText },
  email: { rotulo: "E-mail", icone: Mail },
  planilha: { rotulo: "Planilha", icone: Table2 },
  documento: { rotulo: "Documento", icone: FileOutput },
} as const;

export const FORMALIDADES = { baixa: "Baixa", media: "Média", alta: "Alta" } as const;

/** Nome curto de um bloco: o rótulo, ou o título da parte. */
export function nomeDoBloco(no: NoCanvas | undefined): string {
  if (!no) return "?";
  if (no.data.tipo === "parte") return tituloDaParte(no.data, catalogo.get(no.data.receita));
  return no.data.rotulo || "Sem nome";
}

/** Como a origem aparece no material que uma parte recebe (igual à execução do núcleo). */
export function rotuloDeOrigem(no: NoCanvas | undefined): string {
  if (!no) return "?";
  if (no.data.tipo === "aprovacao") return `${no.data.rotulo || "Aprovação"} (aprovado por você)`;
  return nomeDoBloco(no);
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
