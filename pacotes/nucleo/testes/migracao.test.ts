import { describe, expect, it } from "vitest";
import {
  analisarExecucao,
  analisarPlanta,
  cargoAtual,
  Espaco,
  instrucoesDaParte,
  migrarEspaco,
  migrarOperacao,
  migrarRoteiro,
  migrarVida,
  tituloDaParte,
  Vida,
} from "../src/index";
import { catalogo } from "./apoio";

/** Um espaço como era guardado antes da D82: equipe com agentes, blocos de agente. */
const ESPACO_ANTIGO = {
  versao: 2,
  caderno: {
    empresa: "Papelaria",
    regras: [{ tipo: "regra", texto: "Seja breve." }],
    politica: { agentes_por_tarefa: 3 },
  },
  agentes: [
    {
      id: "ana",
      arquetipo: "assistente-executivo",
      nome: "Ana",
      respostas: { assinatura: "Equipe X" },
      regras: [{ tipo: "regra", texto: "seja breve." }, { tipo: "nunca", texto: "Marcar reunião na sexta." }],
      tom: { observacao: "sem emoji" },
      autonomia: "coordenado",
    },
    {
      id: "duda",
      arquetipo: "assistente-geral",
      nome: "Duda",
      respostas: { assinatura: "Duda", pessoas_urgentes: "sócios" },
      tom: { formalidade: "baixa", observacao: "outra" },
      autonomia: "reativo",
    },
    { id: "byte", arquetipo: "analista-dados", nome: "Byte", motor: { provedor: "codex", modelo: "gpt-5" } },
  ],
  tarefas: [
    {
      id: "t1",
      nome: "Pedidos",
      criada_em: "2026-11-01T10:00:00.000Z",
      fluxo: {
        nos: [
          { id: "e", tipo: "entrada", rotulo: "Pedido" },
          { id: "a", tipo: "agente", agente_id: "ana", tarefa: "Responda os clientes." },
          { id: "b", tipo: "agente", agente_id: "duda", tarefa: "" },
          { id: "c", tipo: "agente", agente_id: "byte", tarefa: "Some tudo.", motor: { provedor: "ollama", modelo: "qwen3" } },
          { id: "d", tipo: "agente", agente_id: "byte", tarefa: "Faça o gráfico." },
          { id: "s", tipo: "saida", rotulo: "Resultado" },
        ],
        ligacoes: [
          { de: "e", para: "a" },
          { de: "a", para: "b" },
          { de: "b", para: "c" },
          { de: "c", para: "d" },
          { de: "d", para: "s" },
        ],
      },
    },
    {
      id: "t2",
      nome: "Contas",
      criada_em: "2026-11-01T10:00:00.000Z",
      autonomia: "coordenado",
      fluxo: { nos: [{ id: "x", tipo: "agente", agente_id: "duda", tarefa: "Confira." }], ligacoes: [] },
    },
  ],
};

