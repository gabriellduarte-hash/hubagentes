/**
 * Etapa 23 (D73): o contrato da v0.4 nos quatro adaptadores. Os eventos numa lista única, as
 * capacidades declaradas e a sessão: o Codex e o Claude Code continuam a conversa de antes numa
 * nova tentativa da mesma etapa.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { comecarRodada, type ContextoVida, type EventoDoMotor, type Ferramenta, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { argumentosDaEtapa, criarClaudeCode } from "../src/claude-code";
import { criarCodex } from "../src/codex";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { motorClaude, motorClaudeCode, motorCodex, motorDeChat } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const AQUI = fileURLToPath(new URL(".", import.meta.url));
const CODEX = [process.execPath, join(AQUI, "codex-falso.mjs")];
const CLAUDE = ["node", join(AQUI, "claude-code-falso.mjs")];
const ECO: Ferramenta = { id: "eco", nome: "Eco", descricao: "Devolve o texto.", acesso: "ler", entrada: z.object({ texto: z.string() }) };

afterEach(() => {
  for (const v of ["CODEX_FALSO_ESQUECE", "CLAUDE_FALSO_ARGS", "CLAUDE_FALSO_FALHA_NOVA", "CLAUDE_FALSO_SEM_SESSAO"]) delete process.env[v];
});

/** Os eventos como texto curto, na ordem (o texto chegando vira um só "texto"). */
function anotador() {
  const lista: string[] = [];
  const aoEvento = (ev: EventoDoMotor) => {
    const curto = ev.tipo === "ferramenta_pedida" || ev.tipo === "ferramenta_feita" ? `${ev.tipo}:${ev.ferramenta}` : ev.tipo === "sessao" ? `sessao${ev.retomada ? ":retomada" : ""}` : ev.tipo;
    if (curto === "texto" && lista.at(-1) === "texto") return;
    lista.push(curto);
  };
  return { lista, aoEvento };
}

const argumentosGravados = (arquivo: string): string[][] =>
  existsSync(arquivo)
    ? readFileSync(arquivo, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as string[])
    : [];
const valorDe = (args: string[], flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);

describe("Etapa 23: as capacidades declaradas", () => {
  it("cada adaptador diz o que faz, e só o Codex e o Claude Code continuam a conversa", () => {
    expect(motorDeChat.adaptador).toBe("chat");
    expect(motorDeChat.capacidades).toMatchObject({ streaming: true, ferramentas: true, retomar: false, lacoProprio: false, ajudaColegas: true, mcpDeFora: true });
    expect(motorClaude().capacidades).toMatchObject({ retomar: false, lacoProprio: false, ajudaColegas: true });
    expect(motorCodex(undefined).capacidades).toMatchObject({ retomar: true, lacoProprio: true, ajudaColegas: false, mcpDeFora: false, aprovacoesProprias: true });
    expect(motorClaudeCode(undefined, undefined)).toMatchObject({ adaptador: "claude_code", ferramentas: "gateway", capacidades: { retomar: true, lacoProprio: true, aprovacoesProprias: true } });
  });
});

