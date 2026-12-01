import { describe, expect, it } from "vitest";
import {
  andamentoDoProjeto,
  campoVazio,
  checkpointDaEtapa,
  type Evento,
  notaDeRetomada,
  notaDoProjeto,
  type Rodada,
  separarRegistro,
  type Tarefa,
  type Vida,
} from "../src/index";

describe("o registro da etapa", () => {
  it("separa a seção do fim e lê os campos, com ou sem acento e negrito", () => {
    const texto = [
      "# Catálogo revisado",
      "",
      "Tudo certo com os preços.",
      "",
      "## Registro da etapa",
      "- Mudou: preços revisados",
      "- **Arquivos**: catalogo.xlsx",
      "- Testes: conferi os totais",
      "- Pendencias: fotos novas",
    ].join("\n");
    const { entrega, registro } = separarRegistro(texto);
    expect(entrega).toBe("# Catálogo revisado\n\nTudo certo com os preços.");
    expect(registro).toEqual({ mudou: "preços revisados", arquivos: "catalogo.xlsx", testes: "conferi os totais", pendencias: "fotos novas" });
  });

  it("aceita o título em negrito e 'Próximos passos' como pendências", () => {
    const { registro } = separarRegistro("Feito.\n\n**Registro da etapa:**\n* Mudou: nada\n* Próximos passos: revisar");
    expect(registro).toEqual({ mudou: "nada", pendencias: "revisar" });
  });

  it("sem a seção, ou sem campo reconhecido, a entrega fica como veio", () => {
    expect(separarRegistro("Só o resultado.")).toEqual({ entrega: "Só o resultado." });
    const estranho = "Resultado\n\n## Registro da etapa\nTexto solto sem campos.";
    expect(separarRegistro(estranho)).toEqual({ entrega: estranho });
  });

  it("se a entrega era só o registro, o texto inteiro fica", () => {
    const so = "## Registro da etapa\n- Mudou: x";
    expect(separarRegistro(so).entrega).toBe(so);
  });

  it("'nenhum' e '-' contam como vazio", () => {
    for (const v of ["nenhum", "Nenhuma.", "-", "—", "n/a", undefined]) expect(campoVazio(v)).toBe(true);
    expect(campoVazio("fotos")).toBe(false);
  });
});

const ev = (id: string, tipo: Evento["tipo"], texto: string, dados?: Record<string, unknown>, no = "b1", exec = "e1"): Evento => ({
  id,
  em: `2026-12-01T10:00:${id.padStart(2, "0")}.000Z`,
  tipo,
  autor: "dot",
  texto,
  execucao_id: exec,
  no_id: no,
  ...(dados ? { dados } : {}),
});

describe("o checkpoint", () => {
  it("lista o que deu certo desde a última entrega do bloco, com os envios e os arquivos", () => {
    const vida = {
      eventos: [
        ev("1", "ferramenta", "Leu antigo.md", { ferramenta: "ler_arquivo", ok: true }),
        ev("2", "entrega", "primeira versão"),
        ev("3", "ferramenta", "Salvou ~/r.docx", { ferramenta: "salvar_arquivo", ok: true, arquivo: "/c/r.docx" }),
        ev("4", "ferramenta", "Não deu: sem permissão", { ferramenta: "salvar_arquivo", ok: false }),
        ev("5", "ferramenta", "Enviou o e-mail para ana@x.com", { ferramenta: "enviar_email", ok: true }),
        ev("6", "ferramenta", "Leu outro bloco", { ferramenta: "ler_arquivo", ok: true }, "b2"),
      ],
    };
    const c = checkpointDaEtapa(vida, "e1", "b1")!;
    expect(c.acoes.map((a) => a.resumo)).toEqual(["Salvou ~/r.docx", "Enviou o e-mail para ana@x.com"]);
    expect(c.enviados).toEqual(["Enviou o e-mail para ana@x.com"]);
    expect(c.arquivos).toEqual(["/c/r.docx"]);
    const nota = notaDeRetomada(c);
    expect(nota).toContain("## Retomando esta etapa");
    expect(nota).toContain("- Enviou o e-mail para ana@x.com (já saiu: NÃO envie de novo)");
  });

  it("sem nada feito desde a entrega (um ajuste pedido), não há checkpoint", () => {
    const vida = { eventos: [ev("1", "ferramenta", "Leu", { ferramenta: "ler_arquivo", ok: true }), ev("2", "entrega", "v1"), ev("3", "ajuste", "mude o tom")] };
    expect(checkpointDaEtapa(vida, "e1", "b1")).toBeUndefined();
    expect(checkpointDaEtapa({ eventos: [] }, "e1", "b1")).toBeUndefined();
  });
});

