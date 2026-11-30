import { writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { argumentosDaEtapa, criarClaudeCode } from "../src/claude-code";
import { criarCofre } from "../src/cofre";
import { criarGateway } from "../src/gateway";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const FALSO = ["node", join(import.meta.dirname, "claude-code-falso.mjs")];

afterEach(() => {
  delete process.env.CLAUDE_FALSO_SEM_LOGIN;
  delete process.env.CLAUDE_FALSO_LER;
});

describe("Claude Code da pessoa como motor (D39)", () => {
  it("confere se está instalado e se a pessoa entrou (o login é do próprio Claude Code)", async () => {
    const cc = criarClaudeCode(FALSO);
    expect(await cc.detectar()).toEqual({ instalado: true, versao: "2.1.400 (Claude Code)" });
    expect(await cc.conta()).toEqual({ logado: true, metodo: "claude.ai" });
    process.env.CLAUDE_FALSO_SEM_LOGIN = "1";
    expect(await cc.conta()).toEqual({ logado: false, metodo: "none" });
    expect(await criarClaudeCode(["comando-que-nao-existe-hubagentes"]).detectar()).toEqual({ instalado: false });
  });

  it("roda sem tela, sem as ferramentas próprias, só com o servidor MCP da etapa", () => {
    const args = argumentosDaEtapa(
      { instrucoes: "x", pedido: "y", cwd: "/tmp", modelo: "haiku", gateway: { url: "http://127.0.0.1:1/mcp/etapa/abc", ferramentas: ["ler_arquivo", "listar_pasta"] } },
      "/tmp/instrucoes.md",
    );
    expect(args.slice(0, 5)).toEqual(["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages"]);
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(args).toContain("--strict-mcp-config");
    expect(JSON.parse(args[args.indexOf("--mcp-config") + 1]!)).toEqual({ mcpServers: { hubagentes: { type: "http", url: "http://127.0.0.1:1/mcp/etapa/abc" } } });
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__hubagentes__ler_arquivo,mcp__hubagentes__listar_pasta");
    expect(args.slice(-2)).toEqual(["--model", "haiku"]);
    expect(argumentosDaEtapa({ instrucoes: "x", pedido: "y", cwd: "/tmp", modelo: "padrão" }, "/a")).not.toContain("--model");
  });

  it("sem login, a etapa para pedindo para entrar no terminal", async () => {
    process.env.CLAUDE_FALSO_SEM_LOGIN = "1";
    await expect(criarClaudeCode(FALSO).rodar({ instrucoes: "x", pedido: "y", cwd: pastaTemporaria() })).rejects.toMatchObject({
      tipo: "chave",
      ajuda: { texto: expect.stringContaining("claude auth login") },
    });
  });
});

describe("Tool Gateway: as ferramentas do hub para o Claude Code (D39)", () => {
  let http: Server | undefined;
  afterEach(() => http?.close());

  it("o Claude Code faz a etapa usando ler_arquivo do hub, com permissão e registro", async () => {
    const gateway = criarGateway(() => `http://127.0.0.1:${(http!.address() as AddressInfo).port}`);
    http = createServer(async (req, res) => {
      const partes: Buffer[] = [];
      for await (const p of req) partes.push(p as Buffer);
      const texto = Buffer.concat(partes).toString();
      await gateway.tratar(req, res, texto ? JSON.parse(texto) : undefined);
    });
    await new Promise<void>((pronto) => http!.listen(0, "127.0.0.1", pronto));

    const pasta = pastaTemporaria();
    writeFileSync(join(pasta, "pedido.txt"), "Pedido do cliente: 3 caixas de papel A4.");
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(pasta, false);
    process.env.CLAUDE_FALSO_LER = join(pasta, "pedido.txt");

    const armazem = armazemDeTeste();
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes,
      pastaSaidas: pastaTemporaria(),
      claudeCode: criarClaudeCode(FALSO),
      gateway,
      esperas: [0],
    });
    try {
      // Conectar: instalado, logado e respondendo; vira a IA da equipe.
      const conexao = await ia.conectar("claude_code", "");
      expect(conexao).toMatchObject({ daEquipe: true, teste: { modelo: "padrão", respondeu: "claude-opus-5-5", streaming: true } });

      let n = 0;
      armazem.transacao((r) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno, agentes: r.espaco.agentes };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
      });
      await Promise.all(ia.rodar());
      const eventos = armazem.retrato().vidas[TAREFA.id]!.eventos;
      const entrega = eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.texto).toContain("Triagem feita pelo Claude Code.");
      expect(entrega?.texto).toMatch(/ferramentas: .*ler_arquivo/);
      expect(entrega?.texto).toMatch(/leu: Conteúdo de .*pedido\.txt: Pedido do cliente: 3 caixas/);
      expect(entrega?.texto).toContain("sem ferramentas próprias: true");
      expect(entrega?.dados?.via).toBe("Claude Code · claude-opus-5-5");
      // O uso da ferramenta entrou na conversa, como o das outras IAs.
      expect(eventos.find((e) => e.tipo === "ferramenta")?.texto).toMatch(/pedido\.txt/);
      // O endereço da etapa saiu do ar.
      expect(gateway.abertos()).toBe(0);
      // O consumo entra na conta, com os tokens que o Claude Code informou.
      const uso = armazem.db.prepare("SELECT provedor, tokens_entrada, tokens_saida FROM uso WHERE tarefa_id = ?").get(TAREFA.id);
      expect(uso).toMatchObject({ provedor: "claude_code", tokens_entrada: 40, tokens_saida: 9 });
    } finally {
      ia.parar();
    }
  });
});
