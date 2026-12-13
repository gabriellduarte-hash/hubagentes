/**
 * D82: o ícone do tipo de trabalho de uma parte (a receita). Substitui os personagens: não há mais
 * equipe nem nomes, só o que cada parte faz. A cor vem de corDaReceita (util.tsx).
 */
import {
  BadgeCheck,
  ChartColumn,
  Code2,
  type LucideIcon,
  Map as Mapa,
  Megaphone,
  MessageSquare,
  Search,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { catalogo } from "../dados/catalogo";
import { cx } from "./util";

/** O ícone pelo campo `icone` da receita (agent.yaml). */
const ICONES: Record<string, LucideIcon> = {
  conversa: MessageSquare,
  lupa: Search,
  planilha: ChartColumn,
  codigo: Code2,
  megafone: Megaphone,
  mapa: Mapa,
  selo: BadgeCheck,
  diagnostico: Stethoscope,
};

export function IconeDaReceita(props: {
  /** O id da receita ("analista-dados"...). Sem receita: o ícone genérico. */
  receita?: string | undefined;
  tamanho?: number;
  /** Trabalhando: o ícone pulsa de leve (estilos.css, "icone-receita"). */
  estado?: "trabalhando" | "parado";
}) {
  const icone = props.receita ? catalogo.get(props.receita)?.icone : undefined;
  const Icone = (icone && ICONES[icone]) || Sparkles;
  return (
    <Icone
      className={cx("icone-receita", props.estado === "trabalhando" && "icone-trabalhando")}
      size={props.tamanho ?? 16}
      strokeWidth={1.75}
      aria-hidden
    />
  );
}
