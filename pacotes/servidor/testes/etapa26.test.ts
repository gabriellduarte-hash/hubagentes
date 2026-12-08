/**
 * Etapa 26: a mesma etapa em várias IAs (as versões em paralelo, só lendo), o Hex escolhendo com
 * uma IA de fora, e o histórico (Desempenho) que o hub usa ao escolher a IA.
 */
import { comecarRodada, type ContextoVida, FORA_NAS_VERSOES, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

const HOSTS: Record<string, string> = { "api.groq.com": "Groq", "api.mistral.ai": "Mistral", "generativelanguage.googleapis.com": "Gemini" };

/** Groq, Mistral e Gemini de mentira. Quem recebe o pedido de escolha responde com a linha "Escolhida: …". */
function tresIas() {
  const chamadas: { ia: string; pedido: string; ferramentas: string[] }[] = [];
  const modelos: Record<string, string> = { "api.groq.com": "openai/gpt-oss-120b", "api.mistral.ai": "mistral-small-latest", "generativelanguage.googleapis.com": "gemini-2.5-flash" };
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const modelo = modelos[u.host] ?? "m";
    if (u.pathname.endsWith("/models")) return Response.json({ data: [{ id: modelo }], models: [{ name: `models/${modelo}`, supportedGenerationMethods: ["generateContent"] }] });
    const corpo = JSON.parse(String(init?.body)) as { model: string; messages: { role: string; content: string }[]; tools?: { function: { name: string } }[] };
    if (corpo.tools?.some((t) => t.function.name === "verificar") || !corpo.tools) return Response.json({ model: corpo.model, choices: [{ message: { content: "pronto" } }] });
    const ia = HOSTS[u.host] ?? u.host;
    const pedido = corpo.messages[1]!.content;
    chamadas.push({ ia, pedido, ferramentas: corpo.tools.map((t) => t.function.name) });
    const texto = pedido.includes("Escolha a melhor versão")
      ? "Escolhida: a versão de Mistral, porque traz o preço.\n\nPlano da Mistral, completo."
      : `Plano da ${ia}.`;
    return Response.json({ model: corpo.model, choices: [{ message: { content: texto } }] });
  }) as typeof fetch;
  return { buscar, chamadas };
}

const AGENTES = [
  { id: "nova", arquetipo: "estrategista", nome: "Nova", tom: {}, respostas: {}, regras: [] },
  { id: "hex", arquetipo: "revisor-qualidade", nome: "Hex", tom: {}, respostas: {}, regras: [] },
];

const TAREFA: Tarefa = {
  id: "versoes",
  nome: "Plano da página",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: new Date().toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      {
        id: "planejar",
        tipo: "agente",
        agente_id: "nova",
        tarefa: "Planeje a página.",
        varias_ias: [
          { provedor: "groq", modelo: "openai/gpt-oss-120b" },
          { provedor: "mistral", modelo: "mistral-small-latest" },
        ],
      },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "planejar" },
      { de: "planejar", para: "resultado" },
    ],
  },
};

async function montar() {
  const armazem = armazemDeTeste();
  const r = armazem.retrato();
  armazem.aplicar([
    { secao: "agentes", base: r.revisoes.agentes ?? 0, valor: [...r.espaco.agentes.filter((a) => !AGENTES.some((b) => b.arquetipo === a.arquetipo)), ...AGENTES] },
    { secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [TAREFA] },
  ]);
  const { buscar, chamadas } = tresIas();
  const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
  await ia.conectar("groq", "gsk_a"); // a IA da equipe
  await ia.conectar("mistral", "mis_b");
  await ia.conectar("gemini", "gem_c");
  return { armazem, ia, chamadas };
}

async function rodarTudo({ armazem, ia }: Awaited<ReturnType<typeof montar>>) {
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
}

describe("Etapa 26: a mesma etapa em várias IAs", () => {
  it("as versões rodam com Groq e Mistral, só lendo; o Hex escolhe com o Gemini; só a versão escolhida segue", async () => {
    const montado = await montar();
    await rodarTudo(montado);
    const { armazem, chamadas } = montado;

    expect(chamadas.map((c) => c.ia)).toEqual(["Groq", "Mistral", "Gemini"]);
    // As versões não salvam, não enviam e não mexem em nada: só leem.
    for (const c of chamadas.slice(0, 2)) {
      expect(c.pedido).toMatch(/Esta etapa roda em 2 IAs ao mesmo tempo/);
      expect(c.ferramentas.filter((f) => FORA_NAS_VERSOES.some((x) => f === x || (x.endsWith("__") && f.startsWith(x))))).toEqual([]);
    }
    // O Hex recebe as duas, cada uma com a IA que fez.
    expect(chamadas[2]!.pedido).toContain("Escolha a melhor versão");
    expect(chamadas[2]!.pedido).toContain("versão 1, com Groq");
    expect(chamadas[2]!.pedido).toContain("Plano da Mistral.");

    const vida = armazem.retrato().vidas.versoes!;
    expect(vida.rodadas[0]!.estado).toBe("concluida");
    const escolha = vida.eventos.find((e) => e.tipo === "entrega" && e.no_id === "planejar");
    expect(escolha?.autor).toBe("hex");
    expect(escolha?.dados?.versao_escolhida).toBe("Escolhida: a versão de Mistral, porque traz o preço.");
    const fim = vida.eventos.findLast((e) => e.tipo === "concluida");
    expect(fim?.dados?.saidas).toEqual([expect.objectContaining({ conteudo: "Plano da Mistral, completo." })]);
    const deFora = vida.eventos.find((e) => e.dados?.passagem && e.no_id === "planejar");
    expect(deFora?.texto).toMatch(/^Escolha de fora: Groq fez uma das versões; quem escolhe vai com Gemini\./);

    const usos = armazem.db.prepare("SELECT no_id, provedor FROM uso WHERE execucao_id IS NOT NULL ORDER BY no_id").all() as { no_id: string; provedor: string }[];
    expect(usos.map((u) => [u.no_id, u.provedor])).toEqual([
      ["planejar", "gemini"],
      ["planejar-v1", "groq"],
      ["planejar-v2", "mistral"],
    ]);
  });

  it("o histórico das IAs (últimos 30 dias) vem do uso e aparece no estado", async () => {
    const montado = await montar();
    await rodarTudo(montado);
    const historico = montado.ia.estado().historico;
    expect(historico).toMatchObject({ groq: { etapas: 1, falhas: 0 }, mistral: { etapas: 1, falhas: 0 }, gemini: { etapas: 1, falhas: 0 } });
  });
});
