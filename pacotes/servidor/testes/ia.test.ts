import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { chaveDaEtapa, comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { gravarLimites } from "../src/limites";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const CHAVE = "gsk_segredo_de_teste";

/** Um Groq de mentira: lista dois modelos e responde o chat conforme `responder`. */
function groqFalso(responder: (corpo: { model: string; messages: { content: string }[] }, vez: number) => Response) {
  const pedidos: { url: string; corpo?: unknown }[] = [];
  let vez = 0;
  const buscar = (async (entrada: string | URL | Request, init?: RequestInit) => {
    const url = String(entrada);
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, corpo });
    if (url.endsWith("/models")) {
      return Response.json({ data: [{ id: "llama-3.3-70b-versatile" }, { id: "openai/gpt-oss-120b" }, { id: "whisper-large-v3" }] });
    }
    if (url.endsWith("/chat/completions")) return responder(corpo, ++vez);
    return new Response("?", { status: 404 });
  }) as typeof fetch;
  return { buscar, pedidos };
}

const ok = (texto: string, model = "openai/gpt-oss-120b") => Response.json({ model, choices: [{ message: { content: texto } }] });

function montar(buscar: typeof fetch, armazem: Armazem = armazemDeTeste()) {
  const pasta = pastaTemporaria();
  const cofre = criarCofre(pasta, "arquivo");
  const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
  const ia = criarIa({ armazem, catalogo, cofre, permissoes, pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
  return { armazem, cofre, ia, pasta };
}

/** Abre uma execução da tarefa da papelaria, já com o material (a vez é do primeiro agente). */
function abrirExecucao(armazem: Armazem, via?: string, paralelo = false) {
  let n = 0;
  armazem.transacao((r) => {
    const ctx: ContextoVida = {
      agora: new Date(),
      novoId: () => `id-${++n}`,
      catalogo,
      tarefa: TAREFA,
      caderno: r.espaco.caderno,
      agentes: r.espaco.agentes,
      ...(via ? { via } : {}),
      paralelo,
    };
    return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
  });
}

const entregas = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.tipo === "entrega");

describe("IA da equipe no hub", () => {
  it("conectar testa de verdade, guarda a chave fora dos dados e vira a IA da equipe", async () => {
    const { buscar, pedidos } = groqFalso(() => ok("pronto"));
    const { armazem, cofre, ia, pasta } = montar(buscar);
    const r = await ia.conectar("groq", `  ${CHAVE} `);
    expect(r.teste.modelo).toBe("openai/gpt-oss-120b"); // o recomendado, não o primeiro da lista
    expect(r.daEquipe).toBe(true);
    expect(armazem.retrato().espaco.caderno.motor_padrao).toEqual({ provedor: "groq", modelo: "openai/gpt-oss-120b" });
    expect(pedidos.at(-1)?.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    // A chave fica no cofre (aqui, o arquivo protegido), nunca nos dados nem no estado da API.
    expect(cofre.chave("groq")).toBe(CHAVE);
    for (const arquivo of ["espaco.db", "espaco.db-wal"]) {
      const caminho = join(armazem.pasta, arquivo);
      if (existsSync(caminho)) expect(readFileSync(caminho).toString("latin1")).not.toContain(CHAVE);
    }
    expect(JSON.stringify(ia.estado())).not.toContain(CHAVE);
    // Só dono lê e grava (o Windows não tem essas permissões de arquivo; lá o app usa o cofre do sistema).
    if (process.platform !== "win32") expect(statSync(join(pasta, "chaves.json")).mode & 0o777).toBe(0o600);
    expect(ia.estado().conexoes).toEqual([expect.objectContaining({ provedor: "groq", onde: "arquivo" })]);
  });

  it("faz a etapa sozinho e entrega com o selo da IA", async () => {
    const { buscar, pedidos } = groqFalso((corpo) => ok(corpo.messages[1]!.content.includes("pronto") ? "pronto" : "Triagem: 1 urgente."));
    const { armazem, ia } = montar(buscar);
    await ia.conectar("groq", CHAVE);
    abrirExecucao(armazem);
    const promessas = ia.rodar();
    expect(promessas).toHaveLength(1);
    expect(Object.values(ia.estado().trabalhos)[0]).toMatchObject({ provedor: "groq", modelo: "openai/gpt-oss-120b" });
    expect(ia.rodar()).toHaveLength(0); // idempotente: não repete o trabalho em curso
    await Promise.all(promessas);
    const [entrega] = entregas(armazem);
    expect(entrega?.texto).toBe("Triagem: 1 urgente.");
    expect(entrega?.dados?.via).toBe("Groq · openai/gpt-oss-120b");
    // O pedido levou as instruções do agente como sistema.
    const chat = pedidos.filter((p) => p.url.endsWith("/chat/completions")).at(-1)!.corpo as { messages: { role: string }[] };
    expect(chat.messages.map((m) => m.role)).toEqual(["system", "user"]);
  });

  it("não disputa a etapa com a IA conectada por MCP nem com quem é manual", async () => {
    const { buscar } = groqFalso(() => ok("pronto"));
    const { armazem, ia } = montar(buscar);
    await ia.conectar("groq", CHAVE);
    abrirExecucao(armazem, "Claude Code");
    expect(ia.rodar()).toHaveLength(0);

    const outro = armazemDeTeste();
    const r = outro.retrato();
    outro.aplicar([{ secao: "agentes", base: r.revisoes.agentes ?? 0, valor: r.espaco.agentes.map((a) => ({ ...a, motor: "manual" })) }]);
    const segundo = montar(buscar, outro);
    await segundo.ia.conectar("groq", CHAVE);
    abrirExecucao(outro);
    expect(segundo.ia.rodar()).toHaveLength(0);
  });

  it("tenta de novo sozinho quando o erro passa, e para com a ajuda quando não passa", async () => {
    let falhar = 1;
    const { buscar } = groqFalso((corpo) =>
      corpo.messages[1]!.content.includes("pronto")
        ? ok("pronto")
        : falhar-- > 0
          ? Response.json({ error: { message: "upstream" } }, { status: 503 })
          : ok("Feito depois de uma falha."),
    );
    const { armazem, ia } = montar(buscar);
    await ia.conectar("groq", CHAVE);
    abrirExecucao(armazem);
    await Promise.all(ia.rodar());
    expect(entregas(armazem)[0]?.texto).toBe("Feito depois de uma falha.");

    const recusa = groqFalso((corpo) =>
      corpo.messages[1]!.content.includes("pronto") ? ok("pronto") : Response.json({ error: { message: "Invalid API Key" } }, { status: 401 }),
    );
    const outro = montar(recusa.buscar);
    await outro.ia.conectar("groq", CHAVE);
    abrirExecucao(outro.armazem);
    await Promise.all(outro.ia.rodar());
    const [falha] = Object.values(outro.ia.estado().falhas);
    expect(falha).toMatchObject({ tipo: "chave", provedor: "groq" });
    expect(falha?.ajuda?.link).toBe("https://console.groq.com/keys");
    expect(outro.ia.rodar()).toHaveLength(0); // espera a pessoa decidir
    outro.ia.tentarDeNovo(TAREFA.id);
    expect(Object.keys(outro.ia.estado().trabalhos)).toEqual([chaveDaEtapa(TAREFA.id, "triagem")]); // D38: por etapa
  });

  it("chave recusada na conexão não fica guardada", async () => {
    const { buscar } = groqFalso(() => Response.json({ error: { message: "Invalid API Key" } }, { status: 401 }));
    const { ia, cofre } = montar(buscar);
    await expect(ia.conectar("groq", "gsk_errada")).rejects.toMatchObject({ tipo: "chave" });
    expect(cofre.conexoes()).toEqual([]);
  });
});

describe("consumo, limites, perfis e retomada (etapa 4)", () => {
  it("cada etapa feita guarda o consumo: tokens, modelo, tempo", async () => {
    const { buscar } = groqFalso((corpo) =>
      Response.json({
        model: "openai/gpt-oss-120b",
        choices: [{ message: { content: corpo.messages[1]!.content.includes("pronto") ? "pronto" : "Feito." } }],
        usage: { prompt_tokens: 120, completion_tokens: 30 },
      }),
    );
    const { armazem, ia } = montar(buscar);
    await ia.conectar("groq", CHAVE);
    abrirExecucao(armazem);
    await Promise.all(ia.rodar());
    expect(armazem.consumo("2000-01-01T00:00:00.000Z")).toEqual([{ provedor: "groq", chamadas: 1, entrada: 120, saida: 30, ms: expect.any(Number) }]);
  });

  it("limite do dia atingido: a etapa para com o motivo; aumentar o limite destrava", async () => {
    const { buscar } = groqFalso((corpo) => ok(corpo.messages[1]!.content.includes("pronto") ? "pronto" : "Feito."));
    const { armazem, ia } = montar(buscar);
    await ia.conectar("groq", CHAVE);
    gravarLimites(armazem.pasta, { chamadas_por_dia: 1 });
    armazem.registrarUso({ em: new Date().toISOString(), tarefa_id: "x", provedor: "groq", modelo: "m", tokens_entrada: 1, tokens_saida: 1, ms: 1, ferramentas: 0, ok: true });
    abrirExecucao(armazem);
    expect(ia.rodar()).toHaveLength(0);
    expect(Object.values(ia.estado().falhas)[0]).toMatchObject({ tipo: "cota", mensagem: expect.stringContaining("1 etapa por dia") });
    gravarLimites(armazem.pasta, { chamadas_por_dia: 5 });
    ia.limitesMudaram();
    expect(Object.keys(ia.estado().trabalhos)).toEqual([chaveDaEtapa(TAREFA.id, "triagem")]);
  });

  it("perfil: com 'pelo trabalho de cada um', o modelo vem do perfil do cargo, na mesma IA", async () => {
    const usados: string[] = [];
    const lista = [{ id: "openai/gpt-oss-120b" }, { id: "llama-3.1-8b-instant" }, { id: "qwen/qwen3-32b" }];
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: lista });
      const corpo = JSON.parse(String(init?.body)) as { model: string; messages: { content: string }[] };
      if (!corpo.messages[1]!.content.includes("pronto")) usados.push(corpo.model);
      return ok("ok", corpo.model);
    }) as typeof fetch;
    const { armazem, ia } = montar(buscar);
    await ia.conectar("groq", CHAVE);
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, motor_padrao: { provedor: "groq", modelo: "openai/gpt-oss-120b", por_perfil: true } } }]);
    abrirExecucao(armazem);
    await Promise.all(ia.rodar());
    // A vez é do Dot (assistente geral, perfil econômico): o modelo leve da mesma IA.
    expect(usados).toEqual(["llama-3.1-8b-instant"]);
    expect(entregas(armazem)[0]?.dados?.via).toBe("Groq · llama-3.1-8b-instant");
  });

  it("modelo fora do ar: troca por outro da mesma IA e entrega", async () => {
    const usados: string[] = [];
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }, { id: "llama-3.3-70b-versatile" }] });
      const corpo = JSON.parse(String(init?.body)) as { model: string; messages: { content: string }[] };
      if (corpo.messages[1]!.content.includes("pronto")) return ok("pronto", corpo.model);
      usados.push(corpo.model);
      return corpo.model === "openai/gpt-oss-120b"
        ? Response.json({ error: { message: "The model `openai/gpt-oss-120b` does not exist" } }, { status: 404 })
        : ok("Feito com o reserva.", corpo.model);
    }) as typeof fetch;
    const { armazem, ia } = montar(buscar);
    await ia.conectar("groq", CHAVE);
    abrirExecucao(armazem);
    await Promise.all(ia.rodar());
    expect(usados).toEqual(["openai/gpt-oss-120b", "llama-3.3-70b-versatile"]);
    expect(entregas(armazem)[0]).toMatchObject({ texto: "Feito com o reserva.", dados: { via: "Groq · llama-3.3-70b-versatile" } });
  });

  it("hub desligado no meio de uma etapa: ao voltar, continua dela, sem repetir as concluídas", async () => {
    let segurar = true;
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
      const corpo = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      if (corpo.messages[1]!.content.includes("pronto")) return ok("pronto");
      if (segurar) {
        await new Promise((_, falha) => init?.signal?.addEventListener("abort", () => falha(new DOMException("parou", "AbortError"))));
      }
      return ok("Etapa feita depois de religar.");
    }) as typeof fetch;
    const { armazem, ia, cofre } = montar(buscar);
    await ia.conectar("groq", CHAVE);
    abrirExecucao(armazem);
    const promessas = ia.rodar();
    ia.parar(); // o hub desligou no meio
    await Promise.all(promessas);
    expect(entregas(armazem)).toHaveLength(0);

    segurar = false;
    const religado = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
    await Promise.all(religado.rodar());
    expect(entregas(armazem).map((e) => e.no_id)).toEqual(["triagem"]);
    await Promise.all(religado.rodar()); // a próxima etapa (respostas) segue
    expect(entregas(armazem).map((e) => e.no_id)).toEqual(["triagem", "respostas"]);
  });
});

