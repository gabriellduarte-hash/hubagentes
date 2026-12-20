/**
 * D114: a conversa como num CLI (o núcleo). A IA responde ou propõe um plano; o plano vira
 * execução; o estado de tudo sai dos eventos.
 */
import { describe, expect, it } from "vitest";
import {
  combinaComPadrao,
  descreverGatilhoDaSessao,
  type DadosDoEventoDaSessao,
  type EventoDaSessao,
  etapasEmParalelo,
  etapasProntas,
  execucaoAberta,
  execucoesDaSessao,
  GatilhoDaSessao,
  historicoEmTexto,
  instrucoesDaEtapa,
  instrucoesDaSessao,
  lerResposta,
  linhaDoResumo,
  ordenarResumo,
  pedidoDaEtapa,
  type PlanoDaSessao,
  planoProposto,
} from "../src";

const SEGUNDA = new Date(2026, 11, 14, 9, 0);

/** Eventos com id, ordem e hora, como o banco devolve. */
function eventos(...dados: DadosDoEventoDaSessao[]): EventoDaSessao[] {
  return dados.map((d, i) => ({ ...d, id: `ev${i + 1}`, seq: i + 1, em: new Date(SEGUNDA.getTime() + i * 1000).toISOString() }) as EventoDaSessao);
}

const PLANO: PlanoDaSessao = {
  id: "p1",
  titulo: "Relatório de vendas",
  resumo: "Crio a planilha e o resumo.",
  estado: "aprovado",
  etapas: [
    { id: "e1", titulo: "Criar a planilha", descricao: "", depois_de: [], ia: "auto", modelo: "" },
    { id: "e2", titulo: "Pesquisar preços", descricao: "", depois_de: [], ia: "codex", modelo: "padrão" },
    { id: "e3", titulo: "Escrever o resumo", descricao: "", depois_de: ["e1", "e2"], ia: "auto", modelo: "" },
  ],
};

describe("D114: a resposta da IA da conversa", () => {
  it("texto sem plano é resposta", () => {
    expect(lerResposta("Oi! Posso ajudar com o quê?")).toEqual({ tipo: "texto", texto: "Oi! Posso ajudar com o quê?" });
  });

  it("<plano> vira os cartões: ids e1…, depois da anterior sem o campo, [] começa junto", () => {
    const r = lerResposta(
      'Vou fazer assim:\n<plano>{"titulo":"Vendas","resumo":"Entrego a planilha.","quando":"","etapas":[{"titulo":"Criar a planilha","descricao":"Crio dados fictícios"},{"titulo":"Pesquisar","depois_de":[]},{"titulo":"Resumir","depois_de":[1,"e2"]}]}</plano>',
      SEGUNDA,
    );
    expect(r.tipo).toBe("plano");
    if (r.tipo !== "plano") return;
    expect(r.antes).toBe("Vou fazer assim:");
    expect(r.plano.etapas.map((e) => [e.id, e.depois_de, e.ia])).toEqual([
      ["e1", [], "auto"],
      ["e2", [], "auto"],
      ["e3", ["e1", "e2"], "auto"],
    ]);
    expect(r.plano.agendamento).toBeUndefined();
  });

  it("o horário do pedido vira agendamento", () => {
    const r = lerResposta('<plano>{"titulo":"Semanal","quando":"toda segunda às 8h","etapas":[{"titulo":"Fazer"}]}</plano>', SEGUNDA);
    expect(r.tipo === "plano" && r.plano.agendamento).toEqual({ tipo: "semanal", dias: ["seg"], hora: "08:00" });
  });

  it("D122: \"quando chegar um arquivo\" vira o gatilho do plano; com horário, ou vazio, não", () => {
    const ler = (extra: string) => {
      const r = lerResposta(`<plano>{"titulo":"Vendas",${extra}"etapas":[{"titulo":"Comparar"}]}</plano>`, SEGUNDA);
      return r.tipo === "plano" ? r.plano : undefined;
    };
    expect(ler('"quando":"","gatilho":{"pasta":"~/Vendas","padrao":"*.csv"},')).toMatchObject({ gatilho: { tipo: "arquivo", pasta: "~/Vendas", padrao: "*.csv" } });
    expect(ler('"gatilho":{"pasta":"","padrao":"*"},')!.gatilho).toEqual({ tipo: "arquivo", pasta: "", padrao: "*" });
    expect(ler('"quando":"toda segunda às 8h","gatilho":{"padrao":"*.csv"},')).toMatchObject({ agendamento: { tipo: "semanal" } });
    expect(ler('"quando":"toda segunda às 8h","gatilho":{"padrao":"*.csv"},')!.gatilho).toBeUndefined();
    expect(ler('"gatilho":{},')!.gatilho).toBeUndefined();
    // Um gatilho estranho não derruba o plano.
    expect(ler('"gatilho":"quando chegar",')).toMatchObject({ titulo: "Vendas" });
  });

  it("um plano quebrado volta como texto (nunca trava a conversa)", () => {
    expect(lerResposta("<plano>{nada}</plano>")).toEqual({ tipo: "texto", texto: "{nada}" });
    expect(lerResposta('<plano>{"titulo":"x","etapas":[]}</plano>').tipo).toBe("texto");
  });

  it("depois_de nunca aponta para frente nem para ela mesma", () => {
    const r = lerResposta('<plano>{"titulo":"x","etapas":[{"titulo":"a","depois_de":[2]},{"titulo":"b","depois_de":[2,1]}]}</plano>');
    expect(r.tipo === "plano" && r.plano.etapas.map((e) => e.depois_de)).toEqual([[], ["e1"]]);
  });
});

