/**
 * D114: o HUD de Criação. As partes puras (a conversa em blocos, o plano, os cartões de Conectar, a
 * loja) e o terminal e o plano renderizados em HTML, sem navegador.
 */
import type { DadosDoEventoDaSessao, EventoDaSessao, PlanoDaSessao, Sessao } from "@hubagentes/nucleo";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { baseDasIas, iaEModelo } from "../src/ias";
import { faseDoCartao } from "../src/componentes/Conectar";
import { etapasDoCabecalho } from "../src/componentes/Conversa";
import { estadoNaLista } from "../src/componentes/Lateral";
import { CartaoDoPlano, colunasDoPlano, quandoDoPlano } from "../src/componentes/Plano";
import { opcoesDeIa, opcoesDeModelo } from "../src/componentes/Seletor";
import { ArquivosDaConversa, Markdown } from "../src/componentes/Markdown";
import { fazendo, Pedido, Terminal } from "../src/componentes/Terminal";
import { hashDaRota, juntarEventos, lerRota } from "../src/loja";
import type { EstadoDoCli } from "../src/tipos";
import { arquivosDaConversa, arquivosDaExecucao, arquivosMudados, blocosDaConversa, duracao, linhaDaAcao, primeiraFrase, quemFez, rotuloCurto, separarVerbo } from "../src/transcricao";

// ───────────── uma conversa de exemplo ─────────────

let seq = 0;
const ev = (dados: DadosDoEventoDaSessao, em = "2026-12-19T13:00:00.000Z"): EventoDaSessao => {
  seq++;
  return { ...dados, id: `ev${seq}`, seq, em } as EventoDaSessao;
};

const plano = (extra: Partial<PlanoDaSessao> = {}): PlanoDaSessao => ({
  id: "p1",
  titulo: "Relatório de vendas",
  resumo: "Crio a planilha e o relatório.",
  estado: "proposto",
  etapas: [
    { id: "e1", titulo: "Criar a planilha", descricao: "Crio vendas.csv.", depois_de: [], ia: "auto", modelo: "" },
    { id: "e2", titulo: "Escrever as regras", descricao: "Escrevo notas.md.", depois_de: [], ia: "groq", modelo: "openai/gpt-oss-120b" },
    { id: "e3", titulo: "Montar o relatório da semana inteira", descricao: "Junto tudo.", depois_de: ["e1", "e2"], ia: "auto", modelo: "" },
  ],
  ...extra,
});

const mudancas = (copia: string, caminhos: string[]) => ({
  copia,
  pasta: "/tmp/x",
  antes: "a",
  depois: "b",
  total: caminhos.length,
  arquivos: caminhos.map((caminho) => ({ caminho, tipo: "criado" as const, mais: 3, menos: 0 })),
});

function conversaFeita(): EventoDaSessao[] {
  seq = 0;
  return [
    ev({ tipo: "voce", texto: "Crie uma planilha fictícia e um relatório" }),
    ev({ tipo: "ia", texto: "Vou montar isso em três etapas.", via: "groq", provedor: "groq", modelo: "openai/gpt-oss-120b" }),
    ev({ tipo: "plano", plano: plano({ estado: "aprovado" }), via: "groq" }),
    ev({ tipo: "execucao", execucao: "x1", n: 1, plano: "p1", motivo: "voce" }),
    ev({ tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "groq", modelo: "openai/gpt-oss-120b", via: "groq" }),
    ev({ tipo: "etapa", execucao: "x1", etapa: "e2", provedor: "groq", modelo: "openai/gpt-oss-120b", via: "groq" }),
    ev({ tipo: "acao", execucao: "x1", etapa: "e1", resumo: "Salvou vendas.csv", equivalente: "salvar_arquivo", alvo: "vendas.csv", mais: 3, menos: 0, ok: true }),
    ev({ tipo: "acao", execucao: "x1", etapa: "e2", resumo: "Leu dados.xlsx (1.204 caracteres)", equivalente: "ler_arquivo", alvo: "dados.xlsx", ok: true }),
    // Etapas ao mesmo tempo (eventos antigos, sem o "sem"): cada uma viu o arquivo da outra.
    ev({ tipo: "entrega", execucao: "x1", etapa: "e1", texto: "Salvei vendas.csv.", ms: 2000, mudancas: mudancas("c1", ["vendas.csv", "notas.md"]) }),
    ev({ tipo: "entrega", execucao: "x1", etapa: "e2", texto: "Salvei notas.md.", ms: 2000, mudancas: mudancas("c2", ["vendas.csv", "notas.md"]) }),
    ev({ tipo: "etapa", execucao: "x1", etapa: "e3", provedor: "groq", modelo: "openai/gpt-oss-120b", via: "groq" }),
    ev({ tipo: "entrega", execucao: "x1", etapa: "e3", texto: "## Relatório\n\nMarço teve o **maior** total.", ms: 3000, mudancas: mudancas("c3", ["relatorio.md"]) }),
    ev({ tipo: "fim", execucao: "x1", estado: "feita", ms: 19_000 }),
  ];
}

