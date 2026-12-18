/**
 * Etapa 25 (v0.4 §15): comparar as IAs. O projeto de demonstração com os testes de verdade (o Node
 * do hub), as permissões só da cópia, a comparação com IAs de mentira (uma corrige, uma mexe nos
 * testes, uma falha, uma é parada) e o caminho inteiro no hub, com o Claude Code de mentira pelo
 * Tool Gateway.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ErroMotor, PROJETO_DE_DEMONSTRACAO, type Provedor } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarClaudeCode } from "../src/claude-code";
import { criarCofre } from "../src/cofre";
import { criarComparacoes, escreverProjeto, type MotorDaComparacao, permissoesDaCopia, rodarTestes, type UsoDaComparacao } from "../src/comparacao";
import { criarGateway } from "../src/gateway";
import { criarIa } from "../src/ia";
import type { EntradaDoMotor, MotorDeExecucao } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

const AQUI = fileURLToPath(new URL(".", import.meta.url));
const CLAUDE = ["node", join(AQUI, "claude-code-falso.mjs")];
const NODE = [process.execPath];
const CERTO = { procurar: "arredondar(total - cupom.valor)", trocar: "arredondar(total * (1 - cupom.valor / 100))" };

afterEach(() => {
  delete process.env.CLAUDE_FALSO_CORRIGIR;
});

/** Um motor de mentira: faz o que `fazer` mandar, com o executar do hub. */
function motorFalso(fazer: (e: EntradaDoMotor) => Promise<string>): MotorDeExecucao {
  return {
    adaptador: "chat",
    capacidades: { streaming: true, ferramentas: true, interromper: true, retomar: false, lacoProprio: false, ajudaColegas: true, mcpDeFora: true, aprovacoesProprias: false },
    ferramentas: "nativas",
    async rodar(e) {
      e.aoEvento?.({ tipo: "texto", pedaco: "Vou olhar. " });
      const texto = await fazer(e);
      return { texto, modelo: "modelo-falso", ms: 5, usos: [], tokens: { entrada: 100, saida: 20, chamadas: 2 } };
    },
  };
}

describe("Etapa 25: o projeto de demonstração e a cópia", () => {
  it("os testes rodam com o Node do hub: 5 de 8 antes, 8 de 8 com a correção", async () => {
    const pasta = pastaTemporaria();
    escreverProjeto(pasta);
    const antes = await rodarTestes(pasta, NODE);
    expect(antes.resumo).toEqual({ total: 8, passaram: 5, falharam: 3 });
    expect(antes.saida).toMatch(/not ok .* cupom percentual tira a porcentagem do total/);
    const arquivo = join(pasta, "src", "carrinho.js");
    writeFileSync(arquivo, readFileSync(arquivo, "utf8").replace(CERTO.procurar, CERTO.trocar));
    expect((await rodarTestes(pasta, NODE)).resumo).toEqual({ total: 8, passaram: 8, falharam: 0 });
  });

  it("as permissões da comparação: só a cópia, com caminhos relativos a ela", () => {
    const pasta = pastaTemporaria();
    const p = permissoesDaCopia(pasta);
    expect(p.resolver("src/carrinho.js")).toBe(join(pasta, "src", "carrinho.js"));
    expect(p.resolver(undefined)).toBe(pasta);
    expect(p.decidir("editar", join(pasta, "src", "carrinho.js"))).toEqual({ tipo: "permitir" });
    expect(p.decidir("ler", p.resolver("../fora.txt"))).toMatchObject({ tipo: "negar" });
    expect(p.decidir("executar", "/etc")).toMatchObject({ tipo: "negar" });
    expect(() => p.autorizar("/tmp", true)).toThrow(/só no projeto de demonstração/);
  });
});

