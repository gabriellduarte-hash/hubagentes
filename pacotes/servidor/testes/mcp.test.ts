import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarServidorMcp } from "../src/ferramentas";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

/** Um cliente MCP de verdade, ligado ao servidor em memória. */
async function conectar(armazem: Armazem, pastaSaidas = pastaTemporaria()) {
  const [doCliente, doServidor] = InMemoryTransport.createLinkedPair();
  await criarServidorMcp({ armazem, catalogo, urlHud: "http://localhost:4321", pastaSaidas }).connect(doServidor);
  const cliente = new Client({ name: "cliente-de-teste", version: "1.0.0" });
  await cliente.connect(doCliente);
  const chamar = async (nome: string, args: Record<string, unknown> = {}) => {
    const r = await cliente.callTool({ name: nome, arguments: args });
    return { texto: (r.content as { text: string }[]).map((c) => c.text).join("\n"), erro: r.isError === true };
  };
  return { cliente, chamar };
}

const EMAILS = "1) Colégio: 200 cadernos.\n2) Márcia: boleto de R$ 1.840,00.\n3) Juliana: troca de mochila.";

describe("ferramentas MCP", () => {
  it("anuncia as ferramentas e as instruções de uso", async () => {
    const { cliente } = await conectar(armazemDeTeste());
    const { tools } = await cliente.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "abrir_hud",
      "anotar",
      "cancelar_execucao",
      "decidir_aprovacao",
      "entregar_etapa",
      "enviar_material",
      "iniciar_execucao",
      "listar_tarefas",
      "proxima_etapa",
      "usar_skill",
      "ver_registro",
      "ver_tarefa",
    ]);
    expect(tools.find((t) => t.name === "proxima_etapa")?.annotations?.readOnlyHint).toBe(true);
    expect(cliente.getInstructions()).toContain("Nunca aprove por conta própria");
  });

  it("lista as tarefas com material e partes", async () => {
    const { chamar } = await conectar(armazemDeTeste());
    const { texto } = await chamar("listar_tarefas");
    expect(texto).toContain('- "E-mails do dia" (id: emails): Triagem e respostas');
    expect(texto).toContain('Material de entrada: "E-mails do dia"');
    expect(texto).toContain("Partes: Separar e resumir os e-mails; Rascunhar as respostas; Listar pedidos e cobranças");
  });

  it("conduz uma execução inteira: etapas, aprovação, ajuste e resultados", async () => {
    const armazem = armazemDeTeste();
    const pastaSaidas = pastaTemporaria();
    const { chamar } = await conectar(armazem, pastaSaidas);

    let r = await chamar("iniciar_execucao", { tarefa: "e-mails", material: { "e-mails do dia": EMAILS } });
    expect(r.erro).toBe(false);
    expect(r.texto).toContain("## Etapa: Separar e resumir os e-mails");
    expect(r.texto).toContain("Você faz uma parte de uma tarefa para a empresa Papelaria Ponto Final.");
    expect(r.texto).toContain("2) Márcia: boleto de R$ 1.840,00.");

    r = await chamar("entregar_etapa", { tarefa: "emails", resultado: "Urgente: Colégio e Márcia." });
    expect(r.texto).toContain("## Etapa: Rascunhar as respostas");
    r = await chamar("entregar_etapa", { tarefa: "emails", resultado: "Rascunhos v1" });
    expect(r.texto).toContain("## Etapa: Listar pedidos e cobranças");
    expect(r.texto).toContain("há também uma aprovação esperando o usuário (Revisar respostas)");
    r = await chamar("entregar_etapa", { tarefa: "emails", resultado: "Boleto: R$ 1.840,00, sexta." });
    expect(r.texto).toContain("esperando a aprovação do usuário");
    expect(r.texto).toContain('Resultado de "Rascunhar as respostas":\nRascunhos v1');
    expect(r.texto).toContain("http://localhost:4321/#/tarefa/emails/conversa");

    r = await chamar("decidir_aprovacao", { tarefa: "emails", decisao: "ajustar" });
    expect(r).toMatchObject({ erro: true, texto: "Para ajustar, passe em `comentario` o que o usuário pediu." });
    r = await chamar("decidir_aprovacao", { tarefa: "emails", decisao: "ajustar", comentario: "Cite o prazo de 2 dias." });
    expect(r.texto).toContain("## Etapa: Rascunhar as respostas · tentativa 2");
    expect(r.texto).toContain("- Cite o prazo de 2 dias.");
    await chamar("entregar_etapa", { tarefa: "emails", resultado: "Rascunhos v2, prazo de 2 dias." });
    r = await chamar("decidir_aprovacao", { tarefa: "emails", decisao: "aprovar", aprovacao: "Revisar respostas" });
    expect(r.texto).toContain("nenhuma execução aberta");
    expect(r.texto).toContain("### Rascunhos aprovados (email)\nRascunhos v2, prazo de 2 dias.");
    expect(r.texto).toContain("### Resumo financeiro (planilha)\nBoleto: R$ 1.840,00, sexta.");

    // Os arquivos de cada saída foram salvos numa pasta da execução, e a IA recebe os caminhos.
    const [pastaTarefa] = readdirSync(pastaSaidas);
    expect(pastaTarefa).toBe("E-mails do dia");
    const [pastaExecucao] = readdirSync(join(pastaSaidas, pastaTarefa!));
    expect(pastaExecucao).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}h\d{2} - execução 1$/);
    expect(readdirSync(join(pastaSaidas, pastaTarefa!, pastaExecucao!)).sort()).toEqual([
      "Rascunhos aprovados.txt",
      // D44: a "planilha" veio sem tabela (só uma frase): fica o texto, sem .xlsx inventado.
      "Resumo financeiro.txt",
    ]);
    expect(r.texto).toContain("Arquivos gerados (no computador do usuário; diga a ele onde estão):");
    expect(r.texto).toContain("Resumo financeiro.txt");

    // O registro guarda por onde cada ação veio (o nome do cliente MCP).
    const vida = armazem.retrato().vidas.emails!;
    expect(vida.rodadas[0]).toMatchObject({ estado: "concluida" });
    expect(vida.eventos[0]?.texto).toBe("Execução #1, iniciada por cliente-de-teste.");
    expect(vida.eventos.filter((e) => e.tipo === "entrega").every((e) => e.dados?.via === "cliente-de-teste")).toBe(true);
  });

  it("sem material, pede; com material enviado depois, segue", async () => {
    const { chamar } = await conectar(armazemDeTeste());
    let r = await chamar("iniciar_execucao", { tarefa: "emails" });
    expect(r.texto).toContain('a execução #1 está esperando o material "E-mails do dia"');
    expect(r.texto).toContain("chame enviar_material");
    r = await chamar("enviar_material", { tarefa: "emails", texto: EMAILS });
    expect(r.texto).toContain("## Etapa: Separar e resumir os e-mails");
    r = await chamar("proxima_etapa", { tarefa: "emails" });
    expect(r.texto).toContain("## Etapa: Separar e resumir os e-mails");
  });

  it("explica os erros de uso", async () => {
    const { chamar } = await conectar(armazemDeTeste());
    expect(await chamar("ver_tarefa", { tarefa: "folha de pagamento" })).toEqual({
      erro: true,
      texto: 'Não achei a tarefa "folha de pagamento". Tarefas: "E-mails do dia" (id: emails).',
    });
    await chamar("iniciar_execucao", { tarefa: "emails", material: { x: EMAILS } });
    const repetida = await chamar("iniciar_execucao", { tarefa: "emails" });
    expect(repetida.erro).toBe(true);
    expect(repetida.texto).toContain("já está em andamento. Chame proxima_etapa");
    expect((await chamar("decidir_aprovacao", { tarefa: "emails", decisao: "aprovar" })).texto).toBe(
      "Nenhuma aprovação está esperando agora.",
    );
  });

  it("mostra as etapas na ordem e o registro", async () => {
    const { chamar } = await conectar(armazemDeTeste());
    const { texto } = await chamar("ver_tarefa", { tarefa: "emails" });
    expect(texto).toContain('1. Entrada "E-mails do dia"');
    expect(texto).toContain("2. Separar e resumir os e-mails: Separe os e-mails");
    expect(texto).toContain('4. Aprovação "Revisar respostas" (o usuário decide)');
    await chamar("anotar", { tarefa: "emails", texto: "Na próxima, separar escolas." });
    expect((await chamar("ver_registro", { tarefa: "emails" })).texto).toContain("nota · Na próxima, separar escolas.");
  });
});
