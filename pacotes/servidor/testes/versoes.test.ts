import { VERSAO } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { Banco, FORMATO_DO_HUB } from "../src/banco";
import { type EstadoAtualizacao, iniciarServidor, type ServidorHub } from "../src/http";
import { pastaTemporaria } from "./apoio";

const formato = (b: Banco) => (b.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;

describe("D114: o banco das conversas (hub.db)", () => {
  it("banco novo: no formato atual; reabrir guarda as conversas e os eventos", () => {
    const pasta = pastaTemporaria();
    const a = new Banco(pasta);
    expect(formato(a)).toBe(FORMATO_DO_HUB);
    a.gravarSessao({ id: "s1", titulo: "Planilha", criada_em: "2026-12-19T10:00:00Z", atualizada_em: "2026-12-19T10:00:00Z", ativa: true, execucoes: 0 });
    a.acrescentar("s1", { tipo: "voce", texto: "Crie a planilha" }, "e1", "2026-12-19T10:00:01Z");
    a.fechar();
    const b = new Banco(pasta);
    expect(b.sessao("s1")?.titulo).toBe("Planilha");
    expect(b.eventos("s1").map((e) => [e.tipo, e.seq])).toEqual([["voce", 1]]);
    b.fechar();
  });

  it("dados de uma versão mais nova: recusa, com o que fazer, e não mexe em nada", () => {
    const pasta = pastaTemporaria();
    const a = new Banco(pasta);
    a.db.exec(`PRAGMA user_version = ${FORMATO_DO_HUB + 1}`);
    a.fechar();
    expect(() => new Banco(pasta)).toThrow(/versão mais nova do HUD de Criação\. Atualize o app\. Nada foi mexido\./);
  });
});

describe("a atualização do app, pelo hub (D46)", () => {
  const abertos: ServidorHub[] = [];
  afterEach(async () => {
    for (const h of abertos.splice(0)) await h.fechar();
  });

  it("fora do app desktop, não há atualização (atualiza-se pelo git)", async () => {
    const hub = await iniciarServidor({ dados: pastaTemporaria(), porta: 0, agendar: false, pastaSaidas: pastaTemporaria() });
    abertos.push(hub);
    expect(await (await fetch(`${hub.url}/api/atualizacao`)).json()).toMatchObject({ disponivel: false, versao_atual: VERSAO, canal: "beta" });
  });

  it("procurar pede ao app; instalar só com a versão pronta, e então o app instala", async () => {
    let estado: EstadoAtualizacao = { estado: "baixando", versao: "0.2.0-beta.2", progresso: 40 };
    let procurou = 0;
    let instalou = 0;
    const hub = await iniciarServidor({
      dados: pastaTemporaria(),
      porta: 0,
      agendar: false,
      pastaSaidas: pastaTemporaria(),
      atualizacao: { estado: () => estado, procurar: async () => void procurou++, instalar: () => void instalou++ },
    });
    abertos.push(hub);
    const post = (acao: string) => fetch(`${hub.url}/api/atualizacao/${acao}`, { method: "POST" });
    expect(await (await fetch(`${hub.url}/api/atualizacao`)).json()).toMatchObject({ disponivel: true, estado: "baixando", versao: "0.2.0-beta.2", progresso: 40 });
    await post("procurar");
    expect(procurou).toBe(1);
    const cedo = await post("instalar");
    expect(cedo.status).toBe(409);
    expect(instalou).toBe(0);
    estado = { estado: "pronta", versao: "0.2.0-beta.2" };
    expect((await post("instalar")).status).toBe(200);
    await new Promise((pronto) => setTimeout(pronto, 400));
    expect(instalou).toBe(1);
  });
});
