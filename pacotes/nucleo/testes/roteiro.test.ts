import { describe, expect, it } from "vitest";
import {
  type ContextoVida,
  comecarRodada,
  etapaAtual,
  etapasNaoFeitas,
  falaDeHorario,
  lerAgendamento,
  lerRoteiro,
  modeloDoRoteiro,
  montarRoteiro,
  quandoEmPalavras,
  receberEntrada,
  roteiroSimples,
  type Tarefa,
  vidaNova,
} from "../src/index";
import { catalogo, papelaria } from "./apoio";

/** O pedido do Gabriel (2026-11-28), com um endereço de exemplo. */
const PEDIDO = "Faça um resumo do documento, e envie por e-mail para o endereço: destino@empresa.com.br\n\n### Arquivo anexado: Estudo de Caso.docx\n\nTexto do estudo. Contato: autor@escola.edu.br";
const ANEXOS = ["Estudo de Caso.docx"];
const SEXTA = new Date(2026, 10, 27, 10, 0); // sexta-feira, 27/11/2026

describe("roteiro simples, pelas palavras do pedido (D37)", () => {
  it("o pedido do Gabriel vira 2 etapas: resumir o anexo e enviar para o endereço do pedido, agora", () => {
    const r = roteiroSimples(PEDIDO, ANEXOS, SEXTA);
    expect(r.etapas).toEqual([
      { tipo: "fazer", descricao: "Faça um resumo do documento (Estudo de Caso.docx)", para: [], anexar: [] },
      { tipo: "enviar_email", descricao: "Envie por e-mail para o endereço: destino@empresa.com.br", para: ["destino@empresa.com.br"], anexar: [] },
    ]);
    expect(r.quando).toEqual({ tipo: "agora", descricao: "Agora, logo depois de você confirmar (o pedido não marca horário)" });
    expect(r.duvidas).toEqual([]);
    expect(r.origem).toBe("simples");
  });

  it("anexar o original entra na etapa de envio; endereço sem envio vira dúvida", () => {
    const r = roteiroSimples("Revise o contrato e envie para a@b.com com o original anexado", ["contrato.docx"], SEXTA);
    expect(r.etapas[1]).toMatchObject({ tipo: "enviar_email", para: ["a@b.com"], anexar: ["contrato.docx"] });
    expect(roteiroSimples("Responda ao cliente a@b.com sobre o atraso", [], SEXTA).duvidas).toEqual([
      "O pedido cita a@b.com. Enviar o resultado para esse endereço?",
    ]);
  });

  it("a correção ajusta o roteiro: \"anexe o original\" marca o anexo no envio", () => {
    const r = roteiroSimples(`${PEDIDO.split("\n")[0]}\n\nCorreção: sim, anexe o original\n\n### Arquivo anexado: Estudo de Caso.docx\n\nTexto.`, ANEXOS, SEXTA);
    expect(r.etapas).toHaveLength(2);
    expect(r.etapas[1]?.anexar).toEqual(["Estudo de Caso.docx"]);
    const outra = roteiroSimples("Resuma o texto\n\nCorreção: em tópicos curtos", [], SEXTA);
    expect(outra.etapas.map((e) => e.descricao)).toEqual(["Resuma o texto", "Ajuste pedido: em tópicos curtos"]);
  });

  it("lê o horário: semanal, todo dia, dias úteis, mensal e amanhã", () => {
    expect(lerAgendamento("toda segunda às 9h", SEXTA)).toEqual({ tipo: "semanal", dias: ["seg"], hora: "09:00" });
    expect(lerAgendamento("todas as segundas e quartas às 14:30", SEXTA)).toEqual({ tipo: "semanal", dias: ["seg", "qua"], hora: "14:30" });
    expect(lerAgendamento("todo dia às 8h30", SEXTA)).toEqual({ tipo: "semanal", dias: ["dom", "seg", "ter", "qua", "qui", "sex", "sab"], hora: "08:30" });
    expect(lerAgendamento("nos dias úteis às 7h", SEXTA)).toEqual({ tipo: "semanal", dias: ["seg", "ter", "qua", "qui", "sex"], hora: "07:00" });
    expect(lerAgendamento("todo dia 5 às 10 horas", SEXTA)).toEqual({ tipo: "mensal", dia: 5, hora: "10:00" });
    expect(lerAgendamento("amanhã às 14h", SEXTA)).toEqual({ tipo: "uma_vez", data: "2026-11-28", hora: "14:00" });
    expect(lerAgendamento("toda segunda", SEXTA)).toBeUndefined(); // sem hora, não adivinha
    expect(quandoEmPalavras({ tipo: "semanal", dias: ["seg", "qua"], hora: "14:30" })).toBe("Segunda e quarta às 14:30");
    expect(falaDeHorario("Resuma o relatório de vendas")).toBe(false);
  });

  it("um pedido agendado mostra o horário em palavras", () => {
    const r = roteiroSimples("Toda segunda às 9h, pesquise o preço do papel A4 e envie para a@b.com", [], SEXTA);
    expect(r.quando).toMatchObject({ tipo: "agendado", descricao: "Toda segunda às 09:00", agendamento: { tipo: "semanal", dias: ["seg"], hora: "09:00" } });
    expect(roteiroSimples("Toda segunda, pesquise o preço do papel", [], SEXTA).duvidas.join()).toMatch(/não entendi o horário/);
  });
});

