import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, afterEach } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { auditoria, categoriaDaFerramenta, montarConexoes, registroDeFerramentas } from "../src/conexoes";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { mudarConfig } from "../src/integracoes";
import { criarClientesMcp } from "../src/mcp-cliente";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

function ambiente(esperando: Record<string, number> = {}) {
  const armazem = armazemDeTeste();
  const cofre = criarCofre(pastaTemporaria(), "arquivo");
  const casa = pastaTemporaria();
  const permissoes = criarPermissoes(join(casa, ".dados"), casa);
  const mcp = criarClientesMcp(pastaTemporaria());
  return { armazem, cofre, permissoes, casa, opcoes: { armazem, catalogo, cofre, permissoes, mcp, esperando: () => esperando } };
}

const por = <T extends { id: string }>(lista: T[], id: string) => lista.find((x) => x.id === id)!;

describe("as conexões (Etapa 20)", () => {
  it("sem nada conectado: cada uma diz o estado, o motivo e o que fazer", async () => {
    const { opcoes } = ambiente();
    const c = await montarConexoes(opcoes);
    expect(c.map((x) => x.id)).toEqual(["email", "busca", "github", "pastas"]);
    expect(por(c, "email")).toMatchObject({ conectada: false, diagnostico: { estado: "desconectada", onde: "ferramentas" } });
    // D82: a conexão diz as tarefas que a usam (a parte de respostas da papelaria escreve e-mails).
    expect(por(c, "email").tarefas).toEqual(["E-mails do dia"]);
    expect(por(c, "email").diagnostico.motivo).toBe('A conta de e-mail não está conectada: "E-mails do dia" entrega o texto como rascunho.');
    expect(por(c, "busca")).toMatchObject({ conectada: true, diagnostico: { estado: "conectada" } });
    expect(por(c, "github").diagnostico.estado).toBe("desconectada");
    expect(por(c, "pastas")).toMatchObject({ conectada: false, diagnostico: { estado: "sem_permissao_hub" } });
  });

  it("conectada com pedidos esperando: precisa aprovar; o Google sem gmail.send: falta permissão do serviço", async () => {
    const { opcoes, armazem, cofre, permissoes, casa } = ambiente({ enviar_email: 2, salvar_arquivo: 1 });
    mudarConfig(armazem.pasta, { email: { host: "smtp.x", porta: 465, seguro: true, usuario: "ana@x.com" } });
    cofre.guardar("email", "senha");
    mkdirSync(join(casa, "Trabalho"));
    permissoes.autorizar(join(casa, "Trabalho"), true);
    let c = await montarConexoes(opcoes);
    expect(por(c, "email")).toMatchObject({ conectada: true, conta: "ana@x.com", diagnostico: { estado: "precisa_aprovar", motivo: "2 pedidos de envio de e-mail esperam a sua aprovação." } });
    expect(por(c, "pastas").diagnostico.estado).toBe("precisa_aprovar");
    expect(por(c, "pastas").permissoes[0]).toMatch(/Trabalho: ler e criar$/);

    mudarConfig(armazem.pasta, { email: { host: "smtp.gmail.com", porta: 465, seguro: true, usuario: "ana@gmail.com", tipo: "google" } });
    c = await montarConexoes({ ...opcoes, esperando: () => ({}), escoposGoogle: () => ["openid", "email"] });
    expect(por(c, "email")).toMatchObject({ nome: "E-mail (Google)", diagnostico: { estado: "falta_permissao_servico" } });
    c = await montarConexoes({ ...opcoes, esperando: () => ({}), escoposGoogle: () => ["openid", "https://www.googleapis.com/auth/gmail.send"] });
    expect(por(c, "email")).toMatchObject({ permissoes: ["openid", "gmail.send"], diagnostico: { estado: "conectada" } });
  });

  it("o registro das ferramentas tem a categoria e quem usa", async () => {
    const { opcoes } = ambiente();
    const r = await registroDeFerramentas(opcoes);
    expect(por(r, "terminal").categoria).toBe("destrutiva");
    expect(por(r, "enviar_email")).toMatchObject({ categoria: "envio", origem: "hub" });
    expect(por(r, "salvar_arquivo").categoria).toBe("escrita");
    expect(por(r, "ler_arquivo").categoria).toBe("leitura");
    expect(por(r, "enviar_email").tarefas).toEqual(["E-mails do dia"]);
    expect(por(r, "editar_codigo").tarefas).toEqual([]);
    expect(categoriaDaFerramenta("mcp__notion__criar")).toBe("envio");
    expect(por(r, "buscar_web").categoria).toBe("leitura");
  });
});

