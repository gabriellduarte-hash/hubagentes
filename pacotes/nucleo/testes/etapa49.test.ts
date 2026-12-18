/**
 * Etapa 49 (D113): um agente que fala o ACP vira uma IA do hub. Aqui, o vocabulário: o que o
 * agente pede vira o pedido do hub, e o que ele fez vira cartão na conversa.
 */
import { describe, expect, it } from "vitest";
import {
  adaptadorDaIa,
  capacidadesDaIa,
  descreverCapacidades,
  FERRAMENTAS_DO_ACP,
  listarModelos,
  ORDEM_PROVEDORES,
  pedidoDaPropria,
  PROVEDORES,
  usoDaPropria,
} from "../src/index";

describe("Etapa 49: o agente ACP no vocabulário do hub", () => {
  it("é uma IA de terminal experimental, com o login dele e o laço dele", () => {
    expect(ORDEM_PROVEDORES.at(-1)).toBe("acp");
    expect(PROVEDORES.acp.conecta).toBe("acp");
    expect(PROVEDORES.acp.navegador).toBe(false);
    expect(PROVEDORES.acp.experimental).toBe(true);
    expect(adaptadorDaIa("acp")).toBe("acp");
    const c = capacidadesDaIa("acp");
    expect(c.lacoProprio).toBe(true);
    expect(c.aprovacoesProprias).toBe(true);
    expect(c.retomar).toBe(true);
    expect(c.mcpDeFora).toBe(false);
    // A janela é a do agente (ele diz no meio do trabalho); o hub não inventa um número.
    expect(descreverCapacidades(c).at(-1)).toBe("a janela do próprio agente");
    expect(descreverCapacidades(capacidadesDaIa("codex")).at(-1)).toBe("janela de 200 mil tokens");
  });

  it("o modelo é o do próprio agente, sem perguntar a ninguém", async () => {
    const modelos = await listarModelos("acp", "", (() => {
      throw new Error("não deve chamar a rede");
    }) as unknown as typeof fetch);
    expect(modelos).toEqual([{ id: "padrão", nome: "Modelo do próprio agente", recomendado: true }]);
  });

  it("as ferramentas do agente caem nos serviços do hub (arquivos, terminal, web)", () => {
    expect(FERRAMENTAS_DO_ACP.arquivos).toEqual(["acp.read", "acp.search", "acp.edit", "acp.delete", "acp.move"]);
    expect(FERRAMENTAS_DO_ACP.terminal).toEqual(["acp.execute"]);
    expect(FERRAMENTAS_DO_ACP.web).toEqual(["acp.fetch"]);
  });

  it("o pedido: ler, editar, criar, apagar, mover, rodar e abrir página", () => {
    expect(pedidoDaPropria("acp.read", { caminho: "/p/vendas.csv" })).toMatchObject({ servico: "arquivos", acao: "ler", alvo: "/p/vendas.csv", equivalente: "ler_arquivo" });
    expect(pedidoDaPropria("acp.edit", { caminho: "/p/t.py", antes: "a = 1", depois: "a = 2" })).toMatchObject({
      acao: "editar",
      verbo: "editar",
      equivalente: "editar_codigo",
    });
    // Sem o "antes", é um arquivo novo: salvar, não editar.
    expect(pedidoDaPropria("acp.edit", { caminho: "/p/novo.md", depois: "# Oi" })).toMatchObject({ acao: "escrever", verbo: "salvar", equivalente: "salvar_arquivo" });
    expect(pedidoDaPropria("acp.delete", { caminho: "/p/velho.txt" })).toMatchObject({ acao: "editar", verbo: "apagar" });
    expect(pedidoDaPropria("acp.move", { caminho: "/p/a.txt", titulo: "Mover a.txt para b.txt" })).toMatchObject({ verbo: "mover", detalhe: "Mover a.txt para b.txt" });
    expect(pedidoDaPropria("acp.execute", { comando: "npm test" })).toMatchObject({ servico: "terminal" });
    expect(pedidoDaPropria("acp.fetch", { url: "https://exemplo.com" })).toMatchObject({ servico: "web", acao: "ler", equivalente: "ler_pagina" });
    // O que o hub não conhece (acp.other) fica de fora: nega.
    expect(pedidoDaPropria("acp.other", {})).toBeUndefined();
  });

  it("o cartão diz o que fez, com o diff, a saída e o aviso de quando não pediu", () => {
    const editou = usoDaPropria("acp.edit", { caminho: "/p/totais.py", antes: "total = 0", depois: "total = sum(v)\nprint(total)" }, { ok: true });
    expect(editou?.resumo.split("\n")[0]).toBe("Editou totais.py");
    expect(editou?.resumo).toContain("sum(v)");
    expect(editou).toMatchObject({ mais: 2, menos: 1 });

    const criou = usoDaPropria("acp.edit", { caminho: "/p/novo.md", depois: "# Oi" }, { ok: true });
    expect(criou?.resumo.split("\n")[0]).toBe("Criou novo.md");

    const rodou = usoDaPropria("acp.execute", { comando: "npm test", sem_pedir: true }, { ok: true, resultado: "3 passaram" });
    expect(rodou?.resumo).toBe("Rodou `npm test` (sem pedir ao hub)");
    expect(rodou?.saida).toBe("3 passaram");

    expect(usoDaPropria("acp.read", { caminho: "/p/vendas.csv" }, { ok: true })?.resumo).toBe("Leu vendas.csv");
    expect(usoDaPropria("acp.fetch", { url: "https://exemplo.com/a" }, { ok: true })?.resumo).toBe("Leu a página exemplo.com/a");
    // O "sem pedir" só vale para o agente ACP.
    expect(usoDaPropria("Bash", { command: "ls", sem_pedir: true }, { ok: true })?.resumo).toBe("Rodou `ls`");
  });
});
