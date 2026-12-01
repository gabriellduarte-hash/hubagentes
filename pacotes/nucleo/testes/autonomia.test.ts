import { describe, expect, it } from "vitest";
import {
  type AprovacaoPrevia,
  aprenderAprovacoes,
  aprovacoesDaTarefa,
  aprovadoAntes,
  Arquetipo,
  autonomiaDe,
  categoriaDoPedido,
  descreverAprovacao,
  type Evento,
  itensDoPedido,
  type Vida,
} from "../src/index";
import { catalogo } from "./apoio";

const AGORA = new Date("2026-12-01T12:00:00Z");
const aprov = (x: Partial<AprovacaoPrevia> & Pick<AprovacaoPrevia, "ferramenta" | "acao" | "alvo">): AprovacaoPrevia => ({ em: "2026-12-01", origem: "primeira_execucao", ...x });

describe("a autonomia", () => {
  it("o cargo começa assistido; a pessoa muda no agente; autônomo ainda vale como coordenado", () => {
    const cargo = catalogo.get("assistente-geral")!;
    expect(cargo.autonomia).toBe("assistido");
    expect(autonomiaDe(undefined, cargo)).toBe("assistido");
    expect(autonomiaDe({ autonomia: "reativo" }, cargo)).toBe("reativo");
    expect(autonomiaDe({ autonomia: "autonomo" }, cargo)).toBe("coordenado");
    expect(autonomiaDe(undefined, undefined)).toBe("assistido");
  });

  it("o contrato aceita objetivos e responsabilidades, e recusa uma autonomia inventada", () => {
    const base = { ...catalogo.get("pesquisador")! };
    expect(Arquetipo.parse({ ...base, objetivos: ["manter os preços em dia"], responsabilidades: ["fontes"] }).objetivos).toEqual(["manter os preços em dia"]);
    expect(Arquetipo.safeParse({ ...base, autonomia: "total" }).success).toBe(false);
  });

  it("as categorias dos pedidos", () => {
    expect(categoriaDoPedido({ ferramenta: "terminal", acao: "executar" })).toBe("destrutiva");
    expect(categoriaDoPedido({ ferramenta: "enviar_email", acao: "enviar" })).toBe("envio");
    expect(categoriaDoPedido({ ferramenta: "mcp__notion__criar", acao: "executar" })).toBe("envio");
    expect(categoriaDoPedido({ ferramenta: "salvar_arquivo", acao: "escrever" })).toBe("escrita");
    expect(categoriaDoPedido({ ferramenta: "git", acao: "escrever" })).toBe("escrita");
    expect(categoriaDoPedido({ ferramenta: "ler_arquivo", acao: "ler" })).toBe("leitura");
  });

  it("um e-mail para dois vira dois itens; o terminal guarda o comando", () => {
    expect(itensDoPedido({ ferramenta: "enviar_email", acao: "enviar", caminho: "B@x.com, a@x.com" }).map((i) => i.alvo)).toEqual(["a@x.com", "b@x.com"]);
    expect(itensDoPedido({ ferramenta: "terminal", acao: "executar", caminho: "/p", detalhe: "npm run deploy" })).toEqual([
      { ferramenta: "terminal", acao: "executar", alvo: "/p", detalhe: "npm run deploy" },
    ]);
  });
});

describe("a aprovação prévia", () => {
  const aprovacoes = [aprov({ ferramenta: "enviar_email", acao: "enviar", alvo: "ana@x.com" }), aprov({ ferramenta: "salvar_arquivo", acao: "escrever", alvo: "/p/r.docx" })];
  const email = (para: string, alerta?: string) => ({ ferramenta: "enviar_email", acao: "enviar", caminho: para, ...(alerta ? { alerta } : {}) });

  it("assistido: só no agendamento; coordenado: sempre; reativo: nunca", () => {
    expect(aprovadoAntes(aprovacoes, email("ana@x.com"), "assistido", true)).toBe(true);
    expect(aprovadoAntes(aprovacoes, email("ana@x.com"), "assistido", false)).toBe(false);
    expect(aprovadoAntes(aprovacoes, email("ana@x.com"), "coordenado", false)).toBe(true);
    expect(aprovadoAntes(aprovacoes, email("ana@x.com"), "reativo", true)).toBe(false);
  });

  it("um destinatário novo, um alerta ou algo destrutivo perguntam", () => {
    expect(aprovadoAntes(aprovacoes, email("ana@x.com, beto@x.com"), "coordenado", true)).toBe(false);
    expect(aprovadoAntes(aprovacoes, email("ana@x.com", "não está no pedido"), "coordenado", true)).toBe(false);
    const rm = { ferramenta: "terminal", acao: "executar", caminho: "/p", detalhe: "rm -rf build" };
    expect(aprovadoAntes([aprov({ ferramenta: "terminal", acao: "executar", alvo: "/p", detalhe: "rm -rf build" })], rm, "coordenado", true)).toBe(false);
    expect(aprovadoAntes(aprovacoes, { ferramenta: "salvar_arquivo", acao: "escrever", caminho: "/p/r.docx" }, "assistido", true)).toBe(true);
  });

  it("o envio aprovado ao agendar (D53) entra como aprovação", () => {
    const todas = aprovacoesDaTarefa({ envio_aprovado: { para: ["Ana@X.com"], em: "2026-11-30" } }, { aprovacoes: [aprovacoes[1]!] });
    expect(todas.map((a) => [a.origem, a.alvo])).toEqual([
      ["agendar", "ana@x.com"],
      ["primeira_execucao", "/p/r.docx"],
    ]);
    expect(descreverAprovacao(todas[0]!)).toBe("o envio para ana@x.com");
    expect(descreverAprovacao(todas[1]!)).toBe("salvar em /p/r.docx");
  });
});

