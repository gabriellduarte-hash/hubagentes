import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { pastaTemporaria } from "./apoio";

describe("D132: uma IA que saiu do hub (o Groq)", () => {
  it("a conexão e a chave guardada somem quando o hub abre; as outras ficam", () => {
    const pasta = pastaTemporaria();
    const desde = "2026-12-01T00:00:00.000Z";
    writeFileSync(join(pasta, "conexoes.json"), JSON.stringify({ groq: { desde, onde: "arquivo" }, gemini: { desde, onde: "arquivo" } }));
    writeFileSync(join(pasta, "chaves.json"), JSON.stringify({ groq: "gsk_x", gemini: "AIza_x" }));
    const cofre = criarCofre(pasta, "arquivo");
    expect(cofre.conexoes().map((c) => c.provedor)).toEqual(["gemini"]);
    expect(JSON.parse(readFileSync(join(pasta, "conexoes.json"), "utf8"))).not.toHaveProperty("groq");
    expect(JSON.parse(readFileSync(join(pasta, "chaves.json"), "utf8"))).toEqual({ gemini: "AIza_x" });
    expect(cofre.chave("gemini")).toBe("AIza_x");
  });

  it("sem nada do Groq, o cofre nem é mexido", () => {
    const pasta = pastaTemporaria();
    criarCofre(pasta, "arquivo");
    expect(existsSync(join(pasta, "conexoes.json"))).toBe(false);
    expect(existsSync(join(pasta, "chaves.json"))).toBe(false);
  });
});