describe("etapas em paralelo no hub (D38)", () => {
  it("na nuvem, os ramos independentes rodam juntos; cada entrega vai para a sua etapa", async () => {
    let rodando = 0;
    let maximo = 0;
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
      const corpo = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      if (corpo.messages[1]!.content.includes("pronto")) return ok("pronto");
      rodando++;
      maximo = Math.max(maximo, rodando);
      await new Promise((r) => setTimeout(r, 30));
      rodando--;
      return ok("feito");
    }) as typeof fetch;
    const { armazem, ia } = montar(buscar);
    try {
      await ia.conectar("groq", CHAVE);
      abrirExecucao(armazem, undefined, true);
      const vida = armazem.retrato().vidas[TAREFA.id]!;
      expect(vida.execucao?.paralelas).toBe(3);
      const comecadas = ia.rodar();
      expect(comecadas.length).toBeGreaterThan(1);
      expect(Object.keys(ia.estado().trabalhos).every((k) => k.startsWith(`${TAREFA.id}::`))).toBe(true);
      await Promise.all(comecadas);
      expect(maximo).toBeGreaterThan(1);
      const nos = entregas(armazem).map((e) => e.no_id);
      expect(new Set(nos).size).toBe(nos.length); // uma entrega por etapa, sem trocar
    } finally {
      ia.parar();
    }
  });

  it("com a IA no limite, a etapa espera a vez e começa quando a outra termina", async () => {
    const vistas: string[] = [];
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
      const corpo = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      if (corpo.messages[1]!.content.includes("pronto")) return ok("pronto");
      vistas.push(corpo.messages[1]!.content.slice(0, 40));
      await new Promise((r) => setTimeout(r, 10));
      return ok("feito");
    }) as typeof fetch;
    const { armazem, ia } = montar(buscar);
    try {
      await ia.conectar("groq", CHAVE);
      abrirExecucao(armazem, undefined, true); // a execução aceita 3 juntas...
      const r = armazem.retrato();
      // ...mas a política agora diz 1 por vez nesta IA (como o Ollama, no computador).
      armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, politica: { simultaneas: { local: 1, nuvem: 1, assinatura: 1 } } } }]);
      const primeira = ia.rodar();
      expect(primeira).toHaveLength(1);
      expect(ia.rodar()).toHaveLength(0); // a outra espera a vez
      await Promise.all(primeira);
      for (let i = 0; i < 100 && entregas(armazem).length < 2; i++) await new Promise((r) => setTimeout(r, 10));
      expect(entregas(armazem).length).toBeGreaterThanOrEqual(2); // começou sozinha quando abriu a vaga
    } finally {
      ia.parar();
    }
  });
});

