/**
 * Etapa 22: a revisão que se resolve sem a pessoa levar recado. O caso real (2026-12-06): o Glitch
 * escreveu as copys com modelos de relógio sem fonte, o Hex barrou e o envio morreu num texto
 * pedindo para a pessoa avisar. Agora o hub devolve o trabalho sozinho e, se ainda faltar, a
 * pessoa decide com um clique.
 */
import { describe, expect, it } from "vitest";
import {
  aprovacoesPendentes,
  comecarRodada,
  type ContextoVida,
  decidirAprovacao,
  distribuir,
  entregarEtapa,
  etapasAtuais,
  fluxoDoModelo,
  instrucoesDoRoteiro,
  lerRoteiro,
  modeloDaEquipe,
  NAO_SEGUIU,
  notasDaRevisao,
  Planta,
  receberEntrada,
  type Tarefa,
  type Vida,
  versaoPossivel,
  vidaNova,
} from "../src/index";
import { catalogo } from "./apoio";

const SEXTA = new Date(2026, 11, 4, 10, 0);
const PEDIDO = "Quero 5 copys de e-mail marketing de relógios com uma seleção de modelos. Envie para gabriel@empresa.com.br";

const roteiro = distribuir(
  lerRoteiro(
    JSON.stringify({
      titulo: "Copys de e-mail",
      etapas: [
        { tipo: "fazer", descricao: "Escrever as 5 copys com os modelos", cargo: "criador-conteudo", depende_de: [] },
        { tipo: "enviar_email", descricao: "Enviar as copys por e-mail", cargo: "assistente-geral", depende_de: [1] },
      ],
      quando: { tipo: "agora" },
    }),
    PEDIDO,
    [],
    SEXTA,
    catalogo,
  ),
  { catalogo },
);

const NOTAS_DO_HEX = [
  "PRECISA DE AJUSTE:",
  "- Modelos sem fonte: nenhum confirma nomes nem disponibilidade.",
  "- Só a pessoa: links de compra e preços.",
  "",
  "VERSÃO QUE PODE SAIR:",
  "As 5 copys, sem a seleção de modelos.",
].join("\n");

function montar(politica: Record<string, unknown> = {}) {
  const modelo = modeloDaEquipe(roteiro, PEDIDO);
  const fluxo = fluxoDoModelo(modelo, (cargo) => cargo);
  const cargos = [...new Set(modelo.etapas.flatMap((e) => (e.tipo === "agente" ? [e.cargo] : [])))];
  const agentes = cargos.map((c) => ({ id: c, arquetipo: c, nome: catalogo.get(c)!.personagem.nome }));
  const planta = Planta.parse({ versao: 1, nome: modelo.nome, caderno: { empresa: "Seculus" }, agentes, fluxo });
  const tarefa: Tarefa = {
    id: "t",
    nome: modelo.nome,
    descricao: "",
    agendamento: { tipo: "manual" },
    fuso: "America/Sao_Paulo",
    ativa: true,
    criada_em: SEXTA.toISOString(),
    fluxo: planta.fluxo,
  };
  let n = 0;
  const ctx: ContextoVida = {
    agora: SEXTA,
    novoId: () => `id-${++n}`,
    catalogo,
    tarefa,
    caderno: { ...planta.caderno, politica } as never,
    agentes: planta.agentes,
  };
  const vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, PEDIDO, [], roteiro);
  return { ctx, vida };
}

const atual = (vida: Vida) => etapasAtuais(vida, catalogo).map((e) => e.no_id);