describe("roteiro com a IA, conferido contra o pedido (D37)", () => {
  it("só endereços do pedido, só anexos que existem, horário só se o pedido falar dele", () => {
    const resposta = `Claro! \`\`\`json
{"titulo":"Resumo e envio","etapas":[{"tipo":"fazer","descricao":"Resumir o documento anexado"},{"tipo":"enviar_email","descricao":"Enviar o resumo por e-mail","para":["inventado@x.com","DESTINO@empresa.com.br"],"anexar":["Estudo de Caso.docx","nao-existe.pdf"]}],"quando":{"tipo":"agendado","agendamento":{"tipo":"semanal","dias":["seg"],"hora":"09:00"}},"duvidas":[]}
\`\`\``;
    const r = lerRoteiro(resposta, PEDIDO, ANEXOS, SEXTA);
    expect(r.etapas[1]).toEqual({ tipo: "enviar_email", descricao: "Enviar o resumo por e-mail", para: ["destino@empresa.com.br"], anexar: ["Estudo de Caso.docx"] });
    expect(r.quando.tipo).toBe("agora"); // o pedido não fala de horário: a IA não pode agendar
    expect(r.origem).toBe("ia");
    expect(() => lerRoteiro("não sei", PEDIDO, ANEXOS)).toThrow(/não é um JSON/);
  });

  it("se a IA disser \"agora\" para um pedido com horário claro, o roteiro oferece agendar", () => {
    const resposta = '{"titulo":"Preço do papel","etapas":[{"tipo":"fazer","descricao":"Pesquisar o preço do papel A4"}],"quando":{"tipo":"agora"},"duvidas":[]}';
    const r = lerRoteiro(resposta, "Toda segunda às 9h, pesquise o preço do papel A4", [], SEXTA);
    expect(r.quando.tipo).toBe("agora");
    expect(r.quando.sugerido).toEqual({ tipo: "semanal", dias: ["seg"], hora: "09:00" });
  });

  it("monta pela IA da equipe e pede ao qwen3 para não 'pensar' (fica bem mais rápido)", async () => {
    const enviados: { messages: { role: string; content: string }[] }[] = [];
    const buscar = (async (_url: string | URL | Request, init?: RequestInit) => {
      enviados.push(JSON.parse(String(init?.body)));
      return Response.json({
        model: "qwen3:8b",
        choices: [{ message: { content: '{"titulo":"Resumo e envio","etapas":[{"tipo":"fazer","descricao":"Resumir o documento anexado"},{"tipo":"enviar_email","descricao":"Enviar por e-mail"}],"quando":{"tipo":"agora"},"duvidas":["Anexar o original?"]}' } }],
      });
    }) as typeof fetch;
    const r = await montarRoteiro({ provedor: "ollama", chave: "", modelo: "qwen3:8b", pedido: PEDIDO, anexos: ANEXOS, buscar, agora: SEXTA });
    expect(r.etapas.map((e) => e.descricao)).toEqual(["Resumir o documento anexado", "Enviar por e-mail"]);
    expect(r.etapas[1]?.para).toEqual(["destino@empresa.com.br"]); // a IA não pôs: vem do pedido
    expect(r.duvidas).toEqual(["Anexar o original?"]);
    expect(enviados[0]?.messages[1]?.content).toBe("Faça um resumo do documento, e envie por e-mail para o endereço: destino@empresa.com.br /no_think");
    expect(enviados[0]?.messages[0]?.content).toContain("Arquivos anexados ao pedido: Estudo de Caso.docx.");
  });
});

