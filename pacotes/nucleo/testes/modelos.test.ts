import { describe, expect, it } from "vitest";
import {
  Caderno,
  Espaco,
  fluxoDoModelo,
  MODELO_EM_BRANCO,
  MODELOS,
  modeloDaReceita,
  plantaDaTarefa,
  receitasDoModelo,
  Tarefa,
  validarPlanta,
} from "../src/index";
import { catalogo, papelaria } from "./apoio";

/** O caderno com as perguntas de todas as receitas respondidas. */
function cadernoCompleto(): Caderno {
  const respostas = Object.fromEntries(
    [...catalogo.values()].map((r) => [r.id, Object.fromEntries(r.perguntas.map((p) => [p.id, "resposta de teste"]))]),
  );
  return Caderno.parse({ ...papelaria.caderno, respostas });
}

describe("modelos prontos", () => {
  it("toda receita do catálogo tem um modelo", () => {
    for (const receita of catalogo.keys()) expect(modeloDaReceita(receita), receita).toBeDefined();
  });

  it("ids únicos e receitas que existem no catálogo", () => {
    expect(new Set(MODELOS.map((m) => m.id)).size).toBe(MODELOS.length);
    for (const m of MODELOS) for (const c of receitasDoModelo(m)) expect(catalogo.has(c), `${m.id}: ${c}`).toBe(true);
  });

  it.each(MODELOS.map((m) => [m.id, m] as const))("%s vira uma planta válida, sem avisos", (_, modelo) => {
    const tarefa = Tarefa.parse({ id: "t", nome: modelo.nome, agendamento: modelo.agendamento, criada_em: "agora", fluxo: fluxoDoModelo(modelo) });
    const planta = plantaDaTarefa({ caderno: cadernoCompleto() }, tarefa);
    expect(validarPlanta(planta, catalogo).problemas).toEqual([]);
  });

  it("o modelo em branco liga a entrada à saída só depois que alguém põe uma parte", () => {
    const fluxo = fluxoDoModelo(MODELO_EM_BRANCO);
    expect(fluxo.nos.map((n) => n.tipo)).toEqual(["entrada", "saida"]);
    expect(fluxo.ligacoes).toEqual([]);
  });

  it("posts da semana usa duas receitas, na ordem em que aparecem", () => {
    expect(receitasDoModelo(modeloDaReceita("criador-conteudo")!)).toEqual(["criador-conteudo", "revisor-qualidade"]);
  });
});

describe("espaço de trabalho", () => {
  it("a planta de uma tarefa leva o caderno e o fluxo dela, sem agentes (D82)", () => {
    const modelo = modeloDaReceita("analista-dados")!;
    const tarefa = Tarefa.parse({ id: "fin", nome: "Financeiro", criada_em: "agora", fluxo: fluxoDoModelo(modelo) });
    const espaco = Espaco.parse({ versao: 3, caderno: papelaria.caderno, tarefas: [tarefa] });
    const planta = plantaDaTarefa(espaco, tarefa);
    expect(Object.keys(planta).sort()).toEqual(["caderno", "fluxo", "nome", "versao"]);
    expect(planta.fluxo.nos.filter((n) => n.tipo === "parte").map((n) => n.tipo === "parte" && n.receita)).toEqual(["analista-dados"]);
  });

  it("tarefa nova é manual, ativa e no fuso de São Paulo por padrão", () => {
    const t = Tarefa.parse({ id: "x", nome: "X", criada_em: "agora", fluxo: { nos: [], ligacoes: [] } });
    expect([t.agendamento, t.ativa, t.fuso]).toEqual([{ tipo: "manual" }, true, "America/Sao_Paulo"]);
  });
});
