/**
 * Etapa 24 (D74): o Antigravity, experimental. O hub com um "Python" de mentira (a detecção, a
 * instalação e o worker) e, com o Python de verdade, o worker do hub contra um SDK de mentira que
 * segue a documentação.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { comecarRodada, type ContextoVida, type EventoDoMotor, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarAntigravity, VERSAO_ANTIGRAVITY } from "../src/antigravity";
import { criarCofre } from "../src/cofre";
import { criarGateway } from "../src/gateway";
import { criarIa } from "../src/ia";
import { motorAntigravity } from "../src/motores";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const AQUI = fileURLToPath(new URL(".", import.meta.url));
const PYTHON_FALSO = [process.execPath, join(AQUI, "antigravity-falso.mjs")];
const WORKER = fileURLToPath(new URL("../python/antigravity_worker.py", import.meta.url));
const CHAVE = "AIza-chave-de-teste-123";

afterEach(() => {
  for (const v of ["ANTIGRAVITY_FALSO_PYTHON", "ANTIGRAVITY_FALSO_REGISTRO", "ANTIGRAVITY_FALSO_ESPERA", "ANTIGRAVITY_FALSO_LER", "STUB_REGISTRO", "STUB_LENTO", "PYTHONIOENCODING"]) delete process.env[v];
});

const registro = (arquivo: string) =>
  existsSync(arquivo)
    ? readFileSync(arquivo, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as Record<string, unknown>)
    : [];

/** O Antigravity do hub com o "Python" de mentira; `worker` é qualquer arquivo que exista (o falso faz o papel). */
const comFalso = (pasta = pastaTemporaria()) => criarAntigravity({ pasta, python: PYTHON_FALSO, worker: join(AQUI, "antigravity-falso.mjs") });

describe("Etapa 24: o Python do hub e a instalação do Antigravity", () => {
  it("detecta o Python, instala a versão testada com um clique e passa a ver o pacote", async () => {
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.ANTIGRAVITY_FALSO_REGISTRO = arquivo;
    const pasta = pastaTemporaria();
    const ag = comFalso(pasta);
    expect(await ag.detectar()).toEqual({ python: "3.12.16", pythonOk: true, instalado: false, versao: undefined, versaoTestada: VERSAO_ANTIGRAVITY });
    const depois = await ag.instalar();
    expect(depois).toMatchObject({ instalado: true, versao: VERSAO_ANTIGRAVITY });
    const pip = registro(arquivo)[0]!.pip as string[];
    expect(pip.slice(0, 3)).toEqual(["install", "--target", join(pasta, "antigravity", "pacotes")]);
    expect(pip).toContain("--only-binary=:all:");
    expect(pip.at(-1)).toBe(`google-antigravity==${VERSAO_ANTIGRAVITY}`);
  });

  it("com um Python velho (ou sem Python), não instala e diz por quê", async () => {
    process.env.ANTIGRAVITY_FALSO_PYTHON = "3.9.18";
    const ag = comFalso();
    expect(await ag.detectar()).toMatchObject({ python: "3.9.18", pythonOk: false, instalado: false });
    await expect(ag.instalar()).rejects.toMatchObject({ tipo: "config", message: expect.stringContaining("3.10 ou mais novo") });
    const semPython = criarAntigravity({ pasta: pastaTemporaria(), python: ["comando-que-nao-existe-hubagentes"], worker: WORKER });
    expect(await semPython.detectar()).toMatchObject({ pythonOk: false, instalado: false });
  });
});

