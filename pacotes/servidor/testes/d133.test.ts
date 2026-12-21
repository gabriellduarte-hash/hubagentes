/**
 * D133: o Grok Build da xAI (o CLI oficial, `grok`) como IA de terminal: o hub acha, instala pelo
 * instalador oficial, abre o login no navegador (sem código), confere o login pelo arquivo que o
 * Grok Build guarda (sem ler), e roda as etapas pelo ACP (`grok agent stdio`), com o modelo de verdade.
 *
 * Tudo com o programa de mentira (cli-falso.mjs, que vira o acp-falso.mjs em `agent stdio`): nenhum
 * instalador de verdade roda, nenhum site é chamado, e nada sai da casa de teste.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { testarAcp } from "../src/acp";
import { Banco } from "../src/banco";
import { type ClisDoHub, criarClis, receitaOficial } from "../src/clis";
import { criarCofre } from "../src/cofre";
import { criarIas } from "../src/ias";
import { comandoDoGrok, LOGIN_DO_GROK, motorGrok } from "../src/motores";
import { ate, pastaTemporaria } from "./apoio";
// @ts-expect-error: módulo de teste em JavaScript
import { criarProgramaFalso } from "./cli-falso-criar.mjs";

const WINDOWS = process.platform === "win32";
const CRIAR = pathToFileURL(join(import.meta.dirname, "cli-falso-criar.mjs")).href;

const abertos: ClisDoHub[] = [];
afterEach(() => {
  for (const c of abertos.splice(0)) c.parar();
  delete process.env.ACP_FALSO_REGISTRO;
});

/** Uma casa de teste com o Grok Build (ou sem), o login dele e os CLIs do hub. */
function casaComGrok(op: { instalado?: boolean; logado?: boolean } = {}) {
  const casa = pastaTemporaria();
  const ambiente: NodeJS.ProcessEnv = { PATH: "", LOCALAPPDATA: join(casa, "AppData", "Local"), APPDATA: join(casa, "AppData", "Roaming") };
  const pasta = join(casa, ".grok", "bin");
  const login = join(casa, ".grok", "auth.json");
  const programa: string | undefined = op.instalado ? criarProgramaFalso(pasta, "grok", { versao: "0.9.1", estado: login, sozinho: true }) : undefined;
  if (op.logado) {
    mkdirSync(join(casa, ".grok"), { recursive: true });
    criarArquivo(login);
  }
  const entradas: string[] = [];
  const clis = criarClis({ dados: pastaTemporaria(), casa, ambiente, pastasDoSistema: [], intervaloDoLogin: 200, aoEntrar: (c) => entradas.push(c) });
  abertos.push(clis);
  return { casa, ambiente, pasta, login, programa, clis, entradas };
}

function criarArquivo(caminho: string) {
  mkdirSync(join(caminho, ".."), { recursive: true });
  // O conteúdo não importa: o hub só confere se o arquivo existe.
  writeFileSync(caminho, "{}");
}

