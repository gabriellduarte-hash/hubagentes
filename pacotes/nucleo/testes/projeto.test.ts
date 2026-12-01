import { describe, expect, it } from "vitest";
import {
  ATUALIZAR_PROJETO,
  arquivoDaDecisao,
  comPropriedades,
  documentoOficial,
  lerPropriedades,
  lesma,
  modelosDoProjeto,
  montarDocumento,
  notaDoProjeto,
  semModelo,
  Tarefa,
} from "../src/index";

const DIA = new Date("2026-12-01T15:00:00Z");

describe("propriedades do topo", () => {
  it("escreve e lê de volta, com aspas só quando o YAML precisa", () => {
    const md = comPropriedades("# Oi\n\ntexto", { tipo: "projeto", projeto: "Loja: site novo", situacao: "ativo", atualizado_em: "2026-12-01", vazio: "" });
    expect(md).toContain('projeto: "Loja: site novo"');
    expect(md).toContain("atualizado_em: 2026-12-01");
    expect(md).toContain('vazio: ""');
    const { propriedades, corpo } = lerPropriedades(md);
    expect(propriedades).toEqual({ tipo: "projeto", projeto: "Loja: site novo", situacao: "ativo", atualizado_em: "2026-12-01", vazio: "" });
    expect(corpo).toBe("# Oi\n\ntexto\n");
  });

  it("aceita arquivo sem topo, com BOM, com CRLF e com aspas simples", () => {
    expect(lerPropriedades("# Só corpo")).toEqual({ propriedades: {}, corpo: "# Só corpo" });
    const crlf = "﻿---\r\ntipo: estado\r\nnome: 'D''Ávila'\r\n---\r\n\r\n# Estado\r\n";
    const lido = lerPropriedades(crlf);
    expect(lido.propriedades).toEqual({ tipo: "estado", nome: "D'Ávila" });
    expect(lido.corpo.startsWith("# Estado")).toBe(true);
  });
});

describe("modelos e caminhos", () => {
  it("o projeto novo tem PROJETO, ESTADO_ATUAL e CONVENCOES com propriedades", () => {
    const arquivos = modelosDoProjeto("Loja", DIA);
    expect(arquivos.map((a) => a.caminho)).toEqual(["PROJETO.md", "ESTADO_ATUAL.md", "CONVENCOES.md"]);
    for (const a of arquivos) {
      const { propriedades } = lerPropriedades(a.conteudo);
      expect(propriedades.projeto).toBe("Loja");
      expect(propriedades.atualizado_em).toBe("2026-12-01");
    }
    expect(lerPropriedades(arquivos[0]!.conteudo).propriedades.tipo).toBe("projeto");
  });

  it("a decisão ganha data e nome sem acento, e não repete", () => {
    expect(lesma("Usar Postgres no lugar do SQLite?")).toBe("usar-postgres-no-lugar-do-sqlite");
    expect(lesma("!!!")).toBe("decisao");
    const primeiro = arquivoDaDecisao("Formato das notas", DIA, []);
    expect(primeiro).toBe("decisoes/2026-12-01-formato-das-notas.md");
    expect(arquivoDaDecisao("Formato das notas", DIA, [primeiro])).toBe("decisoes/2026-12-01-formato-das-notas-2.md");
  });

  it("PROJETO, CONVENCOES e decisões são oficiais; o estado não", () => {
    expect(documentoOficial("PROJETO.md")).toBe(true);
    expect(documentoOficial("CONVENCOES.md")).toBe(true);
    expect(documentoOficial("decisoes/2026-12-01-x.md")).toBe(true);
    expect(documentoOficial("decisoes\\2026-12-01-x.md")).toBe(true);
    expect(documentoOficial("ESTADO_ATUAL.md")).toBe(false);
  });
});

