import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

describe("motor de permissões", () => {
  const casa = pastaTemporaria();
  const dados = join(casa, ".hubagentes");
  const trabalho = join(casa, "Trabalho");
  mkdirSync(trabalho);
  mkdirSync(join(casa, ".ssh"));
  writeFileSync(join(trabalho, "existe.md"), "oi");
  const p = criarPermissoes(dados, casa);

  it("dentro da pasta autorizada: lê e cria; sobrescrever e sair da pasta perguntam", () => {
    p.autorizar("~/Trabalho", true);
    expect(p.decidir("ler", join(trabalho, "existe.md"))).toEqual({ tipo: "permitir" });
    expect(p.decidir("escrever", join(trabalho, "novo.docx"))).toEqual({ tipo: "permitir" });
    expect(p.decidir("escrever", join(trabalho, "existe.md"))).toMatchObject({ tipo: "pedir", motivo: expect.stringContaining("substituído") });
    expect(p.decidir("ler", join(casa, "outra", "x.txt"))).toMatchObject({ tipo: "pedir", motivo: expect.stringContaining("fora") });
    expect(p.decidir("ler", join(trabalho, ".env"))).toMatchObject({ tipo: "pedir", motivo: expect.stringContaining("senhas") });
  });

  it("cofre do hub e credenciais: nunca, nem com a pessoa permitindo", () => {
    expect(p.decidir("ler", join(dados, "chaves.json")).tipo).toBe("negar");
    expect(p.decidir("ler", join(casa, ".ssh", "id_ed25519")).tipo).toBe("negar");
    expect(() => p.autorizar("~/.ssh", false)).toThrow(/protegidos/);
    expect(() => p.autorizar("~", true)).toThrow(/pasta pessoal/);
  });

  it("atalho (symlink) não serve para escapar da pasta", () => {
    symlinkSync(join(casa, ".ssh"), join(trabalho, "atalho"));
    expect(p.decidir("ler", p.resolver("atalho/id_ed25519")).tipo).toBe("negar");
  });

  it("caminho relativo começa na primeira pasta autorizada; ~ é a pasta pessoal", () => {
    expect(p.resolver("sub/a.txt")).toBe(join(trabalho, "sub", "a.txt"));
    expect(p.resolver("~/Trabalho/a.txt")).toBe(join(trabalho, "a.txt"));
  });
});

/** Um modelo de mentira que segue um roteiro de ferramentas e depois entrega. */
function modeloComRoteiro(roteiro: { nome: string; argumentos: Record<string, unknown> }[], final: (resultados: string[]) => string) {
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const endereco = String(url);
    if (endereco.endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as { messages: { role: string; content: string | null }[]; tools?: unknown[] };
    if (!corpo.tools) return Response.json({ model: "openai/gpt-oss-120b", choices: [{ message: { content: "pronto" } }] });
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    const passo = roteiro[resultados.length];
    if (passo) {
      return Response.json({
        model: "openai/gpt-oss-120b",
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
    return Response.json({ model: "openai/gpt-oss-120b", choices: [{ message: { content: final(resultados) } }] });
  }) as typeof fetch;
  return buscar;
}

function montar(buscar: typeof fetch) {
  const armazem = armazemDeTeste();
  const casa = pastaTemporaria();
  const trabalho = join(casa, "Trabalho");
  mkdirSync(trabalho);
  const permissoes = criarPermissoes(join(casa, ".hubagentes"), casa);
  permissoes.autorizar(trabalho, true);
  const ia = criarIa({
    armazem,
    catalogo,
    cofre: criarCofre(pastaTemporaria(), "arquivo"),
    permissoes,
    pastaSaidas: pastaTemporaria(),
    buscar,
    esperas: [0, 0],
  });
  return { armazem, ia, trabalho, casa };
}

function abrirExecucao(armazem: Armazem) {
  let n = 0;
  armazem.transacao((r) => {
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno };
    return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Veja a planilha de pedidos e salve um resumo.") }, resultado: undefined };
  });
}

const eventos = (armazem: Armazem, tipo: string) => armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.tipo === tipo);

/** Espera a pergunta aparecer (antes da parte, o hub faz a cópia das pastas: leva um instante). */
async function pedidoAberto(ia: ReturnType<typeof montar>["ia"]) {
  for (let i = 0; i < 300; i++) {
    const pedido = Object.values(ia.estado().pedidos)[0];
    if (pedido) return pedido;
    await new Promise((r) => setTimeout(r, 10));
  }
  return undefined;
}

