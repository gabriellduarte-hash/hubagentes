/**
 * Etapa 12: o catálogo troca de conteúdo no lugar. Quem guardou a referência (o servidor, o MCP,
 * o painel) vê a equipe nova sem ser recriado.
 */
import { describe, expect, it } from "vitest";
import { criarCatalogo, substituirCatalogo } from "../src";
import { catalogo } from "./apoio";

describe("Etapa 12: substituirCatalogo", () => {
  it("troca os cargos e as skills no mesmo objeto", () => {
    const alvo = criarCatalogo([catalogo.get("analista-dados")!]);
    const referencia = alvo;
    substituirCatalogo(alvo, catalogo);
    expect(referencia.size).toBe(catalogo.size);
    expect(referencia.skills).toBe(catalogo.skills);
    substituirCatalogo(alvo, criarCatalogo([catalogo.get("pesquisador")!]));
    expect([...referencia.keys()]).toEqual(["pesquisador"]);
    expect(referencia.skills).toBeUndefined();
  });
});
