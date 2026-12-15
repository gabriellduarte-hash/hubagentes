/**
 * Etapa 38, parte 1: tarefas que começam sozinhas. O horário no fuso da tarefa (com o horário de
 * verão), o horário perdido (rodar, pular ou perguntar) e a vez ocupada (pular ou esperar).
 * Os instantes são fixos em UTC: o teste não depende do fuso do computador.
 */
import { describe, expect, it } from "vitest";
import {
  type Agendamento,
  cancelarRodada,
  comecarRodada,
  type ContextoVida,
  conferirAgenda,
  decidirHorarioPerdido,
  descreverGatilhoDaTarefa,
  disparosEntre,
  fusoValido,
  modeloDoRoteiro,
  nomeDoGatilho,
  Operacao,
  oQueSaiu,
  primeiraLinha,
  proximosDisparos,
  type Roteiro,
  rodadaAberta,
  type Tarefa,
  tarefaDoGatilho,
  tarefasQueComecamSozinhas,
  vidaNova,
} from "../src/index";
import { catalogo, papelaria } from "./apoio";

const iso = (d: Date) => d.toISOString();

describe("Etapa 38: o horário no fuso da tarefa", () => {
  const SEGUNDA_8H: Agendamento = { tipo: "semanal", dias: ["seg"], hora: "08:00" };

  it("toda segunda às 08:00 de São Paulo é às 11:00 UTC, em qualquer computador", () => {
    const depois = new Date(Date.UTC(2026, 11, 13, 12, 0)); // domingo 13/12, meio-dia UTC
    expect(proximosDisparos(SEGUNDA_8H, depois, 2, "America/Sao_Paulo").map(iso)).toEqual(["2026-12-14T11:00:00.000Z", "2026-12-21T11:00:00.000Z"]);
    // Em Tóquio, a mesma segunda às 08:00 é domingo 23:00 UTC.
    expect(proximosDisparos(SEGUNDA_8H, depois, 1, "Asia/Tokyo").map(iso)).toEqual(["2026-12-13T23:00:00.000Z"]);
  });

  it("o horário de verão: o relógio local fica igual e o UTC muda", () => {
    const TODO_DIA: Agendamento = { tipo: "semanal", dias: ["dom", "seg", "ter", "qua", "qui", "sex", "sab"], hora: "08:00" };
    // Nova York entra no horário de verão no domingo 08/03/2026.
    const antes = new Date(Date.UTC(2026, 2, 6, 14, 0));
    expect(proximosDisparos(TODO_DIA, antes, 3, "America/New_York").map(iso)).toEqual([
      "2026-03-07T13:00:00.000Z", // sábado, -5
      "2026-03-08T12:00:00.000Z", // domingo, já -4
      "2026-03-09T12:00:00.000Z",
    ]);
  });

  it("o horário que não existe roda logo depois do pulo; o que acontece duas vezes, na primeira", () => {
    const pulo: Agendamento = { tipo: "uma_vez", data: "2026-03-08", hora: "02:30" };
    expect(proximosDisparos(pulo, new Date(Date.UTC(2026, 2, 1)), 1, "America/New_York").map(iso)).toEqual(["2026-03-08T07:30:00.000Z"]); // 03:30 local
    const repete: Agendamento = { tipo: "uma_vez", data: "2026-11-01", hora: "01:30" };
    expect(proximosDisparos(repete, new Date(Date.UTC(2026, 9, 1)), 1, "America/New_York").map(iso)).toEqual(["2026-11-01T05:30:00.000Z"]); // 01:30 -4
  });

  it("todo dia 31 cai no último dia do mês, no fuso", () => {
    const fim: Agendamento = { tipo: "mensal", dia: 31, hora: "09:00" };
    expect(proximosDisparos(fim, new Date(Date.UTC(2027, 1, 1)), 2, "America/Sao_Paulo").map(iso)).toEqual(["2027-02-28T12:00:00.000Z", "2027-03-31T12:00:00.000Z"]);
  });

  it("um fuso que o sistema não conhece cai no relógio local (sem quebrar)", () => {
    expect(fusoValido("America/Sao_Paulo")).toBe(true);
    expect(fusoValido("Marte/Olimpo")).toBe(false);
    const d = new Date(Date.UTC(2026, 11, 13, 12));
    expect(disparosEntre(SEGUNDA_8H, d, new Date(Date.UTC(2026, 11, 22)), 10, "Marte/Olimpo")).toEqual(disparosEntre(SEGUNDA_8H, d, new Date(Date.UTC(2026, 11, 22))));
  });
});

