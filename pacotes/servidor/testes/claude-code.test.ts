import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { argumentosDaEtapa, criarClaudeCode } from "../src/claude-code";
import { criarCofre } from "../src/cofre";
import { criarGateway } from "../src/gateway";
import { criarPermissoes } from "../src/permissoes";
import { pastaTemporaria } from "./apoio";

const FALSO = ["node", join(import.meta.dirname, "claude-code-falso.mjs")];

afterEach(() => {
  delete process.env.CLAUDE_FALSO_SEM_LOGIN;
  delete process.env.CLAUDE_FALSO_LER;
  delete process.env.CLAUDE_FALSO_PROPRIAS;
  delete process.env.CLAUDE_FALSO_ARGS;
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
    // D130: só a das skills.
    expect(args[args.indexOf("--tools") + 1]).toBe("Skill");
    expect(args).toContain("--strict-mcp-config");
    expect(JSON.parse(args[args.indexOf("--mcp-config") + 1]!)).toEqual({ mcpServers: { hubagentes: { type: "http", url: "http://127.0.0.1:1/mcp/etapa/abc" } } });
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__hubagentes__ler_arquivo,mcp__hubagentes__listar_pasta");
    expect(args.slice(-2)).toEqual(["--model", "haiku"]);
    expect(argumentosDaEtapa({ instrucoes: "x", pedido: "y", cwd: "/tmp", modelo: "padrão" }, "/a")).not.toContain("--model");
  });

  it("Etapa 34: com as próprias, todo pedido de permissão vai para o hub", () => {
    const op = {
      instrucoes: "x",
      pedido: "y",
      cwd: "/p/loja",
      gateway: { url: "http://127.0.0.1:1/mcp/etapa/abc", ferramentas: ["enviar_email"], permissao: true },
      proprias: { ferramentas: ["Read", "Edit", "Bash"], pastas: ["/p/docs", "/p/notas"] },
    };
    const args = argumentosDaEtapa(op, "/a", undefined, { restrito: true });
    expect(args[args.indexOf("--tools") + 1]).toBe("Read,Edit,Bash,Skill");
    expect(args).toContain("--restricted");
    expect(args[args.indexOf("--permission-mode") + 1]).toBe("default");
    expect(args[args.indexOf("--permission-prompt-tool") + 1]).toBe("mcp__hubagentes__permissao");
    // Nem a leitura nas pastas de trabalho passa sem o hub.
    expect(JSON.parse(args[args.indexOf("--settings") + 1]!)).toEqual({ permissions: { ask: ["Read", "Edit", "Bash"] } });
    expect(args.slice(args.indexOf("--add-dir"), args.indexOf("--add-dir") + 3)).toEqual(["--add-dir", "/p/docs", "/p/notas"]);
    // As do hub que sobram seguem liberadas; a de permissão não (só o Claude Code chama).
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__hubagentes__enviar_email");
    // Antes da 2.1.248, sem o --restricted; sem a permissão pelo hub, nada das próprias.
    expect(argumentosDaEtapa(op, "/a")).not.toContain("--restricted");
    const semHub = argumentosDaEtapa({ ...op, gateway: { ...op.gateway, permissao: false } }, "/a");
    expect(semHub[semHub.indexOf("--tools") + 1]).toBe("Skill");
    expect(semHub).not.toContain("--permission-prompt-tool");
  });

  it("sem login, a etapa para pedindo para entrar no terminal", async () => {
    process.env.CLAUDE_FALSO_SEM_LOGIN = "1";
    await expect(criarClaudeCode(FALSO).rodar({ instrucoes: "x", pedido: "y", cwd: pastaTemporaria() })).rejects.toMatchObject({
      tipo: "chave",
      ajuda: { texto: expect.stringContaining("claude auth login") },
    });
  });
});
