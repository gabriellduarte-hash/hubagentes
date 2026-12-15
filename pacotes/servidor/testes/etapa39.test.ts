/**
 * Etapa 39 (2/3): os critérios de pronto que o hub mede sozinho (§5.5). O arquivo existe e abre, o
 * PDF tem as páginas e os gráficos, o registro da etapa bate com a cópia das pastas e os testes
 * passam (o hub roda). O que não passa volta para a IA, na mesma volta dos números.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  comecarRodada,
  type ContextoVida,
  distribuir,
  fluxoDoModelo,
  modeloDaEquipe,
  Planta,
  receberEntrada,
  roteiroSimples,
  type Tarefa,
  vidaNova,
} from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import type { CopiaDaPasta } from "../src/copias";
import {
  arquivosDoRegistro,
  comandoDeTestes,
  conferirArquivo,
  conferirCriterios,
  type EntradaDosCriterios,
  paginasDoPdf,
  type ResultadoDoComando,
} from "../src/criterios";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

/** Um PDF de mentira com N páginas (os objetos que a conferência conta). */
const pdf = (paginas: number) => `%PDF-1.7\n${"<< /Type /Page /Parent 1 0 R >>\n".repeat(paginas)}<< /Type /Pages /Count ${paginas} >>\n%%EOF\n`;
const escrever = (caminho: string, conteudo: string | Uint8Array = "") => {
  mkdirSync(join(caminho, ".."), { recursive: true });
  writeFileSync(caminho, conteudo);
  return caminho;
};
const base = (e: Partial<EntradaDosCriterios>): EntradaDosCriterios => ({ salvos: [], mudancas: [], fotografadas: [], ondeProcurar: [], pastasDeCodigo: [], ...e });
const copia = (pasta: string, arquivos: string[]): CopiaDaPasta => ({
  pasta,
  antes: "a",
  depois: "b",
  mudancas: arquivos.map((arquivo) => ({ arquivo, tipo: "mudou" as const })),
  total: arquivos.length,
  fora: 0,
});

