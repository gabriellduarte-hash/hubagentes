/**
 * Etapa 51 (D125): "Entregar em". A escolha vira a última etapa do plano, o endereço que a pessoa
 * escreveu conta como dela na conferência do envio, e o que a IA propõe ainda é conferido.
 */
import { comEntrega, EntregaDoPlano, type EtapaDoPlano, type EventoDaSessao, execucoesDaSessao, iasDoPlano, lerResposta, type PlanoDaSessao } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { type AmbienteDeTeste, ambienteDeTeste, ate, motorFalso } from "./apoio";

const ambientes: AmbienteDeTeste[] = [];
afterEach(() => {
  for (const a of ambientes.splice(0)) a.banco.fechar();
});

const etapa = (id: string, depois_de: string[] = []): EtapaDoPlano => ({ id, titulo: id, descricao: "", depois_de, ia: "auto", modelo: "" });

describe("Etapa 51: a entrega no plano", () => {
  it("vira a última etapa, depois das que terminam o trabalho; trocar o destino mantém a IA; tirar volta ao plano de antes", () => {
    // e1 → e2 e e1 → e3: a entrega espera e2 e e3.
    const plano = { etapas: [etapa("e1"), etapa("e2", ["e1"]), etapa("e3", ["e1"])] };
    const com = comEntrega(plano, { canal: "email", para: "ana@loja.com" });
    expect(com.etapas.at(-1)).toMatchObject({ id: "entrega", titulo: "Enviar por e-mail", depois_de: ["e2", "e3"], entrega: { canal: "email", para: "ana@loja.com" } });
    expect(com.etapas.at(-1)!.descricao).toContain("ana@loja.com");

    const escolhida = { ...com, etapas: com.etapas.map((e) => (e.entrega ? { ...e, ia: "codex" as const, modelo: "gpt-5" } : e)) };
    const slack = comEntrega(escolhida, { canal: "slack", para: "#vendas" });
    expect(slack.etapas).toHaveLength(4);
    expect(slack.etapas.at(-1)).toMatchObject({ titulo: "Postar no Slack", ia: "codex", modelo: "gpt-5", depois_de: ["e2", "e3"] });
    expect(comEntrega(slack, undefined).etapas).toEqual(plano.etapas);
  });

  it("o e-mail precisa de 1 a 5 endereços; o Slack e o Notion, de um destino", () => {
    expect(EntregaDoPlano.safeParse({ canal: "email", para: "ana@loja.com, bia@loja.com" }).success).toBe(true);
    expect(EntregaDoPlano.safeParse({ canal: "email", para: "ana" }).success).toBe(false);
    expect(EntregaDoPlano.safeParse({ canal: "email", para: Array.from({ length: 6 }, (_, i) => `p${i}@x.com`).join(",") }).success).toBe(false);
    expect(EntregaDoPlano.safeParse({ canal: "slack", para: " " }).success).toBe(false);
    expect(EntregaDoPlano.safeParse({ canal: "whatsapp", para: "x" }).success).toBe(false);
  });

  it("a IA da conversa propõe a entrega pelo campo; a marca de 'escolhida pela pessoa' nunca vem dela", () => {
    const r = lerResposta('<plano>{"titulo":"Vendas","etapas":[{"titulo":"Fazer"}],"entregar":{"canal":"email","para":"ana@loja.com","pessoa":true}}</plano>');
    expect(r.tipo).toBe("plano");
    const etapas = r.tipo === "plano" ? r.plano.etapas : [];
    expect(etapas.map((e) => e.id)).toEqual(["e1", "entrega"]);
    expect(etapas[1]!.entrega).toEqual({ canal: "email", para: "ana@loja.com" });
    // Um destino estranho não derruba o plano: só não vira etapa.
    const ruim = lerResposta('<plano>{"titulo":"Vendas","etapas":[{"titulo":"Fazer"}],"entregar":{"canal":"fax","para":"1"}}</plano>');
    expect(ruim.tipo === "plano" ? ruim.plano.etapas.map((e) => e.id) : []).toEqual(["e1"]);
  });

  it("no automático, a entrega não vai para o Antigravity (ele não recebe as ferramentas de envio)", () => {
    const plano = comEntrega({ etapas: [etapa("e1")] }, { canal: "slack", para: "#vendas" });
    const ias = iasDoPlano(plano, { provedor: "antigravity", modelo: "" }, ["antigravity", "claude_code"]);
    expect(ias.get("e1")?.provedor).toBe("antigravity");
    expect(ias.get("entrega")?.provedor).toBe("claude_code");
    // Com outra IA na conversa, nada muda.
    expect(iasDoPlano(plano, { provedor: "codex", modelo: "" }, ["codex", "claude_code"]).get("entrega")?.provedor).toBe("codex");
  });
});

