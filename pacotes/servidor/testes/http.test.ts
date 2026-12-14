import { request } from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import type { Retrato } from "../src/armazem";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarCofre } from "../src/cofre";
import { readdirSync } from "node:fs";
import {
  comecarRodada,
  type ContextoVida,
  decidirAprovacao,
  entregarEtapa,
  receberEntrada,
  vidaNova,
} from "@hubagentes/nucleo";
import { armazemDeTeste, catalogo, pastaTemporaria, planta, TAREFA } from "./apoio";

const abertos: ServidorHub[] = [];
afterEach(async () => {
  await Promise.all(abertos.splice(0).map((s) => s.fechar()));
});

async function subir() {
  const armazem = armazemDeTeste();
  const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria() });
  abertos.push(hub);
  return { armazem, hub };
}

/** Requisição crua, para poder mandar Host e Origin falsos (o fetch não deixa). */
function cru(porta: number, caminho: string, cabecalhos: Record<string, string>) {
  return new Promise<number>((pronto, falha) => {
    const req = request({ host: "127.0.0.1", port: porta, path: caminho, headers: cabecalhos }, (res) => {
      res.resume();
      pronto(res.statusCode ?? 0);
    });
    req.on("error", falha);
    req.end();
  });
}

describe("servidor HTTP", () => {
  it("entrega o estado e aplica mudanças do HUD", async () => {
    const { hub } = await subir();
    const r = (await (await fetch(`${hub.url}/api/espaco`)).json()) as Retrato;
    expect(r.espaco.tarefas[0]?.id).toBe("emails");
    const resposta = await fetch(`${hub.url}/api/espaco`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mudancas: [{ secao: "caderno", base: r.revisoes.caderno, valor: { ...r.espaco.caderno, empresa: "Nova" } }],
      }),
    });
    const corpo = (await resposta.json()) as { conflitos: string[]; retrato: Retrato };
    expect(corpo.conflitos).toEqual([]);
    expect(corpo.retrato.espaco.caderno.empresa).toBe("Nova");
  });

  it("recusa Host e Origem de fora (proteção contra páginas maliciosas)", async () => {
    const { hub } = await subir();
    expect(await cru(hub.porta, "/api/espaco", { Host: `localhost:${hub.porta}` })).toBe(200);
    expect(await cru(hub.porta, "/api/espaco", { Host: `ataque.exemplo:${hub.porta}` })).toBe(403);
    expect(await cru(hub.porta, "/api/espaco", { Host: `localhost:${hub.porta}`, Origin: "https://ataque.exemplo" })).toBe(403);
    expect(await cru(hub.porta, "/api/espaco", { Host: `localhost:${hub.porta}`, Origin: hub.url })).toBe(200);
  });

  it("avisa por SSE quando o estado muda", async () => {
    const { hub } = await subir();
    const controle = new AbortController();
    const eventos = await fetch(`${hub.url}/api/eventos`, { signal: controle.signal });
    const leitor = eventos.body!.getReader();
    const decodificar = new TextDecoder();
    const proximo = async () => decodificar.decode((await leitor.read()).value);
    const primeiro = await proximo();
    const revisao = Number(/data: (\d+)/.exec(primeiro)?.[1]);

    const r = (await (await fetch(`${hub.url}/api/espaco`)).json()) as Retrato;
    await fetch(`${hub.url}/api/espaco`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mudancas: [{ secao: "vidas/emails", base: 0, valor: { eventos: [], rodadas: [] } }] }),
    });
    expect(await proximo()).toBe(`event: revisao\ndata: ${revisao + 1}\n\n`);
    expect(r.revisao).toBe(revisao);
    controle.abort();
  });

  it("execução concluída no painel (PATCH) também ganha arquivos no computador", async () => {
    const armazem = armazemDeTeste();
    const pastaSaidas = pastaTemporaria();
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas });
    abertos.push(hub);
    // O painel conduz a execução sozinho (modo manual) e manda a vida pronta.
    let n = 0;
    const ctx: ContextoVida = {
      agora: new Date(),
      novoId: () => `p-${++n}`,
      catalogo,
      tarefa: TAREFA,
      caderno: planta.caderno,
    };
    let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "e-mails");
    vida = entregarEtapa(vida, ctx, "triagem");
    vida = entregarEtapa(vida, ctx, "Para: a@x.com\nAssunto: Pedido\n\nOlá!");
    vida = entregarEtapa(vida, ctx, "| Quem | Valor |\n|---|---|\n| Lápis | R$ 1.840,00 |");
    vida = decidirAprovacao(vida, ctx, "revisar", "aprovar");
    const r = await fetch(`${hub.url}/api/espaco`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mudancas: [{ secao: "vidas/emails", base: 0, valor: vida }] }),
    });
    expect(r.status).toBe(200);
    const [pastaExecucao] = readdirSync(`${pastaSaidas}/E-mails do dia`);
    expect(readdirSync(`${pastaSaidas}/E-mails do dia/${pastaExecucao}`).sort()).toEqual([
      "Rascunhos aprovados.eml",
      "Resumo financeiro.csv",
      "Resumo financeiro.xlsx",
    ]);
    const fim = armazem.retrato().vidas.emails?.eventos.at(-1);
    expect(fim?.tipo).toBe("concluida");
    expect((fim?.dados?.arquivos as string[]).length).toBe(3);
  });

  it("D44: 'Enviar agora' manda o resultado com o assunto do pedido e deixa o envio registrado", async () => {
    const armazem = armazemDeTeste();
    const enviados: Record<string, unknown>[] = [];
    const criarTransporte = () => ({ verify: async () => true, sendMail: async (m: Record<string, unknown>) => (enviados.push(m), { messageId: "x" }) });
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), cofre: criarCofre(pastaTemporaria(), "arquivo"), criarTransporte });
    abertos.push(hub);
    let n = 0;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `s-${++n}`, catalogo, tarefa: TAREFA, caderno: planta.caderno };
    let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Liste o resumo financeiro e envie para marcia@papelaria.com");
    vida = entregarEtapa(vida, ctx, "triagem");
    vida = entregarEtapa(vida, ctx, "Para: a@x.com\nAssunto: Pedido\n\nOlá!");
    vida = entregarEtapa(vida, ctx, "| Quem | Valor |\n|---|---|\n| Lápis | R$ 1.840,00 |");
    vida = decidirAprovacao(vida, ctx, "revisar", "aprovar");
    const post = (caminho: string, corpo: unknown) =>
      fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    await fetch(`${hub.url}/api/espaco`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mudancas: [{ secao: "vidas/emails", base: 0, valor: vida }] }),
    });
    expect((await post("/api/email/conectar", { host: "smtp.gmail.com", porta: 465, seguro: true, usuario: "eu@gmail.com", senha: "abcd" })).status).toBe(200);
    const concluida = armazem.retrato().vidas.emails!.eventos.find((e) => e.tipo === "concluida")!;
    const planilha = (concluida.dados!.saidas as { no_id: string; formato: string }[]).find((x) => x.formato === "planilha")!;
    const r = await post("/api/email/enviar-saida", { tarefa: "emails", execucao_id: concluida.execucao_id, no_id: planilha.no_id, para: "marcia@papelaria.com" });
    expect(r.status).toBe(200);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toMatchObject({ to: "marcia@papelaria.com", subject: "Liste o resumo financeiro" });
    const nota = armazem.retrato().vidas.emails!.eventos.findLast((e) => e.tipo === "nota");
    expect(nota?.dados?.envio).toEqual({ execucao_id: concluida.execucao_id, no_id: planilha.no_id, para: "marcia@papelaria.com" });
  });

  it("porta ocupada vira mensagem clara, não um erro técnico", async () => {
    const { hub } = await subir();
    await expect(iniciarServidor({ armazem: armazemDeTeste(), catalogo, porta: hub.porta, agendar: false })).rejects.toThrow(
      `A porta ${hub.porta} já está em uso: talvez o hub já esteja rodando.`,
    );
  });

  it("fala MCP por HTTP, com sessão", async () => {
    const { hub, armazem } = await subir();
    const cliente = new Client({ name: "cliente-http", version: "1.0.0" });
    await cliente.connect(new StreamableHTTPClientTransport(new URL(`${hub.url}/mcp`)));
    const { tools } = await cliente.listTools();
    expect(tools).toHaveLength(12);
    const r = await cliente.callTool({ name: "iniciar_execucao", arguments: { tarefa: "emails" } });
    expect((r.content as { text: string }[])[0]?.text).toContain('esperando o material "E-mails do dia"');
    expect(armazem.retrato().vidas.emails?.eventos[0]?.texto).toBe("Execução #1, iniciada por cliente-http.");
    await cliente.close();
    expect(await cru(hub.porta, "/mcp", { Host: `localhost:${hub.porta}`, "mcp-session-id": "nao-existe" })).toBe(404);
  });
});

