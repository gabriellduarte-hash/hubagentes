import type { Roteiro } from "@hubagentes/nucleo";
import { motorDoRoteiro, nivelDoRoteiro } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { roteiroComEscolhas } from "../src/componentes/RoteiroProposto";
import { modeloAutomatico, nomeNoSeletor } from "../src/componentes/SeletoresDeIa";

const etapa = (descricao: string, extra: Partial<Roteiro["etapas"][number]> = {}): Roteiro["etapas"][number] => ({ tipo: "fazer", descricao, para: [], anexar: [], ...extra });
const ROTEIRO: Roteiro = {
  titulo: "Report",
  etapas: [etapa("Ler a planilha"), etapa("Escrever os insights"), { tipo: "enviar_email", descricao: "Enviar", para: ["ana@empresa.com"], anexar: [] }],
  quando: { tipo: "agora", descricao: "Agora" },
  duvidas: [],
  origem: "simples",
};

describe("Etapa 44: a IA e o modelo de cada etapa no plano", () => {
  it("dividido: cada etapa leva a sua escolha; o envio fica com o hub; Automático tira a IA", () => {
    const comClaude = { ...ROTEIRO, etapas: ROTEIRO.etapas.map((e, i) => (i === 0 ? { ...e, motor: { provedor: "claude_code" as const, modelo: "padrão" } } : e)) };
    const r = roteiroComEscolhas(
      comClaude,
      { "0": { modeloAuto: true }, "1": { motor: { provedor: "codex", modelo: "gpt-5" }, modeloAuto: false }, "2": { motor: { provedor: "codex", modelo: "x" }, modeloAuto: true } },
      true,
    );
    expect(r.etapas[0]?.motor).toBeUndefined();
    expect(r.etapas[1]?.motor).toEqual({ provedor: "codex", modelo: "gpt-5" });
    expect(r.etapas[2]).toEqual(ROTEIRO.etapas[2]);
    // Sem escolha, fica o que o plano trazia.
    expect(roteiroComEscolhas(comClaude, {}, true)).toEqual(comClaude);
  });

  it("numa parte só, a escolha vale para todo o trabalho (o plano continua numa parte)", () => {
    const r = roteiroComEscolhas(ROTEIRO, { todas: { motor: { provedor: "antigravity", modelo: "padrão" }, modeloAuto: true } }, false);
    expect(r.etapas.map((e) => e.motor?.provedor)).toEqual(["antigravity", "antigravity", undefined]);
    expect(motorDoRoteiro(r)).toEqual({ provedor: "antigravity", modelo: "padrão" });
    expect(nivelDoRoteiro(r)).toBe("individual");
  });

  it("o Automático de cada IA: o modelo da IA principal, o do plano da conta, ou nenhum (a lista decide)", () => {
    expect(modeloAutomatico("claude_code", { provedor: "claude_code", modelo: "opus" })).toBe("opus");
    expect(modeloAutomatico("codex", { provedor: "claude_code", modelo: "opus" })).toBe("padrão");
    expect(modeloAutomatico("antigravity", undefined)).toBe("padrão");
    expect(modeloAutomatico("claude", undefined)).toMatch(/^claude-/);
    expect(modeloAutomatico("groq", undefined)).toBeUndefined();
    expect(nomeNoSeletor("codex")).toBe("Codex");
    expect(nomeNoSeletor("claude_code")).toBe("Claude Code");
  });
});
