import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterAll, describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { mudarConfig } from "../src/integracoes";
import { criarClientesMcp } from "../src/mcp-cliente";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

type Corpo = { messages: { role: string; content: string | null }[] };

/** A IA de mentira: chama a ferramenta do roteiro e entrega com o resultado. */
function iaFalsa(chamada: { nome: string; argumentos: Record<string, unknown> }) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    if (String(url).includes("api.github")) return new Response("?", { status: 500 });
    const corpo = JSON.parse(String(init?.body)) as Corpo;
    const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
    if (pedido.includes("Responda apenas com a palavra: pronto")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    const message = resultados.length
      ? { content: `Resultado: ${resultados[0]}` }
      : { content: null, tool_calls: [{ id: "c0", type: "function", function: { name: chamada.nome, arguments: JSON.stringify(chamada.argumentos) } }] };
    return Response.json({ model: "openai/gpt-oss-120b", choices: [{ message }] });
  }) as typeof fetch;
}

function abrir(armazem: Armazem) {
  let n = 0;
  armazem.transacao((r) => {
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `i-${++n}`, catalogo, tarefa: r.espaco.tarefas.find((t) => t.id === TAREFA.id) ?? TAREFA, caderno: r.espaco.caderno };
    return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Mande o resumo para a Márcia.") }, resultado: undefined };
  });
}

const esperarPedido = async (ia: ReturnType<typeof criarIa>) => {
  for (let i = 0; i < 200; i++) {
    const [p] = Object.values(ia.estado().pedidos);
    if (p) return p;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("nenhum pedido de permissão");
};

function montar(buscar: typeof fetch, extra: Partial<Parameters<typeof criarIa>[0]> = {}) {
  const armazem = armazemDeTeste();
  const cofre = criarCofre(pastaTemporaria(), "arquivo");
  const ia = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0], ...extra });
  return { armazem, ia, cofre };
}

const entrega = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega")?.texto;

describe("e-mail com envio de verdade (etapa 8)", () => {
  const enviados: Record<string, unknown>[] = [];
  const criarTransporte = () => ({ verify: async () => true, sendMail: async (m: Record<string, unknown>) => (enviados.push(m), { messageId: "x" }) });

  for (const aprovar of [true, false]) {
    it(aprovar ? "envia só depois da aprovação, que mostra a mensagem" : "negado: nada sai", async () => {
      enviados.length = 0;
      const { armazem, ia, cofre } = montar(iaFalsa({ nome: "enviar_email", argumentos: { para: "marcia@papelaria.com", assunto: "Resumo do dia", corpo: "3 e-mails urgentes." } }), { criarTransporte });
      await ia.conectar("groq", "gsk_x");
      mudarConfig(armazem.pasta, { email: { host: "smtp.exemplo.com", porta: 465, seguro: true, usuario: "eu@exemplo.com" } });
      cofre.guardar("email", "senha-de-app");
      abrir(armazem);
      const [promessa] = ia.rodar();
      const pedido = await esperarPedido(ia);
      expect(pedido).toMatchObject({ ferramenta: "enviar_email", acao: "enviar", caminho: "marcia@papelaria.com" });
      expect(pedido.detalhe).toContain("Assunto: Resumo do dia");
      expect(enviados).toHaveLength(0);
      ia.responder(TAREFA.id, pedido.id, aprovar);
      await promessa;
      if (aprovar) {
        expect(enviados).toEqual([expect.objectContaining({ to: "marcia@papelaria.com", subject: "Resumo do dia", from: "eu@exemplo.com" })]);
        expect(entrega(armazem)).toContain("E-mail enviado para marcia@papelaria.com");
      } else {
        expect(enviados).toHaveLength(0);
        expect(entrega(armazem)).toMatch(/não aprovou o envio/);
      }
    });
  }
});

describe("D53: envio aprovado ao agendar", () => {

  for (const caso of [
    { nome: "no horário, para o endereço aprovado: sai sem perguntar", gatilho: "agendamento" as const, para: "marcia@papelaria.com", pergunta: false },
    { nome: "no horário, para outro endereço: pergunta", gatilho: "agendamento" as const, para: "outra@papelaria.com", pergunta: true },
    { nome: "execução manual da mesma tarefa: pergunta", gatilho: "manual" as const, para: "marcia@papelaria.com", pergunta: true },
  ]) {
    it(caso.nome, async () => {
      // Cada caso com a sua caixa de saída: as etapas seguintes da tarefa continuam rodando depois.
      const enviados: Record<string, unknown>[] = [];
      const criarTransporte = () => ({ verify: async () => true, sendMail: async (m: Record<string, unknown>) => (enviados.push(m), { messageId: "x" }) });
      const { armazem, ia, cofre } = montar(iaFalsa({ nome: "enviar_email", argumentos: { para: caso.para, assunto: "Posts de Natal", corpo: "Seguem os posts." } }), { criarTransporte });
      await ia.conectar("groq", "gsk_x");
      mudarConfig(armazem.pasta, { email: { host: "smtp.exemplo.com", porta: 465, seguro: true, usuario: "eu@exemplo.com" } });
      cofre.guardar("email", "senha-de-app");
      const tarefa = { ...TAREFA, envio_aprovado: { para: ["marcia@papelaria.com"], em: new Date().toISOString() } };
      const r = armazem.retrato();
      armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas!, valor: [tarefa] }]);
      let n = 0;
      armazem.transacao((atual) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `a-${++n}`, catalogo, tarefa, caderno: atual.espaco.caderno };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx, caso.gatilho, new Date()), ctx, "Os posts de Natal.") }, resultado: undefined };
      });
      const [promessa] = ia.rodar();
      if (caso.pergunta) {
        const pedido = await esperarPedido(ia);
        expect(pedido).toMatchObject({ ferramenta: "enviar_email", caminho: caso.para });
        ia.responder(TAREFA.id, pedido.id, false);
        await promessa;
        expect(enviados).toHaveLength(0);
      } else {
        await promessa;
        expect(Object.keys(ia.estado().pedidos)).toHaveLength(0);
        expect(enviados).toEqual([expect.objectContaining({ to: "marcia@papelaria.com", subject: "Posts de Natal" })]);
        const uso = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "ferramenta");
        expect(uso?.texto).toContain("como você aprovou ao agendar");
      }
    });
  }
});

