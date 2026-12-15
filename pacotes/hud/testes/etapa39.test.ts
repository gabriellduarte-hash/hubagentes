/**
 * Etapa 39 (2/3): enquanto o hub roda os testes para conferir a entrega, a conversa diz o que ele
 * está fazendo (no lugar de "Pensando").
 */
import { describe, expect, it } from "vitest";
import { fazendoAgora } from "../src/motores/conexoes";

describe("Etapa 39: o hub conferindo a entrega", () => {
  it("a frase do momento mostra o comando dos testes", () => {
    expect(fazendoAgora({ fase: "conferindo", alvo: "npm test" })).toBe("Conferindo a entrega: rodando npm test");
    expect(fazendoAgora({ fase: "conferindo" })).toBe("Conferindo a entrega");
  });
});
