/**
 * D120: os projetos. O nome, as instruções e os arquivos de consulta de uma pasta chegam a toda IA, na
 * conversa e em cada etapa; e o trabalho programado num projeto começa pelo gatilho escolhido.
 */
import { existsSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type AnexoDaConversa, execucoesDaSessao, type Gatilho, type PlanoDaSessao, type Projeto, type Sessao } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarGatilhos, type Gatilhos } from "../src/gatilhos";
import { iniciarServidor } from "../src/http";
import { criarPermissoes } from "../src/permissoes";
import { criarProjetos, type Projetos } from "../src/projetos";
import { ambienteDeTeste, ate, motorFalso, pastaTemporaria, type RoteiroFalso } from "./apoio";

const abertos: { fechar(): void | Promise<void> }[] = [];
afterEach(async () => {
  for (const a of abertos.splice(0)) await a.fechar();
});

const PLANO = `<plano>${JSON.stringify({ titulo: "Vendas da semana", resumo: "Comparo.", quando: "", etapas: [{ titulo: "Comparar" }] })}</plano>`;
const anexo = (nome: string, texto: string): AnexoDaConversa => ({ nome, texto });

/** Um hub com os projetos e os gatilhos ligados, como o servidor monta. */
function montar(roteiro: RoteiroFalso = (e) => (e.pedido.includes("## A mensagem nova") ? PLANO : "Pronto.")) {
  const ia = motorFalso("ollama", roteiro);
  let projetos!: Projetos;
  let gatilhos!: Gatilhos;
  const a = ambienteDeTeste({ ollama: ia }, { projeto: (p) => projetos.contexto(p), criarGatilho: (id, g) => void gatilhos.criar(id, g) });
  const permissoes = criarPermissoes(a.dados, a.casa);
  projetos = criarProjetos({ banco: a.banco, permissoes, pastaSaidas: a.saidas });
  gatilhos = criarGatilhos({ banco: a.banco, permissoes, rodar: a.sessoes.rodarPlanoGuardado, pastaDaConversa: a.sessoes.pastaDaConversa });
  abertos.push({
    fechar() {
      a.sessoes.fechar();
      a.banco.fechar();
    },
  });
  return { ...a, ia, projetos, gatilhos };
}

const planoDe = (a: ReturnType<typeof montar>, id: string): PlanoDaSessao | undefined => a.banco.eventos(id).flatMap((e) => (e.tipo === "plano" ? [e.plano] : [])).at(-1);

