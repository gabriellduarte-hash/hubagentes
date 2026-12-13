import { describe, expect, it } from "vitest";
import { criarCatalogo } from "@hubagentes/nucleo";
import { catalogo } from "../src/dados/catalogo";
import { plantaExemplo } from "../src/dados/exemplo";
import { dePlanta, ligacaoCanvas } from "../src/estado/conversao";
import { diagnosticar, problemasDoBloco } from "../src/estado/diagnostico";
import type { Rascunho } from "../src/estado/tipos";

const exemplo = (): Rascunho => dePlanta(plantaExemplo);

/** As receitas de hoje não têm pergunta obrigatória; para testar o aviso, a geral ganha duas. */
const catalogoComObrigatoria = criarCatalogo(
  [...catalogo.values()].map((c) =>
    c.id === "assistente-geral"
      ? { ...c, perguntas: c.perguntas.map((p) => (["pessoas_urgentes", "assinatura"].includes(p.id) ? { ...p, obrigatoria: true } : p)) }
      : c,
  ),
);

describe("diagnóstico do rascunho", () => {
  it("o exemplo não tem nenhum problema", () => {
    const d = diagnosticar(exemplo(), catalogo);
    expect(d.problemas).toEqual([]);
    expect([d.erros, d.avisos]).toEqual([0, 0]);
  });

  it("campo vazio vira mensagem amigável presa ao bloco", () => {
    const r = exemplo();
    const emails = r.nos.find((n) => n.id === "emails")!;
    if (emails.data.tipo === "entrada") emails.data.rotulo = "  ";
    const d = diagnosticar(r, catalogo);
    expect(d.porNo.get("emails")).toEqual([
      { nivel: "erro", mensagem: "Dê um nome a este bloco de entrada.", no_id: "emails" },
    ]);
    expect(d.erros).toBe(1);
  });

  it("parte sem instrução não é problema: vale o trabalho de sempre", () => {
    const r = exemplo();
    const triagem = r.nos.find((n) => n.id === "triagem")!;
    if (triagem.data.tipo === "parte") triagem.data.instrucoes = "";
    expect(diagnosticar(r, catalogo).problemas).toEqual([]);
  });

  it("com campos vazios, problemas de estrutura continuam aparecendo", () => {
    const r = exemplo();
    r.caderno.empresa = "";
    r.caderno.respostas = {};
    const d = diagnosticar(r, catalogo);
    const mensagens = d.problemas.map((p) => p.mensagem);
    // Sem nome da empresa a tarefa roda; fica só o aviso (D17).
    expect(d.problemas).toContainEqual({ nivel: "aviso", mensagem: "Dê o nome da empresa no Caderno: as instruções ficam mais certeiras." });
    expect(mensagens).toEqual(expect.arrayContaining([expect.stringContaining("nome da empresa")]));
    // Pergunta obrigatória sem resposta vira aviso, com o tipo de trabalho (catálogo com obrigatórias).
    const comObrigatoria = diagnosticar(r, catalogoComObrigatoria);
    expect(comObrigatoria.problemas.map((p) => p.mensagem)).toContain('Preferências › Geral: falta responder "De quem as mensagens são sempre urgentes?".');
  });

  it("uma pergunta sem resposta aparece uma vez, na primeira parte daquele tipo de trabalho", () => {
    const r = exemplo();
    r.caderno.respostas = { ...r.caderno.respostas, "assistente-geral": { ...r.caderno.respostas["assistente-geral"], assinatura: "" } };
    const d = diagnosticar(r, catalogoComObrigatoria);
    // A triagem e as respostas são do mesmo tipo: o aviso fica na triagem; os dados ficam limpos.
    expect(problemasDoBloco(d, "triagem").map((p) => p.mensagem)).toEqual([expect.stringContaining("Como os rascunhos devem ser assinados?")]);
    expect(problemasDoBloco(d, "respostas")).toEqual([]);
    expect(problemasDoBloco(d, "financeiro")).toEqual([]);
  });

  it("acusa círculo mesmo que o canvas tenha deixado passar", () => {
    const r = exemplo();
    r.ligacoes.push(ligacaoCanvas("respostas", "triagem"));
    const d = diagnosticar(r, catalogo);
    expect(d.problemas.some((p) => p.mensagem.startsWith("O fluxo anda em círculo"))).toBe(true);
  });
});