describe("Etapa 25: a comparação, com IAs de mentira", () => {
  it("cada IA na própria cópia; o hub mede com os testes originais e monta o relatório", async () => {
    const dados = pastaTemporaria();
    const saidas = pastaTemporaria();
    const usos: UsoDaComparacao[] = [];
    const motores: Partial<Record<Provedor, MotorDeExecucao>> = {
      // Corrige o código, documenta, tenta um comando de fora (negado) e roda os testes.
      groq: motorFalso(async (e) => {
        await e.executar("rodar_testes", {});
        await e.executar("editar_codigo", { caminho: "src/carrinho.js", ...CERTO });
        await e.executar("editar_codigo", { caminho: "README.md", procurar: "Nenhuma ainda.", trocar: "- Cupom percentual corrigido." });
        await expect(e.executar("terminal", { comando: "curl https://exemplo.com" })).rejects.toThrow(/não deixou rodar/);
        await expect(e.executar("ler_codigo", { caminho: "../../segredo.txt" })).rejects.toThrow();
        await expect(e.executar("github", { acao: "ler" })).rejects.toThrow(/não entra na comparação/);
        const fim = await e.executar("rodar_testes", {});
        expect(fim).toMatch(/\[resumo: 8 de 8 passaram, 0 falharam\]/);
        return "Causa: o cupom percentual tirava reais. Testes: 8 de 8.";
      }),
      // "Corrige" mudando o teste: a medida do hub usa os originais.
      mistral: motorFalso(async (e) => {
        await e.executar("editar_codigo", { caminho: "test/carrinho.test.js", procurar: "180);", trocar: "190);" });
        return "Pronto.";
      }),
      openrouter: motorFalso(async () => {
        throw new ErroMotor("cota", "A cota acabou.");
      }),
    };
    const comparacoes = criarComparacoes({
      pastaDados: dados,
      pastaSaidas: saidas,
      node: NODE,
      motorDe: async (p): Promise<MotorDaComparacao> => ({ motor: motores[p]!, chave: "k", modelo: `${p}-modelo` }),
      instrucoes: () => "O seu trabalho: Desenvolvedor.",
      registrarUso: (u) => usos.push(u),
    });
    const c = comparacoes.comecar(["groq", "mistral", "openrouter"]);
    expect(() => comparacoes.comecar(["groq"])).toThrow(/Já há uma comparação rodando/);
    await comparacoes.terminar();

    const fim = comparacoes.atual()!;
    expect(fim).toMatchObject({ id: c.id, estado: "concluida", antes: { total: 8, passaram: 5, falharam: 3 } });
    const [groq, mistral, openrouter] = fim.ias;
    expect(groq).toMatchObject({
      estado: "concluida",
      modelo: "modelo-falso",
      testes: { total: 8, passaram: 8, falharam: 0 },
      tokens: { entrada: 100, saida: 20 },
      ferramentas: { rodar_testes: 2, editar_codigo: 2, terminal: 1, ler_codigo: 1, github: 1 },
      negadas: 1,
      pedacos: 1,
      mudanca: { documentou: true, mexeuNosTestes: false },
    });
    expect(groq!.pasta).toBe(join(fim.pasta!, "groq", "loja-demo"));
    expect(mistral).toMatchObject({ estado: "concluida", testes: { passaram: 5, total: 8 }, mudanca: { mexeuNosTestes: true, documentou: false } });
    expect(openrouter).toMatchObject({ estado: "falhou", erro: "A cota acabou.", testes: { passaram: 5 } });
    // Cada IA mexeu só na cópia dela.
    expect(readFileSync(join(fim.pasta!, "mistral", "loja-demo", "src", "carrinho.js"), "utf8")).toBe(PROJETO_DE_DEMONSTRACAO["src/carrinho.js"]);

    // O relatório nas saídas, ao lado das pastas, e o consumo na tabela de uso.
    expect(fim.relatorio).toBe(join(fim.pasta!, "relatorio.md"));
    expect(fim.pasta!.startsWith(join(saidas, "Comparações"))).toBe(true);
    const md = readFileSync(fim.relatorio!, "utf8");
    expect(md).toMatch(/\| Groq · modelo-falso \| corrigiu: os 8 testes passam \| 8 de 8 \|/);
    expect(md).toContain("mudou os testes. A medida do hub usou os originais.");
    expect(usos.map((u) => [u.provedor, u.ok])).toEqual([
      ["groq", true],
      ["mistral", true],
      ["openrouter", false],
    ]);
    // Guardada para a próxima vez que o hub abrir.
    const reaberta = criarComparacoes({ pastaDados: dados, pastaSaidas: saidas, node: NODE, motorDe: async () => ({}) as MotorDaComparacao, instrucoes: () => "" });
    expect(reaberta.atual()).toMatchObject({ id: c.id, estado: "concluida" });
  });

  it("parar interrompe a IA da vez; as outras nem começam", async () => {
    const lenta = motorFalso(
      (e) =>
        new Promise((_ok, falha) => {
          e.sinal.addEventListener("abort", () => falha(e.sinal.reason), { once: true });
        }),
    );
    const comparacoes = criarComparacoes({
      pastaDados: pastaTemporaria(),
      pastaSaidas: pastaTemporaria(),
      node: NODE,
      motorDe: async () => ({ motor: lenta, chave: "k", modelo: "m" }),
      instrucoes: () => "O seu trabalho: Desenvolvedor.",
    });
    comparacoes.comecar(["groq", "mistral"]);
    for (let i = 0; i < 200 && comparacoes.atual()!.ias[0]!.estado !== "rodando"; i++) await new Promise((ok) => setTimeout(ok, 10));
    expect(comparacoes.parar()).toBe(true);
    await comparacoes.terminar();
    expect(comparacoes.atual()).toMatchObject({ estado: "parada", ias: [{ estado: "parada" }, { estado: "parada" }] });
    expect(comparacoes.parar()).toBe(false);
    expect(readFileSync(comparacoes.atual()!.relatorio!, "utf8")).toMatch(/A comparação foi parada antes do fim\./);
  });
});