const ev = (id: string, tipo: Evento["tipo"], extra: Partial<Evento> = {}): Evento => ({ id, em: "2026-12-01T10:00:00.000Z", tipo, autor: "sistema", texto: "", execucao_id: "e1", ...extra });
const uso = (id: string, permissao: Record<string, unknown>): Evento => ev(id, "ferramenta", { autor: "dot", dados: { ok: permissao.resposta !== false, permissao } });

describe("a regra da D55: aprender ou desfazer no fim da execução", () => {
  it("tudo permitido e sem erro: escrita e envio viram aprovação; leitura e destrutivo não", () => {
    const vida: Vida = {
      rodadas: [],
      eventos: [
        uso("1", { ferramenta: "enviar_email", acao: "enviar", caminho: "ana@x.com", resposta: true }),
        uso("2", { ferramenta: "salvar_arquivo", acao: "escrever", caminho: "/p/r.docx", resposta: true }),
        uso("3", { ferramenta: "ler_arquivo", acao: "ler", caminho: "/fora/x.md", resposta: true }),
        uso("4", { ferramenta: "terminal", acao: "executar", caminho: "/p", detalhe: "make", resposta: true }),
        uso("5", { ferramenta: "enviar_email", acao: "enviar", caminho: "beto@x.com", alerta: "fora do pedido", resposta: true }),
        ev("6", "concluida"),
      ],
    };
    const a = aprenderAprovacoes(vida, "e1", AGORA);
    expect(a.novas.map((x) => [x.ferramenta, x.alvo])).toEqual([
      ["enviar_email", "ana@x.com"],
      ["salvar_arquivo", "/p/r.docx"],
    ]);
    expect(a.novas[0]).toMatchObject({ origem: "primeira_execucao", execucao_id: "e1", em: AGORA.toISOString() });
    // Rodar de novo não duplica.
    expect(aprenderAprovacoes({ ...vida, aprovacoes: a.aprovacoes }, "e1", AGORA).novas).toEqual([]);
  });

  it("algo negado, um erro ou cancelada: desfaz o que foi aprendido (o da pessoa e o do agendar ficam)", () => {
    const antes = [aprov({ ferramenta: "enviar_email", acao: "enviar", alvo: "ana@x.com" }), aprov({ ferramenta: "salvar_arquivo", acao: "escrever", alvo: "/x", origem: "pessoa" })];
    const negou: Vida = { rodadas: [], aprovacoes: antes, eventos: [uso("1", { ferramenta: "enviar_email", acao: "enviar", caminho: "c@x.com", resposta: false }), ev("2", "concluida")] };
    const comErro: Vida = { rodadas: [], aprovacoes: antes, eventos: [uso("1", { ferramenta: "enviar_email", acao: "enviar", caminho: "ana@x.com", resposta: "antes" }), ev("2", "erro"), ev("3", "concluida")] };
    const cancelada: Vida = { rodadas: [], aprovacoes: antes, eventos: [ev("1", "cancelada")] };
    for (const v of [negou, comErro, cancelada]) {
      const a = aprenderAprovacoes(v, "e1", AGORA);
      expect(a.aprovacoes.map((x) => x.origem)).toEqual(["pessoa"]);
      expect(a.desfeitas.map((x) => x.alvo)).toEqual(["ana@x.com"]);
    }
  });

  it("sem nenhum pedido de permissão, nada muda", () => {
    const a = aprenderAprovacoes({ rodadas: [], eventos: [ev("1", "concluida")] }, "e1", AGORA);
    expect(a).toEqual({ aprovacoes: [], novas: [], desfeitas: [] });
  });
});
