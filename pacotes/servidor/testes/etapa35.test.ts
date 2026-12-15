import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { type ContextoCaixa, executarFerramenta, idDoDrive } from "../src/caixa";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

/** A planilha de vendas do exemplo (§3): uma linha por venda, com valores em reais. */
const VENDAS = [
  ["2026-11-30", "S1", "Cadernos", "1.250,50"],
  ["2026-12-01", "S1", "Canetas", "320,00"],
  ["2026-12-02", "S1", "Papel A4", "780,25"],
  ["2026-12-07", "S2", "Cadernos", "1.410,00"],
  ["2026-12-08", "S2", "Papel A4", "905,75"],
  ["2026-12-09", "S2", "Canetas", "410,40"],
  ["2026-12-14", "S3", "Cadernos", "1.633,10"],
  ["2026-12-15", "S3", "Mochilas", "2.100,00"],
];
const CSV = ["data;semana;categoria;valor", ...VENDAS.map((l) => `${l[0]};${l[1]};${l[2]};"R$ ${l[3]}"`)].join("\n");
/** As somas, feitas aqui sem o hub (para conferir o que ele calculou). */
const reais = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));
const somaPor = (coluna: number) => {
  const somas = new Map<string, number>();
  for (const l of VENDAS) somas.set(l[coluna]!, Math.round(((somas.get(l[coluna]!) ?? 0) + reais(l[3]!)) * 100) / 100);
  return somas;
};
/** Etapa 39: o PDF de mentira tem uma página por slide (a conferência do hub conta as páginas). */
const pdfDeMentira = (html: string) =>
  new TextEncoder().encode(`%PDF-1.7\n${"<< /Type /Page >>\n".repeat(Math.max(1, html.split('<section class="slide">').length - 1))}%%EOF\n`);
const br = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: Math.abs(n) >= 100 || Number.isInteger(n) ? 0 : 2 }).format(n);

function contexto(extra: Partial<ContextoCaixa> = {}) {
  const casa = pastaTemporaria();
  const trabalho = join(casa, "Trabalho");
  mkdirSync(trabalho);
  writeFileSync(join(trabalho, "vendas.csv"), CSV);
  const permissoes = criarPermissoes(join(casa, ".hubagentes"), casa);
  permissoes.autorizar(trabalho, true);
  const resultados = join(pastaTemporaria(), "Vendas da semana");
  const impressos: string[] = [];
  const perguntas: string[] = [];
  const ctx: ContextoCaixa = {
    permissoes,
    resultados: { pasta: resultados },
    gerarPdf: async (html) => {
      impressos.push(html);
      return new TextEncoder().encode("%PDF-de-mentira");
    },
    perguntar: async (p) => {
      perguntas.push(`${p.ferramenta}: ${p.motivo}`);
      return false;
    },
    ...extra,
  };
  return { ctx, casa, trabalho, resultados, impressos, perguntas };
}