describe("D114: as etapas do plano", () => {
  it("prontas: as que não dependem de nada, depois as que esperam", () => {
    expect(etapasProntas(PLANO, {}).map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(etapasProntas(PLANO, { e1: "feita", e2: "trabalhando" }).map((e) => e.id)).toEqual([]);
    expect(etapasProntas(PLANO, { e1: "feita", e2: "feita" }).map((e) => e.id)).toEqual(["e3"]);
  });

  it("em paralelo: as do mesmo nível com companhia", () => {
    expect([...etapasEmParalelo(PLANO)].sort()).toEqual(["e1", "e2"]);
  });
});

describe("D114: a execução pelos eventos", () => {
  const base = eventos(
    { tipo: "voce", texto: "Crie uma planilha de vendas fictícia e um resumo" },
    { tipo: "plano", via: "Codex", plano: PLANO },
    { tipo: "execucao", execucao: "x1", n: 1, plano: "p1", motivo: "voce" },
    { tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "codex", modelo: "padrão", via: "Codex · padrão" },
    { tipo: "entrega", execucao: "x1", etapa: "e1", texto: "Criei vendas.xlsx", ms: 4000 },
    { tipo: "etapa", execucao: "x1", etapa: "e2", provedor: "ollama", modelo: "qwen3", via: "Ollama · qwen3" },
    { tipo: "falha", execucao: "x1", etapa: "e2", mensagem: "sem rede" },
  );

  it("cada etapa com o estado, a IA e a entrega", () => {
    const [x] = execucoesDaSessao(base);
    expect(x!.etapas.map((e) => [e.id, e.estado])).toEqual([
      ["e1", "feita"],
      ["e2", "falhou"],
      ["e3", "na_fila"],
    ]);
    expect(x!.etapas[0]!.entrega).toBe("Criei vendas.xlsx");
    expect(x!.etapas[1]!.falha).toBe("sem rede");
  });

  it("uma falha deixa a execução aberta (esperando a pessoa); o fim fecha", () => {
    expect(execucaoAberta(base)?.id).toBe("x1");
    const fechada = [...base, ...eventos({ tipo: "fim", execucao: "x1", estado: "falhou", ms: 9000 }).map((e) => ({ ...e, id: "fim", seq: 99 }))];
    expect(execucaoAberta(fechada)).toBeUndefined();
  });

  it("parar marca as que trabalhavam como paradas", () => {
    const parada = eventos(
      { tipo: "plano", via: "", plano: PLANO },
      { tipo: "execucao", execucao: "x1", n: 1, plano: "p1", motivo: "voce" },
      { tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "codex", modelo: "", via: "Codex" },
      { tipo: "fim", execucao: "x1", estado: "parada", ms: 10 },
    );
    expect(execucoesDaSessao(parada)[0]!.etapas[0]!.estado).toBe("parada");
  });

  it("o plano proposto é o último ainda esperando", () => {
    const ev = eventos({ tipo: "plano", via: "", plano: { ...PLANO, id: "a", estado: "trocado" } }, { tipo: "plano", via: "", plano: { ...PLANO, id: "b", estado: "proposto" } });
    expect(planoProposto(ev)?.id).toBe("b");
  });

  it("o histórico leva as falas, o plano e o que a execução entregou", () => {
    const fim = eventos(...base.map(({ id: _i, seq: _s, em: _e, ...d }) => d as DadosDoEventoDaSessao), { tipo: "fim", execucao: "x1", estado: "falhou", ms: 1 });
    const texto = historicoEmTexto(fim);
    expect(texto).toContain("**Pessoa:** Crie uma planilha");
    expect(texto).toContain('propôs o plano "Relatório de vendas"');
    expect(texto).toContain("Criar a planilha: Criei vendas.xlsx");
  });
});

describe("D114: o que vai para as IAs", () => {
  it("a conversa interpreta como um assistente (dados fictícios são criados, nunca pedidos)", () => {
    const t = instrucoesDaSessao({ pasta: "/tmp/x", pastaEscolhida: false, ias: ["codex", "ollama"], agora: SEGUNDA, podeLer: true });
    expect(t).toContain("Nunca peça um arquivo que ela mandou criar");
    expect(t).toContain("<plano>");
    expect(t).toContain("Codex");
  });

  it("a etapa é livre na pasta e só pede confirmação para fora", () => {
    const t = instrucoesDaEtapa({ pasta: "/tmp/x", ferramentasDoHub: ["buscar_web"], propriasFerramentas: true, agora: SEGUNDA });
    expect(t).toContain("à vontade");
    expect(t).toContain("pede a confirmação");
    expect(t).toContain("invente dados plausíveis");
  });

  it("o pedido da etapa leva o plano, as entregas e os recados", () => {
    const t = pedidoDaEtapa({ pedido: "Faça o relatório", plano: PLANO, etapa: PLANO.etapas[2]!, entregas: [{ titulo: "Criar a planilha", texto: "vendas.xlsx" }], recados: ["use reais"] });
    expect(t).toContain("A sua etapa (3 de 3): Escrever o resumo");
    expect(t).toContain("1. Criar a planilha (feita)");
    expect(t).toContain("1. use reais");
  });

  it("D118: a IA dá o nome do trabalho no plano; numa resposta, só enquanto a conversa não tem um", () => {
    const base = { pasta: "/tmp/x", pastaEscolhida: false, ias: ["codex"] as const, agora: SEGUNDA, podeLer: true };
    expect(instrucoesDaSessao(base)).toContain("Ele vira o nome da conversa e da pasta");
    expect(instrucoesDaSessao(base)).not.toContain("<nome>");
    expect(instrucoesDaSessao({ ...base, semNome: true })).toContain("comece a resposta com <nome>");
  });
});

describe("D114: os gatilhos", () => {
  it("padrões de nome", () => {
    expect(combinaComPadrao("vendas.CSV", "*.csv")).toBe(true);
    expect(combinaComPadrao("pedido-12.xlsx", "*.pdf; pedido-*.xlsx")).toBe(true);
    expect(combinaComPadrao("nota.txt", "*.csv")).toBe(false);
    expect(combinaComPadrao("qualquer", "")).toBe(true);
  });

  it("em palavras", () => {
    const g = GatilhoDaSessao.parse({ tipo: "arquivo", pasta: "~/Vendas", padrao: "*.csv" });
    expect(descreverGatilhoDaSessao(g)).toBe("quando chegar ou mudar um arquivo *.csv em ~/Vendas");
    expect(descreverGatilhoDaSessao({ tipo: "conversa", sessao: "s1", quando: "falhou" }, () => "Backup")).toBe('quando "Backup" falhar');
  });
});

describe("D117: o resumo do que rodou sozinho", () => {
  const sessao = { id: "s1", titulo: "Relatório semanal" };
  const etapa = (execucao: string, id: string) => ({ tipo: "etapa", execucao, etapa: id, provedor: "codex", modelo: "", via: "Codex" }) as const;
  const rodou = (n: number, motivo: "agenda" | "gatilho" | "voce", fim?: "feita" | "falhou" | "parada"): DadosDoEventoDaSessao[] => [
    { tipo: "execucao", execucao: `x${n}`, n, plano: "p1", motivo },
    etapa(`x${n}`, "e1"),
    ...(fim ? [{ tipo: "fim" as const, execucao: `x${n}`, estado: fim, ms: 1000 }] : []),
  ];

  it("conta só o que começou sozinho, pela última vez dele", () => {
    const evs = eventos({ tipo: "plano", plano: PLANO, via: "Codex" }, ...rodou(1, "agenda", "falhou"), ...rodou(2, "gatilho", "feita"), ...rodou(3, "voce", "parada"));
    expect(linhaDoResumo(sessao, evs)).toMatchObject({ sessao: "s1", titulo: "Relatório semanal", execucao: "x2", motivo: "gatilho", situacao: "feita", vezes: 2 });
    expect(linhaDoResumo(sessao, eventos(...rodou(1, "voce", "feita")))).toBeUndefined();
  });

  it("só conta o que terminou depois de `desde`; o que ainda está aberto conta sempre", () => {
    const evs = eventos({ tipo: "plano", plano: PLANO, via: "Codex" }, ...rodou(1, "agenda", "feita"));
    expect(linhaDoResumo(sessao, evs, evs.at(-2)!.em)?.vezes).toBe(1);
    expect(linhaDoResumo(sessao, evs, evs.at(-1)!.em)).toBeUndefined();
    const aberta = eventos({ tipo: "plano", plano: PLANO, via: "Codex" }, ...rodou(1, "agenda"));
    const depois = "2099-01-01T00:00:00.000Z";
    expect(linhaDoResumo(sessao, aberta, depois)?.situacao).toBe("rodando");
    expect(linhaDoResumo(sessao, aberta, depois, true)?.situacao).toBe("espera");
    // A etapa que falhou espera a pessoa: não terminou.
    const falhou = eventos({ tipo: "plano", plano: PLANO, via: "Codex" }, ...rodou(1, "agenda"), { tipo: "falha", execucao: "x1", etapa: "e1", mensagem: "caiu" });
    expect(linhaDoResumo(sessao, falhou, depois)?.situacao).toBe("falhou");
  });

  it("o que precisa da pessoa vem primeiro", () => {
    const l = (situacao: "espera" | "falhou" | "rodando" | "feita" | "parada", em: string) => ({ sessao: situacao, titulo: "", execucao: "", motivo: "agenda" as const, em, situacao, vezes: 1 });
    expect(ordenarResumo([l("feita", "1"), l("parada", "2"), l("falhou", "1"), l("rodando", "9"), l("espera", "0")]).map((x) => x.situacao)).toEqual(["espera", "falhou", "rodando", "parada", "feita"]);
  });
});
