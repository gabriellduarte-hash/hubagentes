import { describe, expect, it } from "vitest";
import { arquivosDaSaida, assuntoDoPedido, emailDaSaida, montarPedido, type Roteiro, tituloDoMarkdown } from "../src/index";

const ROTEIRO: Roteiro = {
  titulo: "Pedidos não faturados",
  etapas: [
    { tipo: "fazer", descricao: "Liste os pedidos não faturados", para: [], anexar: [] },
    { tipo: "enviar_email", descricao: "Envie a planilha", para: ["gabriel@empresa.com.br"], anexar: [] },
  ],
  quando: { tipo: "agora", descricao: "" },
  duvidas: [],
  origem: "simples",
};

const TABELA = "| Data do pedido | Pedidos não faturados | Valor vendido |\n|---|---|---|\n| 25/11/2026 | 36 | R$ 20.915,89 |";

describe("envio por e-mail: o agente que não envia não finge (D44)", () => {
  it("quem não tem a ferramenta lê que o envio é do hub, com a confirmação da pessoa", () => {
    const base = { tarefa: "Liste os pedidos", entradas: [], ajustes: [], checklist: [], roteiro: ROTEIRO };
    const sem = montarPedido({ ...base, envia: false }).texto;
    expect(sem).toContain("2. Envie a planilha Para: gabriel@empresa.com.br. Quem envia é o hub");
    expect(sem).not.toContain("Use a ferramenta enviar_email");
    expect(montarPedido({ ...base, envia: true }).texto).toContain("Use a ferramenta enviar_email");
  });
});

describe("o e-mail do resultado (D44)", () => {
  it("linha de tabela não vira assunto; sem título, o assunto vem do pedido, sem o envio e sem o endereço", () => {
    expect(tituloDoMarkdown(TABELA)).toBeUndefined();
    expect(tituloDoMarkdown(`## Pedidos em aberto\n\n${TABELA}`)).toBe("Pedidos em aberto");
    expect(assuntoDoPedido("liste os pedidos não faturados da planilha e envie para gabriel@empresa.com.br")).toBe("Liste os pedidos não faturados da planilha");
    expect(assuntoDoPedido("Envie a planilha para x@y.com")).toBeUndefined();
    const m = emailDaSaida({ rotulo: "Resultado", formato: "planilha", conteudo: TABELA }, "Pedidos para Byte", "gabriel@empresa.com.br", "Liste os pedidos não faturados e envie para gabriel@empresa.com.br");
    expect(m?.email.assunto).toBe("Liste os pedidos não faturados");
    expect(m?.anexos.map((a) => a.nome)).toEqual(["Resultado.xlsx"]);
  });

  it("uma 'planilha' sem tabela (uma mensagem de erro) não vira .xlsx nem anexo", () => {
    const erro = "Não foi possível enviar o e-mail: a ferramenta enviar_email não está disponível.";
    expect(arquivosDaSaida({ rotulo: "Resultado", formato: "planilha", conteudo: erro }).map((a) => a.nome)).toEqual(["Resultado.txt"]);
    const m = emailDaSaida({ rotulo: "Resultado", formato: "planilha", conteudo: erro }, "Pedidos para Byte", "a@b.com");
    expect(m?.anexos).toEqual([]);
    expect(m?.email.corpo).toContain("Não foi possível enviar");
  });
});
