import { describe, expect, it } from "vitest";
import {
  analisarExecucao,
  decidir,
  entregar,
  ErroHub,
  type Execucao,
  iniciarExecucao,
  proximaEtapa,
  type Resposta,
  situacao,
} from "../src/index";
import { aprovacao, catalogo, DADOS, entrada, entradasPapelaria, papelaria, parte, planta, saida } from "./apoio";

const FIXO = { id: "teste", agora: "2026-11-22T12:00:00.000Z" };

/** Atalho: pede a próxima etapa e devolve [novaExecucao, resposta]. */
function proxima(ex: Execucao): [Execucao, Resposta] {
  const { execucao, resposta } = proximaEtapa(ex, catalogo);
  return [execucao, resposta];
}

function etapaDe(resposta: Resposta) {
  if (resposta.tipo !== "etapa") throw new Error(`esperava etapa, veio ${resposta.tipo}`);
  return resposta.etapa;
}

describe("execução do exemplo da papelaria", () => {
  it("percorre o fluxo inteiro: etapas, espera de aprovação, outro ramo e conclusão", () => {
    let ex = iniciarExecucao(papelaria, entradasPapelaria, catalogo, FIXO);
    let r: Resposta;

    [ex, r] = proxima(ex);
    expect(etapaDe(r).parte).toEqual({
      id: "triagem",
      titulo: "Separar e resumir os e-mails",
      receita: "assistente-geral",
      nome: "Assistente Geral",
      icone: "conversa",
    });
    ex = entregar(ex, "triagem", "Urgente: Colégio Santa Rita, Márcia. Hoje: Juliana. Pode esperar: newsletter.");

    [ex, r] = proxima(ex);
    const respostas = etapaDe(r);
    expect(respostas.no_id).toBe("respostas");
    expect(respostas.pedido.texto).toContain("### De: E-mails do dia\n1) De: Colégio Santa Rita");
    expect(respostas.pedido.texto).toContain("### De: Separar e resumir os e-mails\nUrgente: Colégio Santa Rita");
    ex = entregar(ex, "respostas", "Rascunhos v1");

    // A aprovação fica esperando, mas o ramo financeiro segue.
    [ex, r] = proxima(ex);
    expect(etapaDe(r).no_id).toBe("financeiro");
    ex = entregar(ex, "financeiro", "Boleto Lápis de Ouro: R$ 1.840,00, vence sexta.");

    [ex, r] = proxima(ex);
    expect(r).toEqual({
      tipo: "aguardando_aprovacao",
      aprovacoes: [
        { no_id: "revisar", rotulo: "Revisar respostas", de: "Rascunhar as respostas", conteudo: "Rascunhos v1" },
      ],
    });
    expect(ex.passos["resumo-financeiro"]?.status).toBe("concluido");

    ex = decidir(ex, "revisar", "aprovar");
    [ex, r] = proxima(ex);
    expect(ex.estado).toBe("concluida");
    expect(r).toEqual({
      tipo: "concluida",
      saidas: [
        { no_id: "rascunhos", rotulo: "Rascunhos aprovados", formato: "email", conteudo: "Rascunhos v1" },
        {
          no_id: "resumo-financeiro",
          rotulo: "Resumo financeiro",
          formato: "planilha",
          conteudo: "Boleto Lápis de Ouro: R$ 1.840,00, vence sexta.",
        },
      ],
    });
  });

  it("pedir ajuste refaz a parte com o comentário e a versão anterior, sem mexer no outro ramo", () => {
    let ex = iniciarExecucao(papelaria, entradasPapelaria, catalogo, FIXO);
    [ex] = proxima(ex);
    ex = entregar(ex, "triagem", "triagem");
    [ex] = proxima(ex);
    ex = entregar(ex, "respostas", "Rascunhos v1");
    [ex] = proxima(ex);
    ex = entregar(ex, "financeiro", "financeiro");
    [ex] = proxima(ex);

    ex = decidir(ex, "revisar", "ajustar", "Assine como Beto e cite o prazo de 2 dias úteis.");
    expect(ex.passos.respostas).toMatchObject({ status: "pendente", anterior: "Rascunhos v1", entregas: 1 });
    expect(ex.passos.revisar?.status).toBe("pendente");
    expect(ex.passos["resumo-financeiro"]?.status).toBe("concluido");

    let r: Resposta;
    [ex, r] = proxima(ex);
    const refazer = etapaDe(r);
    expect(refazer.no_id).toBe("respostas");
    expect(refazer.tentativa).toBe(2);
    expect(refazer.pedido.texto).toContain("Sua versão anterior:\nRascunhos v1");
    expect(refazer.pedido.texto).toContain("- Assine como Beto e cite o prazo de 2 dias úteis.");

    ex = entregar(ex, "respostas", "Rascunhos v2");
    [ex, r] = proxima(ex);
    expect(r.tipo === "aguardando_aprovacao" && r.aprovacoes[0]?.conteudo).toBe("Rascunhos v2");
  });
});

