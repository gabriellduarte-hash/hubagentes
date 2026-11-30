import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PASTA_AGENTES_NATIVOS } from "@hubagentes/nucleo/node";
import { afterEach, describe, expect, it } from "vitest";

const executar = promisify(execFile);
const BIN = fileURLToPath(new URL("../bin/hubagentes.mjs", import.meta.url));
const pastas: string[] = [];
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

/** Roda `hubagentes validar` e devolve a saída e o código de saída. */
async function validar(...args: string[]) {
  try {
    const r = await executar(process.execPath, [BIN, "validar", ...args], { env: { ...process.env, HUBAGENTES_DADOS: "/nao/deve/ser/usada" } });
    return { codigo: 0, saida: r.stdout };
  } catch (erro) {
    const e = erro as { code: number; stdout: string };
    return { codigo: e.code, saida: e.stdout };
  }
}

/** Um pacote de fora feito a partir de um nativo, trocando o que for pedido. */
function copiaDoNativo(papel: string, manifesto: Record<string, unknown>, definicao: (texto: string) => string) {
  const pasta = mkdtempSync(join(tmpdir(), "hubagentes-validar-"));
  pastas.push(pasta);
  mkdirSync(join(pasta, "agent"));
  const original = JSON.parse(readFileSync(join(PASTA_AGENTES_NATIVOS, papel, "manifest.json"), "utf8"));
  const { readme: _r, $schema: _s, ...resto } = original;
  writeFileSync(join(pasta, "manifest.json"), JSON.stringify({ ...resto, ...manifesto }));
  writeFileSync(join(pasta, "agent/agent.yaml"), definicao(readFileSync(join(PASTA_AGENTES_NATIVOS, papel, "agent/agent.yaml"), "utf8")));
  return pasta;
}

describe("hubagentes validar (etapa 10)", () => {
  it("sem pasta, confere os 8 nativos e a equipe, sem tocar nos dados", async () => {
    const r = await validar();
    expect(r.codigo).toBe(0);
    expect(r.saida).toMatch(/ok {2}com\.hubagentes\.agent\.analista-dados 1\.0\.0 \(nativo\)/);
    expect(r.saida).toMatch(/equipe: 8 agentes/);
  }, 30_000);

  it("recusa um pacote de fora que copia um nativo, e aceita um especialista novo", async () => {
    const copia = copiaDoNativo("analista-dados", { id: "com.acme.agent.analista-dados", publisher: { id: "com.acme", name: "Acme" } }, (t) => t);
    const ruim = await validar(copia);
    expect(ruim.codigo).toBe(1);
    expect(ruim.saida).toMatch(/o papel "analista-dados" já é de com\.hubagentes\.agent\.analista-dados/);
    expect(ruim.saida).toMatch(/a capacidade dados\.analise já é de/);

    const novo = copiaDoNativo("analista-dados", { id: "com.acme.agent.analista-vendas", publisher: { id: "com.acme", name: "Acme" } }, (t) =>
      t
        .replace("id: analista-dados", "id: analista-vendas")
        .replace("nome: Byte", "nome: Vega")
        .replace(/capacidades:\n(  - .*\n)+/, "capacidades:\n  - vendas.analise\n"),
    );
    const bom = await validar(novo);
    expect(bom.saida).toMatch(/ok {2}com\.acme\.agent\.analista-vendas 1\.0\.0/);
    expect(bom.codigo).toBe(0);
  }, 30_000);
});