describe("Etapa 39 (2/3): o arquivo existe e abre", () => {
  it("o PDF com páginas abre; sem páginas, vazio, de outro formato ou que não existe, não", () => {
    const p = pastaTemporaria();
    expect(conferirArquivo(escrever(join(p, "ok.pdf"), pdf(3)))).toEqual({ ok: true, paginas: 3 });
    expect(conferirArquivo(escrever(join(p, "sem.pdf"), "%PDF-1.4\n%%EOF"))).toEqual({ ok: false, motivo: "não abre: o PDF não tem páginas" });
    expect(conferirArquivo(escrever(join(p, "texto.pdf"), "olá"))).toEqual({ ok: false, motivo: "não abre: não é um PDF" });
    expect(conferirArquivo(join(p, "nada.pdf"))).toEqual({ ok: false, motivo: "não existe" });
    expect(conferirArquivo(escrever(join(p, "vazio.md")))).toEqual({ ok: false, motivo: "está vazio" });
    expect(conferirArquivo(escrever(join(p, "torto.docx"), "abc"))).toEqual({ ok: false, motivo: "não abre: o arquivo está corrompido" });
    expect(conferirArquivo(escrever(join(p, "certo.xlsx"), new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2])))).toEqual({ ok: true });
    expect(conferirArquivo(escrever(join(p, "quebrado.json"), "{"))).toEqual({ ok: false, motivo: "não abre: o JSON está quebrado" });
    expect(conferirArquivo(escrever(join(p, "g.svg"), '<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toEqual({ ok: true });
    expect(conferirArquivo(escrever(join(p, "falso.svg"), "texto"))).toEqual({ ok: false, motivo: "não abre: não é um SVG" });
    // Código vazio pode ser de propósito (um __init__.py).
    expect(conferirArquivo(escrever(join(p, "__init__.py")))).toEqual({ ok: true });
  });

  it("as páginas pela árvore (/Count) quando os objetos não estão à vista; comprimido sem árvore, não afirma", () => {
    const bytes = (t: string) => new TextEncoder().encode(t);
    expect(paginasDoPdf(bytes("%PDF-1.5\n<< /Type /Pages /Kids [3 0 R] /Count 4 >>"))).toBe(4);
    expect(paginasDoPdf(bytes("%PDF-1.5\n<< /Type /ObjStm /N 10 >> stream..."))).toBeUndefined();
    expect(paginasDoPdf(bytes(pdf(2)))).toBe(2);
  });
});

describe("Etapa 39 (2/3): o registro da etapa conferido com a cópia das pastas", () => {
  it("lê os nomes do campo Arquivos (inteiros, com descrição ou num pedaço da frase); os lidos ficam de fora", () => {
    expect(arquivosDoRegistro("`relatorio final.pdf` (novo), src/calculo.ts: o cálculo; vendas.xlsx (lido) e notas criadas em resumo.md hoje")).toEqual([
      { nome: "relatorio final.pdf", exato: true },
      { nome: "src/calculo.ts", exato: true },
      { nome: "resumo.md", exato: false },
    ]);
    expect(arquivosDoRegistro("nenhum")).toEqual([]);
    expect(arquivosDoRegistro(undefined)).toEqual([]);
  });

  it("o que não mudou e o que não existe voltam; o que mudou, o salvo nos Resultados e os anexos passam", async () => {
    const pasta = pastaTemporaria();
    const resultados = pastaTemporaria();
    escrever(join(pasta, "a.ts"), "export const a = 1;");
    escrever(join(pasta, "b.ts"), "export const b = 2;");
    const relatorio = escrever(join(resultados, "relatorio.pdf"), pdf(1));
    const r = await conferirCriterios(
      base({
        salvos: [{ caminho: relatorio, ferramenta: "salvar_arquivo" }],
        registro: { arquivos: "a.ts, b.ts, lib/c.ts, solto.ts, Resultados/relatorio.pdf, vendas.csv, d.ts mudou junto" },
        mudancas: [copia(pasta, ["b.ts"])],
        fotografadas: [pasta],
        ondeProcurar: [pasta, resultados],
        ignorar: ["/anexos/vendas.csv"],
      }),
    );
    // "solto.ts" pode estar numa subpasta: sem caminho, o hub não afirma que não existe.
    expect(r.problemas.map((p) => p.texto)).toEqual(["a.ts está no registro como criado ou mudado, mas não mudou nesta parte", "lib/c.ts está no registro, mas não existe"]);
    expect(r.problemas[0]!.detalhe).toContain("a cópia das pastas mostra que ele não mudou");
    expect(r.conferidos).toEqual(["relatorio.pdf abre: 1 página"]);
  });

  it("o registro cita um arquivo, mas a parte não criou nem mudou nenhum (com as pastas fotografadas)", async () => {
    const pasta = pastaTemporaria();
    const r = await conferirCriterios(base({ registro: { arquivos: "relatorio.pdf" }, mudancas: [copia(pasta, [])], fotografadas: [pasta], ondeProcurar: [pasta] }));
    expect(r.problemas.map((p) => p.texto)).toEqual(["relatorio.pdf está no registro, mas a parte não criou nem mudou nenhum arquivo"]);
    // Sem foto (sem Git), o hub não sabe: não afirma.
    expect((await conferirCriterios(base({ registro: { arquivos: "relatorio.pdf" }, ondeProcurar: [pasta] }))).problemas).toEqual([]);
  });

  it("sem a lista inteira de mudanças (mais que as da tela), o hub não afirma que não mudou", async () => {
    const pasta = pastaTemporaria();
    escrever(join(pasta, "a.ts"), "1");
    const muitas = { ...copia(pasta, ["b.ts"]), total: 80 };
    const r = await conferirCriterios(base({ registro: { arquivos: "a.ts" }, mudancas: [muitas], fotografadas: [pasta], ondeProcurar: [pasta] }));
    expect(r.problemas).toEqual([]);
  });
});

describe("Etapa 39 (2/3): o PDF tem as páginas e os gráficos", () => {
  it("o gráfico citado que não existe, a apresentação com menos páginas que slides e o PDF sem gráfico quando a parte pede", async () => {
    const p = pastaTemporaria();
    const um = escrever(join(p, "r1.pdf"), pdf(1));
    const dois = escrever(join(p, "r2.pdf"), pdf(1));
    const r = await conferirCriterios(
      base({
        salvos: [
          { caminho: um, ferramenta: "salvar_arquivo", pdf: { graficos: 0, faltando: ["Vendas"] } },
          { caminho: dois, ferramenta: "salvar_arquivo", pdf: { graficos: 2, faltando: [], slides: 3 } },
        ],
      }),
    );
    expect(r.problemas.map((x) => x.texto)).toEqual([
      "r1.pdf: 1 gráfico citado no texto não existe (Vendas)",
      "r2.pdf: a apresentação tem 3 slides, mas o PDF saiu com 1 página",
    ]);
    expect(r.problemas[0]!.detalhe).toContain("fazer_grafico");

    const tres = escrever(join(p, "r3.pdf"), pdf(2));
    const semGrafico = await conferirCriterios(base({ salvos: [{ caminho: tres, ferramenta: "salvar_arquivo", pdf: { graficos: 0, faltando: [] } }], pedeGrafico: true }));
    expect(semGrafico.problemas.map((x) => x.texto)).toEqual(["r3.pdf não tem gráfico, e a parte pede"]);
    const comGrafico = await conferirCriterios(base({ salvos: [{ caminho: tres, ferramenta: "salvar_arquivo", pdf: { graficos: 1, faltando: [] } }], pedeGrafico: true }));
    expect(comGrafico).toMatchObject({ problemas: [], conferidos: ["r3.pdf abre: 2 páginas, 1 gráfico"] });
  });

  it("os documentos que a IA gravou sozinha (pela cópia das pastas) também são conferidos", async () => {
    const pasta = pastaTemporaria();
    escrever(join(pasta, "proposta.docx"), "não é zip");
    escrever(join(pasta, "apagado.pdf"), "x");
    const r = await conferirCriterios(base({ mudancas: [{ ...copia(pasta, ["proposta.docx"]), mudancas: [{ arquivo: "proposta.docx", tipo: "criado" }, { arquivo: "apagado.pdf", tipo: "apagado" }], total: 2 }], fotografadas: [pasta] }));
    expect(r.problemas.map((x) => x.texto)).toEqual(["proposta.docx não abre: o arquivo está corrompido"]);
  });
});

describe("Etapa 39 (2/3): os testes passam (o hub roda)", () => {
  it("acha o comando dos testes de cada tipo de projeto", () => {
    const p = pastaTemporaria();
    const projeto = (nome: string, arquivos: Record<string, string>) => {
      for (const [n, c] of Object.entries(arquivos)) escrever(join(p, nome, n), c);
      return join(p, nome);
    };
    expect(comandoDeTestes(projeto("node", { "package.json": JSON.stringify({ scripts: { test: "vitest run" } }) }))).toBe("npm test");
    expect(comandoDeTestes(projeto("pnpm", { "package.json": JSON.stringify({ scripts: { test: "vitest run" } }), "pnpm-lock.yaml": "" }))).toBe("pnpm test");
    expect(comandoDeTestes(projeto("padrao", { "package.json": JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) }))).toBeUndefined();
    expect(comandoDeTestes(projeto("py", { "tests/test_conta.py": "def test_a(): pass" }))).toMatch(/^python3? -m pytest -q$/);
    expect(comandoDeTestes(projeto("rust", { "Cargo.toml": "[package]" }))).toBe("cargo test");
    expect(comandoDeTestes(projeto("go", { "go.mod": "module x" }))).toBe("go test ./...");
    expect(comandoDeTestes(projeto("make", { Makefile: "build:\n\tcc x.c\ntest:\n\t./t.sh\n" }))).toBe("make test");
    expect(comandoDeTestes(projeto("nada", { "LEIAME.md": "oi" }))).toBeUndefined();
  });

  it("roda na pasta de código em que a parte mexeu; falha volta com a saída, passa fica conferido, o resto vira aviso", async () => {
    const codigo = pastaTemporaria();
    escrever(join(codigo, "app", "package.json"), JSON.stringify({ scripts: { test: "vitest run" } }));
    escrever(join(codigo, "app", "src", "conta.ts"), "export const soma = (a: number, b: number) => a - b;");
    escrever(join(codigo, "app", "LEIAME.md"), "oi");
    const chamadas: string[] = [];
    const comResultado = (feito: ResultadoDoComando) => async (pasta: string, comando: string) => (chamadas.push(`${comando} @ ${pasta}`), feito);
    const comandos: string[] = [];
    const entrada = (testar: EntradaDosCriterios["testar"], arquivos = ["app/src/conta.ts"]) =>
      base({
        mudancas: [copia(codigo, arquivos)],
        fotografadas: [codigo],
        pastasDeCodigo: [codigo],
        registro: { testes: "todos os testes passaram" },
        testar,
        aoTestar: (c) => comandos.push(c),
      });

    const falhou = await conferirCriterios(entrada(comResultado({ codigo: 1, saida: "\x1b[31mFAIL\x1b[0m conta.test.ts: expected 5, got -1", estourou: false })));
    expect(chamadas).toEqual([`npm test @ ${join(codigo, "app")}`]);
    expect(comandos).toEqual(["npm test"]);
    expect(falhou.problemas.map((p) => p.texto)).toEqual(['os testes não passam (npm test em app; o registro diz "todos os testes passaram")']);
    expect(falhou.problemas[0]!.detalhe).toContain("FAIL conta.test.ts: expected 5, got -1");
    expect(falhou.testesFalhando).toEqual([join(codigo, "app")]);

    expect(await conferirCriterios(entrada(comResultado({ codigo: 0, saida: "ok", estourou: false })))).toMatchObject({ problemas: [], conferidos: ["testes passaram (npm test em app)"] });
    expect(await conferirCriterios(entrada(comResultado({ codigo: null, saida: "", estourou: true })))).toMatchObject({
      problemas: [],
      avisos: ["Os testes (npm test em app) passaram do tempo, e o hub não conseguiu conferir."],
    });
    expect((await conferirCriterios(entrada(comResultado({ codigo: 127, saida: "npm: not found", estourou: false })))).avisos).toEqual([
      "O hub não conseguiu rodar os testes: npm não está instalado neste computador.",
    ]);

    // Sem rodar: o terminal bloqueado na tarefa, só texto mudado, ou uma pasta que não é de código.
    chamadas.length = 0;
    await conferirCriterios(entrada(undefined));
    await conferirCriterios(entrada(comResultado({ codigo: 0, saida: "", estourou: false }), ["app/LEIAME.md"]));
    await conferirCriterios({ ...entrada(comResultado({ codigo: 0, saida: "", estourou: false })), pastasDeCodigo: [] });
    expect(chamadas).toEqual([]);
    // Os testes que falharam na volta anterior rodam de novo, mesmo sem mudança.
    await conferirCriterios({ ...entrada(comResultado({ codigo: 0, saida: "", estourou: false }), []), retestar: [join(codigo, "app")] });
    expect(chamadas).toEqual([`npm test @ ${join(codigo, "app")}`]);
  });
});

