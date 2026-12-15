/**
 * Etapa 39: a conferência. Os números do texto conferidos com os dados (§5.5): o que não está nos
 * dados nem sai deles por uma conta simples volta para a IA corrigir.
 */
import { describe, expect, it } from "vitest";
import { dadosDaConferencia, lerNumeros, numerosForaDosDados, numerosParaGuardar } from "../src/conferencia";
import {
  Caderno,
  type ContextoVida,
  comecarRodada,
  distribuir,
  entregarEtapa,
  etapaAtual,
  motivoDaRevisao,
  politicaDe,
  receberEntrada,
  registrarFerramenta,
  type Roteiro,
  roteiroSimples,
  type Tarefa,
  type Vida,
  vidaNova,
} from "../src/index";
import { catalogo, DADOS, entrada, parte, planta, saida } from "./apoio";

const PLANILHA = ["| Semana | Vendas | Pedidos |", "|---|---|---|", "| S1 | 1.000 | 40 |", "| S2 | 1.120 | 44 |", "| S3 | 980,50 | 38 |"].join("\n");

describe("Etapa 39: ler os números de um texto", () => {
  it("o jeito brasileiro, o americano, %, R$ e 'mil'; ambíguo vale dos dois jeitos", () => {
    const lidos = lerNumeros("Vendeu R$ 1.840,50 (12,5%), 1,2 mil pedidos e 1840.5 na consulta; 1.840 itens.");
    expect(lidos.map((n) => n.texto)).toEqual(["R$ 1.840,50", "12,5%", "1,2 mil", "1840.5", "1.840"]);
    expect(lidos[0]).toMatchObject({ moeda: true, leituras: [{ valor: 1840.5, unidade: 0.01 }] });
    expect(lidos[1]).toMatchObject({ porcento: true, leituras: [{ valor: 12.5, unidade: 0.1 }] });
    expect(lidos[2]!.leituras[0]!.valor).toBeCloseTo(1200);
    expect(lidos[4]!.leituras.map((l) => l.valor)).toEqual([1840, 1.84]);
  });

  it("o que não é dado fica fora: datas, horas, código, arquivos, listas, ordinais e rótulos com letra", () => {
    const texto = "1. Na segunda 14/12/2026 às 08:00 (8h30), veja `SELECT 999` em vendas-2026.xlsx e https://x.com/a/777. É o 3º da S49 e do A4.";
    expect(lerNumeros(texto).map((n) => n.texto)).toEqual([]);
    // Tamanhos de arquivo (o "Salvo: … (69 B)" que a ferramenta devolve) também ficam fora.
    expect(lerNumeros("Salvo: Resultados/report.pdf (69 B). O anexo tem 2,3 MB e 512 KiB; são 340 bytes.").map((n) => n.texto)).toEqual([]);
  });
});

describe("Etapa 39: os números do texto conferidos com os dados", () => {
  const dados = dadosDaConferencia([PLANILHA]);

  it("o que está nos dados passa, inclusive arredondado e no outro formato", () => {
    expect(numerosForaDosDados("A S2 vendeu 1.120 e a S3, 980,50 (cerca de 981, ou 1 mil).", dados)).toEqual([]);
    expect(numerosForaDosDados("Na consulta: 1120.0 e 980.5.", dados)).toEqual([]);
  });

  it("as contas simples passam: soma, média, diferença, variação e fatia", () => {
    // Soma 3.100,50; média 1.033,50; 1.120 − 1.000 = 120; (1.120 − 1.000)/1.000 = 12%; 1.000/3.100,50 ≈ 32%.
    expect(numerosForaDosDados("Total de 3.100,50, média de 1.033,50. A S2 vendeu 120 a mais (+12%). A S1 foi 32% do total.", dados)).toEqual([]);
  });

  it("um número que não está nos dados nem sai deles volta (o insight inventado)", () => {
    expect(numerosForaDosDados("As vendas subiram 12%. O ticket médio foi R$ 87,40 e a S4 vai vender 1.300.", dados)).toEqual(["R$ 87,40", "1.300"]);
  });

  it("anos, contagens pequenas e datas não contam; sem dados que contem, não confere", () => {
    expect(numerosForaDosDados("Em 2026, 3 semanas, até 15/12.", dados)).toEqual([]);
    const semDados = dadosDaConferencia(["Resuma em 5 tópicos as vendas de 2026."]);
    expect(numerosForaDosDados("O faturamento foi R$ 87,40.", semDados)).toEqual([]);
  });

  it("os números que uma ferramenta devolveu contam (e as somas das tabelas dela)", () => {
    const daConsulta = numerosParaGuardar("| categoria | total |\n|---|---|\n| papel | 4210.75 |\n| caneta | 389.25 |");
    const comConsulta = dadosDaConferencia([PLANILHA], daConsulta);
    expect(numerosForaDosDados("Papel somou R$ 4.210,75; caneta, R$ 389,25; juntos, R$ 4.600,00.", comConsulta)).toEqual([]);
  });
});

