/**
 * D114: o hub de ponta a ponta pelo painel (HTTP) e pelo MCP, com uma IA de mentira no formato da
 * OpenAI (nenhuma rede, nenhuma IA de verdade), e os gatilhos que rodam o plano guardado.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { EventoDaSessao, PlanoDaSessao, Sessao } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { Banco } from "../src/banco";
import { criarGatilhos } from "../src/gatilhos";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarPermissoes } from "../src/permissoes";
import { pastaTemporaria } from "./apoio";

type Corpo = { messages: { role: string; content: string | null }[] };

/** Uma IA no formato da OpenAI (o Mistral): o teste de conexão, o plano na conversa e a entrega na etapa. */
function iaFalsa(pedidos: string[]) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "mistral-small-latest" }] });
    const corpo = JSON.parse(String(init?.body)) as Corpo;
    const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
    pedidos.push(pedido);
    const responder = (content: string) => Response.json({ model: "mistral-small-latest", choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
    if (pedido.includes("Responda apenas com a palavra: pronto") || pedido.includes("Responda: ok")) return responder("pronto");
    if (pedido.includes("## A mensagem nova")) {
      return responder('<plano>{"titulo":"Planilha de vendas","resumo":"Crio a planilha com dados fictícios.","quando":"","etapas":[{"titulo":"Criar a planilha","descricao":"Crio vendas.csv com dados fictícios."}]}</plano>');
    }
    return responder("Criei vendas.csv na pasta da conversa, com 12 meses de dados fictícios.");
  }) as typeof fetch;
}