describe("Etapa 35: as ferramentas de escritório do hub", () => {
  it("fazer_grafico: a consulta na planilha vira o gráfico nos Resultados, com a linha para o PDF e os números", async () => {
    const { ctx, resultados, perguntas } = contexto();
    const feito = await executarFerramenta(
      "fazer_grafico",
      { tipo: "barras", titulo: "Vendas por semana (R$)", caminho: "vendas.csv", sql: "SELECT semana, SUM(valor) AS vendas FROM dados GROUP BY semana ORDER BY semana" },
      ctx,
    );
    const somas = somaPor(1);
    // O arquivo fica em Resultados/graficos, com a data e um nome sem espaço.
    expect(feito.arquivo).toMatch(/graficos[\\/]\d{4}-\d{2}-\d{2}-vendas-por-semana-r\.svg$/);
    expect(feito.arquivo!.startsWith(resultados)).toBe(true);
    const svg = readFileSync(feito.arquivo!, "utf8");
    expect(svg).toMatch(/^<svg /);
    // Os números do gráfico são as somas da planilha (a descrição do SVG e a tabela para a IA).
    for (const [semana, total] of somas) {
      expect(svg).toContain(`${semana} = ${br(total)}`);
      expect(feito.paraModelo).toContain(`| ${semana} | ${br(total)} |`);
    }
    expect(feito.paraModelo).toMatch(/!\[Vendas por semana \(R\$\)\]\(Resultados\/graficos\/\d{4}-\d{2}-\d{2}-vendas-por-semana-r\.svg\)/);
    expect(feito.resumo).toBe('Fez o gráfico "Vendas por semana (R$)" (barras, 3 itens de vendas.csv)');
    expect(perguntas).toEqual([]);
    // O mesmo título no mesmo dia: outro arquivo, sem apagar o primeiro.
    const outro = await executarFerramenta("fazer_grafico", { tipo: "pizza", titulo: "Vendas por semana (R$)", tabela: "| semana | vendas |\n|---|---|\n| S1 | 10 |\n| S2 | 20 |" }, ctx);
    expect(outro.arquivo).toMatch(/-vendas-por-semana-r-2\.svg$/);
    expect(existsSync(feito.arquivo!)).toBe(true);
  });

  it("sem sql, mostra as colunas; uma tabela pronta também serve; fora de uma tarefa, não há onde guardar", async () => {
    const { ctx } = contexto();
    await expect(executarFerramenta("fazer_grafico", { tipo: "linhas", titulo: "x", caminho: "vendas.csv" }, ctx)).rejects.toThrow(/Falta a consulta[\s\S]*semana \(texto\)[\s\S]*valor \(número\)/);
    await expect(executarFerramenta("fazer_grafico", { tipo: "linhas", titulo: "x" }, ctx)).rejects.toThrow(/caminho da planilha/);
    await expect(executarFerramenta("fazer_grafico", { tipo: "barras", titulo: "x", caminho: "vendas.csv", sql: "DELETE FROM dados" }, ctx)).rejects.toThrow(/Só dá para consultar/);
    await expect(
      executarFerramenta("fazer_grafico", { tipo: "barras", titulo: "x", caminho: "vendas.csv", sql: "SELECT semana, categoria FROM dados" }, ctx),
    ).rejects.toThrow(/Nenhuma coluna de números/);
    const { resultados: _r, ...semResultados } = ctx;
    await expect(executarFerramenta("fazer_grafico", { tipo: "barras", titulo: "x", tabela: "| a | b |\n|---|---|\n| x | 1 |" }, semResultados)).rejects.toThrow(/Resultados de uma tarefa/);
  });

  it("salvar_arquivo nos Resultados: sem perguntar, sem sobrescrever e sem sair da pasta", async () => {
    const { ctx, resultados, perguntas } = contexto();
    const primeiro = await executarFerramenta("salvar_arquivo", { caminho: "Resultados/Reports semanais/report.md", conteudo: "# Semana 1" }, ctx);
    expect(primeiro.caminho).toBe(join(resultados, "Reports semanais", "report.md"));
    expect(primeiro.paraModelo).toBe("Salvo: Resultados/Reports semanais/report.md (10 B).");
    const segundo = await executarFerramenta("salvar_arquivo", { caminho: "Resultados/Reports semanais/report.md", conteudo: "# Semana 2" }, ctx);
    expect(segundo.caminho).toBe(join(resultados, "Reports semanais", "report (2).md"));
    expect(readFileSync(primeiro.caminho, "utf8")).toBe("# Semana 1");
    // O caminho completo de algo nos Resultados também vale.
    const completo = await executarFerramenta("salvar_arquivo", { caminho: join(resultados, "notas.txt"), conteudo: "oi" }, ctx);
    expect(completo.caminho).toBe(join(resultados, "notas.txt"));
    await expect(executarFerramenta("salvar_arquivo", { caminho: "Resultados/../../fora.md", conteudo: "x" }, ctx)).rejects.toThrow(/sai da pasta Resultados/);
    expect(perguntas).toEqual([]);
  });

  it("o PDF de apresentação leva os gráficos dos Resultados (e só eles), um slide por título", async () => {
    const { ctx, trabalho, impressos } = contexto();
    const grafico = await executarFerramenta("fazer_grafico", { tipo: "pizza", titulo: "Por categoria", caminho: "vendas.csv", sql: "SELECT categoria, SUM(valor) FROM dados GROUP BY categoria" }, ctx);
    const linha = /!\[[^\]]*\]\([^)]+\)/.exec(grafico.paraModelo)![0];
    // Um SVG de fora dos Resultados (numa pasta liberada) não entra: fica o nome.
    writeFileSync(join(trabalho, "outro.svg"), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const conteudo = `# Report da semana\nVendas de dezembro\n\n## Por categoria\n${linha}\n\n## De fora\n![Outro](${join(trabalho, "outro.svg")})`;
    const feito = await executarFerramenta("salvar_arquivo", { caminho: "Resultados/Reports/report.pdf", conteudo, formato: "apresentacao" }, ctx);
    expect(readFileSync(feito.caminho, "utf8")).toBe("%PDF-de-mentira");
    const html = impressos[0]!;
    expect(html).toContain("size: A4 landscape");
    expect(html.match(/<section class="slide">/g)).toHaveLength(3);
    expect(html).toContain('<figure class="grafico"><svg ');
    expect(html).toContain(`Cadernos = ${br(somaPor(2).get("Cadernos")!)}`);
    expect(html).not.toContain("<script>");
    expect(html).toContain("<em>Outro</em>");
    // O documento (o padrão) continua A4 em pé.
    await executarFerramenta("salvar_arquivo", { caminho: "Resultados/Reports/doc.pdf", conteudo }, ctx);
    expect(impressos[1]).toContain("size: A4;");
    expect(impressos[1]).not.toContain('class="slide"');
  });

  it("a planilha do Google Drive, pelo link: lida de novo a cada uso; sem o Google conectado, diz como resolver", async () => {
    expect(idDoDrive("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp_qrs-tu/edit#gid=0")).toBe("1AbCdEfGhIjKlMnOp_qrs-tu");
    expect(idDoDrive("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view")).toBe("1AbCdEfGhIjKlMnOp");
    expect(idDoDrive("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp")).toBe("1AbCdEfGhIjKlMnOp");
    expect(idDoDrive("drive:1AbCdEfGhIjKlMnOp")).toBe("1AbCdEfGhIjKlMnOp");
    expect(idDoDrive("vendas.xlsx")).toBeUndefined();
    let leituras = 0;
    let csv = CSV.replace(/;/g, ",").replace(/"R\$ ([\d.]+),(\d+)"/g, (_t, int: string, dec: string) => `${int.replace(/\./g, "")}.${dec}`);
    const { ctx } = contexto({
      drive: {
        ler: async (id) => {
          leituras++;
          expect(id).toBe("1AbCdEfGhIjKlMnOp_qrs-tu");
          // Às vezes o Drive devolve um JSON com o texto num campo.
          return leituras === 1 ? csv : JSON.stringify({ title: "Vendas", content: csv });
        },
      },
    });
    const link = "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp_qrs-tu/edit";
    const sql = "SELECT COUNT(*) AS vendas, ROUND(SUM(valor), 2) AS total FROM dados";
    const antes = await executarFerramenta("consultar_dados", { caminho: link, sql }, ctx);
    expect(antes.paraModelo).toContain(`| 8 | ${[...somaPor(1).values()].reduce((a, b) => a + b, 0).toFixed(2).replace(/\.?0+$/, "")} |`);
    expect(antes.resumo).toMatch(/^Consultou o arquivo do Drive: SELECT COUNT/);
    // Na semana seguinte, a planilha cresceu: o hub lê de novo.
    csv += "\n2026-12-16,S3,Canetas,99.9";
    const depois = await executarFerramenta("consultar_dados", { caminho: link, sql: "SELECT COUNT(*) AS vendas FROM dados" }, ctx);
    expect(depois.paraModelo).toContain("| 9 |");
    expect(leituras).toBe(2);
    const { ctx: semGoogle } = contexto();
    await expect(executarFerramenta("consultar_dados", { caminho: link }, semGoogle)).rejects.toThrow(/conecte o Google em Conexões/);
  });
});

