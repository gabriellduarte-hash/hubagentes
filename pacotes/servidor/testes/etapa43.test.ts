/**
 * Etapa 43 (D104): o Antigravity pelo `agy`, com a conta Google da pessoa. Um agy de mentira na
 * forma da documentação (agy-falso.mjs): a etapa pela entrada padrão em stream-json, os eventos
 * init / step_update / result, a conversa que continua e as ferramentas do hub pelo gateway.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { type EventoDoMotor } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarAntigravity, erroDoAgy, mensagemDaEtapa, modelosDoAgy } from "../src/antigravity";
import { criarCofre } from "../src/cofre";
import { criarGateway } from "../src/gateway";
import { motorAntigravity } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { pastaTemporaria } from "./apoio";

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
  it("D114: numa etapa, trabalha na pasta da conversa, sem o MCP do hub e ainda sem comandos", async () => {
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.AGY_FALSO_REGISTRO = arquivo;
    const pasta = pastaTemporaria();
    await rodada(criarAntigravity({ pasta: pastaTemporaria(), comando: AGY }), { cwd: pasta });
    const [pedido] = registro(arquivo);
    expect(pedido!.cwd).toBe(pasta);
    expect(pedido!.mcp).toBeNull();
    expect(pedido!.regras).toEqual({ permissions: { allow: ["mcp(hubagentes/*)"], deny: ["command(*)"] } });
  });

  it("na conversa (sem pasta): pela entrada padrão (sem -p), na pasta do hub, sem comandos; o texto ao vivo sem repetir", async () => {
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.AGY_FALSO_REGISTRO = arquivo;
    const dados = pastaTemporaria();
    const r = await rodada(criarAntigravity({ pasta: dados, comando: AGY }), { cwd: undefined });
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

