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

// As respostas de duas receitas no caderno (D82: antes, de dois agentes).
export const RESPOSTAS = {
  "assistente-geral": { pessoas_urgentes: "sócios", assinatura: "Ana, Empresa Teste" },
  "analista-dados": { categorias: "vendas e fornecedores", moeda_formato: "R$ 1.234,56" },
};
/** As receitas mais usadas nos testes. */
export const GERAL = "assistente-geral";
export const DADOS = "analista-dados";

type NoEntradaDados = z.input<typeof No>;
type CadernoDados = z.input<typeof Planta>["caderno"];

export const entrada = (id: string): NoEntradaDados => ({ id, tipo: "entrada", rotulo: `Entrada ${id}` });
export const parte = (id: string, receita: string = GERAL): NoEntradaDados => ({
  id,
  tipo: "parte",
  receita,
  instrucoes: `Tarefa do bloco ${id}`,
});
export const aprovacao = (id: string): NoEntradaDados => ({ id, tipo: "aprovacao", rotulo: `Aprovação ${id}` });
export const saida = (id: string): NoEntradaDados => ({ id, tipo: "saida", rotulo: `Saída ${id}` });

/** Monta uma planta pequena: blocos + ligações como pares [de, para]. */
export function planta(
  nos: NoEntradaDados[],
  ligacoes: [string, string][],
  caderno: CadernoDados = { empresa: "Empresa Teste", respostas: RESPOSTAS },
): Planta {
  return Planta.parse({
    versao: 2,
    nome: "teste",
    caderno,
    fluxo: { nos, ligacoes: ligacoes.map(([de, para]) => ({ de, para })) },
  });
}
