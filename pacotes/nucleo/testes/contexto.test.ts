import { describe, expect, it } from "vitest";
import {
  entregar,
  estimarTokens,
  type Execucao,
  iniciarExecucao,
  janelaDoModelo,
  montarPacote,
  orcamentoDe,
  pecasDaEtapa,
  proximaEtapa,
  type Resposta,
} from "../src/index";
import { catalogo, entradasPapelaria, papelaria } from "./apoio";

const FIXO = { id: "teste", agora: "2026-11-22T12:00:00.000Z" };

function etapa(ex: Execucao) {
  const r: Resposta = proximaEtapa(ex, catalogo).resposta;
  if (r.tipo !== "etapa") throw new Error(`esperava etapa, veio ${r.tipo}`);
  return r.etapa;
}

/** A segunda etapa da papelaria: recebe o material e a entrega da triagem. */
function segundaEtapa(entregaDaTriagem = "Urgente: Colégio Santa Rita. Hoje: Juliana.", caderno = papelaria.caderno) {
  let ex = iniciarExecucao({ ...papelaria, caderno }, entradasPapelaria, catalogo, FIXO);
  ex = proximaEtapa(ex, catalogo).execucao;
  ex = entregar(ex, "triagem", entregaDaTriagem);
  return etapa(ex);
}

describe("o pacote de contexto", () => {
  it("sem corte, o texto é exatamente o de antes (instruções + notas, e o pedido)", () => {
    const e = segundaEtapa();
    const notas = ["## Anexos\nnada", "## Ferramentas\nler e salvar"];
    const p = montarPacote(pecasDaEtapa(e, { projeto: "## O projeto: Loja\nvisão", retomada: "## Retomando\n- salvou x", notas }), 200_000, 100_000);
    expect(p.sistema).toBe([e.instrucoes.texto, "## O projeto: Loja\nvisão", "## Retomando\n- salvou x", ...notas].join("\n\n"));
    expect(p.pedido).toBe(e.pedido.texto);
    expect(p.uso).toMatchObject({ janela: 200_000, orcamento: 100_000, cortes: 0 });
    expect(p.uso.tokens).toBe(p.uso.antes);
    expect(p.uso.por_camada.projeto).toBeGreaterThan(0);
    expect(p.uso.por_camada.retomada).toBeGreaterThan(0);
    expect(p.uso.por_camada.material).toBeGreaterThan(0);
  });

  it("a mesma etapa dá o mesmo pacote para duas IAs grandes", () => {
    const e = segundaEtapa();
    const claude = montarPacote(pecasDaEtapa(e), janelaDoModelo("claude"), orcamentoDe(janelaDoModelo("claude"), 1500));
    const codex = montarPacote(pecasDaEtapa(e), janelaDoModelo("codex"), orcamentoDe(janelaDoModelo("codex"), 2500));
    expect(codex.sistema).toBe(claude.sistema);
    expect(codex.pedido).toBe(claude.pedido);
  });

  it("não cabendo, a busca some primeiro, e depois encolhem o caderno e o material (os maiores mais)", () => {
    const grande = `Entrega longa da triagem. ${"palavra ".repeat(4000)}`;
    const caderno = { ...papelaria.caderno, documentos: [{ titulo: "Tabela de preços", conteudo: `Preços: ${"item R$ 10 ".repeat(3000)}` }] };
    const e = segundaEtapa(grande, caderno);
    const pecas = pecasDaEtapa(e, { busca: "## Do histórico do projeto\n- algo" });
    const orcamento = 4_000;
    const p = montarPacote(pecas, 8_000, orcamento);
    expect(p.uso.tokens).toBeLessThanOrEqual(orcamento);
    expect(p.uso.antes).toBeGreaterThan(orcamento);
    expect(p.pedido).not.toContain("Do histórico do projeto");
    expect(p.pedido).toContain("[…o hub cortou");
    expect(p.sistema).toContain("### Material de referência: Tabela de preços\nPreços:");
    // O que nunca corta continua inteiro: os limites, a tarefa e a conferência do pedido.
    expect(p.sistema).toContain("## Limites (valem sempre)");
    expect(p.pedido).toContain("## Sua tarefa agora");
    expect(p.pedido).toContain("## Antes de entregar, confira");
    expect(p.uso.cortes).toBeGreaterThanOrEqual(3);
  });

  it("um corte pequeno tira só da peça maior", () => {
    const e = segundaEtapa(`Entrega média. ${"x ".repeat(3000)}`);
    const pecas = pecasDaEtapa(e);
    const tudo = montarPacote(pecas, 200_000, 100_000).uso.tokens;
    const p = montarPacote(pecas, 8_000, tudo - 300);
    expect(p.uso.tokens).toBeLessThanOrEqual(tudo - 300);
    expect(p.pedido.match(/\[…o hub cortou/g)).toHaveLength(1);
    expect(p.pedido).toContain("1) De: Colégio Santa Rita"); // o material da pessoa, menor, ficou inteiro
  });
});

describe("janela e orçamento", () => {
  it("cada IA tem a sua janela; o Ollama fica no padrão, a não ser que a pessoa informe", () => {
    expect(janelaDoModelo("claude_code")).toBe(200_000);
    expect(janelaDoModelo("github", "gpt-4o")).toBe(8_000);
    expect(janelaDoModelo("ollama", "qwen3:8b")).toBe(4_096);
    expect(janelaDoModelo("ollama", "qwen3:8b", 16_384)).toBe(16_384);
    expect(janelaDoModelo("ollama", "qwen3:8b", 100)).toBe(4_096);
  });

  it("o orçamento desconta a resposta e as ferramentas, e nunca fica abaixo de mil", () => {
    expect(orcamentoDe(4_096)).toBe(4_096 - 1_024);
    expect(orcamentoDe(4_096, 1_500)).toBe(4_096 - 1_024 - 1_500);
    expect(orcamentoDe(200_000)).toBe(200_000 - 8_000 - 40_000);
    expect(orcamentoDe(2_048, 5_000)).toBe(1_000);
    expect(estimarTokens("a".repeat(36))).toBe(10);
  });
});