/**
 * Um modelo de mentira (pela API de chat, a do Ollama): na primeira tentativa segue `primeira`; na
 * volta da conferência (o pedido cita a conferência do hub), segue `volta`.
 */
function modeloDeMentira(
  primeira: { nome: string; argumentos: Record<string, unknown> }[],
  volta: { nome: string; argumentos: Record<string, unknown> }[],
  final: string,
) {
  const pedidos: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const endereco = String(url);
    if (endereco.endsWith("/models")) return Response.json({ data: [{ id: "qwen3:4b" }] });
    const corpo = JSON.parse(String(init?.body)) as { messages: { role: string; content: string | null }[]; tools?: unknown[] };
    if (!corpo.tools) return Response.json({ model: "qwen3:4b", choices: [{ message: { content: "pronto" } }] });
    const texto = corpo.messages.map((m) => m.content ?? "").join("\n");
    const naVolta = texto.includes("Conferência do hub nos critérios de pronto");
    if (!corpo.messages.some((m) => m.role === "tool")) pedidos.push(texto);
    const feitos = corpo.messages.filter((m) => m.role === "tool").length;
    const passo = (naVolta ? volta : primeira)[feitos];
    if (passo) {
      return Response.json({
        model: "qwen3:4b",
        choices: [{ message: { content: null, tool_calls: [{ id: `c${feitos}`, type: "function", function: { name: passo.nome, arguments: JSON.stringify(passo.argumentos) } }] } }],
      });
    }
    return Response.json({ model: "qwen3:4b", choices: [{ message: { content: final } }] });
  }) as typeof fetch;
  return { buscar, pedidos };
}

