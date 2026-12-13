import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  arquivosDaSaida,
  extrairEmails,
  extrairTabelas,
  formatoDaEntrega,
  gerarDocx,
  gerarXlsx,
  iniciarExecucao,
  proximaEtapa,
  valorDaCelula,
} from "../src/index";
import { catalogo, entradasPapelaria, papelaria } from "./apoio";

const abrir = (dados: Uint8Array) => {
  const zip = unzipSync(dados);
  return (caminho: string) => strFromU8(zip[caminho]!);
};

describe("valores de célula", () => {
  it.each([
    ["R$ 1.840,00", { tipo: "numero", estilo: "moeda", numero: 1840 }],
    ["R$1.234.567,89", { tipo: "numero", estilo: "moeda", numero: 1234567.89 }],
    ["-R$ 10,50", { tipo: "numero", estilo: "moeda", numero: -10.5 }],
    ["1.234,5", { tipo: "numero", estilo: "decimal", numero: 1234.5 }],
    ["1.840", { tipo: "numero", estilo: "geral", numero: 1840 }],
    ["200", { tipo: "numero", estilo: "geral", numero: 200 }],
    ["12,5%", { tipo: "numero", estilo: "percentual", numero: 0.125 }],
    ["20/11/2026", { tipo: "numero", estilo: "data", numero: 46346 }],
  ])("%s", (bruto, esperado) => {
    expect(valorDaCelula(bruto)).toEqual(esperado);
  });

  it.each(["01310-100", "007", "1.84", "31/02/2026", "sexta", "R$ abc"])("%s continua texto", (bruto) => {
    expect(valorDaCelula(bruto).tipo).toBe("texto");
  });
});

describe("tabelas na entrega", () => {
  it("lê tabela em Markdown e separa o texto de fora", () => {
    const r = extrairTabelas(
      "Segue a tabela:\n\n| Quem | Valor | Vencimento |\n|---|---:|---|\n| **Lápis de Ouro** | R$ 1.840,00 | 27/11/2026 |\n| Colégio | R$ 3.402,00 | 30/11/2026 |\n\nTotal a receber: R$ 3.402,00",
    );
    expect(r.tabelas).toEqual([
      {
        titulo: undefined,
        colunas: ["Quem", "Valor", "Vencimento"],
        linhas: [
          ["Lápis de Ouro", "R$ 1.840,00", "27/11/2026"],
          ["Colégio", "R$ 3.402,00", "30/11/2026"],
        ],
      },
    ]);
    expect(r.notas).toEqual(["Segue a tabela:", "Total a receber: R$ 3.402,00"]);
  });

  it("lê CSV com ponto e vírgula, e com vírgula respeitando aspas", () => {
    expect(extrairTabelas("Quem;Valor\nLápis;R$ 1.840,00\nColégio;R$ 3.402,00").tabelas[0]?.linhas).toEqual([
      ["Lápis", "R$ 1.840,00"],
      ["Colégio", "R$ 3.402,00"],
    ]);
    expect(extrairTabelas('Quem,Valor\n"Silva, Ana","R$ 10,00"').tabelas[0]?.linhas).toEqual([["Silva, Ana", "R$ 10,00"]]);
  });

  it("saída com vários agentes vira uma tabela por agente", () => {
    const r = extrairTabelas("### Caio (Analista Financeiro)\n| A | B |\n|---|---|\n| 1 | 2 |\n\n### Ana (Assistente)\nX;Y\n3;4");
    expect(r.tabelas.map((t) => [t.titulo, t.colunas])).toEqual([
      ["Caio (Analista Financeiro)", ["A", "B"]],
      ["Ana (Assistente)", ["X", "Y"]],
    ]);
  });
});

describe("e-mails na entrega", () => {
  it("lê Para, Assunto e corpo, separados por ---", () => {
    const emails = extrairEmails(
      "Para: compras@colegio.exemplo\nAssunto: Pedido de 200 cadernos\n\nOlá! Conseguimos até segunda.\n\nAbraço,\nBeto\n---\n**Para:** juliana@exemplo.com\n**Assunto:** Troca da mochila\n\nOlá, Juliana!",
    );
    expect(emails).toEqual([
      { para: "compras@colegio.exemplo", assunto: "Pedido de 200 cadernos", corpo: "Olá! Conseguimos até segunda.\n\nAbraço,\nBeto" },
      { para: "juliana@exemplo.com", assunto: "Troca da mochila", corpo: "Olá, Juliana!" },
    ]);
  });
});

