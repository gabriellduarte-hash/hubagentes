/**
 * Etapa 30: ferramentas e autonomia por tarefa. O modo de cada serviço (o mais restrito entre a
 * equipe, o agente e a tarefa), as ferramentas que a etapa recebe e a troca no meio da execução.
 */
import { describe, expect, it } from "vitest";
import {
  ajustarFerramentasDaEtapa,
  CONJUNTOS_DE_FERRAMENTAS,
  comecarRodada,
  type ContextoVida,
  ferramentasDaEtapa,
  ferramentasDoCargo,
  modoDoServico,
  modosDosServicos,
  motivoDeFora,
  Politica,
  receberEntrada,
  resumoDosServicos,
  servicoDaFerramenta,
  Tarefa,
  vidaNova,
} from "../src/index";
import { catalogo } from "./apoio";

const AGORA = new Date(2026, 11, 8, 10, 0);
const TAREFA: Tarefa = Tarefa.parse({
  id: "t",
  nome: "Relatório",
  agendamento: { tipo: "manual" },
  criada_em: AGORA.toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "dados", tipo: "agente", agente_id: "byte", tarefa: "Monte a tabela." },
      { id: "texto", tipo: "agente", agente_id: "dot", tarefa: "Escreva e envie." },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "dados" },
      { de: "dados", para: "texto" },
      { de: "texto", para: "resultado" },
    ],
  },
});
const AGENTES = [
  { id: "byte", arquetipo: "analista-dados", nome: "Byte", tom: {}, respostas: {}, regras: [] },
  { id: "dot", arquetipo: "assistente-geral", nome: "Dot", tom: {}, respostas: {}, regras: [] },
];
const CADERNO = { empresa: "", sobre: "", pontos_chave: [], regras: [], glossario: [], documentos: [] };

describe("o modo de cada serviço", () => {
  it("sem nada, tudo automático (padrão)", () => {
    expect(modoDoServico("email", {})).toEqual({ modo: "automatico", origem: "padrao" });
  });

  it("vale o mais restrito, e a origem diz quem deixou assim", () => {
    const caderno = { politica: Politica.parse({ servicos: { email: "manual" } }) };
    expect(modoDoServico("email", { caderno, tarefa: { servicos: { email: "automatico" } } })).toEqual({ modo: "manual", origem: "equipe" });
    expect(modoDoServico("email", { caderno, agente: { servicos: { email: "bloqueado" } } })).toEqual({ modo: "bloqueado", origem: "agente" });
    expect(modoDoServico("web", { caderno, tarefa: { servicos: { web: "manual" } } })).toEqual({ modo: "manual", origem: "tarefa" });
    // Dois níveis dizendo o mesmo: a origem é o mais geral.
    expect(modoDoServico("email", { caderno, tarefa: { servicos: { email: "manual" } } }).origem).toBe("equipe");
  });

  it("um serviço desconhecido na política salva zera só os serviços, não a política", () => {
    expect(Politica.parse({ servicos: { email: "manual", impressora: "bloqueado" } }).servicos).toEqual({});
    expect(Politica.parse({ voltas_revisao: 1 }).servicos).toEqual({});
  });

  it("o resumo do cabeçalho conta os serviços em manual e os bloqueados", () => {
    expect(resumoDosServicos({ tarefa: { servicos: { email: "manual", terminal: "bloqueado", web: "automatico" } } })).toEqual({
      manuais: ["email"],
      bloqueados: ["terminal"],
    });
  });
});

describe("as ferramentas que a etapa recebe", () => {
  const doDot = ferramentasDoCargo(catalogo.get("assistente-geral")!.ferramentas);
  const comGoogle = [...doDot, { id: "google__gmail__send_message" }, { id: "google__drive__search" }, { id: "mcp__notion__buscar" }, { id: "pedir_ajuda" }];

  it("cada ferramenta tem um serviço", () => {
    expect(["ler_arquivo", "buscar_web", "enviar_email", "terminal", "github", "pedir_ajuda", "google__agenda__list_events", "mcp__x__y"].map(servicoDaFerramenta)).toEqual([
      "arquivos",
      "web",
      "email",
      "terminal",
      "git",
      "colegas",
      "agenda",
      "mcp",
    ]);
  });

  it("sai o serviço bloqueado; o manual continua na lista (pergunta na hora)", () => {
    const modos = modosDosServicos({ tarefa: { servicos: { email: "bloqueado", arquivos: "manual" } } });
    expect(ferramentasDaEtapa(comGoogle, modos).map((f) => f.id)).toEqual([
      "ler_arquivo",
      "listar_pasta",
      "salvar_arquivo",
      "google__drive__search",
      "mcp__notion__buscar",
      "pedir_ajuda",
    ]);
  });

  it("a etapa desliga pelo id ou pelo começo dele, e nunca acrescenta", () => {
    const modos = modosDosServicos({});
    expect(ferramentasDaEtapa(comGoogle, modos, ["salvar_arquivo", "google__gmail", "mcp", "terminal"]).map((f) => f.id)).toEqual([
      "ler_arquivo",
      "listar_pasta",
      "enviar_email",
      "google__drive__search",
      "pedir_ajuda",
    ]);
  });

  it("o conjunto 'só ler e pesquisar' tira o que escreve ou envia", () => {
    const modos = modosDosServicos({});
    expect(ferramentasDaEtapa(comGoogle, modos, CONJUNTOS_DE_FERRAMENTAS.leitura.fora).map((f) => f.id)).toEqual([
      "ler_arquivo",
      "listar_pasta",
      "google__drive__search",
      "pedir_ajuda",
    ]);
  });

  it("o motivo diz por que a ferramenta não chega", () => {
    const modos = modosDosServicos({ agente: { servicos: { email: "bloqueado" } } });
    expect(motivoDeFora("enviar_email", modos)).toBe("E-mail está bloqueado para este agente");
    expect(motivoDeFora("salvar_arquivo", modos, ["salvar_arquivo"])).toBe("Desligada nesta etapa");
    expect(motivoDeFora("ler_arquivo", modos)).toBeUndefined();
  });
});

describe("as ferramentas mudam com a execução aberta", () => {
  const ctx: ContextoVida = { agora: AGORA, novoId: (() => { let n = 0; return () => `id-${++n}`; })(), catalogo, tarefa: TAREFA, caderno: CADERNO, agentes: AGENTES };

  it("vale para a etapa que ainda não começou; a que começou segue com as de antes", () => {
    const vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "As vendas de novembro.");
    expect(vida.execucao?.passos.dados?.status).toBe("em_andamento");
    const depois = ajustarFerramentasDaEtapa(ajustarFerramentasDaEtapa(vida, "texto", ["enviar_email"]), "dados", ["salvar_arquivo"]);
    const nos = depois.execucao!.planta.fluxo.nos;
    expect(nos.find((n) => n.id === "texto")).toMatchObject({ ferramentas_fora: ["enviar_email"] });
    expect(nos.find((n) => n.id === "dados")).not.toHaveProperty("ferramentas_fora");
    // Ligar de novo tira o campo.
    const deVolta = ajustarFerramentasDaEtapa(depois, "texto", []);
    expect(deVolta.execucao!.planta.fluxo.nos.find((n) => n.id === "texto")).not.toHaveProperty("ferramentas_fora");
  });
});
