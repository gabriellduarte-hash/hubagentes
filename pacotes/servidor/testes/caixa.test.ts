import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { criarPermissoes } from "../src/permissoes";
import { pastaTemporaria } from "./apoio";

describe("motor de permissões", () => {
  const casa = pastaTemporaria();
  const dados = join(casa, ".hubagentes");
  const trabalho = join(casa, "Trabalho");
  mkdirSync(trabalho);
  mkdirSync(join(casa, ".ssh"));
  writeFileSync(join(trabalho, "existe.md"), "oi");
  const p = criarPermissoes(dados, casa);

  it("dentro da pasta autorizada: lê e cria; sobrescrever e sair da pasta perguntam", () => {
    p.autorizar("~/Trabalho", true);
    expect(p.decidir("ler", join(trabalho, "existe.md"))).toEqual({ tipo: "permitir" });
    expect(p.decidir("escrever", join(trabalho, "novo.docx"))).toEqual({ tipo: "permitir" });
    expect(p.decidir("escrever", join(trabalho, "existe.md"))).toMatchObject({ tipo: "pedir", motivo: expect.stringContaining("substituído") });
    expect(p.decidir("ler", join(casa, "outra", "x.txt"))).toMatchObject({ tipo: "pedir", motivo: expect.stringContaining("fora") });
    expect(p.decidir("ler", join(trabalho, ".env"))).toMatchObject({ tipo: "pedir", motivo: expect.stringContaining("senhas") });
  });

  it("cofre do hub e credenciais: nunca, nem com a pessoa permitindo", () => {
    expect(p.decidir("ler", join(dados, "chaves.json")).tipo).toBe("negar");
    expect(p.decidir("ler", join(casa, ".ssh", "id_ed25519")).tipo).toBe("negar");
    expect(() => p.autorizar("~/.ssh", false)).toThrow(/protegidos/);
    expect(() => p.autorizar("~", true)).toThrow(/pasta pessoal/);
  });

  it("atalho (symlink) não serve para escapar da pasta", () => {
    symlinkSync(join(casa, ".ssh"), join(trabalho, "atalho"));
    expect(p.decidir("ler", p.resolver("atalho/id_ed25519")).tipo).toBe("negar");
  });

  it("caminho relativo começa na primeira pasta autorizada; ~ é a pasta pessoal", () => {
    expect(p.resolver("sub/a.txt")).toBe(join(trabalho, "sub", "a.txt"));
    expect(p.resolver("~/Trabalho/a.txt")).toBe(join(trabalho, "a.txt"));
  });
});