describe("a parte com ferramentas no hub (etapa 3)", () => {
  it("a parte olha a pasta, lê a planilha, salva um .docx e entrega; cada uso vira uma linha da conversa", async () => {
    const buscar = modeloComRoteiro(
      [
        { nome: "listar_pasta", argumentos: {} },
        { nome: "ler_arquivo", argumentos: { caminho: "pedidos.csv" } },
        { nome: "salvar_arquivo", argumentos: { caminho: "resumo.docx", conteudo: "# Resumo\n\n- 2 pedidos" } },
      ],
      (r) => `Li a planilha (${r[1]!.includes("Colégio") ? "tem o Colégio" : "?"}) e salvei o resumo.`,
    );
    const { armazem, ia, trabalho } = montar(buscar);
    writeFileSync(join(trabalho, "pedidos.csv"), "cliente;valor\nColégio;R$ 1.840,00\nLoja;R$ 90,00\n");
    await ia.conectar("groq", "gsk_x");
    abrirExecucao(armazem);
    await Promise.all(ia.rodar());

    expect(eventos(armazem, "entrega")[0]?.texto).toBe("Li a planilha (tem o Colégio) e salvei o resumo.");
    const usos = eventos(armazem, "ferramenta");
    expect(usos.map((e) => e.dados?.ferramenta)).toEqual(["listar_pasta", "ler_arquivo", "salvar_arquivo"]);
    expect(usos.every((e) => e.dados?.ok === true && e.no_id === "triagem" && e.autor === "assistente-geral")).toBe(true);
    expect(usos[1]!.texto).toMatch(/^Leu .*pedidos\.csv/);
    // O .docx é um Word de verdade.
    const docx = unzipSync(new Uint8Array(readFileSync(join(trabalho, "resumo.docx"))));
    expect(Object.keys(docx)).toContain("word/document.xml");
  });

  it("sobrescrever pergunta: a etapa espera a pessoa, e segue depois que ela permite", async () => {
    const buscar = modeloComRoteiro([{ nome: "salvar_arquivo", argumentos: { caminho: "resumo.md", conteudo: "novo" } }], () => "Atualizei o resumo.");
    const { armazem, ia, trabalho } = montar(buscar);
    writeFileSync(join(trabalho, "resumo.md"), "antigo");
    await ia.conectar("groq", "gsk_x");
    abrirExecucao(armazem);
    const [promessa] = ia.rodar();
    const pedido = await pedidoAberto(ia);
    expect(pedido).toMatchObject({ ferramenta: "salvar_arquivo", acao: "escrever", parte: "Separar e resumir os e-mails" });
    expect(Object.values(ia.estado().trabalhos)[0]?.fase).toBe("permissao");
    expect(readFileSync(join(trabalho, "resumo.md"), "utf8")).toBe("antigo");
    ia.responder(TAREFA.id, pedido!.id, true);
    await promessa;
    expect(readFileSync(join(trabalho, "resumo.md"), "utf8")).toBe("novo");
    expect(eventos(armazem, "entrega")[0]?.texto).toBe("Atualizei o resumo.");
  });

  it("negado: o modelo fica sabendo e entrega sem o arquivo; o cofre do hub nunca é lido", async () => {
    const buscar = modeloComRoteiro(
      [
        { nome: "ler_arquivo", argumentos: { caminho: "~/.hubagentes/chaves.json" } },
        { nome: "ler_arquivo", argumentos: { caminho: "~/fora/planilha.csv" } },
      ],
      (r) => `Resultados: ${r.map((x) => (x.startsWith("Erro") ? "recusado" : "ok")).join(", ")}`,
    );
    const { armazem, ia, casa } = montar(buscar);
    mkdirSync(join(casa, "fora"));
    writeFileSync(join(casa, "fora", "planilha.csv"), "a;b");
    await ia.conectar("groq", "gsk_x");
    abrirExecucao(armazem);
    const [promessa] = ia.rodar();
    const pedido = await pedidoAberto(ia);
    expect(pedido?.caminho).toBe(join("~", "fora", "planilha.csv")); // o cofre nem chegou a perguntar (no Windows, com \)
    ia.responder(TAREFA.id, pedido!.id, false);
    await promessa;
    expect(eventos(armazem, "entrega")[0]?.texto).toBe("Resultados: recusado, recusado");
    const usos = eventos(armazem, "ferramenta");
    expect(usos.map((e) => e.dados?.ok)).toEqual([false, false]);
    expect(usos[0]!.texto).toMatch(/protegida/);
  });

  it("'sempre nesta pasta' autoriza a pasta e a próxima leitura não pergunta", async () => {
    const buscar = modeloComRoteiro([{ nome: "ler_arquivo", argumentos: { caminho: "~/fora/a.txt" } }], () => "ok");
    const { armazem, ia, casa } = montar(buscar);
    mkdirSync(join(casa, "fora"));
    writeFileSync(join(casa, "fora", "a.txt"), "texto");
    await ia.conectar("groq", "gsk_x");
    abrirExecucao(armazem);
    const [promessa] = ia.rodar();
    const pedido = await pedidoAberto(ia);
    ia.responder(TAREFA.id, pedido!.id, true, true);
    await promessa;
    expect(existsSync(join(casa, ".hubagentes", "permissoes.json"))).toBe(true);
    // Lido como JSON: no Windows, as barras do caminho aparecem escapadas no texto (C:\\Users).
    const salvas = JSON.parse(readFileSync(join(casa, ".hubagentes", "permissoes.json"), "utf8")) as { pastas: { caminho: string }[] };
    expect(salvas.pastas.map((x) => x.caminho)).toContain(join(casa, "fora"));
  });
});
