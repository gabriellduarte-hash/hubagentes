/**
 * O painel (D114, D117, D118). As partes puras (a conversa em blocos, o plano, as páginas, a loja) e
 * o terminal, os cards e o plano renderizados em HTML, sem navegador.
 */
import { type DadosDoEventoDaSessao, type EventoDaSessao, type Gatilho, iasDoPlano, type LinhaDoResumo, type PlanoDaSessao, type Projeto, type Sessao } from "@hubagentes/nucleo";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { baseDasIas, iaEModelo, modeloNaTela, nomeDaIa, nomeDoModeloNaTela, notaDoModelo } from "../src/ias";
import { comoMostrarPlano, etapasDoCabecalho, pedidosPendentes, QuemTrabalha } from "../src/componentes/Conversa";
import { Etapas } from "../src/componentes/Etapas";
import { Execucao, fazendo } from "../src/componentes/Execucao";
import { faseDaIa } from "../src/componentes/Ias";
import { pilulasDoInicio } from "../src/componentes/Inicio";
import { estadoNaLista } from "../src/componentes/Lateral";
import { Logo } from "../src/componentes/Logo";
import { buscarConversas, contaDoResumo, quandoComeca } from "../src/componentes/Paginas";
import { dataCurta, ordenarProjetos } from "../src/componentes/Projetos";
import { LinhaDoPlano, ListaDoPlano, quandoDoPlano } from "../src/componentes/Plano";
import { Pedido } from "../src/componentes/Registro";
import { opcoesDeIa, opcoesDeModelo } from "../src/componentes/Seletor";
import { ArquivosDaConversa, Markdown } from "../src/componentes/Markdown";
import { hashDaRota, inicioDoResumo, juntarEventos, lerRota } from "../src/loja";
import { nomeDoProjeto, projetoDaPasta, projetosDe } from "../src/projetos";
import type { EstadoDoCli } from "../src/tipos";
import { arquivosDaConversa, arquivosDaExecucao, arquivosMudados, blocosDaConversa, chaveDoDesfeito, duracao, etapasFinais, juntoCom, linhaDaAcao, ondeResolver, primeiraFrase, quemFez, rotuloCurto, separarVerbo } from "../src/transcricao";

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
    { id: "e2", titulo: "Escrever as regras", descricao: "Escrevo notas.md.", depois_de: [], ia: "mistral", modelo: "openai/gpt-oss-120b" },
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
    ev({ tipo: "ia", texto: "Vou montar isso em três etapas.", via: "mistral", provedor: "mistral", modelo: "openai/gpt-oss-120b" }),
    ev({ tipo: "plano", plano: plano({ estado: "aprovado" }), via: "mistral" }),
    ev({ tipo: "execucao", execucao: "x1", n: 1, plano: "p1", motivo: "voce" }),
    ev({ tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "mistral", modelo: "openai/gpt-oss-120b", via: "mistral" }),
    ev({ tipo: "etapa", execucao: "x1", etapa: "e2", provedor: "mistral", modelo: "openai/gpt-oss-120b", via: "mistral" }),
    ev({ tipo: "acao", execucao: "x1", etapa: "e1", resumo: "Salvou vendas.csv", equivalente: "salvar_arquivo", alvo: "vendas.csv", mais: 3, menos: 0, ok: true }),
    ev({ tipo: "acao", execucao: "x1", etapa: "e2", resumo: "Leu dados.xlsx (1.204 caracteres)", equivalente: "ler_arquivo", alvo: "dados.xlsx", ok: true }),
    // Etapas ao mesmo tempo (eventos antigos, sem o "sem"): cada uma viu o arquivo da outra.
    ev({ tipo: "entrega", execucao: "x1", etapa: "e1", texto: "Salvei vendas.csv.", ms: 2000, mudancas: mudancas("c1", ["vendas.csv", "notas.md"]) }),
    ev({ tipo: "entrega", execucao: "x1", etapa: "e2", texto: "Salvei notas.md.", ms: 2000, mudancas: mudancas("c2", ["vendas.csv", "notas.md"]) }),
    ev({ tipo: "etapa", execucao: "x1", etapa: "e3", provedor: "mistral", modelo: "openai/gpt-oss-120b", via: "mistral" }),
    ev({ tipo: "entrega", execucao: "x1", etapa: "e3", texto: "## Relatório\n\nMarço teve o **maior** total.", ms: 3000, mudancas: mudancas("c3", ["relatorio.md"]) }),
    ev({ tipo: "fim", execucao: "x1", estado: "feita", ms: 19_000 }),
  ];
}

// ───────────── a conversa em blocos ─────────────

