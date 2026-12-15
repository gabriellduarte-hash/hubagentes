/**
 * Etapa 40: o exemplo do §3 de ponta a ponta, com uma planilha de verdade e uma IA de mentira.
 *
 * A pessoa escreve o pedido; o hub pergunta só o que impede o plano (onde está a planilha, arquivo
 * novo ou o mesmo, que horas); o plano sai em 5 linhas; ela agenda. Toda segunda, a tarefa lê a
 * mesma planilha da pasta, calcula com as ferramentas do hub, faz os gráficos, escreve os insights
 * com os números calculados e monta a apresentação em PDF nos Resultados. A conferência do hub
 * aprova (os números estão nos dados, o PDF tem uma página por slide e os dois gráficos) e o
 * "O que saiu" mostra o PDF. Na segunda seguinte, com uma semana a mais na planilha, sai o report novo.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  distribuir,
  fluxoDoModelo,
  linhaDaResposta,
  modeloDoRoteiro,
  nivelDoRoteiro,
  nomeDeArquivo,
  oQueSaiu,
  planoDoPedido,
  receitaDoRoteiro,
  riscosDoPlano,
  type Tarefa,
} from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { conferirAgendas } from "../src/agendador";
import { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { catalogo, pastaTemporaria, planta } from "./apoio";

/** O pedido do §3, como a pessoa escreve. */
const EXEMPLO =
  "Puxe os dados da minha planilha de vendas toda segunda-feira, atualize os gráficos dos reports semanais e gere uma apresentação em PDF com os dados e os insights.";
const DOMINGO = new Date(Date.UTC(2026, 11, 13, 12));
const segunda = (semana: number) => new Date(Date.UTC(2026, 11, 14 + 7 * semana, 8, 1));

/** A planilha de vendas: uma linha por venda, em reais. A S4 entra na segunda semana. */
const ATE_S3 = [
  ["2026-11-30", "S1", "Cadernos", "1.250,50"],
  ["2026-12-01", "S1", "Canetas", "320,00"],
  ["2026-12-07", "S2", "Cadernos", "1.410,00"],
  ["2026-12-08", "S2", "Papel A4", "905,75"],
  ["2026-12-14", "S3", "Cadernos", "1.633,10"],
  ["2026-12-15", "S3", "Mochilas", "2.100,00"],
];
const S4 = [
  ["2026-12-21", "S4", "Papel A4", "1.020,00"],
  ["2026-12-22", "S4", "Canetas", "480,30"],
];
const linhaCsv = (l: string[]) => `${l[0]};${l[1]};${l[2]};"R$ ${l[3]}"`;
const reais = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));
const total = (linhas: readonly (readonly string[])[], semana: string) => Math.round(linhas.filter((l) => l[1] === semana).reduce((s, l) => s + reais(l[3]!), 0) * 100) / 100;
const br = (n: number, casas = 2) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(n);

/** O insight da semana, como a IA escreve: o total e a variação sobre a anterior. */
const frase = (semana: string, valor: number, variacao: number, anterior: string) =>
  `A ${semana} vendeu R$ ${br(valor)}, ${br(Math.abs(variacao), 1)}% ${variacao >= 0 ? "a mais" : "a menos"} que a ${anterior}.`;

/** O PDF de mentira do Chromium: uma página por slide. */
const pdfDeMentira = (html: string) =>
  new TextEncoder().encode(`%PDF-1.7\n${"<< /Type /Page >>\n".repeat(Math.max(1, html.split('<section class="slide">').length - 1))}%%EOF\n`);

/**
 * A IA de mentira (pela API de chat, como o Groq): lê a planilha do caminho que está no pedido,
 * consulta os totais, faz os dois gráficos, monta a apresentação e escreve os insights só com os
 * números que as ferramentas devolveram.
 */
