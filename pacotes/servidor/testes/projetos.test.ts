import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, lerPropriedades, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import {
  caminhoDoDocumento,
  criarProjeto,
  decidirProposta,
  gravarDocumento,
  hashDe,
  lerDocumento,
  listarDocumentos,
  proporMudanca,
  removerProjeto,
  renomearProjeto,
} from "../src/projetos";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

/** Uma casa de mentira com a pasta do projeto, e as permissões dela. */
function ambiente() {
  const casa = pastaTemporaria();
  const pasta = join(casa, "projetos", "loja");
  mkdirSync(pasta, { recursive: true });
  const permissoes = criarPermissoes(join(casa, ".dados-hub"), casa);
  return { casa, pasta, permissoes, armazem: armazemDeTeste() };
}

const conhecimento = (pasta: string, ...resto: string[]) => join(pasta, ".hubagentes", ...resto);

describe("criar um projeto", () => {
  it("autoriza a pasta, monta a .hubagentes e guarda no hub", () => {
    const { pasta, permissoes, armazem } = ambiente();
    const p = criarProjeto(armazem, permissoes, { nome: "Loja Nova", pasta: "~/projetos/loja" });
    expect(p).toMatchObject({ id: "loja-nova", nome: "Loja Nova", pasta, propostas: [] });
    expect(armazem.retrato().espaco.projetos).toEqual([p]);
    expect(readdirSync(conhecimento(pasta)).sort()).toEqual(["CONVENCOES.md", "ESTADO_ATUAL.md", "PROJETO.md", "decisoes"]);
    expect(lerPropriedades(readFileSync(conhecimento(pasta, "PROJETO.md"), "utf8")).propriedades).toMatchObject({ tipo: "projeto", projeto: "Loja Nova" });
    expect(permissoes.pastas()).toEqual([expect.objectContaining({ caminho: pasta, escrita: true })]);
    expect(permissoes.decidir("escrever", join(pasta, "novo.md")).tipo).toBe("permitir");
  });

  it("nasce de uma pasta que já tinha documentos, sem mexer neles", () => {
    const { pasta, permissoes, armazem } = ambiente();
    mkdirSync(conhecimento(pasta), { recursive: true });
    writeFileSync(conhecimento(pasta, "PROJETO.md"), "# Meu projeto de antes\n");
    criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    expect(readFileSync(conhecimento(pasta, "PROJETO.md"), "utf8")).toBe("# Meu projeto de antes\n");
    expect(existsSync(conhecimento(pasta, "ESTADO_ATUAL.md"))).toBe(true);
  });

  it("mantém a marca de projeto de código de uma pasta já autorizada", () => {
    const { pasta, permissoes, armazem } = ambiente();
    permissoes.autorizar(pasta, false, true);
    criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    expect(permissoes.pastas()[0]).toMatchObject({ codigo: true, escrita: true });
  });

  it("recusa caminho relativo, pasta que não existe, pasta repetida e pasta protegida", () => {
    const { casa, pasta, permissoes, armazem } = ambiente();
    expect(() => criarProjeto(armazem, permissoes, { nome: "X", pasta: "projetos/loja" })).toThrow(/caminho completo/);
    expect(() => criarProjeto(armazem, permissoes, { nome: "X", pasta: join(casa, "nada") })).toThrow(/não é uma pasta/);
    expect(() => criarProjeto(armazem, permissoes, { nome: "", pasta })).toThrow(/nome/);
    criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    expect(() => criarProjeto(armazem, permissoes, { nome: "Outra", pasta })).toThrow(/já é o projeto "Loja"/);
    mkdirSync(join(casa, ".ssh"));
    expect(() => criarProjeto(armazem, permissoes, { nome: "Chaves", pasta: join(casa, ".ssh") })).toThrow(/protegidos/);
    expect(armazem.retrato().espaco.projetos).toHaveLength(1);
  });

  it("renomeia e remove (a pasta fica no computador)", () => {
    const { pasta, permissoes, armazem } = ambiente();
    const p = criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    expect(renomearProjeto(armazem, p.id, "  Loja 2 ").nome).toBe("Loja 2");
    removerProjeto(armazem, p.id);
    expect(armazem.retrato().espaco.projetos).toEqual([]);
    expect(existsSync(conhecimento(pasta, "PROJETO.md"))).toBe(true);
  });

  it("o painel não escreve os projetos, e importar um espaço não os apaga", () => {
    const { pasta, permissoes, armazem } = ambiente();
    criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    const r = armazem.retrato();
    const { recusadas } = armazem.aplicar([{ secao: "projetos", base: r.revisoes.projetos ?? 0, valor: [] }]);
    expect(recusadas).toEqual(["projetos"]);
    armazem.substituir({ versao: 2, caderno: r.espaco.caderno, tarefas: [] });
    expect(armazem.retrato().espaco.projetos.map((p) => p.nome)).toEqual(["Loja"]);
  });
});