describe("Etapa 22: a revisão devolve o trabalho sozinha", () => {
  it("o roteiro é: Glitch escreve (r1), Hex revisa (r2), Dot envia (r3)", () => {
    expect(roteiro.etapas.map((e) => [e.tipo, e.cargo])).toEqual([
      ["fazer", "criador-conteudo"],
      ["revisar", "revisor-qualidade"],
      ["enviar_email", "assistente-geral"],
    ]);
  });

  it("separa as notas da revisão da versão que pode sair", () => {
    expect(notasDaRevisao(NOTAS_DO_HEX)).toBe("- Modelos sem fonte: nenhum confirma nomes nem disponibilidade.\n- Só a pessoa: links de compra e preços.");
    expect(versaoPossivel(NOTAS_DO_HEX)).toBe("As 5 copys, sem a seleção de modelos.");
    expect(versaoPossivel("**VERSÃO QUE PODE SAIR:**\n\nTexto")).toBe("Texto");
    expect(versaoPossivel("PRECISA DE AJUSTE: falta tudo")).toBeUndefined();
    expect(notasDaRevisao("**PRECISA DE AJUSTE:** falta o endereço")).toBe("falta o endereço");
  });

  it("pediu ajuste: volta para o Glitch com as notas e a dica de pedir pesquisa, sem a pessoa copiar nada", () => {
    let { ctx, vida } = montar();
    expect(atual(vida)).toEqual(["r1"]);
    vida = entregarEtapa(vida, ctx, "Copys v1 com Weekender Snoopy");
    expect(atual(vida)).toEqual(["r2"]);
    vida = entregarEtapa(vida, ctx, NOTAS_DO_HEX);

    // O Glitch está trabalhando de novo, com o que a revisão apontou.
    const [refazer] = etapasAtuais(vida, catalogo);
    expect(refazer?.no_id).toBe("r1");
    expect(refazer?.tentativa).toBe(2);
    expect(refazer?.pedido.texto).toContain("## Ajustes pedidos");
    expect(refazer?.pedido.texto).toContain("Copys v1 com Weekender Snoopy");
    expect(refazer?.pedido.texto).toContain("Hex (Revisor de Qualidade), na revisão, não liberou o trabalho");
    expect(refazer?.pedido.texto).toContain("Modelos sem fonte");
    // O Glitch não pesquisa na web: o hub lembra de pedir a quem pesquisa.
    expect(refazer?.pedido.texto).toContain("capacidade pesquisa.web");
    expect(refazer?.pedido.texto).toContain("Não invente.");

    const devolucao = vida.eventos.findLast((e) => e.tipo === "ajuste");
    expect(devolucao).toMatchObject({ autor: "revisor-qualidade", no_id: "r2", texto: "Devolvi para Glitch (Criador de Conteúdo) ajustar (volta 1 de 2)." });
    expect(devolucao?.dados).toMatchObject({ volta: 1, limite: 2 });
    expect(vida.rodadas.at(-1)?.estado).toBe("em_andamento");
    expect(aprovacoesPendentes(vida)).toEqual([]);
  });

  it("acabaram as voltas: a revisão espera a pessoa decidir, sem rodar o envio", () => {
    let { ctx, vida } = montar();
    for (const v of [1, 2, 3]) {
      vida = entregarEtapa(vida, ctx, `Copys v${v}`);
      vida = entregarEtapa(vida, ctx, NOTAS_DO_HEX);
    }
    expect(vida.eventos.filter((e) => e.tipo === "ajuste" && e.autor === "revisor-qualidade")).toHaveLength(2);
    expect(atual(vida)).toEqual([]);
    expect(aprovacoesPendentes(vida)).toEqual(["r2"]);
    expect(vida.rodadas.at(-1)?.estado).toBe("aguardando_voce");
    const pedido = vida.eventos.findLast((e) => e.tipo === "aprovacao_pedida");
    expect(pedido?.no_id).toBe("r2");
    expect(pedido?.dados).toMatchObject({ revisao: true, voltas: 2, envia: true, versao: "As 5 copys, sem a seleção de modelos." });
    expect(String(pedido?.dados?.conteudo)).toContain("Só a pessoa: links de compra");
  });

  it("enviar a versão possível: o envio recebe a versão que o Hex deixou", () => {
    let { ctx, vida } = montar({ voltas_revisao: 0 });
    vida = entregarEtapa(vida, ctx, "Copys v1");
    vida = entregarEtapa(vida, ctx, NOTAS_DO_HEX);
    expect(aprovacoesPendentes(vida)).toEqual(["r2"]);
    vida = decidirAprovacao(vida, ctx, "r2", "aprovar");
    const [envio] = etapasAtuais(vida, catalogo);
    expect(envio?.no_id).toBe("r3");
    expect(envio?.pedido.texto).toContain("As 5 copys, sem a seleção de modelos.");
    expect(envio?.pedido.texto).not.toContain("Modelos sem fonte");
    expect(vida.eventos.findLast((e) => e.tipo === "aprovado")?.texto).toBe("Seguir com a versão que pode sair.");
  });

  it("responder o que falta: a resposta vai direto ao Glitch, e o Hex confere de novo", () => {
    let { ctx, vida } = montar({ voltas_revisao: 0 });
    vida = entregarEtapa(vida, ctx, "Copys v1");
    vida = entregarEtapa(vida, ctx, NOTAS_DO_HEX);
    vida = decidirAprovacao(vida, ctx, "r2", "ajustar", "Tire a seleção de modelos; use o link loja.exemplo/peanuts.");
    const [refazer] = etapasAtuais(vida, catalogo);
    expect(refazer?.no_id).toBe("r1");
    expect(refazer?.pedido.texto).toContain("A pessoa respondeu: Tire a seleção de modelos; use o link loja.exemplo/peanuts.");
    expect(refazer?.pedido.texto).toContain("Modelos sem fonte");
    expect(vida.eventos.findLast((e) => e.tipo === "ajuste")).toMatchObject({ autor: "voce", dados: { devolvido_para: ["Glitch (Criador de Conteúdo)"] } });
    // Desta vez o Hex libera: segue para o envio.
    vida = entregarEtapa(vida, ctx, "Copys v2 com o link");
    vida = entregarEtapa(vida, ctx, "Copys v2 com o link, revisadas");
    expect(atual(vida)).toEqual(["r3"]);
  });

  it("não enviar: a execução termina, o resultado fica com o material e o envio diz que não saiu", () => {
    let { ctx, vida } = montar({ voltas_revisao: 0 });
    vida = entregarEtapa(vida, ctx, "Copys v1");
    vida = entregarEtapa(vida, ctx, NOTAS_DO_HEX);
    vida = decidirAprovacao(vida, ctx, "r2", "encerrar");
    expect(vida.execucao).toBeUndefined();
    expect(vida.rodadas.at(-1)?.estado).toBe("concluida");
    const saidas = vida.eventos.findLast((e) => e.tipo === "concluida")?.dados?.saidas as { no_id: string; conteudo: string }[];
    expect(saidas.find((s) => s.no_id === "resultado")?.conteudo).toBe("As 5 copys, sem a seleção de modelos.");
    expect(saidas.find((s) => s.no_id === "envio")?.conteudo).toBe(NAO_SEGUIU);
  });

  it("revisão que libera não muda nada; parar sem enviar fora da revisão é recusado", () => {
    let { ctx, vida } = montar();
    vida = entregarEtapa(vida, ctx, "Copys v1");
    vida = entregarEtapa(vida, ctx, "Copys v1 revisadas");
    expect(atual(vida)).toEqual(["r3"]);
    expect(vida.eventos.some((e) => e.tipo === "ajuste")).toBe(false);
    expect(() => decidirAprovacao(vida, ctx, "r3", "encerrar")).toThrow(/só vale para a revisão/);
  });
});

describe("Etapa 22: o roteiro põe a pesquisa antes quando faltam fatos", () => {
  it("diz quem pesquisa na web e pede a etapa de pesquisa", () => {
    const texto = instrucoesDoRoteiro([], SEXTA, catalogo);
    expect(texto).toMatch(/- pesquisador \([^)]*\): .*Pesquisa na web\./);
    expect(texto).not.toMatch(/- criador-conteudo \([^)]*\): .*Pesquisa na web\./);
    expect(texto).toContain("comece com uma etapa de pesquisa");
  });
});
