import { comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { mudarConfig } from "../src/integracoes";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

type Corpo = { messages: { role: string; content: string | null }[] };
const PEDIDO = "Faça um resumo do documento e envie por e-mail para o endereço: destino@empresa.com.br";

/** Um modelo de mentira com um roteiro: primeiro chama a ferramenta (se houver), depois entrega o texto. */
function modelo(roteiro: { ferramenta?: { nome: string; argumentos: Record<string, unknown> }; entrega: string }) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as Corpo;
    const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
    if (pedido.includes("Responda apenas com a palavra: pronto")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    const feitas = corpo.messages.filter((m) => m.role === "tool").length;
    const message =
      roteiro.ferramenta && feitas === 0
        ? { content: null, tool_calls: [{ id: "c0", type: "function", function: { name: roteiro.ferramenta.nome, arguments: JSON.stringify(roteiro.ferramenta.argumentos) } }] }
        : { content: roteiro.entrega };
    return Response.json({ model: "m", choices: [{ message }] });
  }) as typeof fetch;
}

function montar(buscar: typeof fetch) {
  const armazem: Armazem = armazemDeTeste();
  const enviados: Record<string, unknown>[] = [];
  const cofre = criarCofre(pastaTemporaria(), "arquivo");
  const ia = criarIa({
    armazem,
    catalogo,
    cofre,
    permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()),
    pastaSaidas: pastaTemporaria(),
    buscar,
    esperas: [0, 0],
    criarTransporte: () => ({ verify: async () => true, sendMail: async (m: Record<string, unknown>) => (enviados.push(m), { messageId: "x" }) }),
  });
  let n = 0;
  armazem.transacao((r) => {
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `e-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno, agentes: r.espaco.agentes };
    return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, `${PEDIDO}\n\n### Arquivo anexado: caso.docx\n\nContato do autor: autor@escola.edu.br`) }, resultado: undefined };
  });
  return { armazem, ia, cofre, enviados };
}

async function conectarEmail(ia: ReturnType<typeof criarIa>, armazem: Armazem, cofre: ReturnType<typeof criarCofre>) {
  await ia.conectar("groq", "gsk_x");
  mudarConfig(armazem.pasta, { email: { host: "smtp.exemplo.com", porta: 465, seguro: true, usuario: "eu@exemplo.com" } });
  cofre.guardar("email", "senha-de-app");
}

async function esperarPedido(ia: ReturnType<typeof criarIa>) {
  for (let i = 0; i < 200; i++) {
    const [p] = Object.values(ia.estado().pedidos);
    if (p) return p;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("nenhum pedido de permissão");
}

const entrega = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega");

describe("e-mail pedido na tarefa (D36, o teste do Gabriel)", () => {
  it("o agente diz que enviou sem enviar: a conversa avisa", async () => {
    const { armazem, ia, cofre } = montar(modelo({ entrega: "**Resumo:** a loja precisa de Kanban.\n\n**Observação:** O email foi enviado conforme instruído." }));
    try {
      await conectarEmail(ia, armazem, cofre); // conectar já começa a etapa
      for (let i = 0; i < 200 && !entrega(armazem); i++) await new Promise((r) => setTimeout(r, 15));
      expect(entrega(armazem)?.dados?.aviso).toMatch(/escreveu que enviou um e-mail, mas nenhum e-mail saiu pelo hub/);
    } finally {
      ia.parar();
    }
  });

  it("destinatário diferente do pedido: a aprovação avisa; o e-mail sai formatado e sem asteriscos", async () => {
    const argumentos = { para: "outra@pessoa.com", assunto: "Resumo do caso", corpo: "**Resumo**\n\n- Kanban para o estoque\n- Scrum para metas" };
    const { armazem, ia, cofre, enviados } = montar(modelo({ ferramenta: { nome: "enviar_email", argumentos }, entrega: "Resumo pronto." }));
    try {
      await conectarEmail(ia, armazem, cofre);
      const [promessa] = ia.rodar();
      const pedido = await esperarPedido(ia);
      // O e-mail do anexo (autor@escola) não conta como destino pedido; só o que a pessoa escreveu.
      expect(pedido.alerta).toBe("O pedido fala em destino@empresa.com.br, e este e-mail vai para outra@pessoa.com. Confira antes de permitir.");
      ia.responder(TAREFA.id, pedido.id, true);
      await promessa;
      // O envio segue depois da resposta (alguns passos assíncronos): espera ele sair.
      for (let i = 0; i < 200 && !enviados.length; i++) await new Promise((r) => setTimeout(r, 15));
      expect(enviados[0]?.text).toBe("Resumo\n\n• Kanban para o estoque\n• Scrum para metas");
      expect(String(enviados[0]?.html)).toMatch(/<strong>Resumo<\/strong>[\s\S]*<ul[^>]*><li[^>]*>Kanban para o estoque<\/li>/);
      expect(entrega(armazem)?.dados?.aviso).toBeUndefined();
    } finally {
      ia.parar();
    }
  });

  it("destinatário do pedido: a aprovação não precisa de alerta", async () => {
    const argumentos = { para: "destino@empresa.com.br", assunto: "Resumo", corpo: "Resumo do caso." };
    const { armazem, ia, cofre } = montar(modelo({ ferramenta: { nome: "enviar_email", argumentos }, entrega: "Resumo pronto." }));
    try {
      await conectarEmail(ia, armazem, cofre);
      const [promessa] = ia.rodar();
      const pedido = await esperarPedido(ia);
      expect(pedido.alerta).toBeUndefined();
      ia.responder(TAREFA.id, pedido.id, false);
      await promessa;
    } finally {
      ia.parar();
    }
  });
});
