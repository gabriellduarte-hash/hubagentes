import { strFromU8, strToU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { emailDaSaida, gerarDocx, gerarXlsx, lerArquivo, modeloAvulso, fluxoDoModelo, textoDoHtml, trechoDoConteudo } from "../src/index";
import { catalogo } from "./apoio";

describe("arquivos como material", () => {
  it("Word: parágrafos e tabelas voltam como texto (ida e volta com o nosso gerador)", () => {
    const docx = gerarDocx("# Contrato\n\nO cliente paga **R$ 1.840,00** até sexta.\n\n| Item | Valor |\n|---|---|\n| Cadernos | R$ 3.402,00 |");
    const { texto } = lerArquivo("contrato.docx", docx);
    expect(texto).toContain("Contrato");
    expect(texto).toContain("O cliente paga R$ 1.840,00 até sexta.");
    expect(texto).toContain("| Cadernos | R$ 3.402,00 |");
  });

  it("Excel: cada aba vira uma tabela em Markdown", () => {
    const xlsx = gerarXlsx([{ nome: "Contas", linhas: [["Quem", "Valor"], ["Márcia & Cia", "R$ 1.840,00"]] }]);
    const { texto } = lerArquivo("contas.xlsx", xlsx);
    expect(texto).toContain("### Contas");
    expect(texto).toContain("| Quem | Valor |");
    expect(texto).toMatch(/\| Márcia & Cia \| (R\$ 1\.840,00|1840) \|/);
  });

  it("texto, CSV, HTML e e-mail", () => {
    expect(lerArquivo("notas.md", strToU8("﻿# Oi")).texto).toBe("# Oi");
    expect(lerArquivo("a.csv", strToU8("a;b\n1;2")).texto).toBe("a;b\n1;2");
    expect(lerArquivo("p.html", strToU8("<p>Olá <b>mundo</b></p><script>x()</script>")).texto).toBe("Olá mundo");
    const eml = "From: Márcia <m@x.com>\r\nSubject: Boleto\r\n\r\nVence sexta.";
    expect(lerArquivo("m.eml", strToU8(eml)).texto).toBe("De: Márcia <m@x.com>\nAssunto: Boleto\n\nVence sexta.");
  });

  it("formatos que não dá para ler aqui viram mensagem amigável; texto enorme é cortado com aviso", () => {
    expect(() => lerArquivo("velho.doc", new Uint8Array())).toThrow(/formato antigo do Office/);
    expect(() => lerArquivo("foto.png", new Uint8Array())).toThrow(/Ainda não dá para ler arquivos .png/);
    const grande = lerArquivo("g.txt", strToU8("x".repeat(130_000)));
    expect(grande.texto.length).toBe(120_000);
    expect(grande.aviso).toMatch(/é grande/);
  });
});

describe("resultado por e-mail", () => {
  it("D53: com anexo, a mensagem diz o que segue e mostra um trecho; o PDF pronto toma o lugar do .docx", () => {
    const conteudo = "# Posts de Natal\n\n> copy\n\nCinco posts para a campanha de Natal, com a copy e a referência de cada um.\n\n| Post | Tema |\n|---|---|\n| 1 | Ceia |";
    const pdf = { nome: "Posts de Natal.pdf", tipo: "application/pdf", dados: new TextEncoder().encode("%PDF-1.4") };
    const r = emailDaSaida({ rotulo: "Resultado", formato: "documento", conteudo }, "Natal", "a@b.com", undefined, { anexo: pdf })!;
    expect(r.anexos.map((a) => a.nome)).toEqual(["Posts de Natal.pdf"]);
    expect(r.email.corpo).toContain('Segue em anexo o documento "Posts de Natal" (Posts de Natal.pdf).');
    expect(r.email.corpo).toContain("Cinco posts para a campanha de Natal");
    expect(r.email.html).toContain("<p>Olá,</p>");
    expect(trechoDoConteudo("PRECISA DE AJUSTE: falta a fonte")).toBeUndefined();
    expect(trechoDoConteudo(`texto ${"longo ".repeat(100)}`)?.endsWith("…")).toBe(true);
  });

  it("documento vai anexado (.docx) num rascunho .eml com destinatário e assunto", () => {
    const r = emailDaSaida({ rotulo: "Documento revisado", formato: "documento", conteudo: "# Texto revisado", enviar_para: "eu@exemplo.com" }, "Pedidos para Dot")!;
    // D36: o assunto vem do próprio resultado, não do nome da tarefa.
    // D53: uma mensagem de verdade, não só "Segue em anexo: x".
    expect(r.email).toMatchObject({
      para: "eu@exemplo.com",
      assunto: "Texto revisado",
      corpo: 'Olá,\n\nSegue em anexo o documento "Texto revisado" (Documento revisado.docx).\n\nQualquer dúvida, é só responder este e-mail.',
    });
    expect(r.anexos.map((a) => a.nome)).toEqual(["Documento revisado.docx"]);
    const eml = strFromU8(r.arquivo.dados);
    expect(eml).toContain("To: eu@exemplo.com");
    expect(eml).toContain("Content-Type: multipart/mixed");
    expect(eml).toContain("X-Unsent: 1");
    expect(eml).toContain("filename*=UTF-8''Documento%20revisado.docx");
    // O anexo em base64 abre de volta como o mesmo .docx.
    const b64 = /Content-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n------/.exec(eml)![1]!.replace(/\r\n/g, "");
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    expect(Object.keys(unzipSync(bytes))).toContain("word/document.xml");
  });

  it("texto vai no corpo; saída que já é e-mail não vira outro e-mail", () => {
    const r = emailDaSaida({ rotulo: "Resumo", formato: "texto", conteudo: "Tudo certo." }, "T", "a@b.c")!;
    expect(r.anexos).toEqual([]);
    expect(r.email.corpo).toContain("Tudo certo.");
    expect(emailDaSaida({ rotulo: "R", formato: "email", conteudo: "x" }, "T")).toBeUndefined();
  });
});

describe("pedido avulso a um personagem", () => {
  it("material → personagem → resultado, no formato do cargo, sem agenda", () => {
    const hex = catalogo.get("revisor-qualidade")!;
    const m = modeloAvulso(hex);
    expect(m).toMatchObject({ id: "pedidos-revisor-qualidade", nome: "Pedidos para Hex", agendamento: { tipo: "manual" } });
    const fluxo = fluxoDoModelo(m, () => "hex");
    expect(fluxo.nos.map((n) => n.tipo)).toEqual(["entrada", "agente", "saida"]);
    expect(fluxo.nos.find((n) => n.tipo === "saida")).toMatchObject({ formato: "documento" });
    expect(modeloAvulso(catalogo.get("analista-dados")!).etapas.at(-1)).toMatchObject({ formato: "planilha" });
  });
});

describe("texto de páginas (D41)", () => {
  it("entidades comuns e acentos escritos como entidade viram texto, mantendo maiúsculas", () => {
    expect(textoDoHtml("<p>S&atilde;o Jo&atilde;o &mdash; Pre&ccedil;o: R$&nbsp;24,90 &hellip; &Eacute;poca &#x27;boa&#x27; &amp; &zzz;</p>")).toBe("São João — Preço: R$ 24,90 … Época 'boa' & &zzz;");
  });
});