describe("D133: o Grok Build, achado, instalado e logado pelo hub", () => {
  it("o instalador oficial da xAI (o unificado, que confere o sha256), sem perguntas e sem mudar a pasta", () => {
    expect(receitaOficial("grok", "linux")).toMatchObject({ url: "https://x.ai/cli/unified/install.sh", interpretador: ["bash"], extensao: ".sh" });
    expect(receitaOficial("grok", "darwin").url).toBe("https://x.ai/cli/unified/install.sh");
    const windows = receitaOficial("grok", "win32");
    expect(windows).toMatchObject({ url: "https://x.ai/cli/unified/install.ps1", extensao: ".ps1" });
    expect(windows.interpretador).toContain("-File");
    for (const r of [receitaOficial("grok", "linux"), windows]) {
      expect(r.args("/qualquer")).toEqual([]);
      // Sem GROK_HOME: ele mudaria também o lugar do login.
      expect(r.env("/qualquer")).toEqual({});
    }
  });

  it("acha o grok na pasta oficial (~/.grok/bin); o link em ~/.local/bin é a mesma cópia", async () => {
    const { casa, pasta, programa, clis } = casaComGrok({ instalado: true });
    if (!WINDOWS) {
      mkdirSync(join(casa, ".local", "bin"), { recursive: true });
      symlinkSync(programa!, join(casa, ".local", "bin", "grok"));
    }
    const e = await clis.procurar("grok");
    expect(e).toMatchObject({ nome: "Grok Build", caminho: programa, versao: "0.9.1", pasta, pastaFixa: true });
    expect(e.copias).toHaveLength(1);
    expect(clis.comando("grok")).toEqual([programa]);
  });

  it("instala pelo instalador (de mentira) na pasta do instalador oficial", async () => {
    const { pasta, clis } = casaComGrok();
    const script = [`import { criarProgramaFalso } from ${JSON.stringify(CRIAR)};`, `criarProgramaFalso(${JSON.stringify(pasta)}, "grok", { versao: "0.9.2" });`, `console.log("grok instalado");`].join("\n");
    const deTeste = criarClis({
      dados: pastaTemporaria(),
      casa: join(pasta, "..", ".."),
      ambiente: { PATH: "" },
      pastasDoSistema: [],
      receitas: { grok: { url: "https://exemplo.test/grok", interpretador: [process.execPath], extensao: ".mjs", args: () => [], env: () => ({}) } },
      baixar: async () => script,
    });
    abertos.push(deTeste, clis);
    deTeste.instalar("grok");
    const fim = await ate(() => deTeste.estado("grok").instalacao, (p) => p?.fase === "pronto" || p?.fase === "erro");
    expect(fim).toMatchObject({ fase: "pronto" });
    expect(fim!.linhas.join("\n")).toContain(`Instalando em ${pasta} (a pasta do instalador oficial)`);
    expect(deTeste.estado("grok")).toMatchObject({ doHub: true, versao: "0.9.2" });
  });

  it("o login: abre o navegador sozinho, sem código; entrou quando o Grok Build guarda o login (o hub não lê)", async () => {
    const semGrok = casaComGrok();
    expect(await semGrok.clis.logado("grok")).toBeUndefined();
    await expect(semGrok.clis.entrar("grok")).rejects.toThrow(/Instalar/);

    const { login, clis, entradas } = casaComGrok({ instalado: true });
    expect(await clis.logado("grok")).toBe(false);
    const l = await clis.entrar("grok");
    expect(l).toMatchObject({ abreSozinho: true, pedeCodigo: false });
    await ate(() => clis.estado("grok").login, (x) => x?.fase === "pronto");
    expect(entradas).toEqual(["grok"]);
    expect(existsSync(login)).toBe(true);
    expect(readFileSync(`${login}.args`, "utf8").trim()).toBe("login");
    expect(await clis.logado("grok")).toBe(true);
    // O terminal, quando o login pelo painel não deu: o mesmo `grok login`.
    const abertosNoTerminal: string[][] = [];
    const comTerminal = criarClis({ dados: pastaTemporaria(), casa: join(login, "..", ".."), ambiente: { PATH: "" }, pastasDoSistema: [], abrirTerminal: (c) => (abertosNoTerminal.push(c), true) });
    abertos.push(comTerminal);
    await comTerminal.procurar("grok");
    comTerminal.entrarNoTerminal("grok");
    expect(abertosNoTerminal[0]?.slice(1)).toEqual(["login"]);
  });
});

