import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { caminhoDoAnexo, guardarAnexo, pastaDeAnexos } from "../src/anexos";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarIa } from "../src/ia";
import { mudarConfig } from "../src/integracoes";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

type Corpo = { messages: { role: string; content: string | null }[] };
const DOCX = "Estudo de Caso_ Loja de Calçados Passo Certo.docx";
const ORIGINAL = new TextEncoder().encode("PK\u0003\u0004 bytes do docx original");

const abertos: ServidorHub[] = [];
afterEach(async () => {
  await Promise.all(abertos.splice(0).map((s) => s.fechar()));
});

describe("originais dos anexos guardados pelo hub (D35)", () => {
  it("guarda pelo SHA-256, sem repetir, e só acha o que existe", () => {
    const pasta = pastaTemporaria();
    const a = guardarAnexo(pasta, DOCX, ORIGINAL);
    const b = guardarAnexo(pasta, DOCX, ORIGINAL);
    expect(a).toEqual(b);
    expect(a.id).toMatch(/^[0-9a-f]{64}$/);
    expect(readdirSync(pastaDeAnexos(pasta))).toEqual([`${a.id}.docx`]);
    expect(readFileSync(caminhoDoAnexo(pasta, a.id, DOCX)!)).toEqual(Buffer.from(ORIGINAL));
    expect(caminhoDoAnexo(pasta, "../../etc/passwd", DOCX)).toBeUndefined();
    expect(caminhoDoAnexo(pasta, "0".repeat(64), DOCX)).toBeUndefined();
    // Extensão estranha não vira parte do nome do arquivo.
    const c = guardarAnexo(pasta, "nota.d/../x", new Uint8Array([1]));
    expect(readdirSync(pastaDeAnexos(pasta))).toContain(c.id);
  });

  it("POST /api/anexos recebe o arquivo cru, com o nome no cabeçalho", async () => {
    const armazem = armazemDeTeste();
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria() });
    abertos.push(hub);
    const r = await fetch(`${hub.url}/api/anexos`, { method: "POST", headers: { "X-Nome": encodeURIComponent(DOCX) }, body: ORIGINAL });
    const corpo = (await r.json()) as { id: string; tamanho: number; nome: string };
    expect(r.status).toBe(200);
    expect(corpo).toMatchObject({ tamanho: ORIGINAL.length, nome: DOCX });
    expect(caminhoDoAnexo(armazem.pasta, corpo.id, DOCX)).toBeDefined();
    expect((await fetch(`${hub.url}/api/anexos`, { method: "POST", body: ORIGINAL })).status).toBe(400);
    expect((await fetch(`${hub.url}/api/anexos`, { method: "POST", headers: { "X-Nome": "a.txt" }, body: "" })).status).toBe(400);
    expect((await fetch(`${hub.url}/api/anexos`, { method: "POST", headers: { "X-Nome": "a.txt", Origin: "https://outro.site" }, body: "x" })).status).toBe(403);
  });
});

/**
 * O caso do Gabriel: "resuma o documento e mande por e-mail com o original anexado". Um modelo
 * pequeno primeiro tenta abrir o arquivo pelo nome; o hub responde que ele já está no material;
 * depois o modelo manda o e-mail com o anexo pelo nome, e vai o original.
 */
function modeloQueProcuraOArquivo(sistemas: string[]) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as Corpo;
    const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
    if (pedido.includes("Responda apenas com a palavra: pronto")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    sistemas.push(String(corpo.messages.find((m) => m.role === "system")?.content ?? ""));
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    const chamar = (name: string, args: Record<string, unknown>) =>
      Response.json({ model: "m", choices: [{ message: { content: null, tool_calls: [{ id: `c${resultados.length}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });
    if (resultados.length === 0) return chamar("ler_arquivo", { caminho: DOCX });
    if (resultados.length === 1) {
      return chamar("enviar_email", { para: "pessoa@exemplo.com", assunto: "Resumo: Passo Certo", corpo: "Resumo em 5 tópicos.", anexos: [DOCX] });
    }
    return Response.json({ model: "m", choices: [{ message: { content: `Pronto. ${resultados.at(-1)}` } }] });
  }) as typeof fetch;
}

describe("o agente usa o anexo sem procurar nas pastas (D35)", () => {
  it("o texto está no material, o original vai no e-mail, e as instruções avisam", async () => {
    const armazem: Armazem = armazemDeTeste();
    const sistemas: string[] = [];
    const enviados: Record<string, unknown>[] = [];
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const ia = criarIa({
      armazem,
      catalogo,
      cofre,
      permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()),
      pastaSaidas: pastaTemporaria(),
      buscar: modeloQueProcuraOArquivo(sistemas),
      esperas: [0, 0],
      criarTransporte: () => ({ verify: async () => true, sendMail: async (m: Record<string, unknown>) => (enviados.push(m), { messageId: "x" }) }),
    });
    try {
      await ia.conectar("groq", "gsk_x");
      mudarConfig(armazem.pasta, { email: { host: "smtp.exemplo.com", porta: 465, seguro: true, usuario: "eu@exemplo.com" } });
      cofre.guardar("email", "senha-de-app");
      const { id, tamanho } = guardarAnexo(armazem.pasta, DOCX, ORIGINAL);
      let n = 0;
      armazem.transacao((r) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `a-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno, agentes: r.espaco.agentes };
        const material = `Faça um resumo do documento e envie por e-mail com o original anexado.\n\n### Arquivo anexado: ${DOCX}\n\nA Passo Certo é uma loja de calçados.`;
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, material, [{ id, nome: DOCX, tamanho }]) }, resultado: undefined };
      });
      const entradaRegistrada = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrada");
      expect(entradaRegistrada?.dados?.anexos).toEqual([{ id, nome: DOCX, tamanho }]);

      const [promessa] = ia.rodar();
      let pedido: ReturnType<typeof ia.estado>["pedidos"][string] | undefined;
      for (let i = 0; i < 200 && !pedido; i++) {
        pedido = Object.values(ia.estado().pedidos)[0];
        if (!pedido) await new Promise((ok) => setTimeout(ok, 15));
      }
      // A única pergunta é a do e-mail (que mostra o anexo): ler o anexo não pediu pasta nenhuma.
      expect(pedido).toMatchObject({ ferramenta: "enviar_email", acao: "enviar" });
      expect(pedido?.detalhe).toContain(`Anexos: ${DOCX}`);
      ia.responder(TAREFA.id, pedido!.id, true);
      await promessa;

      const daEtapa = sistemas.at(-1) ?? "";
      expect(daEtapa).toContain("## Arquivos anexados ao pedido");
      expect(daEtapa).toContain("não procure esses arquivos nas pastas");
      expect(daEtapa).toContain("anexos do enviar_email");
      const anexo = (enviados[0]?.attachments as { filename: string; content: Buffer }[])[0];
      expect(anexo?.filename).toBe(DOCX);
      expect(new Uint8Array(anexo!.content)).toEqual(ORIGINAL);
      const usos = armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.tipo === "ferramenta").map((e) => e.texto);
      expect(usos[0]).toBe(`Usou o anexo ${DOCX} (já estava no pedido)`);
      expect(usos[1]).toMatch(/Enviou o e-mail "Resumo: Passo Certo" para pessoa@exemplo\.com \(1 anexo\)/);
    } finally {
      ia.parar();
    }
  });
});
