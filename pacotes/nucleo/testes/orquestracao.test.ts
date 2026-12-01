import { describe, expect, it } from "vitest";
import {
  pedeAjuste,
  comecarRodada,
  type ContextoVida,
  distribuir,
  etapasAtuais,
  etapasNaoFeitas,
  fluxoDoModelo,
  lerRoteiro,
  modeloDaEquipe,
  nivelDoRoteiro,
  partesDoNo,
  Planta,
  politicaDe,
  receberEntrada,
  type Roteiro,
  roteiroSimples,
  type Tarefa,
  validarPlanta,
  vidaNova,
} from "../src/index";
import { catalogo } from "./apoio";

/** O pedido do Gabriel (2026-11-28), com um endereço de exemplo. */
const PEDIDO = "Faça um resumo do documento, e envie por e-mail para o endereço: destino@empresa.com.br";
const SEXTA = new Date(2026, 10, 27, 10, 0);

/** A equipe de um modelo: um agente por cargo, com o id do cargo. */
function plantaDo(modelo: ReturnType<typeof modeloDaEquipe>) {
  const fluxo = fluxoDoModelo(modelo, (cargo) => cargo);
  const cargos = [...new Set(modelo.etapas.flatMap((e) => (e.tipo === "agente" ? [e.cargo] : [])))];
  const agentes = cargos.map((c) => ({ id: c, arquetipo: c, nome: catalogo.get(c)!.personagem.nome }));
  return Planta.parse({ versao: 1, nome: modelo.nome, caderno: { empresa: "Papelaria" }, agentes, fluxo });
}

