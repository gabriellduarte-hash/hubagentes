import { comecarRodada, type ContextoVida, necessidadesDaEtapa, receberEntrada, sugerirIa, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

/** Três IAs de mentira (Groq, Mistral, Gemini), cada uma diz quem fez. */
function tresIas() {
  const chamadas: { host: string; modelo: string; sistema: string; pedido: string }[] = [];
  const modelos: Record<string, string> = { "api.groq.com": "openai/gpt-oss-120b", "api.mistral.ai": "mistral-small-latest", "generativelanguage.googleapis.com": "gemini-2.5-flash" };
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const modelo = modelos[u.host] ?? "m";
    if (u.pathname.endsWith("/models")) return Response.json({ data: [{ id: modelo }], models: [{ name: `models/${modelo}`, supportedGenerationMethods: ["generateContent"] }] });
    const corpo = JSON.parse(String(init?.body)) as { model: string; messages: { role: string; content: string }[]; tools?: { function: { name: string } }[] };
    if (corpo.tools?.some((t) => t.function.name === "verificar") || !corpo.tools) return Response.json({ model: corpo.model, choices: [{ message: { content: "pronto" } }] });
    chamadas.push({ host: u.host, modelo: corpo.model, sistema: corpo.messages[0]!.content, pedido: corpo.messages[1]!.content });
    return Response.json({ model: corpo.model, choices: [{ message: { content: `Feito com ${u.host}.` } }] });
  }) as typeof fetch;
  return { buscar, chamadas };
}

const AGENTES = [
  { id: "nova", arquetipo: "estrategista", nome: "Nova", tom: {}, respostas: {}, regras: [] },
  { id: "patch", arquetipo: "desenvolvedor", nome: "Patch", tom: {}, respostas: {}, regras: [] },
  { id: "hex", arquetipo: "revisor-qualidade", nome: "Hex", tom: {}, respostas: {}, regras: [] },
];

const FLUXO: Tarefa = {
  id: "colab",
  nome: "Página de produto",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: new Date().toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "planejar", tipo: "agente", agente_id: "nova", tarefa: "Planeje a página.", motor: { provedor: "groq", modelo: "openai/gpt-oss-120b" } },
      { id: "implementar", tipo: "agente", agente_id: "patch", tarefa: "Implemente o plano e teste.", motor: { provedor: "mistral", modelo: "mistral-small-latest" } },
      { id: "revisar", tipo: "agente", agente_id: "patch", tarefa: "Revise o código.", motor: { provedor: "groq", modelo: "openai/gpt-oss-120b" } },
      { id: "hex", tipo: "agente", agente_id: "hex", tarefa: "" },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "planejar" },
      { de: "planejar", para: "implementar" },
      { de: "implementar", para: "revisar" },
      { de: "revisar", para: "hex" },
      { de: "hex", para: "resultado" },
    ],
  },
};

