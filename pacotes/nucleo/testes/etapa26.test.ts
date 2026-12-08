/**
 * Etapa 26: a escolha automática com o histórico (o Desempenho e a última comparação) e a mesma
 * etapa em várias IAs, com o Hex escolhendo a melhor.
 */
import { describe, expect, it } from "vitest";
import {
  comecarRodada,
  CONJUNTOS_DE_FERRAMENTAS,
  type ContextoVida,
  entregarEtapa,
  escolherIa,
  etapasAtuais,
  expandirVariasIas,
  FORA_NAS_VERSOES,
  necessidadesDaEtapa,
  type NoAgente,
  pesoDoHistorico,
  type Planta,
  receberEntrada,
  separarEscolha,
  type Tarefa,
  type Vida,
  vidaNova,
} from "../src";
import { ANA, catalogo, entrada, planta, saida } from "./apoio";

const nec = (codigo = false) => ({ ferramentas: true, codigo, imagem: false, contextoLongo: false, raciocinio: false, economico: false });

describe("Etapa 26: a escolha com o histórico", () => {
  it("o peso do histórico: falha muito tira, quase não falha soma, e a comparação conta no código", () => {
    expect(pesoDoHistorico(undefined, nec())).toEqual({ pontos: 0 });
    expect(pesoDoHistorico({ etapas: 10, falhas: 4 }, nec())).toEqual({ pontos: -3 });
    // Poucas etapas ainda não dizem nada.
    expect(pesoDoHistorico({ etapas: 3, falhas: 3 }, nec())).toEqual({ pontos: 0 });
    expect(pesoDoHistorico({ etapas: 20, falhas: 1 }, nec())).toEqual({ pontos: 1, motivo: "deu certo em 19 de 20 etapas nos últimos 30 dias" });
    expect(pesoDoHistorico({ etapas: 0, falhas: 0, comparacao: true }, nec(true))).toEqual({ pontos: 1, motivo: "corrigiu o projeto na comparação das IAs" });
    expect(pesoDoHistorico({ etapas: 0, falhas: 0, comparacao: false }, nec(true))).toEqual({ pontos: -1 });
    // Fora do código, a comparação não pesa.
    expect(pesoDoHistorico({ etapas: 0, falhas: 0, comparacao: false }, nec(false))).toEqual({ pontos: 0 });
  });

  it("a IA da equipe que falha muito perde a etapa; a que vai bem fica, com o motivo", () => {
    const n = necessidadesDaEtapa({ perfil_modelo: "equilibrado", ferramentas: ["ler_arquivo"] });
    // Sem histórico, a da equipe fica (bônus da preferida).
    expect(escolherIa(n, ["groq", "mistral"], { preferida: "groq", de: "groq" })?.provedor).toBe("groq");
    const ruim = escolherIa(n, ["groq", "mistral"], { preferida: "groq", de: "groq", historico: { groq: { etapas: 10, falhas: 5 } } });
    expect(ruim?.provedor).toBe("mistral");
    const boa = escolherIa(n, ["groq", "mistral"], { preferida: "groq", de: "groq", historico: { groq: { etapas: 12, falhas: 0 } } });
    expect(boa).toMatchObject({ provedor: "groq", motivo: "usa ferramentas; deu certo em 12 de 12 etapas nos últimos 30 dias" });
  });

  it("nas etapas de código, quem corrigiu o projeto na comparação sai na frente", () => {
    const codigo = necessidadesDaEtapa({ perfil_modelo: "codigo", ferramentas: ["editar_codigo"] });
    const sem = escolherIa(codigo, ["gemini", "mistral"]);
    expect(sem?.provedor).toBe("gemini");
    const com = escolherIa(codigo, ["gemini", "mistral"], { historico: { gemini: { etapas: 0, falhas: 0, comparacao: false }, mistral: { etapas: 0, falhas: 0, comparacao: true } } });
    expect(com).toMatchObject({ provedor: "mistral" });
    expect(com?.motivo).toMatch(/corrigiu o projeto na comparação das IAs/);
  });
});

const PLANTA: Planta = {
  versao: 1,
  nome: "Página",
  caderno: { empresa: { nome: "Loja" }, tom: {}, glossario: [], regras: [], politica: {} } as unknown as Planta["caderno"],
  agentes: [
    { id: "nova", arquetipo: "estrategista", nome: "Nova", tom: {}, respostas: {}, regras: [] },
    { id: "hex", arquetipo: "revisor-qualidade", nome: "Hex", tom: {}, respostas: {}, regras: [] },
  ] as unknown as Planta["agentes"],
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      {
        id: "planejar",
        tipo: "agente",
        agente_id: "nova",
        tarefa: "Planeje a página.",
        ferramentas_fora: ["buscar_web"],
        varias_ias: [
          { provedor: "groq", modelo: "g" },
          { provedor: "mistral", modelo: "m" },
          { provedor: "groq", modelo: "repetida" },
          { provedor: "gemini", modelo: "x" },
        ],
      },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "planejar" },
      { de: "planejar", para: "resultado" },
    ],
  },
} as unknown as Planta;