/** Espera uma condição numa leitura assíncrona (o hub trabalha em segundo plano). */
async function esperar<T>(ler: () => Promise<T>, pronto: (v: T) => boolean, ms = 8000): Promise<T> {
  const fim = Date.now() + ms;
  for (;;) {
    const v = await ler();
    if (pronto(v)) return v;
    if (Date.now() > fim) throw new Error(`não chegou: ${JSON.stringify(v).slice(0, 1500)}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

const abertos: { fechar(): Promise<void> }[] = [];
afterEach(async () => {
  for (const a of abertos.splice(0)) await a.fechar();
});

async function hubComIa(extra: Partial<Parameters<typeof iniciarServidor>[0]> = {}) {
  const pedidos: string[] = [];
  const casa = pastaTemporaria();
  const hub = await iniciarServidor({ dados: join(casa, ".hubagentes"), porta: 0, agendar: false, pastaSaidas: join(casa, "Documentos", "hubagentes"), buscar: iaFalsa(pedidos), esperasIa: [0, 0], ...extra });
  abertos.push(hub);
  const post = async (caminho: string, corpo: unknown = {}) => {
    const r = await fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
  };
  const conversa = async (id: string) => (await (await fetch(`${hub.url}/api/sessoes/${id}`)).json()) as { sessao: Sessao; eventos: EventoDaSessao[]; pasta: string };
  expect((await post("/api/ia/conectar", { provedor: "mistral", chave: "chave-falsa" })).status).toBe(200);
  return { hub, post, conversa, pedidos, casa };
}

describe("D114: o painel (HTTP)", () => {
  it("D117: /api/resumo conta o que rodou sozinho, sem chamar nenhuma IA", async () => {
    const casa = pastaTemporaria();
    const dados = join(casa, ".hubagentes");
    const banco = new Banco(dados);
    const em = (minuto: number) => `2026-12-20T08:${String(minuto).padStart(2, "0")}:00.000Z`;
    const tarefa = (id: string, motivo: "agenda" | "voce", minuto: number) => {
      const sessao: Sessao = { id, titulo: `Tarefa ${id}`, criada_em: em(0), atualizada_em: em(minuto + 1), ativa: true, execucoes: 1, plano: "p1" };
      banco.gravarSessao(sessao);
      banco.acrescentar(id, { tipo: "execucao", execucao: `x-${id}`, n: 1, plano: "p1", motivo }, `${id}-1`, em(minuto));
      banco.acrescentar(id, { tipo: "fim", execucao: `x-${id}`, estado: "feita", ms: 60_000 }, `${id}-2`, em(minuto + 1));
    };
    tarefa("a", "agenda", 10);
    tarefa("b", "voce", 20);
    tarefa("c", "agenda", 30);
    banco.fechar();
    const { hub, pedidos } = await hubComIa({ dados });
    const antes = pedidos.length;
    const resumo = async (desde = "") => ((await (await fetch(`${hub.url}/api/resumo${desde ? `?desde=${encodeURIComponent(desde)}` : ""}`)).json()) as { linhas: { sessao: string; situacao: string }[] }).linhas;
    // A mais nova primeiro; a que a pessoa começou não conta.
    expect((await resumo()).map((l) => [l.sessao, l.situacao])).toEqual([
      ["c", "feita"],
      ["a", "feita"],
    ]);
    expect((await resumo(em(20))).map((l) => l.sessao)).toEqual(["c"]);
    expect(await resumo(em(40))).toEqual([]);
    expect(pedidos.length).toBe(antes);
  });

  it("conversa → plano → começar → feita, com o aviso ao vivo pelo SSE", async () => {
    const { hub, post, conversa } = await hubComIa();
    const avisos: string[] = [];
    const sse = new AbortController();
    void fetch(`${hub.url}/api/eventos`, { signal: sse.signal })
      .then(async (r) => {
        const leitor = r.body!.getReader();
        for (;;) {
          const { value, done } = await leitor.read();
          if (done) break;
          avisos.push(new TextDecoder().decode(value));
        }
      })
      .catch(() => undefined);
    abertos.push({ fechar: async () => sse.abort() });

    const { corpo } = await post("/api/sessoes", {});
    const id = (corpo.sessao as Sessao).id;
    expect((await post(`/api/sessoes/${id}/falar`, { texto: "Crie uma planilha de vendas fictícia" })).corpo).toEqual({ recado: false });
    const comPlano = await esperar(() => conversa(id), (c) => c.eventos.some((e) => e.tipo === "plano"));
    const plano = comPlano.eventos.find((e) => e.tipo === "plano");
    expect(plano?.tipo === "plano" && plano.plano.etapas.map((e) => e.titulo)).toEqual(["Criar a planilha"]);
    expect(comPlano.sessao.titulo).toBe("Planilha de vendas");

    // Trocar a IA do cartão e começar.
    const planoId = plano?.tipo === "plano" ? plano.plano.id : "";
    expect((await post(`/api/sessoes/${id}/ajustar`, { plano: planoId, etapa: "e1", ia: "mistral", modelo: "mistral-small-latest" })).status).toBe(200);
    expect((await post(`/api/sessoes/${id}/comecar`, { plano: planoId })).status).toBe(200);
    const fim = (await esperar(() => conversa(id), (c) => c.eventos.some((e) => e.tipo === "fim"))).eventos.find((e) => e.tipo === "fim");
    expect(fim).toMatchObject({ estado: "feita" });
    const final = await conversa(id);
    expect(final.eventos.find((e) => e.tipo === "etapa")).toMatchObject({ provedor: "mistral", modelo: "mistral-small-latest" });
    expect(final.eventos.find((e) => e.tipo === "entrega")).toMatchObject({ texto: expect.stringContaining("vendas.csv") });
    // Só os eventos novos, pelo ?desde=.
    const ultimo = final.eventos.at(-1)!.seq;
    expect(((await (await fetch(`${hub.url}/api/sessoes/${id}?desde=${ultimo}`)).json()) as { eventos: unknown[] }).eventos).toEqual([]);
    await esperar(async () => avisos.join(""), (t) => t.includes(`"sessoes":["${id}"]`));
    // Com a execução fechada, uma mensagem é conversa de novo (não recado).
    expect((await post(`/api/sessoes/${id}/falar`, { texto: "obrigado" })).corpo).toEqual({ recado: false });
  });

  it("?desde=&rev=: traz os eventos novos e os trocados no lugar (o plano ajustado)", async () => {
    const { hub, post, conversa } = await hubComIa();
    const { corpo } = await post("/api/sessoes", {});
    const id = (corpo.sessao as Sessao).id;
    await post(`/api/sessoes/${id}/falar`, { texto: "Crie uma planilha de vendas fictícia" });
    const antes = await esperar(() => conversa(id), (c) => c.eventos.some((e) => e.tipo === "plano"));
    const plano = antes.eventos.find((e) => e.tipo === "plano")!;
    const ultimo = antes.eventos.at(-1)!.seq;
    const ler = async (q: string) =>
      (await (await fetch(`${hub.url}/api/sessoes/${id}?${q}`)).json()) as { eventos: EventoDaSessao[]; trocados: EventoDaSessao[]; completo: boolean; rev: number; pasta: string };
    const { rev } = await ler(`desde=${ultimo}`);
    // Sem nada novo: nem eventos, nem trocados.
    expect(await ler(`desde=${ultimo}&rev=${rev}`)).toMatchObject({ eventos: [], trocados: [], completo: false });
    // Ajustar troca o evento do plano no lugar (o seq fica): ele volta em "trocados".
    const planoId = plano.tipo === "plano" ? plano.plano.id : "";
    expect((await post(`/api/sessoes/${id}/ajustar`, { plano: planoId, etapa: "e1", ia: "mistral", modelo: "mistral-small-latest" })).status).toBe(200);
    const depois = await ler(`desde=${ultimo}&rev=${rev}`);
    expect(depois.completo).toBe(false);
    expect(depois.rev).toBeGreaterThan(rev);
    expect(depois.trocados).toEqual([expect.objectContaining({ id: plano.id, seq: plano.seq, tipo: "plano" })]);
    const trocado = depois.trocados[0]!;
    expect(trocado.tipo === "plano" && trocado.plano.etapas[0]).toMatchObject({ ia: "mistral", modelo: "mistral-small-latest" });
    // Uma revisão que o hub não conhece (ele reiniciou): manda tudo de novo.
    expect(await ler(`desde=${ultimo}&rev=${depois.rev + 1000}`)).toMatchObject({ completo: true, trocados: [] });
    expect((await ler(`desde=${ultimo}&rev=${depois.rev + 1000}`)).eventos.length).toBe(antes.eventos.length);
    expect(depois.pasta).toBe(antes.pasta);
  });

  it("D115: abre um arquivo da conversa no programa do computador, e baixa o log", async () => {
    const aberto: [string, boolean][] = [];
    const { hub, post, conversa } = await hubComIa({ abrirArquivo: async (caminho, { mostrar }) => void aberto.push([caminho, mostrar]) });
    const { sessao } = (await post("/api/sessoes")).corpo as { sessao: Sessao };
    await post(`/api/sessoes/${sessao.id}/falar`, { texto: "Crie uma planilha de vendas" });
    const c = await esperar(() => conversa(sessao.id), (x) => x.eventos.some((e) => e.tipo === "plano"));
    const plano = c.eventos.find((e) => e.tipo === "plano");
    await post(`/api/sessoes/${sessao.id}/comecar`, { plano: plano?.tipo === "plano" ? plano.plano.id : "" });
    const { pasta } = await esperar(() => conversa(sessao.id), (x) => x.eventos.some((e) => e.tipo === "fim"));
    writeFileSync(join(pasta, "vendas.csv"), "mes,valor\n");
    writeFileSync(join(pasta, "rodar.ps1"), "echo oi");
    expect((await post("/api/arquivo/abrir", { sessao: sessao.id, caminho: "vendas.csv" })).corpo).toEqual({ ok: true, mostrou: false, nome: "vendas.csv" });
    expect((await post("/api/arquivo/abrir", { sessao: sessao.id, caminho: "rodar.ps1" })).corpo).toMatchObject({ mostrou: true });
    await post("/api/arquivo/abrir", { sessao: sessao.id, caminho: "vendas.csv", mostrar: true });
    await post("/api/arquivo/abrir", { sessao: sessao.id, caminho: "" });
    expect(aberto.map(([p, m]) => [p.slice(pasta.length + 1), m])).toEqual([
      ["vendas.csv", false],
      ["rodar.ps1", true],
      ["vendas.csv", true],
      ["", false],
    ]);
    expect(await post("/api/arquivo/abrir", { sessao: sessao.id, caminho: "nao-tem.pdf" })).toMatchObject({ status: 400, corpo: { erro: expect.stringContaining("Não achei") } });
    const log = await fetch(`${hub.url}/api/sessoes/${sessao.id}/log`);
    expect(log.headers.get("content-disposition")).toContain("attachment");
    expect(await log.text()).toMatch(/Crie uma planilha de vendas[\s\S]*Execução #1[\s\S]*Criei vendas\.csv/);
    expect((await post(`/api/sessoes/${sessao.id}/mudar`, { liberada: true })).corpo).toMatchObject({ sessao: { liberada: true } });
  });

  it("o seletor de pasta: lista, cria e recusa as protegidas", async () => {
    const { hub, post, casa } = await hubComIa();
    mkdirSync(join(casa, "Projetos"));
    const lista = (await (await fetch(`${hub.url}/api/pastas?caminho=${encodeURIComponent(casa)}`)).json()) as { pastas: { nome: string }[] };
    expect(lista.pastas.map((p) => p.nome)).toContain("Projetos");
    expect(lista.pastas.map((p) => p.nome)).not.toContain(".hubagentes");
    expect((await post("/api/pastas/criar", { pai: join(casa, "Projetos"), nome: "Vendas" })).corpo).toEqual({ caminho: join(casa, "Projetos", "Vendas") });
    expect((await post("/api/pastas/criar", { pai: casa, nome: "a/b" })).status).toBe(400);
    expect((await fetch(`${hub.url}/api/pastas?caminho=${encodeURIComponent(join(casa, ".hubagentes"))}`)).status).toBe(403);
    // Uma conversa nessa pasta.
    const { corpo } = await post("/api/sessoes", { pasta: join(casa, "Projetos", "Vendas") });
    expect((corpo.sessao as Sessao).pasta).toBe(join(casa, "Projetos", "Vendas"));
    expect((await post("/api/sessoes", { pasta: join(casa, "nao-existe") })).status).toBe(400);
  });

  it("os arquivos: só os das pastas das conversas", async () => {
    const { hub, post, casa } = await hubComIa();
    const pasta = join(casa, "Trabalho");
    mkdirSync(pasta);
    writeFileSync(join(pasta, "nota.md"), "# Nota");
    writeFileSync(join(casa, "segredo.txt"), "não");
    await post("/api/sessoes", { pasta });
    expect((await fetch(`${hub.url}/api/arquivo/bruto?caminho=${encodeURIComponent(join(pasta, "nota.md"))}`)).status).toBe(200);
    expect((await fetch(`${hub.url}/api/arquivo/bruto?caminho=${encodeURIComponent(join(casa, "segredo.txt"))}`)).status).toBe(403);
  });
});

describe("D114: o hub como servidor MCP", () => {
  it("outra IA lista, abre uma conversa, pede e começa o plano", async () => {
    const { hub } = await hubComIa();
    const cliente = new Client({ name: "teste", version: "1.0.0" });
    await cliente.connect(new StreamableHTTPClientTransport(new URL(`${hub.url}/mcp`)));
    abertos.push({ fechar: () => cliente.close() });
    const nomes = (await cliente.listTools()).tools.map((t) => t.name).sort();
    expect(nomes).toEqual(["abrir_hud", "comecar_plano", "listar_conversas", "mandar_mensagem", "nova_conversa", "parar", "responder_pedido", "ver_conversa"]);
    const texto = (r: unknown) => ((r as { content: { text: string }[] }).content ?? []).map((c) => c.text).join("\n");
    const nova = texto(await cliente.callTool({ name: "nova_conversa", arguments: { mensagem: "Crie uma planilha de vendas fictícia" } }));
    const id = /\b([0-9a-f-]{36})\b/.exec(nova)?.[1];
    expect(id).toBeDefined();
    const vista = await esperar(async () => texto(await cliente.callTool({ name: "ver_conversa", arguments: { id } })), (v) => v.includes("Criar a planilha"));
    expect(vista).toContain("Criar a planilha");
    expect(texto(await cliente.callTool({ name: "comecar_plano", arguments: { id } }))).toMatch(/[Cc]omeç/);
    expect(texto(await cliente.callTool({ name: "listar_conversas", arguments: {} }))).toContain('"Planilha de vendas"');
  });
});

describe("Etapa 50: o webhook pelo HTTP", () => {
  it("só com a chave; uma página de fora é recusada; texto puro e JSON começam a tarefa", async () => {
    const { hub, post, conversa } = await hubComIa();
    const { sessao } = (await post("/api/sessoes")).corpo as { sessao: Sessao };
    await post(`/api/sessoes/${sessao.id}/falar`, { texto: "Crie uma planilha de vendas" });
    const c = await esperar(() => conversa(sessao.id), (x) => x.eventos.some((e) => e.tipo === "plano"));
    const plano = c.eventos.find((e) => e.tipo === "plano");
    await post(`/api/sessoes/${sessao.id}/comecar`, { plano: plano?.tipo === "plano" ? plano.plano.id : "" });
    await esperar(() => conversa(sessao.id), (x) => x.eventos.some((e) => e.tipo === "fim"));
    const criado = await post("/api/gatilhos", { sessao: sessao.id, gatilho: { tipo: "webhook" } });
    const { id, chave } = criado.corpo.gatilho as { id: string; chave: string };
    expect(chave).toBeTruthy();
    const endereco = `${hub.url}/api/gatilhos/${id}/chamar`;
    const chamar = (corpo: string, cabecalhos: Record<string, string>) => fetch(endereco, { method: "POST", headers: cabecalhos, body: corpo });

    expect((await chamar("oi", {})).status).toBe(401);
    expect((await chamar("oi", { Authorization: `Bearer ${chave}`, Origin: "https://site-mau.exemplo" })).status).toBe(403);
    const r = await chamar("Pedido 42 chegou", { Authorization: `Bearer ${chave}`, "Content-Type": "text/plain" });
    expect(r.status).toBe(202);
    expect(((await r.json()) as { estado: string }).estado).toBe("comecou");
    const depois = await esperar(() => conversa(sessao.id), (x) => x.eventos.filter((e) => e.tipo === "fim").length === 2);
    const segunda = depois.eventos.filter((e) => e.tipo === "execucao")[1];
    expect(segunda).toMatchObject({ motivo: "gatilho", de_fora: true, detalhe: "Chamado pelo webhook, com este texto:\nPedido 42 chegou" });

    // JSON com "texto"; e a chave nova derruba a antiga.
    const nova = (await post(`/api/gatilhos/${id}/chave`)).corpo.chave as string;
    expect((await chamar(JSON.stringify({ texto: "x" }), { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" })).status).toBe(401);
    const j = await chamar(JSON.stringify({ texto: "Pedido 43" }), { Authorization: `Bearer ${nova}`, "Content-Type": "application/json" });
    expect(j.status).toBe(202);
    await esperar(() => conversa(sessao.id), (x) => x.eventos.some((e) => e.tipo === "execucao" && e.detalhe?.endsWith("Pedido 43")));
  });
});

describe("Etapa 51: \"Entregar em\" pelo HTTP", () => {
  it("os canais prontos; um destino ruim volta 400; null tira a entrega", async () => {
    const { hub, post, conversa } = await hubComIa();
    // Num hub sem conexões, nenhum canal está pronto.
    expect(await (await fetch(`${hub.url}/api/entregas`)).json()).toEqual({ email: false, slack: false, notion: false });
    const { sessao } = (await post("/api/sessoes")).corpo as { sessao: Sessao };
    await post(`/api/sessoes/${sessao.id}/falar`, { texto: "Crie uma planilha de vendas" });
    const c = await esperar(() => conversa(sessao.id), (x) => x.eventos.some((e) => e.tipo === "plano"));
    const ev = c.eventos.find((e) => e.tipo === "plano");
    const plano = ev?.tipo === "plano" ? ev.plano.id : "";
    const ruim = await post(`/api/sessoes/${sessao.id}/entregar`, { plano, entregar: { canal: "email", para: "sem-arroba" } });
    expect(ruim.status).toBe(400);
    expect(ruim.corpo.erro).toMatch(/endereços de e-mail/);
    const bom = await post(`/api/sessoes/${sessao.id}/entregar`, { plano, entregar: { canal: "notion", para: "Relatórios" } });
    expect(bom.status).toBe(200);
    // O que a pessoa escolhe chega marcado como dela.
    expect((bom.corpo.plano as PlanoDaSessao).etapas.at(-1)).toMatchObject({ id: "entrega", entrega: { canal: "notion", para: "Relatórios", pessoa: true } });
    const sem = await post(`/api/sessoes/${sessao.id}/entregar`, { plano, entregar: null });
    expect((sem.corpo.plano as PlanoDaSessao).etapas.some((e) => e.entrega)).toBe(false);
  });
});

describe("D114: os gatilhos", () => {
  function montar() {
    const casa = pastaTemporaria();
    const banco = new Banco(join(casa, ".hubagentes"));
    abertos.push({ fechar: async () => banco.fechar() });
    const rodadas: { sessao: string; detalhe: string }[] = [];
    let agora = new Date(2026, 11, 19, 10, 0);
    const gatilhos = criarGatilhos({
      banco,
      permissoes: criarPermissoes(join(casa, ".hubagentes"), casa),
      rodar: (sessao, _motivo, detalhe) => (rodadas.push({ sessao, detalhe }), `x${rodadas.length}`),
      git: async () => "abc123 primeira\n",
      agora: () => agora,
    });
    const sessao = (id: string) =>
      banco.gravarSessao({ id, titulo: id, criada_em: agora.toISOString(), atualizada_em: agora.toISOString(), ativa: true, execucoes: 0, plano: "p1" });
    return { casa, banco, gatilhos, rodadas, sessao, passar: (ms: number) => (agora = new Date(agora.getTime() + ms)) };
  }

  it("arquivo: a primeira olhada só anota; um arquivo novo que combina roda o plano guardado", async () => {
    const { casa, gatilhos, rodadas, sessao } = montar();
    const pasta = join(casa, "Entrada");
    mkdirSync(pasta);
    writeFileSync(join(pasta, "antigo.csv"), "a");
    sessao("s1");
    const g = gatilhos.criar("s1", { tipo: "arquivo", pasta, padrao: "*.csv" });
    expect(await gatilhos.conferir()).toEqual([]);
    writeFileSync(join(pasta, "nota.txt"), "não combina");
    expect(await gatilhos.conferir()).toEqual([]);
    writeFileSync(join(pasta, "vendas.csv"), "mes,valor");
    // D122: um arquivo que acabou de mudar pode estar chegando: espera a próxima olhada.
    expect(await gatilhos.conferir()).toEqual([]);
    expect(await gatilhos.conferir()).toEqual(["x1"]);
    expect(rodadas[0]).toMatchObject({ sessao: "s1", detalhe: expect.stringContaining("vendas.csv") });
    // Pausado não roda.
    gatilhos.ativar(g.id, false);
    writeFileSync(join(pasta, "outro.csv"), "x");
    expect(await gatilhos.conferir()).toEqual([]);
  });

  it("um gatilho inválido é recusado com o motivo", () => {
    const { gatilhos, sessao } = montar();
    sessao("s1");
    expect(() => gatilhos.criar("s1", { tipo: "arquivo", pasta: "" })).toThrow(/pasta/);
    expect(() => gatilhos.criar("nao-existe", { tipo: "limite", falhas_acima_de: 3 })).toThrow();
  });
});