describe("a colaboração entre IAs (Etapa 21)", () => {
  it("planeja com uma, implementa com outra, revisa com a primeira, e o Hex revisa com uma terceira", async () => {
    const armazem = armazemDeTeste();
    const r = armazem.retrato();
    armazem.aplicar([
      { secao: "agentes", base: r.revisoes.agentes ?? 0, valor: [...r.espaco.agentes, ...AGENTES] },
      { secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [FLUXO] },
    ]);
    const { buscar, chamadas } = tresIas();
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
    await ia.conectar("groq", "gsk_a"); // a primeira conectada vira a IA da equipe
    await ia.conectar("mistral", "mis_b");
    await ia.conectar("gemini", "gem_c");
    const atual = armazem.retrato();
    expect(atual.espaco.caderno.motor_padrao?.provedor).toBe("groq");
    armazem.aplicar([{ secao: "caderno", base: atual.revisoes.caderno ?? 0, valor: { ...atual.espaco.caderno, politica: { revisao_independente: true } } }]);

    let n = 0;
    armazem.transacao((rr) => {
      const tarefa = rr.espaco.tarefas[0]!;
      const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: rr.espaco.caderno, agentes: rr.espaco.agentes };
      return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Uma página para o caderno A5.") }, resultado: undefined };
    });
    for (let i = 0; i < 10; i++) {
      const promessas = ia.rodar();
      if (!promessas.length) break;
      await Promise.all(promessas);
    }

    expect(chamadas.map((c) => c.host)).toEqual(["api.groq.com", "api.mistral.ai", "api.groq.com", "generativelanguage.googleapis.com"]);
    // A passagem é sempre pelo hub: quem implementa recebe o plano; quem revisa recebe a implementação.
    expect(chamadas[1]!.pedido).toContain("Feito com api.groq.com.");
    expect(chamadas[2]!.pedido).toContain("Feito com api.mistral.ai.");
    expect(chamadas[3]!.pedido).toContain("Feito com api.groq.com.");

    const vida = armazem.retrato().vidas.colab!;
    expect(vida.rodadas[0]!.estado).toBe("concluida");
    const passagens = vida.eventos.filter((e) => e.dados?.passagem);
    expect(passagens.map((e) => e.no_id)).toEqual(["implementar", "revisar", "hex"]);
    expect(passagens[0]!.texto).toMatch(/^Passagem pelo hub: o trabalho feito com Groq segue para Patch, com Mistral\. Foram o pedido, as entregas e o contexto \(\d+/);
    expect(passagens[2]!.texto).toMatch(/^Revisão independente: Groq fez o trabalho; a revisão vai com Gemini/);
    const usos = armazem.db.prepare("SELECT no_id, provedor FROM uso WHERE execucao_id IS NOT NULL ORDER BY id").all() as { no_id: string; provedor: string }[];
    expect(usos.map((u) => [u.no_id, u.provedor])).toEqual([
      ["planejar", "groq"],
      ["implementar", "mistral"],
      ["revisar", "groq"],
      ["hex", "gemini"],
    ]);
  });

  it("sem a revisão independente, o Hex fica com a IA dele (sem passagem registrada se for a mesma)", async () => {
    const armazem = armazemDeTeste();
    const r = armazem.retrato();
    const simples: Tarefa = {
      ...FLUXO,
      fluxo: {
        nos: [FLUXO.fluxo.nos[0]!, { id: "planejar", tipo: "agente", agente_id: "nova", tarefa: "Planeje." }, { id: "hex", tipo: "agente", agente_id: "hex", tarefa: "" }, FLUXO.fluxo.nos[5]!],
        ligacoes: [
          { de: "pedido", para: "planejar" },
          { de: "planejar", para: "hex" },
          { de: "hex", para: "resultado" },
        ],
      },
    };
    armazem.aplicar([
      { secao: "agentes", base: r.revisoes.agentes ?? 0, valor: [...r.espaco.agentes, ...AGENTES] },
      { secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [simples] },
    ]);
    const { buscar, chamadas } = tresIas();
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
    await ia.conectar("groq", "gsk_a");
    await ia.conectar("gemini", "gem_c");
    let n = 0;
    armazem.transacao((rr) => {
      const tarefa = rr.espaco.tarefas[0]!;
      const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: rr.espaco.caderno, agentes: rr.espaco.agentes };
      return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Um plano.") }, resultado: undefined };
    });
    for (let i = 0; i < 10; i++) {
      const promessas = ia.rodar();
      if (!promessas.length) break;
      await Promise.all(promessas);
    }
    expect(chamadas.map((c) => c.host)).toEqual(["api.groq.com", "api.groq.com"]);
    expect(armazem.retrato().vidas.colab!.eventos.some((e) => e.dados?.passagem)).toBe(false);
  });
});

describe("a sugestão de IA pela necessidade", () => {
  it("código vai para quem programa; material longo foge das janelas pequenas; economia para as grátis", () => {
    const dev = catalogo.get("desenvolvedor")!;
    const conectadas = ["ollama", "groq", "codex", "claude"] as const;
    expect(sugerirIa(necessidadesDaEtapa(dev), conectadas)).toMatchObject({ provedor: "codex", motivo: expect.stringContaining("código") });
    const pesquisador = catalogo.get("pesquisador")!;
    expect(sugerirIa(necessidadesDaEtapa(pesquisador, { tokens: 60_000 }), ["ollama", "groq"])?.provedor).toBe("groq");
    const dot = catalogo.get("assistente-geral")!;
    expect(sugerirIa(necessidadesDaEtapa(dot), ["claude", "gemini"])?.provedor).toBe("gemini");
    expect(sugerirIa(necessidadesDaEtapa(dev), ["codex"], ["codex"])).toBeUndefined();
  });
});