describe("MCP por stdio (como o Claude Code inicia)", () => {
  it("o processo responde e não suja a saída padrão", async () => {
    const armazem = armazemDeTeste();
    const lancador = fileURLToPath(new URL("../bin/hubagentes.mjs", import.meta.url));
    const transporte = new StdioClientTransport({
      command: process.execPath,
      args: [lancador, "mcp", "--dados", armazem.pasta],
      stderr: "pipe",
    });
    const cliente = new Client({ name: "teste-stdio", version: "1.0.0" });
    await cliente.connect(transporte);
    const r = await cliente.callTool({ name: "listar_tarefas", arguments: {} });
    expect((r.content as { text: string }[])[0]?.text).toContain('"E-mails do dia" (id: emails)');
    await cliente.close();
  }, 30_000);
});

describe("D53: o visualizador abre os arquivos da equipe", () => {
  it("lê da pasta dos resultados e das pastas liberadas; fora delas, recusa", async () => {
    const { mkdirSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { criarPermissoes } = await import("../src/permissoes");
    const saidas = pastaTemporaria();
    const liberada = pastaTemporaria();
    const fora = pastaTemporaria();
    mkdirSync(join(saidas, "Posts"), { recursive: true });
    writeFileSync(join(saidas, "Posts", "posts.md"), "# Posts\n\n- **Ceia** https://instagram.com/p/1");
    writeFileSync(join(liberada, "dados.csv"), "Mês;Total\nJan;10");
    writeFileSync(join(fora, "segredo.txt"), "não");
    mkdirSync(join(saidas, "Posts", "graficos"), { recursive: true });
    writeFileSync(join(saidas, "Posts", "graficos", "vendas.svg"), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(liberada, false);
    const hub = await iniciarServidor({ armazem: armazemDeTeste(), catalogo, porta: 0, agendar: false, pastaSaidas: saidas, permissoes, cofre: criarCofre(pastaTemporaria(), "arquivo") });
    try {
      const ver = (caminho: string, bruto = false) => fetch(`${hub.url}/api/arquivo${bruto ? "/bruto" : ""}?caminho=${encodeURIComponent(caminho)}`);
      const md = await ver(join(saidas, "Posts", "posts.md"));
      expect(md.status).toBe(200);
      expect(await md.json()).toMatchObject({ nome: "posts.md", texto: expect.stringContaining("**Ceia**") });
      expect(await (await ver(join(liberada, "dados.csv"))).json()).toMatchObject({ nome: "dados.csv" });
      const bruto = await ver(join(saidas, "Posts", "posts.md"), true);
      expect(bruto.headers.get("content-disposition")).toContain("posts.md");
      // D87: o gráfico abre como imagem (o visualizador mostra num <img>, pelo bruto).
      const svg = join(saidas, "Posts", "graficos", "vendas.svg");
      expect(await (await ver(svg)).json()).toMatchObject({ nome: "vendas.svg", texto: "", imagem: true });
      expect((await ver(svg, true)).headers.get("content-type")).toBe("image/svg+xml");
      expect((await ver(join(fora, "segredo.txt"))).status).toBe(403);
      expect((await ver(join(saidas, "..", "x.txt"))).status).toBe(403);
      expect((await ver("posts.md")).status).toBe(403);
      expect((await ver(join(saidas, "nao-existe.md"))).status).toBe(404);
    } finally {
      await hub.fechar();
    }
  });
});