describe("Etapa 39: a entrega de uma IA com um número fora dos dados volta para ela corrigir", () => {
  const p = planta([entrada("planilha"), parte("insights", DADOS), saida("resultado")], [["planilha", "insights"], ["insights", "resultado"]]);
  const tarefa: Tarefa = { id: "vendas", nome: "Insights de vendas", descricao: "", agendamento: { tipo: "manual" }, fuso: "UTC", ativa: true, criada_em: "2026-12-14T10:00:00.000Z", fluxo: p.fluxo };
  let n = 0;
  const ctx = (via?: string, voltas?: number): ContextoVida => ({
    agora: new Date("2026-12-14T11:00:00.000Z"),
    novoId: () => `id-${++n}`,
    catalogo,
    tarefa,
    caderno: voltas === undefined ? p.caderno : Caderno.parse({ ...p.caderno, politica: { ...p.caderno.politica, voltas_revisao: voltas } }),
    ...(via ? { via } : {}),
  });
  const comPlanilha = (c: ContextoVida): Vida => receberEntrada(comecarRodada(vidaNova(), c), c, PLANILHA);
  const INVENTADO = "As vendas subiram 12% na S2. O ticket médio foi R$ 87,40.";
  const CERTO = "As vendas subiram 12% na S2 (de 1.000 para 1.120).";

  it("o insight inventado volta, com os números no ajuste; corrigido, a execução termina", () => {
    const c = ctx("Claude Code");
    const devolvida = entregarEtapa(comPlanilha(c), c, INVENTADO);
    const ajuste = devolvida.eventos.findLast((e) => e.tipo === "ajuste");
    expect(ajuste).toMatchObject({ autor: "sistema", dados: { conferencia: { numeros: ["R$ 87,40"] }, volta: 1, limite: 2 } });
    expect(ajuste!.texto).toBe("Conferência: um número do texto não está nos dados (R$ 87,40). Devolvi para a IA corrigir (volta 1 de 2).");
    const deNovo = etapaAtual(devolvida, catalogo);
    expect(deNovo).toMatchObject({ no_id: "insights", tentativa: 2 });
    expect(devolvida.execucao!.passos.insights).toMatchObject({ status: "em_andamento", anterior: INVENTADO, conferencias: 1 });
    expect(devolvida.execucao!.passos.insights!.ajustes.at(-1)).toContain("R$ 87,40");
    const pronta = entregarEtapa(devolvida, c, CERTO);
    expect(pronta.rodadas.at(-1)?.estado).toBe("concluida");
  });

  it("acabaram as voltas: a entrega segue, com o aviso dos números", () => {
    const c = ctx("Claude Code", 0);
    const seguiu = entregarEtapa(comPlanilha(c), c, INVENTADO);
    expect(seguiu.rodadas.at(-1)?.estado).toBe("concluida");
    const entrega = seguiu.eventos.findLast((e) => e.tipo === "entrega");
    expect(entrega?.dados).toMatchObject({ aviso: "A conferência do hub achou: um número do texto não está nos dados (R$ 87,40). Confira antes de usar.", conferencia: { numeros: ["R$ 87,40"] } });
  });

  it("a pessoa que faz à mão não é conferida; o número que a ferramenta devolveu conta", () => {
    const manual = ctx();
    expect(entregarEtapa(comPlanilha(manual), manual, INVENTADO).rodadas.at(-1)?.estado).toBe("concluida");
    const c = ctx("Codex");
    const consultou = registrarFerramenta(comPlanilha(c), c, { no_id: "insights", autor: DADOS, texto: "Consultou os dados", dados: { ferramenta: "consultar_dados", ok: true, numeros: [87.4] } });
    expect(entregarEtapa(consultou, c, INVENTADO).rodadas.at(-1)?.estado).toBe("concluida");
  });
});