describe("Etapa 24: o adaptador do Antigravity", () => {
  const rodada = (ag: ReturnType<typeof criarAntigravity>, extra: Partial<Parameters<ReturnType<typeof motorAntigravity>["rodar"]>[0]> = {}) => {
    const eventos: string[] = [];
    const aoEvento = (ev: EventoDoMotor) => {
      const curto = ev.tipo === "sessao" ? `sessao${ev.retomada ? ":retomada" : ""}` : ev.tipo;
      if (!(curto === "texto" && eventos.at(-1) === "texto")) eventos.push(curto);
    };
    return motorAntigravity(ag, undefined)
      .rodar({
        provedor: "antigravity",
        chave: CHAVE,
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
      .then((r) => ({ ...r, eventos }));
  };

  it("a etapa pelo worker: a chave só pela entrada, os eventos do contrato, o uso e a sessão", async () => {
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.ANTIGRAVITY_FALSO_REGISTRO = arquivo;
    const pasta = pastaTemporaria();
    const r = await rodada(comFalso(pasta));
    expect(r.texto).toBe("Feito pelo Antigravity. pedido: Corrija o teste que fa");
    expect(r).toMatchObject({ modelo: "gemini-4-hydrogen", tokens: { entrada: 21, saida: 8, chamadas: 1 } });
    expect(r.sessao?.id).toMatch(/^[0-9a-f]{32}$/);
    expect(r.eventos).toEqual(["pensando", "sessao", "texto", "uso", "fim"]);
    const [pedido] = registro(arquivo);
    expect(pedido).toMatchObject({ chaveRecebida: CHAVE, chaveNoAmbiente: false, retomar: false, modelo: "padrão", gateway: null, sessoes: join(pasta, "antigravity", "sessoes") });
  });

  it("a nova tentativa continua a conversa, com o pedido de continuar", async () => {
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.ANTIGRAVITY_FALSO_REGISTRO = arquivo;
    const ag = comFalso();
    const primeira = await rodada(ag);
    const segunda = await rodada(ag, { retomar: primeira.sessao!.id });
    expect(segunda.sessao).toEqual({ id: primeira.sessao!.id, retomada: true });
    expect(segunda.eventos).toContain("sessao:retomada");
    expect(segunda.texto).toContain("pedido: Nova tentativa desta e");
  });

  it("sem a chave do Gemini, nem começa; parar manda o worker cancelar", async () => {
    await expect(rodada(comFalso(), { chave: "" })).rejects.toMatchObject({ tipo: "chave", message: expect.stringContaining("conecte o Gemini") });
    const arquivo = join(pastaTemporaria(), "registro.jsonl");
    process.env.ANTIGRAVITY_FALSO_REGISTRO = arquivo;
    process.env.ANTIGRAVITY_FALSO_ESPERA = "1";
    const controle = new AbortController();
    const rodando = rodada(comFalso(), { sinal: controle.signal });
    for (let i = 0; i < 100 && registro(arquivo).length === 0; i++) await new Promise((ok) => setTimeout(ok, 20));
    controle.abort();
    await expect(rodando).rejects.toBeTruthy();
    for (let i = 0; i < 100 && !registro(arquivo).some((l) => l.parou); i++) await new Promise((ok) => setTimeout(ok, 20));
    expect(registro(arquivo).some((l) => l.parou)).toBe(true);
  });
});

describe("Etapa 24: no hub, com o Tool Gateway", () => {
  let http: Server | undefined;
  afterEach(() => http?.close());

  it("conecta com a chave do Gemini e faz a etapa usando ler_arquivo do hub, com permissão e registro", async () => {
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
    process.env.ANTIGRAVITY_FALSO_LER = join(pasta, "pedido.txt");

    const armazem = armazemDeTeste();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const ag = comFalso();
    await ag.instalar();
    const ia = criarIa({ armazem, catalogo, cofre, permissoes, pastaSaidas: pastaTemporaria(), antigravity: ag, gateway, esperas: [0] });
    try {
      // Sem o Gemini, não conecta.
      await expect(ia.conectar("antigravity", "")).rejects.toMatchObject({ tipo: "chave" });
      cofre.guardar("gemini", CHAVE);
      const conexao = await ia.conectar("antigravity", "");
      expect(conexao).toMatchObject({ daEquipe: true, teste: { respondeu: "gemini-4-hydrogen", streaming: true } });
      expect((await ia.detectar()).antigravity).toMatchObject({ instalado: true, versao: VERSAO_ANTIGRAVITY });

      // A equipe escolhe a IA (o Antigravity é experimental: o hub nunca o escolhe sozinho).
      const r = armazem.retrato();
      armazem.aplicar([{ secao: "caderno", base: r.revisoes.caderno!, valor: { ...r.espaco.caderno, politica: { ...r.espaco.caderno.politica, escolha_ia: "equipe" } } }]);
      let n = 0;
      armazem.transacao((atual) => {
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: atual.espaco.caderno, agentes: atual.espaco.agentes };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
      });
      await Promise.all(ia.rodar());
      const eventos = armazem.retrato().vidas[TAREFA.id]!.eventos;
      const entrega = eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.texto).toMatch(/ferramentas: .*ler_arquivo/);
      expect(entrega?.texto).toMatch(/leu: Conteúdo de .*pedido\.txt: Pedido do cliente: 3 caixas/);
      expect(entrega?.dados?.via).toBe("Antigravity · gemini-4-hydrogen");
      expect(eventos.find((e) => e.tipo === "ferramenta")?.texto).toMatch(/pedido\.txt/);
      expect(gateway.abertos()).toBe(0);
    } finally {
      ia.parar();
    }
  });
});