const tarefaCom = (id: string, receita: string, instrucoes: string): Tarefa => ({
  id,
  nome: `Tarefa ${id}`,
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: new Date().toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "parte", tipo: "parte", receita, titulo: "Fazer", instrucoes },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "parte" },
      { de: "parte", para: "resultado" },
    ],
  },
});

async function rodarAteParar(ia: ReturnType<typeof criarIa>) {
  for (let i = 0; i < 8; i++) {
    const promessas = ia.rodar();
    if (!promessas.length) break;
    await Promise.all(promessas);
  }
}

function comecar(armazem: ReturnType<typeof armazemDeTeste>, tarefa: Tarefa, pedido: string) {
  armazem.aplicar([{ secao: "tarefas", base: armazem.retrato().revisoes.tarefas ?? 0, valor: [tarefa] }]);
  let n = 0;
  armazem.transacao((r) => {
    const t = r.espaco.tarefas[0]!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: t, caderno: r.espaco.caderno };
    return { vidas: { [t.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, pedido) }, resultado: undefined };
  });
}

describe("Etapa 39 (2/3), pela IA: a conferência devolve e a IA corrige", () => {
  it("o PDF que cita um gráfico que não existe volta; refeito sem ele, a entrega segue com o que foi conferido", async () => {
    const casa = pastaTemporaria();
    const permissoes = criarPermissoes(join(casa, ".hubagentes"), casa);
    const pastaSaidas = pastaTemporaria();
    const tarefa = tarefaCom("pdf", "analista-dados", "Monte o relatório em PDF nos Resultados.");
    const salvar = (conteudo: string) => ({ nome: "salvar_arquivo", argumentos: { caminho: "Resultados/relatorio.pdf", conteudo } });
    const { buscar, pedidos } = modeloDeMentira(
      [salvar("# Relatório\n\nAs vendas.\n\n![Vendas](Resultados/graficos/vendas.svg)")],
      [salvar("# Relatório\n\nAs vendas.")],
      "Relatório salvo em Resultados/relatorio.pdf.",
    );
    const armazem = armazemDeTeste();
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes,
      pastaSaidas,
      buscar,
      gerarPdf: async () => new TextEncoder().encode(pdf(1)),
      esperas: [0, 0],
    });
    try {
      await ia.conectar("ollama", "");
      comecar(armazem, tarefa, "Faça o relatório.");
      await rodarAteParar(ia);
      const vida = armazem.retrato().vidas[tarefa.id]!;
      const ajuste = vida.eventos.find((e) => e.tipo === "ajuste");
      expect(ajuste?.texto).toBe("Conferência: relatorio.pdf: 1 gráfico citado no texto não existe (Vendas). Devolvi para a IA corrigir (volta 1 de 2).");
      // O cartão do salvar_arquivo guarda o que o PDF levou.
      expect(vida.eventos.find((e) => e.tipo === "ferramenta")?.dados?.pdf).toEqual({ graficos: 0, faltando: ["Vendas"] });
      // A IA recebeu o que corrigir.
      expect(pedidos.at(-1)).toContain("Faça cada gráfico com fazer_grafico");
      expect(vida.rodadas.at(-1)?.estado).toBe("concluida");
      expect(vida.eventos.findLast((e) => e.tipo === "entrega")?.dados).toMatchObject({ tentativa: 2, conferido: ["relatorio (2).pdf abre: 1 página"] });
    } finally {
      ia.parar();
    }
  });

  it("o código cujos testes falham volta com a saída; corrigido, o hub roda de novo e a entrega segue", async () => {
    const casa = pastaTemporaria();
    const projeto = join(casa, "projeto");
    escrever(join(projeto, "package.json"), JSON.stringify({ scripts: { test: "vitest run" } }));
    escrever(join(projeto, "src", "conta.ts"), "export const soma = (a: number, b: number) => a - b;\n");
    const permissoes = criarPermissoes(join(casa, ".hubagentes"), casa);
    permissoes.autorizar(projeto, true, true);
    const tarefa = tarefaCom("codigo", "desenvolvedor", "Corrija a função soma em src/conta.ts.");
    const editar = (procurar: string, trocar: string) => ({ nome: "editar_codigo", argumentos: { caminho: join(projeto, "src", "conta.ts"), procurar, trocar } });
    const { buscar, pedidos } = modeloDeMentira([editar("a - b", "a * b")], [editar("a * b", "a + b")], "Corrigi a soma.\n\n## Registro da etapa\n- Testes: todos passaram");
    const testes: string[] = [];
    const armazem = armazemDeTeste();
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes,
      pastaSaidas: pastaTemporaria(),
      buscar,
      esperas: [0, 0],
      testar: async (pasta, comando) => {
        testes.push(`${comando} @ ${pasta}`);
        return testes.length === 1 ? { codigo: 1, saida: "FAIL soma(2, 3): expected 5, got 6", estourou: false } : { codigo: 0, saida: "1 passed", estourou: false };
      },
    });
    try {
      await ia.conectar("ollama", "");
      comecar(armazem, tarefa, "A soma está errada.");
      await rodarAteParar(ia);
      const vida = armazem.retrato().vidas[tarefa.id]!;
      expect(testes).toEqual([`npm test @ ${projeto}`, `npm test @ ${projeto}`]);
      const ajuste = vida.eventos.find((e) => e.tipo === "ajuste");
      expect(ajuste?.texto).toBe('Conferência: os testes não passam (npm test em projeto; o registro diz "todos passaram"). Devolvi para a IA corrigir (volta 1 de 2).');
      expect(ajuste?.dados?.conferencia).toMatchObject({ testes: [projeto] });
      expect(pedidos.at(-1)).toContain("FAIL soma(2, 3): expected 5, got 6");
      expect(vida.rodadas.at(-1)?.estado).toBe("concluida");
      expect(vida.eventos.findLast((e) => e.tipo === "entrega")?.dados).toMatchObject({ tentativa: 2, conferido: ["testes passaram (npm test em projeto)"] });
    } finally {
      ia.parar();
    }
  });
});