describe("Etapa 39 (2/3): os critérios de pronto que o servidor mediu entram na mesma volta", () => {
  const p = planta([entrada("planilha"), parte("insights", DADOS), saida("resultado")], [["planilha", "insights"], ["insights", "resultado"]]);
  const tarefa: Tarefa = { id: "vendas", nome: "Insights de vendas", descricao: "", agendamento: { tipo: "manual" }, fuso: "UTC", ativa: true, criada_em: "2026-12-14T10:00:00.000Z", fluxo: p.fluxo };
  let n = 0;
  const ctx = (via?: string, voltas?: number): ContextoVida => ({
    agora: new Date("2026-12-14T11:00:00.000Z"),
    novoId: () => `c-${++n}`,
    catalogo,
    tarefa,
    caderno: voltas === undefined ? p.caderno : Caderno.parse({ ...p.caderno, politica: { ...p.caderno.politica, voltas_revisao: voltas } }),
    ...(via ? { via } : {}),
  });
  const comPlanilha = (c: ContextoVida): Vida => receberEntrada(comecarRodada(vidaNova(), c), c, PLANILHA);
  const CERTO = "As vendas subiram 12% na S2 (de 1.000 para 1.120).";
  const NAO_ABRE = { problemas: [{ texto: "relatorio.pdf não abre: não é um PDF", detalhe: "O hub conferiu relatorio.pdf e ele não abre. Salve de novo." }], conferidos: [], testes_falhando: [] };

  it("um arquivo que não abre volta para a IA, junto com os números, numa volta só", () => {
    const c = ctx("Claude Code");
    const devolvida = entregarEtapa(comPlanilha(c), c, "As vendas foram R$ 87,40.", { criterios: NAO_ABRE });
    const ajuste = devolvida.eventos.findLast((e) => e.tipo === "ajuste");
    expect(ajuste!.texto).toBe(
      "Conferência: um número do texto não está nos dados (R$ 87,40); relatorio.pdf não abre: não é um PDF. Devolvi para a IA corrigir (volta 1 de 2).",
    );
    expect(ajuste!.dados).toMatchObject({ conferencia: { numeros: ["R$ 87,40"], criterios: ["relatorio.pdf não abre: não é um PDF"] }, volta: 1 });
    const paraAIa = devolvida.execucao!.passos.insights!.ajustes.at(-1)!;
    expect(paraAIa).toContain("R$ 87,40");
    expect(paraAIa).toContain("Conferência do hub nos critérios de pronto:\n- O hub conferiu relatorio.pdf e ele não abre. Salve de novo.");
    // A entrega devolvida não guarda os critérios crus (só o que passou, quando passa).
    expect(devolvida.eventos.findLast((e) => e.tipo === "entrega")?.dados).not.toHaveProperty("criterios");
  });

  it("só os critérios (sem número fora): volta; os testes que falharam ficam marcados para rodar de novo", () => {
    const c = ctx("Codex");
    const testes = { problemas: [{ texto: "os testes não passam (npm test em app)" }], conferidos: [], testes_falhando: ["/projetos/app"] };
    const devolvida = entregarEtapa(comPlanilha(c), c, CERTO, { criterios: testes });
    const ajuste = devolvida.eventos.findLast((e) => e.tipo === "ajuste");
    expect(ajuste!.texto).toBe("Conferência: os testes não passam (npm test em app). Devolvi para a IA corrigir (volta 1 de 2).");
    expect(ajuste!.dados).toMatchObject({ conferencia: { numeros: [], criterios: ["os testes não passam (npm test em app)"], testes: ["/projetos/app"] } });
    // Corrigida, o que passou fica na entrega e a execução termina.
    const pronta = entregarEtapa(devolvida, c, CERTO, { criterios: { problemas: [], conferidos: ["testes passaram (npm test em app)"], testes_falhando: [] } });
    expect(pronta.rodadas.at(-1)?.estado).toBe("concluida");
    expect(pronta.eventos.findLast((e) => e.tipo === "entrega")?.dados).toMatchObject({ conferido: ["testes passaram (npm test em app)"] });
  });

  it("acabaram as voltas: segue com o aviso de tudo; a pessoa à mão, a revisão e o que vier torto não voltam", () => {
    const c = ctx("Claude Code", 0);
    const seguiu = entregarEtapa(comPlanilha(c), c, CERTO, { criterios: NAO_ABRE, aviso: "Um aviso de antes." });
    expect(seguiu.rodadas.at(-1)?.estado).toBe("concluida");
    expect(seguiu.eventos.findLast((e) => e.tipo === "entrega")?.dados).toMatchObject({
      aviso: "Um aviso de antes. A conferência do hub achou: relatorio.pdf não abre: não é um PDF. Confira antes de usar.",
      conferencia: { numeros: [], criterios: ["relatorio.pdf não abre: não é um PDF"] },
    });
    const manual = ctx();
    expect(entregarEtapa(comPlanilha(manual), manual, CERTO, { criterios: NAO_ABRE }).rodadas.at(-1)?.estado).toBe("concluida");
    const torto = ctx("Codex");
    expect(entregarEtapa(comPlanilha(torto), torto, CERTO, { criterios: { problemas: [{ sem: "texto" }, 3] } }).rodadas.at(-1)?.estado).toBe("concluida");
  });
});