/** Um modelo de mentira (pela API de chat, a mesma do Ollama) que segue um roteiro e depois entrega. */
function modeloComRoteiro(
  modelo: string,
  roteiro: ((resultados: string[]) => { nome: string; argumentos: Record<string, unknown> })[],
  final: (resultados: string[]) => string,
) {
  const pedidos: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const endereco = String(url);
    pedidos.push(endereco);
    if (endereco.endsWith("/models")) return Response.json({ data: [{ id: modelo }] });
    const corpo = JSON.parse(String(init?.body)) as { messages: { role: string; content: string | null }[]; tools?: unknown[] };
    if (!corpo.tools) return Response.json({ model: modelo, choices: [{ message: { content: "pronto" } }] });
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    const passo = roteiro[resultados.length]?.(resultados);
    if (passo) {
      return Response.json({
        model: modelo,
        choices: [
          {
            message: {
              content: null,
              tool_calls: [{ id: `c${resultados.length}`, type: "function", function: { name: passo.nome, arguments: JSON.stringify(passo.argumentos) } }],
            },
          },
        ],
      });
    }
    return Response.json({ model: modelo, choices: [{ message: { content: final(resultados) } }] });
  }) as typeof fetch;
  return { buscar, pedidos };
}

const REPORT: Tarefa = {
  id: "report",
  nome: "Report semanal de vendas",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: new Date().toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      {
        id: "report",
        tipo: "parte",
        receita: "analista-dados",
        titulo: "Montar o report",
        instrucoes: "Some as vendas por semana e por categoria, faça os gráficos e monte a apresentação em PDF nos Resultados.",
      },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "report" },
      { de: "report", para: "resultado" },
    ],
  },
};