/** Uma tarefa toda segunda às 08:00 em UTC, criada no domingo 13/12/2026. */
function tarefa(extra: Partial<Tarefa> = {}): Tarefa {
  return {
    id: "relatorio",
    nome: "Relatório de vendas",
    descricao: "",
    agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" },
    fuso: "UTC",
    ativa: true,
    criada_em: new Date(Date.UTC(2026, 11, 13, 12)).toISOString(),
    fluxo: structuredClone(papelaria.fluxo),
    ...extra,
  };
}

function ctx(t: Tarefa, agora: Date): ContextoVida {
  let n = 0;
  return { agora, novoId: () => `id-${agora.getTime()}-${++n}`, catalogo, tarefa: t, caderno: papelaria.caderno };
}

const SEGUNDA = (dia: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, dia, h, m));

describe("Etapa 38: o horário perdido", () => {
  it("até 15 minutos de atraso ainda é na hora: roda sem aviso de perdido", () => {
    const r = conferirAgenda(vidaNova(), ctx(tarefa(), SEGUNDA(14, 8, 10)));
    expect(r.disparou).toBe(true);
    expect(r.vida.eventos.some((e) => e.tipo === "perdida")).toBe(false);
  });

  it("\"rodar\" (o padrão): o hub estava desligado, roda uma vez quando volta", () => {
    const r = conferirAgenda(vidaNova(), ctx(tarefa(), SEGUNDA(14, 10)));
    expect(r.disparou).toBe(true);
    expect(r.vida.eventos[0]).toMatchObject({ tipo: "perdida" });
    expect(r.vida.eventos[0]!.texto).toMatch(/^1 horário passou com o HUD de Criação desligado \(.+\)\. Rodando uma vez agora\.$/);
  });

  it("\"pular\": registra e espera o próximo", () => {
    const r = conferirAgenda(vidaNova(), ctx(tarefa({ ao_perder: "pular" }), SEGUNDA(14, 10)));
    expect(r.disparou).toBe(false);
    expect(rodadaAberta(r.vida)).toBeUndefined();
    expect(r.vida.eventos.at(-1)!.texto).toMatch(/A tarefa espera o próximo horário\.$/);
    // Na segunda seguinte, na hora, roda normalmente.
    const depois = conferirAgenda(r.vida, ctx(tarefa({ ao_perder: "pular" }), SEGUNDA(21, 8, 1)));
    expect(depois.disparou).toBe(true);
  });

  it("\"perguntar\": guarda o horário; a pessoa roda agora ou pula", () => {
    const t = tarefa({ ao_perder: "perguntar" });
    const r = conferirAgenda(vidaNova(), ctx(t, SEGUNDA(14, 10)));
    expect(r.disparou).toBe(false);
    expect(r.vida.horario_perdido).toBe(SEGUNDA(14, 8).toISOString());
    expect(r.vida.eventos.at(-1)).toMatchObject({ tipo: "perdida", dados: { horario_perdido: SEGUNDA(14, 8).toISOString() } });
    expect(r.vida.eventos.at(-1)!.texto).toMatch(/Rodar agora ou esperar o próximo\?$/);
    // Rodar agora: a execução é do agendamento, com o horário perdido.
    const rodou = decidirHorarioPerdido(r.vida, ctx(t, SEGUNDA(14, 10, 5)), true);
    expect(rodou.horario_perdido).toBeUndefined();
    expect(rodou.rodadas.at(-1)).toMatchObject({ gatilho: "agendamento", horario: SEGUNDA(14, 8).toISOString() });
    // Pular: só registra.
    const pulou = decidirHorarioPerdido(r.vida, ctx(t, SEGUNDA(14, 10, 5)), false);
    expect(pulou.horario_perdido).toBeUndefined();
    expect(rodadaAberta(pulou)).toBeUndefined();
    expect(() => decidirHorarioPerdido(pulou, ctx(t, SEGUNDA(14, 10, 6)), true)).toThrow(/Não há horário perdido/);
  });

  it("um horário novo vence a pergunta antiga", () => {
    const t = tarefa({ ao_perder: "perguntar" });
    const r = conferirAgenda(vidaNova(), ctx(t, SEGUNDA(14, 10)));
    const semana = conferirAgenda(r.vida, ctx(t, SEGUNDA(21, 8, 1)));
    expect(semana.disparou).toBe(true);
    expect(semana.vida.horario_perdido).toBeUndefined();
  });
});

