/**
 * Etapa 43 (D104): o Antigravity pelo `agy`, com a conta Google da pessoa. Um agy de mentira na
 * forma da documentação (agy-falso.mjs): a etapa pela entrada padrão em stream-json, os eventos
 * init / step_update / result, a conversa que continua e as ferramentas do hub pelo gateway.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, type EventoDoMotor, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarAntigravity, erroDoAgy, mensagemDaEtapa, modelosDoAgy } from "../src/antigravity";
import { criarCofre } from "../src/cofre";
import { criarGateway } from "../src/gateway";
import { criarIa } from "../src/ia";
import { motorAntigravity } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const AGY = [process.execPath, join(import.meta.dirname, "agy-falso.mjs")];

afterEach(() => {
  for (const v of ["AGY_FALSO_REGISTRO", "AGY_FALSO_ESPERA", "AGY_FALSO_SEM_LOGIN", "AGY_FALSO_SUMIU", "AGY_FALSO_LER"]) delete process.env[v];
});

const registro = (arquivo: string) =>
  existsSync(arquivo)
    ? readFileSync(arquivo, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as { args: string[]; cwd: string; regras: unknown; mcp: { mcpServers: { hubagentes: { serverUrl: string } } } | null; evento: string; conteudo: string })
    : [];

const rodada = (ag: ReturnType<typeof criarAntigravity>, extra: Partial<Parameters<ReturnType<typeof motorAntigravity>["rodar"]>[0]> = {}) => {
  const eventos: string[] = [];
  let texto = "";
  const aoEvento = (ev: EventoDoMotor) => {
    if (ev.tipo === "texto") texto += ev.pedaco;
    const curto = ev.tipo === "sessao" ? `sessao${ev.retomada ? ":retomada" : ""}` : ev.tipo === "ferramenta_propria" ? `propria:${ev.ferramenta}` : ev.tipo;
    if (!(curto === "texto" && eventos.at(-1) === "texto")) eventos.push(curto);
  };
  return motorAntigravity(ag, undefined)
    .rodar({
      provedor: "antigravity",
      chave: "",
      modelo: "padrão",
      instrucoes: "Você é o Patch.",
      pedido: "Corrija o teste que falha.",
      ferramentas: [],
      executar: async () => "",
      sinal: new AbortController().signal,
      cwd: pastaTemporaria(),
      aoEvento,
      ...extra,
    })
    .then((r) => ({ ...r, eventos, aoVivo: texto }));
};

describe("Etapa 43: o Antigravity pelo agy", () => {
  it("a etapa pela entrada padrão (sem -p), na pasta do hub, sem comandos; o texto ao vivo sem repetir", async () => {
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.AGY_FALSO_REGISTRO = arquivo;
    const dados = pastaTemporaria();
    const r = await rodada(criarAntigravity({ pasta: dados, comando: AGY }));
    expect(r.texto).toBe("Feito pelo Antigravity. pedido: Corrija o teste que fa");
    expect(r.aoVivo).toBe(r.texto);
    expect(r).toMatchObject({ modelo: "Antigravity", tokens: { entrada: 21, saida: 8, chamadas: 1 } });
    expect(r.sessao).toEqual({ id: expect.stringMatching(/^conv-\d+$/), retomada: false });
    expect(r.eventos).toEqual(["pensando", "sessao", "propria:write_file", "texto", "uso", "fim"]);
    expect(r.usos).toEqual([{ ferramenta: "write_file", argumentos: { path: "rascunho.md" }, resultado: "ok", ok: true }]);
    const [pedido] = registro(arquivo);
    expect(pedido!.args.slice(0, 5)).toEqual(["--input-format", "stream-json", "--output-format", "stream-json", "--settings"]);
    expect(pedido!.args).not.toContain("--model");
    expect(pedido!.evento).toBe("user");
    expect(pedido!.conteudo).toBe(mensagemDaEtapa("Você é o Patch.", "Corrija o teste que falha."));
    expect(pedido!.cwd.startsWith(join(dados, "antigravity", "trabalho"))).toBe(true);
    expect(pedido!.regras).toEqual({ permissions: { allow: ["mcp(hubagentes/*)"], deny: ["command(*)"] } });
    expect(pedido!.mcp).toBeNull();
    // A pasta da rodada some quando o agy fecha.
    for (let i = 0; i < 50 && readdirSync(join(dados, "antigravity", "trabalho")).length; i++) await new Promise((ok) => setTimeout(ok, 20));
    expect(readdirSync(join(dados, "antigravity", "trabalho"))).toEqual([]);
  });

  it("o modelo escolhido vai em --model; a nova tentativa continua a conversa (e começa outra se ela sumiu)", async () => {
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.AGY_FALSO_REGISTRO = arquivo;
    const ag = criarAntigravity({ pasta: pastaTemporaria(), comando: AGY });
    const primeira = await rodada(ag, { modelo: "gemini-4-neon-xhigh" });
    expect(primeira.modelo).toBe("gemini-4-neon-xhigh");
    const segunda = await rodada(ag, { retomar: primeira.sessao!.id });
    expect(segunda.sessao).toEqual({ id: primeira.sessao!.id, retomada: true });
    expect(segunda.eventos).toContain("sessao:retomada");
    expect(segunda.texto).toContain("pedido: Nova tentativa desta e");
    const [a, b] = registro(arquivo);
    expect(a!.args).toEqual(expect.arrayContaining(["--model", "gemini-4-neon-xhigh"]));
    expect(b!.args).toEqual(expect.arrayContaining(["--conversation", primeira.sessao!.id]));
    process.env.AGY_FALSO_SUMIU = "1";
    const terceira = await rodada(ag, { retomar: primeira.sessao!.id });
    expect(terceira.sessao?.retomada).toBe(false);
    expect(terceira.texto).toContain("pedido: Corrija o teste");
  });

  it("sem login, a etapa para pedindo para entrar; parar encerra o agy", async () => {
    process.env.AGY_FALSO_SEM_LOGIN = "1";
    await expect(rodada(criarAntigravity({ pasta: pastaTemporaria(), comando: AGY }))).rejects.toMatchObject({ tipo: "chave", message: expect.stringContaining("pediu login") });
    delete process.env.AGY_FALSO_SEM_LOGIN;
    process.env.AGY_FALSO_ESPERA = "1";
    const controle = new AbortController();
    const eventos: string[] = [];
    const rodando = rodada(criarAntigravity({ pasta: pastaTemporaria(), comando: AGY }), { sinal: controle.signal, aoEvento: (ev) => eventos.push(ev.tipo) });
    for (let i = 0; i < 200 && !eventos.includes("texto"); i++) await new Promise((ok) => setTimeout(ok, 20));
    controle.abort();
    await expect(rodando).rejects.toBeTruthy();
    // Sem o agy instalado: diz para instalar.
    await expect(rodada(criarAntigravity({ pasta: pastaTemporaria(), comando: ["comando-que-nao-existe-hubagentes"] }))).rejects.toMatchObject({ tipo: "config" });
  });

  it("detecta, lista os modelos e traduz os erros", async () => {
    const ag = criarAntigravity({ pasta: pastaTemporaria(), comando: AGY });
    expect(await ag.detectar()).toEqual({ instalado: true, versao: "1.4.0", logado: true });
    process.env.AGY_FALSO_SEM_LOGIN = "1";
    expect(await ag.detectar()).toMatchObject({ logado: false });
    expect(await criarAntigravity({ pasta: pastaTemporaria(), comando: ["comando-que-nao-existe-hubagentes"] }).detectar()).toEqual({ instalado: false });
    expect(await ag.modelos()).toEqual([
      { id: "gemini-4-neon-xhigh", nome: "Gemini 4 Neon (XHigh)" },
      { id: "gemini-4-hydrogen-medium", nome: "Gemini 4 Hydrogen (Medium)" },
    ]);
    expect(modelosDoAgy("\u001b[1mgemini-pro-orchestrator\u001b[0m       Orchestrator (Carbon)\n")).toEqual([{ id: "gemini-pro-orchestrator", nome: "Orchestrator (Carbon)" }]);
    expect(erroDoAgy("RESOURCE_EXHAUSTED: quota exceeded")).toMatchObject({ tipo: "cota" });
    expect(erroDoAgy("invalid model selection gemini-9")).toMatchObject({ tipo: "modelo" });
    expect(erroDoAgy("authentication required")).toMatchObject({ tipo: "chave" });
    expect(erroDoAgy("algo deu errado")).toMatchObject({ tipo: "resposta" });
  });
});

describe("Etapa 43: no hub, com o Tool Gateway", () => {
  let http: Server | undefined;
  afterEach(() => http?.close());

  it("conecta pela conta (sem chave), conecta sozinho na detecção e faz a etapa com ler_arquivo do hub", async () => {
    const gateway = criarGateway(() => `http://127.0.0.1:${(http!.address() as AddressInfo).port}`);
    http = createServer(async (req, res) => {
      const partes: Buffer[] = [];
      for await (const p of req) partes.push(p as Buffer);
      const texto = Buffer.concat(partes).toString();
      await gateway.tratar(req, res, texto ? JSON.parse(texto) : undefined);
    });
    await new Promise<void>((pronto) => http!.listen(0, "127.0.0.1", pronto));

    const pasta = pastaTemporaria();
    writeFileSync(join(pasta, "pedido.txt"), "Pedido do cliente: 3 caixas de papel A4.");
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(pasta, false);
    process.env.AGY_FALSO_LER = join(pasta, "pedido.txt");
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.AGY_FALSO_REGISTRO = arquivo;

    const armazem = armazemDeTeste();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const ag = criarAntigravity({ pasta: pastaTemporaria(), comando: AGY });
    const ia = criarIa({ armazem, catalogo, cofre, permissoes, pastaSaidas: pastaTemporaria(), antigravity: ag, gateway, esperas: [0] });
    try {
      // Sem login, não conecta.
      process.env.AGY_FALSO_SEM_LOGIN = "1";
      await expect(ia.conectar("antigravity", "")).rejects.toMatchObject({ tipo: "chave" });
      expect(await ia.detectar()).toMatchObject({ antigravity: { instalado: true, logado: false } });
      expect(ia.estado().conexoes.map((c) => c.provedor)).not.toContain("antigravity");
      // Entrou (pelo agy): a detecção conecta sozinha, como o Claude Code.
      delete process.env.AGY_FALSO_SEM_LOGIN;
      await ia.detectar();
      expect(ia.estado().conexoes.map((c) => c.provedor)).toContain("antigravity");
      expect((await ia.modelos("antigravity")).map((m) => m.id)).toEqual(["padrão", "gemini-4-neon-xhigh", "gemini-4-hydrogen-medium"]);
      const conexao = await ia.conectar("antigravity", "");
      expect(conexao).toMatchObject({ teste: { respondeu: "Antigravity", streaming: true } });

      // A equipe escolhe a IA (o Antigravity é experimental: o hub nunca o escolhe sozinho).
      const r = armazem.retrato();
      armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, motor_padrao: { provedor: "antigravity", modelo: "padrão" }, politica: { ...r.espaco.caderno.politica, escolha_ia: "equipe" } } }]);
      let n = 0;
      armazem.transacao((atual) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: atual.espaco.caderno };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
      });
      await Promise.all(ia.rodar());
      const eventos = armazem.retrato().vidas[TAREFA.id]!.eventos;
      const entrega = eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.texto).toMatch(/ferramentas: .*ler_arquivo/);
      expect(entrega?.texto).toMatch(/leu: Conteúdo de .*pedido\.txt: Pedido do cliente: 3 caixas/);
      expect(entrega?.dados?.via).toMatch(/^Antigravity/);
      expect(eventos.find((e) => e.tipo === "ferramenta")?.texto).toMatch(/pedido\.txt/);
      expect(gateway.abertos()).toBe(0);
      // O servidor MCP do hub foi pelo workspace da rodada.
      expect(registro(arquivo).at(-1)!.mcp?.mcpServers.hubagentes.serverUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\//);
    } finally {
      ia.parar();
    }
  }, 20_000); // detecta, conecta e roda o agy de mentira: com a suíte inteira rodando, passa dos 5 s
});