describe("migração dos dados de antes da D82", () => {
  const espaco = Espaco.parse(migrarEspaco(structuredClone(ESPACO_ANTIGO)));

  it("o espaço vira a versão 3, sem a equipe, e passa no esquema", () => {
    expect(espaco.versao).toBe(3);
    expect("agentes" in espaco).toBe(false);
  });

  it("cada bloco de agente vira uma parte com a receita do cargo (o de hoje) e as instruções do bloco", () => {
    const partes = espaco.tarefas[0]!.fluxo.nos.filter((n) => n.tipo === "parte");
    expect(partes.map((n) => n.tipo === "parte" && [n.id, n.receita, n.instrucoes])).toEqual([
      ["a", "assistente-geral", "Responda os clientes."],
      ["b", "assistente-geral", ""],
      ["c", "analista-dados", "Some tudo."],
      ["d", "analista-dados", "Faça o gráfico."],
    ]);
  });

  it("a IA do agente vai para a parte, sem passar por cima da IA que o bloco já tinha", () => {
    const motor = (id: string) => espaco.tarefas[0]!.fluxo.nos.find((n) => n.id === id && n.tipo === "parte");
    expect(motor("c")).toMatchObject({ motor: { provedor: "ollama", modelo: "qwen3" } });
    expect(motor("d")).toMatchObject({ motor: { provedor: "codex", modelo: "gpt-5" } });
    expect(motor("a")).not.toHaveProperty("motor");
  });

  it("os ajustes dos agentes vão para o caderno: tom, regras sem repetir e respostas por receita", () => {
    expect(espaco.caderno.tom).toEqual({ observacao: "sem emoji", formalidade: "baixa" });
    expect(espaco.caderno.regras).toEqual([
      { tipo: "regra", texto: "Seja breve." },
      { tipo: "nunca", texto: "Marcar reunião na sexta." },
    ]);
    // Dois agentes do mesmo cargo: a primeira resposta de cada pergunta vale.
    expect(espaco.caderno.respostas).toEqual({ "assistente-geral": { assinatura: "Equipe X", pessoas_urgentes: "sócios" } });
    expect(espaco.caderno.politica?.partes_por_tarefa).toBe(3);
  });

  it("a autonomia dos agentes vai para a tarefa: a mais cuidadosa, sem trocar a que a tarefa já tinha", () => {
    expect(espaco.tarefas[0]!.autonomia).toBe("reativo");
    expect(espaco.tarefas[1]!.autonomia).toBe("coordenado");
  });

  it("um espaço já novo não muda", () => {
    expect(migrarEspaco(espaco)).toBe(espaco);
  });

  it("a vida: a execução aberta vira a versão 2, a coleta perde o @Agente, e o autor de cada evento é a receita", () => {
    const vidaAntiga = {
      eventos: [
        { id: "1", em: "2026-11-02T10:00:00.000Z", tipo: "entrega", autor: "byte", texto: "Total: 10", execucao_id: "x1", no_id: "c" },
        { id: "2", em: "2026-11-02T10:00:00.000Z", tipo: "nota", autor: "voce", texto: "ok" },
      ],
      rodadas: [{ id: "x1", numero: 1, gatilho: "manual", iniciada_em: "2026-11-02T10:00:00.000Z", estado: "em_andamento" }],
      coleta: { rodada_id: "x1", valores: {}, para: "byte", roteiro: { titulo: "T", etapas: [{ tipo: "fazer", descricao: "Somar", cargo: "analista-financeiro" }], quando: { tipo: "agora" } } },
      execucao: {
        versao: 1,
        id: "x1",
        iniciada_em: "2026-11-02T10:00:00.000Z",
        estado: "em_andamento",
        planta: { versao: 1, nome: "Contas", caderno: { empresa: "P" }, agentes: [ESPACO_ANTIGO.agentes[2]], fluxo: ESPACO_ANTIGO.tarefas[0]!.fluxo },
        ordem: ["e", "a", "b", "c", "d", "s"],
        passos: { e: { status: "concluido", resultado: "x" }, a: { status: "em_andamento" } },
      },
    };
    const vida = Vida.parse(migrarVida(vidaAntiga, ESPACO_ANTIGO.agentes as never));
    expect(vida.execucao?.versao).toBe(2);
    expect(vida.execucao?.planta.fluxo.nos.find((n) => n.id === "a")).toMatchObject({ tipo: "parte", receita: "assistente-geral" });
    expect(vida.coleta).not.toHaveProperty("para");
    expect(vida.coleta?.roteiro?.etapas[0]).toMatchObject({ receita: "analista-dados" });
    expect(vida.eventos.map((e) => e.autor)).toEqual(["analista-dados", "voce"]);
  });

  it("uma planta ou execução antiga lida de fora é migrada antes de validar", () => {
    const planta = analisarPlanta({ versao: 1, nome: "P", caderno: {}, agentes: ESPACO_ANTIGO.agentes, fluxo: ESPACO_ANTIGO.tarefas[0]!.fluxo });
    expect(planta.versao).toBe(2);
    expect(planta.fluxo.nos.filter((n) => n.tipo === "parte")).toHaveLength(4);
    expect(() =>
      analisarExecucao({
        versao: 1,
        id: "x",
        iniciada_em: "2026-11-02T10:00:00.000Z",
        estado: "concluida",
        planta: { versao: 1, nome: "P", caderno: {}, agentes: [], fluxo: { nos: [], ligacoes: [] } },
        ordem: [],
        passos: {},
      }),
    ).not.toThrow();
  });

  it("o roteiro troca cargo por receita, e a operação perde o dono", () => {
    expect(migrarRoteiro({ titulo: "T", etapas: [{ tipo: "fazer", descricao: "x", cargo: "redator-marketing" }, { tipo: "fazer", descricao: "y" }] })).toEqual({
      titulo: "T",
      etapas: [{ tipo: "fazer", descricao: "x", receita: "criador-conteudo" }, { tipo: "fazer", descricao: "y" }],
    });
    expect(migrarOperacao({ id: "o", nome: "O", dono: "patch" })).toEqual({ id: "o", nome: "O" });
  });
});

describe("receitas", () => {
  it("toda receita tem o trabalho de sempre", () => {
    for (const r of catalogo.values()) expect(r.tarefa_padrao.length, r.id).toBeGreaterThan(20);
  });

  it("os cargos de antes vão para as receitas de hoje", () => {
    expect(cargoAtual("assistente-executivo")).toBe("assistente-geral");
    expect(cargoAtual("analista-financeiro")).toBe("analista-dados");
    expect(cargoAtual("pesquisador")).toBe("pesquisador");
  });

  it("instrucoesDaParte: as instruções dela ou o trabalho de sempre da receita", () => {
    const revisor = catalogo.get("revisor-qualidade")!;
    expect(instrucoesDaParte({ instrucoes: "  " }, revisor)).toBe(revisor.tarefa_padrao);
    expect(instrucoesDaParte({ instrucoes: "Revise só a ortografia." }, revisor)).toBe("Revise só a ortografia.");
  });

  it("tituloDaParte: o título, a primeira frase das instruções, ou o nome do trabalho", () => {
    const revisor = catalogo.get("revisor-qualidade")!;
    expect(tituloDaParte({ receita: revisor.id, titulo: "Revisar", instrucoes: "Confira tudo." }, revisor)).toBe("Revisar");
    expect(tituloDaParte({ receita: revisor.id, instrucoes: "Confira os números. Depois, o texto." }, revisor)).toBe("Confira os números");
    expect(tituloDaParte({ receita: revisor.id, instrucoes: "" }, revisor)).toBe("Revisão");
    expect(tituloDaParte({ receita: "sem-catalogo", instrucoes: "" })).toBe("sem-catalogo");
    expect(tituloDaParte({ receita: revisor.id, instrucoes: "a".repeat(120) }).length).toBeLessThanOrEqual(80);
  });
});
