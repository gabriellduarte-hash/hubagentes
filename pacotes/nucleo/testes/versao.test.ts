import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canalDaVersao, VERSAO } from "../src/index";

const raiz = join(import.meta.dirname, "..", "..", "..");
const pacote = (arquivo: string) => JSON.parse(readFileSync(arquivo, "utf8")) as { version?: string; dependencies?: Record<string, string> };

describe("versão única (D46)", () => {
  it("a raiz, cada pacote e as dependências entre eles estão na mesma versão do núcleo", () => {
    expect(pacote(join(raiz, "package.json")).version).toBe(VERSAO);
    for (const p of readdirSync(join(raiz, "pacotes"))) {
      const json = pacote(join(raiz, "pacotes", p, "package.json"));
      expect(json.version, p).toBe(VERSAO);
      for (const [nome, versao] of Object.entries(json.dependencies ?? {})) if (nome.startsWith("@hubagentes/")) expect(versao, `${p} → ${nome}`).toBe(VERSAO);
    }
  });

  it("pré-lançamento é o canal beta", () => {
    expect(canalDaVersao("0.2.0-beta.1")).toBe("beta");
    expect(canalDaVersao("0.2.0")).toBe("estavel");
  });
});