function iaDoReport() {
  const pedidos: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as { model: string; messages: { role: string; content: string | null }[]; tools?: { function: { name: string } }[] };
    if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) return Response.json({ model: corpo.model, choices: [{ message: { content: "pronto" } }] });
    const texto = corpo.messages.map((m) => m.content ?? "").join("\n");
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    if (!resultados.length) pedidos.push(texto);
    const planilha = /a planilha está em (\S+\.csv)/.exec(texto)?.[1] ?? "vendas.csv";
    // Os totais por semana, da tabela que a consulta devolveu (os números saem como no SQL: 3733.1).
    const semanas = [...(resultados[0] ?? "").matchAll(/\| (S\d) \| ([\d.]+) \|/g)].map((m) => ({ semana: m[1]!, valor: Number(m[2]!) }));
    const [anterior, ultima] = semanas.slice(-2);
    const variacao = anterior && ultima ? ((ultima.valor - anterior.valor) / anterior.valor) * 100 : 0;
    const imagem = (r: string | undefined) => /!\[[^\]]*\]\([^)]+\)/.exec(r ?? "")?.[0] ?? "";
    const arquivo = `Resultados/Reports semanais/Report ${ultima?.semana ?? "semana"}.pdf`;
    const insight = ultima && anterior ? frase(ultima.semana, ultima.valor, variacao, anterior.semana) : "";
    const passos = [
      { nome: "consultar_dados", argumentos: { caminho: planilha, sql: "SELECT semana, SUM(valor) AS vendas FROM dados GROUP BY semana ORDER BY semana" } },
      { nome: "fazer_grafico", argumentos: { tipo: "barras", titulo: "Vendas por semana (R$)", caminho: planilha, sql: "SELECT semana, SUM(valor) AS vendas FROM dados GROUP BY semana ORDER BY semana" } },
      { nome: "fazer_grafico", argumentos: { tipo: "pizza", titulo: "Vendas por categoria", caminho: planilha, sql: "SELECT categoria, SUM(valor) FROM dados GROUP BY categoria ORDER BY 2 DESC" } },
      {
        nome: "salvar_arquivo",
        argumentos: {
          caminho: arquivo,
          formato: "apresentacao",
          conteudo: ["# Report semanal de vendas", "## Vendas por semana", imagem(resultados[1]), `- ${insight}`, "## Por categoria", imagem(resultados[2])].join("\n\n"),
        },
      },
    ];
    const passo = passos[resultados.length];
    if (passo) {
      return Response.json({
        model: corpo.model,
        choices: [{ message: { content: null, tool_calls: [{ id: `c${resultados.length}`, type: "function", function: { name: passo.nome, arguments: JSON.stringify(passo.argumentos) } }] } }],
      });
    }
    return Response.json({ model: corpo.model, choices: [{ message: { content: `Report da semana pronto: ${arquivo}.\n\n${insight}` } }] });
  }) as typeof fetch;
  return { buscar, pedidos };
}

