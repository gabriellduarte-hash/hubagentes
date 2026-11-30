/**
 * Diagnóstico de uma planta que ainda pode estar incompleta (um rascunho): tudo o que
 * impede (erro) ou atrapalha (aviso) a execução.
 *
 * Campos vazios são comuns enquanto alguém digita. Para não esconder problemas de estrutura
 * (círculo, aprovação mal ligada...) até tudo estar preenchido:
 *   1. cada campo vazio vira uma mensagem amigável, presa ao bloco ou agente;
 *   2. os vazios são trocados por um marcador e o validador roda mesmo assim.
 */
import type { Catalogo } from "./catalogo";
import { type Problema, validarPlanta } from "./compilador";
import { type No, type Planta, Planta as EsquemaPlanta } from "./esquema";

const MARCADOR = "(vazio)";
const vazio = (texto: string | undefined) => !texto?.trim();

const NOME_DO_TIPO: Record<No["tipo"], string> = {
  entrada: "entrada",
  agente: "agente",
  aprovacao: "aprovação",
  saida: "saída",
};

function lacunas(p: Planta): Problema[] {
  const problemas: Problema[] = [];
  const erro = (mensagem: string, ref: Pick<Problema, "no_id" | "agente_id"> = {}) =>
    problemas.push({ nivel: "erro", mensagem, ...ref });

  if (vazio(p.nome)) erro("Dê um nome a esta tarefa.");
  // Sem nome da empresa a tarefa roda (D17); o aviso lembra que as instruções ficam melhores com ele.
  if (vazio(p.caderno.empresa)) {
    problemas.push({ nivel: "aviso", mensagem: "Dê o nome da empresa no Caderno: as instruções ficam mais certeiras." });
  }
  for (const a of p.agentes) if (vazio(a.nome)) erro("Um agente da equipe está sem nome.", { agente_id: a.id });
  for (const n of p.fluxo.nos) {
    // Bloco de agente sem instrução não é problema: vale o trabalho de sempre do cargo.
    if (n.tipo !== "agente" && vazio(n.rotulo)) {
      erro(`Dê um nome a este bloco de ${NOME_DO_TIPO[n.tipo]}.`, { no_id: n.id });
    }
  }
  return problemas;
}

/** Cópia da planta com os textos obrigatórios vazios trocados por um marcador. */
function preencher(planta: Planta): Planta {
  const p = structuredClone(planta);
  if (vazio(p.nome)) p.nome = MARCADOR;
  for (const a of p.agentes) if (vazio(a.nome)) a.nome = MARCADOR;
  for (const n of p.fluxo.nos) {
    if (n.tipo !== "agente" && vazio(n.rotulo)) {
      n.rotulo = MARCADOR;
    }
  }
  return p;
}

export function diagnosticarPlanta(planta: Planta, catalogo: Catalogo): Problema[] {
  const problemas = lacunas(planta);
  const analise = EsquemaPlanta.safeParse(preencher(planta));
  if (analise.success) {
    problemas.push(...validarPlanta(analise.data, catalogo).problemas);
  } else {
    for (const issue of analise.error.issues) {
      problemas.push({ nivel: "erro", mensagem: `${issue.path.join(".") || "planta"}: ${issue.message}` });
    }
  }
  return problemas;
}