describe("D133: o Grok Build pelo ACP", () => {
  it("o comando: `grok agent [--model x] stdio` (o padrão não manda modelo)", () => {
    expect(comandoDoGrok(["/x/grok"], "padrão")).toEqual(["/x/grok", "agent", "stdio"]);
    expect(comandoDoGrok(["/x/grok"], "")).toEqual(["/x/grok", "agent", "stdio"]);
    expect(comandoDoGrok(["/x/grok"], "grok-4.5-fast")).toEqual(["/x/grok", "agent", "--model", "grok-4.5-fast", "stdio"]);
  });

  it("usa o login guardado (authenticate cached_token) e lê o modelo e a lista das configOptions", async () => {
    const { programa } = casaComGrok({ instalado: true, logado: true });
    const registro = join(pastaTemporaria(), "acp.jsonl");
    process.env.ACP_FALSO_REGISTRO = registro;
    const t = await testarAcp(comandoDoGrok([programa!], ""), pastaTemporaria(), LOGIN_DO_GROK);
    expect(t).toMatchObject({ agente: "Grok Build 0.9.1", modelo: "grok-4.5", modelos: [{ id: "grok-4.5", nome: "Grok 4.5" }, { id: "grok-4.5-fast", nome: "Grok 4.5 Fast" }] });
    const recebido = readFileSync(registro, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { method?: string; params?: unknown });
    expect(recebido.map((m) => m.method).filter(Boolean)).toEqual(["initialize", "authenticate", "session/new"]);
    expect(recebido.find((m) => m.method === "authenticate")?.params).toEqual({ methodId: "cached_token", _meta: { headless: true } });
    // Sem pedido: o teste não gasta a cota da pessoa.
    expect(recebido.some((m) => m.method === "session/prompt")).toBe(false);
    const escolhido = await testarAcp(comandoDoGrok([programa!], "grok-4.5-fast"), pastaTemporaria(), LOGIN_DO_GROK);
    expect(escolhido.modelo).toBe("grok-4.5-fast");
  });

  it("sem login: diz para entrar pelo botão da página IAs", async () => {
    const { programa } = casaComGrok({ instalado: true });
    await expect(testarAcp(comandoDoGrok([programa!], ""), pastaTemporaria(), LOGIN_DO_GROK)).rejects.toThrow(
      "Grok Build 0.9.1 pede login. Em IAs, no Grok Build, clique em Entrar no navegador e tente de novo: o hub nunca vê a sua conta.",
    );
  });

  it("uma etapa: o texto, as ações e o modelo de verdade (o escolhido vai no comando)", async () => {
    const { programa } = casaComGrok({ instalado: true, logado: true });
    const motor = motorGrok(() => [programa!], undefined, pastaTemporaria);
    expect(motor.adaptador).toBe("acp");
    const eventos: string[] = [];
    const r = await motor.rodar({
      provedor: "grok",
      chave: "",
      modelo: "grok-4.5-fast",
      instrucoes: "Você é o desenvolvedor.",
      pedido: "Ajuste o total.",
      ferramentas: [],
      executar: async () => "",
      sinal: AbortSignal.timeout(20_000),
      aoEvento: (e) => eventos.push(e.tipo),
    });
    expect(r.texto).toContain("Vou ler e ajustar.");
    expect(r.modelo).toBe("grok-4.5-fast");
    expect(r.sessao?.id).toBe("sessao-1");
    expect(eventos).toContain("ferramenta_propria");
    expect(eventos.at(-1)).toBe("fim");
    const padrao = await motor.rodar({ provedor: "grok", chave: "", modelo: "padrão", instrucoes: "", pedido: "Oi", ferramentas: [], executar: async () => "", sinal: AbortSignal.timeout(20_000) });
    expect(padrao.modelo).toBe("grok-4.5");
  });
});

describe("D133: o Grok Build na página IAs", () => {
  /** As IAs do hub com só os CLIs de teste (sem Codex, Claude Code, Antigravity nem o Ollama de verdade). */
  function iasDeTeste(casa: ReturnType<typeof casaComGrok>) {
    const dados = pastaTemporaria();
    const ias = criarIas({
      banco: new Banco(dados),
      cofre: criarCofre(dados, "arquivo"),
      clis: casa.clis,
      buscar: (async () => {
        throw new Error("sem rede nos testes");
      }) as typeof fetch,
      comandoOllama: [join(casa.casa, "nada", "ollama")],
    });
    return ias;
  }

  it("instalado e com login: conecta sozinho, testa sem gastar pedido, mostra o modelo e a lista", async () => {
    const casa = casaComGrok({ instalado: true, logado: true });
    const ias = iasDeTeste(casa);
    const d = await ias.detectar();
    expect(d.clis?.find((c) => c.cli === "grok")).toMatchObject({ caminho: casa.programa, logado: true });
    expect(ias.conectadas()).toEqual(["grok"]);
    expect(ias.chaveDe("grok")).toBe("");
    const t = await ias.testar("grok");
    expect(t).toMatchObject({ modelo: "padrão", respondeu: "grok-4.5", totalModelos: 2 });
    expect(ias.estado().reais).toEqual({ "grok:padrão": "grok-4.5" });
    expect((await ias.modelos("grok")).map((m) => m.id)).toEqual(["padrão", "grok-4.5", "grok-4.5-fast"]);
    expect(await ias.modeloPadrao("grok")).toBe("padrão");
    expect(ias.motorDe("grok").adaptador).toBe("acp");
    // Saiu da conta (o arquivo do login sumiu): deixa de contar como conectado.
    rmSync(casa.login);
    await ias.detectar();
    expect(ias.conectadas()).toEqual([]);
  });

  it("sem o programa ou sem login: o teste diz o que fazer", async () => {
    const semGrok = iasDeTeste(casaComGrok());
    await expect(semGrok.conectar("grok", "")).rejects.toMatchObject({ tipo: "config", ajuda: { texto: "Em IAs, no Grok Build, clique em Instalar." } });
    const semLogin = iasDeTeste(casaComGrok({ instalado: true }));
    await expect(semLogin.conectar("grok", "")).rejects.toMatchObject({ tipo: "chave", ajuda: { texto: "Em IAs, no Grok Build, clique em Entrar no navegador." } });
    expect(semLogin.conectadas()).toEqual([]);
  });
});