function comUsos(armazem: Armazem) {
  const em = new Date().toISOString();
  // A etapa de cada parte começa com o título dela; as ferramentas vêm depois, na mesma etapa.
  const etapa = (id: string, no_id: string, autor: string, titulo: string) => ({ id, em, tipo: "etapa" as const, autor, texto: titulo, execucao_id: "x1", no_id, dados: { titulo } });
  const ev = (id: string, ferramenta: string, ok: boolean, no_id: string, autor: string, permissao?: unknown) => ({
    id,
    em,
    tipo: "ferramenta" as const,
    autor,
    texto: `${ferramenta} ${ok ? "ok" : "falhou"}`,
    execucao_id: "x1",
    no_id,
    dados: { ferramenta, ok, ...(permissao ? { permissao } : {}) },
  });
  const eventos = [
    etapa("e1", "respostas", "assistente-geral", "Rascunhar as respostas"),
    etapa("e2", "financeiro", "analista-dados", "Listar pedidos e cobranças"),
    ev("1", "ler_arquivo", true, "respostas", "assistente-geral"),
    ev("2", "enviar_email", false, "respostas", "assistente-geral", { resposta: false }),
    ev("3", "salvar_arquivo", true, "financeiro", "analista-dados", { resposta: "antes" }),
  ];
  armazem.transacao(() => ({ vidas: { [TAREFA.id]: { eventos, rodadas: [] } }, resultado: undefined }));
}

describe("a auditoria", () => {
  it("lista as chamadas, com filtro e com a permissão", () => {
    const { armazem } = ambiente();
    comUsos(armazem);
    const todas = auditoria(armazem);
    expect(todas).toHaveLength(3);
    expect(auditoria(armazem, { resultado: "falhou" })).toEqual([
      expect.objectContaining({ ferramenta: "enviar_email", categoria: "envio", permissao: "negada", parte: "Rascunhar as respostas", tarefa: "E-mails do dia" }),
    ]);
    expect(auditoria(armazem, { ferramenta: "salvar_arquivo" })).toEqual([expect.objectContaining({ parte: "Listar pedidos e cobranças", permissao: "antes", categoria: "escrita" })]);
    expect(auditoria(armazem, { tarefa: TAREFA.id })).toHaveLength(3);
    expect(auditoria(armazem, { tarefa: "outra" })).toHaveLength(0);
  });
});

const abertos: ServidorHub[] = [];
afterEach(async () => {
  await Promise.all(abertos.splice(0).map((s) => s.fechar()));
});

describe("as rotas das conexões", () => {
  it("lista, testa o GitHub e as pastas, e a auditoria filtra", async () => {
    const { armazem, cofre, permissoes, casa } = ambiente();
    comUsos(armazem);
    cofre.guardar("github_api", "ghp_x");
    mkdirSync(join(casa, "Docs"));
    permissoes.autorizar(join(casa, "Docs"), false);
    const buscar = (async (url: string | URL | Request) => (String(url).endsWith("/user") ? Response.json({ login: "ana" }) : new Response("?", { status: 404 }))) as typeof fetch;
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), permissoes, cofre, buscar });
    abertos.push(hub);
    const lista = (await (await fetch(`${hub.url}/api/conexoes`)).json()) as { conexoes: { id: string; conectada: boolean }[]; ferramentas: { id: string }[] };
    expect(lista.conexoes.find((c) => c.id === "github")?.conectada).toBe(true);
    expect(lista.ferramentas.length).toBeGreaterThan(10);
    const testar = async (id: string) => (await (await fetch(`${hub.url}/api/conexoes/${id}/testar`, { method: "POST" })).json()) as { ok: boolean; detalhe: string };
    expect(await testar("github")).toEqual({ ok: true, detalhe: "O GitHub respondeu: conta ana." });
    expect(await testar("pastas")).toEqual({ ok: true, detalhe: "1 pasta(s) no lugar." });
    expect(await testar("email")).toMatchObject({ ok: false, detalhe: "A conta de e-mail não está conectada." });
    const aud = (await (await fetch(`${hub.url}/api/auditoria?resultado=falhou`)).json()) as { linhas: { ferramenta: string }[] };
    expect(aud.linhas.map((l) => l.ferramenta)).toEqual(["enviar_email"]);
  });
});
