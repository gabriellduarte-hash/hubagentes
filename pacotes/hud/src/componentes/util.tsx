import type { Agente, Arquetipo } from "@hubagentes/nucleo";
import { FileOutput, FileText, Mail, Table2 } from "lucide-react";
import type { CSSProperties } from "react";
import { catalogo } from "../dados/catalogo";
import type { NoCanvas } from "../estado/tipos";

/** Junta classes CSS ignorando as falsas. */
export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(" ");

/**
 * Cor de cada personagem, da paleta de destaque (estilos.css). A cor é do personagem, não do
 * cargo: com a equipe nova (D22), o Dot mudou de papel e continua marrom. Vira --tom: a cor do personagem,
 * o ponto da etiqueta no canvas e as etiquetas sólidas da página inicial (com --sobre-tom
 * como cor do texto). O resto é preto e branco.
 */
const CORES_DO_PERSONAGEM: Record<string, { tom: string; sobre: string }> = {
  nix: { tom: "var(--azul)", sobre: "#fff" },
  patch: { tom: "var(--verde)", sobre: "#0a0a0a" },
  glitch: { tom: "var(--rosa)", sobre: "#0a0a0a" },
  byte: { tom: "var(--amarelo)", sobre: "#0a0a0a" },
  nova: { tom: "var(--roxo)", sobre: "#fff" },
  hex: { tom: "var(--laranja)", sobre: "#0a0a0a" },
  quark: { tom: "var(--turquesa)", sobre: "#0a0a0a" },
  dot: { tom: "var(--marrom)", sobre: "#fff" },
};
const coresDoCargo = (cargoId?: string) =>
  (cargoId && CORES_DO_PERSONAGEM[catalogo.get(cargoId)?.personagem.nome.toLowerCase() ?? ""]) || undefined;
const SEM_COR = { tom: "var(--cinza)", sobre: "#0a0a0a" };

/** A cor de destaque do cargo, como valor CSS ("var(--azul)"). */
export const tomDoCargo = (cargoId?: string): string => (coresDoCargo(cargoId) ?? SEM_COR).tom;

/** --tom (a cor) e --sobre-tom (o texto legível por cima dela, preto ou branco, 4.5:1 ou mais). */
export const corDoCargo = (cargoId?: string): CSSProperties => {
  const { tom, sobre } = coresDoCargo(cargoId) ?? SEM_COR;
  return { "--tom": tom, "--sobre-tom": sobre } as CSSProperties;
};

export const FORMATOS = {
  texto: { rotulo: "Texto", icone: FileText },
  email: { rotulo: "E-mail", icone: Mail },
  planilha: { rotulo: "Planilha", icone: Table2 },
  documento: { rotulo: "Documento", icone: FileOutput },
} as const;

export const FORMALIDADES = { baixa: "Baixa", media: "Média", alta: "Alta" } as const;

export function cargoDe(agente?: Agente): Arquetipo | undefined {
  return agente ? catalogo.get(agente.arquetipo) : undefined;
}

/** Nome curto de um bloco: o rótulo, ou o nome do agente. */
export function nomeDoBloco(no: NoCanvas | undefined, agentes: readonly Agente[]): string {
  if (!no) return "?";
  if (no.data.tipo === "agente") {
    const agenteId = no.data.agente_id;
    return agentes.find((a) => a.id === agenteId)?.nome || "Agente sem nome";
  }
  return no.data.rotulo || "Sem nome";
}

/** Como a origem aparece no material que um agente recebe (igual à execução do núcleo). */
export function rotuloDeOrigem(no: NoCanvas | undefined, agentes: readonly Agente[]): string {
  if (!no) return "?";
  if (no.data.tipo === "agente") {
    const agenteId = no.data.agente_id;
    const agente = agentes.find((a) => a.id === agenteId);
    const cargo = cargoDe(agente);
    return cargo ? `${agente?.nome || "Agente"} (${cargo.nome})` : nomeDoBloco(no, agentes);
  }
  if (no.data.tipo === "aprovacao") return `${no.data.rotulo || "Aprovação"} (aprovado por você)`;
  return no.data.rotulo || "Sem nome";
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