describe("GitHub (etapa 8)", () => {
  it("ler é direto; abrir issue pede aprovação e manda o pedido certo", async () => {
    const chamadas: { metodo: string; url: string; corpo?: unknown }[] = [];
    const modelo = iaFalsa({ nome: "github", argumentos: { acao: "criar_issue", repo: "gabriel/hubagentes", titulo: "Erro no resumo", texto: "O total veio errado." } });
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).startsWith("https://api.github.com")) {
        chamadas.push({ metodo: init?.method ?? "GET", url: String(url), corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
        return Response.json({ number: 42, html_url: "https://github.com/gabriel/hubagentes/issues/42" });
      }
      return modelo(url, init);
    }) as typeof fetch;
    // As receitas da papelaria não têm github: aqui, a primeira parte passa a ser de revisão (que tem).
    const { armazem, ia, cofre } = montar(buscar);
    await ia.conectar("groq", "gsk_x");
    cofre.guardar("github_api", "ghp_teste");
    const r = armazem.retrato();
    armazem.aplicar([
      {
        secao: "tarefas",
        base: r.revisoes.tarefas!,
        valor: r.espaco.tarefas.map((t) => ({ ...t, fluxo: { ...t.fluxo, nos: t.fluxo.nos.map((n) => (n.tipo === "parte" && n.receita === "assistente-geral" ? { ...n, receita: "revisor-qualidade" } : n)) } })),
      },
    ]);
    abrir(armazem);
    const [promessa] = ia.rodar();
    const pedido = await esperarPedido(ia);
    expect(pedido).toMatchObject({ ferramenta: "github", caminho: "gabriel/hubagentes" });
    expect(chamadas).toHaveLength(0);
    ia.responder(TAREFA.id, pedido.id, true);
    await promessa;
    expect(chamadas).toEqual([{ metodo: "POST", url: "https://api.github.com/repos/gabriel/hubagentes/issues", corpo: { title: "Erro no resumo", body: "O total veio errado." } }]);
    expect(entrega(armazem)).toContain("Issue #42 aberta");
  });
});

describe("cliente MCP (etapa 8)", () => {
  const pasta = pastaTemporaria();
  const mcp = criarClientesMcp(pasta);
  afterAll(() => mcp.fechar());
  const script = join(fileURLToPath(new URL(".", import.meta.url)), "servidor-mcp-teste.mjs");

  it("conecta a um servidor por comando, lista e chama as ferramentas", async () => {
    expect(await mcp.adicionar({ nome: "teste", tipo: "stdio", comando: process.execPath, args: [script], confiavel: false })).toBe(1);
    const [f] = await mcp.ferramentas();
    expect(f?.ferramenta).toMatchObject({ id: "mcp__teste__eco", acesso: "externo" });
    expect(f?.ferramenta.esquema).toMatchObject({ type: "object", properties: { texto: { type: "string" } } });
    expect(await mcp.chamar("mcp__teste__eco", { texto: "oi" })).toBe("eco: oi");
    await expect(mcp.adicionar({ nome: "Nome Ruim", tipo: "stdio", comando: "x", confiavel: false })).rejects.toThrow(/nome curto/);
  });

  it("a IA da parte usa a ferramenta de fora depois de a pessoa permitir", async () => {
    const { armazem, ia } = montar(iaFalsa({ nome: "mcp__teste__eco", argumentos: { texto: "do Dot" } }), { mcp });
    await ia.conectar("groq", "gsk_x");
    abrir(armazem);
    const [promessa] = ia.rodar();
    const pedido = await esperarPedido(ia);
    expect(pedido).toMatchObject({ ferramenta: "mcp__teste__eco", acao: "executar", caminho: "servidor MCP teste" });
    ia.responder(TAREFA.id, pedido.id, true);
    await promessa;
    expect(entrega(armazem)).toBe("Resultado: eco: do Dot");
  });
});
