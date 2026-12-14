import { describe, expect, it } from "vitest";
import {
  anexosDaExecucao,
  type Agendamento,
  aprovacoesPendentes,
  cancelarRodada,
  comecarRodada,
  type ContextoVida,
  conferirAgenda,
  decidirAprovacao,
  entradaPendente,
  entregarEtapa,
  etapaAtual,
  receberEntrada,
  rodadaAberta,
  type Tarefa,
  type Vida,
  vidaNova,
} from "../src/index";
import { catalogo, papelaria } from "./apoio";

const DIAS_UTEIS: Agendamento = { tipo: "semanal", dias: ["seg", "ter", "qua", "qui", "sex"], hora: "08:00" };

/** Os horários do teste são do relógio local (new Date(…)): a tarefa usa o fuso deste computador. */
const FUSO_LOCAL = Intl.DateTimeFormat().resolvedOptions().timeZone;

function tarefaExemplo(agendamento: Agendamento = { tipo: "manual" }): Tarefa {
  return {
    id: "papelaria",
    nome: papelaria.nome,
    descricao: "",
    agendamento,
    fuso: FUSO_LOCAL,
    ativa: true,
    criada_em: new Date(2026, 10, 20, 9, 0).toISOString(), // sexta 20/11 09:00
    fluxo: structuredClone(papelaria.fluxo),
  };
}

function contexto(tarefa: Tarefa, agora = new Date(2026, 10, 24, 10, 0), via?: string): ContextoVida {
  let n = 0;
  return {
    agora,
    novoId: () => `id-${++n}`,
    catalogo,
    tarefa,
    caderno: papelaria.caderno,
    via,
  };
}

const tipos = (vida: Vida) => vida.eventos.map((e) => e.tipo);

