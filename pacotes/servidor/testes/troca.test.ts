/**
 * Etapa 27: a conversa que trabalha sozinha, no hub. Nenhuma etapa espera colar: sem IA principal,
 * vai a conectada; a IA que falha passa a etapa para a próxima; a troca que muda o custo espera
 * um clique da pessoa; e, no automático, cada etapa pode ir para a IA que mais combina com ela.
 */
import { comecarRodada, type ContextoVida, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const HOSTS: Record<string, string> = {
  "api.groq.com": "groq",
  "generativelanguage.googleapis.com": "gemini",
  "openrouter.ai": "openrouter",
  "api.openai.com": "openai",
};
const MODELOS: Record<string, string> = { groq: "openai/gpt-oss-120b", gemini: "gemini-2.5-flash", openrouter: "openrouter/free", openai: "gpt-5-mini" };

/** Várias IAs de mentira, pela URL. As de `falhar` respondem "fora do ar". */
function iasFalsas(falhar: readonly string[] = []) {
  const usadas: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const ia = HOSTS[u.host] ?? "?";
    const modelo = MODELOS[ia] ?? "m";
    if (u.pathname.endsWith("/models")) {
      return Response.json({ data: [{ id: modelo }], models: [{ name: `models/${modelo}`, supportedGenerationMethods: ["generateContent"] }] });
    }
    const corpo = JSON.parse(String(init?.body)) as { model: string };
    usadas.push(ia);
    if (falhar.includes(ia)) return Response.json({ error: { message: "upstream" } }, { status: 503 });
    return Response.json({ model: corpo.model, choices: [{ message: { content: `Feito com ${ia}.` } }] });
  }) as typeof fetch;
  return { buscar, usadas };
}

function montar(
  buscar: typeof fetch,
  chaves: readonly string[],
  caderno: Record<string, unknown> = {},
  partes: Record<string, unknown> = {},
  tarefa: Partial<Tarefa> = {},
) {
  const armazem = armazemDeTeste();
  const cofre = criarCofre(pastaTemporaria(), "arquivo");
  for (const p of chaves) cofre.guardar(p as never, `chave-de-${p}`);
  const r = armazem.retrato();
  armazem.aplicar([
    { secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, ...caderno } },
    {
      secao: "tarefas",
      base: r.revisoes.tarefas!,
      valor: [{ ...TAREFA, ...tarefa, fluxo: { ...TAREFA.fluxo, nos: TAREFA.fluxo.nos.map((n) => ({ ...n, ...((partes[n.id] as object) ?? {}) })) } }],
    },
  ]);
  const ia = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
  abrirExecucao(armazem);
  return { armazem, ia };
}

function abrirExecucao(armazem: Armazem) {
  let n = 0;
  armazem.transacao((r) => {
    // A tarefa como ficou guardada (com a IA de cada parte): a execução copia a planta dela.
    const tarefa = r.espaco.tarefas.find((t) => t.id === TAREFA.id)!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno };
    return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
  });
}

const eventos = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos;
const entregaDe = (armazem: Armazem, noId: string) => eventos(armazem).find((e) => e.tipo === "entrega" && e.no_id === noId);
const notas = (armazem: Armazem) => eventos(armazem).filter((e) => e.tipo === "nota").map((e) => e.texto);

async function esperar(condicao: () => unknown, ia: { rodar(): Promise<void>[] }) {
  for (let i = 0; i < 500 && !condicao(); i++) {
    await Promise.all(ia.rodar());
    await new Promise((p) => setTimeout(p, 10));
  }
}

