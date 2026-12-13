/**
 * Etapa 29 (D82: sem agentes): o modo da tarefa (Automático, Assistido, Manual), a IA de cada
 * parte trocada no meio da execução e "mude o plano: …".
 */
import { nomeCurto, type Roteiro } from "@hubagentes/nucleo";
import { beforeEach, describe, expect, it } from "vitest";
import { pedidoDeMudarPlano } from "../src/estado/campo";
import { tarefaParaExportar } from "../src/estado/conversao";
import { iaPrevista } from "../src/estado/partesDaTarefa";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, tarefas: [], vidas: {} }, true));

const loja = () => useLoja.getState();
const tarefa = () => loja().tarefas[0]!;
const vida = () => loja().vidas[tarefa().id]!;
const notas = () => vida().eventos.filter((e) => e.tipo === "nota").map((e) => e.texto);
const receitasDoFluxo = () => tarefa().nos.flatMap((n) => (n.data.tipo === "parte" ? [n.data.receita] : []));
const motorDe = (noId: string) => {
  const dados = tarefa().nos.find((n) => n.id === noId)?.data;
  return dados?.tipo === "parte" ? dados.motor : undefined;
};

describe("\"mude o plano: …\"", () => {
  it("entende as formas do pedido e devolve o que vem depois", () => {
    expect(pedidoDeMudarPlano("mude o plano: a tabela vem antes")).toBe("a tabela vem antes");
    expect(pedidoDeMudarPlano("Mudar o plano, só uma revisão")).toBe("só uma revisão");
    expect(pedidoDeMudarPlano("muda o plano — duas partes\ne depois o envio")).toBe("duas partes\ne depois o envio");
  });

  it("sem nada depois, ou outro pedido, não é mudança de plano", () => {
    expect(pedidoDeMudarPlano("mude o plano:")).toBeUndefined();
    expect(pedidoDeMudarPlano("mude a cor do gráfico")).toBeUndefined();
    expect(pedidoDeMudarPlano("Não mude o plano: só refaça")).toBeUndefined();
  });
});

describe("o modo da tarefa", () => {
  it("guarda só o que não é o padrão, também na exportação", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().mudarModo(id, "assistido");
    expect(tarefa().modo).toBe("assistido");
    expect(tarefaParaExportar(tarefa()).modo).toBe("assistido");
    loja().mudarModo(id, "automatico");
    expect(tarefa().modo).toBeUndefined();
    expect("modo" in tarefaParaExportar(tarefa())).toBe(false);
  });

  it("a IA prevista segue o modo: no Assistido a troca pede permissão; no Manual, fica a IA principal", () => {
    loja().carregarExemplo();
    const semPrincipal = loja().caderno;
    const soGemini = { modo: "hub" as const, conexoes: { gemini: {} } };
    expect(iaPrevista(undefined, "analista-dados", semPrincipal, soGemini)).toMatchObject({ ia: "Gemini", provedor: "gemini", permissao: undefined });
    expect(iaPrevista(undefined, "analista-dados", semPrincipal, soGemini, "assistido")).toMatchObject({ ia: "Gemini (pede permissão)", permissao: "modo" });

    const comPrincipal = { ...semPrincipal, motor_padrao: { provedor: "openrouter" as const, modelo: "openrouter/free" } };
    const duas = { modo: "hub" as const, conexoes: { openrouter: {}, gemini: {} } };
    expect(iaPrevista(undefined, "analista-dados", comPrincipal, duas, "manual")).toMatchObject({ provedor: "openrouter", motivo: "a IA principal" });
    // A IA escolhida no bloco vale em qualquer modo.
    expect(iaPrevista({ provedor: "gemini", modelo: "g" }, "analista-dados", comPrincipal, duas, "manual")).toMatchObject({ ia: "Gemini", provedor: "gemini" });
  });
});

describe("a IA de cada parte, no painel", () => {
  it("trocar no meio da execução vale para a etapa que não começou, com uma nota na conversa", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().executar(id);
    loja().enviar(id, "entrada", "1) Colégio: 200 cadernos.");
    loja().mudarIaDaEtapa(id, "financeiro", { provedor: "gemini", modelo: "gemini-x" });
    expect(motorDe("financeiro")).toEqual({ provedor: "gemini", modelo: "gemini-x" });
    const doPlano = vida().execucao?.planta.fluxo.nos.find((n) => n.id === "financeiro");
    expect(doPlano?.tipo === "parte" && doPlano.motor).toEqual({ provedor: "gemini", modelo: "gemini-x" });
    expect(notas().at(-1)).toMatch(new RegExp(`^Você trocou a IA da etapa "Listar pedidos e cobranças" para ${nomeCurto("gemini")}\\. Vale desta etapa em diante`));
  });

  it("sem execução aberta, só muda o bloco; \"Restaurar sugestões\" devolve a escolha ao hub", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().mudarIaDaEtapa(id, "triagem", { provedor: "groq", modelo: "m" });
    loja().mudarIaDaEtapa(id, "financeiro", { provedor: "gemini", modelo: "g" });
    expect(notas()).toEqual([]);
    loja().restaurarSugestoes(id);
    expect([motorDe("triagem"), motorDe("financeiro")]).toEqual([undefined, undefined]);
    loja().mudarEtapa(id, "financeiro", { instrucoes: "Só o total do mês." });
    const dados = tarefa().nos.find((n) => n.id === "financeiro")?.data;
    expect(dados?.tipo === "parte" && dados.instrucoes).toBe("Só o total do mês.");
  });
});

describe("o plano novo", () => {
  const ROTEIRO: Roteiro = {
    titulo: "Tabela revisada",
    etapas: [
      { tipo: "fazer", descricao: "Montar a tabela de vendas", para: [], anexar: [], receita: "analista-dados" },
      { tipo: "fazer", descricao: "Revisar a tabela", para: [], anexar: [], receita: "revisor-qualidade", depende_de: [1] },
    ],
    quando: { tipo: "agora", descricao: "Agora" },
    duvidas: [],
    origem: "simples",
  };

  it("o plano novo troca o fluxo da tarefa, uma parte por etapa", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    expect(loja().refazerPlano(id, ROTEIRO, "Tabela de vendas, revisada")).toBe(true);
    expect(receitasDoFluxo()).toEqual(["analista-dados", "revisor-qualidade"]);
    expect(notas().at(-1)).toBe("Plano refeito a seu pedido: 2 partes (Montar a tabela de vendas; Revisar a tabela). O fluxo antigo saiu; o novo está na aba Fluxo.");
    expect(tarefa().nos.some((n) => n.data.tipo === "entrada")).toBe(true);
  });

  it("agendar o plano novo põe o pedido dentro dos blocos e salva o horário", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    const agendamento = { tipo: "semanal" as const, dias: ["seg" as const], hora: "09:00" };
    const agendado: Roteiro = { ...ROTEIRO, quando: { tipo: "agendado", descricao: "Toda segunda às 09:00", agendamento } };
    expect(loja().refazerPlano(id, agendado, "Tabela de vendas", { agendar: true })).toBe(true);
    expect(tarefa().agendamento).toEqual(agendamento);
    expect(tarefa().nos.some((n) => n.data.tipo === "entrada")).toBe(false);
  });

  it("com uma execução andando, o plano espera", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().executar(id);
    loja().enviar(id, "entrada", "1) Colégio: 200 cadernos.");
    const antes = tarefa().nos;
    expect(loja().refazerPlano(id, ROTEIRO, "Tabela")).toBe(false);
    expect(tarefa().nos).toBe(antes);
  });
});