describe("Etapa 51: entregar pelo servidor", () => {
  const PLANO = '<plano>{"titulo":"Vendas","resumo":"Faço o relatório.","quando":"","etapas":[{"titulo":"Fazer o relatório"}]}</plano>';

  async function montar(roteiro: (pedido: string, executar: (id: string, args: Record<string, unknown>) => Promise<string>) => Promise<string>) {
    const enviados: Record<string, unknown>[] = [];
    const ia = motorFalso("ollama", async (e) => (e.pedido.includes("## A mensagem nova") ? PLANO : roteiro(e.pedido, e.executar)));
    const a = ambienteDeTeste(
      { ollama: ia },
      {
        caixa: {
          integracoes: {
            contaEmail: () => ({ conta: { host: "smtp.exemplo.com", porta: 465, seguro: true, usuario: "eu@exemplo.com" }, senha: "senha-de-app" }),
            tokenGithub: () => undefined,
            criarTransporte: (() => ({ verify: async () => true, sendMail: async (m: Record<string, unknown>) => (enviados.push(m), { messageId: "x" }) })) as never,
          },
        },
      },
    );
    ambientes.push(a);
    const s = a.sessoes.criar({});
    a.sessoes.falar(s.id, { texto: "Faça o relatório de vendas" });
    const ev = await ate(() => a.banco.eventos(s.id).find((e) => e.tipo === "plano"), Boolean);
    const plano = (ev as EventoDaSessao & { tipo: "plano" }).plano;
    return { a, sessao: s.id, plano, enviados };
  }
  const ultimo = (evs: readonly EventoDaSessao[], plano: string): PlanoDaSessao => {
    const ev = [...evs].reverse().find((e) => e.tipo === "plano" && e.plano.id === plano);
    return (ev as EventoDaSessao & { tipo: "plano" }).plano;
  };

  it("o endereço escolhido no plano conta como da pessoa: o cartão de envio sai sem o aviso de destinatário estranho", async () => {
    const { a, sessao, plano, enviados } = await montar(async (pedido, executar) => {
      if (!pedido.includes("Mando para ana@loja.com")) return "Relatório pronto.";
      return executar("enviar_email", { para: "ana@loja.com", assunto: "Relatório", corpo: "Segue." });
    });
    a.sessoes.entregar(sessao, plano.id, { canal: "email", para: "ana@loja.com", pessoa: true });
    expect(ultimo(a.banco.eventos(sessao), plano.id).etapas.map((e) => e.id)).toEqual(["e1", "entrega"]);
    a.sessoes.comecar(sessao, plano.id);
    const pedido = await ate(() => a.banco.eventos(sessao).find((e) => e.tipo === "pedido"), Boolean);
    expect(pedido).toMatchObject({ caminho: "ana@loja.com" });
    expect(pedido).not.toHaveProperty("alerta");
    // Rodando, a entrega não muda.
    expect(() => a.sessoes.entregar(sessao, plano.id, undefined)).toThrow(/está rodando/);
    a.sessoes.responder(pedido!.tipo === "pedido" ? pedido!.pedido : "", true);
    await ate(() => execucoesDaSessao(a.banco.eventos(sessao))[0]?.fim, Boolean);
    expect(enviados).toEqual([expect.objectContaining({ to: "ana@loja.com" })]);
    // Depois, dá para tirar: o plano volta a ter só o trabalho.
    expect(a.sessoes.entregar(sessao, plano.id, undefined).etapas.map((e) => e.id)).toEqual(["e1"]);
  });

  it("a entrega que a IA propôs, para um endereço que a pessoa não escreveu, ainda avisa no cartão", async () => {
    const { a, sessao, plano } = await montar(async (pedido, executar) => {
      if (!pedido.includes("Mando para outro@x.com")) return "Relatório pronto.";
      return executar("enviar_email", { para: "outro@x.com", assunto: "Relatório", corpo: "Segue." });
    });
    // Como a IA faria: sem a marca da pessoa.
    a.sessoes.entregar(sessao, plano.id, { canal: "email", para: "outro@x.com" });
    a.sessoes.comecar(sessao, plano.id);
    const pedido = await ate(() => a.banco.eventos(sessao).find((e) => e.tipo === "pedido"), Boolean);
    expect(pedido).toMatchObject({ alerta: expect.stringContaining("outro@x.com") });
    a.sessoes.parar(sessao);
  });
});