describe("Etapa 40: o exemplo do §3 de ponta a ponta", () => {
  it("o pedido vira plano com 3 perguntas; agendado, toda segunda sai o PDF conferido, lendo a planilha de novo", async () => {
    const casa = pastaTemporaria();
    const pastaVendas = join(casa, "Vendas");
    mkdirSync(pastaVendas);
    const csv = join(pastaVendas, "vendas.csv");
    writeFileSync(csv, ["data;semana;categoria;valor", ...ATE_S3.map(linhaCsv)].join("\n"));
    const permissoes = criarPermissoes(join(casa, ".hubagentes"), casa);
    permissoes.autorizar(pastaVendas, false);

    // 1-2. O pedido e as perguntas que impedem o plano, numa tela só (no máximo 3).
    const primeiro = planoDoPedido(EXEMPLO, [], DOMINGO);
    const perguntas = primeiro.perguntas ?? [];
    expect(perguntas.map((p) => p.id)).toEqual(["planilha", "saida", "hora"]);
    expect(perguntas[0]!.texto).toBe("Onde está a planilha de vendas?");
    expect(perguntas[1]!.texto).toBe("Reports semanais: atualizo um arquivo que você já tem ou faço um novo a cada semana?");
    const respostas = [linhaDaResposta(perguntas[0]!, csv), linhaDaResposta(perguntas[1]!, "", 0), linhaDaResposta(perguntas[2]!, "08:00")];
    const pedido = `${EXEMPLO}\n\n${respostas.join("\n")}`;

    // 3. O plano em poucas linhas, com o horário e sem mais perguntas.
    const plano = distribuir(planoDoPedido(pedido, [], DOMINGO), { catalogo, pedido });
    expect(plano.perguntas ?? []).toEqual([]);
    expect(plano.quando.descricao).toBe("Toda segunda às 08:00");
    expect(plano.etapas.map((e) => e.descricao)).toEqual([
      'Ler a planilha "vendas.csv" (no computador)',
      "Calcular os totais da semana e comparar com a anterior",
      "Fazer os gráficos",
      "Escrever os insights",
      "Montar a apresentação em PDF e guardar em Resultados › Reports semanais",
    ]);
    // Uma IA faz tudo (os números vêm das ferramentas do hub); sem revisão a mais (não é um texto importante).
    expect(nivelDoRoteiro(plano)).toBe("individual");
    // 4. Repete sozinha, sem ninguém olhando: por isso o botão é "Agendar" (a pessoa aprova).
    expect(riscosDoPlano(plano, pedido)).toEqual(["repete sozinho (toda segunda às 08:00)"]);
    const modelo = modeloDoRoteiro(plano, receitaDoRoteiro(plano) ?? "analista-dados", pedido, { planoNaTarefa: true });
    const tarefa: Tarefa = {
      id: "report",
      nome: plano.titulo,
      descricao: plano.quando.descricao,
      agendamento: modelo.agendamento,
      fuso: "UTC",
      ativa: true,
      criada_em: DOMINGO.toISOString(),
      fluxo: fluxoDoModelo(modelo),
      plano,
    };
    expect(tarefa.agendamento).toEqual({ tipo: "semanal", dias: ["seg"], hora: "08:00" });

    const armazem = new Armazem(pastaTemporaria());
    armazem.substituir({ versao: 2, caderno: { ...planta.caderno, motor_padrao: { provedor: "groq", modelo: "openai/gpt-oss-120b" } }, tarefas: [tarefa] });
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    cofre.guardar("groq", "gsk_x");
    const pastaSaidas = pastaTemporaria();
    const impressos: string[] = [];
    const { buscar, pedidos } = iaDoReport();
    const ia = criarIa({
      armazem,
      catalogo,
      cofre,
      permissoes,
      pastaSaidas,
      buscar,
      esperas: [0, 0],
      gerarPdf: async (html) => (impressos.push(html), pdfDeMentira(html)),
    });
    const vida = () => armazem.retrato().vidas.report!;
    const daSemana = (numero: number) => {
      const id = vida().rodadas.find((r) => r.numero === numero)!.id;
      return vida().eventos.filter((e) => e.execucao_id === id);
    };
    const pastaDosReports = join(pastaSaidas, nomeDeArquivo(tarefa.nome), "Reports semanais");
    try {
      // 5. A primeira segunda às 08:01: a agenda dispara e a tarefa roda sozinha.
      for (const [semana, dados, ultima, anterior] of [
        [0, ATE_S3, "S3", "S2"],
        [1, [...ATE_S3, ...S4], "S4", "S3"],
      ] as const) {
        if (semana === 1) appendFileSync(csv, `\n${S4.map(linhaCsv).join("\n")}`);
        expect(conferirAgendas(armazem, catalogo, segunda(semana))).toEqual([tarefa.nome]);
        for (let i = 0; i < 500 && vida().rodadas.at(-1)?.estado !== "concluida"; i++) {
          await Promise.all(ia.rodar());
          await new Promise((p) => setTimeout(p, 5));
        }
        expect(vida().rodadas.at(-1)).toMatchObject({ numero: semana + 1, gatilho: "agendamento", estado: "concluida" });
        const eventos = daSemana(semana + 1);

        // Os números vieram das ferramentas do hub, e a IA seguiu o plano aprovado.
        const usos = eventos.filter((e) => e.tipo === "ferramenta");
        expect(usos.map((e) => [e.dados?.ferramenta, e.dados?.ok])).toEqual([
          ["consultar_dados", true],
          ["fazer_grafico", true],
          ["fazer_grafico", true],
          ["salvar_arquivo", true],
        ]);
        expect(pedidos[semana]).toContain("5. Montar a apresentação em PDF");

        // O PDF ficou nos Resultados, com os dois gráficos e o total da semana nova (lido da planilha agora).
        const nome = `Report ${ultima}.pdf`;
        expect(existsSync(join(pastaDosReports, nome))).toBe(true);
        expect(readFileSync(join(pastaDosReports, nome), "latin1")).toMatch(/^%PDF-/);
        const html = impressos.at(-1)!;
        expect(html.match(/<figure class="grafico"><svg /g)).toHaveLength(2);
        const valor = total(dados, ultima);
        const variacao = ((valor - total(dados, anterior)) / total(dados, anterior)) * 100;
        expect(html).toContain(frase(ultima, valor, variacao, anterior));

        // A conferência aprovou de primeira: nenhum número fora dos dados, o PDF abre com uma página por slide.
        expect(eventos.filter((e) => e.tipo === "ajuste")).toEqual([]);
        const entrega = eventos.findLast((e) => e.tipo === "entrega");
        expect(entrega?.dados?.aviso).toBeUndefined();
        expect(entrega?.dados?.conferido).toEqual([`${nome} abre: 3 páginas, 2 gráficos`]);

        // O "O que saiu" (e o aviso de pronto) mostram o PDF da semana.
        const saiu = oQueSaiu(vida(), 1)[0]!;
        expect(saiu).toMatchObject({ numero: semana + 1, gatilho: "agendamento", estado: "concluida" });
        expect(saiu.entregues).toEqual([{ nome, caminho: join(pastaDosReports, nome) }]);
        expect(saiu.resumo).toContain(`Report da semana pronto: Resultados/Reports semanais/${nome}`);
      }
      // Nada foi pedido à pessoa depois do "Agendar": nem material, nem aprovação, nem horário perdido.
      expect(vida().eventos.filter((e) => ["pedido_entrada", "aprovacao_pedida", "perdida", "pulada", "erro"].includes(e.tipo))).toEqual([]);
    } finally {
      ia.parar();
    }
  }, 30_000);
});
