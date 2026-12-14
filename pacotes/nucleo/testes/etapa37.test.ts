import { describe, expect, it } from "vitest";
import {
  ajustarPorFala,
  conferirNecessidades,
  juntarComIa,
  linhaDaResposta,
  modeloDoRoteiro,
  motorDoRoteiro,
  nivelDoRoteiro,
  pendenciasDoPlano,
  planoDoPedido,
  Politica,
  riscosDoPlano,
  Roteiro,
  roteiroSimples,
} from "../src";

/** O pedido que guia o plano da v0.5 (§1 e §3). */
const EXEMPLO =
  "Puxe os dados da minha planilha de vendas toda segunda-feira, atualize os gráficos dos reports semanais e gere uma apresentação em PDF com os dados e os insights.";
const SEGUNDA = new Date(2026, 11, 14, 10, 0); // uma segunda-feira

describe("Etapa 37, pronto quando: o pedido do exemplo vira o plano do §3 com no máximo três perguntas", () => {
  it("antes das respostas: os passos do §3 e as três perguntas que impedem o plano, juntas", () => {
    const plano = planoDoPedido(EXEMPLO, [], SEGUNDA);
    expect(plano.origem).toBe("molde");
    expect(plano.etapas.map((e) => e.descricao)).toEqual([
      "Ler a planilha de vendas",
      "Calcular os totais da semana e comparar com a anterior",
      "Fazer os gráficos",
      "Escrever os insights",
      "Montar a apresentação em PDF e guardar em Resultados › Reports semanais",
    ]);
    expect(plano.perguntas?.map((p) => p.texto)).toEqual([
      "Onde está a planilha de vendas?",
      "Reports semanais: atualizo um arquivo que você já tem ou faço um novo a cada semana?",
      "Que horas na segunda?",
    ]);
    // Uma parte só: quem lê, calcula, desenha e escreve é o mesmo trabalho (com as ferramentas do hub).
    expect(new Set(plano.etapas.map((e) => e.receita))).toEqual(new Set(["analista-dados"]));
  });

  it("depois das respostas: toda segunda às 8h, a planilha do Drive, e falta conectar o Google", () => {
    const plano0 = planoDoPedido(EXEMPLO, [], SEGUNDA);
    const [planilha, saida, hora] = plano0.perguntas!;
    const respostas = [
      linhaDaResposta(planilha!, "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQr/edit"),
      linhaDaResposta(saida!, "", 0),
      linhaDaResposta(hora!, "08:00"),
    ];
    expect(respostas).toEqual([
      "Resposta: a planilha está em https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQr/edit",
      "Resposta: faça um arquivo novo a cada semana",
      "Resposta: às 08:00",
    ]);
    const pedido = `${EXEMPLO}\n\n${respostas.join("\n")}`;
    const plano = planoDoPedido(pedido, [], SEGUNDA);
    expect(plano.perguntas).toEqual([]);
    expect(plano.quando).toMatchObject({ tipo: "agendado", descricao: "Toda segunda às 08:00", agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" } });
    expect(plano.etapas[0]!.descricao).toBe("Ler a planilha de vendas (Google Drive)");
    expect(plano.etapas).toHaveLength(5);
    // Etapa 36: a planilha do Drive pede o Google, e o botão está no plano.
    const faltas = pendenciasDoPlano(conferirNecessidades(plano, pedido, { ias: ["claude_code"], email: false, google: false }));
    expect(faltas).toEqual([expect.objectContaining({ id: "drive", conectar: "google" })]);
  });

  it("atualizar um arquivo que já existe: a opção pede o caminho, e o último passo muda", () => {
    const plano0 = planoDoPedido(EXEMPLO, [], SEGUNDA);
    const saida = plano0.perguntas![1]!;
    expect(saida.opcoes[1]).toMatchObject({ rotulo: "Atualizar um arquivo que já tenho", pede: expect.any(String) });
    expect(linhaDaResposta(saida, "", 1)).toBeUndefined();
    const linha = linhaDaResposta(saida, "C:\\Reports\\semanal.pdf", 1)!;
    const plano = planoDoPedido(`${EXEMPLO}\n\n${linha}\nResposta: a planilha está em C:\\Vendas\\vendas-2026.xlsx`, [], SEGUNDA);
    expect(plano.etapas[0]!.descricao).toBe('Ler a planilha "vendas-2026.xlsx" (no computador)');
    expect(plano.etapas.at(-1)!.descricao).toBe("Montar a apresentação em PDF e atualizar o arquivo semanal.pdf");
    expect(plano.perguntas?.map((p) => p.id)).toEqual(["hora"]);
  });

  it("o que já veio no pedido não é perguntado (planilha anexada, horário dito)", () => {
    const plano = planoDoPedido("Toda segunda às 9h, leia a planilha vendas.xlsx e faça um relatório em PDF com gráficos.", [], SEGUNDA);
    expect(plano.perguntas).toEqual([]);
    expect(plano.quando.descricao).toBe("Toda segunda às 09:00");
    expect(plano.etapas.map((e) => e.descricao)).toEqual([
      'Ler a planilha "vendas.xlsx" (no computador)',
      "Calcular os totais da semana e comparar com a anterior",
      "Fazer os gráficos",
      "Montar o relatório em PDF e guardar em Resultados › Relatório",
    ]);
  });
});

describe("Etapa 37: mudar o plano falando", () => {
  const base = planoDoPedido(`${EXEMPLO}\n\nResposta: a planilha está em C:\\Vendas\\vendas.xlsx\nResposta: faça um arquivo novo a cada semana\nResposta: às 08:00`, [], SEGUNDA);

  it('"use o Claude nos insights": a IA vai só na etapa citada; sem citar, em todas', () => {
    const { roteiro, entendeu } = ajustarPorFala(base, "use o Claude nos insights", SEGUNDA);
    expect(entendeu).toBe(true);
    expect(roteiro.etapas.map((e) => e.motor?.provedor)).toEqual([undefined, undefined, undefined, "claude", undefined]);
    const todas = ajustarPorFala(base, "use o Claude Code", SEGUNDA).roteiro;
    expect(todas.etapas.every((e) => e.motor?.provedor === "claude_code")).toBe(true);
    expect(todas.etapas[0]!.motor?.modelo).toBe("padrão");
  });

  it('"faça às 9h" e "só às sextas": o quando muda e o resto fica', () => {
    expect(ajustarPorFala(base, "faça às 9h", SEGUNDA).roteiro.quando.descricao).toBe("Toda segunda às 09:00");
    expect(ajustarPorFala(base, "só às sextas", SEGUNDA).roteiro.quando.descricao).toBe("Toda sexta às 08:00");
  });

  it('"mande também para", "sem os gráficos"; o que não entende, não muda', () => {
    const comEnvio = ajustarPorFala(base, "mande também para ana@empresa.com", SEGUNDA).roteiro;
    expect(comEnvio.etapas.at(-1)).toMatchObject({ tipo: "enviar_email", para: ["ana@empresa.com"] });
    const semGraficos = ajustarPorFala(base, "sem os gráficos", SEGUNDA).roteiro;
    expect(semGraficos.etapas.map((e) => e.descricao)).not.toContain("Fazer os gráficos");
    expect(ajustarPorFala(base, "capriche no texto", SEGUNDA)).toEqual({ roteiro: base, entendeu: false });
  });

  it("a correção no pedido entra no plano; a que não entende vira um ajuste antes do envio", () => {
    const pedido = "Resuma o relatório anexo e envie por e-mail para ana@empresa.com.";
    const plano = planoDoPedido(`${pedido}\n\nCorreção: use o Gemini\nCorreção: destaque os riscos`, [], SEGUNDA);
    expect(plano.etapas.map((e) => [e.tipo, e.descricao, e.motor?.provedor])).toEqual([
      ["fazer", "Resuma o relatório anexo", "gemini"],
      ["fazer", "Ajuste pedido: destaque os riscos", undefined],
      ["enviar_email", "Envie por e-mail para ana@empresa.com", undefined],
    ]);
  });
});

describe("Etapa 37: as perguntas fora do molde", () => {
  it("um pedido que repete sem horário pergunta a hora; um envio sem endereço pergunta para quem", () => {
    const plano = planoDoPedido("Toda sexta, resuma as notícias do setor e mande por e-mail.", [], SEGUNDA);
    expect(plano.origem).toBe("simples");
    expect(plano.perguntas?.map((p) => p.texto)).toEqual(["Que horas na sexta?", "Para qual e-mail envio?"]);
    expect(plano.duvidas).toEqual([]);
    const respondido = planoDoPedido("Toda sexta, resuma as notícias do setor e mande por e-mail.\n\nResposta: às 17:30\nResposta: envie para chefe@empresa.com", [], SEGUNDA);
    expect(respondido.perguntas).toEqual([]);
    expect(respondido.quando.descricao).toBe("Toda sexta às 17:30");
    expect(respondido.etapas.find((e) => e.tipo === "enviar_email")?.para).toEqual(["chefe@empresa.com"]);
  });

  it("as respostas não viram etapas do plano simples", () => {
    const r = roteiroSimples("Resuma o documento.\n\nResposta: às 08:00");
    expect(r.etapas.map((e) => e.descricao)).toEqual(["Resuma o documento"]);
  });
});

describe("Etapa 37: o plano da IA com o que o planejador já sabe", () => {
  it("as correções entendidas valem; as perguntas que a IA não resolveu ficam, sem a dúvida repetida", () => {
    const pedido = "Toda sexta, resuma as notícias do setor e mande por e-mail.\n\nCorreção: use o Gemini";
    const simples = planoDoPedido(pedido, [], SEGUNDA);
    const daIa = Roteiro.parse({
      titulo: "Notícias da semana",
      etapas: [
        { tipo: "fazer", descricao: "Resumir as notícias do setor" },
        { tipo: "enviar_email", descricao: "Enviar o resumo por e-mail", para: [] },
      ],
      quando: { tipo: "agora", descricao: "Agora" },
      duvidas: ["Para qual endereço de e-mail enviar?", "Quais fontes de notícias usar?"],
      origem: "ia",
    });
    const junto = juntarComIa(simples, daIa, pedido, SEGUNDA);
    expect(junto.etapas[0]!.motor?.provedor).toBe("gemini");
    expect(junto.perguntas?.map((p) => p.id)).toEqual(["hora", "para"]);
    expect(junto.duvidas).toEqual(["Quais fontes de notícias usar?"]);
  });
});

describe("Etapa 37: a IA escolhida falando vale na execução", () => {
  const base = planoDoPedido(`${EXEMPLO}\n\nResposta: a planilha está em C:\\Vendas\\vendas.xlsx\nResposta: faça um arquivo novo a cada semana\nResposta: às 08:00`, [], SEGUNDA);

  it("a mesma IA em tudo: uma parte só, com a IA; IAs diferentes: o trabalho se divide", () => {
    expect(nivelDoRoteiro(base)).toBe("individual");
    const todas = ajustarPorFala(base, "use o Gemini", SEGUNDA).roteiro;
    expect(nivelDoRoteiro(todas)).toBe("individual");
    expect(motorDoRoteiro(todas)?.provedor).toBe("gemini");
    const parte = modeloDoRoteiro(todas, "analista-dados", EXEMPLO).etapas.find((e) => e.tipo === "parte");
    expect(parte).toMatchObject({ motor: { provedor: "gemini" } });
    const so = ajustarPorFala(base, "use o Claude nos insights", SEGUNDA).roteiro;
    expect(nivelDoRoteiro(so)).toBe("equipe");
    expect(motorDoRoteiro(so)).toBeUndefined();
  });
});

describe("Etapa 37 (§4): aprovar só quando há risco", () => {
  it("um pedido para agora, sem envio, apagar nem IA paga: nenhum risco", () => {
    const pedido = "Resuma este relatório em cinco tópicos.";
    expect(riscosDoPlano(roteiroSimples(pedido), pedido, { motor: { provedor: "gemini", modelo: "padrão" } })).toEqual([]);
    expect(riscosDoPlano(roteiroSimples(pedido), pedido)).toEqual([]);
  });

  it("enviar, repetir sozinho, apagar, publicar e IA paga por uso: cada um vira um motivo curto", () => {
    const respondido = planoDoPedido(
      `${EXEMPLO}\n\nResposta: a planilha está em C:\\Vendas\\vendas.xlsx\nResposta: faça um arquivo novo a cada semana\nResposta: às 08:00\nResposta: envie para ana@empresa.com`,
      [],
      SEGUNDA,
    );
    expect(riscosDoPlano(respondido, EXEMPLO)).toEqual(["envia por e-mail para ana@empresa.com", "repete sozinho (toda segunda às 08:00)"]);
    const apaga = "Apague os rascunhos antigos da pasta e publique o resumo no blog.";
    expect(riscosDoPlano(roteiroSimples(apaga), apaga)).toEqual(["apaga coisas", "publica fora do hub"]);
    const pago = riscosDoPlano(roteiroSimples("Resuma o texto."), "Resuma o texto.", { motor: { provedor: "claude", modelo: "padrão" } });
    expect(pago).toEqual(["usa Claude, que cobra por uso"]);
  });

  it("negação não é risco; a correção que vira etapa conta", () => {
    const nada = "Faça um resumo da reunião, sem apagar nada.";
    expect(riscosDoPlano(roteiroSimples(nada), nada)).toEqual([]);
    const corrigido = "Faça um resumo da reunião.\n\nCorreção: depois apague as notas antigas";
    expect(riscosDoPlano(planoDoPedido(corrigido, [], SEGUNDA), corrigido)).toEqual(["apaga coisas"]);
    const naoApague = "Faça um resumo da reunião.\n\nCorreção: não apague as notas antigas";
    expect(riscosDoPlano(planoDoPedido(naoApague, [], SEGUNDA), naoApague)).toEqual([]);
  });

  it("a política nova vem como \"risco\"; um valor estranho volta ao padrão", () => {
    expect(Politica.parse({}).aprovar_plano).toBe("risco");
    expect(Politica.parse({ aprovar_plano: "sempre" }).aprovar_plano).toBe("sempre");
    expect(Politica.parse({ aprovar_plano: "talvez" }).aprovar_plano).toBe("risco");
  });
});