describe("arquivos gerados", () => {
  it("planilha: .xlsx com cabeçalho, números de verdade e aba de observações", () => {
    const [xlsx, csv] = arquivosDaSaida({
      rotulo: "Resumo financeiro",
      formato: "planilha",
      conteudo: "| Quem | Valor | Vence |\n|---|---|---|\n| Lápis & Cia | R$ 1.840,00 | 27/11/2026 |\n\nConferir o boleto.",
    });
    expect([xlsx?.nome, csv?.nome]).toEqual(["Resumo financeiro.xlsx", "Resumo financeiro.csv"]);
    const ler = abrir(xlsx!.dados);
    expect(ler("xl/workbook.xml")).toContain('<sheet name="Dados" sheetId="1" r:id="rId1"/><sheet name="Observações"');
    const folha = ler("xl/worksheets/sheet1.xml");
    expect(folha).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Quem</t></is></c>');
    expect(folha).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Lápis &amp; Cia</t></is></c>');
    expect(folha).toContain('<c r="B2" s="2"><v>1840</v></c>');
    expect(folha).toContain('<c r="C2" s="5"><v>46353</v></c>');
    expect(folha).toContain('<pane ySplit="1"');
    expect(folha).toContain('<autoFilter ref="A1:C2"/>');
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(csv!.dados)).toBe("﻿Quem;Valor;Vence\r\nLápis & Cia;R$ 1.840,00;27/11/2026\r\n");
  });

  it("documento: .docx com títulos, lista, negrito e tabela", () => {
    const ler = abrir(gerarDocx("# Relatório\n\n## Riscos\n- Atraso do **fornecedor**\n\n| A | B |\n|---|---|\n| 1 | 2 |"));
    const doc = ler("word/document.xml");
    expect(doc).toContain('<w:pStyle w:val="Titulo1"/></w:pPr><w:r><w:t xml:space="preserve">Relatório</w:t>');
    expect(doc).toContain('<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">fornecedor</w:t></w:r>');
    expect(doc).toContain("<w:tbl>");
    expect(ler("word/styles.xml")).toContain('w:styleId="Titulo2"');
  });

  it("e-mail: um .eml por mensagem, como rascunho e com assunto em UTF-8", () => {
    const arquivos = arquivosDaSaida({
      rotulo: "Respostas",
      formato: "email",
      conteudo: "Para: a@x.com\nAssunto: Pedido\n\nOi!\n---\nPara: b@x.com\nAssunto: Troca da mochila\n\nOlá!",
    });
    expect(arquivos.map((a) => a.nome)).toEqual(["Respostas 1 - Pedido.eml", "Respostas 2 - Troca da mochila.eml"]);
    const eml = new TextDecoder().decode(arquivos[0]!.dados);
    expect(eml).toContain("To: a@x.com\r\n");
    expect(eml).toContain("X-Unsent: 1\r\n\r\nOi!\r\n");
  });

  it("e-mail sem o formato esperado vira .txt, para não perder nada", () => {
    expect(arquivosDaSaida({ rotulo: "Respostas", formato: "email", conteudo: "texto solto" })[0]?.nome).toBe("Respostas.txt");
  });

  it("gera um zip válido mesmo sem tabela nenhuma", () => {
    const ler = abrir(gerarXlsx([{ nome: "Dados", linhas: [["só texto"]] }]));
    expect(ler("[Content_Types].xml")).toContain("/xl/worksheets/sheet1.xml");
  });
});

describe("formato pedido ao agente", () => {
  it("segue as ligações, passando por aprovações, até a saída", () => {
    expect(formatoDaEntrega(papelaria, "respostas")).toBe("email"); // respostas → aprovação → rascunhos (e-mail)
    expect(formatoDaEntrega(papelaria, "financeiro")).toBe("planilha");
    expect(formatoDaEntrega(papelaria, "triagem")).toBeUndefined(); // vai para outro agente
  });

  it("entra no pedido da etapa", () => {
    let ex = iniciarExecucao(papelaria, entradasPapelaria, catalogo, { id: "x", agora: "2026-11-23T10:00:00Z" });
    ex = proximaEtapa(ex, catalogo).execucao;
    const etapa = proximaEtapa(ex, catalogo).resposta;
    expect(etapa.tipo === "etapa" && etapa.etapa.pedido.texto).not.toContain("Formato da entrega");
    const financeiro = proximaEtapa(
      { ...ex, passos: { ...ex.passos, triagem: { status: "concluido", resultado: "t", ajustes: [], entregas: 1 }, respostas: { status: "concluido", resultado: "r", ajustes: [], entregas: 1 }, revisar: { status: "aguardando_aprovacao", ajustes: [], entregas: 0 } } },
      catalogo,
    ).resposta;
    expect(financeiro.tipo === "etapa" && financeiro.etapa.parte.titulo).toBe("Listar pedidos e cobranças");
    expect(financeiro.tipo === "etapa" && financeiro.etapa.pedido.texto).toContain("## Formato da entrega\nEsta entrega vira uma planilha.");
  });
});
