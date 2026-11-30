import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { VERSAO } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { Armazem, FORMATO_DO_BANCO } from "../src/armazem";
import { pastaTemporaria } from "./apoio";

const formato = (a: Armazem) => (a.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
const versaoGravada = (a: Armazem) => (a.db.prepare("SELECT valor FROM meta WHERE chave = 'versao_app'").get() as { valor: string }).valor;
const copias = (pasta: string) => {
  try {
    return readdirSync(join(pasta, "backups"));
  } catch {
    return [];
  }
};

describe("versões dos dados (D46)", () => {
  it("banco novo: já no formato atual, com a versão do app, sem cópia de segurança", () => {
    const pasta = pastaTemporaria();
    const a = new Armazem(pasta);
    expect(formato(a)).toBe(FORMATO_DO_BANCO);
    expect(versaoGravada(a)).toBe(VERSAO);
    expect(copias(pasta)).toEqual([]);
    a.db.close();
  });

  it("dados de uma versão anterior (ou de antes da D46): cópia antes, migração, e os dados continuam lá", () => {
    const pasta = pastaTemporaria();
    const a = new Armazem(pasta);
    a.substituir({ versao: 2, caderno: { empresa: "Papelaria Moema" } as never, agentes: [], tarefas: [] });
    a.db.exec("PRAGMA user_version = 0");
    a.db.prepare("UPDATE meta SET valor = '0.1.0' WHERE chave = 'versao_app'").run();
    a.db.close();
    const b = new Armazem(pasta);
    expect(formato(b)).toBe(FORMATO_DO_BANCO);
    expect(versaoGravada(b)).toBe(VERSAO);
    expect(copias(pasta)).toEqual([expect.stringMatching(/^espaco-0\.1\.0-.*\.db$/)]);
    expect(b.retrato().espaco.caderno.empresa).toBe("Papelaria Moema");
    // A cópia é um banco de verdade, com os dados de antes.
    const copia = new DatabaseSync(join(pasta, "backups", copias(pasta)[0]!), { readOnly: true });
    const caderno = copia.prepare("SELECT valor FROM secoes WHERE nome = 'caderno'").get() as { valor: string };
    expect(JSON.parse(caderno.valor).empresa).toBe("Papelaria Moema");
    copia.close();
    b.db.close();
  });

  it("guarda só as 5 cópias mais novas", () => {
    const pasta = pastaTemporaria();
    new Armazem(pasta).db.close();
    for (let i = 0; i < 7; i++) {
      const a = new Armazem(pasta);
      a.db.prepare("UPDATE meta SET valor = ? WHERE chave = 'versao_app'").run(`0.1.${i}`);
      a.db.close();
    }
    new Armazem(pasta).db.close();
    expect(copias(pasta).filter((n) => n.endsWith(".db"))).toHaveLength(5);
  });

  it("dados de uma versão mais nova: recusa, com o que fazer, e não mexe em nada", () => {
    const pasta = pastaTemporaria();
    const a = new Armazem(pasta);
    a.db.exec(`PRAGMA user_version = ${FORMATO_DO_BANCO + 1}`);
    a.db.close();
    expect(() => new Armazem(pasta)).toThrow(/versão mais nova do hubagentes .*Atualize o hubagentes\. Nada foi mexido\./);
    expect(copias(pasta)).toEqual([]);
  });
});