describe("os documentos", () => {
  it("lista na ordem (visão geral, estado, convenções, decisões novas primeiro) e marca as cópias de conflito", () => {
    const { pasta, permissoes, armazem } = ambiente();
    const p = criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    writeFileSync(conhecimento(pasta, "decisoes", "2026-11-01-a.md"), "# Antiga\n");
    writeFileSync(conhecimento(pasta, "decisoes", "2026-12-01-b.md"), "# Nova\n");
    writeFileSync(conhecimento(pasta, "notas.md"), "# Notas\n");
    writeFileSync(conhecimento(pasta, "PROJETO.conflito-20261201-120000.md"), "# Cópia\n");
    writeFileSync(conhecimento(pasta, "imagem.png"), "x");
    const docs = listarDocumentos(p);
    expect(docs.map((d) => d.caminho)).toEqual([
      "PROJETO.md",
      "ESTADO_ATUAL.md",
      "CONVENCOES.md",
      "notas.md",
      "PROJETO.conflito-20261201-120000.md",
      "decisoes/2026-12-01-b.md",
      "decisoes/2026-11-01-a.md",
    ]);
    expect(docs.find((d) => d.caminho === "decisoes/2026-12-01-b.md")?.titulo).toBe("Nova");
    expect(docs.filter((d) => d.conflito).map((d) => d.caminho)).toEqual(["PROJETO.conflito-20261201-120000.md"]);
  });

  it("não sai da .hubagentes nem grava o que não é .md", () => {
    const { pasta } = ambiente();
    for (const ruim of ["../x.md", "/etc/x.md", "decisoes/../../x.md", "x.txt", "", "C:/x.md"]) {
      expect(() => caminhoDoDocumento({ pasta }, ruim), ruim).toThrow();
    }
    expect(caminhoDoDocumento({ pasta }, "decisoes/a.md")).toBe(conhecimento(pasta, "decisoes", "a.md"));
  });

  it("gravar por cima de uma edição de fora vira cópia de conflito, e o original fica", () => {
    const { pasta, permissoes, armazem } = ambiente();
    const p = criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    const lido = lerDocumento(p, "ESTADO_ATUAL.md")!;
    writeFileSync(conhecimento(pasta, "ESTADO_ATUAL.md"), "editado no outro programa");
    const g = gravarDocumento(p, "ESTADO_ATUAL.md", "texto do hub", lido.hash, new Date("2026-12-01T12:30:05Z"));
    expect(g.conflito).toBe(conhecimento(pasta, "ESTADO_ATUAL.conflito-20261201-123005.md"));
    expect(readFileSync(conhecimento(pasta, "ESTADO_ATUAL.md"), "utf8")).toBe("editado no outro programa");
    expect(readFileSync(g.conflito!, "utf8")).toBe("texto do hub");
    // Com a base certa, grava no original.
    const agora = lerDocumento(p, "ESTADO_ATUAL.md")!;
    expect(gravarDocumento(p, "ESTADO_ATUAL.md", "junto", agora.hash).conflito).toBeUndefined();
    // Arquivo novo: base null; se apareceu no meio do caminho, também é conflito.
    expect(gravarDocumento(p, "novo.md", "a", null).conflito).toBeUndefined();
    expect(gravarDocumento(p, "novo.md", "b", null).conflito).toBeDefined();
  });
});

