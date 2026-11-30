import { describe, expect, it } from "vitest";
import { fluxoDoModelo, lerPlano, MAXIMO_DE_ETAPAS, modeloDoPlano, Planta, validarPlanta } from "../src";
import { catalogo } from "./apoio";

const etapa = (id: string, cargo: string, depende_de: string[] = []) => ({ id, cargo, instrucao: `Faça ${id}.`, depende_de });

describe("orquestrador: o plano do Dot (etapa 5)", () => {
  it("lê o JSON mesmo embrulhado em ```json e com texto em volta", () => {
    const texto = 'Aqui está:\n```json\n{"titulo":"Relatório","etapas":[{"id":"Pesquisa de Preços","cargo":"pesquisador","instrucao":"Pesquise."}],"formato":"documento"}\n```\nPronto.';
    const plano = lerPlano(texto, catalogo);
    expect(plano.etapas[0]).toMatchObject({ id: "pesquisa-de-precos", cargo: "pesquisador" });
    expect(plano.formato).toBe("documento");
  });

  it("aceita o nome do personagem no lugar do cargo e recusa cargo que não existe", () => {
    expect(lerPlano(JSON.stringify({ titulo: "x", etapas: [etapa("a", "Byte")] }), catalogo).etapas[0]!.cargo).toBe("analista-dados");
    expect(() => lerPlano(JSON.stringify({ titulo: "x", etapas: [etapa("a", "astronauta")] }), catalogo)).toThrow(/astronauta/);
  });

  it("dependência só para trás (não tem ciclo) e no máximo 4 etapas", () => {
    const plano = lerPlano(
      JSON.stringify({
        titulo: "x",
        etapas: [etapa("a", "pesquisador", ["b"]), etapa("b", "analista-dados", ["a"]), etapa("c", "criador-conteudo"), etapa("d", "revisor-qualidade"), etapa("e", "estrategista")],
      }),
      catalogo,
    );
    expect(plano.etapas).toHaveLength(MAXIMO_DE_ETAPAS);
    expect(plano.etapas[0]!.depende_de).toEqual([]); // "b" vinha depois: cortado
    expect(plano.etapas[1]!.depende_de).toEqual(["a"]);
  });

  it("o plano vira um fluxo válido: todos recebem o pedido; aprovação só com um resultado final", () => {
    const plano = lerPlano(
      JSON.stringify({
        titulo: "Comparativo de fornecedores",
        etapas: [etapa("pesquisa", "pesquisador"), etapa("analise", "analista-dados", ["pesquisa"]), etapa("texto", "criador-conteudo", ["analise"])],
        formato: "documento",
        aprovacao: true,
      }),
      catalogo,
    );
    const modelo = modeloDoPlano(plano);
    const fluxo = fluxoDoModelo(modelo, (cargo) => `ag-${cargo}`);
    const agentes = ["pesquisador", "analista-dados", "criador-conteudo"].map((c) => ({ id: `ag-${c}`, arquetipo: c, nome: c }));
    const r = validarPlanta(Planta.parse({ versao: 1, nome: plano.titulo, caderno: { empresa: "X" }, agentes, fluxo }), catalogo);
    expect(r.ok).toBe(true);
    expect(fluxo.ligacoes).toEqual(
      expect.arrayContaining([
        { de: "pedido", para: "analise" },
        { de: "pesquisa", para: "analise" },
        { de: "texto", para: "aprovar" },
        { de: "aprovar", para: "resultado" },
      ]),
    );
    // Dois resultados finais: sem aprovação (ela precisa de um agente só antes), a saída junta os dois.
    const dois = modeloDoPlano({ ...plano, etapas: [plano.etapas[0]!, { ...plano.etapas[2]!, depende_de: [] }] });
    expect(dois.etapas.some((e) => e.tipo === "aprovacao")).toBe(false);
    expect(dois.etapas.at(-1)).toMatchObject({ tipo: "saida", de: ["pesquisa", "texto"] });
  });
});
