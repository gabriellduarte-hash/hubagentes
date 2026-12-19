import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { caminhoDoAnexo, guardarAnexo, pastaDeAnexos } from "../src/anexos";
import { criarCofre } from "../src/cofre";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { mudarConfig } from "../src/integracoes";
import { criarPermissoes } from "../src/permissoes";
import { pastaTemporaria } from "./apoio";

type Corpo = { messages: { role: string; content: string | null }[] };
const DOCX = "Estudo de Caso_ Loja de Calçados Passo Certo.docx";
const ORIGINAL = new TextEncoder().encode("PK\u0003\u0004 bytes do docx original");

const abertos: ServidorHub[] = [];
afterEach(async () => {
  await Promise.all(abertos.splice(0).map((s) => s.fechar()));
});

describe("originais dos anexos guardados pelo hub (D35)", () => {
  it("guarda pelo SHA-256, sem repetir, e só acha o que existe", () => {
    const pasta = pastaTemporaria();
    const a = guardarAnexo(pasta, DOCX, ORIGINAL);
    const b = guardarAnexo(pasta, DOCX, ORIGINAL);
    expect(a).toEqual(b);
    expect(a.id).toMatch(/^[0-9a-f]{64}$/);
    expect(readdirSync(pastaDeAnexos(pasta))).toEqual([`${a.id}.docx`]);
    expect(readFileSync(caminhoDoAnexo(pasta, a.id, DOCX)!)).toEqual(Buffer.from(ORIGINAL));
    expect(caminhoDoAnexo(pasta, "../../etc/passwd", DOCX)).toBeUndefined();
    expect(caminhoDoAnexo(pasta, "0".repeat(64), DOCX)).toBeUndefined();
    // Extensão estranha não vira parte do nome do arquivo.
    const c = guardarAnexo(pasta, "nota.d/../x", new Uint8Array([1]));
    expect(readdirSync(pastaDeAnexos(pasta))).toContain(c.id);
  });

  it("POST /api/anexos recebe o arquivo cru, com o nome no cabeçalho", async () => {
    const dados = pastaTemporaria();
    const hub = await iniciarServidor({ dados, porta: 0, agendar: false, pastaSaidas: pastaTemporaria() });
    abertos.push(hub);
    const r = await fetch(`${hub.url}/api/anexos`, { method: "POST", headers: { "X-Nome": encodeURIComponent(DOCX) }, body: ORIGINAL });
    const corpo = (await r.json()) as { id: string; tamanho: number; nome: string };
    expect(r.status).toBe(200);
    expect(corpo).toMatchObject({ tamanho: ORIGINAL.length, nome: DOCX });
    expect(caminhoDoAnexo(dados, corpo.id, DOCX)).toBeDefined();
    expect((await fetch(`${hub.url}/api/anexos`, { method: "POST", body: ORIGINAL })).status).toBe(400);
    expect((await fetch(`${hub.url}/api/anexos`, { method: "POST", headers: { "X-Nome": "a.txt" }, body: "" })).status).toBe(400);
    expect((await fetch(`${hub.url}/api/anexos`, { method: "POST", headers: { "X-Nome": "a.txt", Origin: "https://outro.site" }, body: "x" })).status).toBe(403);
  });
});