describe("Etapa 39 (3/3), pela IA: a revisão de um texto importante vai com outra IA", () => {
  /** Duas IAs de mentira (Groq e Mistral); cada uma diz quem fez. */
  function duasIas() {
    const hosts: string[] = [];
    const modelos: Record<string, string> = { "api.groq.com": "openai/gpt-oss-120b", "api.mistral.ai": "mistral-small-latest" };
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = new URL(String(url));
      const modelo = modelos[u.host] ?? "m";
      if (u.pathname.endsWith("/models")) return Response.json({ data: [{ id: modelo }] });
      const corpo = JSON.parse(String(init?.body)) as { model: string; tools?: { function: { name: string } }[] };
      // O teste da conexão (a ferramenta "verificar") não conta.
      if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) return Response.json({ model: corpo.model, choices: [{ message: { content: "pronto" } }] });
      hosts.push(u.host);
      return Response.json({ model: corpo.model, choices: [{ message: { content: `Feito com ${u.host}.` } }] });
    }) as typeof fetch;
    return { buscar, hosts };
  }

  async function rodarProposta(conectar: string[]) {
    const pedido = "Escreva uma proposta comercial para a Acme";
    const roteiro = distribuir(roteiroSimples(pedido, [], new Date()), { catalogo, escolhido: "assistente-geral", pedido });
    const modelo = modeloDaEquipe(roteiro, pedido);
    const fluxo = Planta.parse({ versao: 2, nome: modelo.nome, caderno: { empresa: "Papelaria" }, fluxo: fluxoDoModelo(modelo) }).fluxo;
    const tarefa: Tarefa = { id: "proposta", nome: "Proposta", descricao: "", agendamento: { tipo: "manual" }, fuso: "America/Sao_Paulo", ativa: true, criada_em: new Date().toISOString(), fluxo };
    const armazem = armazemDeTeste();
    armazem.aplicar([{ secao: "tarefas", base: armazem.retrato().revisoes.tarefas ?? 0, valor: [tarefa] }]);
    const { buscar, hosts } = duasIas();
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
    try {
      for (const p of conectar) await ia.conectar(p as "groq", `chave-${p}`);
      // A política de sempre: a revisão independente desligada (quem pôs a outra IA foi o plano).
      expect(armazem.retrato().espaco.caderno.politica?.revisao_independente ?? false).toBe(false);
      let n = 0;
      armazem.transacao((r) => {
        const t = r.espaco.tarefas[0]!;
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: t, caderno: r.espaco.caderno };
        return { vidas: { [t.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, pedido, [], roteiro) }, resultado: undefined };
      });
      await rodarAteParar(ia);
      return { vida: armazem.retrato().vidas[tarefa.id]!, hosts, roteiro };
    } finally {
      ia.parar();
    }
  }

  it("a proposta é escrita pela IA principal e revisada por outra conectada", async () => {
    const { vida, hosts, roteiro } = await rodarProposta(["groq", "mistral"]);
    expect(roteiro.etapas.map((e) => [e.tipo, e.outra_ia])).toEqual([
      ["fazer", undefined],
      ["revisar", true],
    ]);
    expect(hosts).toEqual(["api.groq.com", "api.mistral.ai"]);
    expect(vida.rodadas.at(-1)?.estado).toBe("concluida");
    expect(vida.eventos.find((e) => e.dados?.passagem && e.no_id === "r2")?.texto).toMatch(/^Revisão por outra IA: Groq fez o trabalho; a revisão vai com Mistral/);
  });

  it("com uma IA só, ela mesma revisa, e a conversa diz", async () => {
    const { vida, hosts } = await rodarProposta(["groq"]);
    expect(hosts).toEqual(["api.groq.com", "api.groq.com"]);
    expect(vida.rodadas.at(-1)?.estado).toBe("concluida");
    expect(vida.eventos.some((e) => /^Revisão por outra IA: só Groq está conectada, então ela mesma revisa/.test(e.texto))).toBe(true);
  });
});
