import { describe, expect, it } from "vitest";
import { Planta, validarPlanta } from "../src/index";
import { aprovacao, catalogo, catalogoComObrigatorias, DADOS, entrada, papelaria, parte, planta, saida } from "./apoio";

const erros = (p: Planta) => validarPlanta(p, catalogo).problemas.filter((x) => x.nivel === "erro");
const avisos = (p: Planta) => validarPlanta(p, catalogo).problemas.filter((x) => x.nivel === "aviso");

describe("validarPlanta", () => {
  it("o exemplo da papelaria é válido, sem avisos", () => {
    const r = validarPlanta(papelaria, catalogo);
    expect(r.problemas).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("calcula a ordem respeitando dependências e, no empate, a ordem do canvas", () => {
    expect(validarPlanta(papelaria, catalogo).plano?.ordem).toEqual([
      "emails",
      "triagem",
      "respostas",
      "revisar",
      "rascunhos",
      "financeiro",
      "resumo-financeiro",
    ]);
  });

  it("acusa caminho circular mostrando o caminho", () => {
    const p = planta(
      [entrada("e"), parte("a"), parte("b", DADOS), saida("s")],
      [["e", "a"], ["a", "b"], ["b", "a"], ["b", "s"]],
    );
    const r = validarPlanta(p, catalogo);
    expect(r.ok).toBe(false);
    expect(r.plano).toBeUndefined();
    expect(erros(p).map((e) => e.mensagem)).toContain(
      "O fluxo anda em círculo: Tarefa do bloco a → Tarefa do bloco b → Tarefa do bloco a. Um bloco não pode depender do próprio resultado.",
    );
  });

  it("exige pelo menos uma parte", () => {
    const p = planta([entrada("e"), saida("s")], [["e", "s"]]);
    expect(erros(p).map((e) => e.mensagem)).toContain("Coloque pelo menos uma parte no fluxo.");
  });

  it("aprovação precisa de exatamente uma parte antes", () => {
    const p = planta(
      [entrada("e"), parte("a"), parte("b", DADOS), aprovacao("ap"), saida("s")],
      [["e", "a"], ["e", "b"], ["a", "ap"], ["b", "ap"], ["ap", "s"]],
    );
    expect(erros(p)).toEqual([
      expect.objectContaining({ no_id: "ap", mensagem: expect.stringMatching(/exatamente uma parte \(hoje recebe 2\)/) }),
    ]);
  });

  it("aprovação logo depois de uma entrada não faz sentido", () => {
    const p = planta(
      [entrada("e"), aprovacao("ap"), parte("a"), saida("s")],
      [["e", "ap"], ["ap", "a"], ["a", "s"]],
    );
    expect(erros(p).map((e) => e.mensagem)).toContain('A aprovação "Aprovação ap" precisa vir logo depois de uma parte.');
  });

  it("entrada não recebe ligações e saída não leva a nada", () => {
    const p = planta(
      [entrada("e"), parte("a"), saida("s"), entrada("e2")],
      [["e", "a"], ["a", "s"], ["s", "e2"]],
    );
    const mensagens = erros(p).map((e) => e.mensagem);
    expect(mensagens).toContain('A entrada "Entrada e2" não pode receber ligações: ela é o começo do fluxo.');
    expect(mensagens).toContain('A saída "Saída s" não pode levar a outro bloco: ela é o fim do fluxo.');
  });

  it("saída sem nada chegando é erro", () => {
    const p = planta([entrada("e"), parte("a"), saida("s"), saida("vazia")], [["e", "a"], ["a", "s"]]);
    expect(erros(p)).toEqual([expect.objectContaining({ no_id: "vazia", mensagem: 'A saída "Saída vazia" não recebe nada.' })]);
  });

  it("acusa parte com uma receita que não existe", () => {
    const p = planta([entrada("e"), parte("a", "astronauta"), saida("s")], [["e", "a"], ["a", "s"]]);
    expect(erros(p)).toEqual([
      expect.objectContaining({ no_id: "a", mensagem: 'A parte "Tarefa do bloco a" usa um tipo de trabalho que não existe ("astronauta").' }),
    ]);
  });

  it("pergunta obrigatória sem resposta vira aviso: não trava a execução (D17)", () => {
    const p = planta(
      [entrada("e"), parte("a"), parte("b"), saida("s")],
      [["e", "a"], ["a", "b"], ["b", "s"]],
      { empresa: "Empresa Teste", respostas: { "assistente-geral": { assinatura: "Ana" } } },
    );
    const r = validarPlanta(p, catalogoComObrigatorias);
    expect(r.problemas.filter((x) => x.nivel === "erro")).toEqual([]);
    // Um aviso por receita, não por parte.
    expect(r.problemas.filter((x) => x.nivel === "aviso")).toEqual([
      expect.objectContaining({ no_id: "a", mensagem: 'Preferências › Geral: falta responder "De quem as mensagens são sempre urgentes?".' }),
    ]);
  });

  it("ligação repetida vira aviso e é ignorada", () => {
    const p = planta([entrada("e"), parte("a"), saida("s")], [["e", "a"], ["e", "a"], ["a", "s"]]);
    const r = validarPlanta(p, catalogo);
    expect(r.ok).toBe(true);
    expect(r.plano?.antecessores.get("a")).toEqual(["e"]);
    expect(avisos(p).map((a) => a.mensagem)).toEqual(['A ligação "Entrada e" → "Tarefa do bloco a" aparece duas vezes; uma foi ignorada.']);
  });

  it("avisa quando o resultado de uma parte não vai para lugar nenhum", () => {
    const p = planta([entrada("e"), parte("a"), parte("b", DADOS), saida("s")], [["e", "a"], ["e", "b"], ["a", "s"]]);
    expect(validarPlanta(p, catalogo).ok).toBe(true);
    expect(avisos(p).map((a) => a.mensagem)).toEqual([
      'O resultado de "Tarefa do bloco b" não vai para lugar nenhum. Ligue a uma saída ou a outra parte.',
    ]);
  });

  it("acusa ligação para bloco inexistente e laço em si mesmo", () => {
    const p = planta([entrada("e"), parte("a"), saida("s")], [["e", "a"], ["a", "s"], ["a", "x"], ["a", "a"]]);
    const mensagens = erros(p).map((e) => e.mensagem);
    expect(mensagens).toContain("Há uma ligação com um bloco que não existe (a → x).");
    expect(mensagens).toContain('"Tarefa do bloco a" está ligado a si mesmo.');
  });
});