describe("Etapa 27: nenhuma etapa espera colar", () => {
  it("sem IA principal, a etapa vai com a IA conectada e a conversa diz", async () => {
    const { buscar } = iasFalsas();
    const { armazem, ia } = montar(buscar, ["groq"]);
    try {
      await esperar(() => entregaDe(armazem, "triagem"), ia);
      expect(entregaDe(armazem, "triagem")).toMatchObject({ texto: "Feito com groq.", dados: { escolha: "nenhuma IA principal escolhida" } });
      await esperar(() => entregaDe(armazem, "financeiro"), ia);
      // Uma nota por execução: as outras etapas sem IA seguem com a mesma, sem repetir.
      expect(notas(armazem)).toEqual(['Nenhuma IA principal escolhida: "Separar e resumir os e-mails" vai com Groq (usa ferramentas e economia).']);
      expect(entregaDe(armazem, "financeiro")).toMatchObject({ texto: "Feito com groq.", dados: { escolha: "nenhuma IA principal escolhida" } });
    } finally {
      ia.parar();
    }
  });

  it("a IA principal falha (fora do ar) e a próxima conectada assume, com a troca escrita", async () => {
    const { buscar, usadas } = iasFalsas(["groq"]);
    const { armazem, ia } = montar(buscar, ["groq", "gemini"], { motor_padrao: { provedor: "groq", modelo: "openai/gpt-oss-120b" } });
    try {
      await esperar(() => entregaDe(armazem, "triagem"), ia);
      expect(entregaDe(armazem, "triagem")).toMatchObject({ texto: "Feito com gemini.", dados: { escolha: "Groq falhou" } });
      expect(notas(armazem).find((n) => n.startsWith("Groq não conseguiu"))).toMatch(/^Groq não conseguiu fazer "Separar e resumir os e-mails" \(.+\)\. Gemini assumiu esta etapa\.$/);
      expect(usadas.indexOf("gemini")).toBeGreaterThan(0);
      expect(Object.keys(ia.estado().falhas)).toEqual([]);
    } finally {
      ia.parar();
    }
  });

  it("a troca que passa a cobrar espera um clique; depois, a execução segue sem perguntar de novo", async () => {
    const { buscar, usadas } = iasFalsas();
    // As partes do e-mail vão com a Groq, que não está conectada; só a OpenAI (paga) está.
    const groq = { motor: { provedor: "groq", modelo: "openai/gpt-oss-120b" } };
    const { armazem, ia } = montar(buscar, ["openai"], {}, { triagem: groq, respostas: groq });
    try {
      await Promise.all(ia.rodar());
      const [falha] = Object.values(ia.estado().falhas);
      expect(falha).toMatchObject({ noId: "triagem", alternativa: { provedor: "openai", permissao: "custo" } });
      expect(falha?.mensagem).toBe("Groq não está conectada. OpenAI pode fazer a etapa, mas cobra por uso, na sua conta.");
      expect(usadas).toEqual([]); // nada saiu antes da pessoa decidir

      ia.trocarIa(TAREFA.id, "triagem", "openai");
      await esperar(() => entregaDe(armazem, "respostas"), ia);
      expect(entregaDe(armazem, "triagem")).toMatchObject({ texto: "Feito com openai.", dados: { escolha: "você escolheu" } });
      expect(notas(armazem)).toContain('Você permitiu: "Separar e resumir os e-mails" vai com OpenAI.');
      // A parte seguinte, também com a Groq, usa a OpenAI permitida, sem outro pedido.
      expect(entregaDe(armazem, "respostas")?.texto).toBe("Feito com openai.");
      expect(Object.keys(ia.estado().falhas)).toEqual([]);
      expect(() => ia.trocarIa(TAREFA.id, "triagem", "openai")).toThrow("Esta etapa não está mais esperando.");
    } finally {
      ia.parar();
    }
  });
});

