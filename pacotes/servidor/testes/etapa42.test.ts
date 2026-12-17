/**
 * Etapa 42 (D103): as IAs de terminal achadas, instaladas e logadas pelo hub.
 *
 * Tudo com programas e instaladores de mentira (cli-falso.mjs): nenhum instalador de verdade roda,
 * nenhum site é chamado, e as pastas do sistema ficam de fora (só a "casa" de teste).
 */
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { type Cli, type ClisDoHub, compararVersoes, criarClis, enderecoNoTexto, limparLinha, type OpcoesClis, type Receita, receitaOficial, versaoDe } from "../src/clis";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";
// @ts-expect-error: módulo de teste em JavaScript
import { criarProgramaFalso } from "./cli-falso-criar.mjs";

const WINDOWS = process.platform === "win32";
const CRIAR = pathToFileURL(join(import.meta.dirname, "cli-falso-criar.mjs")).href;
const nomeDe = (nome: string) => (WINDOWS ? `${nome}.cmd` : nome);

const abertos: ClisDoHub[] = [];
const hubs: ServidorHub[] = [];
afterEach(async () => {
  for (const c of abertos.splice(0)) c.parar();
  for (const h of hubs.splice(0)) await h.fechar();
});

/** Uma casa de teste: a pasta oficial de cada um (Windows e os outros) e um PATH vazio. */
function casaDeTeste() {
  const casa = pastaTemporaria();
  const ambiente: NodeJS.ProcessEnv = { PATH: "", LOCALAPPDATA: join(casa, "AppData", "Local"), APPDATA: join(casa, "AppData", "Roaming") };
  const oficial = (cli: Cli) => (WINDOWS && cli === "codex" ? join(casa, "AppData", "Local", "Programs", "OpenAI", "Codex", "bin") : WINDOWS && cli === "antigravity" ? join(casa, "AppData", "Local", "agy", "bin") : join(casa, ".local", "bin"));
  const npm = WINDOWS ? join(casa, "AppData", "Roaming", "npm") : join(casa, ".npm-global", "bin");
  return { casa, ambiente, oficial, npm };
}

function clisDeTeste(extra: Partial<OpcoesClis> & { casa: string; ambiente: NodeJS.ProcessEnv }) {
  const dados = pastaTemporaria();
  const mudancas: [Cli, boolean][] = [];
  const entradas: Cli[] = [];
  const clis = criarClis({ dados, pastasDoSistema: [], intervaloDoLogin: 300, aoMudar: (c, t) => mudancas.push([c, t]), aoEntrar: (c) => entradas.push(c), ...extra });
  abertos.push(clis);
  return { clis, dados, mudancas, entradas };
}

/** Um instalador de mentira: um script Node que põe o programa na pasta que o hub mandou. */
function instaladorFalso(nome: string, versao: string, codigo = 0): { receita: Receita; script: string } {
  const script = [
    `import { criarProgramaFalso } from ${JSON.stringify(CRIAR)};`,
    `const pasta = process.argv[2];`,
    `console.log("\\u001b[32mBaixando ${nome} ${versao}...\\u001b[0m");`,
    `console.log("Conferindo o sha256... ok");`,
    codigo ? `console.error("falhou no meio"); process.exit(${codigo});` : `criarProgramaFalso(pasta, ${JSON.stringify(nome)}, { versao: ${JSON.stringify(versao)} });`,
    `console.log("Instalado em " + pasta);`,
  ].join("\n");
  return { script, receita: { url: "https://exemplo.test/instalar", interpretador: [process.execPath], extensao: ".mjs", args: (pasta) => [pasta], env: () => ({}) } };
}

async function ate<T>(ler: () => T, pronto: (v: T) => boolean, ms = 8000): Promise<T> {
  const fim = Date.now() + ms;
  for (;;) {
    const v = ler();
    if (pronto(v)) return v;
    if (Date.now() > fim) throw new Error(`não chegou: ${JSON.stringify(v)}`);
    await new Promise((r) => setTimeout(r, 40));
  }
}

