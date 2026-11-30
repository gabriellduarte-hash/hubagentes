import { describe, expect, it } from "vitest";
import {
  Agente,
  cargosDoModelo,
  Espaco,
  fluxoDoModelo,
  MODELO_EM_BRANCO,
  MODELOS,
  modeloDoCargo,
  plantaDaTarefa,
  Tarefa,
  validarPlanta,
} from "../src/index";
import { catalogo, papelaria } from "./apoio";

/** Equipe com um agente por cargo, com as obrigatórias respondidas. */
function equipeCompleta() {
  return [...catalogo.values()].map((cargo) =>
    Agente.parse({
      id: `ag-${cargo.id}`,
      arquetipo: cargo.id,
      nome: cargo.nome,
      respostas: Object.fromEntries(cargo.perguntas.map((p) => [p.id, "resposta de teste"])),
    }),
  );
}

describe("modelos prontos", () => {
  it("todo cargo do catálogo tem um modelo", () => {
    for (const cargo of catalogo.keys()) expect(modeloDoCargo(cargo), cargo).toBeDefined();
  });

  it("ids únicos e cargos que existem no catálogo", () => {
    expect(new Set(MODELOS.map((m) => m.id)).size).toBe(MODELOS.length);
    for (const m of MODELOS) for (const c of cargosDoModelo(m)) expect(catalogo.has(c), `${m.id}: ${c}`).toBe(true);
  });

  it.each(MODELOS.map((m) => [m.id, m] as const))("%s vira uma planta válida, sem avisos", (_, modelo) => {
    const agentes = equipeCompleta();
    const fluxo = fluxoDoModelo(modelo, (cargo) => `ag-${cargo}`);
    const tarefa = Tarefa.parse({ id: "t", nome: modelo.nome, agendamento: modelo.agendamento, criada_em: "agora", fluxo });
    const planta = plantaDaTarefa({ caderno: papelaria.caderno, agentes }, tarefa);
    expect(validarPlanta(planta, catalogo).problemas).toEqual([]);
  });

  it("o modelo em branco liga a entrada à saída só depois que alguém põe um agente", () => {
    const fluxo = fluxoDoModelo(MODELO_EM_BRANCO, () => "ninguem");
    expect(fluxo.nos.map((n) => n.tipo)).toEqual(["entrada", "saida"]);
    expect(fluxo.ligacoes).toEqual([]);
  });

  it("posts da semana usa dois cargos, na ordem em que aparecem", () => {
    expect(cargosDoModelo(modeloDoCargo("criador-conteudo")!)).toEqual(["criador-conteudo", "revisor-qualidade"]);
  });
});

describe("espaço de trabalho", () => {
  it("a planta de uma tarefa leva só os agentes que ela usa", () => {
    const agentes = equipeCompleta();
    const modelo = modeloDoCargo("analista-dados")!;
    const tarefa = Tarefa.parse({
      id: "fin",
      nome: "Financeiro",
      criada_em: "agora",
      fluxo: fluxoDoModelo(modelo, (c) => `ag-${c}`),
    });
    const espaco = Espaco.parse({ versao: 2, caderno: papelaria.caderno, agentes, tarefas: [tarefa] });
    expect(plantaDaTarefa(espaco, tarefa).agentes.map((a) => a.id)).toEqual(["ag-analista-dados"]);
  });

  it("tarefa nova é manual, ativa e no fuso de São Paulo por padrão", () => {
    const t = Tarefa.parse({ id: "x", nome: "X", criada_em: "agora", fluxo: { nos: [], ligacoes: [] } });
    expect([t.agendamento, t.ativa, t.fuso]).toEqual([{ tipo: "manual" }, true, "America/Sao_Paulo"]);
  });
});