describe("regras da máquina de execução", () => {
  // e → A → ap → s1 ; A → B → s2   (B usa o resultado de A sem passar pela aprovação)
  const ramificada = planta(
    [entrada("e"), parte("a"), aprovacao("ap"), saida("s1"), parte("b", DADOS), saida("s2")],
    [["e", "a"], ["a", "ap"], ["ap", "s1"], ["a", "b"], ["b", "s2"]],
  );

  it("pedir a próxima etapa duas vezes devolve a mesma etapa, sem mudar nada", () => {
    const [ex1, r1] = proxima(iniciarExecucao(papelaria, entradasPapelaria, catalogo, FIXO));
    const [ex2, r2] = proxima(ex1);
    expect(r2).toEqual(r1);
    expect(ex2).toEqual(ex1);
  });

  it("não altera a execução recebida", () => {
    const inicial = iniciarExecucao(papelaria, entradasPapelaria, catalogo, FIXO);
    const copia = structuredClone(inicial);
    const [depois] = proxima(inicial);
    entregar(depois, "triagem", "x");
    expect(inicial).toEqual(copia);
  });

  it("um ajuste reinicia tudo que dependia da parte, inclusive ramos já concluídos", () => {
    let ex = iniciarExecucao(ramificada, { e: "material" }, catalogo, FIXO);
    [ex] = proxima(ex);
    ex = entregar(ex, "a", "A v1");
    let r: Resposta;
    [ex, r] = proxima(ex);
    expect(etapaDe(r).no_id).toBe("b");
    ex = entregar(ex, "b", "B usou A v1");
    [ex] = proxima(ex);
    expect(ex.passos.s2?.status).toBe("concluido");

    ex = decidir(ex, "ap", "ajustar", "Mais curto.");
    expect(situacao(ex).map((s) => [s.no_id, s.status])).toEqual([
      ["e", "concluido"],
      ["a", "pendente"],
      ["ap", "pendente"],
      ["s1", "pendente"],
      ["b", "pendente"],
      ["s2", "pendente"],
    ]);
    [ex, r] = proxima(ex);
    expect(etapaDe(r)).toMatchObject({ no_id: "a", tentativa: 2 });
  });

  it("entregar uma etapa que foi reiniciada por ajuste explica o que houve", () => {
    let ex = iniciarExecucao(ramificada, { e: "material" }, catalogo, FIXO);
    [ex] = proxima(ex);
    ex = entregar(ex, "a", "A v1");
    [ex] = proxima(ex); // b em andamento, ap aguardando
    ex = decidir(ex, "ap", "ajustar", "Refaça.");
    expect(() => entregar(ex, "b", "atrasado")).toThrow(/reiniciada por um ajuste/);
  });

  it("uma saída com duas origens junta os conteúdos com o título de cada parte", () => {
    const p = planta(
      [entrada("e"), parte("a"), parte("b", DADOS), saida("s")],
      [["e", "a"], ["e", "b"], ["a", "s"], ["b", "s"]],
    );
    let ex = iniciarExecucao(p, { e: "material" }, catalogo, FIXO);
    [ex] = proxima(ex);
    ex = entregar(ex, "a", "parte da Ana");
    [ex] = proxima(ex);
    ex = entregar(ex, "b", "parte do Beto");
    const [, r] = proxima(ex);
    expect(r.tipo === "concluida" && r.saidas[0]?.conteudo).toBe(
      "### Tarefa do bloco a\nparte da Ana\n\n### Tarefa do bloco b\nparte do Beto",
    );
  });

  it("recusa começar com entrada vazia, listando todas", () => {
    const p = planta([entrada("e1"), entrada("e2"), parte("a"), saida("s")], [["e1", "a"], ["e2", "a"], ["a", "s"]]);
    expect(() => iniciarExecucao(p, { e1: "  " }, catalogo)).toThrow(
      'Preencha as entradas antes de executar.\n  - "Entrada e1" está vazia\n  - "Entrada e2" está vazia',
    );
  });

  it("recusa começar com planta inválida", () => {
    const p = planta([entrada("e"), saida("s")], [["e", "s"]]);
    expect(() => iniciarExecucao(p, { e: "x" }, catalogo)).toThrow(/Coloque pelo menos uma parte/);
  });

  it("recusa entregas e decisões fora de hora", () => {
    let ex = iniciarExecucao(ramificada, { e: "material" }, catalogo, FIXO);
    expect(() => entregar(ex, "a", "cedo demais")).toThrow(ErroHub);
    [ex] = proxima(ex);
    expect(() => entregar(ex, "a", "   ")).toThrow("A entrega está vazia.");
    expect(() => decidir(ex, "ap", "aprovar")).toThrow(/não está esperando aprovação/);
    expect(() => entregar(ex, "nao-existe", "x")).toThrow(/não existe nesta execução/);
  });

  it("ajuste exige comentário", () => {
    let ex = iniciarExecucao(ramificada, { e: "material" }, catalogo, FIXO);
    [ex] = proxima(ex);
    ex = entregar(ex, "a", "A v1");
    [ex] = proxima(ex);
    expect(() => decidir(ex, "ap", "ajustar", " ")).toThrow(/Diga o que precisa mudar/);
  });

  it("depois de concluída, só responde 'concluída' e recusa mudanças", () => {
    const p = planta([entrada("e"), parte("a"), saida("s")], [["e", "a"], ["a", "s"]]);
    let ex = iniciarExecucao(p, { e: "x" }, catalogo, FIXO);
    [ex] = proxima(ex);
    ex = entregar(ex, "a", "pronto");
    [ex] = proxima(ex);
    expect(ex.estado).toBe("concluida");
    expect(proxima(ex)[1].tipo).toBe("concluida");
    expect(() => entregar(ex, "a", "de novo")).toThrow("Esta execução já terminou.");
  });

  it("a execução sobrevive a ser salva em JSON e lida de volta", () => {
    let ex = iniciarExecucao(papelaria, entradasPapelaria, catalogo, FIXO);
    [ex] = proxima(ex);
    ex = entregar(ex, "triagem", "triagem");
    const relida = analisarExecucao(JSON.parse(JSON.stringify(ex)));
    expect(relida).toEqual(ex);
    expect(proxima(relida)[1]).toEqual(proxima(ex)[1]);
  });
});