// ───────────── a conversa em blocos ─────────────

describe("a conversa como num CLI (transcricao)", () => {
  it("os blocos na ordem: você, a IA, o plano (uma vez, na versão nova) e a execução com as etapas", () => {
    const evs = conversaFeita();
    // O plano proposto e depois o aprovado (o mesmo id): um bloco só, já aprovado e fechado.
    evs.splice(2, 0, ev({ tipo: "plano", plano: plano(), via: "groq" }));
    const blocos = blocosDaConversa(evs);
    expect(blocos.map((b) => b.tipo)).toEqual(["voce", "ia", "plano", "execucao"]);
    const p = blocos[2]!;
    expect(p.tipo === "plano" && [p.plano.estado, p.ativo]).toEqual(["aprovado", false]);
    const x = blocos[3]!;
    if (x.tipo !== "execucao") throw new Error("sem execução");
    const etapas = x.partes.flatMap((e) => (e.tipo === "etapa" ? [e] : []));
    expect(etapas.map((e) => [e.n, e.titulo, e.provedor])).toEqual([
      [1, "Criar a planilha", "groq"],
      [2, "Escrever as regras", "groq"],
      [3, "Montar o relatório da semana inteira", "groq"],
    ]);
    // Salvar com +/- vira a linha de arquivo; ler vira a linha de ação (verbo + resto).
    expect(etapas[0]!.linhas).toEqual([expect.objectContaining({ tipo: "arquivo", verbo: "Criou", caminho: "vendas.csv", mais: 3 })]);
    expect(etapas[1]!.linhas).toEqual([expect.objectContaining({ tipo: "acao", verbo: "Leu", resto: "dados.xlsx (1.204 caracteres)", ok: true })]);
  });

  it("o plano proposto mais novo é o ativo; um anterior trocado não", () => {
    seq = 0;
    const blocos = blocosDaConversa([
      ev({ tipo: "voce", texto: "Faça um relatório" }),
      ev({ tipo: "plano", plano: plano({ id: "p0", estado: "trocado" }), via: "groq" }),
      ev({ tipo: "voce", texto: "Mude o plano: só duas etapas" }),
      ev({ tipo: "plano", plano: plano(), via: "groq" }),
    ]);
    expect(blocos.flatMap((b) => (b.tipo === "plano" ? [[b.plano.id, b.ativo]] : []))).toEqual([
      ["p0", false],
      ["p1", true],
    ]);
  });

  it("o pedido de confirmação mostra a resposta; tentar de novo e o recado aparecem na etapa", () => {
    seq = 0;
    const evs = [
      ev({ tipo: "plano", plano: plano({ estado: "aprovado" }), via: "groq" }),
      ev({ tipo: "execucao", execucao: "x1", n: 1, plano: "p1", motivo: "agenda" }),
      ev({ tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "codex", modelo: "", via: "codex" }),
      ev({ tipo: "pedido", pedido: "q1", execucao: "x1", etapa: "e1", verbo: "enviar e-mail para", caminho: "ana@exemplo.com", motivo: "sai do computador" }),
      ev({ tipo: "decisao", pedido: "q1", permitiu: false }),
      ev({ tipo: "falha", execucao: "x1", etapa: "e1", mensagem: "caiu" }),
      ev({ tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "claude_code", modelo: "sonnet", via: "claude_code" }),
      ev({ tipo: "recado", execucao: "x1", texto: "use reais" }),
      ev({ tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "claude_code", modelo: "sonnet", via: "claude_code", retomada: true }),
    ];
    const x = blocosDaConversa(evs).find((b) => b.tipo === "execucao");
    if (x?.tipo !== "execucao") throw new Error("sem execução");
    const e1 = x.partes.find((p) => p.tipo === "etapa");
    if (e1?.tipo !== "etapa") throw new Error("sem etapa");
    expect(e1.linhas.map((l) => (l.tipo === "pedido" ? `pedido:${l.resposta}` : l.tipo === "de_novo" ? l.texto : l.tipo))).toEqual([
      "pedido:false",
      "falha",
      "De novo, em Claude Code · sonnet",
      "Continuou com o seu recado",
    ]);
    expect(e1.provedor).toBe("claude_code");
    expect(x.partes.some((p) => p.tipo === "recado" && p.texto === "use reais")).toBe(true);
  });

  it("os arquivos mudados contam cada caminho uma vez, sem os desfeitos", () => {
    const x = blocosDaConversa(conversaFeita()).find((b) => b.tipo === "execucao");
    if (x?.tipo !== "execucao") throw new Error("sem execução");
    expect(arquivosMudados(x.execucao)).toBe(3);
    expect(arquivosMudados(x.execucao, new Set(["c3"]))).toBe(2);
    expect(arquivosMudados(x.execucao, new Set(["c1", "c2", "c3"]))).toBe(0);
  });

  it("os textos curtos: verbo, duração, rótulo das pílulas e a primeira frase", () => {
    expect(separarVerbo("Rodou npm test")).toEqual({ verbo: "Rodou", resto: "npm test" });
    expect(separarVerbo("Pensou")).toEqual({ verbo: "Pensou", resto: "" });
    expect([duracao(41_000), duracao(125_000), duracao(3_720_000)]).toEqual(["41 s", "2 min 05 s", "1 h 02 min"]);
    expect(rotuloCurto("Calcular os totais da semana")).toBe("Calcular os totais");
    expect(rotuloCurto("Supercalifragilisticexpialidoso")).toBe("Supercalifragilistic");
    expect(primeiraFrase("## Relatório\n\nMarço teve o **maior** total. E mais.")).toBe("Relatório");
    expect(primeiraFrase("Salvei *vendas.csv* na pasta. Depois conferi.")).toBe("Salvei vendas.csv na pasta.");
  });
});