describe("orquestrador unificado: quem faz cada etapa (D38)", () => {
  it("resumo + envio: o Dot resume, o Hex revisa antes de sair, o Dot envia", () => {
    const r = distribuir(roteiroSimples(PEDIDO, [], SEXTA), { catalogo, escolhido: "assistente-geral" });
    expect(r.etapas.map((e) => [e.tipo, e.cargo, e.depende_de])).toEqual([
      ["fazer", "assistente-geral", []],
      ["revisar", "revisor-qualidade", [1]],
      ["enviar_email", "assistente-geral", [2]],
    ]);
    expect(r.etapas[1]).toMatchObject({ automatica: true });
    expect(nivelDoRoteiro(r)).toBe("equipe");
    // De novo no mesmo roteiro: não repete a revisão.
    expect(distribuir(r, { catalogo, escolhido: "assistente-geral" }).etapas).toHaveLength(3);
  });

  it("sem envio, ou com a revisão desligada, fica com quem a pessoa escolheu (individual)", () => {
    const so = distribuir(roteiroSimples("Monte a planilha das contas do mês", [], SEXTA), { catalogo, escolhido: "analista-dados" });
    expect(so.etapas.map((e) => e.cargo)).toEqual(["analista-dados"]);
    expect(nivelDoRoteiro(so)).toBe("individual");
    const semRevisao = distribuir(roteiroSimples(PEDIDO, [], SEXTA), {
      catalogo,
      escolhido: "assistente-geral",
      politica: politicaDe({ politica: { revisao_externa: false } as never }),
    });
    expect(semRevisao.etapas.map((e) => e.cargo)).toEqual(["assistente-geral", "assistente-geral"]);
    expect(nivelDoRoteiro(semRevisao)).toBe("individual");
  });

  it("quem faz não envia e-mail? O envio vai para o Dot", () => {
    const r = distribuir(roteiroSimples("Monte a planilha das contas e envie para a@b.com", [], SEXTA), { catalogo, escolhido: "analista-dados" });
    expect(r.etapas.map((e) => e.cargo)).toEqual(["analista-dados", "revisor-qualidade", "assistente-geral"]);
  });

  it("no automático, a IA diz quem faz e o que roda junto; cargo que não existe fica com o Dot", () => {
    const resposta = JSON.stringify({
      titulo: "Preço do papel",
      etapas: [
        { tipo: "fazer", descricao: "Pesquisar o preço do papel A4", cargo: "Nix", depende_de: [] },
        { tipo: "fazer", descricao: "Levantar o consumo do mês", cargo: "analista-dados", depende_de: [] },
        { tipo: "fazer", descricao: "Recomendar a compra", cargo: "astronauta", depende_de: [1, 2, 7] },
        { tipo: "enviar_email", descricao: "Enviar a recomendação", cargo: "assistente-geral", depende_de: [3] },
      ],
      quando: { tipo: "agora" },
      duvidas: [],
    });
    const lido = lerRoteiro(resposta, "Compare o preço do papel A4 com o consumo e mande a recomendação para compras@papelaria.com", [], SEXTA, catalogo);
    expect(lido.etapas.map((e) => e.cargo)).toEqual(["pesquisador", "analista-dados", undefined, "assistente-geral"]);
    const r = distribuir(lido, { catalogo });
    expect(r.etapas.map((e) => [e.cargo, e.depende_de])).toEqual([
      ["pesquisador", []],
      ["analista-dados", []],
      ["assistente-geral", [1, 2]],
      // D53: a revisão recebe todo o trabalho, não só a última etapa antes do envio.
      ["revisor-qualidade", [1, 2, 3]],
      ["assistente-geral", [4]],
    ]);
  });

  it("D53: conteúdo → PDF → envio: o Hex recebe o conteúdo também, e o resultado é a versão revisada", () => {
    const roteiro = distribuir(
      {
        titulo: "Posts de Natal",
        etapas: [
          { tipo: "fazer", descricao: "Criar 5 referências de posts com copy", cargo: "criador-conteudo", para: [], anexar: [] },
          { tipo: "fazer", descricao: "Montar o PDF", cargo: "criador-conteudo", para: [], anexar: [], depende_de: [1] },
          { tipo: "enviar_email", descricao: "Enviar o PDF", para: ["gabriel@empresa.com.br"], anexar: [], depende_de: [2] },
        ],
        quando: { tipo: "agora", descricao: "" },
        duvidas: [],
        origem: "ia",
      },
      { catalogo },
    );
    expect(roteiro.etapas.map((e) => [e.tipo, e.cargo, e.depende_de])).toEqual([
      ["fazer", "criador-conteudo", []],
      ["fazer", "criador-conteudo", [1]],
      ["revisar", "revisor-qualidade", [1, 2]],
      ["enviar_email", "assistente-geral", [3]],
    ]);
    const modelo = modeloDaEquipe(roteiro, "Crie os posts e envie o PDF para gabriel@empresa.com.br");
    const no = (id: string) => modelo.etapas.find((e) => e.id === id) as { de?: string[] };
    expect(no("r3").de).toEqual(["pedido", "r1", "r2"]);
    expect(no("resultado").de).toEqual(["r3"]);
    expect(pedeAjuste("PRECISA DE AJUSTE: o total não confere")).toBe(true);
    expect(pedeAjuste("**PRECISA DE AJUSTE:** falta o endereço")).toBe(true);
    expect(pedeAjuste("Versão final do texto")).toBe(false);
  });
});

