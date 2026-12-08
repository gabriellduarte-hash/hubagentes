/**
 * Etapa 29: "Equipe e IAs" por tarefa. O modo da tarefa (Automático, Assistido, Manual), a IA de
 * cada etapa trocada no meio da execução, "@Agente" no campo da conversa e "mude o plano: …".
 */
import { type Agente, nomeCurto, type Roteiro } from "@hubagentes/nucleo";
import { beforeEach, describe, expect, it } from "vitest";
import { mencaoDoTexto, pedidoDeMudarPlano, roteiroPelosNomes, sugestoesDeMencao } from "../src/estado/campo";
import { tarefaParaExportar } from "../src/estado/conversao";
import { iaPrevista } from "../src/estado/equipeDaTarefa";
import { useLoja } from "../src/estado/loja";

const inicial = useLoja.getState();
beforeEach(() => useLoja.setState({ ...inicial, agentes: [], tarefas: [], vidas: {} }, true));

const loja = () => useLoja.getState();
const tarefa = () => loja().tarefas[0]!;
const vida = () => loja().vidas[tarefa().id]!;
const notas = () => vida().eventos.filter((e) => e.tipo === "nota").map((e) => e.texto);
const agentesDoFluxo = () => tarefa().nos.flatMap((n) => (n.data.tipo === "agente" ? [n.data.agente_id] : []));
const motorDe = (noId: string) => {
  const dados = tarefa().nos.find((n) => n.id === noId)?.data;
  return dados?.tipo === "agente" ? dados.motor : undefined;
};

const EQUIPE: readonly Agente[] = [
  { id: "ana", arquetipo: "assistente-geral", nome: "Ana" },
  { id: "ana-julia", arquetipo: "pesquisador", nome: "Ana Júlia" },
  { id: "patch", arquetipo: "desenvolvedor", nome: "Patch" },
  { id: "pablo", arquetipo: "analista-dados", nome: "Pablo" },
] as Agente[];

describe("@Agente no campo da conversa", () => {
  it("acha o agente pelo nome, sem ligar para acento e maiúscula, e o nome mais longo ganha", () => {
    expect(mencaoDoTexto("@Patch, corrija o teste", EQUIPE)).toMatchObject({ agente: { id: "patch" }, resto: "corrija o teste" });
    expect(mencaoDoTexto("  @ana julia: resuma isto", EQUIPE)).toMatchObject({ agente: { id: "ana-julia" }, resto: "resuma isto" });
    expect(mencaoDoTexto("@Ana resuma", EQUIPE)).toMatchObject({ agente: { id: "ana" }, resto: "resuma" });
    expect(mencaoDoTexto("@patch", EQUIPE)).toMatchObject({ agente: { id: "patch" }, resto: "" });
  });

  it("só no começo e com o nome inteiro", () => {
    expect(mencaoDoTexto("@Patchwork faça", EQUIPE)).toBeUndefined();
    expect(mencaoDoTexto("Peça ao @Patch", EQUIPE)).toBeUndefined();
    expect(mencaoDoTexto("@Fulano faça", EQUIPE)).toBeUndefined();
  });

  it("enquanto digita, sugere os agentes que combinam, os da tarefa primeiro", () => {
    expect(sugestoesDeMencao("@pa", EQUIPE, []).map((a) => a.id)).toEqual(["patch", "pablo"]);
    expect(sugestoesDeMencao("@pa", EQUIPE, ["pablo"]).map((a) => a.id)).toEqual(["pablo", "patch"]);
    expect(sugestoesDeMencao("@", EQUIPE, ["patch"])[0]?.id).toBe("patch");
    expect(sugestoesDeMencao("@Patch faça", EQUIPE, [])).toEqual([]);
    expect(sugestoesDeMencao("oi", EQUIPE, [])).toEqual([]);
  });
});

describe("\"mude o plano: …\"", () => {
  it("entende as formas do pedido e devolve o que vem depois", () => {
    expect(pedidoDeMudarPlano("mude o plano: Byte faz a tabela antes")).toBe("Byte faz a tabela antes");
    expect(pedidoDeMudarPlano("Mudar o plano, só o Hex revisa")).toBe("só o Hex revisa");
    expect(pedidoDeMudarPlano("muda o plano — dois agentes\ne depois o envio")).toBe("dois agentes\ne depois o envio");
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

  it("a IA prevista segue o modo: no Assistido a troca pede permissão; no Manual, fica a IA da equipe", () => {
    loja().carregarExemplo();
    const byte = loja().agentes.find((a) => a.id === "byte")!;
    const semEquipe = loja().caderno;
    const soGemini = { modo: "hub" as const, conexoes: { gemini: {} } };
    expect(iaPrevista(undefined, byte, semEquipe, soGemini)).toMatchObject({ ia: "Gemini", provedor: "gemini", permissao: undefined });
    expect(iaPrevista(undefined, byte, semEquipe, soGemini, "assistido")).toMatchObject({ ia: "Gemini (pede permissão)", permissao: "modo" });

    const comEquipe = { ...semEquipe, motor_padrao: { provedor: "openrouter" as const, modelo: "openrouter/free" } };
    const duas = { modo: "hub" as const, conexoes: { openrouter: {}, gemini: {} } };
    expect(iaPrevista(undefined, byte, comEquipe, duas, "manual")).toMatchObject({ provedor: "openrouter", motivo: "a IA da equipe" });
    // A IA escolhida no bloco vale em qualquer modo.
    expect(iaPrevista({ provedor: "gemini", modelo: "g" }, byte, comEquipe, duas, "manual")).toMatchObject({ ia: "Gemini", provedor: "gemini" });
  });
});

describe("a IA de cada etapa, no painel", () => {
  it("trocar no meio da execução vale para a etapa que não começou, com uma nota na conversa", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().executar(id);
    loja().enviar(id, "entrada", "1) Colégio: 200 cadernos.");
    loja().mudarIaDaEtapa(id, "financeiro", { provedor: "gemini", modelo: "gemini-x" });
    expect(motorDe("financeiro")).toEqual({ provedor: "gemini", modelo: "gemini-x" });
    const doPlano = vida().execucao?.planta.fluxo.nos.find((n) => n.id === "financeiro");
    expect(doPlano?.tipo === "agente" && doPlano.motor).toEqual({ provedor: "gemini", modelo: "gemini-x" });
    expect(notas().at(-1)).toMatch(new RegExp(`^Você trocou a IA da etapa de Byte para ${nomeCurto("gemini")}\\. Vale desta etapa em diante`));
  });

  it("sem execução aberta, só muda o bloco; \"Restaurar sugestões\" devolve a escolha ao hub", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    loja().mudarIaDaEtapa(id, "triagem", { provedor: "groq", modelo: "m" });
    loja().mudarIaDaEtapa(id, "financeiro", { provedor: "gemini", modelo: "g" });
    expect(notas()).toEqual([]);
    loja().restaurarSugestoes(id);
    expect([motorDe("triagem"), motorDe("financeiro")]).toEqual([undefined, undefined]);
    loja().mudarEtapa(id, "financeiro", { tarefa: "Só o total do mês." });
    const dados = tarefa().nos.find((n) => n.id === "financeiro")?.data;
    expect(dados?.tipo === "agente" && dados.tarefa).toBe("Só o total do mês.");
  });
});

