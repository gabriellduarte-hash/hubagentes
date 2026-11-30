import { describe, expect, it } from "vitest";
import { criarCatalogo } from "@hubagentes/nucleo";
import { catalogo } from "../src/dados/catalogo";
import { plantaExemplo } from "../src/dados/exemplo";
import { dePlanta, ligacaoCanvas } from "../src/estado/conversao";
import { diagnosticar, problemasDoBloco } from "../src/estado/diagnostico";
import type { Rascunho } from "../src/estado/tipos";

const exemplo = (): Rascunho => dePlanta(plantaExemplo);

/** Os cargos de hoje não têm pergunta obrigatória; para testar o aviso, o Dot ganha duas. */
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

  it("bloco de agente sem instrução não é problema: vale o trabalho de sempre", () => {
    const r = exemplo();
    const triagem = r.nos.find((n) => n.id === "triagem")!;
    if (triagem.data.tipo === "agente") triagem.data.tarefa = "";
    expect(diagnosticar(r, catalogo).problemas).toEqual([]);
  });

  it("com campos vazios, problemas de estrutura continuam aparecendo", () => {
    const r = exemplo();
    r.caderno.empresa = "";
    r.agentes[0]!.respostas = {};
    const d = diagnosticar(r, catalogo);
    const mensagens = d.problemas.map((p) => p.mensagem);
    // Sem nome da empresa a tarefa roda; fica só o aviso (D17).
    expect(d.problemas).toContainEqual({ nivel: "aviso", mensagem: "Dê o nome da empresa no Caderno: as instruções ficam mais certeiras." });
    expect(mensagens).toEqual(expect.arrayContaining([expect.stringContaining("nome da empresa")]));
    // Pergunta obrigatória sem resposta vira aviso, com o nome do personagem (catálogo com obrigatórias).
    const comObrigatoria = diagnosticar(r, catalogoComObrigatoria);
    expect(comObrigatoria.problemas.map((p) => p.mensagem)).toContain('Dot: falta responder "De quem as mensagens são sempre urgentes?".');
  });

  it("problemas do agente aparecem em todos os blocos dele", () => {
    const r = exemplo();
    r.agentes[0]!.respostas = { ...r.agentes[0]!.respostas, assinatura: "" };
    const d = diagnosticar(r, catalogoComObrigatoria);
    // O Dot faz a triagem e as respostas: o problema dele aparece nos dois blocos; o Byte fica limpo.
    expect(problemasDoBloco(d, "triagem", "dot").map((p) => p.agente_id)).toEqual(["dot"]);
    expect(problemasDoBloco(d, "respostas", "dot").map((p) => p.agente_id)).toEqual(["dot"]);
    expect(problemasDoBloco(d, "financeiro", "byte")).toEqual([]);
  });

  it("acusa círculo mesmo que o canvas tenha deixado passar", () => {
    const r = exemplo();
    r.ligacoes.push(ligacaoCanvas("respostas", "triagem"));
    const d = diagnosticar(r, catalogo);
    expect(d.problemas.some((p) => p.mensagem.startsWith("O fluxo anda em círculo"))).toBe(true);
  });
});