describe("o roteiro vai para o agente e é conferido no fim (D37)", () => {
  const tarefa: Tarefa = {
    id: "papelaria",
    nome: papelaria.nome,
    descricao: "",
    agendamento: { tipo: "manual" },
    fuso: "America/Sao_Paulo",
    ativa: true,
    criada_em: SEXTA.toISOString(),
    fluxo: structuredClone(papelaria.fluxo),
  };
  const ctx = (): ContextoVida => {
    let n = 0;
    return { agora: SEXTA, novoId: () => `r-${++n}`, catalogo, tarefa, caderno: papelaria.caderno, agentes: papelaria.agentes };
  };

  it("confirmado, o roteiro entra no pedido da etapa", () => {
    const c = ctx();
    const roteiro = roteiroSimples(PEDIDO, ANEXOS, SEXTA);
    const vida = receberEntrada(comecarRodada(vidaNova(), c), c, "e-mails do dia", [], roteiro);
    expect(vida.execucao?.roteiro).toEqual(roteiro);
    expect(vida.eventos.find((e) => e.tipo === "entrada")?.dados?.roteiro).toEqual(roteiro);
    const pedido = etapaAtual(vida, catalogo)!.pedido.texto;
    expect(pedido).toContain("## Roteiro do pedido");
    expect(pedido).toContain("2. Envie por e-mail para o endereço: destino@empresa.com.br Para: destino@empresa.com.br. Use a ferramenta enviar_email");
    expect(pedido).toContain("não finja: diga qual etapa ficou faltando");
  });

  it("D44: com um motor que não usa as ferramentas do hub (Codex), o agente não é mandado enviar: o hub envia", () => {
    let n = 0;
    const c: ContextoVida = {
      agora: SEXTA,
      novoId: () => `r-${++n}`,
      catalogo,
      tarefa,
      caderno: { ...papelaria.caderno, motor_padrao: { provedor: "codex", modelo: "padrão" } },
      agentes: papelaria.agentes.map(({ motor: _m, ...a }) => a),
    };
    const roteiro = roteiroSimples(PEDIDO, ANEXOS, SEXTA);
    const vida = receberEntrada(comecarRodada(vidaNova(), c), c, "e-mails do dia", [], roteiro);
    const pedido = etapaAtual(vida, catalogo)!.pedido.texto;
    expect(pedido).not.toContain("Use a ferramenta enviar_email");
    expect(pedido).toContain("Quem envia é o hub: quando você entregar, a pessoa confirma");
  });

  it("sem roteiro, o pedido fica como antes", () => {
    const c = ctx();
    const vida = receberEntrada(comecarRodada(vidaNova(), c), c, "e-mails do dia");
    expect(vida.execucao?.roteiro).toBeUndefined();
    expect(etapaAtual(vida, catalogo)!.pedido.texto).not.toContain("Roteiro do pedido");
  });

  it("aponta a etapa de envio que não aconteceu", () => {
    const roteiro = roteiroSimples(PEDIDO, ANEXOS, SEXTA);
    expect(etapasNaoFeitas(roteiro, []).map((p) => p.numero)).toEqual([2]);
    expect(etapasNaoFeitas(roteiro, [{ ferramenta: "enviar_email", argumentos: { para: "outro@x.com" }, ok: true }])).toHaveLength(1);
    expect(etapasNaoFeitas(roteiro, [{ ferramenta: "enviar_email", argumentos: { para: "Destino@Empresa.com.br" }, ok: true }])).toEqual([]);
    expect(etapasNaoFeitas(roteiro, [{ ferramenta: "enviar_email", argumentos: { para: "destino@empresa.com.br" }, ok: false }])).toHaveLength(1);
  });

  it("agendado vira uma tarefa própria: o agente com o pedido e o roteiro, depois o resultado", () => {
    const roteiro = roteiroSimples("Toda segunda às 9h, pesquise o preço do papel A4", [], SEXTA);
    const m = modeloDoRoteiro(roteiro, "pesquisador", "Toda segunda às 9h, pesquise o preço do papel A4");
    expect(m.agendamento).toEqual({ tipo: "semanal", dias: ["seg"], hora: "09:00" });
    expect(m.etapas.map((e) => e.tipo)).toEqual(["agente", "saida"]);
    expect(m.etapas[0]).toMatchObject({ cargo: "pesquisador", tarefa: expect.stringContaining("Roteiro confirmado:\n1. ") });
  });
});