describe("Etapa 27: a escolha automática das IAs", () => {
  const PRINCIPAL = { motor_padrao: { provedor: "openrouter", modelo: "openrouter/free" } };

  it("no automático, a parte de raciocínio (financeiro) vai para o Gemini; a triagem fica com a IA principal", async () => {
    const { buscar } = iasFalsas();
    const { armazem, ia } = montar(buscar, ["openrouter", "gemini"], PRINCIPAL);
    try {
      await esperar(() => entregaDe(armazem, "financeiro"), ia);
      expect(entregaDe(armazem, "triagem")?.texto).toBe("Feito com openrouter.");
      expect(entregaDe(armazem, "financeiro")).toMatchObject({ texto: "Feito com gemini.", dados: { escolha: "escolhida para esta etapa: usa ferramentas e raciocínio" } });
      // Escolha da etapa não é troca: nenhuma nota.
      expect(notas(armazem)).toEqual([]);
    } finally {
      ia.parar();
    }
  });

  it("com \"só a IA principal\", todas as etapas ficam com ela", async () => {
    const { buscar } = iasFalsas();
    const { armazem, ia } = montar(buscar, ["openrouter", "gemini"], { ...PRINCIPAL, politica: { escolha_ia: "equipe" } });
    try {
      await esperar(() => entregaDe(armazem, "financeiro"), ia);
      expect(entregaDe(armazem, "financeiro")?.texto).toBe("Feito com openrouter.");
      expect(entregaDe(armazem, "financeiro")?.dados?.escolha).toBeUndefined();
    } finally {
      ia.parar();
    }
  });
});

describe("Etapa 29: o modo da tarefa decide quem troca a IA", () => {
  const PRINCIPAL = { motor_padrao: { provedor: "openrouter", modelo: "openrouter/free" } };

  it("no Manual, nada de escolha automática: cada etapa fica com a IA principal", async () => {
    const { buscar } = iasFalsas();
    const { armazem, ia } = montar(buscar, ["openrouter", "gemini"], PRINCIPAL, {}, { modo: "manual" });
    try {
      await esperar(() => entregaDe(armazem, "financeiro"), ia);
      // No Automático, o financeiro iria com o Gemini (teste acima); no Manual, fica com a principal.
      expect(entregaDe(armazem, "financeiro")?.texto).toBe("Feito com openrouter.");
      expect(entregaDe(armazem, "financeiro")?.dados?.escolha).toBeUndefined();
    } finally {
      ia.parar();
    }
  });

  it("no Assistido, até a IA grátis e local espera a pessoa antes de assumir uma etapa", async () => {
    const { buscar, usadas } = iasFalsas();
    const { armazem, ia } = montar(buscar, ["groq"], {}, {}, { modo: "assistido" });
    try {
      await Promise.all(ia.rodar());
      const [falha] = Object.values(ia.estado().falhas);
      expect(falha).toMatchObject({ noId: "triagem", alternativa: { provedor: "groq", permissao: "modo" } });
      expect(falha?.mensagem).toBe("Nenhuma IA principal conectada para esta etapa. Groq pode fazer a etapa. No modo Assistido desta tarefa, a troca de IA espera você.");
      expect(usadas).toEqual([]);

      ia.trocarIa(TAREFA.id, "triagem", "groq");
      await esperar(() => entregaDe(armazem, "triagem"), ia);
      expect(entregaDe(armazem, "triagem")?.texto).toBe("Feito com groq.");
    } finally {
      ia.parar();
    }
  });

  it("no Assistido, a IA que falha não passa a etapa sozinha: a próxima vira um botão", async () => {
    const { buscar, usadas } = iasFalsas(["groq"]);
    const { armazem, ia } = montar(buscar, ["groq", "gemini"], { motor_padrao: { provedor: "groq", modelo: "openai/gpt-oss-120b" } }, {}, { modo: "assistido" });
    try {
      await esperar(() => Object.keys(ia.estado().falhas).length, ia);
      const [falha] = Object.values(ia.estado().falhas);
      expect(falha).toMatchObject({ noId: "triagem", provedor: "groq", alternativa: { provedor: "gemini", permissao: "modo" } });
      expect(usadas).not.toContain("gemini");
      expect(notas(armazem).some((n) => n.includes("assumiu"))).toBe(false);
    } finally {
      ia.parar();
    }
  });
});