describe("inteligência operacional no hub (D40)", () => {
  it("reserva: a IA do agente falha (fora do ar), a IA da equipe assume e a conversa diz", async () => {
    const usadas: string[] = [];
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }, { id: "gemini-2.5-flash" }] });
      const corpo = JSON.parse(String(init?.body)) as { model: string };
      usadas.push(`${u.includes("groq") ? "groq" : "gemini"}:${corpo.model}`);
      if (u.includes("groq")) return Response.json({ error: { message: "upstream" } }, { status: 503 });
      return ok("Feito pela IA da equipe.", "gemini-2.5-flash");
    }) as typeof fetch;
    const { armazem, ia, cofre } = montar(buscar);
    try {
      cofre.guardar("groq", CHAVE);
      cofre.guardar("gemini", "AIza-teste");
      const r = armazem.retrato();
      armazem.aplicar([
        { secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, motor_padrao: { provedor: "gemini", modelo: "gemini-2.5-flash" } } },
        { secao: "agentes", base: r.revisoes.agentes!, valor: r.espaco.agentes.map((a) => (a.id === "dot" ? { ...a, motor: { provedor: "groq", modelo: "openai/gpt-oss-120b" } } : a)) },
      ]);
      abrirExecucao(armazem);
      await Promise.all(ia.rodar());
      // A reserva começa sozinha quando a etapa da Groq desiste (pode demorar com os testes em paralelo).
      for (let i = 0; i < 500 && !entregas(armazem).length; i++) await new Promise((p) => setTimeout(p, 10));
      expect(entregas(armazem)[0]).toMatchObject({ texto: "Feito pela IA da equipe.", dados: { via: "Gemini · gemini-2.5-flash" } });
      const nota = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "nota");
      expect(nota?.texto).toMatch(/^Groq não conseguiu fazer a etapa de Dot .*A IA da equipe, Gemini, assumiu esta etapa/);
      // Antes da reserva, o hub ainda tenta de novo e troca de modelo dentro da própria Groq.
      // (Depois da entrega, a próxima etapa do Dot começa pela Groq de novo: cada etapa tem a sua reserva.)
      const reserva = usadas.indexOf("gemini:gemini-2.5-flash");
      expect(reserva).toBeGreaterThanOrEqual(2);
      expect(usadas.slice(0, reserva).every((u) => u.startsWith("groq"))).toBe(true);
      expect(Object.keys(ia.estado().falhas)).toEqual([]);
    } finally {
      ia.parar();
    }
  });

  it("o desempenho soma por agente, por IA e por dia (sem os planos)", () => {
    const armazem = armazemDeTeste();
    const em = new Date().toISOString();
    const uso = (agente: string, provedor: string, ok: boolean, ms: number) =>
      armazem.registrarUso({ em, tarefa_id: "t", execucao_id: "e", agente_id: agente, provedor, modelo: "m", tokens_entrada: 10, tokens_saida: 5, ms, ferramentas: 1, ok });
    uso("dot", "groq", true, 1000);
    uso("dot", "groq", false, 3000);
    uso("byte", "ollama", true, 2000);
    armazem.registrarUso({ em, tarefa_id: "(plano)", provedor: "groq", modelo: "m", tokens_entrada: 0, tokens_saida: 0, ms: 1, ferramentas: 0, ok: true });
    const d = armazem.desempenho(new Date(Date.now() - 86_400_000).toISOString());
    expect(d.total).toEqual({ etapas: 3, falhas: 1, ms_medio: 2000, tokens: 45, ferramentas: 3 });
    expect(d.por_agente.find((a) => a.agente_id === "dot")).toMatchObject({ etapas: 2, falhas: 1, ms_medio: 2000 });
    expect(d.por_ia.map((i) => i.provedor)).toEqual(["groq", "ollama"]);
    expect(d.por_dia).toEqual([{ dia: em.slice(0, 10), etapas: 3, falhas: 1 }]);
  });
});


describe("D53: o alvo da ferramenta da vez, para o rastro ao vivo", () => {
  it("o arquivo, a busca, a página ou o destino do e-mail", async () => {
    const { alvoDoUso } = await import("../src/ia");
    expect(alvoDoUso({ caminho: "/a/posts.pdf", conteudo: "x" })).toBe("/a/posts.pdf");
    expect(alvoDoUso({ consulta: " posts de natal " })).toBe("posts de natal");
    expect(alvoDoUso({ url: "https://exemplo.com" })).toBe("https://exemplo.com");
    expect(alvoDoUso({ para: "a@b.com", assunto: "Oi" })).toBe("a@b.com");
    expect(alvoDoUso({ sql: "select 1" })).toBeUndefined();
  });
});