describe("D120: os projetos", () => {
  it("um projeto novo cria a pasta com o nome dele; numa pasta que já existe, só guarda o nome", () => {
    const a = montar();
    const um = a.projetos.criar({ nome: "  Loja   virtual " });
    expect(um).toMatchObject({ pasta: join(a.saidas, "Loja virtual"), contexto: [] });
    expect(um.nome).toBeUndefined();
    expect(existsSync(um.pasta)).toBe(true);
    expect(a.projetos.criar({ nome: "Loja virtual" }).pasta).toBe(join(a.saidas, "Loja virtual 2"));

    const pasta = join(a.casa, "vendas");
    mkdirSync(pasta);
    expect(a.projetos.criar({ nome: "Vendas 2026", pasta })).toMatchObject({ pasta, nome: "Vendas 2026" });
    // A mesma pasta de novo não vira outro projeto, e renomear não mexe nela.
    expect(a.projetos.criar({ nome: "", pasta: `${pasta}/` }).nome).toBe("Vendas 2026");
    expect(a.projetos.mudar(pasta, { nome: "Vendas" })).toMatchObject({ pasta, nome: "Vendas" });
    expect(a.projetos.lista()).toHaveLength(3);

    expect(() => a.projetos.criar({ nome: " " })).toThrow(/nome/);
    expect(() => a.projetos.criar({ nome: "x", pasta: a.dados })).toThrow(/não pode/);
    expect(() => a.projetos.criar({ nome: "x", pasta: join(a.casa, "nao-existe") })).toThrow(/não é uma pasta/);
  });

  it("as instruções e os arquivos chegam à IA na conversa e na etapa; sem eles, nada muda", async () => {
    const a = montar();
    const { pasta } = a.projetos.criar({ nome: "Loja" });
    a.projetos.mudar(pasta, { instrucoes: "Os valores são em reais." });
    a.projetos.juntar(pasta, [anexo("marca.md", "A cor da marca é roxa."), anexo("precos.csv", "caneca;39,90")]);
    expect(a.projetos.lista()[0]).toMatchObject({ instrucoes: "Os valores são em reais.", contexto: [{ nome: "marca.md" }, { nome: "precos.csv" }] });

    const s = a.sessoes.criar({ pasta });
    a.sessoes.falar(s.id, { texto: "Compare as vendas" });
    const plano = await ate(() => planoDe(a, s.id), Boolean);
    a.sessoes.comecar(s.id, plano!.id);
    await ate(() => execucoesDaSessao(a.banco.eventos(s.id))[0]?.fim?.estado, (e) => e === "feita");
    expect(a.ia.pedidos).toHaveLength(2);
    for (const p of a.ia.pedidos) {
      expect(p.instrucoes).toContain('## As instruções do projeto "Loja"');
      expect(p.instrucoes).toContain("Os valores são em reais.");
      expect(p.pedido).toContain("## Os arquivos do projeto");
      expect(p.pedido).toContain("A cor da marca é roxa.");
      expect(p.pedido).toContain("caneca;39,90");
    }

    // Fora do projeto, a IA não recebe nada dele.
    const fora = a.sessoes.criar();
    a.sessoes.falar(fora.id, { texto: "Compare as vendas" });
    await ate(() => planoDe(a, fora.id), Boolean);
    expect(a.ia.pedidos[2]!.instrucoes).not.toContain("instruções do projeto");
    expect(a.ia.pedidos[2]!.pedido).not.toContain("arquivos do projeto");
  });

  it("o mesmo arquivo troca o de antes; tirar e esquecer limpam o que ia para a IA", () => {
    const a = montar();
    const { pasta } = a.projetos.criar({ nome: "Loja" });
    a.projetos.juntar(pasta, [anexo("precos.csv", "velho")]);
    a.projetos.juntar(pasta, [anexo("precos.csv", "novo"), anexo("marca.md", "roxo")]);
    expect(a.projetos.contexto(pasta)!.arquivos.map((x) => x.texto)).toEqual(["novo", "roxo"]);
    expect(a.projetos.tirar(pasta, "precos.csv").contexto.map((x) => x.nome)).toEqual(["marca.md"]);
    expect(() => a.projetos.juntar(pasta, Array.from({ length: 20 }, (_, i) => anexo(`${i}.md`, "")))).toThrow(/até 20/);
    expect(a.projetos.contexto(pasta)!.arquivos).toHaveLength(1);
    expect(() => a.projetos.juntar(pasta, [{ nome: "x" }])).toThrow(/de novo/);
    expect(() => a.projetos.mudar(pasta, { instrucoes: "x".repeat(8_001) })).toThrow(/Contexto/);
    a.projetos.esquecer(pasta);
    expect(a.projetos.lista()).toEqual([]);
    expect(a.projetos.contexto(pasta)).toBeUndefined();
    expect(existsSync(pasta)).toBe(true);
  });

  it("programado para quando chegar um arquivo: o plano nasce com o gatilho, e agendar liga", async () => {
    const a = montar();
    const { pasta } = a.projetos.criar({ nome: "Loja" });
    const gatilho = { tipo: "arquivo" as const, pasta, padrao: "*.csv" };
    const s = a.sessoes.criar({ pasta, programar: { gatilho } });
    a.sessoes.falar(s.id, { texto: "Compare as vendas" });
    const plano = (await ate(() => planoDe(a, s.id), Boolean))!;
    expect(plano.gatilho).toEqual(gatilho);
    expect(a.ia.pedidos[0]!.instrucoes).toContain("Este plano vai começar sozinho quando chegar ou mudar um arquivo *.csv");
    expect(a.gatilhos.lista()).toEqual([]);

    a.sessoes.agendar(s.id, plano.id);
    a.sessoes.agendar(s.id, plano.id); // dois cliques: um gatilho só
    expect(a.gatilhos.lista()).toMatchObject([{ sessao: s.id, gatilho, ativo: true }]);
    expect(a.banco.sessao(s.id)).toMatchObject({ plano: plano.id, ativa: true });
    expect(planoDe(a, s.id)!.estado).toBe("aprovado");

    expect(await a.gatilhos.conferir()).toEqual([]);
    writeFileSync(join(pasta, "semana.csv"), "caneca;10");
    // Copiado de outro lugar: a data de mudança é a do original, então já terminou de chegar.
    const ontem = new Date(Date.now() - 86_400_000);
    utimesSync(join(pasta, "semana.csv"), ontem, ontem);
    expect(await a.gatilhos.conferir()).toHaveLength(1);
    await ate(() => execucoesDaSessao(a.banco.eventos(s.id))[0]?.fim?.estado, (e) => e === "feita");
    expect(a.ia.pedidos.at(-1)!.pedido).toContain("semana.csv");
  });

  it("D122: \"quando chegar um .csv\" escrito na conversa vira o gatilho do plano, na pasta da conversa", async () => {
    const comGatilho = PLANO.replace('"quando":""', '"quando":"","gatilho":{"pasta":"entrada","padrao":"*.csv"}');
    const a = montar((e) => (e.pedido.includes("## A mensagem nova") ? comGatilho : "Pronto."));
    const s = a.sessoes.criar({});
    a.sessoes.falar(s.id, { texto: "Quando chegar um csv na pasta entrada, compare as vendas" });
    const plano = (await ate(() => planoDe(a, s.id), Boolean))!;
    const entrada = join(a.sessoes.pastaDaConversa(s.id), "entrada");
    expect(plano.gatilho).toEqual({ tipo: "arquivo", pasta: entrada, padrao: "*.csv" });
    expect(a.ia.pedidos[0]!.instrucoes).toContain('- gatilho: só se o pedido diz para fazer toda vez que um arquivo chegar');
    expect(existsSync(entrada)).toBe(false);
    a.sessoes.agendar(s.id, plano.id);
    // A pasta vigiada nasce, para a pessoa pôr os arquivos.
    expect(existsSync(entrada)).toBe(true);
    expect(a.gatilhos.lista()).toMatchObject([{ sessao: s.id, gatilho: { pasta: entrada } }]);
  });

  it("programado num horário: o que a IA leu na conversa vale mais que o escolhido antes", async () => {
    const seg = { tipo: "semanal" as const, dias: ["seg" as const], hora: "08:00" };
    const a = montar((e) => (e.pedido.includes("na terça") ? PLANO.replace('"quando":""', '"quando":"toda terça às 9h"') : PLANO));
    const s = a.sessoes.criar({ programar: { agendamento: seg } });
    a.sessoes.falar(s.id, { texto: "Compare as vendas" });
    expect((await ate(() => planoDe(a, s.id), Boolean))!.agendamento).toEqual(seg);
    a.sessoes.falar(s.id, { texto: "Melhor na terça às 9h" });
    const novo = await ate(() => planoDe(a, s.id), (p) => !!p?.quando);
    expect(novo!.agendamento).toEqual({ tipo: "semanal", dias: ["ter"], hora: "09:00" });
  });

  it("um gatilho aceita o plano que a pessoa já rodou, sem precisar de horário", async () => {
    const a = montar();
    const s = a.sessoes.criar();
    a.sessoes.falar(s.id, { texto: "Compare as vendas" });
    const plano = (await ate(() => planoDe(a, s.id), Boolean))!;
    const g = { tipo: "arquivo", pasta: a.casa, padrao: "*.csv" };
    expect(() => a.gatilhos.criar(s.id, g)).toThrow(/Comece ou agende/);
    a.sessoes.comecar(s.id, plano.id);
    a.gatilhos.criar(s.id, g);
    expect(a.banco.sessao(s.id)!.plano).toBe(plano.id);
    await ate(() => execucoesDaSessao(a.banco.eventos(s.id))[0]?.fim?.estado, (e) => e === "feita");
  });

  it("pelo painel: criar, instruir, juntar arquivos, programar e abrir a pasta (só a de um projeto)", async () => {
    const casa = pastaTemporaria();
    const abertas: string[] = [];
    const hub = await iniciarServidor({ dados: join(casa, ".hubagentes"), porta: 0, agendar: false, pastaSaidas: join(casa, "saidas"), abrirArquivo: async (c) => void abertas.push(c) });
    abertos.push(hub);
    const post = async (caminho: string, corpo: unknown) => {
      const r = await fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      return { status: r.status, corpo: (await r.json()) as { projeto: Projeto; sessao: Sessao; erro?: string } };
    };
    const { projeto } = (await post("/api/projetos", { nome: "Loja" })).corpo;
    const { pasta } = projeto;
    await post("/api/projetos/mudar", { pasta, instrucoes: "Em reais." });
    await post("/api/projetos/juntar", { pasta, arquivos: [anexo("marca.md", "segredo do texto")] });
    const lista = (await (await fetch(`${hub.url}/api/sessoes`)).json()) as { projetos: Projeto[] };
    expect(lista.projetos).toMatchObject([{ pasta, instrucoes: "Em reais.", contexto: [{ nome: "marca.md" }] }]);
    // A lista do painel não leva o texto dos arquivos.
    expect(JSON.stringify(lista)).not.toContain("segredo do texto");

    const gatilho: Gatilho["gatilho"] = { tipo: "arquivo", pasta, padrao: "" };
    expect((await post("/api/sessoes", { pasta, programar: { gatilho } })).corpo.sessao.programar).toEqual({ gatilho });
    expect((await post("/api/sessoes", { pasta, programar: { gatilho: { tipo: "arquivo", pasta: "" } } })).status).toBe(400);

    expect((await post("/api/projetos/abrir", { pasta })).status).toBe(200);
    expect((await post("/api/projetos/abrir", { pasta: casa })).status).toBe(403);
    expect(abertas).toEqual([pasta]);
    expect((await post("/api/projetos/mudar", { nome: "sem pasta" })).status).toBe(400);
  });
});