describe("Etapa 25: no hub, com o Claude Code pelo Tool Gateway", () => {
  let http: Server | undefined;
  afterEach(() => http?.close());

  it("o Claude Code faz a tarefa com as ferramentas do hub, e o consumo entra no Desempenho", async () => {
    const gateway = criarGateway(() => `http://127.0.0.1:${(http!.address() as AddressInfo).port}`);
    http = createServer(async (req, res) => {
      const partes: Buffer[] = [];
      for await (const p of req) partes.push(p as Buffer);
      const texto = Buffer.concat(partes).toString();
      await gateway.tratar(req, res, texto ? JSON.parse(texto) : undefined);
    });
    await new Promise<void>((pronto) => http!.listen(0, "127.0.0.1", pronto));
    process.env.CLAUDE_FALSO_CORRIGIR = "1";
    const armazem = armazemDeTeste();
    const saidas = pastaTemporaria();
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()),
      pastaSaidas: saidas,
      claudeCode: criarClaudeCode(CLAUDE),
      gateway,
      esperas: [0],
    });
    try {
      await ia.conectar("claude_code", "");
      const c = ia.comparacoes.comecar(["claude_code"]);
      await ia.comparacoes.terminar();
      const fim = ia.comparacoes.atual()!;
      expect(fim.id).toBe(c.id);
      const [cc] = fim.ias;
      expect(cc).toMatchObject({
        provedor: "claude_code",
        estado: "concluida",
        testes: { total: 8, passaram: 8, falharam: 0 },
        ferramentas: { rodar_testes: 2, ler_codigo: 1, editar_codigo: 2, terminal: 1 },
        negadas: 1,
        mudanca: { documentou: true, mexeuNosTestes: false },
      });
      expect(cc!.resposta).toMatch(/antes: \[resumo: 5 de 8 passaram, 3 falharam\]; depois: \[resumo: 8 de 8 passaram, 0 falharam\]/);
      // As instruções são as da receita de desenvolvimento.
      expect(cc!.resposta).toMatch(/instruções: .*O seu trabalho: Desenvolvedor/);
      expect(existsSync(fim.relatorio!)).toBe(true);
      // O consumo entra na tabela de uso, como o de uma etapa.
      expect(armazem.consumo("2000-01-01", { execucao_id: c.id })).toMatchObject([{ provedor: "claude_code", chamadas: 1, entrada: 40, saida: 9 }]);
      expect(gateway.abertos()).toBe(0);
    } finally {
      ia.parar();
    }
  }, 20_000); // sobe o Claude Code de mentira e o MCP: com a suíte inteira rodando, passa dos 5 s
});