describe("execução pela conversa", () => {
  it("pede o material, conduz as etapas, para na aprovação e conclui", () => {
    const tarefa = tarefaExemplo();
    const ctx = contexto(tarefa);
    let vida = comecarRodada(vidaNova(), ctx);

    expect(rodadaAberta(vida)).toMatchObject({ numero: 1, gatilho: "manual", estado: "coletando" });
    expect(entradaPendente(vida, tarefa)?.rotulo).toBe("E-mails do dia");
    expect(vida.eventos.at(-1)?.texto).toBe("Para começar, preciso de: E-mails do dia.");

    vida = receberEntrada(vida, ctx, "e-mail 1\ne-mail 2");
    expect(rodadaAberta(vida)?.estado).toBe("em_andamento");
    expect(etapaAtual(vida, catalogo)?.parte.titulo).toBe("Separar e resumir os e-mails");

    vida = entregarEtapa(vida, ctx, "triagem");
    expect(etapaAtual(vida, catalogo)?.parte).toMatchObject({ titulo: "Rascunhar as respostas", receita: "assistente-geral" }); // a mesma receita, outra instrução
    vida = entregarEtapa(vida, ctx, "rascunhos v1");
    // A aprovação espera; o ramo financeiro segue.
    expect(aprovacoesPendentes(vida)).toEqual(["revisar"]);
    expect(etapaAtual(vida, catalogo)?.parte.titulo).toBe("Listar pedidos e cobranças");
    vida = entregarEtapa(vida, ctx, "boletos");
    expect(rodadaAberta(vida)?.estado).toBe("aguardando_voce");

    const pedido = vida.eventos.find((e) => e.tipo === "aprovacao_pedida");
    expect(pedido?.dados).toEqual({ de: "Rascunhar as respostas", conteudo: "rascunhos v1" });

    vida = decidirAprovacao(vida, ctx, "revisar", "aprovar");
    expect(vida.execucao).toBeUndefined();
    expect(vida.rodadas[0]).toMatchObject({ estado: "concluida", resumo: "2 resultados" });
    expect(tipos(vida)).toEqual([
      "execucao_iniciada",
      "pedido_entrada",
      "entrada",
      "etapa",
      "entrega",
      "etapa",
      "entrega",
      "aprovacao_pedida",
      "etapa",
      "entrega",
      "aprovado",
      "concluida",
    ]);
    const saidas = vida.eventos.at(-1)?.dados?.saidas as { rotulo: string; conteudo: string }[];
    expect(saidas.map((s) => [s.rotulo, s.conteudo])).toEqual([
      ["Rascunhos aprovados", "rascunhos v1"],
      ["Resumo financeiro", "boletos"],
    ]);
  });

  it("pedir ajuste registra o comentário e a parte volta numa nova tentativa", () => {
    const ctx = contexto(tarefaExemplo());
    let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "e-mails");
    vida = entregarEtapa(vida, ctx, "triagem");
    vida = entregarEtapa(vida, ctx, "rascunhos v1");
    vida = entregarEtapa(vida, ctx, "boletos");
    vida = decidirAprovacao(vida, ctx, "revisar", "ajustar", "Cite o prazo de 2 dias úteis.");

    const etapa = etapaAtual(vida, catalogo);
    expect(etapa).toMatchObject({ no_id: "respostas", tentativa: 2 });
    expect(etapa?.pedido.texto).toContain("- Cite o prazo de 2 dias úteis.");
    expect(vida.eventos.at(-2)).toMatchObject({ tipo: "ajuste", autor: "voce", texto: "Cite o prazo de 2 dias úteis." });
    expect(vida.eventos.at(-1)).toMatchObject({ tipo: "etapa", autor: "assistente-geral", dados: { tentativa: 2 } });
  });

  it("quando uma IA conectada age, o registro diz por onde veio", () => {
    const ctx = contexto(tarefaExemplo(), undefined, "Claude Code");
    let vida = comecarRodada(vidaNova(), ctx);
    expect(vida.eventos[0]?.texto).toBe("Execução #1, iniciada por Claude Code.");
    vida = receberEntrada(vida, ctx, "e-mails");
    vida = entregarEtapa(vida, ctx, "triagem");
    const entrega = vida.eventos.find((e) => e.tipo === "entrega");
    expect(entrega?.dados).toEqual({ tentativa: 1, via: "Claude Code" });
    // O fluxo andando (pedido de material, etapa atribuída) não leva "via": só ações de alguém.
    expect(vida.eventos.find((e) => e.tipo === "pedido_entrada")?.dados).toBeUndefined();
    expect(vida.eventos.find((e) => e.tipo === "etapa")?.dados).toEqual({ tentativa: 1, titulo: "Separar e resumir os e-mails" });
  });

  it("não deixa abrir duas execuções, e cancelar fecha a aberta", () => {
    const ctx = contexto(tarefaExemplo());
    let vida = comecarRodada(vidaNova(), ctx);
    expect(() => comecarRodada(vida, ctx)).toThrow(/execução #1 ainda está aberta/);
    vida = cancelarRodada(vida, ctx);
    expect(rodadaAberta(vida)).toBeUndefined();
    expect(vida.rodadas[0]?.estado).toBe("cancelada");
    expect(comecarRodada(vida, ctx).rodadas.at(-1)?.numero).toBe(2);
  });

  it("fluxo com problema vira mensagem de erro, sem abrir execução", () => {
    const tarefa = tarefaExemplo();
    const emails = tarefa.fluxo.nos.find((n) => n.id === "emails");
    if (emails?.tipo === "entrada") emails.rotulo = "";
    const vida = comecarRodada(vidaNova(), contexto(tarefa));
    expect(vida.rodadas).toEqual([]);
    expect(vida.eventos[0]).toMatchObject({ tipo: "erro", texto: "Não deu para executar: o fluxo tem 1 problema para resolver." });
    expect(vida.eventos[0]?.dados?.problemas).toEqual(["Dê um nome a este bloco de entrada."]);
  });

  it("parte sem instrução usa o trabalho de sempre da receita", () => {
    const tarefa = tarefaExemplo();
    const triagem = tarefa.fluxo.nos.find((n) => n.id === "triagem");
    if (triagem?.tipo === "parte") triagem.instrucoes = "";
    const ctx = contexto(tarefa);
    const vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "1) Colégio: 200 cadernos.");
    const padrao = catalogo.get("assistente-geral")!.tarefa_padrao;
    expect(vida.eventos.find((e) => e.tipo === "etapa")).toMatchObject({ autor: "assistente-geral", texto: padrao, dados: { padrao: true } });
    const etapa = etapaAtual(vida, catalogo);
    expect(etapa?.padrao).toBe(true);
    expect(etapa?.pedido.texto).toContain(padrao);
  });

  it("recusa entrega vazia e entrega fora de hora", () => {
    const ctx = contexto(tarefaExemplo());
    const coletando = comecarRodada(vidaNova(), ctx);
    expect(() => entregarEtapa(coletando, ctx, "x")).toThrow(/Nenhuma parte está esperando/);
    const rodando = receberEntrada(coletando, ctx, "e-mails");
    expect(() => entregarEtapa(rodando, ctx, "   ")).toThrow(/Cole a resposta/);
  });
});