// ───────────── o cabeçalho, o plano ─────────────

describe("o cabeçalho e o plano", () => {
  it("as pílulas: o plano proposto antes de começar; depois, a última execução com a IA de cada etapa", () => {
    seq = 0;
    const proposto = [ev({ tipo: "plano", plano: plano(), via: "groq" })];
    const antes = etapasDoCabecalho(proposto);
    expect(antes.plano).toBe("p1");
    expect(antes.etapas.map((e) => [e.estado, e.ia])).toEqual([
      ["na_fila", "Automático · Automático"],
      ["na_fila", "Groq · openai/gpt-oss-120b"],
      ["na_fila", "Automático · Automático"],
    ]);
    const depois = etapasDoCabecalho(conversaFeita());
    expect(depois.execucao?.id).toBe("x1");
    expect(depois.etapas.map((e) => e.estado)).toEqual(["feita", "feita", "feita"]);
    expect(depois.etapas[0]!.ia).toBe("Groq · openai/gpt-oss-120b");
  });

  it("D116: no Automático, a IA que vai rodar aparece antes de começar", () => {
    seq = 0;
    const conexoes = (["openrouter", "claude_code", "codex"] as const).map((provedor) => ({ provedor, desde: "", onde: "" }));
    const codex = { provedor: "codex", modelo: "" } as const;
    const ias = baseDasIas(undefined, { conexoes, principal: codex });
    expect(ias?.base).toEqual(codex);
    expect(etapasDoCabecalho([ev({ tipo: "plano", plano: plano(), via: "Codex" })], ias).etapas.map((e) => e.ia)).toEqual(["Automático · Codex", "Groq · openai/gpt-oss-120b", "Automático · Codex"]);
    // O seletor da conversa vale mais que a principal, se a IA dele ainda está conectada.
    expect(baseDasIas({ provedor: "claude_code", modelo: "opus" }, { conexoes, principal: codex })?.base.provedor).toBe("claude_code");
    expect(baseDasIas({ provedor: "groq", modelo: "" }, { conexoes, principal: codex })?.base.provedor).toBe("codex");
    expect(baseDasIas(undefined, { conexoes: [] })).toBeUndefined();
    expect(iaEModelo("codex", "padrão", "claude_code")).toBe("Codex · padrão");
  });

  it("D116: no fim, quem fez cada etapa", () => {
    expect(quemFez([{ provedor: "codex" }, { provedor: "claude_code" }, { provedor: "codex" }, { provedor: "codex" }])).toBe("Codex: etapas 1, 3 e 4 · Claude Code: etapa 2");
    expect(quemFez([{ provedor: "codex" }])).toBe("");
    expect(quemFez([{ provedor: "codex" }, { provedor: undefined }])).toBe("Codex: etapa 1");
  });

  it("as colunas do canvas seguem o depois_de; o horário vira texto", () => {
    expect(colunasDoPlano(plano()).map((c) => c.map((e) => e.id))).toEqual([["e1", "e2"], ["e3"]]);
    expect(quandoDoPlano({ quando: "toda segunda às 8h" })).toBe("Toda segunda às 8h");
    expect(quandoDoPlano({ quando: "toda segunda às 8h", agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" } })).toMatch(/^Toda segunda/);
    expect(quandoDoPlano({})).toBeUndefined();
  });

  it("o plano longo renderiza os cartões numerados, a nota de paralelo e o Começar", () => {
    const html = renderToStaticMarkup(createElement(CartaoDoPlano, { plano: plano(), ativo: true }));
    expect(html).toContain("3 etapas");
    expect(html).toContain("Criar a planilha");
    expect(html).toContain("Montar o relatório da semana inteira");
    expect(html).toContain("roda ao mesmo tempo");
    expect(html).toContain("Começar");
    expect(html).toContain("Mudar o plano");
  });

  it("o plano aprovado vira uma linha fechada", () => {
    const html = renderToStaticMarkup(createElement(CartaoDoPlano, { plano: plano({ estado: "aprovado" }), ativo: false }));
    expect(html).toContain("plano-fechado");
    expect(html).toContain("aprovado");
    expect(html).not.toContain("Começar");
  });
});

// ───────────── o terminal ─────────────

describe("o terminal da execução", () => {
  it("a execução feita: as etapas com ✓, os arquivos, o Desfazer, o Pronto e o rodapé sem contar duas vezes", () => {
    const x = blocosDaConversa(conversaFeita()).find((b) => b.tipo === "execucao");
    if (x?.tipo !== "execucao") throw new Error("sem execução");
    const html = renderToStaticMarkup(createElement(Terminal, { bloco: x, vivo: null, desfeitas: new Set<string>(), aberta: false }));
    expect(html).toContain("Execução #1");
    expect((html.match(/✓/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(html).toContain("vendas.csv");
    expect(html).toContain("Desfazer");
    expect(html).toContain("Pronto em 19 s");
    expect(html).toContain("3 arquivos mudados");
    // A entrega da última etapa aparece aberta (o Markdown dela).
    expect(html).toContain("<strong>maior</strong>");
  });

  it("o que a etapa está fazendo, em palavras", () => {
    expect(fazendo({ fase: "pensando" })).toBe("Pensando…");
    expect(fazendo({ fase: "ferramenta", ferramenta: "salvar_arquivo" })).toBe("Trabalhando…");
    expect(fazendo({ fase: "permissao" })).toBe("Esperando você…");
  });
});

// ───────────── D115: o que o teste do beta.11 mostrou ─────────────

describe("D115: o terminal", () => {
  const acao = (dados: Partial<Extract<DadosDoEventoDaSessao, { tipo: "acao" }>>) => {
    const e = ev({ tipo: "acao", execucao: "x1", etapa: "e1", resumo: "", equivalente: "terminal", ok: true, ...dados });
    if (e.tipo !== "acao") throw new Error("não é ação");
    return linhaDaAcao(e);
  };
  const execucao = (evs: EventoDaSessao[]) => {
    const x = blocosDaConversa(evs).find((b) => b.tipo === "execucao");
    if (x?.tipo !== "execucao") throw new Error("sem execução");
    return x;
  };
  const inicio = () => [
    ev({ tipo: "plano", plano: plano({ estado: "aprovado", etapas: [plano().etapas[0]!] }), via: "codex" }),
    ev({ tipo: "execucao", execucao: "x1", n: 1, plano: "p1", motivo: "voce" }),
    ev({ tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "codex", modelo: "", via: "Codex" }),
  ];

  it("um comando ocupa uma linha: o resto vai para o detalhe, e o 'código 0' some", () => {
    expect(acao({ resumo: "Rodou `python -` (+40 linhas)", detalhe: "python - <<'EOF'\nprint(1)\nEOF", saida: "saiu com o código 0" })).toMatchObject({
      verbo: "Rodou",
      resto: "python -",
      mais: 40,
      detalhe: expect.stringContaining("print(1)"),
      saida: undefined,
    });
    // Os eventos de antes da D115 ainda têm o PowerShell em volta.
    expect(acao({ resumo: 'Rodou `"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command \'Get-ChildItem vendas\'`' })).toMatchObject({ resto: "Get-ChildItem vendas" });
    expect(acao({ resumo: "Leu vendas.csv\ncom 3 linhas", equivalente: "ler_arquivo", alvo: "vendas.csv" })).toMatchObject({ resto: "vendas.csv", detalhe: "com 3 linhas", arquivo: "vendas.csv" });
  });

  it("D116: a IA de cada etapa à vista, e quem está trabalhando agora", () => {
    seq = 0;
    const bloco = execucao([...inicio()]);
    const trabalho = { execucao: "x1", etapa: "e1", provedor: "claude_code", modelo: "padrão", via: "Claude Code · padrão", inicio: new Date().toISOString(), fase: "pensando", vez: 1 } as const;
    const html = renderToStaticMarkup(createElement(Terminal, { bloco, vivo: { trabalhos: { e1: trabalho }, pedidos: [] }, desfeitas: new Set<string>(), aberta: true }));
    expect(html).toMatch(/<span class="t-ia">[^<]+<\/span>/);
    expect(html).toMatch(/Claude Code · \d+ s · esc para parar/);
  });

  it("o verbo fica fora da parte que encolhe, e a saída longa fecha em três linhas", () => {
    seq = 0;
    const html = renderToStaticMarkup(
      createElement(Terminal, {
        bloco: execucao([...inicio(), ev({ tipo: "acao", execucao: "x1", etapa: "e1", resumo: `Rodou \`${"comando ".repeat(30)}\``, equivalente: "terminal", ok: true, saida: ["um", "dois", "três", "quatro", "cinco"].join("\n") })]),
        vivo: null,
        desfeitas: new Set<string>(),
        aberta: true,
      }),
    );
    expect(html).toContain('<span class="t-verbo">Rodou</span><span class="t-resto">comando');
    expect(html).toContain("três");
    expect(html).not.toContain("quatro");
    expect(html).toContain("… mais 2");
    expect(html).toContain('aria-expanded="false"');
  });

  it("a etapa que não terminou mostra o que faltou, o Desfazer dela e aonde ir", () => {
    seq = 0;
    const bloco = execucao([
      ...inicio(),
      ev({ tipo: "falha", execucao: "x1", etapa: "e1", mensagem: "Falta conectar o e-mail.", texto: "O PDF **está pronto**.", mudancas: mudancas("c9", ["relatorio.pdf", "gerar.py"]), ir: "conectar" }),
    ]);
    const html = renderToStaticMarkup(createElement(Terminal, { bloco, vivo: null, desfeitas: new Set<string>(), aberta: true, liberada: true }));
    expect(html).toContain("Não terminou: Falta conectar o e-mail.");
    expect(html).toContain("<strong>está pronto</strong>");
    expect(html).toContain("Ir para Conectar");
    expect(html).toContain("Desfazer");
    expect(html).toContain("Tentar de novo");
    expect(html).toContain("Abrir a pasta");
    expect(html).toContain("tudo permitido nesta conversa");
    expect(html).not.toContain("Pronto em");
    expect(arquivosDaExecucao(bloco.execucao)).toEqual(["relatorio.pdf", "gerar.py"]);
    expect(arquivosDaExecucao(bloco.execucao, new Set(["c9"]))).toEqual([]);
  });

  it("'Permitir tudo nesta conversa' aparece nas pastas e nos comandos, não no que sai do computador", () => {
    const pedido = (sai?: boolean) => {
      const e = ev({ tipo: "pedido", pedido: "q", verbo: "rodar um comando em", caminho: "~/x", motivo: "m", ...(sai ? { sai } : {}) });
      return renderToStaticMarkup(createElement(Pedido, { evento: e as Parameters<typeof Pedido>[0]["evento"], resposta: undefined, pendente: true }));
    };
    expect(pedido()).toContain("Permitir tudo nesta conversa");
    expect(pedido(true)).not.toContain("Permitir tudo");
    expect(pedido(true)).toContain("pergunto sempre");
  });

  it("os arquivos da conversa abrem de qualquer texto: pelo nome, pelo caminho, sem os desfeitos", () => {
    seq = 0;
    const pasta = String.raw`C:\Users\ana\Documents\hubagentes\Vendas (b9757f)`;
    const evs = [
      ...inicio(),
      ev({ tipo: "acao", execucao: "x1", etapa: "e1", resumo: "Criou copia.md", equivalente: "salvar_arquivo", alvo: String.raw`~\Desktop\copia.md`, ok: true }),
      ev({ tipo: "nota", execucao: "x1", etapa: "e1", texto: "tentou", mudancas: mudancas("c1", ["rascunho.md"]) }),
      ev({ tipo: "desfeito", copia: "c1", texto: "Desfez 1 mudança(s)." }),
      ev({ tipo: "entrega", execucao: "x1", etapa: "e1", ms: 1, texto: "ok", mudancas: mudancas("c2", ["dashboard_vendas.html", "a/total.csv", "b/total.csv"]) }),
    ];
    const m = arquivosDaConversa(evs, pasta);
    expect(m.get("dashboard_vendas.html")).toBe("dashboard_vendas.html");
    expect(m.get(`${pasta}\\dashboard_vendas.html`)).toBe("dashboard_vendas.html");
    expect(m.get("copia.md")).toContain("copia.md");
    expect(m.has("rascunho.md")).toBe(false);
    // Dois com o mesmo nome: só o caminho diz qual.
    expect([m.has("total.csv"), m.get("a/total.csv"), m.get(String.raw`b\total.csv`)]).toEqual([false, "a/total.csv", "b/total.csv"]);
    const html = renderToStaticMarkup(
      createElement(ArquivosDaConversa.Provider, { value: m }, createElement(Markdown, { texto: `Criei dashboard_vendas.html. [Abrir](${pasta}\\dashboard_vendas.html)` })),
    );
    expect((html.match(/class="link-arquivo"/g) ?? []).length).toBe(2);
  });

  it("a frase da entrega mantém o nome do arquivo inteiro e troca o link pelo rótulo", () => {
    expect(primeiraFrase("Criei `dashboard_vendas_2025.html` e __conferi__ os totais. Mais.")).toBe("Criei dashboard_vendas_2025.html e conferi os totais.");
    expect(primeiraFrase(String.raw`O painel está em [o painel](C:\Vendas (b9757f)\dashboard_vendas.html), com filtros.`)).toBe("O painel está em o painel, com filtros.");
  });
});

// ───────────── Conectar, os seletores, a lista ─────────────

describe("Conectar e os seletores", () => {
  const cli = (e: Partial<EstadoDoCli>): EstadoDoCli => ({ ...e }) as EstadoDoCli;

  it("o cartão de cada IA de terminal segue a instalação e o login", () => {
    expect(faseDoCartao(undefined, false)).toBe("procurando");
    expect(faseDoCartao(cli({}), false)).toBe("instalar");
    expect(faseDoCartao(cli({ instalacao: { fase: "baixando" } } as Partial<EstadoDoCli>), false)).toBe("instalando");
    expect(faseDoCartao(cli({ instalacao: { fase: "erro" } } as Partial<EstadoDoCli>), false)).toBe("erro_instalacao");
    expect(faseDoCartao(cli({ caminho: "/usr/bin/claude" } as Partial<EstadoDoCli>), false)).toBe("entrar");
    expect(faseDoCartao(cli({ caminho: "/usr/bin/codex" } as Partial<EstadoDoCli>), false, { fase: "esperando" })).toBe("esperando");
    expect(faseDoCartao(cli({ caminho: "/usr/bin/codex", login: { fase: "erro" } } as Partial<EstadoDoCli>), false)).toBe("erro_login");
    expect(faseDoCartao(cli({}), true)).toBe("conectado");
  });

  it("as IAs do seletor: Automático e as conectadas na ordem; a atual fica mesmo desconectada", () => {
    expect(opcoesDeIa(["groq", "codex"], "auto", true).map((o) => o.id)).toEqual(["auto", "codex", "groq"]);
    const semAuto = opcoesDeIa(["groq"], "claude_code", false);
    expect(semAuto.map((o) => [o.id, o.nota])).toEqual([
      ["claude_code", "desconectada"],
      ["groq", "chave de API"],
    ]);
  });

  it("os modelos: Automático primeiro, sem o 'padrão' repetido", () => {
    expect(opcoesDeModelo("auto", undefined).map((o) => o.nome)).toEqual(["Automático"]);
    const claude = opcoesDeModelo("claude_code", [
      { id: "padrão", nome: "padrão" },
      { id: "sonnet", nome: "sonnet" },
      { id: "opus", nome: "opus" },
    ]);
    expect(claude.map((o) => [o.id, o.nota])).toEqual([
      ["", "o padrão da conta"],
      ["sonnet", "equilibrado"],
      ["opus", "mais forte"],
    ]);
    expect(opcoesDeModelo("groq", [])[0]!.nota).toBe("o recomendado");
  });

  it("a lista de conversas diz o que está acontecendo em cada uma", () => {
    const s = { id: "s1", titulo: "x", criada_em: "", atualizada_em: new Date().toISOString(), ativa: true, execucoes: 0 } as Sessao;
    const trabalho = { execucao: "x", etapa: "e1", provedor: "groq", modelo: "", via: "", inicio: "", fase: "pensando", vez: 1 } as const;
    expect(estadoNaLista(s, { trabalhos: {}, pedidos: ["q1"] })).toEqual({ texto: "esperando você", ponto: "espera" });
    expect(estadoNaLista(s, { trabalhos: { e1: trabalho, e2: { ...trabalho, etapa: "e2" } }, pedidos: [] })).toEqual({ texto: "2 etapas trabalhando", ponto: "rodando" });
    expect(estadoNaLista({ ...s, ativa: false, agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" } }, undefined).texto).toMatch(/^pausada · toda segunda/);
    expect(estadoNaLista(s, undefined).texto).toMatch(/^\d\d:\d\d$/);
  });
});

// ───────────── a loja ─────────────

describe("a loja", () => {
  it("as rotas pelo endereço (#/, #/c/<id>, #/conectar)", () => {
    expect(lerRota("")).toEqual({ tela: "nova" });
    expect(lerRota("#/conectar")).toEqual({ tela: "conectar" });
    expect(lerRota("#/c/a%20b")).toEqual({ tela: "conversa", id: "a b" });
    expect(hashDaRota({ tela: "conversa", id: "a b" })).toBe("#/c/a%20b");
    expect(lerRota(hashDaRota({ tela: "conversa", id: "x/y" }))).toEqual({ tela: "conversa", id: "x/y" });
  });

  it("juntar eventos: os novos no fim, os trocados no lugar; a resposta completa troca tudo", () => {
    seq = 0;
    const proposto = ev({ tipo: "plano", plano: plano(), via: "groq" });
    const voce = ev({ tipo: "voce", texto: "oi" });
    const aprovado = { ...proposto, plano: plano({ estado: "aprovado" }) } as EventoDaSessao;
    const novo = ev({ tipo: "execucao", execucao: "x1", n: 1, plano: "p1", motivo: "voce" });
    const juntos = juntarEventos([proposto, voce], { eventos: [novo], trocados: [aprovado], completo: false }, 2);
    expect(juntos.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(juntos[0]!.tipo === "plano" && juntos[0]!.plano.estado).toBe("aprovado");
    // Um evento repetido (já visto) não entra duas vezes.
    expect(juntarEventos([proposto, voce], { eventos: [voce, novo], completo: false }, 2).map((e) => e.seq)).toEqual([1, 2, 3]);
    // O hub reiniciou (completo): a lista dele vale.
    expect(juntarEventos([proposto, voce], { eventos: [novo], completo: true }, 2)).toEqual([novo]);
    // Primeira busca (sem desde): a lista toda.
    expect(juntarEventos(undefined, { eventos: [proposto] }, 0)).toEqual([proposto]);
  });
});