describe("as propostas", () => {
  it("aceitar grava; descartar só tira da lista; a mesma tarefa refazendo troca a anterior", () => {
    const { pasta, permissoes, armazem } = ambiente();
    const p = criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    const base = lerDocumento(p, "PROJETO.md")!.hash;
    proporMudanca(armazem, p.id, { documento: "PROJETO.md", conteudo: "v1", motivo: "", autor: "assistente-geral", tarefa_id: "t", base });
    const segunda = proporMudanca(armazem, p.id, { documento: "PROJETO.md", conteudo: "v2", motivo: "objetivo novo", autor: "assistente-geral", tarefa_id: "t", base });
    const terceira = proporMudanca(armazem, p.id, { documento: "decisoes/2026-12-01-x.md", conteudo: "# X", motivo: "", autor: "assistente-geral", tarefa_id: "t", base: null });
    expect(armazem.retrato().espaco.projetos[0]!.propostas.map((x) => x.conteudo)).toEqual(["v2", "# X"]);

    expect(decidirProposta(armazem, p.id, segunda.id, true)).toMatchObject({ aceita: true, caminho: conhecimento(pasta, "PROJETO.md") });
    expect(readFileSync(conhecimento(pasta, "PROJETO.md"), "utf8")).toBe("v2");
    expect(decidirProposta(armazem, p.id, terceira.id, false)).toEqual({ aceita: false });
    expect(existsSync(conhecimento(pasta, "decisoes", "2026-12-01-x.md"))).toBe(false);
    expect(armazem.retrato().espaco.projetos[0]!.propostas).toEqual([]);
    expect(() => decidirProposta(armazem, p.id, segunda.id, true)).toThrow(/já foi decidida/);
  });

  it("aceitar depois de uma edição de fora não apaga a edição", () => {
    const { pasta, permissoes, armazem } = ambiente();
    const p = criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
    const proposta = proporMudanca(armazem, p.id, { documento: "PROJETO.md", conteudo: "da IA", motivo: "", autor: "assistente-geral", base: hashDe(readFileSync(conhecimento(pasta, "PROJETO.md"))) });
    writeFileSync(conhecimento(pasta, "PROJETO.md"), "da pessoa");
    const r = decidirProposta(armazem, p.id, proposta.id, true);
    expect(r).toMatchObject({ aceita: true, conflito: expect.stringMatching(/PROJETO\.conflito-\d{8}-\d{6}\.md$/) });
    expect(readFileSync(conhecimento(pasta, "PROJETO.md"), "utf8")).toBe("da pessoa");
  });
});

/** Um modelo de mentira que segue um roteiro de ferramentas; `antes` roda antes de cada chamada. */
function modeloComRoteiro(roteiro: { nome: string; argumentos: Record<string, unknown>; antes?: () => void }[]) {
  const sistemas: string[] = [];
  const oferecidas: string[][] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as { messages: { role: string; content: string | null }[]; tools?: { function: { name: string } }[] };
    // O teste de conexão (conectar) não é a etapa: responde "pronto" e não entra na conta.
    if (!corpo.tools || corpo.tools.some((t) => t.function.name === "verificar")) {
      return Response.json({ model: "openai/gpt-oss-120b", choices: [{ message: { content: "pronto" } }] });
    }
    sistemas.push(String(corpo.messages[0]?.content));
    oferecidas.push(corpo.tools.map((t) => t.function.name));
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    const passo = roteiro[resultados.length];
    if (passo) {
      passo.antes?.();
      return Response.json({
        model: "openai/gpt-oss-120b",
        choices: [{ message: { content: null, tool_calls: [{ id: `c${resultados.length}`, type: "function", function: { name: passo.nome, arguments: JSON.stringify(passo.argumentos) } }] } }],
      });
    }
    return Response.json({ model: "openai/gpt-oss-120b", choices: [{ message: { content: `Feito. Ferramentas: ${resultados.join(" | ")}` } }] });
  }) as typeof fetch;
  return { buscar, sistemas, oferecidas };
}