describe("agendamento", () => {
  it("horários que passaram com o hub desligado: registra os perdidos e roda uma vez", () => {
    const tarefa = tarefaExemplo(DIAS_UTEIS); // criada sexta 20/11 09:00
    const ctx = contexto(tarefa, new Date(2026, 10, 24, 10, 0)); // terça 24/11 10:00
    const { vida, disparou } = conferirAgenda(vidaNova(), ctx);
    expect(disparou).toBe(true);
    expect(vida.eventos[0]).toMatchObject({ tipo: "perdida" });
    // Às 10:00, o das 08:00 de hoje também passou com o hub desligado (Etapa 38: mais de 15 minutos).
    expect(vida.eventos[0]?.texto).toBe("2 horários passaram com o HUD de Criação desligado (ontem às 08:00, hoje às 08:00). Rodando uma vez agora.");
    expect(vida.eventos[1]).toMatchObject({ tipo: "disparo", texto: "Execução #1, pelo agendamento de hoje às 08:00." });
    expect(vida.rodadas[0]).toMatchObject({ gatilho: "agendamento", estado: "coletando" });
    expect(vida.conferido_ate).toBe(ctx.agora.toISOString());
  });

  it("nada a fazer quando nenhum horário venceu", () => {
    const tarefa = tarefaExemplo(DIAS_UTEIS);
    const vida: Vida = { ...vidaNova(), conferido_ate: new Date(2026, 10, 24, 8, 30).toISOString() };
    const r = conferirAgenda(vida, contexto(tarefa, new Date(2026, 10, 24, 10, 0)));
    expect(r).toEqual({ vida, disparou: false });
  });

  it("com execução aberta, o horário é pulado e registrado", () => {
    const tarefa = tarefaExemplo(DIAS_UTEIS);
    const ctx = contexto(tarefa, new Date(2026, 10, 24, 10, 0));
    const aberta = { ...comecarRodada(vidaNova(), ctx), conferido_ate: new Date(2026, 10, 24, 7, 0).toISOString() };
    const { vida, disparou } = conferirAgenda(aberta, ctx);
    expect(disparou).toBe(false);
    expect(vida.eventos.at(-1)).toMatchObject({
      tipo: "pulada",
      texto: "O horário de hoje às 08:00 foi pulado: a execução #1 ainda está aberta.",
    });
  });

  it("pausada ou manual não dispara", () => {
    const pausada = { ...tarefaExemplo(DIAS_UTEIS), ativa: false };
    expect(conferirAgenda(vidaNova(), contexto(pausada)).disparou).toBe(false);
    expect(conferirAgenda(vidaNova(), contexto(tarefaExemplo())).disparou).toBe(false);
  });
});

describe("anexos do pedido (D35)", () => {
  it("a entrada guarda as referências dos originais, e cada execução vê só os dela", () => {
    const tarefa = tarefaExemplo();
    const ctx = contexto(tarefa);
    const anexo = { id: "a".repeat(64), nome: "contrato.docx", tamanho: 1200 };
    let vida = comecarRodada(vidaNova(), ctx);
    vida = receberEntrada(vida, ctx, "Resuma.\n\n### Arquivo anexado: contrato.docx\n\nCláusula 1", [anexo, { id: "ruim", nome: "x", tamanho: 1 } as never]);
    const entrada = vida.eventos.find((e) => e.tipo === "entrada")!;
    expect(entrada.dados?.anexos).toEqual([anexo]);
    expect(anexosDaExecucao(vida, entrada.execucao_id!)).toEqual([anexo]);
    expect(anexosDaExecucao(vida, "outra-execucao")).toEqual([]);
    expect(anexosDaExecucao(undefined, entrada.execucao_id!)).toEqual([]);
  });

  it("sem anexos, a entrada fica como antes", () => {
    const ctx = contexto(tarefaExemplo());
    const vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "e-mails");
    expect(vida.eventos.find((e) => e.tipo === "entrada")?.dados).toEqual({ rotulo: "E-mails do dia" });
  });
});