describe("Etapa 35, pronto quando", () => {
  it("uma IA local (o Ollama, pela API de chat) monta o PDF do exemplo com os números conferidos", async () => {
    const casa = pastaTemporaria();
    const trabalho = join(casa, "Vendas");
    mkdirSync(trabalho);
    writeFileSync(join(trabalho, "vendas.csv"), CSV);
    const permissoes = criarPermissoes(join(casa, ".hubagentes"), casa);
    permissoes.autorizar(trabalho, false);
    const pastaSaidas = pastaTemporaria();
    const impressos: string[] = [];
    const imagem = (r: string) => /!\[[^\]]*\]\([^)]+\)/.exec(r)?.[0] ?? "";
    const { buscar, pedidos } = modeloComRoteiro(
      "qwen3:4b",
      [
        () => ({ nome: "consultar_dados", argumentos: { caminho: "vendas.csv" } }),
        () => ({
          nome: "fazer_grafico",
          argumentos: { tipo: "barras", titulo: "Vendas por semana (R$)", caminho: "vendas.csv", sql: "SELECT semana, SUM(valor) AS vendas FROM dados GROUP BY semana ORDER BY semana" },
        }),
        () => ({ nome: "fazer_grafico", argumentos: { tipo: "pizza", titulo: "Vendas por categoria", caminho: "vendas.csv", sql: "SELECT categoria, SUM(valor) FROM dados GROUP BY categoria ORDER BY 2 DESC" } }),
        (r) => ({
          nome: "salvar_arquivo",
          argumentos: {
            caminho: "Resultados/Reports semanais/report.pdf",
            formato: "apresentacao",
            // A IA escreve com os números que o hub devolveu (a tabela do gráfico).
            conteudo: [
              "# Report semanal de vendas",
              "## Vendas por semana",
              imagem(r[1]!),
              `- A semana S3 vendeu R$ ${/\| S3 \| ([\d.,]+) \|/.exec(r[1]!)?.[1]}.`,
              "## Por categoria",
              imagem(r[2]!),
            ].join("\n\n"),
          },
        }),
      ],
      (r) => `Report pronto: ${/Resultados\/[^\s)]+\.pdf/.exec(r[3]!)?.[0] ?? r[3]}`,
    );
    const armazem = armazemDeTeste();
    const r0 = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r0.revisoes.tarefas ?? 0, valor: [REPORT] }]);
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes,
      pastaSaidas,
      buscar,
      gerarPdf: async (html) => {
        impressos.push(html);
        return pdfDeMentira(html);
      },
      esperas: [0, 0],
    });
    try {
      await ia.conectar("ollama", "");
      let n = 0;
      armazem.transacao((r) => {
        const tarefa = r.espaco.tarefas[0]!;
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno };
        return { vidas: { [REPORT.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Faça o report semanal de vendas com a planilha vendas.csv.") }, resultado: undefined };
      });
      for (let i = 0; i < 6; i++) {
        const promessas = ia.rodar();
        if (!promessas.length) break;
        await Promise.all(promessas);
      }
      // Quem fez foi o Ollama (a API de chat em localhost, com o fetch de mentira).
      expect(pedidos.some((u) => u.startsWith("http://localhost:11434/v1/chat/completions"))).toBe(true);
      const eventos = armazem.retrato().vidas[REPORT.id]!.eventos;
      const usos = eventos.filter((e) => e.tipo === "ferramenta");
      expect(usos.map((e) => e.dados?.ferramenta)).toEqual(["consultar_dados", "fazer_grafico", "fazer_grafico", "salvar_arquivo"]);
      expect(usos.every((e) => e.dados?.ok === true)).toBe(true);
      expect(eventos.find((e) => e.tipo === "entrega")?.texto).toContain("Resultados/Reports semanais/report.pdf");

      // O PDF ficou nos Resultados da tarefa, com os dois gráficos e os números da planilha.
      const pastaDaTarefa = join(pastaSaidas, "Report semanal de vendas");
      expect(readFileSync(join(pastaDaTarefa, "Reports semanais", "report.pdf"), "utf8")).toMatch(/^%PDF-/);
      const html = impressos[0]!;
      expect(html.match(/<figure class="grafico"><svg /g)).toHaveLength(2);
      for (const [semana, total] of somaPor(1)) expect(html).toContain(`${semana} = ${br(total)}`);
      for (const [categoria, total] of somaPor(2)) expect(html).toContain(`${categoria} = ${br(total)}`);
      // O número do texto é o da planilha (a S3 somada aqui, sem o hub).
      expect(html).toContain(`A semana S3 vendeu R$ ${br(somaPor(1).get("S3")!)}.`);
      // O cartão do gráfico abre o arquivo no visualizador.
      expect(usos[1]?.dados?.arquivo).toMatch(/graficos[\\/].+\.svg$/);
      // Etapa 39: os números que a consulta e o gráfico devolveram ficam no evento, para a conferência.
      const guardados = (i: number) => (usos[i]?.dados?.numeros ?? []) as number[];
      // (a tabela do gráfico mostra o total arredondado: 3.733 para 3.733,1)
      expect(guardados(1).some((v) => Math.abs(v - somaPor(1).get("S3")!) < 1)).toBe(true);
      expect(guardados(3)).toEqual([]);
      // Etapa 39 (2/3): o hub conferiu o PDF (uma página por slide, os dois gráficos) e a entrega seguiu.
      expect(eventos.some((e) => e.tipo === "ajuste")).toBe(false);
      expect(eventos.find((e) => e.tipo === "entrega")?.dados?.conferido).toEqual(["report.pdf abre: 3 páginas, 2 gráficos"]);
    } finally {
      ia.parar();
    }
  });
});

