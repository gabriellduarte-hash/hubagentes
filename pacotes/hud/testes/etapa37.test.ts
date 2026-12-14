/** Etapa 37 na tela (§4): o plano sem risco começa sozinho; com risco, o cartão diz por quê. */
import { conferirNecessidades, planoDoPedido, riscosDoPlano, roteiroSimples } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { comecaSozinho, emLista } from "../src/componentes/RoteiroProposto";

const SEGUNDA = new Date(2026, 11, 14, 10, 0);
const SEM_NADA = { email: false, google: false, mcp: {}, outras: [], pdf: true, ias: [] };

describe("Etapa 37: aprovar só quando há risco", () => {
  const pedido = "Resuma este relatório em cinco tópicos.";
  const roteiro = roteiroSimples(pedido);
  const base = { permitido: true, politica: "risco" as const, roteiro, riscos: [], necessidades: conferirNecessidades(roteiro, pedido, SEM_NADA) };

  it("sem perguntas, dúvidas, pendências nem risco: começa sozinho", () => {
    expect(comecaSozinho(base)).toBe(true);
  });

  it("não começa sozinho com a política \"sempre\", numa tarefa assistida, ou enquanto confere as conexões", () => {
    expect(comecaSozinho({ ...base, politica: "sempre" })).toBe(false);
    expect(comecaSozinho({ ...base, permitido: false })).toBe(false);
    expect(comecaSozinho({ ...base, necessidades: null })).toBe(false);
  });

  it("com risco, dúvida, pergunta, conta a conectar ou agendamento, pede o OK", () => {
    expect(comecaSozinho({ ...base, riscos: ["apaga coisas"] })).toBe(false);
    expect(comecaSozinho({ ...base, roteiro: { ...roteiro, duvidas: ["Qual relatório?"] } })).toBe(false);
    const exemplo = "Puxe os dados da minha planilha de vendas toda segunda-feira e gere uma apresentação em PDF com os insights.";
    const comPerguntas = planoDoPedido(exemplo, [], SEGUNDA);
    expect(comPerguntas.perguntas?.length).toBeGreaterThan(0);
    expect(comecaSozinho({ ...base, roteiro: comPerguntas })).toBe(false);
    const envia = "Resuma as notícias do setor e envie por e-mail para ana@empresa.com.";
    const plano = roteiroSimples(envia);
    const necessidades = conferirNecessidades(plano, envia, SEM_NADA);
    expect(comecaSozinho({ ...base, roteiro: plano, necessidades, riscos: [] })).toBe(false);
    expect(riscosDoPlano(plano, envia)).toEqual(["envia por e-mail para ana@empresa.com"]);
  });

  it("os motivos numa frase: \"a, b e c\"", () => {
    expect(emLista([])).toBe("");
    expect(emLista(["envia um e-mail"])).toBe("envia um e-mail");
    expect(emLista(["a", "b", "c"])).toBe("a, b e c");
  });
});