describe("Etapa 38: a execução anterior ainda rodando", () => {
  it("\"pular\" (o padrão): registra que pulou", () => {
    const t = tarefa();
    const primeira = conferirAgenda(vidaNova(), ctx(t, SEGUNDA(14, 8, 1))).vida;
    const r = conferirAgenda(primeira, ctx(t, SEGUNDA(21, 8, 1)));
    expect(r.disparou).toBe(false);
    expect(r.vida.eventos.at(-1)).toMatchObject({ tipo: "pulada" });
    expect(r.vida.espera_vez).toBeUndefined();
  });

  it("\"esperar\": a vez fica guardada e começa assim que a aberta fecha", () => {
    const t = tarefa({ se_ocupada: "esperar" });
    const primeira = conferirAgenda(vidaNova(), ctx(t, SEGUNDA(14, 8, 1))).vida;
    const ocupada = conferirAgenda(primeira, ctx(t, SEGUNDA(21, 8, 1)));
    expect(ocupada.disparou).toBe(false);
    expect(ocupada.vida.espera_vez).toBe(SEGUNDA(21, 8).toISOString());
    expect(ocupada.vida.eventos.at(-1)!.texto).toMatch(/espera a execução #1 terminar: começa logo depois\.$/);
    // Ainda aberta: nada muda.
    expect(conferirAgenda(ocupada.vida, ctx(t, SEGUNDA(21, 8, 2))).disparou).toBe(false);
    // Fechou: a vez começa.
    const fechada = cancelarRodada(ocupada.vida, ctx(t, SEGUNDA(21, 9)));
    const r = conferirAgenda(fechada, ctx(t, SEGUNDA(21, 9, 1)));
    expect(r.disparou).toBe(true);
    expect(r.vida.espera_vez).toBeUndefined();
    expect(r.vida.rodadas.at(-1)).toMatchObject({ numero: 2, gatilho: "agendamento", horario: SEGUNDA(21, 8).toISOString() });
  });

  it("pausada enquanto esperava: a vez não roda, e a conversa diz", () => {
    const t = tarefa({ se_ocupada: "esperar" });
    const primeira = conferirAgenda(vidaNova(), ctx(t, SEGUNDA(14, 8, 1))).vida;
    const ocupada = conferirAgenda(primeira, ctx(t, SEGUNDA(21, 8, 1))).vida;
    const fechada = cancelarRodada(ocupada, ctx(t, SEGUNDA(21, 9)));
    const r = conferirAgenda(fechada, ctx({ ...t, ativa: false }, SEGUNDA(21, 9, 1)));
    expect(r.disparou).toBe(false);
    expect(r.vida.espera_vez).toBeUndefined();
    expect(r.vida.eventos.at(-1)!.texto).toMatch(/^A tarefa foi pausada/);
  });
});

describe("Etapa 38: o plano aprovado é o modelo", () => {
  const PLANO: Roteiro = {
    titulo: "Relatório de vendas",
    etapas: [
      { tipo: "fazer", descricao: "Ler a planilha", para: [], anexar: [] },
      { tipo: "fazer", descricao: "Escrever os insights", para: [], anexar: [] },
    ],
    quando: { tipo: "agendado", descricao: "Toda segunda às 08:00", agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" } },
    duvidas: [],
    origem: "molde",
  };

  it("a execução que começa sozinha leva o plano; a que você começa, não (o seu pedido faz o plano dela)", () => {
    const t = tarefa({ plano: PLANO });
    const agendada = comecarRodada(vidaNova(), ctx(t, SEGUNDA(14, 8, 1)), "agendamento", SEGUNDA(14, 8));
    // A tarefa do teste tem uma entrada: o plano espera na coleta e entra na execução quando ela começa.
    const doPlano = (v: typeof agendada) => v.execucao?.roteiro ?? v.coleta?.roteiro;
    expect(doPlano(agendada)?.etapas.map((e) => e.descricao)).toEqual(["Ler a planilha", "Escrever os insights"]);
    const operacao = comecarRodada(vidaNova(), ctx(t, SEGUNDA(14, 9)), "operacao");
    expect(doPlano(operacao)?.titulo).toBe("Relatório de vendas");
    const manual = comecarRodada(vidaNova(), ctx(t, SEGUNDA(14, 9)), "manual");
    expect(doPlano(manual)).toBeUndefined();
  });

  it("com o plano na tarefa, as instruções levam só o pedido (as etapas vêm no \"Roteiro do pedido\")", () => {
    const comLista = modeloDoRoteiro(PLANO, "analista-dados", "Faça o relatório.");
    const so = modeloDoRoteiro(PLANO, "analista-dados", "Faça o relatório.", { planoNaTarefa: true });
    const instrucoes = (m: typeof so) => m.etapas.find((e) => e.tipo === "parte")!;
    expect(instrucoes(comLista)).toMatchObject({ instrucoes: expect.stringContaining("Roteiro confirmado:") });
    expect(instrucoes(so)).toMatchObject({ instrucoes: "Faça o relatório." });
  });
});

describe("Etapa 38: o histórico simples (o que saiu)", () => {
  const ev = (id: string, execucao: string, tipo: "concluida" | "cancelada", dados?: Record<string, unknown>) => ({
    id,
    em: "2026-12-14T11:05:00.000Z",
    tipo,
    autor: "sistema",
    texto: "",
    execucao_id: execucao,
    ...(dados ? { dados } : {}),
  });
  const vida = {
    rodadas: [
      { id: "r1", numero: 1, gatilho: "agendamento" as const, horario: "2026-12-07T11:00:00.000Z", iniciada_em: "2026-12-07T11:00:10.000Z", terminada_em: "2026-12-07T11:04:00.000Z", estado: "concluida" as const },
      { id: "r2", numero: 2, gatilho: "agendamento" as const, horario: "2026-12-14T11:00:00.000Z", iniciada_em: "2026-12-14T11:00:10.000Z", terminada_em: "2026-12-14T11:01:00.000Z", estado: "cancelada" as const, resumo: "A planilha não chegou." },
      { id: "r3", numero: 3, gatilho: "manual" as const, iniciada_em: "2026-12-14T15:00:00.000Z", terminada_em: "2026-12-14T15:03:00.000Z", estado: "concluida" as const },
      { id: "r4", numero: 4, gatilho: "manual" as const, iniciada_em: "2026-12-14T16:00:00.000Z", estado: "em_andamento" as const },
    ],
    eventos: [
      ev("e1", "r1", "concluida", {
        saidas: [{ conteudo: "## Vendas da semana\n\n**Subiram 12%** puxadas pelo papel A4." }],
        arquivos: ["/home/x/saidas/Relatório/2026-12-07 - execução 1/insights.md", "C:\\saidas\\vendas.pdf"],
      }),
      ev("e2", "r2", "cancelada"),
      ev("e3", "r3", "concluida", { saidas: [{ conteudo: "" }] }),
    ],
  };

  it("da mais nova para a mais antiga, só as que terminaram, com o horário previsto", () => {
    const lista = oQueSaiu(vida);
    expect(lista.map((s) => [s.numero, s.estado, s.gatilho])).toEqual([
      [3, "concluida", "manual"],
      [2, "cancelada", "agendamento"],
      [1, "concluida", "agendamento"],
    ]);
    expect(lista[2]).toMatchObject({ quando: "2026-12-07T11:00:00.000Z", terminada_em: "2026-12-07T11:04:00.000Z" });
    expect(lista[0]?.quando).toBe("2026-12-14T15:00:00.000Z");
  });

  it("o que saiu: a primeira linha do resultado e os nomes dos arquivos; na cancelada, o motivo", () => {
    const [manual, cancelada, segunda] = oQueSaiu(vida);
    expect(segunda).toMatchObject({ resumo: "Vendas da semana", arquivos: ["insights.md", "vendas.pdf"] });
    expect(cancelada).toMatchObject({ motivo: "A planilha não chegou.", arquivos: [] });
    expect(cancelada?.resumo).toBeUndefined();
    expect(manual?.resumo).toBeUndefined();
    expect(oQueSaiu(vida, 1)).toHaveLength(1);
  });

  it("primeiraLinha tira as marcas do Markdown e corta numa palavra inteira", () => {
    expect(primeiraLinha("\n\n# **Título**\nresto")).toBe("Título");
    expect(primeiraLinha("| a | b |\n|---|---|", 50)).toBe("| a | b |");
    expect(primeiraLinha("- `item` um")).toBe("item um");
    expect(primeiraLinha("uma frase bem comprida demais", 12)).toBe("uma frase…");
  });
});

describe("Etapa 38: o gatilho mora na tarefa", () => {
  const op = (id: string, gatilho: unknown, acao: unknown) => Operacao.parse({ id, nome: id, criada_em: "2026-12-01T10:00:00.000Z", gatilho, acao });
  const arquivo = op("pedidos", { tipo: "arquivo", pasta: "~/Documentos/Pedidos/", padrao: "*.csv" }, { tipo: "tarefa", tarefa: "vendas" });
  const testes = op("testes", { tipo: "commit", repositorio: "/home/ana/loja" }, { tipo: "verificar", comando: "npm test", tarefa_se_falhar: "corrigir" });
  const soVerifica = op("so-verifica", { tipo: "commit", repositorio: "/home/ana/site" }, { tipo: "verificar", comando: "npm test" });
  const orfao = op("orfao", { tipo: "limite", falhas_acima_de: 3 }, { tipo: "tarefa", tarefa: "apagada" });
  const tarefas = [
    { id: "vendas", nome: "Relatório de vendas", agendamento: { tipo: "semanal" as const, dias: ["seg" as const], hora: "08:00" }, ativa: true },
    { id: "manual", nome: "Só quando eu pedir", agendamento: { tipo: "manual" as const }, ativa: true },
    { id: "corrigir", nome: "Corrigir os testes de loja", agendamento: { tipo: "manual" as const }, ativa: false },
  ];

  it("a tarefa do gatilho: a da ação, ou a de correção; a verificação sozinha não tem tarefa", () => {
    expect([arquivo, testes, soVerifica].map(tarefaDoGatilho)).toEqual(["vendas", "corrigir", undefined]);
  });

  it("começam sozinhas: as com horário, com gatilho ou com os dois, na ordem das tarefas; os gatilhos sem tarefa ficam soltos", () => {
    const { tarefas: lista, soltos } = tarefasQueComecamSozinhas(tarefas, [arquivo, testes, soVerifica, orfao]);
    expect(lista.map((t) => [t.tarefa_id, t.agendamento?.tipo ?? null, t.gatilhos.map((g) => g.id), t.ativa])).toEqual([
      ["vendas", "semanal", ["pedidos"], true],
      ["corrigir", null, ["testes"], false],
    ]);
    expect(soltos.map((o) => o.id)).toEqual(["so-verifica", "orfao"]);
  });

  it("o gatilho em palavras, do ponto de vista da tarefa, e o nome curto quando a pessoa não dá um", () => {
    const nome = (id: string) => tarefas.find((t) => t.id === id)?.nome ?? id;
    expect(descreverGatilhoDaTarefa(arquivo, nome)).toBe("Arquivo novo ou mudado em ~/Documentos/Pedidos/ (*.csv)");
    expect(descreverGatilhoDaTarefa(testes, nome)).toBe("Commit novo em /home/ana/loja: antes, roda `npm test` sem IA e só começa se falhar");
    expect(nomeDoGatilho(arquivo.gatilho)).toBe("Arquivo novo em Pedidos (*.csv)");
    expect(nomeDoGatilho(testes.gatilho)).toBe("Commit novo em loja");
    expect(nomeDoGatilho({ tipo: "execucao", tarefa: "vendas", quando: "concluida" }, nome)).toBe('Depois de "Relatório de vendas"');
    expect(nomeDoGatilho({ tipo: "limite", falhas_acima_de: 1 })).toBe("Mais de 1 falha de IA");
  });
});