const rodada = (numero: number, estado: Rodada["estado"], terminada_em?: string): Rodada => ({
  id: `r${numero}`,
  numero,
  gatilho: "manual",
  iniciada_em: "2026-12-01T09:00:00.000Z",
  estado,
  ...(terminada_em ? { terminada_em } : {}),
});
const vida = (rodadas: Rodada[], eventos: Evento[] = []): Vida => ({ eventos, rodadas });
const tarefa = (id: string, extra: Partial<Tarefa> = {}) => ({ id, nome: id.toUpperCase(), agendamento: { tipo: "manual" as const }, projeto: "loja", ...extra });

describe("o andamento do projeto", () => {
  it("conta pelo que o hub registrou, com peso, e deixa as rotinas fora da conta", () => {
    const tarefas = [
      tarefa("a", { peso: 3 }),
      tarefa("b"),
      tarefa("c"),
      tarefa("d"),
      tarefa("e", { agendamento: { tipo: "semanal", dias: ["seg"], hora: "09:00" } }),
      tarefa("f"),
      tarefa("outra", { projeto: "outro" }),
    ];
    const vidas: Record<string, Vida> = {
      a: vida([rodada(1, "concluida", "2026-12-01T10:00:00.000Z")]),
      b: vida([rodada(1, "concluida"), rodada(2, "em_andamento")]),
      c: vida([rodada(1, "aguardando_voce")]),
      d: vida([rodada(1, "cancelada")]),
      e: vida([rodada(1, "concluida")]),
    };
    const a = andamentoDoProjeto(tarefas, vidas, "loja");
    expect(a.tarefas.map((t) => [t.id, t.situacao])).toEqual([
      ["a", "feita"],
      ["b", "em_andamento"],
      ["c", "esperando"],
      ["d", "na_fila"],
      ["e", "rotina"],
      ["f", "na_fila"],
    ]);
    expect(a.tarefas[0]!.feita_em).toBe("2026-12-01T10:00:00.000Z");
    expect([a.feitas, a.total, a.percentual]).toEqual([3, 7, 43]);
    expect(a.por_situacao).toEqual({ feita: 1, em_andamento: 1, esperando: 1, na_fila: 2, rotina: 1 });
  });

  it("sem tarefas que contam, o percentual é null", () => {
    expect(andamentoDoProjeto([], {}, "loja").percentual).toBeNull();
  });

  it("as pendências vêm do registro mais recente de cada tarefa, as mais novas primeiro", () => {
    const vidas: Record<string, Vida> = {
      a: vida([], [
        { ...ev("1", "entrega", "v1", { registro: { pendencias: "velha" } }), em: "2026-12-01T08:00:00.000Z" },
        { ...ev("2", "entrega", "v2", { registro: { pendencias: "fotos novas" } }), em: "2026-12-01T09:00:00.000Z" },
      ]),
      b: vida([], [{ ...ev("3", "entrega", "v", { registro: { pendencias: "revisar preços" } }), em: "2026-12-01T11:00:00.000Z" }]),
      c: vida([], [{ ...ev("4", "entrega", "v", { registro: { pendencias: "nenhuma" } }), em: "2026-12-01T12:00:00.000Z" }]),
    };
    const a = andamentoDoProjeto([tarefa("a"), tarefa("b"), tarefa("c")], vidas, "loja");
    expect(a.pendencias.map((p) => [p.tarefa_id, p.texto])).toEqual([
      ["b", "revisar preços"],
      ["a", "fotos novas"],
    ]);
  });
});

describe("a nota do projeto pede o registro", () => {
  it("com a ferramenta, pede o registro e fala da busca; sem ela, não", () => {
    const com = notaDoProjeto({ nome: "Loja", pasta: "/p", documentos: [], comFerramenta: true });
    expect(com).toContain("## Registro da etapa");
    expect(com).toContain("buscar_no_projeto");
    expect(notaDoProjeto({ nome: "Loja", pasta: "/p", documentos: [], comFerramenta: false })).not.toContain("Registro da etapa");
  });
});

describe("a tarefa de correção da operação (Etapa 19)", async () => {
  const { fluxoDoModelo, modeloDeCorrecao, validarPlanta } = await import("../src/index");
  const { catalogo, papelaria } = await import("./apoio");
  it("diagnostica, espera a aprovação, e só então aplica", () => {
    const fluxo = fluxoDoModelo(modeloDeCorrecao("loja", "npm test"), () => "patch");
    const patch = { id: "patch", arquetipo: "desenvolvedor", nome: "Patch", tom: {}, respostas: {}, regras: [] };
    const r = validarPlanta({ versao: 1, nome: "Correção", caderno: papelaria.caderno, agentes: [patch], fluxo }, catalogo);
    expect(r.problemas.filter((p) => p.nivel === "erro")).toEqual([]);
    expect(fluxo.ligacoes).toContainEqual({ de: "aprovar", para: "aplicar" });
    expect(fluxo.ligacoes).not.toContainEqual({ de: "diagnostico", para: "aplicar" });
    const ordem = r.plano!.ordem;
    expect(ordem.indexOf("aprovar")).toBeLessThan(ordem.indexOf("aplicar"));
  });
});