describe("o pedido para um agente só e o plano novo", () => {
  it("\"@Byte\" roda só com o Byte, e a resposta é dele", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    expect(loja().comecarCom(id, "Some as vendas da semana.", undefined, undefined, "byte")).toBe(true);
    const fluxo = vida().execucao!.planta.fluxo;
    expect(fluxo.nos.map((n) => n.tipo)).toEqual(["entrada", "agente", "saida"]);
    expect(fluxo.nos[1]).toMatchObject({ id: "financeiro", agente_id: "byte" });
    expect(fluxo.nos[2]).toMatchObject({ rotulo: "Resposta de Byte" });
    expect(vida().eventos.find((e) => e.tipo === "entrada")?.dados).toMatchObject({ para: "byte", para_nome: "Byte" });
    // O fluxo da tarefa continua o mesmo para os próximos pedidos.
    expect(agentesDoFluxo()).toEqual(["dot", "dot", "byte"]);
  });

  const ROTEIRO: Roteiro = {
    titulo: "Tabela revisada",
    etapas: [
      { tipo: "fazer", descricao: "Montar a tabela de vendas", para: [], anexar: [], cargo: "analista-dados" },
      { tipo: "fazer", descricao: "Revisar a tabela", para: [], anexar: [], cargo: "revisor-qualidade", depende_de: [1] },
    ],
    quando: { tipo: "agora", descricao: "Agora" },
    duvidas: [],
    origem: "simples",
  };

  it("o plano novo troca o fluxo da tarefa e chama quem falta para a equipe", () => {
    loja().carregarExemplo();
    const id = tarefa().id;
    expect(loja().refazerPlano(id, ROTEIRO, "Tabela de vendas, revisada")).toBe(true);
    const nomes = agentesDoFluxo().map((a) => loja().agentes.find((x) => x.id === a)?.nome);
    expect(nomes).toEqual(["Byte", "Hex"]);
    expect(notas().at(-1)).toBe("Plano refeito a seu pedido: 2 etapas, com Byte, Hex. O fluxo antigo saiu; o novo está na aba Fluxo.");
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

describe("o plano novo sem IA, pelos nomes citados", () => {
  const SIMPLES: Roteiro = {
    titulo: "Plano",
    etapas: [
      { tipo: "fazer", descricao: "Fazer o que foi pedido", para: [], anexar: [], cargo: undefined },
      { tipo: "enviar_email", descricao: "Enviar", para: ["ana@empresa.com"], anexar: [] },
    ],
    quando: { tipo: "agora", descricao: "Agora" },
    duvidas: [],
    origem: "simples",
  };
  const QUEM = [
    { nome: "Byte", arquetipo: "analista-dados" },
    { nome: "Hex", arquetipo: "revisor-qualidade" },
    { nome: "Ana", arquetipo: "assistente-geral" },
    { nome: "Ana Júlia", arquetipo: "pesquisador" },
  ];

  it("cada agente citado vira uma etapa, na ordem, e o envio fica no fim", () => {
    const r = roteiroPelosNomes(SIMPLES, "o Byte monta a tabela de vendas e o Hex revisa antes de sair", QUEM);
    expect(r.etapas.map((e) => [e.tipo, e.cargo, e.descricao, e.depende_de])).toEqual([
      ["fazer", "analista-dados", "Byte monta a tabela de vendas", undefined],
      ["fazer", "revisor-qualidade", "Hex revisa antes de sair", [1]],
      ["enviar_email", undefined, "Enviar", undefined],
    ]);
  });

  it("acento e nome composto contam; sem nome citado, o roteiro fica como estava", () => {
    const r = roteiroPelosNomes(SIMPLES, "primeiro a ana julia pesquisa, depois a Ana resume", QUEM);
    expect(r.etapas.filter((e) => e.tipo === "fazer").map((e) => e.cargo)).toEqual(["pesquisador", "assistente-geral"]);
    expect(roteiroPelosNomes(SIMPLES, "refaça tudo mais curto", QUEM)).toBe(SIMPLES);
    // "Bytes" não é o Byte.
    expect(roteiroPelosNomes(SIMPLES, "conte os bytes do arquivo", QUEM)).toBe(SIMPLES);
  });
});
