import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { Armazem } from "../src/armazem";
import { armazemDeTeste, pastaTemporaria, planta, TAREFA } from "./apoio";

describe("armazém", () => {
  it("começa vazio e guarda o que foi importado", () => {
    const novo = new Armazem(pastaTemporaria());
    expect(novo.retrato()).toMatchObject({ revisao: 0, espaco: { tarefas: [] }, vidas: {} });
    expect(novo.retrato().espaco).not.toHaveProperty("agentes");
    const a = armazemDeTeste();
    const r = a.retrato();
    expect(r.espaco.tarefas.map((t) => t.id)).toEqual(["emails"]);
    expect(r.espaco.tarefas[0]!.fluxo.nos.filter((n) => n.tipo === "parte")).toHaveLength(3);
    // Outro objeto Armazem na mesma pasta lê o mesmo arquivo (é o que o processo MCP faz).
    expect(new Armazem(a.pasta).retrato()).toEqual(r);
  });

  it("aplica mudanças com a revisão certa e recusa as desatualizadas", () => {
    const a = armazemDeTeste();
    const antes = a.retrato();
    const caderno = { ...antes.espaco.caderno, empresa: "Papelaria Nova" };
    const ok = a.aplicar([{ secao: "caderno", base: antes.revisoes.caderno!, valor: caderno }]);
    expect(ok.conflitos).toEqual([]);
    expect(ok.retrato.espaco.caderno.empresa).toBe("Papelaria Nova");
    expect(ok.retrato.revisao).toBe(antes.revisao + 1);

    // Mesma base de antes: alguém já mudou a seção, então é conflito e nada muda.
    const atrasada = a.aplicar([{ secao: "caderno", base: antes.revisoes.caderno!, valor: { ...caderno, empresa: "Outra" } }]);
    expect(atrasada.conflitos).toEqual(["caderno"]);
    expect(atrasada.retrato.espaco.caderno.empresa).toBe("Papelaria Nova");
  });

  it("aceita rascunho (nome vazio) mas recusa forma errada", () => {
    const a = armazemDeTeste();
    const r = a.retrato();
    const rascunho = [{ ...TAREFA, nome: "" }];
    expect(a.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas!, valor: rascunho }]).recusadas).toEqual([]);
    const lixo = a.aplicar([
      // D82: a seção dos agentes não existe mais.
      { secao: "agentes", base: 0, valor: [{ nome: 3 }] },
      { secao: "segredo", base: 0, valor: 1 },
    ]);
    expect(lixo.recusadas).toEqual(["agentes", "segredo"]);
  });

  it("vidas: cria, valida e apaga por tarefa", () => {
    const a = armazemDeTeste();
    const criada = a.aplicar([{ secao: "vidas/emails", base: 0, valor: vidaNova() }]);
    expect(criada.retrato.vidas.emails).toEqual({ eventos: [], rodadas: [] });
    expect(a.aplicar([{ secao: "vidas/outra", base: 0, valor: { eventos: "não" } }]).recusadas).toEqual(["vidas/outra"]);
    const rev = a.retrato().revisoes["vidas/emails"]!;
    expect(a.aplicar([{ secao: "vidas/emails", base: rev, valor: null }]).retrato.vidas).toEqual({});
  });

  it("transação grava só as vidas que mudaram e solta a trava mesmo com erro", () => {
    const a = armazemDeTeste();
    const rev = a.revisao();
    expect(a.transacao(() => ({ resultado: "nada" }))).toBe("nada");
    expect(a.revisao()).toBe(rev);
    a.transacao(() => ({ vidas: { emails: vidaNova() }, resultado: null }));
    expect(a.revisao()).toBe(rev + 1);
    expect(() =>
      a.transacao(() => {
        throw new Error("falhou");
      }),
    ).toThrow("falhou");
    // A transação que falhou não gravou nada, e a próxima escreve normalmente (nada ficou travado).
    expect(a.revisao()).toBe(rev + 1);
    a.transacao(() => ({ vidas: { emails: vidaNova() }, resultado: null }));
    expect(a.revisao()).toBe(rev + 2);
  });

  it("dois processos no mesmo banco: o que um grava o outro lê (etapa 4)", () => {
    const pasta = pastaTemporaria();
    const servidor = new Armazem(pasta);
    servidor.substituir({ versao: 2, caderno: planta.caderno, tarefas: [TAREFA] });
    const mcp = new Armazem(pasta);
    mcp.transacao(() => ({ vidas: { emails: vidaNova() }, resultado: null }));
    expect(Object.keys(servidor.retrato().vidas)).toEqual(["emails"]);
    expect(servidor.revisao()).toBe(mcp.revisao());
  });

  it("importa o espaco.json de antes da etapa 4 e guarda o arquivo como backup", () => {
    const pasta = pastaTemporaria();
    const antigo = {
      formato: 1,
      revisao: 7,
      caderno: { rev: 3, valor: planta.caderno },
      agentes: { rev: 4, valor: [{ id: "dot", arquetipo: "assistente-geral", nome: "Dot", tom: { formalidade: "alta" }, respostas: {}, regras: [] }] },
      tarefas: { rev: 5, valor: [TAREFA] },
      vidas: { emails: { rev: 7, valor: vidaNova() } },
    };
    writeFileSync(join(pasta, "espaco.json"), JSON.stringify(antigo));
    const a = new Armazem(pasta);
    const r = a.retrato();
    expect(r.revisao).toBe(7);
    expect(r.revisoes).toMatchObject({ caderno: 3, tarefas: 5, "vidas/emails": 7 });
    // D82: os agentes de antes viram o tom do caderno, e a seção some.
    expect(r.revisoes).not.toHaveProperty("agentes");
    expect(r.espaco.caderno.tom.formalidade).toBe("alta");
    expect(r.espaco.tarefas[0]?.id).toBe("emails");
    expect(existsSync(join(pasta, "espaco.json"))).toBe(false);
    expect(JSON.parse(readFileSync(join(pasta, "espaco.json.migrado"), "utf8")).revisao).toBe(7);
    // Abrir de novo não importa duas vezes.
    expect(new Armazem(pasta).retrato().revisao).toBe(7);
  });

  it("consumo: soma as chamadas por provedor desde uma data", () => {
    const a = armazemDeTeste();
    const base = { tarefa_id: "emails", modelo: "m", ms: 100, ferramentas: 0, ok: true };
    a.registrarUso({ ...base, em: "2026-11-25T10:00:00.000Z", provedor: "groq", tokens_entrada: 100, tokens_saida: 20 });
    a.registrarUso({ ...base, em: "2026-11-25T11:00:00.000Z", provedor: "groq", tokens_entrada: 50, tokens_saida: 10 });
    a.registrarUso({ ...base, em: "2026-11-24T11:00:00.000Z", provedor: "gemini", tokens_entrada: 999, tokens_saida: 9 });
    expect(a.consumo("2026-11-25T00:00:00.000Z")).toEqual([{ provedor: "groq", chamadas: 2, entrada: 150, saida: 30, ms: 200 }]);
  });

  it("substituir valida o espaço inteiro", () => {
    const a = armazemDeTeste();
    expect(() => a.substituir({ versao: 2, caderno: planta.caderno, agentes: [], tarefas: [{ ...TAREFA, nome: "" }] })).toThrow();
  });
});