describe("Etapa 39 (3/3): outra IA revisa quando vale a pena (o que era do Hex)", () => {
  const SEXTA = new Date(2026, 11, 11, 10, 0);

  it("o pedido que pede revisão, e o trabalho que é escrever um texto importante", () => {
    expect(motivoDaRevisao("Escreva uma proposta comercial para a Acme")).toBe("é uma proposta");
    expect(motivoDaRevisao("Prepare o comunicado aos clientes sobre o novo horário")).toBe("é um comunicado");
    expect(motivoDaRevisao("Faça um contrato de prestação de serviço")).toBe("é um contrato");
    expect(motivoDaRevisao("Escreva o post do blog e peça uma revisão")).toBe("o pedido pede revisão");
    expect(motivoDaRevisao("Monte o relatório e revise antes de enviar")).toBe("o pedido pede revisão");
    expect(motivoDaRevisao("Quero uma segunda opinião sobre o texto do site")).toBe("o pedido pede revisão");
    expect(motivoDaRevisao("Escreva a apresentação e peça para outra IA revisar")).toBe("o pedido pede revisão");
    // Ler, analisar ou resumir um texto importante não é escrever um.
    expect(motivoDaRevisao("Analise a planilha de contratos e faça um gráfico")).toBeUndefined();
    expect(motivoDaRevisao("Faça um resumo das propostas recebidas")).toBeUndefined();
    expect(motivoDaRevisao("Revise este contrato e aponte os riscos")).toBeUndefined();
    expect(motivoDaRevisao("Monte a planilha das contas do mês")).toBeUndefined();
    // "Sem revisão" desliga; com a política desligada, só o pedido conta.
    expect(motivoDaRevisao("Escreva o contrato de locação, sem revisão")).toBeUndefined();
    expect(motivoDaRevisao("Escreva uma proposta para a Acme", [], false)).toBeUndefined();
    expect(motivoDaRevisao("Escreva uma proposta e depois revise", [], false)).toBe("o pedido pede revisão");
    // As etapas do plano também contam ("Redigir o contrato", vindo da IA que planejou).
    expect(motivoDaRevisao("Faça o que combinamos", [{ tipo: "fazer", descricao: "Redigir o contrato de locação", para: [], anexar: [] }])).toBe("é um contrato");
  });

  it("entra uma revisão com outra IA depois do trabalho; com envio, a de antes do envio passa a ir com outra IA", () => {
    const pedido = "Escreva uma proposta comercial para a Acme";
    const r = distribuir(roteiroSimples(pedido, [], SEXTA), { catalogo, escolhido: "assistente-geral", pedido });
    expect(r.etapas.map((e) => [e.tipo, e.receita, e.depende_de, e.outra_ia])).toEqual([
      ["fazer", "assistente-geral", [], undefined],
      ["revisar", "revisor-qualidade", [1], true],
    ]);
    expect(r.etapas[1]).toMatchObject({ automatica: true, descricao: "Outra IA revisa antes de entregar (é uma proposta)" });
    // De novo no mesmo roteiro: não repete.
    expect(distribuir(r, { catalogo, escolhido: "assistente-geral", pedido }).etapas).toHaveLength(2);

    const comEnvio = "Escreva uma proposta comercial e envie para compras@acme.com";
    const e = distribuir(roteiroSimples(comEnvio, [], SEXTA), { catalogo, escolhido: "assistente-geral", pedido: comEnvio });
    expect(e.etapas.map((x) => [x.tipo, x.depende_de, x.outra_ia])).toEqual([
      ["fazer", [], undefined],
      ["revisar", [1], true],
      ["enviar_email", [2], undefined],
    ]);
    // Sem a revisão antes de sair (política), a de outra IA entra antes do envio, e o envio espera por ela.
    const semExterna = distribuir(roteiroSimples(comEnvio, [], SEXTA), {
      catalogo,
      escolhido: "assistente-geral",
      pedido: comEnvio,
      politica: politicaDe({ politica: { revisao_externa: false } as never }),
    });
    expect(semExterna.etapas.map((x) => [x.tipo, x.depende_de, x.outra_ia])).toEqual([
      ["fazer", [], undefined],
      ["revisar", [1], true],
      ["enviar_email", [2], undefined],
    ]);
  });

  it("sem motivo nada muda; com 8 etapas não cabe outra; a política desligada não põe a do texto importante", () => {
    const simples = distribuir(roteiroSimples("Monte a planilha das contas do mês", [], SEXTA), { catalogo, escolhido: "analista-dados", pedido: "Monte a planilha das contas do mês" });
    expect(simples.etapas.map((e) => e.tipo)).toEqual(["fazer"]);
    const cheio: Roteiro = { ...roteiroSimples("Escreva uma proposta", [], SEXTA), etapas: Array.from({ length: 8 }, (_, i) => ({ tipo: "fazer" as const, descricao: `Parte ${i + 1}`, para: [], anexar: [] })) };
    expect(distribuir(cheio, { catalogo, escolhido: "assistente-geral", pedido: "Escreva uma proposta" }).etapas).toHaveLength(8);
    const desligada = distribuir(roteiroSimples("Escreva uma proposta", [], SEXTA), {
      catalogo,
      escolhido: "assistente-geral",
      pedido: "Escreva uma proposta",
      politica: politicaDe({ politica: { revisao_importante: false } as never }),
    });
    expect(desligada.etapas.map((e) => e.tipo)).toEqual(["fazer"]);
  });
});
