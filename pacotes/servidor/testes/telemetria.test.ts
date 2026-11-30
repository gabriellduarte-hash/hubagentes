import { VERSAO } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { FORMATO_DO_BANCO } from "../src/armazem";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarTelemetria, limparEvento } from "../src/telemetria";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

const DESTINO = { url: "https://eu.i.posthog.exemplo", chave: "phc_teste" };

describe("dados de uso (D48)", () => {
  const abertos: ServidorHub[] = [];
  afterEach(async () => {
    for (const h of abertos.splice(0)) await h.fechar();
  });

  it("só os campos previstos saem, só com valores do tipo certo; evento desconhecido não sai", () => {
    expect(limparEvento("execucao", { resultado: "concluida", nivel: "equipe", etapas: 3.4, segundos: 41, pedido: "Resumo do contrato", caminho: "C:\\Users\\x" })).toEqual({
      nome: "execucao",
      dados: { resultado: "concluida", nivel: "equipe", etapas: 3, segundos: 41 },
    });
    expect(limparEvento("ia_conectada", { tipo: "nuvem", provedor: "uma-ia-nova" })?.dados).toEqual({ tipo: "nuvem", provedor: "outra" });
    expect(limparEvento("pedido_feito", { texto: "segredo" })).toBeUndefined();
  });

  it("sem destino neste build, a coleta não existe: não registra nada e o painel recebe ativa: false", async () => {
    const armazem = armazemDeTeste();
    const t = criarTelemetria({ armazem, destino: { url: "", chave: "" } });
    expect(t.ativa).toBe(false);
    t.mudar({ ligada: true });
    t.registrar("app_aberto", { sistema: "linux", desktop: false });
    expect(t.ultimos()).toEqual([]);
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria() });
    abertos.push(hub);
    expect(await (await fetch(`${hub.url}/api/telemetria`)).json()).toEqual({ ativa: false });
  });

  it("com destino: desligado até a pessoa ligar; o lote vai anônimo, no formato do PostHog; desligar apaga a fila", async () => {
    const enviados: { url: string; corpo: { api_key: string; batch: { event: string; distinct_id: string; properties: Record<string, unknown> }[] } }[] = [];
    const buscar = (async (url: string, init?: RequestInit) => {
      enviados.push({ url: String(url), corpo: JSON.parse(String(init?.body)) });
      return Response.json({ status: 1 });
    }) as typeof fetch;
    const armazem = armazemDeTeste();
    expect((armazem.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(FORMATO_DO_BANCO);
    const t = criarTelemetria({ armazem, destino: DESTINO, buscar });
    t.registrar("app_aberto", { sistema: "linux", desktop: true });
    expect(t.ultimos()).toEqual([]); // ainda desligado
    t.mudar({ ligada: true, perguntado: true });
    t.registrar("envio", { resultado: "enviado", conta: "google", para: "marcia@papelaria.com" });
    expect(await t.enviar()).toBe(1);
    expect(enviados[0]!.url).toBe("https://eu.i.posthog.exemplo/batch/");
    expect(enviados[0]!.corpo.api_key).toBe("phc_teste");
    expect(enviados[0]!.corpo.batch).toEqual([
      expect.objectContaining({
        event: "envio",
        distinct_id: t.config().id,
        properties: { resultado: "enviado", conta: "google", versao: VERSAO, canal: "beta", $process_person_profile: false },
      }),
    ]);
    expect(JSON.stringify(enviados)).not.toContain("marcia");
    expect(t.ultimos()[0]).toMatchObject({ evento: "envio", enviado: true });
    t.registrar("app_aberto", { sistema: "linux", desktop: true });
    t.mudar({ ligada: false });
    expect(t.ultimos().filter((e) => !e.enviado)).toEqual([]);
    const antes = t.config().id;
    expect(t.novoId().id).not.toBe(antes);
    t.parar();
  });

  it("pelo hub: o painel liga, vê os eventos de verdade e só pode registrar o do primeiro uso", async () => {
    const armazem = armazemDeTeste();
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), destinoTelemetria: DESTINO, buscar: (async () => Response.json({})) as typeof fetch });
    abertos.push(hub);
    const post = (caminho: string, corpo: unknown) => fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    expect(await (await fetch(`${hub.url}/api/telemetria`)).json()).toMatchObject({ ativa: true, ligada: false, perguntado: false, eventos: [] });
    await post("/api/telemetria", { ligada: true, perguntado: true });
    await post("/api/telemetria/evento", { evento: "primeiro_uso", dados: { passo: "tavily", resultado: "conectado", chave: "tvly-segredo" } });
    await post("/api/telemetria/evento", { evento: "ia_conectada", dados: { tipo: "nuvem", provedor: "groq" } });
    const estado = (await (await fetch(`${hub.url}/api/telemetria`)).json()) as { ligada: boolean; eventos: { evento: string; dados: Record<string, unknown> }[] };
    expect(estado.ligada).toBe(true);
    expect(estado.eventos.map((e) => e.evento)).toEqual(["primeiro_uso"]);
    expect(estado.eventos[0]!.dados).toEqual({ passo: "tavily", resultado: "conectado" });
  });
});
