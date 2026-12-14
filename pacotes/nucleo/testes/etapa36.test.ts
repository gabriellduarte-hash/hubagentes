import { describe, expect, it } from "vitest";
import { type ConexoesDoPlano, conferirNecessidades, pendenciasDoPlano, roteiroSimples } from "../src";

const NADA: ConexoesDoPlano = { ias: [], email: false, google: false };
const conferir = (pedido: string, conexoes: ConexoesDoPlano = NADA) => conferirNecessidades(roteiroSimples(pedido), pedido, conexoes);
const porId = (pedido: string, conexoes?: ConexoesDoPlano) => Object.fromEntries(conferir(pedido, conexoes).map((n) => [n.id, n]));

describe("Etapa 36: o que o pedido precisa, conferido antes do plano (§5.3)", () => {
  it("um pedido que só escreve um texto não precisa de nada", () => {
    expect(conferir("Escreva um post sobre o Dia do Cliente para o Instagram.")).toEqual([]);
    expect(conferir("Resuma a reunião de ontem em tópicos.")).toEqual([]);
  });

  it("e-mail sem conta: o plano oferece conectar e diz o que acontece sem ela", () => {
    const pedido = "Faça o resumo da semana e envie por e-mail para ana@empresa.com.";
    const [email] = conferir(pedido);
    expect(email).toMatchObject({ id: "enviar_email", situacao: "conectar", conectar: "email" });
    expect(email!.semIsso).toContain("rascunho");
    expect(porId(pedido, { ...NADA, email: true }).enviar_email).toMatchObject({ situacao: "hub" });
  });

  it("o Google: Gmail, Agenda e Drive pedem a mesma conexão", () => {
    const pedido = "Leia os e-mails da caixa de entrada, veja a minha agenda de amanhã e use a planilha https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit";
    const n = porId(pedido);
    expect(Object.keys(n)).toEqual(expect.arrayContaining(["ler_email", "agenda", "drive"]));
    for (const id of ["ler_email", "agenda", "drive"]) expect(n[id]).toMatchObject({ situacao: "conectar", conectar: "google" });
    // A planilha do Drive não vira também "planilha do computador".
    expect(n.planilha).toBeUndefined();
    for (const id of ["ler_email", "agenda", "drive"]) expect(porId(pedido, { ...NADA, google: true })[id]).toMatchObject({ situacao: "hub" });
  });

  it("escrever no Google Planilhas fica para depois: o plano diz o que falta e o caminho", () => {
    const n = porId("Atualize a planilha do Google com as vendas de hoje.");
    expect(n.planilha_google).toMatchObject({ situacao: "falta" });
    expect(n.planilha_google!.caminho).toContain(".xlsx");
    expect(n.drive).toMatchObject({ conectar: "google" });
  });

  it("Notion e Slack: conectar pelo servidor oficial; já ligado, o hub usa", () => {
    const pedido = "Pegue as tarefas da página do Notion e avise o time no Slack.";
    const n = porId(pedido);
    expect(n.notion).toMatchObject({ situacao: "conectar", conectar: "notion" });
    expect(n.slack).toMatchObject({ situacao: "conectar", conectar: "slack" });
    const ligados = porId(pedido, { ...NADA, mcp: { notion: true, slack: true } });
    expect(ligados.notion).toMatchObject({ situacao: "hub" });
    expect(ligados.slack).toMatchObject({ situacao: "hub" });
  });

  it("a ordem do §5.3: primeiro a IA que faz sozinha, depois a ferramenta do hub", () => {
    const pedido = "Pesquise na internet os preços dos concorrentes e corrija o bug do script de importação.";
    const sem = porId(pedido);
    expect(sem.web).toMatchObject({ situacao: "hub" });
    expect(sem.codigo).toMatchObject({ situacao: "hub" });
    const comClaudeCode = porId(pedido, { ...NADA, ias: ["ollama", "claude_code"] });
    expect(comClaudeCode.web).toMatchObject({ situacao: "ia", quem: expect.stringContaining("Claude Code") });
    expect(comClaudeCode.codigo).toMatchObject({ situacao: "ia", quem: expect.stringContaining("Claude Code") });
    // O Codex (na tela, ChatGPT) edita e roda comandos, mas não pesquisa sozinho.
    const comCodex = porId(pedido, { ...NADA, ias: ["codex"] });
    expect(comCodex.codigo).toMatchObject({ situacao: "ia", quem: expect.stringContaining("ChatGPT") });
    expect(comCodex.web).toMatchObject({ situacao: "hub" });
  });

  it("planilha, gráfico e PDF: as ferramentas do hub; o PDF fora do app diz o caminho", () => {
    const pedido = "Leia a planilha vendas.xlsx, faça um gráfico por semana e monte a apresentação em PDF.";
    const n = porId(pedido);
    expect(n.planilha).toMatchObject({ situacao: "hub" });
    expect(n.grafico).toMatchObject({ situacao: "hub" });
    expect(n.pdf).toMatchObject({ situacao: "hub" });
    expect(pendenciasDoPlano(conferir(pedido))).toEqual([]);
    expect(porId(pedido, { ...NADA, pdf: false }).pdf).toMatchObject({ situacao: "falta", caminho: expect.stringContaining(".docx") });
  });

  it("um serviço que o hub não tem: o que falta e o caminho; com um servidor MCP dele, conectar ou usar", () => {
    const pedido = "Mande o resumo no WhatsApp do grupo da diretoria.";
    const n = porId(pedido);
    expect(n["fora:whatsapp"]).toMatchObject({ situacao: "falta", descricao: "Usar o WhatsApp" });
    expect(n["fora:whatsapp"]!.caminho).toMatch(/Extensões.*Servidores MCP de fora/);
    expect(porId(pedido, { ...NADA, mcp: { "whatsapp-negocios": false } })["fora:whatsapp"]).toMatchObject({ situacao: "conectar", conectar: "mcp:whatsapp-negocios" });
    expect(porId(pedido, { ...NADA, mcp: { "whatsapp-negocios": true } })["fora:whatsapp"]).toMatchObject({ situacao: "hub" });
    expect(porId(pedido, { ...NADA, outras: ["enviar_whatsapp"] })["fora:whatsapp"]).toMatchObject({ situacao: "hub", quem: "por uma extensão instalada" });
    // Só escrever para o serviço não é usar o serviço; um card no Trello é.
    expect(porId("Escreva uma mensagem de WhatsApp para os clientes.")["fora:whatsapp"]).toBeUndefined();
    expect(porId("Crie um card no Trello para cada pendência.")["fora:trello"]).toMatchObject({ situacao: "falta" });
  });

  it("o texto dos arquivos anexados não conta: só o que a pessoa escreveu", () => {
    const pedido = "Resuma o arquivo.\n\n### Arquivo anexado: notas.txt\nLembrar de publicar no Instagram e atualizar o Trello.";
    expect(conferir(pedido)).toEqual([]);
  });
});