describe("Etapa 42: achar as IAs de terminal antes de instalar", () => {
  it("acha as cópias, usa a da pasta oficial e guarda o caminho (não o primeiro do PATH)", async () => {
    const { casa, ambiente, oficial, npm } = casaDeTeste();
    const daOficial = criarProgramaFalso(oficial("claude_code"), "claude", { versao: "2.1.400" });
    const doNpm = criarProgramaFalso(npm, "claude", { versao: "2.1.900" });
    // O PATH acha a do npm primeiro (o que bagunçou a versão de teste).
    const { clis, dados, mudancas } = clisDeTeste({ casa, ambiente: { ...ambiente, PATH: npm } });
    const e = await clis.procurar("claude_code");
    expect(e).toMatchObject({ caminho: daOficial, versao: "2.1.400", escolha: "hub", doHub: false, pastaFixa: true, pasta: oficial("claude_code") });
    expect(e.copias.map((c) => [c.caminho, c.origem, c.versao, c.funciona])).toEqual([
      [daOficial, "oficial", "2.1.400", true],
      [doNpm, "npm", "2.1.900", true],
    ]);
    expect(clis.comando("claude_code")).toEqual([daOficial]);
    expect(JSON.parse(readFileSync(join(dados, "config.json"), "utf8")).clis.claude_code).toMatchObject({ caminho: daOficial, escolha: "hub" });
    expect(mudancas).toContainEqual(["claude_code", true]);
    // Sem nada achado, nunca o nome solto (num ambiente de teste, ele acharia o programa de verdade
    // do computador): o caminho oficial, que não existe, e o programa conta como não instalado.
    const oficialDoAgy = join(oficial("antigravity"), WINDOWS ? "agy.exe" : "agy");
    expect(clis.comando("antigravity")).toEqual([oficialDoAgy]);
    expect((await clis.procurar("antigravity")).caminho).toBeUndefined();
    expect(clis.comando("antigravity")).toEqual([oficialDoAgy]);
    // Com o ambiente de verdade, antes da primeira procura, o nome no PATH (como antes).
    const real = criarClis({ dados: pastaTemporaria(), pastasDoSistema: [] });
    abertos.push(real);
    expect(real.comando("antigravity")).toEqual(["agy"]);
  });

  it.skipIf(WINDOWS)("um link para a mesma cópia conta uma vez só", async () => {
    const { casa, ambiente, oficial } = casaDeTeste();
    const daOficial = criarProgramaFalso(oficial("claude_code"), "claude", { versao: "2.1.400" });
    const outra = join(casa, "outra-pasta");
    mkdirSync(outra);
    symlinkSync(daOficial, join(outra, "claude"));
    const { clis } = clisDeTeste({ casa, ambiente: { ...ambiente, PATH: outra } });
    expect((await clis.procurar("claude_code")).copias).toHaveLength(1);
  });

  it("sem a oficial, a mais nova que funciona; a escolha da pessoa vale mesmo depois de aparecer a oficial", async () => {
    const { casa, ambiente, oficial, npm } = casaDeTeste();
    const velha = criarProgramaFalso(npm, "codex", { versao: "0.90.0" });
    const nova = criarProgramaFalso(join(casa, "outra"), "codex", { versao: "0.98.1" });
    const quebrada = criarProgramaFalso(join(casa, "quebrada"), "codex", { versao: "quebrado" });
    const { clis, dados } = clisDeTeste({ casa, ambiente: { ...ambiente, PATH: [join(casa, "quebrada"), join(casa, "outra")].join(WINDOWS ? ";" : ":") } });
    const e = await clis.procurar("codex");
    expect(e.caminho).toBe(nova);
    expect(e.copias.find((c) => c.caminho === quebrada)).toMatchObject({ funciona: false });
    await expect(clis.usar("codex", quebrada)).rejects.toThrow(/não respondeu/);
    await expect(clis.usar("codex", join(casa, "nao-existe"))).rejects.toThrow(/não está mais/);
    expect(await clis.usar("codex", velha)).toMatchObject({ caminho: velha, escolha: "pessoa" });
    criarProgramaFalso(oficial("codex"), "codex", { versao: "0.99.0" });
    expect((await clis.procurar("codex")).caminho).toBe(velha);
    // Um hub novo lê a escolha guardada.
    const outro = criarClis({ dados, casa, ambiente, pastasDoSistema: [] });
    expect(outro.comando("codex")).toEqual([velha]);
    // A escolhida sumiu: volta para a oficial.
    rmSync(velha);
    expect((await clis.procurar("codex")).caminho).toBe(join(oficial("codex"), nomeDe("codex")));
  });

  it("HUBAGENTES_… vem antes de tudo e o hub de teste não instala nada", async () => {
    const { casa, ambiente } = casaDeTeste();
    const falso = [process.execPath, join(import.meta.dirname, "cli-falso.mjs")];
    const { clis } = clisDeTeste({ casa, ambiente: { ...ambiente, HUBAGENTES_AGY: JSON.stringify(falso) } });
    expect(clis.comando("antigravity")).toEqual(falso);
    expect(await clis.procurar("antigravity")).toMatchObject({ doAmbiente: true, caminho: falso.join(" "), versao: "1.0.0" });
    clis.instalar("antigravity");
    expect(await ate(() => clis.estado("antigravity").instalacao, (p) => p?.fase === "erro")).toMatchObject({ erro: expect.stringMatching(/teste/) });
  });

  it("versões, linhas do terminal e o endereço do login", () => {
    expect(versaoDe("2.1.400 (Claude Code)")).toBe("2.1.400");
    expect(versaoDe("codex-cli 0.98.0")).toBe("0.98.0");
    expect(versaoDe("agy version 1.2.3-beta.1")).toBe("1.2.3-beta.1");
    expect(compararVersoes("2.1.10", "2.1.9")).toBeGreaterThan(0);
    expect(compararVersoes(undefined, "0.0.1")).toBeLessThan(0);
    expect(limparLinha("\u001b[32m✔ Instalado\u001b[0m  ")).toBe("✔ Instalado");
    expect(enderecoNoTexto("visit: \u001b[4mhttps://claude.ai/oauth/authorize?code=true&x=1\u001b[0m.")).toBe("https://claude.ai/oauth/authorize?code=true&x=1");
    expect(enderecoNoTexto("sem endereço http://inseguro.test")).toBeUndefined();
  });

  it("os instaladores oficiais: a pasta do hub vai para o instalador (o Claude Code não deixa escolher)", () => {
    const linux = { codex: receitaOficial("codex", "linux"), claude: receitaOficial("claude_code", "linux"), agy: receitaOficial("antigravity", "linux") };
    expect(linux.codex).toMatchObject({ url: "https://chatgpt.com/codex/install.sh", interpretador: ["sh"] });
    expect(linux.codex.env("/casa/.local/bin")).toEqual({ CODEX_INSTALL_DIR: "/casa/.local/bin", CODEX_NON_INTERACTIVE: "1" });
    expect(linux.claude).toMatchObject({ url: "https://claude.ai/install.sh", interpretador: ["bash"] });
    expect(linux.claude.args("/x")).toEqual([]);
    expect(linux.agy.args("/casa/.local/bin")).toEqual(["--dir", "/casa/.local/bin"]);
    const win = { codex: receitaOficial("codex", "win32"), agy: receitaOficial("antigravity", "win32"), claude: receitaOficial("claude_code", "win32") };
    expect(win.claude.url).toBe("https://claude.ai/install.ps1");
    expect(win.codex.interpretador).toEqual(["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]);
    expect(win.codex.env("C:\\x")).toMatchObject({ CODEX_INSTALL_DIR: "C:\\x" });
    expect(win.agy.args("C:\\x")).toEqual(["-d", "C:\\x"]);
  });
});

describe("Etapa 42: instalar pelo hub", () => {
  it("já instalado: não baixa nem instala outra cópia", async () => {
    const { casa, ambiente, npm } = casaDeTeste();
    const doNpm = criarProgramaFalso(npm, "claude", { versao: "2.1.0" });
    let baixou = 0;
    const { clis } = clisDeTeste({ casa, ambiente, baixar: async () => (baixou++, "") });
    clis.instalar("claude_code");
    const p = await ate(() => clis.estado("claude_code").instalacao, (v) => v?.fase === "pronto");
    expect(p).toMatchObject({ jaEstava: true });
    expect(p!.linhas.join("\n")).toContain(doNpm);
    expect(baixou).toBe(0);
  });

  it("instala pelo instalador na pasta do hub, mostra as linhas e passa a usar a cópia nova", async () => {
    const { casa, ambiente, oficial } = casaDeTeste();
    const { receita, script } = instaladorFalso("agy", "1.4.0");
    const pedidos: string[] = [];
    const { clis, dados, mudancas } = clisDeTeste({ casa, ambiente, receitas: { antigravity: receita }, baixar: async (url) => (pedidos.push(url), script) });
    const inicio = clis.instalar("antigravity");
    expect(inicio.fase).toBe("baixando");
    // Clicar de novo enquanto instala não começa outra.
    expect(clis.instalar("antigravity")).toBe(inicio);
    const p = await ate(() => clis.estado("antigravity").instalacao, (v) => v?.fase === "pronto" || v?.fase === "erro");
    expect(p).toMatchObject({ fase: "pronto" });
    expect(pedidos).toEqual(["https://exemplo.test/instalar"]);
    const linhas = p!.linhas.join("\n");
    expect(linhas).toContain("Baixando agy 1.4.0...");
    expect(linhas).not.toContain("\u001b");
    const caminho = join(oficial("antigravity"), nomeDe("agy"));
    expect(clis.estado("antigravity")).toMatchObject({ caminho, versao: "1.4.0", doHub: true, escolha: "hub" });
    expect(clis.comando("antigravity")).toEqual([caminho]);
    expect(JSON.parse(readFileSync(join(dados, "config.json"), "utf8")).clis.antigravity).toMatchObject({ caminho, doHub: true });
    expect(mudancas).toContainEqual(["antigravity", true]);
  });

  it("o instalador falhou: diz o código e mostra o que ele escreveu; uma página no lugar do script também", async () => {
    const { casa, ambiente } = casaDeTeste();
    const { receita, script } = instaladorFalso("codex", "0.98.0", 3);
    const { clis } = clisDeTeste({ casa, ambiente, receitas: { codex: receita }, baixar: async () => script });
    clis.instalar("codex");
    const p = await ate(() => clis.estado("codex").instalacao, (v) => v?.fase === "erro");
    expect(p!.erro).toMatch(/código 3/);
    expect(p!.linhas).toContain("falhou no meio");
    expect(clis.estado("codex").caminho).toBeUndefined();

    const pagina = clisDeTeste({ casa, ambiente, receitas: { codex: receita }, baixar: async () => "<!DOCTYPE html><html>portal</html>" }).clis;
    pagina.instalar("codex");
    expect((await ate(() => pagina.estado("codex").instalacao, (v) => v?.fase === "erro"))!.erro).toMatch(/página/);

    const semRede = clisDeTeste({ casa, ambiente, receitas: { codex: receita }, baixar: async () => Promise.reject(new Error("sem internet")) }).clis;
    semRede.instalar("codex");
    expect((await ate(() => semRede.estado("codex").instalacao, (v) => v?.fase === "erro"))!.erro).toMatch(/sem internet/);
  });

  it("terminou sem pôr o programa na pasta: avisa em vez de dizer pronto", async () => {
    const { casa, ambiente } = casaDeTeste();
    const receita: Receita = { url: "https://exemplo.test/x", interpretador: [process.execPath], extensao: ".mjs", args: () => [], env: () => ({}) };
    const { clis } = clisDeTeste({ casa, ambiente, receitas: { claude_code: receita }, baixar: async () => "console.log('nada')" });
    clis.instalar("claude_code");
    expect((await ate(() => clis.estado("claude_code").instalacao, (v) => v?.fase === "erro"))!.erro).toMatch(/não achou o claude/);
  });
});

describe("Etapa 42: entrar pelo hub (o login é do próprio programa)", () => {
  it("Claude Code: o hub lê o endereço, a pessoa cola o código e o hub percebe que entrou", async () => {
    const { casa, ambiente, oficial } = casaDeTeste();
    const estado = join(casa, "logado");
    criarProgramaFalso(oficial("claude_code"), "claude", { versao: "2.1.400", estado });
    const { clis, entradas } = clisDeTeste({ casa, ambiente });
    // Sem procurar antes: o hub procura (e nunca roda o nome solto do PATH).
    expect(await clis.logado("claude_code")).toBe(false);
    expect(await clisDeTeste({ casa: pastaTemporaria(), ambiente }).clis.logado("claude_code")).toBeUndefined();
    const login = await clis.entrar("claude_code");
    expect(login).toMatchObject({ fase: "esperando", url: "https://exemplo.test/entrar?codigo=abc", abreSozinho: true, pedeCodigo: true });
    expect(readFileSync(`${estado}.args`, "utf8").trim()).toBe("auth login");
    expect(() => clis.codigo("claude_code", "dois\ncodigos")).toThrow(/só o código/);
    clis.codigo("claude_code", "  CODIGO-CERTO ");
    expect(await ate(() => clis.estado("claude_code").login, (l) => l?.fase === "pronto")).toMatchObject({ codigoEnviado: true });
    expect(entradas).toEqual(["claude_code"]);
    expect(await clis.logado("claude_code")).toBe(true);
    // Já logado: entrar de novo não abre outro login.
    expect(await clis.entrar("claude_code")).toMatchObject({ fase: "pronto" });
  });

  it("código errado: avisa e deixa tentar de novo", async () => {
    const { casa, ambiente, oficial } = casaDeTeste();
    criarProgramaFalso(oficial("claude_code"), "claude", { estado: join(casa, "logado") });
    const { clis, entradas } = clisDeTeste({ casa, ambiente });
    await clis.entrar("claude_code");
    clis.codigo("claude_code", "ERRADO");
    expect((await ate(() => clis.estado("claude_code").login, (l) => l?.fase === "erro"))!.erro).toMatch(/código não deu certo/);
    expect(entradas).toEqual([]);
    expect(() => clis.codigo("claude_code", "CODIGO-CERTO")).toThrow(/não está esperando/);
    expect(await clis.entrar("claude_code")).toMatchObject({ fase: "esperando" });
  });

  it("agy: sem abrir o navegador sozinho (o painel abre) e o hub percebe quando entra pela página", async () => {
    const { casa, ambiente, oficial } = casaDeTeste();
    const estado = join(casa, "logado");
    criarProgramaFalso(oficial("antigravity"), "agy", { estado, sozinho: true });
    const { clis, entradas } = clisDeTeste({ casa, ambiente });
    expect(await clis.entrar("antigravity")).toMatchObject({ abreSozinho: false, url: "https://exemplo.test/entrar?codigo=abc" });
    expect(readFileSync(`${estado}.args`, "utf8").trim()).toBe("login --no-browser");
    await ate(() => clis.estado("antigravity").login, (l) => l?.fase === "pronto");
    expect(entradas).toEqual(["antigravity"]);
  });

  it("no terminal (quando o painel não dá): abre o comando numa janela e confere até a pessoa entrar", async () => {
    const { casa, ambiente, oficial } = casaDeTeste();
    const estado = join(casa, "logado");
    const programa = criarProgramaFalso(oficial("claude_code"), "claude", { estado });
    const abertos: string[][] = [];
    const { clis, entradas } = clisDeTeste({ casa, ambiente, abrirTerminal: (c) => (abertos.push(c), true) });
    await clis.procurar("claude_code");
    expect(clis.entrarNoTerminal("claude_code")).toMatchObject({ fase: "esperando", noTerminal: true });
    expect(abertos).toEqual([[programa, "auth", "login"]]);
    writeFileSync(estado, "1");
    await ate(() => clis.estado("claude_code").login, (l) => l?.fase === "pronto");
    expect(entradas).toEqual(["claude_code"]);
    const semTerminal = clisDeTeste({ casa, ambiente, abrirTerminal: () => false }).clis;
    await semTerminal.procurar("antigravity");
    expect(semTerminal.entrarNoTerminal("antigravity").erro).toMatch(/Instalar/);
    criarProgramaFalso(oficial("antigravity"), "agy", { estado });
    await semTerminal.procurar("antigravity");
    expect(semTerminal.entrarNoTerminal("antigravity").erro).toMatch(/rode: agy login/);
  });

  it("sem o programa: pede para instalar antes", async () => {
    const { casa, ambiente } = casaDeTeste();
    const { clis } = clisDeTeste({ casa, ambiente });
    await expect(clis.entrar("claude_code")).rejects.toThrow(/Instalar/);
  });
});

describe("Etapa 42: pelo painel (/api/ia/clis)", () => {
  it("instala, acompanha, escolhe a cópia e recusa o que não foi achado", async () => {
    const { casa, ambiente, npm } = casaDeTeste();
    const { receita, script } = instaladorFalso("agy", "1.4.0");
    const doNpm = criarProgramaFalso(npm, "codex", { versao: "0.90.0" });
    const hub = await iniciarServidor({
      armazem: armazemDeTeste(),
      catalogo,
      porta: 0,
      agendar: false,
      pastaSaidas: pastaTemporaria(),
      opcoesClis: { casa, ambiente, pastasDoSistema: [], receitas: { antigravity: receita }, baixar: async () => script },
    });
    hubs.push(hub);
    const post = async (acao: string, corpo: Record<string, unknown>) => {
      const r = await fetch(`${hub.url}/api/ia/clis/${acao}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
    };
    const procurados = (await post("procurar", {})).corpo.clis as { cli: string; caminho?: string }[];
    expect(procurados.map((c) => c.cli)).toEqual(["codex", "claude_code", "antigravity"]);
    expect(procurados[0]!.caminho).toBe(doNpm);
    expect((await post("instalar", { cli: "antigravity" })).status).toBe(200);
    const estado = async () => ((await (await fetch(`${hub.url}/api/ia/clis`)).json()) as { clis: { cli: string; instalacao?: { fase: string }; caminho?: string }[] }).clis;
    const fim = Date.now() + 8000;
    let agy = (await estado())[2]!;
    while (agy.instalacao?.fase !== "pronto" && Date.now() < fim) {
      await new Promise((r) => setTimeout(r, 50));
      agy = (await estado())[2]!;
    }
    expect(agy).toMatchObject({ instalacao: { fase: "pronto" }, caminho: expect.stringContaining("agy") });
    expect(await post("usar", { cli: "codex", caminho: join(casa, "qualquer", "codex") })).toMatchObject({ status: 400 });
    expect(await post("instalar", { cli: "outra" })).toMatchObject({ status: 400 });
    expect(await post("codigo", { cli: "claude_code", codigo: "x" })).toMatchObject({ status: 400 });
    expect(await post("usar", { cli: "codex", caminho: doNpm })).toMatchObject({ status: 200, corpo: { cli: { escolha: "pessoa" } } });
  });
});
