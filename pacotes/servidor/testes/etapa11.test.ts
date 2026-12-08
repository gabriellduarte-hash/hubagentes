/**
 * Etapa 11: numa etapa de verdade, o agente vê as skills dele nas instruções, recebe a ferramenta
 * usar_skill e carrega o passo a passo quando precisa. O servidor MCP do hub tem a mesma ferramenta.
 */
import { join } from "node:path";
import { comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { criarServidorMcp } from "../src/ferramentas";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

/** Um modelo de mentira que segue um roteiro de ferramentas e guarda o que recebeu. */
function modelo(roteiro: { nome: string; argumentos: Record<string, unknown> }[], final: string) {
  const chamadas: { sistema: string; ferramentas: string[]; resultados: string[] }[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as { messages: { role: string; content: string | null }[]; tools?: { function: { name: string } }[] };
    if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    chamadas.push({ sistema: String(corpo.messages[0]?.content), ferramentas: corpo.tools.map((t) => t.function.name), resultados });
    const passo = roteiro[resultados.length];
    const mensagem = passo
      ? { content: null, tool_calls: [{ id: `c${resultados.length}`, type: "function", function: { name: passo.nome, arguments: JSON.stringify(passo.argumentos) } }] }
      : { content: final };
    return Response.json({ model: "m", choices: [{ message: mensagem }] });
  }) as typeof fetch;
  return { buscar, chamadas };
}

async function rodar(m: ReturnType<typeof modelo>, mudarAgente?: (a: { arquetipo: string }) => object) {
  const armazem = armazemDeTeste();
  if (mudarAgente) {
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "agentes", base: r.revisoes.agentes ?? 0, valor: r.espaco.agentes.map((a) => ({ ...a, ...mudarAgente(a) })) }]);
  }
  const casa = pastaTemporaria();
  const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(join(casa, ".dados"), casa), pastaSaidas: pastaTemporaria(), buscar: m.buscar, esperas: [0, 0] });
  await ia.conectar("groq", "gsk_x");
  let n = 0;
  armazem.transacao((r) => {
    const tarefa = r.espaco.tarefas.find((t) => t.id === TAREFA.id)!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno, agentes: r.espaco.agentes };
    return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Organize os e-mails.") }, resultado: undefined };
  });
  await Promise.all(ia.rodar());
  return armazem;
}

describe("Etapa 11: as skills numa etapa", () => {
  it("o Dot vê as skills dele, recebe usar_skill e carrega o passo a passo e um arquivo de apoio", async () => {
    const m = modelo(
      [
        { nome: "usar_skill", argumentos: { nome: "email-profissional" } },
        { nome: "usar_skill", argumentos: { nome: "email-profissional", arquivo: "modelos.md" } },
      ],
      "Triagem feita.",
    );
    const armazem = await rodar(m);
    const primeira = m.chamadas[0]!;
    expect(primeira.sistema).toContain("## Suas skills");
    expect(primeira.sistema).toContain("- email-profissional:");
    expect(primeira.ferramentas).toContain("usar_skill");
    const ultima = m.chamadas.at(-1)!;
    expect(ultima.resultados[0]).toMatch(/^# Skill: email-profissional\n\n# E-mail profissional/);
    expect(ultima.resultados[1]).toMatch(/# Modelos de e-mail/);
    const usos = armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.tipo === "ferramenta" && e.dados?.ferramenta === "usar_skill");
    expect(usos.map((e) => e.texto)).toEqual(["Usou a skill E-mail profissional", "Usou a skill E-mail profissional (modelos.md)"]);
    expect(usos[0]!.dados).toMatchObject({ ok: true, skill: "email-profissional" });
  });

  it("pedir uma skill que não é do agente falha com a lista das dele", async () => {
    const m = modelo([{ nome: "usar_skill", argumentos: { nome: "investigacao-de-erro" } }], "Feito sem ela.");
    await rodar(m);
    expect(m.chamadas.at(-1)!.resultados[0]).toMatch(/"investigacao-de-erro" não é uma das suas skills\. As suas: email-profissional, resumo-executivo\./);
  });

  it("sem nenhuma skill (todas desligadas), nem a seção nem a ferramenta", async () => {
    const m = modelo([], "Feito.");
    await rodar(m, (a) => (a.arquetipo === "assistente-geral" ? { skills: { fora: ["email-profissional", "resumo-executivo"] } } : {}));
    expect(m.chamadas[0]!.sistema).not.toContain("Suas skills");
    expect(m.chamadas[0]!.ferramentas).not.toContain("usar_skill");
  });
});

describe("Etapa 11: usar_skill pelo MCP do hub", () => {
  it("devolve o passo a passo, e diz quais existem quando o nome não bate", async () => {
    const [doCliente, doServidor] = InMemoryTransport.createLinkedPair();
    await criarServidorMcp({ armazem: armazemDeTeste(), catalogo, pastaSaidas: pastaTemporaria() }).connect(doServidor);
    const cliente = new Client({ name: "cliente-de-teste", version: "1.0.0" });
    await cliente.connect(doCliente);
    const chamar = async (args: Record<string, unknown>) => {
      const r = await cliente.callTool({ name: "usar_skill", arguments: args });
      return { texto: (r.content as { text: string }[]).map((c) => c.text).join("\n"), erro: r.isError === true };
    };
    const ok = await chamar({ nome: "resumo-executivo" });
    expect(ok.texto).toMatch(/^# Skill: resumo-executivo/);
    const erro = await chamar({ nome: "nada" });
    expect(erro.erro).toBe(true);
    expect(erro.texto).toMatch(/Não há uma skill "nada"\. As instaladas: .*pesquisa-com-fontes/);
  });
});
