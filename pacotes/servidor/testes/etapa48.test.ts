/**
 * Etapa 48: a conversa completa.
 *
 * - Na página de um projeto, a conversa recebe o contexto dele (a pasta de conhecimento, as tarefas
 *   e as últimas entregas) e fica guardada como conversa daquele projeto.
 * - O recado chega à IA conectada por MCP: no texto da etapa e, se chegou depois que ela começou,
 *   na entrega (que espera uma vez para a IA refazer com ele).
 * - Os arquivos de uma pergunta ficam com ela (o texto e o original no hub), para o "Fazer como
 *   tarefa" levar.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { registrarRecado, type Tarefa } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { Armazem } from "../src/armazem";
import { criarConversas, type IaDaConversa } from "../src/conversa";
import { criarServidorMcp } from "../src/ferramentas";
import type { EntradaDoMotor, MotorDeExecucao } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { contextoDaConversaNoProjeto, criarProjeto, removerProjeto } from "../src/projetos";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

function motorQueAnota(texto = "Está na metade.") {
  const entradas: EntradaDoMotor[] = [];
  const motor: MotorDeExecucao = {
    adaptador: "codex",
    capacidades: { streaming: true, ferramentas: true, parar: true, retomar: true, lacoProprio: true, ajudaColegas: false } as unknown as MotorDeExecucao["capacidades"],
    ferramentas: "nativas",
    async rodar(e) {
      entradas.push(e);
      return { texto, modelo: "gpt-5", ms: 5, usos: [], tokens: { entrada: 100, saida: 20, chamadas: 1 } };
    },
  };
  return { motor, entradas };
}

/** Um projeto "Loja" com o estado escrito, uma tarefa dele já entregue e outra fora dele. */
function projetoComTarefas() {
  const casa = pastaTemporaria();
  const pasta = join(casa, "loja");
  mkdirSync(pasta, { recursive: true });
  const permissoes = criarPermissoes(join(casa, ".dados-hub"), casa);
  const armazem = armazemDeTeste();
  const projeto = criarProjeto(armazem, permissoes, { nome: "Loja", pasta });
  writeFileSync(join(pasta, ".hubagentes", "ESTADO_ATUAL.md"), "---\ntipo: estado\n---\n\n# Estado atual\n\nO catálogo novo está pela metade; falta fotografar a vitrine.\n");
  writeFileSync(join(pasta, ".hubagentes", "decisoes", "2026-12-01-pix.md"), "---\ntipo: decisao\nsituacao: aceita\n---\n\n# Aceitar Pix no balcão\n\nDecidido.\n");
  const r = armazem.retrato();
  const doProjeto: Tarefa = { ...TAREFA, projeto: projeto.id, nome: "Revisar o catálogo" };
  const fora: Tarefa = { ...TAREFA, id: "fora", nome: "Outra coisa" };
  armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [doProjeto, fora] }]);
  const concluida = (id: string, texto: string) => ({
    rodadas: [{ id: `${id}-e1`, numero: 1, gatilho: "manual" as const, iniciada_em: "2026-12-10T10:00:00.000Z", terminada_em: "2026-12-10T10:05:00.000Z", estado: "concluida" as const }],
    eventos: [{ id: `${id}-fim`, em: "2026-12-10T10:05:00.000Z", tipo: "concluida" as const, autor: "sistema", texto: "Concluída.", execucao_id: `${id}-e1`, dados: { saidas: [{ conteudo: texto }] } }],
  });
  armazem.transacao(() => ({
    vidas: { [TAREFA.id]: concluida("t", "Catálogo revisado: 42 produtos com preço em reais."), fora: concluida("f", "Nada a ver com a loja.") } as never,
    resultado: undefined,
  }));
  return { casa, armazem, projeto };
}

function conversasDoProjeto(armazem: Armazem, casa: string, motor: MotorDeExecucao) {
  let n = 0;
  return criarConversas({
    armazem,
    catalogo,
    agora: () => new Date("2026-12-18T10:00:00Z"),
    novoId: () => `c-${++n}`,
    avisar: () => undefined,
    iaDaConversa: (): IaDaConversa => ({ provedor: "codex", modelo: "", chave: "", motor }),
    modelosDe: async () => [],
    agoraNaTarefa: () => undefined,
    contextoDoProjeto: (id) => contextoDaConversaNoProjeto(armazem.retrato(), id, casa)?.contexto,
  });
}