describe("montar um documento", () => {
  it("mantém as propriedades de antes, troca a data e tira o topo que o agente mandou", () => {
    const antes = comPropriedades("# Velho", { tipo: "projeto", projeto: "Loja", situacao: "pausado", dono: "Ana", atualizado_em: "2026-11-01" });
    const novo = montarDocumento("projeto", "Loja", "---\ntipo: outro\n---\n# Novo\n\nObjetivo novo.", DIA, antes);
    const { propriedades, corpo } = lerPropriedades(novo);
    expect(propriedades).toEqual({ tipo: "projeto", projeto: "Loja", situacao: "pausado", dono: "Ana", atualizado_em: "2026-12-01" });
    expect(corpo).toBe("# Novo\n\nObjetivo novo.\n");
  });

  it("a decisão ganha o título como cabeçalho e a situação aceita", () => {
    const md = montarDocumento("decisao", "Loja", "Vamos usar Postgres porque…", DIA, undefined, "Banco de dados");
    const { propriedades, corpo } = lerPropriedades(md);
    expect(propriedades).toMatchObject({ tipo: "decisao", projeto: "Loja", situacao: "aceita", data: "2026-12-01" });
    expect(corpo.startsWith("# Banco de dados\n\nVamos usar Postgres")).toBe(true);
  });
});

describe("a nota do projeto para os agentes", () => {
  it("um modelo ainda não preenchido conta como vazio", () => {
    const projeto = lerPropriedades(modelosDoProjeto("Loja", DIA)[0]!.conteudo).corpo;
    expect(semModelo(projeto)).toContain("Começando.");
    expect(semModelo("# Estado atual\n\n## Em andamento\n\n## Bloqueios")).toBe("");
  });

  it("traz visão geral, estado, convenções e decisões, e explica a ferramenta", () => {
    const documentos = [
      ...modelosDoProjeto("Loja", DIA),
      { caminho: "ESTADO_ATUAL.md", conteudo: comPropriedades("# Estado\n\n## Em andamento\n\n- Página de produto", { tipo: "estado" }) },
      { caminho: "decisoes/2026-11-20-banco.md", conteudo: montarDocumento("decisao", "Loja", "Postgres.", DIA, undefined, "Banco de dados") },
      { caminho: "decisoes/2026-11-28-cores.md", conteudo: montarDocumento("decisao", "Loja", "Azul.", DIA, undefined, "Paleta de cores") },
    ].filter((d, i, todos) => todos.findLastIndex((x) => x.caminho === d.caminho) === i);
    const nota = notaDoProjeto({ nome: "Loja", pasta: "~/projetos/loja", documentos, comFerramenta: true });
    expect(nota).toContain('## O projeto: Loja');
    expect(nota).toContain("- Página de produto");
    expect(nota).toContain("### Convenções (CONVENCOES.md)\n\n(ainda vazio)");
    // As decisões mais novas primeiro, com o caminho para ler.
    expect(nota.indexOf("Paleta de cores")).toBeLessThan(nota.indexOf("Banco de dados"));
    expect(nota).toContain("~/projetos/loja/.hubagentes/decisoes/2026-11-28-cores.md");
    expect(nota).toContain("atualizar_projeto");
    const semFerramenta = notaDoProjeto({ nome: "Loja", pasta: "~/projetos/loja", documentos, comFerramenta: false });
    expect(semFerramenta).not.toContain("atualizar_projeto");
  });

  it("corta um documento grande e diz onde ler o resto", () => {
    const grande = comPropriedades(`# Loja\n\n${"palavra ".repeat(1000)}`, { tipo: "projeto" });
    const nota = notaDoProjeto({ nome: "Loja", pasta: "/p", documentos: [{ caminho: "PROJETO.md", conteudo: grande }], comFerramenta: false });
    expect(nota).toContain("[…cortado: leia o arquivo inteiro com ler_arquivo]");
    expect(nota.length).toBeLessThan(4000);
  });
});

describe("a ferramenta e a tarefa", () => {
  it("atualizar_projeto só aceita os quatro documentos", () => {
    expect(ATUALIZAR_PROJETO.entrada.safeParse({ documento: "estado", conteudo: "x" }).success).toBe(true);
    expect(ATUALIZAR_PROJETO.entrada.safeParse({ documento: "outro", conteudo: "x" }).success).toBe(false);
  });

  it("a tarefa aceita um projeto, opcional", () => {
    const base = { id: "t", nome: "T", criada_em: "2026-12-01", fluxo: { nos: [], ligacoes: [] } };
    expect(Tarefa.parse({ ...base, projeto: "loja" }).projeto).toBe("loja");
    expect(Tarefa.parse(base).projeto).toBeUndefined();
  });
});