describe("D87: o PDF feito fora da execução", () => {
  it("o botão PDF do resultado leva os gráficos da pasta Resultados da tarefa, e só deles", async () => {
    const { iniciarServidor } = await import("../src/http");
    const pastaSaidas = pastaTemporaria();
    const graficos = join(pastaSaidas, REPORT.nome, "graficos");
    mkdirSync(graficos, { recursive: true });
    writeFileSync(join(graficos, "vendas.svg"), '<svg xmlns="http://www.w3.org/2000/svg"><title>vendas</title></svg>');
    writeFileSync(join(pastaSaidas, "fora.svg"), '<svg xmlns="http://www.w3.org/2000/svg"><title>fora</title></svg>');
    const armazem = armazemDeTeste();
    armazem.aplicar([{ secao: "tarefas", base: armazem.retrato().revisoes.tarefas ?? 0, valor: [REPORT] }]);
    const impressos: string[] = [];
    const hub = await iniciarServidor({
      armazem,
      catalogo,
      porta: 0,
      agendar: false,
      pastaSaidas,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      gerarPdf: async (html) => {
        impressos.push(html);
        return new TextEncoder().encode("%PDF-de-mentira");
      },
    });
    try {
      const conteudo = "# Report\n\n![Vendas](Resultados/graficos/vendas.svg)\n\n![Fora](Resultados/../../fora.svg)";
      const pdf = (tarefa?: string) =>
        fetch(`${hub.url}/api/pdf`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conteudo, titulo: "Report", tarefa }) });
      expect((await pdf(REPORT.id)).status).toBe(200);
      expect(impressos[0]).toContain('<figure class="grafico">');
      expect(impressos[0]).toContain("<title>vendas</title>");
      expect(impressos[0]).not.toContain("<title>fora</title>");
      // Sem a tarefa (ou com uma que não existe), o gráfico fica só pelo nome.
      expect((await pdf("nao-existe")).status).toBe(200);
      expect(impressos[1]).not.toContain("<svg");
      expect(impressos[1]).toContain("<em>Vendas</em>");
    } finally {
      await hub.fechar();
    }
  });
});
