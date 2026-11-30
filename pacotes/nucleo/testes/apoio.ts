import { join } from "node:path";
import type { z } from "zod";
import { type Catalogo, criarCatalogo, type No, Planta } from "../src/index";
import { carregarCatalogo, carregarEntradas, carregarPlanta, PASTA_EXEMPLOS } from "../src/node";

export const catalogo: Catalogo = await carregarCatalogo();
export const papelaria: Planta = await carregarPlanta(join(PASTA_EXEMPLOS, "papelaria.json"));
export const entradasPapelaria = await carregarEntradas(join(PASTA_EXEMPLOS, "papelaria.entradas.json"));

/**
 * Os cargos de hoje não têm pergunta obrigatória (D17 virou aviso; D22 deixou todas opcionais).
 * Para testar o aviso, este catálogo marca duas perguntas do assistente geral como obrigatórias.
 */
export const catalogoComObrigatorias: Catalogo = criarCatalogo(
  [...catalogo.values()].map((c) =>
    c.id === "assistente-geral"
      ? { ...c, perguntas: c.perguntas.map((p) => (["pessoas_urgentes", "assinatura"].includes(p.id) ? { ...p, obrigatoria: true } : p)) }
      : c,
  ),
);

// Dois agentes de cargos diferentes, com respostas.
export const ANA = {
  id: "ana",
  arquetipo: "assistente-geral",
  nome: "Ana",
  respostas: { pessoas_urgentes: "sócios", assinatura: "Ana, Empresa Teste" },
};
export const BETO = {
  id: "beto",
  arquetipo: "analista-dados",
  nome: "Beto",
  respostas: { categorias: "vendas e fornecedores", moeda_formato: "R$ 1.234,56" },
};

type NoEntradaDados = z.input<typeof No>;
type AgenteDados = z.input<typeof Planta>["agentes"][number];

export const entrada = (id: string): NoEntradaDados => ({ id, tipo: "entrada", rotulo: `Entrada ${id}` });
export const agente = (id: string, agente_id: string): NoEntradaDados => ({
  id,
  tipo: "agente",
  agente_id,
  tarefa: `Tarefa do bloco ${id}`,
});
export const aprovacao = (id: string): NoEntradaDados => ({ id, tipo: "aprovacao", rotulo: `Aprovação ${id}` });
export const saida = (id: string): NoEntradaDados => ({ id, tipo: "saida", rotulo: `Saída ${id}` });

/** Monta uma planta pequena: blocos + ligações como pares [de, para]. */
export function planta(
  nos: NoEntradaDados[],
  ligacoes: [string, string][],
  agentes: AgenteDados[] = [ANA, BETO],
): Planta {
  return Planta.parse({
    versao: 1,
    nome: "teste",
    caderno: { empresa: "Empresa Teste" },
    agentes,
    fluxo: { nos, ligacoes: ligacoes.map(([de, para]) => ({ de, para })) },
  });
}