/** O Python de verdade, se houver um 3.10 ou mais novo (no CI e na máquina do Gabriel há). */
function pythonDeVerdade(): string[] | undefined {
  // Para rodar com o Python do instalador: HUBAGENTES_PYTHON_TESTE='["pacotes/desktop/dist/python/bin/python3","-I"]'
  if (process.env.HUBAGENTES_PYTHON_TESTE) return JSON.parse(process.env.HUBAGENTES_PYTHON_TESTE) as string[];
  for (const cmd of process.platform === "win32" ? ["python", "py"] : ["python3", "python"]) {
    const r = spawnSync(cmd, ["-c", "import sys; print(sys.version_info[0], sys.version_info[1])"], { encoding: "utf8" });
    const [maior = 0, menor = 0] = (r.stdout ?? "").trim().split(" ").map(Number);
    if (r.status === 0 && (maior > 3 || (maior === 3 && menor >= 10))) return [cmd, "-I"];
  }
  return undefined;
}
const PYTHON = pythonDeVerdade();

describe.skipIf(!PYTHON)("Etapa 24: o worker em Python, contra um SDK de mentira (a forma da documentação)", () => {
  const SDK = join(AQUI, "sdk-antigravity-falso");
  /** O worker de verdade, com o pacote de mentira no lugar do instalado. */
  const agDoWorker = () => {
    const pasta = pastaTemporaria();
    const ag = criarAntigravity({ pasta, python: PYTHON!, worker: WORKER });
    return { ag, pasta };
  };
  /** O worker lê o SDK da pasta de pacotes do hub: aponta para o de mentira. */
  const comSdk = (pasta: string) => {
    const pacotes = join(pasta, "antigravity", "pacotes");
    mkdirSync(join(pasta, "antigravity"), { recursive: true });
    return pacotes;
  };

  it("monta o agente como a documentação manda: chave, instruções, nada embutido, só o Tool Gateway", async () => {
    const arquivo = join(pastaTemporaria(), "stub.jsonl");
    process.env.STUB_REGISTRO = arquivo;
    const { pasta } = agDoWorker();
    const ag = criarAntigravity({ pasta, python: [...PYTHON!], worker: WORKER });
    // O pacote "instalado" é o de mentira.
    const { cpSync } = await import("node:fs");
    cpSync(SDK, comSdk(pasta), { recursive: true });
    const textos: string[] = [];
    const r = await ag.rodar({
      chave: CHAVE,
      instrucoes: "Você é o Patch.",
      pedido: "Corrija o teste que falha.",
      cwd: pasta,
      gateway: { url: "http://127.0.0.1:1/mcp/etapa/abc" },
      aoTexto: (p) => textos.push(p),
    });
    // A entrega é o texto do último passo do agente.
    expect(r.texto).toBe("Resposta final: Corrija o teste que fa");
    expect(textos.join("")).toBe("Vou conferir. Resposta final: Corrija o teste que fa");
    expect(r).toMatchObject({ modelo: "gemini-4-hydrogen", tokens: { entrada: 12, saida: 5 }, retomada: false });
    const [config, chat] = registro(arquivo);
    expect(config).toMatchObject({
      api_key: CHAVE,
      system_instructions: "Você é o Patch.",
      workspaces: [pasta],
      desligadas: ["create_file", "edit_file", "run_command", "view_file"],
      mcp: [["hubagentes", "http://127.0.0.1:1/mcp/etapa/abc", 1800]],
      politicas: ["deny_all", "allow:hubagentes"],
      save_dir: join(pasta, "antigravity", "sessoes"),
      conversation_id: r.sessao,
      modo: "create_only",
      model: null,
      gemini_no_ambiente: null,
    });
    expect(chat).toEqual({ prompt: "Corrija o teste que falha." });

    // A nova tentativa continua a mesma conversa.
    const outra = await ag.rodar({ chave: CHAVE, instrucoes: "Você é o Patch.", pedido: "Corrija o teste que falha.", cwd: pasta, retomar: r.sessao });
    expect(outra).toMatchObject({ sessao: r.sessao, retomada: true });
    expect(registro(arquivo).at(-2)).toMatchObject({ modo: "resume", conversation_id: r.sessao });
    expect(String(registro(arquivo).at(-1)!.prompt)).toMatch(/^Nova tentativa desta etapa\./);

    // A conversa de antes sumiu: começa outra, com o pedido de sempre.
    const sumiu = await ag.rodar({ chave: CHAVE, instrucoes: "x", pedido: "Corrija.", cwd: pasta, retomar: "f".repeat(32) });
    expect(sumiu.retomada).toBe(false);
    expect(sumiu.sessao).not.toBe("f".repeat(32));
    expect(registro(arquivo).at(-1)).toEqual({ prompt: "Corrija." });
  });

  it("fala UTF-8 com o hub mesmo quando o sistema usa outra página de código (o Windows)", async () => {
    // No Windows, a entrada e a saída de um processo filho seguem a página de código do sistema
    // (cp1252). Aqui o Linux imita isso: sem o -I, o Python obedece ao PYTHONIOENCODING.
    process.env.PYTHONIOENCODING = "cp1252";
    const arquivo = join(pastaTemporaria(), "stub.jsonl");
    process.env.STUB_REGISTRO = arquivo;
    const { pasta } = agDoWorker();
    const ag = criarAntigravity({ pasta, python: PYTHON!.filter((a) => a !== "-I"), worker: WORKER });
    const { cpSync } = await import("node:fs");
    cpSync(SDK, comSdk(pasta), { recursive: true });
    // "→" e "✓" não existem no cp1252: sem UTF-8, o worker cairia ao devolver o texto.
    const r = await ag.rodar({ chave: CHAVE, modelo: "padrão", instrucoes: "Você é o Patch.", pedido: "Ação → revisão ✓ já", cwd: pasta });
    expect(r).toMatchObject({ texto: "Resposta final: Ação → revisão ✓ já", modelo: "gemini-4-hydrogen" });
    expect(registro(arquivo)[0]).toMatchObject({ system_instructions: "Você é o Patch.", model: null });
  });

  it("parar cancela a resposta no SDK", async () => {
    const arquivo = join(pastaTemporaria(), "stub.jsonl");
    process.env.STUB_REGISTRO = arquivo;
    process.env.STUB_LENTO = "1";
    const { pasta } = agDoWorker();
    const ag = criarAntigravity({ pasta, python: [...PYTHON!], worker: WORKER });
    const { cpSync } = await import("node:fs");
    cpSync(SDK, comSdk(pasta), { recursive: true });
    const controle = new AbortController();
    const textos: string[] = [];
    const rodando = ag.rodar({ chave: CHAVE, instrucoes: "x", pedido: "y", cwd: pasta, sinal: controle.signal, aoTexto: (p) => textos.push(p) });
    for (let i = 0; i < 200 && !textos.length; i++) await new Promise((ok) => setTimeout(ok, 20));
    controle.abort();
    await expect(rodando).rejects.toBeTruthy();
    for (let i = 0; i < 150 && !registro(arquivo).some((l) => l.cancelada); i++) await new Promise((ok) => setTimeout(ok, 20));
    expect(registro(arquivo).some((l) => l.cancelada)).toBe(true);
  });
});
