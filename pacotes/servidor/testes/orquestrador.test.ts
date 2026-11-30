import { comecarRodada, type ContextoVida, fluxoDoModelo, modeloDoPlano, novoAgenteDoCargo, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

type Corpo = { model: string; messages: { role: string; content: string | null }[]; tools?: unknown[] };
const resposta = (message: unknown) => Response.json({ model: "openai/gpt-oss-120b", choices: [{ message }] });

/** Um modelo de mentira que responde conforme quem está falando (pelas instruções de sistema). */
function modelo(responder: (corpo: Corpo, sistema: string, pedido: string) => unknown) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as Corpo;
    const sistema = String(corpo.messages[0]?.content ?? "");
    const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
    if (pedido.includes("Responda apenas com a palavra: pronto")) return resposta({ content: "pronto" });
    return resposta(responder(corpo, sistema, pedido));
  }) as typeof fetch;
}

function montar(buscar: typeof fetch) {
  const armazem = armazemDeTeste();
  const ia = criarIa({
    armazem,
    catalogo,
    cofre: criarCofre(pastaTemporaria(), "arquivo"),
    permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()),
    pastaSaidas: pastaTemporaria(),
    buscar,
    esperas: [0, 0],
  });
  return { armazem, ia };
}

/** Cria a tarefa do plano (com os agentes que faltam) e abre a execução com o pedido. */
function tarefaDoPlano(armazem: Armazem, plano: Parameters<typeof modeloDoPlano>[0], pedido: string): Tarefa {
  const r = armazem.retrato();
  const agentes = [...r.espaco.agentes];
  const porCargo = (cargo: string) => {
    let a = agentes.find((x) => x.arquetipo === cargo);
    if (!a) agentes.push((a = novoAgenteDoCargo(catalogo.get(cargo)!, agentes.map((x) => x.id))));
    return a.id;
  };
  const tarefa: Tarefa = {
    id: "plano",
    nome: plano.titulo,
    descricao: "",
    agendamento: { tipo: "manual" },
    fuso: "America/Sao_Paulo",
    ativa: true,
    criada_em: new Date().toISOString(),
    fluxo: fluxoDoModelo(modeloDoPlano(plano), porCargo),
  };
  armazem.aplicar([
    { secao: "agentes", base: r.revisoes.agentes!, valor: agentes },
    { secao: "tarefas", base: r.revisoes.tarefas!, valor: [...r.espaco.tarefas, tarefa] },
  ]);
  let n = 0;
  armazem.transacao((atual) => {
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `p-${++n}`, catalogo, tarefa, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
    return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, pedido) }, resultado: undefined };
  });
  return tarefa;
}

const eventos = (armazem: Armazem, tipo: string) => armazem.retrato().vidas.plano!.eventos.filter((e) => e.tipo === tipo);

