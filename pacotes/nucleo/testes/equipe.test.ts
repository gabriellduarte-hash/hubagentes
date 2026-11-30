import { describe, expect, it } from "vitest";
import { agenteDoCargo, Agente, fixarEquipe, Fluxo, tarefaDoBloco, tarefaNaEquipeNova, trocarAgentes } from "../src/index";
import { catalogo } from "./apoio";

const agente = (id: string, arquetipo: string, nome: string, extra: Partial<Agente> = {}): Agente =>
  Agente.parse({ id, arquetipo, nome, ...extra });

describe("equipe fixa", () => {
  it("cada cargo tem um personagem com nome e lema", () => {
    const nomes = [...catalogo.values()].map((c) => c.personagem.nome).sort();
    expect(nomes).toEqual(["Byte", "Dot", "Glitch", "Hex", "Nix", "Nova", "Patch", "Quark"]);
    for (const c of catalogo.values()) expect(c.tarefa_padrao.length).toBeGreaterThan(20);
  });

  it("agenteDoCargo devolve o agente que já existe, ou um novo com o nome do personagem", () => {
    const pesquisador = catalogo.get("pesquisador")!;
    const nix = agente("ana", "pesquisador", "Nix");
    expect(agenteDoCargo([nix], pesquisador)).toEqual({ agente: nix, novo: false });
    const novo = agenteDoCargo([agente("nix", "estrategista", "Nova")], pesquisador);
    expect(novo.novo).toBe(true);
    expect(novo.agente).toMatchObject({ id: "nix-2", arquetipo: "pesquisador", nome: "Nix", respostas: {} });
  });

  it("fixarEquipe dá o nome do personagem e junta repetidos do mesmo cargo", () => {
    const { agentes, troca, mudou } = fixarEquipe(
      [
        agente("ana", "assistente-executivo", "Ana", { respostas: { assinatura: "Equipe X" }, regras: [{ tipo: "regra", texto: "Seja breve." }] }),
        agente("caio", "analista-financeiro", "Byte"),
        agente("duda", "assistente-executivo", "Duda", {
          respostas: { assinatura: "Duda", pessoas_urgentes: "sócios" },
          tom: { observacao: "sem emoji" },
          regras: [{ tipo: "regra", texto: "seja breve." }, { tipo: "nunca", texto: "Marcar reunião na sexta." }],
        }),
        agente("x", "cargo-que-nao-existe", "Fulano"),
      ],
      catalogo,
    );
    expect(mudou).toBe(true);
    expect(troca).toEqual({ duda: "ana" });
    // Cargos antigos vão para os de hoje (D22): o assistente executivo agora é o Dot, assistente geral.
    expect(agentes.map((a) => [a.id, a.arquetipo, a.nome])).toEqual([
      ["ana", "assistente-geral", "Dot"],
      ["caio", "analista-dados", "Byte"],
      ["x", "cargo-que-nao-existe", "Fulano"],
    ]);
    expect(agentes[0]).toMatchObject({
      respostas: { assinatura: "Equipe X", pessoas_urgentes: "sócios" },
      tom: { observacao: "sem emoji" },
      regras: [{ tipo: "regra", texto: "Seja breve." }, { tipo: "nunca", texto: "Marcar reunião na sexta." }],
    });
  });

  it("equipe já fixa não muda (nada a gravar)", () => {
    const equipe = [agente("nix", "pesquisador", "Nix"), agente("byte", "analista-dados", "Byte")];
    const r = fixarEquipe(equipe, catalogo);
    expect(r).toEqual({ agentes: equipe, troca: {}, mudou: false });
  });

  it("equipe nova (D22): dois cargos antigos que viraram um só se juntam, e o revisor agora é o Hex", () => {
    const { agentes, troca } = fixarEquipe(
      [
        agente("nix", "assistente-executivo", "Nix", { respostas: { assinatura: "Equipe X" } }),
        agente("patch", "atendimento-cliente", "Patch", { respostas: { politicas: "troca em 7 dias" } }),
        agente("dot", "revisor-qualidade", "Dot"),
      ],
      catalogo,
    );
    expect(agentes.map((a) => [a.id, a.arquetipo, a.nome])).toEqual([
      ["nix", "assistente-geral", "Dot"],
      ["dot", "revisor-qualidade", "Hex"],
    ]);
    expect(agentes[0]!.respostas).toEqual({ assinatura: "Equipe X", politicas: "troca em 7 dias" });
    expect(troca).toEqual({ patch: "nix" });
  });

  it("tarefas de pedidos diretos ganham o modelo e o nome do personagem de hoje", () => {
    expect(tarefaNaEquipeNova({ nome: "Pedidos para Dot", modelo: "pedidos-revisor-qualidade" }, catalogo)).toEqual({
      nome: "Pedidos para Hex",
      modelo: "pedidos-revisor-qualidade",
    });
    expect(tarefaNaEquipeNova({ nome: "Pedidos para Nix", modelo: "pedidos-assistente-executivo" }, catalogo)).toEqual({
      nome: "Pedidos para Dot",
      modelo: "pedidos-assistente-geral",
    });
    const outra = { nome: "Revisão de documento", modelo: "revisao-documento" };
    expect(tarefaNaEquipeNova(outra, catalogo)).toBe(outra);
  });

  it("trocarAgentes aponta os blocos para quem ficou", () => {
    const fluxo = Fluxo.parse({
      nos: [
        { id: "e", tipo: "entrada", rotulo: "E" },
        { id: "a", tipo: "agente", agente_id: "duda" },
        { id: "b", tipo: "agente", agente_id: "ana", tarefa: "Outra coisa." },
      ],
      ligacoes: [],
    });
    const novo = trocarAgentes(fluxo, { duda: "ana" });
    expect(novo.nos.map((n) => (n.tipo === "agente" ? n.agente_id : n.id))).toEqual(["e", "ana", "ana"]);
    expect(trocarAgentes(fluxo, {})).toBe(fluxo);
  });

  it("tarefaDoBloco: instrução específica ou o trabalho de sempre", () => {
    const cargo = catalogo.get("revisor-qualidade")!;
    expect(tarefaDoBloco({ tarefa: "  " }, cargo)).toBe(cargo.tarefa_padrao);
    expect(tarefaDoBloco({ tarefa: "Revise só a ortografia." }, cargo)).toBe("Revise só a ortografia.");
  });
});
