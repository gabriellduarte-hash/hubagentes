import { type Evento, type MensagemGuardada, mensagemDoEvento } from "@hubagentes/nucleo";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { htmlChegando, IntencaoDoCampo, PerguntaNaConversa, pedidoDaConversa, RespostaNaConversa } from "../src/componentes/Conversa";
import type { Atividade } from "../src/estado/atividade";
import { ehRecado, etapasNoTerminal } from "../src/estado/terminal";

const msg = (autor: MensagemGuardada["autor"], texto: string, extra: Partial<MensagemGuardada> = {}): MensagemGuardada => ({
  id: `${autor}-${texto.length}`,
  em: "2026-12-18T14:00:00.000Z",
  autor,
  texto,
  ...extra,
});

describe("Etapa 46: a conversa no HUD", () => {
  it("o 'Fazer como tarefa' leva o pedido e, embaixo, o que foi conversado (sem as respostas que falharam)", () => {
    const conversa = [
      msg("voce", "Qual a diferença entre CSV e XLSX?"),
      msg("ia", "O CSV é só texto; o XLSX guarda abas e fórmulas.", { via: "Codex · gpt-5" }),
      msg("voce", "E dá pra converter?"),
      msg("ia", "Não deu para responder: sem rede", { erro: "Não deu para responder: sem rede" }),
    ];
    const pedido = pedidoDaConversa(conversa, "Converter a planilha de vendas para CSV");
    expect(pedido.startsWith("Converter a planilha de vendas para CSV\n\n## O que conversamos antes\n")).toBe(true);
    expect(pedido).toContain("Eu: Qual a diferença entre CSV e XLSX?");
    expect(pedido).toContain("IA: O CSV é só texto");
    expect(pedido).not.toContain("sem rede");
    // Sem sugestão, o pedido é a última pergunta.
    expect(pedidoDaConversa(conversa).startsWith("E dá pra converter?\n\n")).toBe(true);
    // Uma mensagem só: o pedido, sem a seção.
    expect(pedidoDaConversa([msg("voce", "Resuma o contrato")])).toBe("Resuma o contrato");
  });

  it("os eventos da conversa da tarefa viram mensagens, com os arquivos da pergunta", () => {
    const ev = (tipo: Evento["tipo"], texto: string, dados?: Record<string, unknown>): Evento =>
      ({ id: `e-${tipo}`, em: "2026-12-18T14:00:00.000Z", tipo, autor: tipo === "pergunta" ? "voce" : "ia", texto, ...(dados ? { dados } : {}) }) as Evento;
    expect(mensagemDoEvento(ev("pergunta", "O que acha desse extrato?", { anexos: ["extrato.csv", 3] }))).toMatchObject({ autor: "voce", anexos: ["extrato.csv"] });
    expect(mensagemDoEvento(ev("resposta", "Tem duas cobranças repetidas.", { via: "Claude Code · opus", tarefa: "Separar as cobranças repetidas" }))).toMatchObject({
      autor: "ia",
      via: "Claude Code · opus",
      tarefa: "Separar as cobranças repetidas",
    });
    expect(mensagemDoEvento(ev("nota", "x"))).toBeUndefined();
  });

  it("a resposta mostra quem respondeu e o 'Fazer como tarefa' (em destaque quando a IA sugeriu o pedido)", () => {
    const com = renderToStaticMarkup(
      createElement(RespostaNaConversa, { m: msg("ia", "Dá, sim.", { via: "Codex · gpt-5", tarefa: "Converter a planilha" }), aoFazerComoTarefa: () => undefined }),
    );
    expect(com).toContain("Codex · gpt-5");
    expect(com).toContain("botao-primario");
    expect(com).toContain("Converter a planilha");
    const sem = renderToStaticMarkup(createElement(RespostaNaConversa, { m: msg("ia", "É só texto.", { via: "Ollama · qwen3" }), aoFazerComoTarefa: () => undefined }));
    expect(sem).toContain("Fazer como tarefa");
    expect(sem).not.toContain("botao-primario");
    // Parada: o que chegou fica, com o aviso; falhou: o porquê, sem o botão.
    expect(renderToStaticMarkup(createElement(RespostaNaConversa, { m: msg("ia", "O CSV é", { erro: "parada" }), aoFazerComoTarefa: () => undefined }))).toContain("Você parou a resposta aqui.");
    const falhou = renderToStaticMarkup(createElement(RespostaNaConversa, { m: msg("ia", "Não deu para responder: sem rede", { erro: "x" }), aoFazerComoTarefa: () => undefined }));
    expect(falhou).toContain("conversa-erro");
    expect(falhou).not.toContain("Fazer como tarefa");
    // Sem o caminho de fazer (uma execução rodando), só a resposta.
    expect(renderToStaticMarkup(createElement(RespostaNaConversa, { m: msg("ia", "Ok.") }))).not.toContain("Fazer como tarefa");
  });

  it("a pergunta mostra os arquivos que foram junto", () => {
    const html = renderToStaticMarkup(createElement(PerguntaNaConversa, { m: msg("voce", "E esse?", { anexos: ["a.csv", "b.pdf"] }) }));
    expect(html).toContain("com a.csv, b.pdf");
    expect(html).toContain("mensagem-voce");
  });

  it("a troca no campo: o que o hub leu fica marcado, e a escolha da pessoa manda", () => {
    const pressionado = (html: string) => html.match(/<button[^>]*aria-pressed="true"[^>]*>([^<]+)</)?.[1];
    expect(pressionado(renderToStaticMarkup(createElement(IntencaoDoCampo, { lida: "conversa", aoEscolher: () => undefined })))).toBe("Responder");
    expect(pressionado(renderToStaticMarkup(createElement(IntencaoDoCampo, { lida: "tarefa", aoEscolher: () => undefined })))).toBe("Fazer como tarefa");
    // "mude o plano:" também é fazer.
    expect(pressionado(renderToStaticMarkup(createElement(IntencaoDoCampo, { lida: "mudar_plano", aoEscolher: () => undefined, fazer: "Fazer" })))).toBe("Fazer");
    expect(pressionado(renderToStaticMarkup(createElement(IntencaoDoCampo, { lida: "tarefa", escolhida: "conversa", aoEscolher: () => undefined })))).toBe("Responder");
  });

  it("a resposta chegando já vem formatada, com o cursor no fim do texto", () => {
    const html = htmlChegando("O **CSV** é só texto");
    expect(html).toContain("<strong>CSV</strong>");
    expect(html).toMatch(/só texto<span class="cursor-vivo"[^>]*><\/span><\/p>$/);
    // Numa lista, o cursor fica no último item.
    expect(htmlChegando("- um\n- dois")).toMatch(/dois<span class="cursor-vivo"[^>]*><\/span><\/li>\s*<\/ul>$/);
    // O que vem do modelo continua escapado.
    expect(htmlChegando("<script>x</script>")).not.toContain("<script>");
  });
});