/** O hub com um projeto e a tarefa da papelaria dentro dele, com a execução aberta. */
async function etapaNoProjeto(roteiro: Parameters<typeof modeloComRoteiro>[0] | ((pasta: string) => Parameters<typeof modeloComRoteiro>[0]), noProjeto = true) {
  const { pasta, permissoes, armazem } = ambiente();
  const p = criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
  writeFileSync(conhecimento(pasta, "CONVENCOES.md"), "---\ntipo: convencoes\n---\n\n# Convenções\n\n- Valores sempre em R$.\n");
  if (noProjeto) {
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [{ ...TAREFA, projeto: p.id }] }]);
  }
  const { buscar, sistemas, oferecidas } = modeloComRoteiro(typeof roteiro === "function" ? roteiro(pasta) : roteiro);
  const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes, pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0] });
  await ia.conectar("groq", "gsk_x");
  let n = 0;
  armazem.transacao((r) => {
    const tarefa = r.espaco.tarefas[0]!;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno };
    return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Organize os pedidos.") }, resultado: undefined };
  });
  await Promise.all(ia.rodar());
  return { armazem, pasta, projeto: p, sistemas, oferecidas };
}

const usos = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.tipo === "ferramenta");

describe("a parte na tarefa de um projeto", () => {
  it("recebe a pasta de conhecimento nas instruções, atualiza o estado e propõe uma decisão", async () => {
    const { armazem, pasta, sistemas } = await etapaNoProjeto([
      { nome: "atualizar_projeto", argumentos: { documento: "estado", conteudo: "# Estado atual\n\n## Em andamento\n\n- Pedidos organizados" } },
      { nome: "atualizar_projeto", argumentos: { documento: "decisao", titulo: "Planilha única de pedidos", conteudo: "Todos os pedidos numa planilha só.", motivo: "evitar duplicidade" } },
    ]);
    expect(sistemas[0]).toContain("## O projeto: Loja");
    expect(sistemas[0]).toContain("- Valores sempre em R$.");
    expect(sistemas[0]).toContain("atualizar_projeto");
    const estado = readFileSync(conhecimento(pasta, "ESTADO_ATUAL.md"), "utf8");
    expect(estado).toContain("- Pedidos organizados");
    expect(lerPropriedades(estado).propriedades).toMatchObject({ tipo: "estado", projeto: "Loja" });
    const [proposta] = armazem.retrato().espaco.projetos[0]!.propostas;
    expect(proposta).toMatchObject({ documento: expect.stringMatching(/^decisoes\/\d{4}-\d{2}-\d{2}-planilha-unica-de-pedidos\.md$/), motivo: "evitar duplicidade", autor: "assistente-geral", tarefa_id: TAREFA.id, base: null });
    expect(proposta!.conteudo).toContain("# Planilha única de pedidos");
    expect(existsSync(conhecimento(pasta, proposta!.documento))).toBe(false); // só depois de aceita
    const [primeiro, segundo] = usos(armazem);
    expect(primeiro).toMatchObject({ texto: "Atualizou .hubagentes/ESTADO_ATUAL.md", dados: expect.objectContaining({ ok: true, arquivo: conhecimento(pasta, "ESTADO_ATUAL.md"), projeto: "loja" }) });
    expect(segundo!.texto).toBe('Propôs a decisão "Planilha única de pedidos"');
    expect(segundo!.dados?.arquivo).toBeUndefined();
  });

  it("a edição de fora no meio da etapa não se perde", async () => {
    const { armazem, pasta } = await etapaNoProjeto((p) => [
      {
        nome: "atualizar_projeto",
        argumentos: { documento: "estado", conteudo: "# Estado\n\n- do agente" },
        antes: () => writeFileSync(conhecimento(p, "ESTADO_ATUAL.md"), "a pessoa editou agora"),
      },
    ]);
    expect(readFileSync(conhecimento(pasta, "ESTADO_ATUAL.md"), "utf8")).toBe("a pessoa editou agora");
    const copia = readdirSync(conhecimento(pasta)).find((n) => n.startsWith("ESTADO_ATUAL.conflito-"));
    expect(copia).toBeDefined();
    expect(readFileSync(conhecimento(pasta, copia!), "utf8")).toContain("- do agente");
    const [uso] = usos(armazem);
    expect(uso!.texto).toMatch(/tinha mudado por fora/);
    expect(uso!.dados?.arquivo).toBe(conhecimento(pasta, copia!));
    // A entrega diz ao modelo o que aconteceu (ele segue o trabalho).
    expect(armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega")?.texto).toMatch(/para não apagar essa edição/);
  });

  it("não deixa salvar dentro da .hubagentes por fora do atualizar_projeto", async () => {
    const { armazem, pasta } = await etapaNoProjeto([{ nome: "salvar_arquivo", argumentos: { caminho: "~/projetos/loja/.hubagentes/PROJETO.md", conteudo: "por cima" } }]);
    const [uso] = usos(armazem);
    expect(uso).toMatchObject({ dados: expect.objectContaining({ ferramenta: "salvar_arquivo", ok: false }) });
    expect(uso!.texto).toMatch(/use atualizar_projeto/);
    expect(readFileSync(conhecimento(pasta, "PROJETO.md"), "utf8")).not.toBe("por cima");
  });

  it("tarefa sem projeto não recebe a nota nem a ferramenta", async () => {
    const { sistemas, oferecidas, pasta } = await etapaNoProjeto([{ nome: "atualizar_projeto", argumentos: { documento: "estado", conteudo: "x" } }], false);
    expect(sistemas[0]).not.toContain("## O projeto");
    expect(oferecidas[0]).not.toContain("atualizar_projeto");
    expect(readFileSync(conhecimento(pasta, "ESTADO_ATUAL.md"), "utf8")).not.toContain("\nx\n");
  });
});

const abertos: ServidorHub[] = [];
afterEach(async () => {
  await Promise.all(abertos.splice(0).map((s) => s.fechar()));
});

describe("as rotas dos projetos", () => {
  it("cria, lista os documentos, aceita uma proposta e remove", async () => {
    const { casa, pasta, permissoes, armazem } = ambiente();
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), permissoes, cofre: criarCofre(pastaTemporaria(), "arquivo") });
    abertos.push(hub);
    const post = (caminho: string, corpo: unknown = {}) =>
      fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });

    const ruim = await post("/api/projetos", { nome: "Loja", pasta: join(casa, "nada") });
    expect(ruim.status).toBe(400);
    expect(((await ruim.json()) as { erro: string }).erro).toMatch(/não é uma pasta/);

    const criado = (await (await post("/api/projetos", { nome: "Loja", pasta })).json()) as { projeto: { id: string } };
    expect(criado.projeto.id).toBe("loja");
    const docs = (await (await fetch(`${hub.url}/api/projetos/loja/documentos`)).json()) as { existe: boolean; documentos: { caminho: string; absoluto: string }[] };
    expect(docs.existe).toBe(true);
    expect(docs.documentos.map((d) => d.caminho)).toEqual(["PROJETO.md", "ESTADO_ATUAL.md", "CONVENCOES.md"]);
    // O visualizador abre o documento pela rota de sempre (a pasta do projeto está autorizada).
    const aberto = (await (await fetch(`${hub.url}/api/arquivo?caminho=${encodeURIComponent(docs.documentos[0]!.absoluto)}`)).json()) as { texto: string };
    expect(aberto.texto).toContain("# Loja");

    const proposta = proporMudanca(armazem, "loja", { documento: "CONVENCOES.md", conteudo: "# Convenções\n\n- R$", motivo: "", autor: "assistente-geral", base: lerDocumento({ pasta }, "CONVENCOES.md")!.hash });
    const aceita = (await (await post(`/api/projetos/loja/propostas/${proposta.id}/aceitar`)).json()) as { aceita: boolean; curto: string };
    expect(aceita).toMatchObject({ aceita: true, curto: expect.stringContaining("CONVENCOES.md") });
    expect(readFileSync(conhecimento(pasta, "CONVENCOES.md"), "utf8")).toBe("# Convenções\n\n- R$");
    expect((await post(`/api/projetos/loja/propostas/${proposta.id}/aceitar`)).status).toBe(400);

    expect((await post("/api/projetos/loja/renomear", { nome: "Loja 2" })).status).toBe(200);
    expect((await post("/api/projetos/loja/remover")).status).toBe(200);
    expect((await fetch(`${hub.url}/api/projetos/loja/documentos`)).status).toBe(404);
  });
});