describe("Etapa 23: os eventos numa lista única", () => {
  it("as IAs de chat: pensando, a ferramenta pedida e feita, o texto, o uso e o fim", async () => {
    let chamada = 0;
    const buscar = (async () => {
      chamada++;
      const corpo =
        chamada === 1
          ? { model: "m1", choices: [{ message: { content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "eco", arguments: '{"texto":"ok"}' } }] } }], usage: { prompt_tokens: 10, completion_tokens: 2 } }
          : { model: "m1", choices: [{ message: { content: "pronto" } }], usage: { prompt_tokens: 20, completion_tokens: 1 } };
      return new Response(JSON.stringify(corpo), { headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const { lista, aoEvento } = anotador();
    const r = await motorDeChat.rodar({
      provedor: "groq",
      chave: "x",
      modelo: "m1",
      instrucoes: "Você testa.",
      pedido: "Diga pronto",
      ferramentas: [ECO],
      executar: async () => "ok",
      sinal: new AbortController().signal,
      buscar,
      aoEvento,
    });
    expect(r.texto).toBe("pronto");
    expect(lista).toEqual(["pensando", "ferramenta_pedida:eco", "ferramenta_feita:eco", "pensando", "texto", "uso", "fim"]);
  });

  it("um erro vira o evento de erro; parar não é erro", async () => {
    const buscar = (async () => new Response(JSON.stringify({ error: { message: "chave inválida" } }), { status: 401 })) as typeof fetch;
    const { lista, aoEvento } = anotador();
    const base = { provedor: "groq" as const, chave: "x", modelo: "m1", instrucoes: "i", pedido: "p", ferramentas: [], executar: async () => "", buscar, aoEvento };
    await expect(motorDeChat.rodar({ ...base, sinal: new AbortController().signal })).rejects.toBeTruthy();
    expect(lista.at(-1)).toBe("erro");
    const parado = new AbortController();
    parado.abort();
    const antes = lista.length;
    await expect(motorDeChat.rodar({ ...base, sinal: parado.signal })).rejects.toBeTruthy();
    expect(lista.slice(antes)).not.toContain("erro");
  });
});

describe("Etapa 23: a sessão do Codex", () => {
  const rodada = (codex: ReturnType<typeof criarCodex>, extra: Partial<Parameters<ReturnType<typeof motorCodex>["rodar"]>[0]> = {}) => {
    const { lista, aoEvento } = anotador();
    return motorCodex(codex)
      .rodar({
        provedor: "codex",
        chave: "",
        modelo: "padrão",
        instrucoes: "Você é o Patch.",
        pedido: "Rode os testes do projeto.",
        ferramentas: [],
        executar: async () => "",
        sinal: new AbortController().signal,
        cwd: pastaTemporaria(),
        perguntar: async () => true,
        aoEvento,
        ...extra,
      })
      .then((r) => ({ ...r, eventos: lista }));
  };

  it("a nova tentativa continua o mesmo thread, com o pedido de continuar; mudou a cautela, começa outro", async () => {
    const codex = criarCodex(CODEX);
    try {
      const cwd = pastaTemporaria();
      const primeira = await rodada(codex, { cwd });
      expect(primeira.sessao).toEqual({ id: "thr_1", retomada: false });
      expect(primeira.eventos).toEqual(["pensando", "sessao", "texto", "aprovacao", "uso", "fim"]);
      expect(primeira.texto).toContain("Pedido: Rode os testes do pr");

      const segunda = await rodada(codex, { cwd, retomar: "thr_1" });
      expect(segunda.sessao).toEqual({ id: "thr_1", retomada: true });
      expect(segunda.eventos).toContain("sessao:retomada");
      expect(segunda.texto).toContain("Pedido: Nova tentativa desta");

      // Etapa 30: a cautela mudou (os arquivos ficaram bloqueados): o thread de antes não serve.
      const terceira = await rodada(codex, { cwd, retomar: "thr_1", cautela: { aprovacao: "untrusted", sandbox: "read-only" } });
      expect(terceira.sessao).toEqual({ id: "thr_2", retomada: false });
      expect(terceira.texto).toContain("Pedido: Rode os testes do pr");
    } finally {
      codex.fechar();
    }
  });

  it("o thread de antes sumiu do Codex: começa outro, com o pedido de sempre", async () => {
    process.env.CODEX_FALSO_ESQUECE = "1";
    const codex = criarCodex(CODEX);
    try {
      const cwd = pastaTemporaria();
      await rodada(codex, { cwd });
      const outra = await rodada(codex, { cwd, retomar: "thr_1" });
      expect(outra.sessao).toEqual({ id: "thr_2", retomada: false });
      expect(outra.eventos.filter((e) => e.startsWith("sessao"))).toEqual(["sessao:retomada", "sessao"]);
      expect(outra.texto).toContain("Pedido: Rode os testes do pr");
    } finally {
      codex.fechar();
    }
  });
});

describe("Etapa 23: a sessão do Claude Code", () => {
  it("--session-id na primeira vez e --resume na nova tentativa; sem sessão, nada fica gravado", () => {
    const op = { instrucoes: "x", pedido: "y", cwd: "/tmp" };
    const id = "3f2c1a8e-1b2c-4d5e-8f90-123456789abc";
    const nova = argumentosDaEtapa(op, "/a", { id, retomar: false });
    expect(valorDe(nova, "--session-id")).toBe(id);
    expect(nova).not.toContain("--no-session-persistence");
    const retomada = argumentosDaEtapa(op, "/a", { id, retomar: true });
    expect(valorDe(retomada, "--resume")).toBe(id);
    expect(retomada).not.toContain("--session-id");
    expect(argumentosDaEtapa(op, "/a")).toContain("--no-session-persistence");
  });

  it("a sessão de antes sumiu do histórico: começa outra, com o pedido de sempre", async () => {
    const arquivo = join(pastaTemporaria(), "args.jsonl");
    process.env.CLAUDE_FALSO_ARGS = arquivo;
    process.env.CLAUDE_FALSO_SEM_SESSAO = "1";
    const sessoes: string[] = [];
    const r = await criarClaudeCode(CLAUDE).rodar({
      instrucoes: "Você é o Nix.",
      pedido: "Faça a triagem.",
      cwd: pastaTemporaria(),
      retomar: "3f2c1a8e-1b2c-4d5e-8f90-123456789abc",
      aoSessao: (id, retomada) => sessoes.push(`${id}${retomada ? ":retomada" : ""}`),
    });
    expect(r.retomada).toBe(false);
    expect(r.texto).not.toContain("continuou: sim");
    const [primeira, segunda] = argumentosGravados(arquivo);
    expect(valorDe(primeira!, "--resume")).toBe("3f2c1a8e-1b2c-4d5e-8f90-123456789abc");
    expect(valorDe(segunda!, "--session-id")).toBe(r.sessao);
    expect(sessoes).toEqual(["3f2c1a8e-1b2c-4d5e-8f90-123456789abc:retomada", r.sessao]);
  });

  it("no hub: Tentar de novo continua a conversa do Claude Code, e a entrega diz", async () => {
    const arquivo = join(pastaTemporaria(), "args.jsonl");
    process.env.CLAUDE_FALSO_ARGS = arquivo;
    const armazem = armazemDeTeste();
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()),
      pastaSaidas: pastaTemporaria(),
      claudeCode: criarClaudeCode(CLAUDE),
      esperas: [0],
    });
    try {
      await ia.conectar("claude_code", "");
      // O teste de conexão não deixa sessão no histórico do Claude Code.
      expect(argumentosGravados(arquivo)[0]).toContain("--no-session-persistence");

      // A primeira tentativa cai no meio.
      process.env.CLAUDE_FALSO_FALHA_NOVA = "1";
      let n = 0;
      armazem.transacao((r) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
      });
      await Promise.all(ia.rodar());
      expect(Object.values(ia.estado().falhas)[0]?.mensagem).toMatch(/A rede caiu no meio/);
      const sessao = valorDe(argumentosGravados(arquivo)[1]!, "--session-id");
      expect(sessao).toMatch(/^[0-9a-f-]{36}$/);

      // Tentar de novo: a mesma sessão continua.
      delete process.env.CLAUDE_FALSO_FALHA_NOVA;
      ia.tentarDeNovo(TAREFA.id);
      let entrega: ReturnType<typeof armazem.retrato>["vidas"][string]["eventos"][number] | undefined;
      for (let i = 0; i < 300 && !entrega; i++) {
        entrega = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega");
        if (!entrega) await new Promise((ok) => setTimeout(ok, 20));
      }
      expect(valorDe(argumentosGravados(arquivo)[2]!, "--resume")).toBe(sessao);
      expect(entrega?.texto).toContain("continuou: sim");
      expect(entrega?.dados?.retomada).toBe("continuou a conversa de antes no Claude Code");
    } finally {
      ia.parar();
    }
  }, 20_000); // sobe o Claude Code de mentira duas vezes: com a suíte inteira rodando, passa dos 5 s
});
