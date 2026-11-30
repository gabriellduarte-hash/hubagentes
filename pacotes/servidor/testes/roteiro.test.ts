import { comecarRodada, type ContextoVida, receberEntrada, roteiroSimples, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, planta, TAREFA } from "./apoio";

type Corpo = { messages: { role: string; content: string | null }[] };
const PEDIDO = "Faça um resumo do documento, e envie por e-mail para o endereço: destino@empresa.com.br";

/** Um modelo de mentira: responde o roteiro (quando pedem) e entrega o resumo sem enviar nada. */
function modelo(sistemas: string[]) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as Corpo;
    const sistema = String(corpo.messages.find((m) => m.role === "system")?.content ?? "");
    const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
    sistemas.push(sistema);
    if (pedido.includes("Responda apenas com a palavra: pronto")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    if (sistema.includes("Você monta o ROTEIRO")) {
      return Response.json({
        model: "m",
        choices: [{ message: { content: '{"titulo":"Resumo e envio","etapas":[{"tipo":"fazer","descricao":"Resumir o documento anexado"},{"tipo":"enviar_email","descricao":"Enviar o resumo por e-mail"}],"quando":{"tipo":"agora"},"duvidas":[]}' } }],
      });
    }
    return Response.json({ model: "m", choices: [{ message: { content: "**Resumo:** a loja precisa de Kanban." } }] });
  }) as typeof fetch;
}

function montar(buscar: typeof fetch) {
  const armazem: Armazem = armazemDeTeste();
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

const entrega = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]?.eventos.find((e) => e.tipo === "entrega");

describe("roteiro do pedido no hub (D37)", () => {
  it("monta o roteiro com a IA de quem vai fazer, conferido contra o pedido", async () => {
    const sistemas: string[] = [];
    const { ia } = montar(modelo(sistemas));
    await ia.conectar("groq", "gsk_x");
    const r = await ia.roteiro(PEDIDO, ["Estudo de Caso.docx"], "assistente-geral");
    expect(r).toMatchObject({ origem: "ia", titulo: "Resumo e envio", quando: { tipo: "agora" } });
    // D38: já distribuído; com a política padrão, o Hex revisa antes do envio.
    expect(r.etapas.map((e) => [e.tipo, e.cargo])).toEqual([
      ["fazer", "assistente-geral"],
      ["revisar", "revisor-qualidade"],
      ["enviar_email", "assistente-geral"],
    ]);
    expect(r.etapas[2]).toMatchObject({ descricao: "Enviar o resumo por e-mail", para: ["destino@empresa.com.br"], anexar: [], depende_de: [2] });
    expect(sistemas.at(-1)).toContain("Arquivos anexados ao pedido: Estudo de Caso.docx.");
    expect(sistemas.at(-1)).not.toContain("A equipe (id:"); // a pessoa escolheu quem faz
    ia.parar();
  });

  it("no automático, a IA do Dot distribui pela equipe; o que ficar sem dono vai para o sugerido", async () => {
    const sistemas: string[] = [];
    const { ia } = montar(modelo(sistemas));
    await ia.conectar("groq", "gsk_x");
    const r = await ia.roteiro(PEDIDO, [], undefined, "analista-dados");
    expect(sistemas.at(-1)).toContain("A equipe (id: quem é, o que faz):");
    expect(sistemas.at(-1)).toContain("- assistente-geral (Dot, Assistente Geral):");
    expect(r.etapas.map((e) => e.cargo)).toEqual(["analista-dados", "revisor-qualidade", "assistente-geral"]);
    ia.parar();
  });

  it("sem IA conectada, avisa: o painel fica com o roteiro simples", async () => {
    const { ia } = montar(modelo([]));
    await expect(ia.roteiro(PEDIDO, [], "assistente-geral")).rejects.toThrow(/roteiro fica o simples/);
    ia.parar();
  });

  it("com o roteiro confirmado, o agente recebe as etapas, e a que não foi feita vira aviso", async () => {
    const sistemas: string[] = [];
    const { armazem, ia } = montar(modelo(sistemas));
    try {
      await ia.conectar("groq", "gsk_x");
      let n = 0;
      armazem.transacao((atual) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `r-${++n}`, catalogo, tarefa: TAREFA, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
        const roteiro = roteiroSimples(PEDIDO);
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, PEDIDO, [], roteiro) }, resultado: undefined };
      });
      await Promise.all(ia.rodar());
      for (let i = 0; i < 200 && !entrega(armazem); i++) await new Promise((r) => setTimeout(r, 15));
      expect(entrega(armazem)?.dados?.aviso).toBe(
        'A etapa 2 do roteiro não foi feita: Envie por e-mail para o endereço: destino@empresa.com.br. Para enviar, use "Enviar por e-mail" no resultado: o endereço já vem preenchido.',
      );
    } finally {
      ia.parar();
    }
  });

  it("D44: o Byte (sem a ferramenta de e-mail) lê que o envio é do hub e entrega sem aviso de etapa não feita", async () => {
    const pedidos: string[] = [];
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
      const corpo = JSON.parse(String(init?.body)) as Corpo;
      const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
      pedidos.push(pedido);
      if (pedido.includes("Responda apenas com a palavra: pronto")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
      return Response.json({ model: "m", choices: [{ message: { content: "| Data | Valor |\n|---|---|\n| 25/11 | R$ 20.915,89 |" } }] });
    }) as typeof fetch;
    const { armazem, ia } = montar(buscar);
    const tarefa: Tarefa = {
      ...TAREFA,
      id: "byte",
      nome: "Pedidos para Byte",
      fluxo: {
        nos: [
          { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
          { id: "byte", tipo: "agente", agente_id: "byte", tarefa: "" },
          { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "planilha" },
        ],
        ligacoes: [
          { de: "pedido", para: "byte" },
          { de: "byte", para: "resultado" },
        ],
      },
    };
    armazem.substituir({ versao: 2, caderno: planta.caderno, agentes: planta.agentes, tarefas: [tarefa] });
    const PLANILHA = "Liste os pedidos não faturados, e envie por e-mail para gabriel@empresa.com.br";
    try {
      await ia.conectar("groq", "gsk_x");
      let n = 0;
      armazem.transacao((atual) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `b-${++n}`, catalogo, tarefa, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
        return { vidas: { byte: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, PLANILHA, [], roteiroSimples(PLANILHA)) }, resultado: undefined };
      });
      await Promise.all(ia.rodar());
      const entregaDoByte = () => armazem.retrato().vidas.byte?.eventos.find((e) => e.tipo === "entrega");
      for (let i = 0; i < 200 && !entregaDoByte(); i++) await new Promise((r) => setTimeout(r, 15));
      expect(entregaDoByte()?.texto).toContain("R$ 20.915,89");
      expect(entregaDoByte()?.dados?.aviso).toBeUndefined();
      const doByte = pedidos.find((p) => p.includes("## Roteiro do pedido"))!;
      expect(doByte).toContain("Quem envia é o hub");
      expect(doByte).not.toContain("Use a ferramenta enviar_email");
    } finally {
      ia.parar();
    }
  });
});