describe("Etapa 26: a mesma etapa em várias IAs", () => {
  it("o bloco vira as versões (uma por IA, só lendo) e o Hex que escolhe, com o mesmo id", () => {
    const p = expandirVariasIas(PLANTA);
    const nos = p.fluxo.nos.filter((n): n is NoAgente => n.tipo === "agente");
    expect(nos.map((n) => n.id)).toEqual(["planejar-v1", "planejar-v2", "planejar-v3", "planejar"]);
    // A IA repetida sai; ficam três.
    expect(nos.slice(0, 3).map((n) => n.motor?.provedor)).toEqual(["groq", "mistral", "gemini"]);
    for (const [i, v] of nos.slice(0, 3).entries()) {
      expect(v).toMatchObject({ agente_id: "nova", versao_de: { de: "planejar", n: i + 1, total: 3 } });
      expect(v.tarefa).toMatch(/^Planeje a página\.\n\nEsta etapa roda em 3 IAs ao mesmo tempo, e o Hex escolhe a melhor versão\. Esta é a versão \d\./);
      // As de antes continuam fora, e as que salvam ou enviam também.
      expect(v.ferramentas_fora).toEqual(expect.arrayContaining(["buscar_web", ...CONJUNTOS_DE_FERRAMENTAS.leitura.fora, "google__", "pedir_ajuda"]));
      expect(v.ferramentas_fora).toEqual(expect.arrayContaining([...FORA_NAS_VERSOES]));
    }
    const escolha = nos[3]!;
    expect(escolha).toMatchObject({ id: "planejar", agente_id: "hex", escolhe: true });
    expect(escolha.motor).toBeUndefined();
    expect(escolha.tarefa).toMatch(/^Escolha a melhor versão\. 3 IAs \(Groq, Mistral e Gemini\) fizeram a mesma etapa de Nova: "Planeje a página\."/);
    expect(escolha.tarefa).toMatch(/Escolhida: a versão de <IA>, porque <motivo curto>\./);
    // O pedido entra em cada versão e no Hex; as versões entram no Hex; o Hex segue para a saída.
    expect(p.fluxo.ligacoes).toEqual(
      expect.arrayContaining([
        { de: "pedido", para: "planejar" },
        { de: "pedido", para: "planejar-v1" },
        { de: "pedido", para: "planejar-v3" },
        { de: "planejar-v2", para: "planejar" },
        { de: "planejar", para: "resultado" },
      ]),
    );
    expect(p.fluxo.ligacoes).toHaveLength(2 + 3 + 3);
  });

  it("sem bloco em várias IAs, a planta volta a mesma; sem o Hex na equipe, o próprio agente escolhe", () => {
    const sem = { ...PLANTA, fluxo: { ...PLANTA.fluxo, nos: PLANTA.fluxo.nos.map((n) => (n.tipo === "agente" ? { ...n, varias_ias: undefined } : n)) } } as Planta;
    expect(expandirVariasIas(sem)).toBe(sem);
    const umaSo = { ...PLANTA, fluxo: { ...PLANTA.fluxo, nos: PLANTA.fluxo.nos.map((n) => (n.tipo === "agente" ? { ...n, varias_ias: [{ provedor: "groq", modelo: "g" }, { provedor: "groq", modelo: "h" }] } : n)) } } as Planta;
    expect(expandirVariasIas(umaSo)).toBe(umaSo);
    const semHex = expandirVariasIas({ ...PLANTA, agentes: PLANTA.agentes.filter((a) => a.id !== "hex") } as Planta);
    expect(semHex.fluxo.nos.find((n) => n.id === "planejar")).toMatchObject({ agente_id: "nova", escolhe: true });
  });

  it("a entrega do Hex: a linha da escolha fica na conversa e só a versão segue", () => {
    expect(separarEscolha("Escolhida: a versão de Mistral, porque é a mais completa.\n\nPlano: 1) capa; 2) preço.")).toEqual({
      escolha: "Escolhida: a versão de Mistral, porque é a mais completa.",
      versao: "Plano: 1) capa; 2) preço.",
    });
    expect(separarEscolha("**Escolhida: a versão de Groq, porque sim.**\n---\nTexto")).toEqual({ escolha: "Escolhida: a versão de Groq, porque sim.", versao: "Texto" });
    // Sem a linha, ou só com ela, tudo é a versão.
    expect(separarEscolha("Plano direto.")).toEqual({ versao: "Plano direto." });
    expect(separarEscolha("Escolhida: a de Groq.")).toEqual({ versao: "Escolhida: a de Groq." });
  });
});

