/**
 * Etapa 44: a IA e o modelo de cada etapa. Os modelos vêm de cada CLI (aqui, o do Codex, pelo
 * model/list do app-server), e o modelo escolhido chega ao turno do Codex.
 *
 * Tudo com o Codex de mentira (codex-falso.mjs).
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { criarCodex, modelosDoCodex } from "../src/codex";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

const falso = [process.execPath, join(fileURLToPath(new URL(".", import.meta.url)), "codex-falso.mjs")];

describe("Etapa 44: os modelos de cada CLI", () => {
  it("lê o model/list com cuidado: o `model` é o id, sem os escondidos, o padrão marcado", () => {
    expect(
      modelosDoCodex({
        data: [
          { id: "x", model: "gpt-a", displayName: "GPT A", description: "forte", hidden: false, isDefault: true },
          { id: "y", model: "gpt-b", displayName: "", hidden: false, isDefault: false },
          { id: "z", model: "gpt-velho", displayName: "Velho", hidden: true, isDefault: false },
          { qualquer: "coisa" },
          null,
        ],
        nextCursor: "c2",
      }),
    ).toEqual({
      modelos: [
        { id: "gpt-a", nome: "GPT A", descricao: "forte", padrao: true },
        { id: "gpt-b", nome: "gpt-b" },
      ],
      proximo: "c2",
    });
    expect(modelosDoCodex(undefined)).toEqual({ modelos: [] });
    expect(modelosDoCodex({ data: "não é lista", nextCursor: null })).toEqual({ modelos: [] });
  });

  it("o Codex lista os modelos da conta, passando as páginas", async () => {
    const codex = criarCodex(falso);
    try {
      expect(await codex.modelos()).toEqual([
        { id: "gpt-falso", nome: "GPT falso", descricao: "o padrão", padrao: true },
        { id: "gpt-mini-falso", nome: "Mini (falso)", descricao: "rápido" },
      ]);
    } finally {
      codex.fechar();
    }
  });

  it("a página IAs e o seletor de modelo recebem o do plano e os do Codex; sem Codex, só o do plano", async () => {
    const codex = criarCodex(falso);
    const base = { armazem: armazemDeTeste(), catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria() };
    const ia = criarIa({ ...base, codex });
    const semCodex = criarIa({ ...base, codex: criarCodex(["comando-que-nao-existe-hubagentes"]) });
    try {
      expect((await ia.modelos("codex")).map((m) => m.id)).toEqual(["padrão", "gpt-falso", "gpt-mini-falso"]);
      expect((await semCodex.modelos("codex")).map((m) => m.id)).toEqual(["padrão"]);
    } finally {
      ia.parar();
      semCodex.parar();
      codex.fechar();
    }
  });

  it("o modelo da etapa vai no turno do Codex; o do plano (padrão) não manda nenhum", async () => {
    const codex = criarCodex(falso);
    const rodar = (modelo?: string) =>
      codex.rodar({ instrucoes: "seja breve", pedido: "um teste", cwd: pastaTemporaria(), perguntar: async () => true, ...(modelo ? { modelo } : {}) });
    try {
      expect((await rodar("gpt-mini-falso")).texto).toMatch(/Modelo: gpt-mini-falso\.$/);
      expect((await rodar("padrão")).texto).not.toMatch(/Modelo:/);
      expect((await rodar()).texto).not.toMatch(/Modelo:/);
    } finally {
      codex.fechar();
    }
  });
});