describe("Etapa 48: a conversa na página do projeto", () => {
  it("a IA recebe a pasta de conhecimento, as tarefas e a última entrega; a conversa fica com o projeto", async () => {
    const { casa, armazem, projeto } = projetoComTarefas();
    const { motor, entradas } = motorQueAnota();
    const conversas = conversasDoProjeto(armazem, casa, motor);

    const r = conversas.perguntar({ projetoId: projeto.id, mensagem: "Em que pé está o projeto?" });
    await conversas.terminar();
    const pedido = entradas[0]!.pedido;
    expect(pedido).toContain("## O que já existe (para você se situar)");
    expect(pedido).toContain("Projeto: Loja (pasta ~/loja)");
    expect(pedido).toContain("falta fotografar a vitrine");
    // O título do arquivo não se repete embaixo da seção.
    expect(pedido).not.toMatch(/^# Estado atual$/m);
    expect(pedido).toContain("- Aceitar Pix no balcão");
    expect(pedido).toContain("- Revisar o catálogo: feita (2026-12-10)");
    expect(pedido).toContain("Catálogo revisado: 42 produtos");
    // A tarefa de fora do projeto não entra.
    expect(pedido).not.toContain("Outra coisa");
    expect(pedido).not.toContain("Nada a ver com a loja");
    // Sem ferramentas, como toda conversa (D106).
    expect(entradas[0]!.ferramentas).toEqual([]);

    // Guardada como conversa do projeto: fora da lista do início, na lista do projeto.
    expect(armazem.lerConversa(r.conversaId!)?.projeto).toBe(projeto.id);
    expect(armazem.conversas().map((c) => c.id)).not.toContain(r.conversaId);
    expect(armazem.conversas(30, projeto.id)).toEqual([expect.objectContaining({ id: r.conversaId, projeto: projeto.id, mensagens: 2 })]);

    // Continuando a conversa, vale o projeto dela (mesmo sem mandar de novo).
    conversas.perguntar({ conversaId: r.conversaId, mensagem: "E o que falta?" });
    await conversas.terminar();
    expect(entradas[1]!.pedido).toContain("Projeto: Loja");
    expect(entradas[1]!.pedido).toContain("Pessoa: Em que pé está o projeto?");
  });

  it("um projeto que saiu do hub: a pergunta é recusada, e as conversas dele saem junto", async () => {
    const { casa, armazem, projeto } = projetoComTarefas();
    const { motor } = motorQueAnota();
    const conversas = conversasDoProjeto(armazem, casa, motor);
    expect(() => conversas.perguntar({ projetoId: "nao-existe", mensagem: "Oi?" })).toThrow("Esse projeto não existe mais.");

    const r = conversas.perguntar({ projetoId: projeto.id, mensagem: "Oi?" });
    await conversas.terminar();
    const doInicio = conversas.perguntar({ mensagem: "E no geral?" });
    await conversas.terminar();
    removerProjeto(armazem, projeto.id);
    expect(armazem.lerConversa(r.conversaId!)).toBeUndefined();
    expect(armazem.lerConversa(doInicio.conversaId!)).toBeDefined();
  });

  it("a pasta do projeto sumiu: a conversa segue com as tarefas", () => {
    const { armazem, projeto } = projetoComTarefas();
    armazem.alterarProjetos((r) => ({ projetos: r.espaco.projetos.map((p) => ({ ...p, pasta: join(p.pasta, "sumiu") })), resultado: undefined }));
    const c = contextoDaConversaNoProjeto(armazem.retrato(), projeto.id)!;
    expect(c.contexto).toContain("- Revisar o catálogo: feita");
    expect(c.contexto).not.toContain("vitrine");
  });

  it("os dados de antes (formato 10): as conversas do início continuam lá, sem projeto", () => {
    const pasta = pastaTemporaria();
    const a = new Armazem(pasta);
    a.db.exec("DROP INDEX conversas_projeto; ALTER TABLE conversas DROP COLUMN projeto; PRAGMA user_version = 10");
    a.db
      .prepare("INSERT INTO conversas (id, titulo, criada_em, atualizada_em, mensagens) VALUES (?, ?, ?, ?, ?)")
      .run("velha", "Uma pergunta", "2026-12-17T10:00:00.000Z", "2026-12-17T10:00:00.000Z", JSON.stringify([{ id: "m1", em: "2026-12-17T10:00:00.000Z", autor: "voce", texto: "Oi" }]));
    a.db.close();
    const b = new Armazem(pasta);
    expect(b.conversas()).toEqual([{ id: "velha", titulo: "Uma pergunta", criada_em: "2026-12-17T10:00:00.000Z", atualizada_em: "2026-12-17T10:00:00.000Z", mensagens: 1 }]);
    expect(b.lerConversa("velha")?.projeto).toBeUndefined();
    b.db.close();
  });
});

describe("Etapa 48: o recado chega à IA conectada por MCP", () => {
  async function conectar(armazem: Armazem) {
    const [doCliente, doServidor] = InMemoryTransport.createLinkedPair();
    await criarServidorMcp({ armazem, catalogo, urlHud: "http://localhost:4321", pastaSaidas: pastaTemporaria() }).connect(doServidor);
    const cliente = new Client({ name: "cliente-de-teste", version: "1.0.0" });
    await cliente.connect(doCliente);
    return async (nome: string, args: Record<string, unknown> = {}) => {
      const r = await cliente.callTool({ name: nome, arguments: args });
      return (r.content as { text: string }[]).map((c) => c.text).join("\n");
    };
  }
  /** O que o hub faz com o recado do HUD (ia.recado), sem uma IA do hub rodando. */
  function mandarRecado(armazem: Armazem, texto: string) {
    armazem.transacao((r) => {
      const tarefa = r.espaco.tarefas.find((t) => t.id === "emails")!;
      const ctx = { agora: new Date(), novoId: () => crypto.randomUUID(), catalogo, tarefa, caderno: r.espaco.caderno };
      return { vidas: { emails: registrarRecado(r.vidas.emails!, ctx, texto, "triagem") }, resultado: undefined };
    });
  }

  it("a entrega espera uma vez, a IA lê o recado e entrega de novo; a etapa seguinte já vem com ele", async () => {
    const armazem = armazemDeTeste();
    const chamar = await conectar(armazem);
    let texto = await chamar("iniciar_execucao", { tarefa: "emails", material: { "e-mails do dia": "1) Colégio: 200 cadernos." } });
    expect(texto).toContain("## Etapa: Separar e resumir os e-mails");
    expect(texto).not.toContain("Recados da pessoa");

    // Enquanto a IA faz a etapa, a pessoa manda um recado no HUD.
    mandarRecado(armazem, "Use só os urgentes");
    expect(await chamar("proxima_etapa", { tarefa: "emails" })).toContain("## Recados da pessoa durante esta execução\nA pessoa mandou");

    texto = await chamar("entregar_etapa", { tarefa: "emails", resultado: "Todos os e-mails resumidos." });
    expect(texto).toContain("A entrega ainda não foi registrada: a pessoa mandou um recado enquanto você fazia esta etapa.");
    expect(texto).toContain("1. Use só os urgentes");
    let eventos = armazem.retrato().vidas.emails!.eventos;
    expect(eventos.some((e) => e.tipo === "entrega")).toBe(false);
    expect(eventos.at(-1)).toMatchObject({ tipo: "nota", autor: "sistema", texto: "A IA recebeu o seu recado e refaz a entrega com ele.", no_id: "triagem" });

    // Na segunda vez, a entrega vale; a etapa seguinte traz os recados da execução.
    texto = await chamar("entregar_etapa", { tarefa: "emails", resultado: "Urgente: Colégio." });
    expect(texto).toContain("## Etapa: Rascunhar as respostas");
    expect(texto).toContain("1. Use só os urgentes");
    eventos = armazem.retrato().vidas.emails!.eventos;
    expect(eventos.filter((e) => e.tipo === "entrega").map((e) => e.texto)).toEqual(["Urgente: Colégio."]);

    // O recado de antes não segura a etapa seguinte.
    texto = await chamar("entregar_etapa", { tarefa: "emails", resultado: "Rascunhos." });
    expect(texto).not.toContain("A entrega ainda não foi registrada");
  });
});

describe("Etapa 48: os arquivos da pergunta ficam com ela", () => {
  const original = { id: "b".repeat(64), tamanho: 40 };

  it("no início e na tarefa: o texto e o original; a IA recebe o texto pelo material", async () => {
    const armazem = armazemDeTeste();
    const { motor, entradas } = motorQueAnota("São as vendas por dia.");
    let n = 0;
    const conversas = criarConversas({
      armazem,
      catalogo,
      agora: () => new Date("2026-12-18T10:00:00Z"),
      novoId: () => `a-${++n}`,
      avisar: () => undefined,
      iaDaConversa: (): IaDaConversa => ({ provedor: "codex", modelo: "", chave: "", motor }),
      modelosDe: async () => [],
      agoraNaTarefa: () => undefined,
    });
    const arquivos = [{ nome: "vendas.csv", texto: "dia;total\n1;100", original }, { nome: "falso", original: { id: "x", tamanho: 1 } }];
    const material = "O que tem aqui?\n\n### Arquivo anexado: vendas.csv\n\ndia;total\n1;100";

    const r = conversas.perguntar({ mensagem: "O que tem aqui?", material, anexos: ["vendas.csv", "falso"], arquivos });
    await conversas.terminar();
    expect(entradas[0]!.pedido).toContain("dia;total");
    const guardada = armazem.lerConversa(r.conversaId!)!.mensagens[0]!;
    expect(guardada).toMatchObject({ autor: "voce", anexos: ["vendas.csv"], arquivos: [{ nome: "vendas.csv", texto: "dia;total\n1;100", original }] });

    conversas.perguntar({ tarefaId: TAREFA.id, mensagem: "O que tem aqui?", material, arquivos });
    await conversas.terminar();
    const pergunta = armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "pergunta")!;
    expect(pergunta.dados).toEqual({ anexos: ["vendas.csv"], arquivos: [{ nome: "vendas.csv", texto: "dia;total\n1;100", original }] });

    // Sem os arquivos (um HUD antigo), os nomes continuam como antes.
    const antigo = conversas.perguntar({ mensagem: "E este?", anexos: ["outro.txt"] });
    await conversas.terminar();
    const semArquivos = armazem.lerConversa(antigo.conversaId!)!.mensagens[0]!;
    expect(semArquivos.anexos).toEqual(["outro.txt"]);
    expect(semArquivos.arquivos).toBeUndefined();
  });
});
