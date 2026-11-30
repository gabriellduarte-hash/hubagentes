import { describe, expect, it } from "vitest";
import { analisarArquetipo, criarCatalogo, ErroHub } from "../src/index";
import { PASTA_AGENTES_NATIVOS } from "../src/node";
import { catalogo } from "./apoio";

const MINIMO = `
id: teste
nome: Cargo de Teste
personagem: { nome: Teco, lema: Testa tudo. }
icone: teste
descricao: Só para teste.
tarefa_padrao: Teste o material.
personalidade: { tom: neutro, formalidade: media }
missao: Testar.
sabe_fazer: [testar]
entrega: [teste]
nunca: [quebrar]
checklist: [Testei?]
perguntas:
  - { id: p1, pergunta: Primeira?, obrigatoria: true }
`;

describe("catálogo de cargos", () => {
  it("carrega os 8 cargos da pasta, em ordem alfabética", () => {
    expect([...catalogo.keys()]).toEqual([
      "analista-dados",
      "assistente-geral",
      "criador-conteudo",
      "desenvolvedor",
      "estrategista",
      "investigador-tecnico",
      "pesquisador",
      "revisor-qualidade",
    ]);
  });

  it("todo cargo tem perguntas, limites, capacidades e ferramentas (D22)", () => {
    for (const cargo of catalogo.values()) {
      expect(cargo.perguntas.length, cargo.id).toBeGreaterThan(0);
      expect(cargo.nunca.length, cargo.id).toBeGreaterThan(0);
      expect(cargo.capacidades.length, cargo.id).toBeGreaterThan(0);
      expect(cargo.ferramentas.length, cargo.id).toBeGreaterThan(0);
    }
    // Ninguém oferece a mesma capacidade: a delegação sabe para quem mandar.
    const todas = [...catalogo.values()].flatMap((c) => c.capacidades);
    expect(new Set(todas).size).toBe(todas.length);
  });

  it("os limites dos cargos são escritos sem o 'nunca' na frente", () => {
    for (const cargo of catalogo.values()) {
      for (const limite of cargo.nunca) expect(limite, cargo.id).not.toMatch(/^(nunca|não)\s/i);
    }
  });

  it("aceita um cargo mínimo e aplica os padrões", () => {
    const cargo = analisarArquetipo(MINIMO);
    expect(cargo.recebe).toEqual([]);
    expect(cargo.perguntas[0]?.obrigatoria).toBe(true);
  });

  it("recusa campo com nome errado, citando o campo", () => {
    const comErro = MINIMO.replace("sabe_fazer:", "sabe-fazer:");
    expect(() => analisarArquetipo(comErro, "teste.yaml")).toThrow(/sabe-fazer/);
  });

  it("recusa YAML quebrado com mensagem legível", () => {
    expect(() => analisarArquetipo("id: [sem fechar", "quebrado.yaml")).toThrow(/quebrado\.yaml: o YAML não pôde ser lido/);
  });

  it("recusa perguntas com id repetido", () => {
    const repetido = MINIMO.replace(
      "  - { id: p1, pergunta: Primeira?, obrigatoria: true }",
      "  - { id: p1, pergunta: Primeira? }\n  - { id: p1, pergunta: Segunda? }",
    );
    expect(() => analisarArquetipo(repetido)).toThrow(/mesmo id/);
  });

  it("recusa dois cargos com o mesmo id", () => {
    const cargo = analisarArquetipo(MINIMO);
    expect(() => criarCatalogo([cargo, cargo])).toThrow(ErroHub);
  });

  it("a pasta padrão aponta para os agentes nativos (pacotes HPS, etapa 10)", () => {
    expect(PASTA_AGENTES_NATIVOS).toMatch(/hubagentes[\\/]agentes-nativos[\\/]$/);
  });
});