describe("a conversa como num CLI (transcricao)", () => {
  it("os blocos na ordem: você, a IA, o plano (uma vez, na versão nova) e a execução com as etapas", () => {
    const evs = conversaFeita();
    // O plano proposto e depois o aprovado (o mesmo id): um bloco só, já aprovado e fechado.
    evs.splice(2, 0, ev({ tipo: "plano", plano: plano(), via: "mistral" }));
    const blocos = blocosDaConversa(evs);
    expect(blocos.map((b) => b.tipo)).toEqual(["voce", "ia", "plano", "execucao"]);
    const p = blocos[2]!;
    expect(p.tipo === "plano" && [p.plano.estado, p.ativo]).toEqual(["aprovado", false]);
    const x = blocos[3]!;
    if (x.tipo !== "execucao") throw new Error("sem execução");
    const etapas = x.partes.flatMap((e) => (e.tipo === "etapa" ? [e] : []));
    expect(etapas.map((e) => [e.n, e.titulo, e.provedor])).toEqual([
      [1, "Criar a planilha", "mistral"],
      [2, "Escrever as regras", "mistral"],
      [3, "Montar o relatório da semana inteira", "mistral"],
    ]);
    // Salvar com +/- vira a linha de arquivo; ler vira a linha de ação (verbo + resto).
    expect(etapas[0]!.linhas).toEqual([expect.objectContaining({ tipo: "arquivo", verbo: "Criou", caminho: "vendas.csv", mais: 3 })]);
    expect(etapas[1]!.linhas).toEqual([expect.objectContaining({ tipo: "acao", verbo: "Leu", resto: "dados.xlsx (1.204 caracteres)", ok: true })]);
  });

  it("o plano proposto mais novo é o ativo; um anterior trocado não", () => {
    seq = 0;
    const blocos = blocosDaConversa([
      ev({ tipo: "voce", texto: "Faça um relatório" }),
      ev({ tipo: "plano", plano: plano({ id: "p0", estado: "trocado" }), via: "mistral" }),
      ev({ tipo: "voce", texto: "Mude o plano: só duas etapas" }),
      ev({ tipo: "plano", plano: plano(), via: "mistral" }),
    ]);
    expect(blocos.flatMap((b) => (b.tipo === "plano" ? [[b.plano.id, b.ativo]] : []))).toEqual([
      ["p0", false],
      ["p1", true],
    ]);
  });

  it("o pedido de confirmação mostra a resposta; tentar de novo e o recado aparecem na etapa", () => {
    seq = 0;
    const evs = [
      ev({ tipo: "plano", plano: plano({ estado: "aprovado" }), via: "mistral" }),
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
    // D126: um arquivo desfeito sozinho sai da conta; o resto da mesma cópia fica.
    expect(arquivosMudados(x.execucao, new Set([chaveDoDesfeito("c3", "relatorio.md")]))).toBe(2);
    // O mesmo caminho mudado por outra etapa continua na conta.
    expect(arquivosMudados(x.execucao, new Set([chaveDoDesfeito("c1", "vendas.csv")]))).toBe(3);
  });

  it("os textos curtos: verbo, duração, rótulo das pílulas e a primeira frase", () => {
    expect(separarVerbo("Rodou npm test")).toEqual({ verbo: "Rodou", resto: "npm test" });
    expect(separarVerbo("Pensou")).toEqual({ verbo: "Pensou", resto: "" });
    expect([duracao(41_000), duracao(125_000), duracao(3_720_000)]).toEqual(["41 s", "2 min 05 s", "1 h 02 min"]);
    expect(rotuloCurto("Calcular os totais da semana")).toBe("Calcular os totais");
    expect(rotuloCurto("Supercalifragilisticexpialidoso")).toBe("Supercalifragilisticexpi");
    // D117: cortado no meio, não termina numa palavra de ligação; inteiro, fica como está.
    expect(rotuloCurto("Comparar preços e prazos de entrega")).toBe("Comparar preços e prazos");
    expect(rotuloCurto("Ler os e-mails da noite de ontem")).toBe("Ler os e-mails da noite");
    expect(rotuloCurto("Conferir no celular e no computador")).toBe("Conferir no celular");
    expect(rotuloCurto("Ver o que ficou de fora")).toBe("Ver o que ficou de fora");
    expect(primeiraFrase("## Relatório\n\nMarço teve o **maior** total. E mais.")).toBe("Relatório");
    expect(primeiraFrase("Salvei *vendas.csv* na pasta. Depois conferi.")).toBe("Salvei vendas.csv na pasta.");
  });
});

// ───────────── o cabeçalho, o plano ─────────────

describe("o cabeçalho e o plano", () => {
  it("as pílulas: o plano proposto antes de começar; depois, a última execução", () => {
    seq = 0;
    const antes = etapasDoCabecalho([ev({ tipo: "plano", plano: plano(), via: "mistral" })]);
    expect(antes.etapas.map((e) => [e.titulo, e.estado])).toEqual([
      ["Criar a planilha", "na_fila"],
      ["Escrever as regras", "na_fila"],
      ["Montar o relatório da semana inteira", "na_fila"],
    ]);
    expect(antes.plano?.estado).toBe("proposto");
    // D118: agendada, antes da primeira vez: as etapas que o horário vai rodar.
    expect(etapasDoCabecalho([ev({ tipo: "plano", plano: plano({ estado: "aprovado" }), via: "mistral" })])).toMatchObject({ plano: { id: "p1" }, etapas: [{ estado: "na_fila" }, {}, {}] });
    const depois = etapasDoCabecalho(conversaFeita());
    expect(depois.execucao?.id).toBe("x1");
    expect(depois.etapas.map((e) => e.estado)).toEqual(["feita", "feita", "feita"]);
  });

  it("D116: no Automático, a IA que vai rodar aparece antes de começar", () => {
    seq = 0;
    const conexoes = (["openrouter", "claude_code", "codex"] as const).map((provedor) => ({ provedor, desde: "", onde: "" }));
    const codex = { provedor: "codex", modelo: "" } as const;
    const ias = baseDasIas(undefined, { conexoes, principal: codex });
    expect(ias?.base).toEqual(codex);
    const vao = iasDoPlano(plano(), ias!.base, ias!.conectadas);
    expect(plano().etapas.map((e) => iaEModelo(e.ia, e.modelo, vao.get(e.id)?.provedor))).toEqual(["Automático · Codex", "Mistral · GPT-OSS 120B", "Automático · Codex"]);
    // O seletor da conversa vale mais que a principal, se a IA dele ainda está conectada.
    expect(baseDasIas({ provedor: "claude_code", modelo: "opus" }, { conexoes, principal: codex })?.base.provedor).toBe("claude_code");
    expect(baseDasIas({ provedor: "mistral", modelo: "" }, { conexoes, principal: codex })?.base.provedor).toBe("codex");
    expect(baseDasIas(undefined, { conexoes: [] })).toBeUndefined();
    // D131: nunca "padrão": o nome do modelo de verdade, ou "Automático" enquanto o hub não sabe.
    expect(iaEModelo("codex", "padrão", "claude_code")).toBe("Codex · Automático");
    expect(iaEModelo("claude_code", "", undefined, { "claude_code:padrão": "claude-sonnet-5-5" })).toBe("Claude Code · Sonnet 5.5");
  });

  it("D116: no fim, quem fez cada etapa", () => {
    expect(quemFez([{ provedor: "codex" }, { provedor: "claude_code" }, { provedor: "codex" }, { provedor: "codex" }])).toBe("Codex: etapas 1, 3 e 4 · Claude Code: etapa 2");
    expect(quemFez([{ provedor: "codex" }])).toBe("");
    expect(quemFez([{ provedor: "codex" }, { provedor: undefined }])).toBe("Codex: etapa 1");
  });

  it("as etapas que rodam juntas dizem com qual; o horário vira texto", () => {
    expect(plano().etapas.map((e) => juntoCom(plano().etapas, e.id))).toEqual(["junto com a 2", "junto com a 1", ""]);
    const quatro = ["a", "b", "c", "d"].map((id) => ({ id, depois_de: id === "a" ? [] : ["a"] }));
    expect(juntoCom(quatro, "b")).toBe("junto com a 3 e a 4");
    expect(quandoDoPlano({ quando: "toda segunda às 8h" })).toBe("Toda segunda às 8h");
    expect(quandoDoPlano({ quando: "toda segunda às 8h", agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" } })).toMatch(/^Toda segunda/);
    expect(quandoDoPlano({})).toBeUndefined();
  });

  it("o plano proposto é uma lista numerada, com a nota de paralelo e o Começar", () => {
    const html = renderToStaticMarkup(createElement(ListaDoPlano, { plano: plano() }));
    expect(html).toContain("3 etapas");
    expect(html).toContain("Criar a planilha");
    expect(html).toContain("Crio vendas.csv.");
    expect(html).toContain("junto com a 2");
    expect(html).toContain("Começar");
    expect(html).toContain("Mudar o plano");
    expect(html).not.toContain("Agendar");
    // Com horário, o botão é Agendar; um horário que o hub não entendeu avisa.
    expect(renderToStaticMarkup(createElement(ListaDoPlano, { plano: plano({ agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" } }) }))).toContain("Agendar");
    expect(renderToStaticMarkup(createElement(ListaDoPlano, { plano: plano({ quando: "de vez em quando" }) }))).toContain("Não entendi o horário");
  });

  it("o plano que já rodou sai da frente; o agendado vira uma linha com o Rodar agora", () => {
    const p = plano({ estado: "aprovado" });
    expect(comoMostrarPlano(plano(), { ativo: true, guardado: false, rodou: false })).toBe("lista");
    expect(comoMostrarPlano(p, { ativo: false, guardado: false, rodou: true })).toBeUndefined();
    expect(comoMostrarPlano(p, { ativo: false, guardado: true, rodou: true })).toBe("linha");
    expect(comoMostrarPlano(plano({ estado: "trocado" }), { ativo: false, guardado: false, rodou: false })).toBe("linha");
    expect(renderToStaticMarkup(createElement(LinhaDoPlano, { plano: p, guardado: true, rodando: false }))).toContain("Rodar agora");
    expect(renderToStaticMarkup(createElement(LinhaDoPlano, { plano: plano({ estado: "trocado" }), guardado: false, rodando: false }))).toContain("Trocado por outro");
  });
});

// ───────────── a execução ─────────────

describe("a execução no terminal e nos cards", () => {
  it("feita: as etapas com ✓, a entrega final, os arquivos e o Pronto, sem contar duas vezes", () => {
    const x = blocosDaConversa(conversaFeita()).find((b) => b.tipo === "execucao");
    if (x?.tipo !== "execucao") throw new Error("sem execução");
    const html = renderToStaticMarkup(createElement(Execucao, { bloco: x, vivo: null, desfeitas: new Set<string>() }));
    expect(html).toContain("Relatório de vendas");
    expect(html).toContain("3 de 3 · 19 s");
    expect((html.match(/aria-label="feita"/g) ?? []).length).toBe(3);
    expect(html).toContain("vendas.csv");
    expect(html).toContain("Pronto em 19 s");
    expect(html).toContain("3 arquivos mudados");
    // Só a etapa final fecha a conversa (o Markdown dela); as outras ficam no registro, fechado.
    expect(html).toContain("<strong>maior</strong>");
    expect(html).toContain('class="terminal"');
    expect(html).toContain("Etapa 2: Escrever as regras");
    // As outras mostram a primeira frase, e a entrega inteira abre com um clique.
    expect(html).toContain("ver a entrega");
    expect((html.match(/Relatório<\/h2>|maior/g) ?? []).length).toBeLessThan(4);
    expect(etapasFinais(x.execucao).map((e) => e.id)).toEqual(["e3"]);
    // Uma vez antiga da tarefa que repete: só a linha.
    const antiga = renderToStaticMarkup(createElement(Execucao, { bloco: x, vivo: null, desfeitas: new Set<string>(), antiga: true }));
    expect(antiga).toContain("feita em 19 s");
    expect(antiga).not.toContain("Criar a planilha");
  });

  it("D119: a vista Etapas: um card por etapa, na ordem, com a IA e o que entregou", () => {
    const nada = () => undefined;
    const proposto = renderToStaticMarkup(createElement(Etapas, { plano: plano(), proposto: true, vivo: null, aoVer: nada }));
    expect((proposto.match(/class="passo na_fila"/g) ?? []).length).toBe(3);
    expect(proposto).toContain("junto com a 2");
    expect(proposto).toContain("Crio vendas.csv.");
    expect(proposto).toContain("Começar");
    const { execucao } = etapasDoCabecalho(conversaFeita());
    const feita = renderToStaticMarkup(createElement(Etapas, { execucao, vivo: null, aoVer: nada }));
    expect((feita.match(/class="passo feita"/g) ?? []).length).toBe(3);
    expect(feita).toContain("3 de 3 · 19 s");
    expect(feita).toContain("Salvei notas.md.");
    expect(feita).not.toContain("junto com");
    expect(feita).not.toContain("Começar");
  });

  it("o que a etapa está fazendo, em palavras", () => {
    expect(fazendo({ fase: "pensando" })).toBe("Pensando…");
    expect(fazendo({ fase: "pensando", parcial: "Comparei os" })).toBe("Escrevendo…");
    expect(fazendo({ fase: "ferramenta", ferramenta: "salvar_arquivo" })).toBe("Trabalhando…");
    expect(fazendo({ fase: "permissao" })).toBe("Esperando você…");
  });
});

// ───────────── D115: o que o teste do beta.11 mostrou ─────────────

describe("D115: o registro das etapas", () => {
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
    const acoes = ["um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze"].map((a) => ev({ tipo: "acao", execucao: "x1", etapa: "e1", resumo: `Leu ${a}.csv`, equivalente: "ler_arquivo", alvo: `${a}.csv`, ok: true }));
    const bloco = execucao([...inicio(), ...acoes]);
    const trabalho = { execucao: "x1", etapa: "e1", provedor: "claude_code", modelo: "padrão", via: "Claude Code · padrão", inicio: new Date().toISOString(), fase: "pensando", vez: 1, contexto: { usados: 34, janela: 100 } } as const;
    const html = renderToStaticMarkup(createElement(Execucao, { bloco, vivo: { trabalhos: { e1: trabalho }, pedidos: [] }, desfeitas: new Set<string>() }));
    expect(html).toMatch(/class="ia-nome"><img class="logo logo-codex"[^>]*><span>Codex<\/span>/);
    // Ao vivo, só as últimas ações; o resto abre com um clique.
    expect(html).toContain("mais 2 ações");
    expect(html).not.toContain("dois.csv");
    expect(html).toContain("catorze.csv");
    expect(html).toContain("Pensando…");
    expect(html).toContain("34% do contexto");
    expect(renderToStaticMarkup(createElement(QuemTrabalha, { trabalhos: [trabalho] }))).toMatch(/Claude Code trabalhando · \d+ s/);
    expect(renderToStaticMarkup(createElement(QuemTrabalha, { trabalhos: [{ ...trabalho, fase: "permissao" }] }))).toContain("Claude Code espera você");
  });

  it("a etapa que não terminou mostra o que faltou, o Desfazer dela e aonde ir", () => {
    seq = 0;
    const bloco = execucao([
      ...inicio(),
      ev({ tipo: "acao", execucao: "x1", etapa: "e1", resumo: `Rodou \`${"comando ".repeat(30)}\``, equivalente: "terminal", ok: true, saida: ["um", "dois", "três", "quatro", "cinco"].join("\n") }),
      ev({ tipo: "falha", execucao: "x1", etapa: "e1", mensagem: "Falta conectar o e-mail.", texto: "O PDF **está pronto**.", mudancas: mudancas("c9", ["relatorio.pdf", "gerar.py"]), ir: "ferramentas" }),
    ]);
    const html = renderToStaticMarkup(createElement(Execucao, { bloco, vivo: null, desfeitas: new Set<string>() }));
    // O verbo fica fora da parte que encolhe, e a saída longa fecha em três linhas.
    expect(html).toContain('<span class="r-verbo">Rodou</span><span class="r-resto">comando');
    expect(html).toContain("três");
    expect(html).not.toContain("quatro");
    expect(html).toContain("… mais 2");
    expect(html).toContain("Não terminou: Falta conectar o e-mail.");
    expect(html).toContain("<strong>está pronto</strong>");
    expect(html).toContain("Abrir Ferramentas");
    expect(html).toContain("Desfazer");
    expect(html).toContain("Tentar de novo");
    expect(html).toContain("Parar a execução");
    expect(html).toContain("Abrir a pasta");
    expect(html).not.toContain("Pronto em");
    expect(arquivosDaExecucao(bloco.execucao)).toEqual(["relatorio.pdf", "gerar.py"]);
    expect(arquivosDaExecucao(bloco.execucao, new Set(["c9"]))).toEqual([]);
  });

  it("D117: aonde ir para resolver: as IAs ou as ferramentas, também nas conversas de antes", () => {
    expect(ondeResolver("conectar", "Falta conectar o e-mail em Conectar.")).toBe("ferramentas");
    expect(ondeResolver("conectar", "A IA Codex não está conectada. Conecte em Conectar.")).toBe("conectar");
    expect(ondeResolver("conectar", "GitHub Models não respondeu.")).toBe("conectar");
    expect(ondeResolver("conectar", "Entre na conta Google do Antigravity em IAs.")).toBe("conectar");
    expect(ondeResolver(undefined, "e-mail")).toBeUndefined();
  });

  it("'Permitir tudo nesta conversa' aparece nas pastas e nos comandos, não no que sai do computador", () => {
    const pedido = (sai?: boolean) => {
      const e = ev({ tipo: "pedido", pedido: "q", verbo: "rodar um comando em", caminho: "~/x", motivo: "m", ...(sai ? { sai } : {}) });
      return renderToStaticMarkup(createElement(Pedido, { evento: e as Parameters<typeof Pedido>[0]["evento"] }));
    };
    expect(pedido()).toContain("Permitir tudo nesta conversa");
    expect(pedido(true)).not.toContain("Permitir tudo");
    expect(pedido(true)).toContain("pergunto sempre");
  });

  it("D117: só os pedidos que o hub ainda espera ficam em cima do campo", () => {
    seq = 0;
    const evs = ["q1", "q2"].map((q) => ev({ tipo: "pedido", pedido: q, verbo: "enviar para", caminho: "ana@exemplo.com", motivo: "" }));
    expect(pedidosPendentes(evs, { trabalhos: {}, pedidos: ["q2"] }).map((p) => p.pedido)).toEqual(["q2"]);
    expect(pedidosPendentes(evs, null)).toEqual([]);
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

// ───────────── as IAs, os seletores, as páginas ─────────────

describe("as IAs, os seletores e as páginas", () => {
  const cli = (e: Partial<EstadoDoCli>): EstadoDoCli => ({ ...e }) as EstadoDoCli;

  it("a linha de cada IA de terminal segue a instalação e o login", () => {
    expect(faseDaIa(undefined, false)).toBe("procurando");
    expect(faseDaIa(cli({}), false)).toBe("instalar");
    expect(faseDaIa(cli({ instalacao: { fase: "baixando" } } as Partial<EstadoDoCli>), false)).toBe("instalando");
    expect(faseDaIa(cli({ instalacao: { fase: "erro" } } as Partial<EstadoDoCli>), false)).toBe("erro_instalacao");
    expect(faseDaIa(cli({ caminho: "/usr/bin/claude" } as Partial<EstadoDoCli>), false)).toBe("entrar");
    expect(faseDaIa(cli({ caminho: "/usr/bin/codex" } as Partial<EstadoDoCli>), false, { fase: "esperando" })).toBe("esperando");
    expect(faseDaIa(cli({ caminho: "/usr/bin/codex", login: { fase: "erro" } } as Partial<EstadoDoCli>), false)).toBe("erro_login");
    expect(faseDaIa(cli({}), true)).toBe("conectado");
    // D117: antes de a procura no computador terminar, não diz que falta instalar ou entrar.
    expect(faseDaIa(cli({}), false, null, false)).toBe("procurando");
    expect(faseDaIa(cli({ caminho: "/usr/bin/claude" } as Partial<EstadoDoCli>), false, null, false)).toBe("procurando");
    expect(faseDaIa(cli({ instalacao: { fase: "baixando" } } as Partial<EstadoDoCli>), false, null, false)).toBe("instalando");
  });

  it("D131: as IAs do seletor: Automático e as conectadas na ordem da página IAs; a atual fica mesmo desconectada", () => {
    expect(opcoesDeIa(["mistral", "codex"], "auto", true).map((o) => o.id)).toEqual(["auto", "mistral", "codex"]);
    // D132: o Groq saiu do hub; numa conversa antiga, ele não aparece no menu, e o histórico mostra o nome.
    expect(opcoesDeIa(["codex"], "groq" as never, true).map((o) => o.id)).toEqual(["auto", "codex"]);
    expect(nomeDaIa("groq" as never)).toBe("Groq");
    const semAuto = opcoesDeIa(["grok"], "claude_code", false);
    expect(semAuto.map((o) => [o.id, o.nome, o.nota])).toEqual([
      ["grok", "Grok Build", "conta do grok.com"],
      ["claude_code", "Claude Code", "desconectada"],
    ]);
  });

  it("D131: os modelos pelo nome, nunca 'padrão'; o automático diz qual é de verdade", () => {
    expect(opcoesDeModelo("auto", undefined).map((o) => o.nome)).toEqual(["Automático"]);
    const lista = [
      { id: "padrão", nome: "Modelo do seu plano" },
      { id: "opus", nome: "Opus" },
      { id: "sonnet", nome: "Sonnet" },
    ];
    expect(opcoesDeModelo("claude_code", lista).map((o) => [o.id, o.nome, o.nota])).toEqual([
      ["", "Automático", "o da sua conta"],
      ["opus", "Opus 5.5", "mais forte"],
      ["sonnet", "Sonnet 5.5", "equilibrado"],
    ]);
    // Depois da primeira resposta, o hub sabe o modelo do plano: ele não se repete na lista.
    const reais = { "claude_code:padrão": "claude-opus-5-5" };
    expect(opcoesDeModelo("claude_code", lista, reais).map((o) => [o.id, o.nome])).toEqual([
      ["", "Opus 5.5"],
      ["sonnet", "Sonnet 5.5"],
    ]);
    expect(opcoesDeModelo("claude_code", lista, reais, "opus").map((o) => o.id)).toEqual(["", "opus", "sonnet"]);
    expect(opcoesDeModelo("mistral", [])[0]!.nota).toBe("o recomendado");
    // Sem a lista (sem internet), o escolhido continua no menu.
    expect(opcoesDeModelo("mistral", undefined, {}, "llama-3.3-70b-versatile").map((o) => [o.id, o.nome])).toEqual([
      ["", "Automático"],
      ["llama-3.3-70b-versatile", "Llama 3.3 70B Versatile"],
    ]);
  });

  it("D131: o nome do modelo na tela", () => {
    expect(nomeDoModeloNaTela("claude-sonnet-5-5")).toBe("Sonnet 5.5");
    expect(nomeDoModeloNaTela("claude-opus-4-1-20250805")).toBe("Opus 4.1");
    expect(nomeDoModeloNaTela("claude-opus-4-20250514")).toBe("Opus 4");
    expect(nomeDoModeloNaTela("claude-3-5-haiku-20241022")).toBe("Haiku 3.5");
    expect(nomeDoModeloNaTela("haiku")).toBe("Haiku 5.5");
    expect(nomeDoModeloNaTela("gpt-5.2-codex")).toBe("GPT-5.2 Codex");
    expect(nomeDoModeloNaTela("grok-4")).toBe("Grok 4");
    // D133: os do Grok Build (das configOptions dele).
    expect(nomeDoModeloNaTela("grok-4.5-fast")).toBe("Grok 4.5 Fast");
    // O nome que a IA dá, igual ao da tela, não se repete como nota.
    expect(notaDoModelo("grok-4.5-fast", "Grok 4.5 Fast")).toBe("");
    expect(notaDoModelo("openai/gpt-oss-20b:free", "OpenAI: gpt-oss-20b (free)")).toBe("OpenAI: gpt-oss-20b (free)");
    expect(nomeDoModeloNaTela("gemini-2.5-flash")).toBe("Gemini 2.5 Flash");
    expect(nomeDoModeloNaTela("llama-3.3-70b-versatile")).toBe("Llama 3.3 70B Versatile");
    expect(nomeDoModeloNaTela("openai/gpt-oss-20b:free")).toBe("GPT-OSS 20B (grátis)");
    expect(nomeDoModeloNaTela("qwen3:8b")).toBe("Qwen3 8B");
    expect(nomeDoModeloNaTela("mistral-small-latest")).toBe("Mistral Small");
    expect(nomeDoModeloNaTela("o4-mini")).toBe("o4 Mini");
    expect(nomeDoModeloNaTela("Modelo já escrito")).toBe("Modelo já escrito");
    expect(modeloNaTela({ "codex:padrão": "gpt-5.2-codex" }, "codex", "padrão")).toBe("GPT-5.2 Codex");
    expect(modeloNaTela({}, "codex", "")).toBeUndefined();
    expect(modeloNaTela({ "claude_code:sonnet": "claude-sonnet-5-5" }, "claude_code", "sonnet")).toBe("Sonnet 5.5");
    expect(modeloNaTela(undefined, "auto", "")).toBeUndefined();
  });

  it("a lista de conversas diz o que está acontecendo em cada uma", () => {
    const s = { id: "s1", titulo: "x", criada_em: "", atualizada_em: new Date().toISOString(), ativa: true, execucoes: 0 } as Sessao;
    const trabalho = { execucao: "x", etapa: "e1", provedor: "mistral", modelo: "", via: "", inicio: "", fase: "pensando", vez: 1 } as const;
    expect(estadoNaLista(s, { trabalhos: {}, pedidos: ["q1"] })).toEqual({ texto: "esperando você", ponto: "espera" });
    expect(estadoNaLista(s, { trabalhos: { e1: trabalho, e2: { ...trabalho, etapa: "e2" } }, pedidos: [] })).toEqual({ texto: "2 etapas trabalhando", ponto: "rodando" });
    expect(estadoNaLista({ ...s, ativa: false, agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" } }, undefined).texto).toMatch(/^pausada · toda segunda/);
    expect(estadoNaLista(s, undefined).texto).toMatch(/^\d\d:\d\d$/);
  });

  it("D117: as marcas são coloridas; as pretas de origem seguem a cor do texto", () => {
    const html = (nome: Parameters<typeof Logo>[0]["nome"]) => renderToStaticMarkup(createElement(Logo, { nome }));
    expect(html("claude_code")).toMatch(/^<img class="logo logo-claude_code" src="[^"]+" alt=""/);
    expect(html("github")).toContain("logo-preto");
    expect(html("auto")).toContain("simbolo");
    expect(html("acp")).toContain("<svg");
  });

  it("D117: os projetos são as pastas das conversas; a busca ignora os acentos", () => {
    const s = (id: string, titulo: string, pasta?: string) => ({ id, titulo, ...(pasta ? { pasta } : {}), criada_em: "", atualizada_em: `2026-12-2${id}T10:00:00Z`, ativa: true, execucoes: 0 }) as Sessao;
    const lista = [s("0", "Relatório semanal", "/home/ana/vendas"), s("1", "Preços", "/home/ana/compras"), s("2", "Estoque", "/home/ana/vendas/"), s("3", "Solta"), { ...s("4", "Site da padaria"), pasta_do_hub: "/home/ana/Documentos/hubagentes/Site da padaria" }];
    expect(projetosDe(lista).map((p) => [p.pasta, p.conversas.map((c) => c.id)])).toEqual([
      ["/home/ana/Documentos/hubagentes/Site da padaria", ["4"]],
      ["/home/ana/vendas", ["2", "0"]],
      ["/home/ana/compras", ["1"]],
    ]);
    expect(buscarConversas(lista, "relatorio").map((c) => c.id)).toEqual(["0"]);
    expect(buscarConversas(lista, "vendas").map((c) => c.id)).toEqual(["2", "0"]);
    expect(buscarConversas(lista, "").map((c) => c.id)).toEqual(["4", "3", "2", "1", "0"]);
  });

  it("D120: o projeto guardado dá o nome, aparece sem conversas e junta a mesma pasta escrita de outro jeito", () => {
    const s = (id: string, pasta: string) => ({ id, titulo: id, pasta, criada_em: "", atualizada_em: `2026-12-1${id}T10:00:00Z`, ativa: true, execucoes: 0 }) as Sessao;
    const g = (pasta: string, em: string, nome?: string): Projeto => ({ pasta, ...(nome ? { nome } : {}), contexto: [], criado_em: em, atualizado_em: em });
    const guardados = [g("/d/loja", "2026-12-10T00:00:00Z", "Loja virtual"), g("/d/Novo", "2026-12-19T00:00:00Z"), g("C:\\Dados\\Vendas", "2026-12-01T00:00:00Z")];
    const projetos = projetosDe([s("1", "/d/loja/"), s("5", "/d/loja"), s("3", "c:/dados/vendas")], guardados);
    expect(projetos.map((p) => [p.nome, p.conversas.map((c) => c.id), p.em])).toEqual([
      ["Novo", [], "2026-12-19T00:00:00Z"],
      ["Loja virtual", ["5", "1"], "2026-12-15T10:00:00Z"],
      ["Vendas", ["3"], "2026-12-13T10:00:00Z"],
    ]);
    expect(projetoDaPasta(projetos, "/d/loja/")?.nome).toBe("Loja virtual");
    expect(nomeDoProjeto(guardados, "/d/loja")).toBe("Loja virtual");
    expect(nomeDoProjeto(guardados, "/d/outra")).toBe("outra");
    expect(ordenarProjetos(projetos, "", "nome").map((p) => p.nome)).toEqual(["Loja virtual", "Novo", "Vendas"]);
    expect(ordenarProjetos(projetos, "lója", "data").map((p) => p.nome)).toEqual(["Loja virtual"]);
  });

  it("D120: o endereço do projeto guarda a pasta, com espaços e barras do Windows", () => {
    for (const pasta of ["/d/Site da padaria", "C:\\Dados\\50% de desconto"]) expect(lerRota(hashDaRota({ tela: "projeto", pasta }))).toEqual({ tela: "projeto", pasta });
    expect(lerRota("#/projetos")).toEqual({ tela: "projetos" });
    // D131: a página de uma ferramenta.
    expect(lerRota(hashDaRota({ tela: "ferramenta", id: "google" }))).toEqual({ tela: "ferramenta", id: "google" });
    expect(lerRota("#/ferramentas")).toEqual({ tela: "ferramentas" });
  });

  it("D120: a data do card e o que faz uma tarefa começar sozinha", () => {
    const agora = new Date(2026, 11, 20, 9);
    expect(dataCurta(new Date(2026, 11, 20, 1).toISOString(), agora)).toBe("hoje");
    expect(dataCurta(new Date(2026, 11, 19, 23).toISOString(), agora)).toBe("ontem");
    expect(dataCurta(new Date(2026, 3, 14).toISOString(), agora)).toBe("14 de abr.");
    expect(dataCurta(new Date(2025, 3, 14).toISOString(), agora)).toContain("2025");
    const s = { id: "a", agendamento: { tipo: "semanal", dias: ["seg"], hora: "08:00" } } as Sessao;
    const gatilho = { id: "g", sessao: "a", gatilho: { tipo: "arquivo", pasta: "/d/loja", padrao: "*.csv" }, ativo: true, criado_em: "" } as Gatilho;
    expect(quandoComeca(s, [gatilho], (x) => x)).toBe("toda segunda às 08:00, ou quando chegar ou mudar um arquivo *.csv em /d/loja");
    expect(quandoComeca(s, [{ ...gatilho, ativo: false }], (x) => x)).toBe("toda segunda às 08:00");
    expect(quandoDoPlano({ quando: "quando chegar", gatilho: gatilho.gatilho })).toBe("Quando chegar ou mudar um arquivo *.csv em /d/loja");
  });

  it("o resumo de Agendado conta o que rodou sozinho", () => {
    const l = (situacao: LinhaDoResumo["situacao"]) => ({ situacao }) as LinhaDoResumo;
    expect(contaDoResumo([l("feita"), l("espera"), l("falhou")])).toEqual(["1 pronta", "2 precisam de você"]);
    expect(contaDoResumo([l("rodando")])).toEqual(["1 rodando agora"]);
  });

  it("D118: a página inicial tem poucas pílulas, sem repetir: o que espera você vem primeiro", () => {
    const agora = new Date(2026, 11, 20, 12, 0);
    const todoDia = (hora: string) => ({ tipo: "semanal", dias: ["dom", "seg", "ter", "qua", "qui", "sex", "sab"], hora });
    const s = (id: string, minutos: number, extra: object = {}) =>
      ({ id, titulo: id, criada_em: "", atualizada_em: new Date(agora.getTime() - minutos * 60_000).toISOString(), ativa: true, execucoes: 0, ...extra }) as Sessao;
    const sessoes = [
      s("a1", 1),
      s("a2", 2),
      s("a3", 3),
      s("a4", 4, { pasta: "/home/ana/loja" }),
      s("a5", 5, { pasta: "/home/ana/loja" }),
      s("espera", 600),
      s("tarde", 700, { agendamento: todoDia("14:00") }),
      s("manha", 700, { agendamento: todoDia("08:00") }),
      s("noite", 700, { agendamento: todoDia("20:00") }),
      s("pausada", 700, { agendamento: todoDia("13:00"), ativa: false }),
    ];
    const pilulas = pilulasDoInicio({ sessoes, aoVivo: { espera: { trabalhos: {}, pedidos: ["q1"] } }, resumo: [], agora });
    expect(pilulas.map((p) => [p.tipo, p.nome])).toEqual([
      ["conversa", "espera"],
      ["conversa", "a1"],
      ["conversa", "a2"],
      ["agendado", "tarde"],
      ["agendado", "noite"],
      ["projeto", "loja"],
    ]);
    expect(pilulas[0]).toMatchObject({ detalhe: "espera você", ponto: "espera" });
    // Uma tarefa que não terminou aparece uma vez só, na frente.
    const falhou = pilulasDoInicio({ sessoes, aoVivo: {}, resumo: [{ sessao: "tarde", situacao: "falhou" } as LinhaDoResumo], agora });
    expect(falhou.filter((p) => p.id === "tarde")).toEqual([expect.objectContaining({ tipo: "agendado", detalhe: "não terminou" })]);
    expect(pilulasDoInicio({ sessoes: [], aoVivo: {}, resumo: [], agora })).toEqual([]);
  });
});

// ───────────── a loja ─────────────

describe("a loja", () => {
  it("as rotas pelo endereço (#/, #/c/<id>, as páginas e o #/conectar de antes)", () => {
    expect(lerRota("")).toEqual({ tela: "nova" });
    expect(lerRota("#/conectar")).toEqual({ tela: "ias" });
    for (const tela of ["conversas", "projetos", "agendado", "ias", "ferramentas"] as const) expect(lerRota(hashDaRota({ tela }))).toEqual({ tela });
    expect(hashDaRota({ tela: "nova" })).toBe("#/");
    expect(lerRota("#/c/a%20b")).toEqual({ tela: "conversa", id: "a b" });
    expect(hashDaRota({ tela: "conversa", id: "a b" })).toBe("#/c/a%20b");
    expect(lerRota(hashDaRota({ tela: "conversa", id: "x/y" }))).toEqual({ tela: "conversa", id: "x/y" });
  });

  it("D117: o resumo conta desde o último dispensar, e nunca mais de 7 dias", () => {
    const agora = Date.parse("2026-12-20T12:00:00.000Z");
    expect(inicioDoResumo(null, agora)).toBe("2026-12-13T12:00:00.000Z");
    expect(inicioDoResumo("2026-12-19T18:40:00.000Z", agora)).toBe("2026-12-19T18:40:00.000Z");
    expect(inicioDoResumo("2026-11-01T00:00:00.000Z", agora)).toBe("2026-12-13T12:00:00.000Z");
  });

  it("juntar eventos: os novos no fim, os trocados no lugar; a resposta completa troca tudo", () => {
    seq = 0;
    const proposto = ev({ tipo: "plano", plano: plano(), via: "mistral" });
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