describe("Etapa 46: o recado no terminal", () => {
  it("aparece entre as ações, na ordem em que chegou, como a mensagem da pessoa", () => {
    const ev = (id: string, tipo: Evento["tipo"], texto: string, dados?: Record<string, unknown>): Evento => ({ id, em: "2026-12-18T10:00:00.000Z", tipo, autor: "x", texto, ...(dados ? { dados } : {}) });
    const eventos = [
      ev("u1", "ferramenta", "Leu vendas.csv", { ferramenta: "ler_arquivo", ok: true }),
      ev("r1", "nota", "Recado para a IA: só dezembro", { recado: "só dezembro" }),
      ev("n1", "nota", 'Retomando "Resumo" de onde parou (1 ação já feita).', { retomada: 1 }),
      ev("u2", "ferramenta", "Leu dezembro.csv", { ferramenta: "ler_arquivo", ok: true }),
    ];
    const parte: Atividade = { noId: "p", tipo: "parte", nome: "Resumo", status: "trabalhando", tentativa: 1, eventos, inicio: "2026-12-18T10:00:00.000Z" };
    const [etapa] = etapasNoTerminal(
      { id: "x", numero: 1, gatilho: "manual", estado: "em_andamento", aberta: true, inicio: "2026-12-18T10:00:00.000Z", atividades: [parte], feitas: 0, total: 1 },
      new Date("2026-12-18T10:00:30.000Z"),
      () => undefined,
    );
    expect(etapa!.acoes.map((a) => [a.texto, !!a.recado])).toEqual([
      ["Leu vendas.csv", false],
      ["só dezembro", true],
      ["Leu dezembro.csv", false],
    ]);
    expect(ehRecado(eventos[1]!)).toBe(true);
    expect(ehRecado(eventos[2]!)).toBe(false);
  });
});
