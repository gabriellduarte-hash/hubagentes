/**
 * Etapa 48: a conversa completa. O contexto de um projeto para a conversa, os recados que a IA
 * conectada por MCP ainda não recebeu e os arquivos guardados com a pergunta.
 */
import { describe, expect, it } from "vitest";
import {
  arquivosDaPergunta,
  Caderno,
  comecarRodada,
  type ContextoVida,
  contextoDoProjeto,
  entregarEtapa,
  type Evento,
  mensagemDoEvento,
  recadosNovosNaEtapa,
  receberEntrada,
  registrarRecado,
  registrarRecadoEntregue,
  type Tarefa,
  TEXTO_DOS_ARQUIVOS_DA_PERGUNTA,
  vidaNova,
} from "../src/index";
import { catalogo } from "./apoio";

const TAREFA: Tarefa = {
  id: "t",
  nome: "Textos",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: "2026-12-18T10:00:00.000Z",
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "escrever", tipo: "parte", receita: "criador-conteudo", titulo: "Escrever o post", instrucoes: "Escreva o que for pedido." },
      { id: "revisar", tipo: "parte", receita: "revisor-qualidade", titulo: "Revisar", instrucoes: "Revise." },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "escrever" },
      { de: "escrever", para: "revisar" },
      { de: "revisar", para: "resultado" },
    ],
  },
};

const ctx = (): ContextoVida => {
  let n = 0;
  return { agora: new Date("2026-12-18T10:00:00Z"), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: Caderno.parse({}) };
};

describe("Etapa 48: o contexto do projeto na conversa", () => {
  it("a visão geral e o estado sem o título repetido, as decisões, as tarefas, as pendências e as entregas", () => {
    const texto = contextoDoProjeto({
      nome: "Loja",
      pasta: "~/loja",
      documentos: [
        { caminho: "PROJETO.md", conteudo: "---\ntipo: projeto\n---\n\n# Visão geral\n\nUma papelaria de bairro.\n" },
        { caminho: "ESTADO_ATUAL.md", conteudo: "---\ntipo: estado\n---\n\n# Estado atual\n\nO catálogo está pela metade.\n" },
        { caminho: "CONVENCOES.md", conteudo: "---\ntipo: convencoes\n---\n\n# Convenções\n\n*Escreva aqui os combinados.*\n" },
        { caminho: "decisoes/2026-12-01-pix.md", conteudo: "---\nsituacao: proposta\n---\n\n# Aceitar Pix\n" },
      ],
      andamento: {
        percentual: 50,
        tarefas: [
          { id: "a", nome: "Catálogo", situacao: "feita", peso: 1, feita_em: "2026-12-10T10:00:00.000Z" },
          { id: "b", nome: "Vitrine", situacao: "na_fila", peso: 1 },
        ],
        pendencias: [{ tarefa_id: "a", tarefa: "Catálogo", texto: "Fotografar a vitrine", em: "2026-12-10T10:00:00.000Z" }],
      },
      entregas: [{ tarefa: "Catálogo", texto: "42 produtos revisados.", em: "2026-12-10T10:05:00.000Z" }],
    });
    expect(texto).toContain("Projeto: Loja (pasta ~/loja)");
    expect(texto).toContain("### Visão geral\n\nUma papelaria de bairro.");
    expect(texto).toContain("### Estado atual\n\nO catálogo está pela metade.");
    expect(texto).not.toMatch(/^# /m);
    // As convenções só com o modelo não entram.
    expect(texto).not.toContain("Convenções");
    expect(texto).toContain("### Decisões já tomadas\n\n- Aceitar Pix (proposta)");
    expect(texto).toContain("### As tarefas do projeto (50% feito)\n\n- Catálogo: feita (2026-12-10)\n- Vitrine: ainda não rodou");
    expect(texto).toContain("### Pendências\n\n- Catálogo: Fotografar a vitrine");
    expect(texto).toContain("**Catálogo** (2026-12-10):\n42 produtos revisados.");
  });

  it("um projeto novo, sem nada escrito: o nome e a lista vazia", () => {
    expect(contextoDoProjeto({ nome: "Novo", pasta: "~/novo", documentos: [] })).toBe("Projeto: Novo (pasta ~/novo)\n\n### As tarefas do projeto\n\n(nenhuma ainda)");
  });
});

describe("Etapa 48: os recados que a IA conectada por MCP ainda não recebeu", () => {
  it("contam a partir do começo da etapa (ou da última vez que a IA recebeu)", () => {
    const c = ctx();
    let vida = receberEntrada(comecarRodada(vidaNova(), c), c, "Um post sobre o relógio Azul.");
    expect(recadosNovosNaEtapa(vida, "escrever")).toEqual([]);
    vida = registrarRecado(vida, c, "Mais curto", "escrever");
    vida = registrarRecado(vida, c, "Sem emojis", "escrever");
    expect(recadosNovosNaEtapa(vida, "escrever")).toEqual(["Mais curto", "Sem emojis"]);

    vida = registrarRecadoEntregue(vida, c, "escrever", 2);
    expect(vida.eventos.at(-1)).toMatchObject({ tipo: "nota", autor: "sistema", no_id: "escrever", texto: "A IA recebeu os seus 2 recados e refaz a entrega com eles." });
    expect(recadosNovosNaEtapa(vida, "escrever")).toEqual([]);
    vida = registrarRecado(vida, c, "E com o preço", "escrever");
    expect(recadosNovosNaEtapa(vida, "escrever")).toEqual(["E com o preço"]);

    // A etapa seguinte começa já com os recados no texto dela: nenhum é novo para ela.
    vida = entregarEtapa(vida, c, "O post.");
    expect(recadosNovosNaEtapa(vida, "revisar")).toEqual([]);
  });
});

describe("Etapa 48: os arquivos guardados com a pergunta", () => {
  const original = { id: "a".repeat(64), tamanho: 120 };

  it("só os válidos, e o texto dentro do limite (o que passa é cortado, com aviso)", () => {
    const grande = "x".repeat(TEXTO_DOS_ARQUIVOS_DA_PERGUNTA - 10);
    const arquivos = arquivosDaPergunta([
      { nome: "vendas.csv", texto: grande, original },
      { nome: "notas.txt", texto: "0123456789abcdef" },
      { nome: "sem-texto" },
      { nome: "x.csv", texto: "a", original: { id: "nao-e-sha", tamanho: 1 } },
      "lixo",
    ]);
    expect(arquivos.map((a) => a.nome)).toEqual(["vendas.csv", "notas.txt"]);
    expect(arquivos[0]).toEqual({ nome: "vendas.csv", texto: grande, original });
    expect(arquivos[1]!.texto).toBe("0123456789");
    expect(arquivos[1]!.aviso).toContain("os primeiros 10 caracteres");
    expect(arquivosDaPergunta(undefined)).toEqual([]);
  });

  it("voltam da pergunta guardada na tarefa", () => {
    const e: Evento = {
      id: "p1",
      em: "2026-12-18T10:00:00.000Z",
      tipo: "pergunta",
      autor: "voce",
      texto: "O que tem nesta planilha?",
      dados: { anexos: ["vendas.csv"], arquivos: [{ nome: "vendas.csv", texto: "dia;total", original }] },
    };
    expect(mensagemDoEvento(e)).toMatchObject({ anexos: ["vendas.csv"], arquivos: [{ nome: "vendas.csv", texto: "dia;total", original }] });
  });
});