describe("orquestrador no hub (etapa 5)", () => {
  it("o Dot monta o plano; JSON torto ganha uma segunda chance", async () => {
    let vez = 0;
    const { ia } = montar(
      modelo((_c, sistema) => {
        if (!sistema.includes("monta o plano")) return { content: "?" };
        vez++;
        return vez === 1
          ? { content: "Claro! Vou pensar..." }
          : { content: '{"titulo":"Preço do papel","etapas":[{"id":"busca","cargo":"pesquisador","instrucao":"Pesquise o preço."}]}' };
      }),
    );
    await ia.conectar("groq", "gsk_x");
    const plano = await ia.planejar("Quanto custa o papel A4 hoje?");
    expect(vez).toBe(2);
    expect(plano).toMatchObject({ titulo: "Preço do papel", etapas: [{ cargo: "pesquisador" }] });
  });

  it("aceite: três agentes em sequência, cada um usando o resultado do anterior", async () => {
    const pedidos: Record<string, string> = {};
    const { armazem, ia } = montar(
      modelo((_c, sistema, pedido) => {
        const quem = /Você é (\w+)/.exec(sistema)?.[1] ?? "?";
        pedidos[quem] = pedido;
        const textos: Record<string, string> = {
          Nix: "Fornecedor A: R$ 25; Fornecedor B: R$ 22.",
          Byte: "B é 12% mais barato que A.",
          Glitch: "Recomendamos o Fornecedor B, 12% mais barato.",
        };
        return { content: textos[quem] ?? "?" };
      }),
    );
    await ia.conectar("groq", "gsk_x");
    tarefaDoPlano(
      armazem,
      {
        titulo: "Escolher fornecedor de papel",
        resumo: "",
        etapas: [
          { id: "pesquisa", cargo: "pesquisador", instrucao: "Pesquise preços de papel A4.", depende_de: [] },
          { id: "analise", cargo: "analista-dados", instrucao: "Compare os preços.", depende_de: ["pesquisa"] },
          { id: "texto", cargo: "criador-conteudo", instrucao: "Escreva a recomendação.", depende_de: ["analise"] },
        ],
        formato: "documento",
        aprovacao: false,
      },
      "Qual fornecedor de papel A4 devo escolher?",
    );
    for (let i = 0; i < 4; i++) await Promise.all(ia.rodar());
    expect(eventos(armazem, "entrega").map((e) => e.texto)).toEqual([
      "Fornecedor A: R$ 25; Fornecedor B: R$ 22.",
      "B é 12% mais barato que A.",
      "Recomendamos o Fornecedor B, 12% mais barato.",
    ]);
    // Cada um recebeu o pedido original e o resultado de quem veio antes.
    expect(pedidos.Byte).toContain("Qual fornecedor de papel A4");
    expect(pedidos.Byte).toContain("Fornecedor B: R$ 22");
    expect(pedidos.Glitch).toContain("12% mais barato");
    expect(armazem.retrato().vidas.plano!.rodadas.at(-1)?.estado).toBe("concluida");
  });

  it("delegação: o Byte pede pesquisa ao Nix no meio da etapa e usa a resposta", async () => {
    const { armazem, ia } = montar(
      modelo((corpo, sistema) => {
        const quem = /Você é (\w+)/.exec(sistema)?.[1];
        const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
        if (quem === "Nix") return { content: "Achei: Fornecedor B, R$ 22." };
        if (quem === "Byte" && !resultados.length) {
          return {
            content: null,
            tool_calls: [{ id: "c1", type: "function", function: { name: "pedir_ajuda", arguments: JSON.stringify({ capacidade: "pesquisa.web", pedido: "Preço do papel A4 no fornecedor B" }) } }],
          };
        }
        return { content: `Análise com a ajuda: ${resultados[0]?.split("\n").at(-1)}` };
      }),
    );
    await ia.conectar("groq", "gsk_x");
    tarefaDoPlano(
      armazem,
      { titulo: "Custo do papel", resumo: "", etapas: [{ id: "analise", cargo: "analista-dados", instrucao: "Calcule o custo.", depende_de: [] }], formato: "texto", aprovacao: false },
      "Quanto vou gastar com papel?",
    );
    await Promise.all(ia.rodar());
    expect(eventos(armazem, "entrega")[0]?.texto).toBe("Análise com a ajuda: Achei: Fornecedor B, R$ 22.");
    expect(eventos(armazem, "ferramenta").map((e) => e.texto)).toEqual([
      "Pediu ajuda ao Nix (pesquisa.web): Preço do papel A4 no fornecedor B",
      expect.stringMatching(/^Nix respondeu/),
    ]);
    // O consumo do Nix entra na conta, com o nome dele.
    const usos = armazem.db.prepare("SELECT agente_id FROM uso WHERE tarefa_id = 'plano' ORDER BY id").all() as { agente_id: string }[];
    expect(usos.map((u) => u.agente_id)).toEqual(["nix", "byte"]);
  });

  it("ajuda em dois níveis (D38): o Byte pede ao Nix, que pede ao Hex; o Hex não pode pedir mais", async () => {
    const ferramentasDe: Record<string, string[]> = {};
    const { armazem, ia } = montar(
      modelo((corpo, sistema) => {
        const quem = /Você é (\w+)/.exec(sistema)?.[1] ?? "?";
        ferramentasDe[quem] = ((corpo.tools ?? []) as { function: { name: string } }[]).map((t) => t.function.name);
        const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
        const pedir = (capacidade: string, pedido: string) => ({
          content: null,
          tool_calls: [{ id: `c-${quem}`, type: "function", function: { name: "pedir_ajuda", arguments: JSON.stringify({ capacidade, pedido }) } }],
        });
        if (quem === "Hex") return { content: "Conferido: R$ 22 confere." };
        if (quem === "Nix") return resultados.length ? { content: `Achei R$ 22 (${resultados[0]?.split("\n").at(-1)})` } : pedir("revisao.dados", "Confira R$ 22");
        if (quem === "Byte") return resultados.length ? { content: `Custo: ${resultados[0]?.split("\n").at(-1)}` } : pedir("pesquisa.web", "Preço do papel");
        return { content: "?" };
      }),
    );
    await ia.conectar("groq", "gsk_x");
    // A política fixa 2 níveis (o padrão passou a 3 na D44): o terceiro só faz.
    const politica = armazem.retrato();
    armazem.aplicar([{ secao: "caderno", base: politica.revisoes.caderno!, valor: { ...politica.espaco.caderno, politica: { profundidade: 2 } } }]);
    tarefaDoPlano(
      armazem,
      { titulo: "Custo do papel", resumo: "", etapas: [{ id: "analise", cargo: "analista-dados", instrucao: "Calcule o custo.", depende_de: [] }], formato: "texto", aprovacao: false },
      "Quanto vou gastar com papel?",
    );
    await Promise.all(ia.rodar());
    expect(eventos(armazem, "entrega")[0]?.texto).toBe("Custo: Achei R$ 22 (Conferido: R$ 22 confere.)");
    expect(eventos(armazem, "ferramenta").map((e) => e.texto)).toEqual([
      "Pediu ajuda ao Nix (pesquisa.web): Preço do papel",
      "Nix pediu ajuda ao Hex (revisao.dados): Confira R$ 22",
      expect.stringMatching(/^Hex respondeu/),
      expect.stringMatching(/^Nix respondeu/),
    ]);
    expect(ferramentasDe.Nix).toContain("pedir_ajuda");
    expect(ferramentasDe.Hex).not.toContain("pedir_ajuda"); // profundidade 2: o terceiro só faz
  });

  it("orçamento por execução (D38): passou do limite, a próxima etapa para com o motivo", async () => {
    const { armazem, ia } = montar(modelo(() => ({ content: "feito" })));
    await ia.conectar("groq", "gsk_x");
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, politica: { orcamento_tokens: 100 } } }]);
    const tarefa = tarefaDoPlano(
      armazem,
      { titulo: "Custo do papel", resumo: "", etapas: [{ id: "analise", cargo: "analista-dados", instrucao: "Calcule o custo.", depende_de: [] }], formato: "texto", aprovacao: false },
      "Quanto vou gastar com papel?",
    );
    const execucao = armazem.retrato().vidas[tarefa.id]!.execucao!.id;
    armazem.registrarUso({ em: new Date().toISOString(), tarefa_id: tarefa.id, execucao_id: execucao, provedor: "groq", modelo: "m", tokens_entrada: 80, tokens_saida: 40, ms: 1, ferramentas: 0, ok: true });
    expect(ia.rodar()).toHaveLength(0);
    expect(Object.values(ia.estado().falhas)[0]).toMatchObject({ tipo: "cota", mensagem: expect.stringContaining("100 tokens por execução") });
  });
});
