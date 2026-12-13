import { Planta } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { plantaExemplo } from "../src/dados/exemplo";
import {
  dePlanta,
  idLivre,
  LARGURA_COLUNA,
  motivoParaNaoLigar,
  paraIdentificador,
  paraPlanta,
  posicoesAutomaticas,
} from "../src/estado/conversao";

describe("Planta ↔ canvas", () => {
  it("ida e volta preserva a planta do exemplo", () => {
    expect(paraPlanta(dePlanta(plantaExemplo))).toEqual(plantaExemplo);
  });

  it("cada bloco vira um nó do tipo certo, com os dados sem id e posição", () => {
    const r = dePlanta(plantaExemplo);
    const triagem = r.nos.find((n) => n.id === "triagem");
    expect(triagem).toMatchObject({ type: "parte", position: { x: 330, y: 40 }, data: { tipo: "parte", receita: "assistente-geral", titulo: "Separar e resumir os e-mails" } });
    expect(triagem?.data).not.toHaveProperty("id");
    expect(r.ligacoes[0]).toEqual({ id: "emails->triagem", source: "emails", target: "triagem" });
  });

  it("o rascunho é uma cópia: editar não altera a planta original", () => {
    const r = dePlanta(plantaExemplo);
    r.caderno.empresa = "Outra";
    r.nos[0]!.position.x = 999;
    expect(plantaExemplo.caderno.empresa).toBe("Papelaria Ponto Final");
    expect(plantaExemplo.fluxo.nos[0]?.posicao?.x).not.toBe(999);
  });

  it("blocos sem posição ganham coluna pela distância do começo", () => {
    const semPosicao = Planta.parse({
      ...plantaExemplo,
      fluxo: { ...plantaExemplo.fluxo, nos: plantaExemplo.fluxo.nos.map(({ posicao: _p, ...n }) => n) },
    });
    const pos = posicoesAutomaticas(semPosicao);
    expect(pos.get("emails")?.x).toBe(0);
    expect(pos.get("triagem")?.x).toBe(LARGURA_COLUNA);
    expect(pos.get("respostas")?.x).toBe(2 * LARGURA_COLUNA); // depende de triagem
    expect(pos.get("rascunhos")?.x).toBe(4 * LARGURA_COLUNA);
    expect(pos.get("financeiro")).toEqual({ x: LARGURA_COLUNA, y: 170 }); // segunda linha da coluna 1
  });
});

describe("regras de ligação no canvas", () => {
  const r = dePlanta(plantaExemplo);
  const motivo = (de: string, para: string) => motivoParaNaoLigar(r, de, para);

  it.each([
    ["triagem", "emails", "A entrada é o começo do fluxo: não recebe ligações."],
    ["rascunhos", "financeiro", "A saída é o fim do fluxo: não leva a outro bloco."],
    ["triagem", "triagem", "Um bloco não se liga a si mesmo."],
    ["emails", "triagem", "Essa ligação já existe."],
    ["emails", "revisar", "A aprovação vem logo depois de uma parte."],
    ["financeiro", "revisar", "Cada aprovação revisa uma parte só."],
    ["respostas", "triagem", "Essa ligação faria o fluxo andar em círculo."],
  ])("%s → %s: %s", (de, para, esperado) => {
    expect(motivo(de, para)).toBe(esperado);
  });

  it("permite ligação válida", () => {
    expect(motivo("financeiro", "respostas")).toBeNull();
  });
});

describe("nomes e ids", () => {
  it("transforma nomes em ids legíveis", () => {
    expect(paraIdentificador("Ana Júlia")).toBe("ana-julia");
    expect(paraIdentificador("  ¡¿  ", "agente")).toBe("agente");
  });

  it("acha o primeiro id livre", () => {
    expect(idLivre("tarefa", ["a"])).toBe("tarefa");
    expect(idLivre("tarefa", ["tarefa", "tarefa-2"])).toBe("tarefa-3");
  });
});