describe("Etapa 26: a execução com as versões", () => {
  const HEX = { id: "hex", arquetipo: "revisor-qualidade", nome: "Hex" };
  const comVersoes = planta(
    [entrada("e"), { id: "a", tipo: "agente", agente_id: "ana", tarefa: "Tarefa do bloco a", varias_ias: [{ provedor: "groq", modelo: "g" }, { provedor: "mistral", modelo: "m" }] }, saida("s")],
    [["e", "a"], ["a", "s"]],
    [ANA, HEX],
  );
  function montar() {
    const tarefa: Tarefa = {
      id: "t",
      nome: "Teste",
      descricao: "",
      agendamento: { tipo: "manual" },
      fuso: "America/Sao_Paulo",
      ativa: true,
      criada_em: new Date(2026, 11, 8, 9, 0).toISOString(),
      fluxo: comVersoes.fluxo,
    };
    let n = 0;
    const ctx: ContextoVida = {
      agora: new Date(2026, 11, 8, 10, 0),
      novoId: () => `id-${++n}`,
      catalogo,
      tarefa,
      caderno: { ...comVersoes.caderno, motor_padrao: { provedor: "groq", modelo: "g" } },
      agentes: comVersoes.agentes,
      paralelo: true,
    };
    return { ctx, vida: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "o material") };
  }
  const atuais = (vida: Vida) => etapasAtuais(vida, catalogo).map((e) => e.no_id);

  it("as versões rodam juntas; o Hex recebe as duas com a IA de cada uma", () => {
    let { ctx, vida } = montar();
    expect(atuais(vida)).toEqual(["a-v1", "a-v2"]);
    // O rastro sabe qual versão é qual.
    expect(vida.eventos.filter((e) => e.tipo === "etapa").map((e) => e.dados?.versao)).toEqual([{ n: 1, total: 2 }, { n: 2, total: 2 }]);
    const [v1] = etapasAtuais(vida, catalogo);
    expect(v1?.tarefa).toMatch(/Esta etapa roda em 2 IAs ao mesmo tempo/);
    vida = entregarEtapa(vida, ctx, "Versão da Groq", {}, "a-v1");
    vida = entregarEtapa(vida, ctx, "Versão da Mistral", {}, "a-v2");
    const [escolha] = etapasAtuais(vida, catalogo);
    expect(escolha).toMatchObject({ no_id: "a", agente: { id: "hex" } });
    expect(vida.eventos.findLast((e) => e.tipo === "etapa")?.dados).toMatchObject({ escolhe: true });
    expect(escolha?.pedido.texto).toContain("Ana (Assistente Geral), versão 1, com Groq");
    expect(escolha?.pedido.texto).toContain("Ana (Assistente Geral), versão 2, com Mistral");
    expect(escolha?.pedido.texto).toContain("Versão da Mistral");
  });

  it("a escolha fica na conversa; só a versão vai para a saída; e o Hex escolhendo não devolve trabalho", () => {
    let { ctx, vida } = montar();
    vida = entregarEtapa(vida, ctx, "Versão da Groq", {}, "a-v1");
    vida = entregarEtapa(vida, ctx, "PRECISA DE AJUSTE: falta o preço", {}, "a-v2");
    vida = entregarEtapa(vida, ctx, "Escolhida: a versão de Groq, porque está completa.\n\nVersão da Groq");
    const entrega = vida.eventos.findLast((e) => e.tipo === "entrega");
    expect(entrega).toMatchObject({ no_id: "a", autor: "hex", texto: "Escolhida: a versão de Groq, porque está completa.\n\nVersão da Groq" });
    expect(entrega?.dados).toMatchObject({ versao_escolhida: "Escolhida: a versão de Groq, porque está completa." });
    const fim = vida.eventos.findLast((e) => e.tipo === "concluida");
    expect(fim?.dados?.saidas).toEqual([expect.objectContaining({ no_id: "s", conteudo: "Versão da Groq" })]);
    expect(vida.eventos.some((e) => e.tipo === "ajuste")).toBe(false);
    expect(vida.rodadas.at(-1)?.estado).toBe("concluida");
  });

  it("se o Hex escreve PRECISA DE AJUSTE ao escolher, não abre o laço de revisão", () => {
    let { ctx, vida } = montar();
    vida = entregarEtapa(vida, ctx, "Versão 1", {}, "a-v1");
    vida = entregarEtapa(vida, ctx, "Versão 2", {}, "a-v2");
    vida = entregarEtapa(vida, ctx, "PRECISA DE AJUSTE:\n- as duas estão curtas");
    expect(vida.eventos.some((e) => e.tipo === "ajuste")).toBe(false);
    expect(atuais(vida)).toEqual([]);
  });
});