describe("o roteiro da equipe vira o fluxo (D38)", () => {
  const roteiro: Roteiro = distribuir(
    lerRoteiro(
      JSON.stringify({
        titulo: "Preço do papel",
        etapas: [
          { tipo: "fazer", descricao: "Pesquisar o preço do papel A4", cargo: "pesquisador", depende_de: [] },
          { tipo: "fazer", descricao: "Levantar o consumo do mês", cargo: "analista-dados", depende_de: [] },
          { tipo: "enviar_email", descricao: "Enviar os dois por e-mail", cargo: "assistente-geral", depende_de: [1, 2] },
        ],
        quando: { tipo: "agora" },
      }),
      "Pesquise o preço do papel A4, levante o consumo e envie para compras@papelaria.com",
      [],
      SEXTA,
      catalogo,
    ),
    { catalogo },
  );

  it("cada etapa é um bloco do cargo dela, ligado ao que usa; o resultado é o revisado, o envio à parte", () => {
    const modelo = modeloDaEquipe(roteiro, "Pesquise o preço do papel A4, levante o consumo e envie para compras@papelaria.com");
    const planta = plantaDo(modelo);
    expect(validarPlanta(planta, catalogo).ok).toBe(true);
    expect(modelo.etapas.map((e) => e.id)).toEqual(["pedido", "r1", "r2", "r3", "r4", "resultado", "envio"]);
    expect(modelo.etapas.find((e) => e.id === "r3")).toMatchObject({ cargo: "revisor-qualidade", de: ["pedido", "r1", "r2"] });
    expect(modelo.etapas.find((e) => e.id === "resultado")).toMatchObject({ de: ["r3"] });
    expect(modelo.etapas.find((e) => e.id === "envio")).toMatchObject({ de: ["r4"] });
    const envio = modelo.etapas.find((e) => e.id === "r4");
    expect(envio?.tipo === "agente" && envio.tarefa).toContain("Para: compras@papelaria.com.");
  });

  it("rodando: pesquisa e consumo juntos; cada bloco faz só a sua parte do roteiro", () => {
    const pedido = "Pesquise o preço do papel A4, levante o consumo e envie para compras@papelaria.com";
    const modelo = modeloDaEquipe(roteiro, pedido);
    const planta = plantaDo(modelo);
    const tarefa: Tarefa = { id: "t", nome: modelo.nome, descricao: "", agendamento: { tipo: "manual" }, fuso: "America/Sao_Paulo", ativa: true, criada_em: SEXTA.toISOString(), fluxo: planta.fluxo };
    const caderno = { ...planta.caderno, motor_padrao: { provedor: "groq" as const, modelo: "m" } };
    let n = 0;
    const ctx: ContextoVida = { agora: SEXTA, novoId: () => `id-${++n}`, catalogo, tarefa, caderno, agentes: planta.agentes, paralelo: true };
    const vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, pedido, [], roteiro);
    const atuais = etapasAtuais(vida, catalogo);
    expect(atuais.map((e) => e.no_id)).toEqual(["r1", "r2"]);
    const texto = atuais[0]!.pedido.texto;
    expect(texto).toContain("a sua é a 1. Faça só a sua parte");
    expect(texto).toContain("1. Pesquisar o preço do papel A4 ← a sua parte");
    expect(texto).toMatch(/4\. Enviar os dois por e-mail Para: compras@papelaria\.com\. \(com Dot \(Assistente Geral\)\)/);
    expect(partesDoNo(roteiro, "r4")).toEqual([4]);
    // O envio que não aconteceu só conta para o bloco do envio.
    expect(etapasNaoFeitas(roteiro, [], partesDoNo(roteiro, "r1"))).toEqual([]);
    expect(etapasNaoFeitas(roteiro, [], partesDoNo(roteiro, "r4")).map((f) => f.numero)).toEqual([4]);
  });

  it("agendado: sem entrada; o pedido vai na instrução das primeiras etapas", () => {
    const agendado = { ...roteiro, quando: { tipo: "agendado" as const, descricao: "Toda segunda às 09:00", agendamento: { tipo: "semanal" as const, dias: ["seg" as const], hora: "09:00" } } };
    const modelo = modeloDaEquipe(agendado, "Toda segunda às 9h, pesquise o preço do papel A4", { agendado: true });
    expect(modelo.agendamento).toEqual({ tipo: "semanal", dias: ["seg"], hora: "09:00" });
    expect(modelo.etapas.some((e) => e.tipo === "entrada")).toBe(false);
    expect(modelo.etapas.find((e) => e.id === "r1")).toMatchObject({ de: [], tarefa: expect.stringContaining("Pedido: Toda segunda às 9h") });
    expect(validarPlanta(plantaDo(modelo), catalogo).ok).toBe(true);
  });
});
