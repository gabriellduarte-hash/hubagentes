/**
 * Etapa 45: o que as IAs de terminal fazem chega ao hub, para a visão de terminal: os comandos e
 * os arquivos do Codex (com as linhas contadas), a lista de afazeres (o plano do Codex, o TodoWrite
 * do Claude Code) e o contexto ocupado. A cópia das pastas também conta as linhas.
 *
 * Tudo com o Codex e o Claude Code de mentira (codex-falso.mjs, claude-code-falso.mjs).
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { comecarRodada, type ContextoVida, type EventoDoMotor, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarClaudeCode } from "../src/claude-code";
import { afazeresDoCodex, contextoDoCodex, criarCodex, itemDoCodex } from "../src/codex";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { eventosDoItem, motorClaudeCode, motorCodex } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const AQUI = fileURLToPath(new URL(".", import.meta.url));
const CODEX = [process.execPath, join(AQUI, "codex-falso.mjs")];
const CLAUDE = [process.execPath, join(AQUI, "claude-code-falso.mjs")];

beforeAll(() => {
  process.env.CODEX_FALSO_TERMINAL = "1";
  process.env.CLAUDE_FALSO_LISTA = "1";
});
afterAll(() => {
  delete process.env.CODEX_FALSO_TERMINAL;
  delete process.env.CLAUDE_FALSO_LISTA;
});

describe("Etapa 45: os itens do Codex", () => {
  it("lê o comando, as ações dele e a saída; o código diferente de zero não é ok", () => {
    const ler = itemDoCodex(
      { type: "commandExecution", id: "c1", command: "cat a.txt", cwd: "/p", status: "completed", commandActions: [{ type: "read", command: "cat a.txt", name: "a.txt", path: "/p/a.txt" }], aggregatedOutput: "oi", exitCode: 0 },
      true,
    );
    expect(ler).toEqual({ tipo: "comando", id: "c1", fim: true, comando: "cat a.txt", cwd: "/p", ok: true, saida: "oi", codigo: 0, acoes: [{ tipo: "ler", caminho: "/p/a.txt", nome: "a.txt" }] });
    const teste = itemDoCodex({ type: "commandExecution", id: "c2", command: "npm test", status: "failed", commandActions: [{ type: "unknown" }], exitCode: 1 }, true);
    expect(teste).toMatchObject({ ok: false, codigo: 1, acoes: [{ tipo: "outro" }] });
    // Começando: ainda sem resultado, mas já é ok (a frase "Rodando…").
    expect(itemDoCodex({ type: "commandExecution", id: "c3", command: ["ls", "-la"], status: "inProgress" }, false)).toMatchObject({ comando: "ls -la", fim: false, ok: true });
  });

  it("lê as mudanças de arquivos: o tipo (objeto ou texto) e as linhas pelo diff ou pelo conteúdo", () => {
    const item = itemDoCodex(
      {
        type: "fileChange",
        id: "f1",
        status: "completed",
        changes: [
          { path: "/p/a.py", kind: { type: "update", move_path: null }, diff: "@@ -1,2 +1,3 @@\n x\n-y\n+z\n+w\n" },
          { path: "/p/novo.md", kind: { type: "add" }, diff: "# Novo\n\ntexto\n" },
          { path: "/p/velho.md", kind: "delete", diff: "a\nb\n" },
          { semCaminho: true },
        ],
      },
      true,
    );
    expect(item).toMatchObject({
      tipo: "arquivos",
      ok: true,
      mudancas: [
        { caminho: "/p/a.py", tipo: "mudou", mais: 2, menos: 1 },
        { caminho: "/p/novo.md", tipo: "criado", mais: 3, menos: 0 },
        { caminho: "/p/velho.md", tipo: "apagado", mais: 0, menos: 2 },
      ],
    });
    expect(itemDoCodex({ type: "agentMessage", text: "oi" }, true)).toBeUndefined();
    expect(itemDoCodex({ type: "fileChange", changes: [] }, true)).toBeUndefined();
  });

  it("o plano vira a lista de afazeres; o uso dos tokens, o contexto ocupado", () => {
    expect(
      afazeresDoCodex({
        plan: [
          { step: "Ler", status: "completed" },
          { step: "Calcular", status: "inProgress" },
          { step: "Testar", status: "pending" },
          { step: "  ", status: "pending" },
        ],
      }),
    ).toEqual([
      { texto: "Ler", estado: "feito" },
      { texto: "Calcular", estado: "fazendo" },
      { texto: "Testar", estado: "falta" },
    ]);
    expect(contextoDoCodex({ tokenUsage: { last: { totalTokens: 6000 }, total: { totalTokens: 9000 }, modelContextWindow: 200000 } })).toEqual({ usados: 6000, janela: 200000 });
    expect(contextoDoCodex({ tokenUsage: { last: { inputTokens: 10, outputTokens: 5 }, modelContextWindow: null } })).toEqual({ usados: 15 });
    expect(contextoDoCodex({})).toBeUndefined();
  });

  it("nos eventos do hub: começou é a ferramenta pedida; terminou vira o uso próprio (um por arquivo)", () => {
    const comando = itemDoCodex({ type: "commandExecution", id: "c1", command: "cat a.txt", status: "completed", commandActions: [{ type: "read", path: "/p/a.txt", name: "a.txt" }], exitCode: 0 }, true)!;
    expect(eventosDoItem({ ...comando, fim: false })).toEqual([{ tipo: "ferramenta_pedida", ferramenta: "ler_arquivo", argumentos: { caminho: "/p/a.txt" } }]);
    const fim = eventosDoItem(comando);
    expect(fim[0]).toEqual({ tipo: "ferramenta_feita", ferramenta: "ler_arquivo", ok: true });
    expect(fim[1]).toMatchObject({ tipo: "ferramenta_propria", ferramenta: "codex.comando", ok: true });
    const arquivos = itemDoCodex({ type: "fileChange", id: "f", status: "completed", changes: [{ path: "a", kind: { type: "add" }, diff: "x\n" }, { path: "b", kind: { type: "update" }, diff: "@@\n-1\n+2\n" }] }, true)!;
    expect(eventosDoItem(arquivos).filter((e) => e.tipo === "ferramenta_propria")).toHaveLength(2);
  });
});

describe("Etapa 45: os motores mandam os afazeres e o contexto", () => {
  it("o Codex: os comandos e os arquivos como usos próprios, o plano até o fim e o contexto com a janela", async () => {
    const codex = criarCodex(CODEX);
    const eventos: EventoDoMotor[] = [];
    try {
      const r = await motorCodex(codex).rodar({
        provedor: "codex",
        chave: "",
        modelo: "padrão",
        instrucoes: "Você testa.",
        pedido: "Some os totais.",
        ferramentas: [],
        executar: async () => "",
        sinal: AbortSignal.timeout(20_000),
        aoEvento: (e) => eventos.push(e),
        cwd: pastaTemporaria(),
      });
      expect(r.texto).toMatch(/^Feito/);
      const proprias = eventos.filter((e) => e.tipo === "ferramenta_propria");
      expect(proprias.map((e) => e.ferramenta)).toEqual(["codex.comando", "codex.arquivo", "codex.arquivo", "codex.comando"]);
      expect(proprias[1]).toMatchObject({ argumentos: { caminho: "/tmp/x/totais.py", tipo: "mudou", mais: 2, menos: 1 } });
      expect(proprias[2]).toMatchObject({ argumentos: { caminho: "/tmp/x/README.md", tipo: "criado", mais: 3, menos: 0 } });
      expect(proprias[3]).toMatchObject({ ok: false, resultado: "1 falhou" });
      const listas = eventos.filter((e) => e.tipo === "afazeres");
      expect(listas).toHaveLength(4);
      expect(listas.at(-1)).toEqual({ tipo: "afazeres", itens: ["Ler a planilha", "Calcular os totais", "Rodar os testes"].map((texto) => ({ texto, estado: "feito" })) });
      expect(eventos.find((e) => e.tipo === "contexto")).toEqual({ tipo: "contexto", usados: 6000, janela: 200000 });
      // O resultado também conta o que o Codex fez (a conferência da Etapa 39 lê os usos).
      expect(r.usos.map((u) => u.ferramenta)).toEqual(["codex.comando", "codex.arquivo", "codex.arquivo", "codex.comando"]);
    } finally {
      codex.fechar();
    }
  });

  it("o Claude Code: o TodoWrite só numa etapa de trabalho, como lista; o contexto de cada resposta e a janela no fim", async () => {
    const eventos: EventoDoMotor[] = [];
    const ferramenta = { id: "ler_arquivo", nome: "Ler", descricao: "Lê.", acesso: "ler" as const, entrada: (await import("zod")).z.object({ caminho: (await import("zod")).z.string() }) };
    // Sem o Tool Gateway: o Claude Code de mentira não precisa dele para mandar a lista.
    {
      await motorClaudeCode(criarClaudeCode(CLAUDE), undefined).rodar({
        provedor: "claude_code",
        chave: "",
        modelo: "padrão",
        instrucoes: "Você testa.",
        pedido: "Faça a triagem.",
        ferramentas: [ferramenta],
        executar: async () => "",
        sinal: AbortSignal.timeout(20_000),
        aoEvento: (e) => eventos.push(e),
        cwd: pastaTemporaria(),
      });
    }
    const listas = eventos.filter((e) => e.tipo === "afazeres");
    expect(listas.at(-1)).toEqual({ tipo: "afazeres", itens: [{ texto: "Ler o pedido", estado: "feito" }, { texto: "Escrever a triagem", estado: "feito" }] });
    // O TodoWrite não vira cartão de ferramenta.
    expect(eventos.some((e) => e.tipo === "ferramenta_propria")).toBe(false);
    const contextos = eventos.filter((e) => e.tipo === "contexto");
    expect(contextos[0]).toEqual({ tipo: "contexto", usados: 2040 });
    expect(contextos.at(-1)).toEqual({ tipo: "contexto", usados: 49, janela: 200000 });

    // Sem ferramenta nenhuma (a conversa, Etapa 46): nem o TodoWrite.
    const semNada: EventoDoMotor[] = [];
    const r = await motorClaudeCode(criarClaudeCode(CLAUDE), undefined).rodar({
      provedor: "claude_code",
      chave: "",
      modelo: "padrão",
      instrucoes: "Você conversa.",
      pedido: "Oi",
      ferramentas: [],
      executar: async () => "",
      sinal: AbortSignal.timeout(20_000),
      aoEvento: (e) => semNada.push(e),
      cwd: pastaTemporaria(),
    });
    expect(r.texto).toContain("sem ferramentas próprias: true");
    expect(semNada.some((e) => e.tipo === "afazeres")).toBe(false);
  });
});

describe("Etapa 45: no hub, com o Codex", () => {
  it("a conversa registra o que o Codex fez (com as linhas), e a entrega guarda os afazeres e o contexto", async () => {
    const armazem = armazemDeTeste();
    const codex = criarCodex(CODEX);
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()),
      pastaSaidas: pastaTemporaria(),
      codex,
      esperas: [0],
    });
    try {
      let n = 0;
      armazem.transacao((r) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
      });
      // O login é do próprio Codex: o de mentira entra sozinho (como se a pessoa tivesse entrado no
      // navegador), o Codex vira a IA principal e a etapa começa.
      await ia.entrarNoCodex();
      const entregue = () => armazem.retrato().vidas[TAREFA.id]!.eventos.some((e) => e.tipo === "entrega");
      for (let i = 0; i < 400 && !entregue(); i++) {
        // O Codex de mentira pede a aprovação de um comando no fim: a pessoa permite.
        for (const p of Object.values(ia.estado().pedidos)) ia.responder(p.tarefaId, p.id, true);
        await new Promise((ok) => setTimeout(ok, 20));
      }
      // Só a primeira etapa: assim que ela entrega, a segunda já pode ter começado (e o Codex de
      // mentira faz as mesmas ações nela).
      const eventos = armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.no_id === "triagem");
      const usos = eventos.filter((e) => e.tipo === "ferramenta");
      expect(usos.map((e) => e.texto.split("\n")[0])).toEqual(["Leu vendas.csv", "Editou totais.py", "Criou README.md", "Rodou `npm test`"]);
      expect(usos[1]!.dados).toMatchObject({ ferramenta: "editar_codigo", propria: "codex.arquivo", mais: 2, menos: 1, ok: true });
      expect(usos[2]!.dados).toMatchObject({ ferramenta: "salvar_arquivo", mais: 3, menos: 0 });
      expect(usos[3]!.dados).toMatchObject({ ferramenta: "terminal", ok: false, saida: "1 falhou" });
      const entrega = eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.dados?.afazeres).toEqual(["Ler a planilha", "Calcular os totais", "Rodar os testes"].map((texto) => ({ texto, estado: "feito" })));
      expect(entrega?.dados?.contexto).toEqual({ usados: 6000, janela: 200000 });
    } finally {
      ia.parar();
      codex.fechar();
    }
  }, 20_000);
});
