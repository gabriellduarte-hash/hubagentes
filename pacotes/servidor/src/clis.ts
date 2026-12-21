/**
 * Etapa 42 (D103): as IAs de terminal (Codex, Claude Code, o Antigravity do Google, o `agy`, e o
 * Grok Build da xAI, o `grok`, D133) achadas, instaladas e logadas pelo hub, sem a pessoa copiar
 * comandos para o terminal.
 *
 * - **Achar antes de instalar:** o hub procura cada programa nas pastas dos instaladores oficiais,
 *   do npm (com nvm, Volta, pnpm, bun), do Homebrew, do WinGet e no PATH, e confere cada cópia
 *   (`--version`). Achando uma que funciona, usa essa em vez de instalar outra.
 * - **Uma cópia só:** o hub guarda o caminho do arquivo que usa (config.json, `clis`) e roda sempre
 *   esse arquivo, não o primeiro que o PATH achar (na versão de teste, duas instalações do Claude
 *   Code e o PATH pegando a velha). Ordem da escolha: a que a pessoa escolheu ("Usar esta"); a da
 *   pasta oficial; a guardada; a mais nova. As outras aparecem como "outras cópias".
 * - **A pasta é do hub:** ao instalar, o hub diz ao instalador oficial onde pôr o programa (Codex:
 *   CODEX_INSTALL_DIR; agy: --dir / -d). É a pasta oficial de cada um, a mesma que o instalador
 *   usaria: se a pessoa instalar pelo terminal depois, cai na mesma cópia, não numa segunda. O
 *   instalador do Claude Code não deixa escolher (sempre ~/.local/bin); o do Grok Build também não
 *   (sempre ~/.grok/bin, com um link em ~/.local/bin).
 * - **Instalar:** o hub baixa o script oficial (o mesmo do `curl … | bash` e do `irm … | iex` das
 *   documentações), roda sem perguntas e mostra as linhas no progresso. O próprio script confere o
 *   download (sha256 ou sha512).
 * - **Entrar:** o login é do próprio programa; o hub nunca vê senha nem token. Claude Code:
 *   `claude auth login`; agy: `agy login --no-browser`; Grok Build: `grok login` (abre o navegador
 *   sozinho, sem código). O hub lê o endereço da página de login, o
 *   painel abre no navegador e, se a página mostrar um código, a pessoa cola no hub, que passa ao
 *   programa. Se o programa não aceitar o login assim, o hub abre o login numa janela de terminal.
 *   O Codex entra pelo app-server (codex.ts).
 */
import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, win32 } from "node:path";
import { lerConfig, mudarConfig } from "./integracoes";
import { comandoParaRodar, encerrarProcesso, localizarPrograma } from "./programas";

export type Cli = "codex" | "claude_code" | "antigravity" | "grok";
export const CLIS = ["codex", "claude_code", "antigravity", "grok"] as const satisfies readonly Cli[];

/** Por onde a cópia foi instalada (pela pasta onde está). */
export type OrigemDaCopia = "oficial" | "npm" | "homebrew" | "winget" | "app" | "caminho" | "ambiente";

export interface CopiaDoCli {
  caminho: string;
  origem: OrigemDaCopia;
  versao?: string | undefined;
  /** Respondeu ao `--version`. */
  funciona: boolean;
}

export interface ProgressoDaInstalacao {
  fase: "baixando" | "instalando" | "conferindo" | "pronto" | "erro";
  /** As últimas linhas do instalador (o que apareceria no terminal). */
  linhas: string[];
  erro?: string | undefined;
  /** Já estava instalado: o hub não instalou outra cópia. */
  jaEstava?: boolean | undefined;
  inicio: string;
}

export interface LoginDoCli {
  fase: "abrindo" | "esperando" | "pronto" | "erro";
  /** A página de login, quando o programa mostra. */
  url?: string | undefined;
  /** O programa abre o navegador sozinho (o painel só mostra o link, para abrir de novo). */
  abreSozinho: boolean;
  /** A página pode mostrar um código para colar no hub. */
  pedeCodigo: boolean;
  codigoEnviado?: boolean | undefined;
  /** O login está numa janela de terminal que o hub abriu (quando não deu pelo painel). */
  noTerminal?: boolean | undefined;
  erro?: string | undefined;
}

export interface EstadoDoCli {
  cli: Cli;
  nome: string;
  /** O arquivo que o hub roda. Sem ele, o programa não foi achado. */
  caminho?: string | undefined;
  versao?: string | undefined;
  /** Quem escolheu esta cópia: o hub (automático) ou a pessoa ("Usar esta"). */
  escolha?: "hub" | "pessoa" | undefined;
  /** Esta cópia foi instalada pelo hub. */
  doHub: boolean;
  /** Onde o hub instala. */
  pasta: string;
  /** O instalador não deixa escolher a pasta (o Claude Code e o Grok Build). */
  pastaFixa: boolean;
  /** Todas as cópias achadas, a escolhida primeiro. */
  copias: CopiaDoCli[];
  /** O comando veio de HUBAGENTES_… (os testes e o hub de teste). */
  doAmbiente: boolean;
  instalacao?: ProgressoDaInstalacao | undefined;
  login?: LoginDoCli | undefined;
}

/** Um instalador oficial: o script e como rodá-lo sem perguntas, na pasta do hub. */
export interface Receita {
  url: string;
  /** O programa que roda o script, com os argumentos antes dele. */
  interpretador: string[];
  extensao: string;
  args: (pasta: string) => string[];
  env: (pasta: string) => Record<string, string>;
}

export interface OpcoesClis {
  /** A pasta de dados do hub (config.json guarda a escolha). */
  dados: string;
  casa?: string | undefined;
  ambiente?: NodeJS.ProcessEnv | undefined;
  plataforma?: NodeJS.Platform | undefined;
  /**
   * As pastas do sistema (Homebrew, /usr/local/bin, o app do ChatGPT). Os testes passam [] para
   * não achar o que está instalado de verdade no computador.
   */
  pastasDoSistema?: readonly string[] | undefined;
  /** Os instaladores (os testes trocam pelos de mentira). */
  receitas?: Partial<Record<Cli, Receita>> | undefined;
  /** Baixa o script do instalador (os testes trocam). */
  baixar?: ((url: string) => Promise<string>) | undefined;
  /** Abre um comando numa janela de terminal (os testes trocam). */
  abrirTerminal?: ((comando: string[]) => boolean) | undefined;
  /** Algo mudou (progresso, login). `trocouCaminho`: o hub passou a usar outro arquivo. */
  aoMudar?: ((cli: Cli, trocouCaminho: boolean) => void) | undefined;
  /** O login terminou bem. */
  aoEntrar?: ((cli: Cli) => void) | undefined;
  /** Intervalo entre as conferências do login, em ms. */
  intervaloDoLogin?: number | undefined;
  /** Tempo máximo do instalador, em ms. */
  limiteDaInstalacao?: number | undefined;
  /** Tempo máximo do login, em ms. */
  limiteDoLogin?: number | undefined;
}

export interface ClisDoHub {
  /**
   * O comando para rodar: o arquivo escolhido (HUBAGENTES_… vem antes). Sem nada achado, o nome no
   * PATH só antes da primeira procura; depois, o caminho oficial (que não existe: "não instalado").
   */
  comando(cli: Cli): string[];
  /** Procura as cópias, escolhe uma e guarda a escolha. */
  procurar(cli: Cli): Promise<EstadoDoCli>;
  procurarTodos(): Promise<EstadoDoCli[]>;
  /** O último estado, sem procurar de novo (para acompanhar a instalação e o login). */
  estado(cli: Cli): EstadoDoCli;
  /** A pessoa escolheu outra das cópias achadas. */
  usar(cli: Cli, caminho: string): Promise<EstadoDoCli>;
  /** Instala (ou atualiza) pelo instalador oficial. Achando uma cópia que funciona, não instala outra. */
  instalar(cli: Cli, opcoes?: { atualizar?: boolean }): ProgressoDaInstalacao;
  cancelarInstalacao(cli: Cli): void;
  /** Começa o login do programa (Claude Code, agy e Grok Build). Espera o endereço da página por uns segundos. */
  entrar(cli: Exclude<Cli, "codex">): Promise<LoginDoCli>;
  /** O código que a página de login mostrou, para o programa. */
  codigo(cli: Exclude<Cli, "codex">, texto: string): LoginDoCli;
  /** Abre o login numa janela de terminal (quando não deu pelo painel). */
  entrarNoTerminal(cli: Exclude<Cli, "codex">): LoginDoCli;
  /** A pessoa já entrou? undefined: não deu para saber (sem o programa). */
  logado(cli: Exclude<Cli, "codex">): Promise<boolean | undefined>;
  parar(): void;
}

const NOMES: Record<Cli, string> = { codex: "Codex", claude_code: "Claude Code", antigravity: "Antigravity", grok: "Grok Build" };
/** O nome do programa no terminal. */
export const PROGRAMAS: Record<Cli, string> = { codex: "codex", claude_code: "claude", antigravity: "agy", grok: "grok" };
/** O comando de mentira dos testes e do hub de teste. */
const VARIAVEIS: Record<Cli, string> = { codex: "HUBAGENTES_CODEX", claude_code: "HUBAGENTES_CLAUDE_CODE", antigravity: "HUBAGENTES_AGY", grok: "HUBAGENTES_GROK" };
/** Os instaladores que não deixam escolher a pasta. */
const PASTA_FIXA: ReadonlySet<Cli> = new Set(["claude_code", "grok"]);

/**
 * Os instaladores oficiais (conferidos nas documentações e nos scripts em 2026-12-17):
 * - Claude Code: claude.ai/install.sh | install.ps1 → ~/.local/bin/claude (sem escolha de pasta).
 * - Codex: chatgpt.com/codex/install.sh | install.ps1 → CODEX_INSTALL_DIR (CODEX_NON_INTERACTIVE=1).
 * - agy: antigravity.google/cli/install.sh (--dir) | install.ps1 (-d).
 * - Grok Build (D133, conferido em docs.grok.com/build em 2026-12-21): x.ai/cli/unified/install.sh |
 *   install.ps1 → ~/.grok/bin/grok (o .sh põe um link em ~/.local/bin). Os dois conferem o sha256 e
 *   não perguntam nada. A pasta muda só com GROK_HOME, que muda também o login: o hub não mexe.
 */
function receitasOficiais(windows: boolean): Record<Cli, Receita> {
  const powershell = ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"];
  const nada = () => ({});
  const codexEnv = (pasta: string) => ({ CODEX_INSTALL_DIR: pasta, CODEX_NON_INTERACTIVE: "1" });
  if (windows) {
    return {
      claude_code: { url: "https://claude.ai/install.ps1", interpretador: powershell, extensao: ".ps1", args: () => [], env: nada },
      codex: { url: "https://chatgpt.com/codex/install.ps1", interpretador: powershell, extensao: ".ps1", args: () => [], env: codexEnv },
      antigravity: { url: "https://antigravity.google/cli/install.ps1", interpretador: powershell, extensao: ".ps1", args: (pasta) => ["-d", pasta], env: nada },
      grok: { url: "https://x.ai/cli/unified/install.ps1", interpretador: powershell, extensao: ".ps1", args: () => [], env: nada },
    };
  }
  return {
    claude_code: { url: "https://claude.ai/install.sh", interpretador: ["bash"], extensao: ".sh", args: () => [], env: nada },
    codex: { url: "https://chatgpt.com/codex/install.sh", interpretador: ["sh"], extensao: ".sh", args: () => [], env: codexEnv },
    antigravity: { url: "https://antigravity.google/cli/install.sh", interpretador: ["bash"], extensao: ".sh", args: (pasta) => ["--dir", pasta], env: nada },
    grok: { url: "https://x.ai/cli/unified/install.sh", interpretador: ["bash"], extensao: ".sh", args: () => [], env: nada },
  };
}

/** O instalador oficial de um programa neste sistema (fora daqui só para os testes conferirem). */
export function receitaOficial(cli: Cli, plataforma: NodeJS.Platform = process.platform): Receita {
  return receitasOficiais(plataforma === "win32")[cli];
}

/**
 * O login de cada programa: como começar, como saber se entrou (sem `status`: pelo arquivo do
 * login), se abre o navegador sozinho e se a página pode mostrar um código para colar no hub.
 * Grok Build: `grok login` abre o navegador e volta sozinho; não há comando de status, e o login
 * fica em ~/.grok/auth.json (o hub só confere se o arquivo existe, nunca lê).
 */
const LOGINS: Record<Exclude<Cli, "codex">, { entrar: string[]; status?: string[]; abreSozinho: boolean; pedeCodigo: boolean }> = {
  claude_code: { entrar: ["auth", "login"], status: ["auth", "status"], abreSozinho: true, pedeCodigo: true },
  antigravity: { entrar: ["login", "--no-browser"], status: ["login", "--status"], abreSozinho: false, pedeCodigo: true },
  grok: { entrar: ["login"], abreSozinho: true, pedeCodigo: false },
};

/** "2.1.400 (Claude Code)", "codex-cli 0.98.0" → "2.1.400", "0.98.0". */
export function versaoDe(saida: string): string | undefined {
  return /(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)/.exec(saida)?.[1];
}

/** Compara "2.1.400" com "2.0.9" (maior primeiro dá positivo). Sem versão fica por último. */
export function compararVersoes(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return a ? 1 : b ? -1 : 0;
  const pa = a.split(/[.+-]/).slice(0, 3).map(Number);
  const pb = b.split(/[.+-]/).slice(0, 3).map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

/** Tira as cores e os comandos de terminal de uma linha. */
export function limparLinha(texto: string): string {
  return texto.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\x1b[@-Z\\-_]/g, "").trim();
}

/** O primeiro endereço https de um texto (sem a pontuação do fim da frase). */
export function enderecoNoTexto(texto: string): string | undefined {
  const m = /https:\/\/[^\s"'<>`]+/.exec(limparLinha(texto));
  return m?.[0].replace(/[.,;:!?)\]]+$/, "");
}

const ehArquivo = (caminho: string) => {
  try {
    return statSync(caminho).isFile();
  } catch {
    return false;
  }
};

const pastasDentro = (pasta: string) => {
  try {
    return readdirSync(pasta, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => join(pasta, e.name));
  } catch {
    return [];
  }
};

/** As pastas do sistema onde os programas costumam ficar (fora da pasta da pessoa). */
function pastasDoSistemaPadrao(windows: boolean, cli: Cli): string[] {
  if (windows) return [];
  return [
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/home/linuxbrew/.linuxbrew/bin",
    "/usr/bin",
    // D50: o app do ChatGPT para Linux traz o Codex dentro.
    ...(cli === "codex" ? ["/usr/lib/chatgpt/resources"] : []),
  ];
}

/** De onde vem uma pasta do sistema. */
function origemDoSistema(pasta: string, mac: boolean): OrigemDaCopia {
  if (/homebrew|linuxbrew/.test(pasta) || (mac && pasta === "/usr/local/bin")) return "homebrew";
  if (pasta.includes("chatgpt")) return "app";
  if (pasta === "/usr/bin") return "caminho";
  return "npm";
}

export function criarClis(op: OpcoesClis): ClisDoHub {
  const plataforma = op.plataforma ?? process.platform;
  const windows = plataforma === "win32";
  const caminhos = windows ? win32 : { join, dirname };
  const casa = op.casa ?? homedir();
  const ambiente = op.ambiente ?? process.env;
  const receitas = { ...receitasOficiais(windows), ...op.receitas };
  const baixar = op.baixar ?? baixarScript;
  const abrirTerminal = op.abrirTerminal ?? ((comando: string[]) => abrirNoTerminal(comando, plataforma, ambiente));
  const intervalo = op.intervaloDoLogin ?? 3_000;
  const local = ambiente.LOCALAPPDATA ?? caminhos.join(casa, "AppData", "Local");
  const roaming = ambiente.APPDATA ?? caminhos.join(casa, "AppData", "Roaming");

  /** A pasta do Grok Build (GROK_HOME, quando a pessoa mudou; o login fica nela também). */
  const pastaDoGrok = () => ambiente.GROK_HOME || caminhos.join(casa, ".grok");

  /** Onde o hub instala cada um (a pasta oficial). */
  const pastaDoHub = (cli: Cli): string => {
    if (cli === "grok") return caminhos.join(pastaDoGrok(), "bin");
    if (windows) {
      if (cli === "codex") return caminhos.join(local, "Programs", "OpenAI", "Codex", "bin");
      if (cli === "antigravity") return caminhos.join(local, "agy", "bin");
      return caminhos.join(casa, ".local", "bin");
    }
    return caminhos.join(casa, ".local", "bin");
  };

  type Guardado = { caminho: string; escolha: "hub" | "pessoa"; doHub?: boolean; quando: string };
  const lerGuardados = () => lerConfig<{ clis?: Partial<Record<Cli, Guardado>> }>(op.dados).clis ?? {};
  let guardados = lerGuardados();
  const guardar = (cli: Cli, valor: Guardado | undefined) => {
    guardados = { ...lerGuardados() };
    if (valor) guardados[cli] = valor;
    else delete guardados[cli];
    mudarConfig(op.dados, { clis: guardados });
  };

  const ultimos = new Map<Cli, Omit<EstadoDoCli, "instalacao" | "login">>();
  const instalacoes = new Map<Cli, { progresso: ProgressoDaInstalacao; filho?: ChildProcess; cancelada?: boolean }>();
  type Login = { estado: LoginDoCli; filho?: ChildProcess; relogio?: ReturnType<typeof setInterval>; limite?: ReturnType<typeof setTimeout> };
  const logins = new Map<Cli, Login>();
  const avisar = (cli: Cli, trocou = false) => op.aoMudar?.(cli, trocou);

  const doAmbiente = (cli: Cli): string[] | undefined => {
    const valor = ambiente[VARIAVEIS[cli]];
    return valor ? (JSON.parse(valor) as string[]) : undefined;
  };

  /** As pastas onde procurar, na ordem, com a origem de cada uma. */
  function lugares(cli: Cli): { pasta: string; origem: OrigemDaCopia }[] {
    const lista: { pasta: string; origem: OrigemDaCopia }[] = [{ pasta: pastaDoHub(cli), origem: "oficial" }];
    if (windows) {
      lista.push(
        { pasta: caminhos.join(roaming, "npm"), origem: "npm" },
        ...(ambiente.NVM_SYMLINK ? [{ pasta: ambiente.NVM_SYMLINK, origem: "npm" as const }] : []),
        { pasta: caminhos.join(local, "pnpm"), origem: "npm" },
        { pasta: caminhos.join(casa, ".bun", "bin"), origem: "npm" },
        { pasta: caminhos.join(local, "Microsoft", "WinGet", "Links"), origem: "winget" },
      );
      if (cli === "claude_code") lista.push({ pasta: caminhos.join(casa, ".claude", "local"), origem: "npm" });
    } else {
      if (cli === "claude_code") lista.push({ pasta: join(casa, ".claude", "local"), origem: "npm" });
      // O instalador do Grok Build também põe um link aqui (o mesmo arquivo: conta como uma cópia).
      if (cli === "grok") lista.push({ pasta: join(casa, ".local", "bin"), origem: "oficial" });
      lista.push(
        { pasta: join(casa, ".npm-global", "bin"), origem: "npm" },
        ...(ambiente.NVM_BIN ? [{ pasta: ambiente.NVM_BIN, origem: "npm" as const }] : []),
        ...pastasDentro(join(casa, ".nvm", "versions", "node")).map((p) => ({ pasta: join(p, "bin"), origem: "npm" as const })),
        { pasta: join(casa, ".volta", "bin"), origem: "npm" },
        { pasta: join(casa, ".local", "share", "pnpm"), origem: "npm" },
        { pasta: join(casa, ".bun", "bin"), origem: "npm" },
      );
      const mac = plataforma === "darwin";
      for (const pasta of op.pastasDoSistema ?? pastasDoSistemaPadrao(windows, cli)) lista.push({ pasta, origem: origemDoSistema(pasta, mac) });
    }
    const caminhoDoSistema = ambiente.PATH ?? ambiente.Path ?? "";
    for (const pasta of caminhoDoSistema.split(windows ? ";" : delimiter).filter(Boolean)) lista.push({ pasta, origem: "caminho" });
    return lista;
  }

  /** Os arquivos do programa que existem, sem repetir o mesmo arquivo (links contam como um). */
  function achados(cli: Cli): { caminho: string; origem: OrigemDaCopia }[] {
    const nome = PROGRAMAS[cli];
    const extensoes = windows ? [".exe", ".cmd"] : [""];
    const vistos = new Set<string>();
    const lista: { caminho: string; origem: OrigemDaCopia }[] = [];
    for (const { pasta, origem } of lugares(cli)) {
      for (const ext of extensoes) {
        const caminho = caminhos.join(pasta, nome + ext);
        if (!ehArquivo(caminho)) continue;
        let real: string;
        try {
          real = realpathSync(caminho);
        } catch {
          real = caminho;
        }
        const chave = windows ? real.toLowerCase() : real;
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        lista.push({ caminho, origem });
      }
    }
    return lista;
  }

  /** Confere uma cópia (`--version`). */
  async function conferir(comando: string[]): Promise<{ funciona: boolean; versao?: string | undefined }> {
    const r = await executar(comando, ["--version"], 10_000);
    if (r.codigo !== 0) return { funciona: false };
    return { funciona: true, versao: versaoDe(r.saida) ?? (limparLinha(r.saida.split("\n")[0] ?? "") || undefined) };
  }

  const mesmo = (a: string, b: string) => (windows ? a.toLowerCase() === b.toLowerCase() : a === b);

  function estadoDe(cli: Cli): EstadoDoCli {
    const base = ultimos.get(cli) ?? {
      cli,
      nome: NOMES[cli],
      doHub: false,
      pasta: pastaDoHub(cli),
      pastaFixa: PASTA_FIXA.has(cli),
      copias: [],
      doAmbiente: !!doAmbiente(cli),
      ...(guardados[cli] ? { caminho: guardados[cli].caminho, escolha: guardados[cli].escolha, doHub: !!guardados[cli].doHub } : {}),
    };
    return { ...base, instalacao: instalacoes.get(cli)?.progresso, login: logins.get(cli)?.estado };
  }

  /** Uma procura de cada vez por programa (a escolha guardada não se atropela). */
  const filas = new Map<Cli, Promise<unknown>>();
  function procurar(cli: Cli): Promise<EstadoDoCli> {
    const antes = filas.get(cli) ?? Promise.resolve();
    const agora = antes.catch(() => undefined).then(() => procurarJa(cli));
    filas.set(cli, agora);
    return agora;
  }

  async function procurarJa(cli: Cli): Promise<EstadoDoCli> {
    const pasta = pastaDoHub(cli);
    const base = { cli, nome: NOMES[cli], pasta, pastaFixa: PASTA_FIXA.has(cli) };
    const doAmb = doAmbiente(cli);
    if (doAmb) {
      const c = await conferir(doAmb);
      const copia: CopiaDoCli = { caminho: doAmb.join(" "), origem: "ambiente", funciona: c.funciona, versao: c.versao };
      ultimos.set(cli, { ...base, doHub: false, doAmbiente: true, copias: [copia], ...(c.funciona ? { caminho: copia.caminho, versao: c.versao, escolha: "hub" as const } : {}) });
      return estadoDe(cli);
    }
    const copias: CopiaDoCli[] = await Promise.all(achados(cli).map(async (a) => ({ ...a, ...(await conferir([a.caminho])) })));
    const ok = copias.filter((c) => c.funciona);
    guardados = lerGuardados();
    const guardado = guardados[cli];
    const doGuardado = guardado ? ok.find((c) => mesmo(c.caminho, guardado.caminho)) : undefined;
    const maisNova = [...ok].sort((a, b) => compararVersoes(b.versao, a.versao))[0];
    const escolhida =
      (guardado?.escolha === "pessoa" ? doGuardado : undefined) ?? ok.find((c) => c.origem === "oficial") ?? doGuardado ?? maisNova;
    const anterior = guardado?.caminho;
    if (escolhida) {
      const escolha = doGuardado === escolhida ? guardado!.escolha : "hub";
      const doHub = doGuardado === escolhida && !!guardado?.doHub;
      if (!guardado || !mesmo(guardado.caminho, escolhida.caminho) || guardado.escolha !== escolha) {
        guardar(cli, { caminho: escolhida.caminho, escolha, ...(doHub ? { doHub } : {}), quando: new Date().toISOString() });
      }
    } else if (guardado) {
      guardar(cli, undefined);
    }
    const g = guardados[cli];
    const ordenadas = escolhida ? [escolhida, ...copias.filter((c) => c !== escolhida)] : copias;
    ultimos.set(cli, {
      ...base,
      copias: ordenadas,
      doAmbiente: false,
      doHub: !!g?.doHub,
      ...(escolhida ? { caminho: escolhida.caminho, versao: escolhida.versao, escolha: g?.escolha ?? "hub" } : {}),
    });
    const trocou = (anterior ?? "") !== (escolhida?.caminho ?? "");
    if (trocou) avisar(cli, true);
    return estadoDe(cli);
  }

  function comando(cli: Cli): string[] {
    const doAmb = doAmbiente(cli);
    if (doAmb) return doAmb;
    const caminho = ultimos.get(cli)?.caminho ?? guardados[cli]?.caminho;
    if (caminho && ehArquivo(caminho)) return [caminho];
    // Nada achado. O nome solto (o PATH do processo) só antes da primeira procura e com o ambiente
    // de verdade. Depois de procurar, ou com um ambiente de teste, o caminho oficial: se não existe,
    // o programa "não está instalado", sem cair numa cópia que o hub não achou nem conferiu.
    if (!ultimos.has(cli) && !op.ambiente) return [PROGRAMAS[cli]];
    const nome = plataforma === "win32" ? `${PROGRAMAS[cli]}.exe` : PROGRAMAS[cli];
    return [(plataforma === "win32" ? win32.join : join)(pastaDoHub(cli), nome)];
  }

  /**
   * O programa que o hub achou (nunca o nome solto no PATH): o login e a conferência só rodam uma
   * cópia achada e conferida.
   */
  const programaAchado = (cli: Cli): string[] | undefined => {
    const doAmb = doAmbiente(cli);
    if (doAmb) return doAmb;
    const caminho = ultimos.get(cli)?.caminho ?? guardados[cli]?.caminho;
    return caminho && ehArquivo(caminho) ? [caminho] : undefined;
  };

  function linhasDe(progresso: ProgressoDaInstalacao, texto: string) {
    for (const parte of texto.split(/\r\n|\n|\r/)) {
      const linha = limparLinha(parte).slice(0, 240);
      if (linha) progresso.linhas.push(linha);
    }
    if (progresso.linhas.length > 14) progresso.linhas.splice(0, progresso.linhas.length - 14);
  }

  function instalar(cli: Cli, opcoes: { atualizar?: boolean } = {}): ProgressoDaInstalacao {
    const andando = instalacoes.get(cli);
    if (andando && !["pronto", "erro"].includes(andando.progresso.fase)) return andando.progresso;
    const progresso: ProgressoDaInstalacao = { fase: "baixando", linhas: [], inicio: new Date().toISOString() };
    const registro: { progresso: ProgressoDaInstalacao; filho?: ChildProcess; cancelada?: boolean } = { progresso };
    instalacoes.set(cli, registro);
    avisar(cli);
    const falhar = (texto: string) => {
      progresso.fase = "erro";
      progresso.erro = texto;
      avisar(cli);
    };
    void (async () => {
      let pastaTemporaria: string | undefined;
      try {
        if (doAmbiente(cli)) return falhar("Este hub usa um programa de teste (HUBAGENTES_…): não instala nada.");
        if (!opcoes.atualizar) {
          const atual = await procurar(cli);
          if (atual.caminho) {
            progresso.fase = "pronto";
            progresso.jaEstava = true;
            progresso.linhas.push(`Já estava instalado: ${atual.caminho}${atual.versao ? ` (${atual.versao})` : ""}`);
            return avisar(cli);
          }
        }
        const receita = receitas[cli];
        const pasta = pastaDoHub(cli);
        progresso.linhas.push(`Baixando o instalador oficial: ${receita.url}`);
        avisar(cli);
        const script = await baixar(receita.url);
        if (registro.cancelada) return;
        if (/^\s*<(!doctype|html)/i.test(script)) return falhar("O site devolveu uma página, não o instalador. Confira a internet e tente de novo.");
        pastaTemporaria = mkdtempSync(join(tmpdir(), "hubagentes-instalar-"));
        const arquivo = join(pastaTemporaria, `instalar${receita.extensao}`);
        writeFileSync(arquivo, script);
        if (!windows) chmodSync(arquivo, 0o700);
        progresso.fase = "instalando";
        progresso.linhas.push(PASTA_FIXA.has(cli) ? `Instalando em ${pasta} (a pasta do instalador oficial)` : `Instalando em ${pasta}`);
        avisar(cli);
        const [interpretador, ...antes] = receita.interpretador;
        const codigo = await new Promise<number | null>((pronto) => {
          let filho: ChildProcess;
          try {
            filho = spawn(interpretador!, [...antes, arquivo, ...receita.args(pasta)], {
              cwd: pastaTemporaria,
              env: { ...ambiente, ...receita.env(pasta) },
              stdio: ["ignore", "pipe", "pipe"],
              windowsHide: true,
              detached: !windows,
            });
          } catch (erro) {
            linhasDe(progresso, erro instanceof Error ? erro.message : String(erro));
            return pronto(null);
          }
          registro.filho = filho;
          const tempo = setTimeout(() => {
            linhasDe(progresso, "O instalador demorou demais e foi parado.");
            encerrarProcesso(filho, !windows);
          }, op.limiteDaInstalacao ?? 15 * 60_000);
          const ler = (d: Buffer) => {
            linhasDe(progresso, d.toString());
            avisar(cli);
          };
          filho.stdout?.on("data", ler);
          filho.stderr?.on("data", ler);
          filho.on("error", (erro) => {
            clearTimeout(tempo);
            linhasDe(progresso, /ENOENT/.test(erro.message) ? `Falta o ${interpretador} neste computador.` : erro.message);
            pronto(null);
          });
          filho.on("close", (c) => {
            clearTimeout(tempo);
            pronto(c);
          });
        });
        registro.filho = undefined;
        if (registro.cancelada) return falhar("Instalação cancelada.");
        if (codigo !== 0) return falhar(codigo === null ? "Não deu para rodar o instalador." : `O instalador parou com o código ${codigo}.`);
        progresso.fase = "conferindo";
        avisar(cli);
        // A cópia nova é a da pasta do hub: fica escolhida (e marcada como do hub).
        const novo = await procurar(cli);
        const instalada = novo.copias.find((c) => c.funciona && mesmo(caminhos.dirname(c.caminho), pasta));
        if (!instalada) return falhar(`O instalador terminou, mas o hub não achou o ${PROGRAMAS[cli]} em ${pasta}.`);
        guardar(cli, { caminho: instalada.caminho, escolha: "hub", doHub: true, quando: new Date().toISOString() });
        await procurar(cli);
        progresso.fase = "pronto";
        progresso.linhas.push(`Pronto: ${instalada.caminho}${instalada.versao ? ` (${instalada.versao})` : ""}`);
        avisar(cli, true);
      } catch (erro) {
        falhar(`Não deu para baixar o instalador: ${erro instanceof Error ? erro.message : String(erro)}`);
      } finally {
        if (pastaTemporaria) rmSync(pastaTemporaria, { recursive: true, force: true });
      }
    })();
    return progresso;
  }

  async function logado(cli: Exclude<Cli, "codex">): Promise<boolean | undefined> {
    const programa = programaAchado(cli) ?? ((await procurar(cli)).caminho ? programaAchado(cli) : undefined);
    if (!programa) return undefined;
    const status = LOGINS[cli].status;
    if (!status) return ehArquivo(caminhos.join(pastaDoGrok(), "auth.json"));
    const r = await executar(programa, status, 15_000);
    if (r.codigo === null) return undefined;
    if (cli === "claude_code") {
      try {
        if ((JSON.parse(r.saida) as { authMethod?: string }).authMethod === "none") return false;
      } catch {
        // sem JSON: vale o código
      }
    }
    return r.codigo === 0;
  }

  function encerrarLogin(cli: Cli, fim?: Partial<LoginDoCli>) {
    const l = logins.get(cli);
    if (!l) return;
    if (l.relogio) clearInterval(l.relogio);
    if (l.limite) clearTimeout(l.limite);
    l.relogio = undefined;
    l.limite = undefined;
    if (l.filho && l.filho.exitCode === null) encerrarProcesso(l.filho);
    l.filho = undefined;
    if (fim) Object.assign(l.estado, fim);
    avisar(cli);
  }

  function entrou(cli: Exclude<Cli, "codex">) {
    encerrarLogin(cli, { fase: "pronto", erro: undefined });
    op.aoEntrar?.(cli);
  }

  /** Confere de tempos em tempos se a pessoa já entrou (o programa pode não sair sozinho). */
  function vigiar(cli: Exclude<Cli, "codex">, l: Login) {
    let conferindo = false;
    l.relogio = setInterval(() => {
      if (conferindo || l.estado.fase === "pronto") return;
      conferindo = true;
      void logado(cli)
        .then((sim) => {
          if (sim && logins.get(cli) === l && l.estado.fase !== "pronto") entrou(cli);
        })
        .finally(() => (conferindo = false));
    }, intervalo);
    l.limite = setTimeout(() => {
      if (l.estado.fase !== "pronto") encerrarLogin(cli, { fase: "erro", erro: "O login demorou demais. Tente de novo." });
    }, op.limiteDoLogin ?? 10 * 60_000);
  }

  async function entrar(cli: Exclude<Cli, "codex">): Promise<LoginDoCli> {
    const atual = logins.get(cli);
    if (atual?.filho && atual.filho.exitCode === null && atual.estado.fase !== "erro") return atual.estado;
    if (atual) encerrarLogin(cli);
    const achado = ultimos.get(cli)?.caminho ? programaAchado(cli) : undefined;
    const programaDoLogin = achado ?? ((await procurar(cli)).caminho ? programaAchado(cli) : undefined);
    if (!programaDoLogin) throw new Error(`O ${NOMES[cli]} não está instalado. Clique em Instalar primeiro.`);
    const receita = LOGINS[cli];
    const l: Login = { estado: { fase: "abrindo", abreSozinho: receita.abreSozinho, pedeCodigo: receita.pedeCodigo } };
    logins.set(cli, l);
    if (await logado(cli)) {
      entrou(cli);
      return l.estado;
    }
    const [programa, ...antes] = comandoParaRodar(programaDoLogin);
    let saida = "";
    const filho = spawn(programa!, [...antes, ...receita.entrar], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env: { ...ambiente } });
    l.filho = filho;
    let avisarEndereco: (() => void) | undefined;
    const temEndereco = new Promise<void>((pronto) => (avisarEndereco = pronto));
    const ler = (d: Buffer) => {
      saida = `${saida}${d.toString()}`.slice(-6000);
      if (!l.estado.url) {
        const url = enderecoNoTexto(saida);
        if (url) {
          l.estado.url = url;
          l.estado.fase = "esperando";
          avisar(cli);
          avisarEndereco?.();
        }
      }
    };
    filho.stdout?.on("data", ler);
    filho.stderr?.on("data", ler);
    filho.stdin?.on("error", () => undefined);
    const terminou = new Promise<void>((pronto) => {
      filho.on("error", (erro) => {
        if (logins.get(cli) === l) encerrarLogin(cli, { fase: "erro", erro: erro.message });
        pronto();
      });
      filho.on("close", (codigoDeSaida) => {
        pronto();
        if (logins.get(cli) !== l || l.estado.fase === "pronto") return;
        l.filho = undefined;
        void logado(cli).then((sim) => {
          if (logins.get(cli) !== l || l.estado.fase === "pronto") return;
          if (sim) return entrou(cli);
          const ultima = saida
            .split(/\r?\n/)
            .map(limparLinha)
            .filter(Boolean)
            .at(-1);
          encerrarLogin(cli, {
            fase: "erro",
            erro: l.estado.codigoEnviado ? "O código não deu certo. Tente entrar de novo." : `O ${NOMES[cli]} não terminou o login${ultima ? `: ${ultima.slice(0, 200)}` : ` (código ${codigoDeSaida})`}.`,
          });
        });
      });
    });
    vigiar(cli, l);
    // Espera o endereço (ou o fim) por uns segundos, para o painel já abrir a página.
    await Promise.race([temEndereco, terminou, new Promise((pronto) => setTimeout(pronto, 8_000))]);
    if (l.estado.fase === "abrindo" && l.filho) l.estado.fase = "esperando";
    return l.estado;
  }

  function codigo(cli: Exclude<Cli, "codex">, texto: string): LoginDoCli {
    const l = logins.get(cli);
    const limpo = texto.trim();
    if (!l?.filho?.stdin || l.filho.exitCode !== null) throw new Error("Este login não está esperando um código. Clique em Entrar de novo.");
    if (!limpo || limpo.length > 4000 || /[\r\n]/.test(limpo)) throw new Error("Cole só o código que a página mostrou.");
    l.filho.stdin.write(`${limpo}\n`);
    l.estado.codigoEnviado = true;
    avisar(cli);
    return l.estado;
  }

  function entrarNoTerminal(cli: Exclude<Cli, "codex">): LoginDoCli {
    encerrarLogin(cli);
    const receita = LOGINS[cli];
    const entrada = cli === "antigravity" ? ["login"] : receita.entrar;
    const l: Login = { estado: { fase: "esperando", abreSozinho: true, pedeCodigo: false, noTerminal: true } };
    logins.set(cli, l);
    const programa = programaAchado(cli);
    if (!programa) {
      l.estado = { ...l.estado, fase: "erro", erro: `O ${NOMES[cli]} não está instalado. Clique em Instalar primeiro.` };
      avisar(cli);
      return l.estado;
    }
    if (!abrirTerminal([...programa, ...entrada])) {
      l.estado = { ...l.estado, fase: "erro", erro: `Não deu para abrir o terminal. Abra um e rode: ${PROGRAMAS[cli]} ${entrada.join(" ")}` };
      avisar(cli);
      return l.estado;
    }
    vigiar(cli, l);
    avisar(cli);
    return l.estado;
  }

  return {
    comando,
    procurar,
    procurarTodos: () => Promise.all(CLIS.map((c) => procurar(c))),
    estado: estadoDe,
    async usar(cli, caminho) {
      const estado = await procurar(cli);
      const copia = estado.copias.find((c) => mesmo(c.caminho, caminho));
      if (!copia) throw new Error("Esta cópia não está mais no computador.");
      if (!copia.funciona) throw new Error("Esta cópia não respondeu: escolha outra ou instale de novo.");
      const anterior = guardados[cli];
      guardar(cli, { caminho: copia.caminho, escolha: "pessoa", ...(anterior && mesmo(anterior.caminho, copia.caminho) && anterior.doHub ? { doHub: true } : {}), quando: new Date().toISOString() });
      const novo = await procurar(cli);
      avisar(cli, true);
      return novo;
    },
    instalar,
    cancelarInstalacao(cli) {
      const r = instalacoes.get(cli);
      if (!r || ["pronto", "erro"].includes(r.progresso.fase)) return;
      r.cancelada = true;
      if (r.filho) encerrarProcesso(r.filho, !windows);
      else {
        r.progresso.fase = "erro";
        r.progresso.erro = "Instalação cancelada.";
        avisar(cli);
      }
    },
    entrar,
    codigo,
    entrarNoTerminal,
    logado,
    parar() {
      for (const cli of logins.keys()) encerrarLogin(cli);
      for (const r of instalacoes.values()) if (r.filho) encerrarProcesso(r.filho, !windows);
    },
  };
}

/** Roda e junta a saída (para --version e o status do login). */
function executar(comando: string[], args: string[], ms: number): Promise<{ codigo: number | null; saida: string }> {
  return new Promise((pronto) => {
    let saida = "";
    let filho: ChildProcess;
    try {
      const [programa, ...antes] = comandoParaRodar(comando);
      filho = spawn(programa!, [...antes, ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch {
      return pronto({ codigo: null, saida });
    }
    const tempo = setTimeout(() => encerrarProcesso(filho), ms);
    filho.stdout?.on("data", (d: Buffer) => (saida = `${saida}${d.toString()}`.slice(-20_000)));
    filho.stderr?.on("data", () => undefined);
    filho.on("error", () => {
      clearTimeout(tempo);
      pronto({ codigo: null, saida });
    });
    filho.on("close", (codigo) => {
      clearTimeout(tempo);
      pronto({ codigo, saida });
    });
  });
}

/** Baixa o script do instalador oficial (até 2 MB, em 60 s). */
async function baixarScript(url: string): Promise<string> {
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`o site respondeu ${r.status}`);
  const texto = await r.text();
  if (texto.length > 2_000_000) throw new Error("o instalador veio grande demais");
  return texto;
}

/** Abre um comando numa janela de terminal nova. false: não achou como. */
function abrirNoTerminal(comando: string[], plataforma: NodeJS.Platform, ambiente: NodeJS.ProcessEnv): boolean {
  const aspas = (s: string) => (/^[\w./:@=-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
  const abrir = (programa: string, args: string[]) => {
    try {
      const filho = spawn(programa, args, { stdio: "ignore", detached: true, windowsHide: false });
      filho.on("error", () => undefined);
      filho.unref();
      return true;
    } catch {
      return false;
    }
  };
  if (plataforma === "win32") {
    // start abre um console novo; o "" é o título da janela. A linha vai pronta (sem as aspas do Node).
    const partes = comando.map((c) => (/[\s&()^|<>]/.test(c) ? `"${c}"` : c)).join(" ");
    try {
      const filho = spawn(ambiente.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `"start "" ${partes}"`], { stdio: "ignore", detached: true, windowsVerbatimArguments: true });
      filho.on("error", () => undefined);
      filho.unref();
      return true;
    } catch {
      return false;
    }
  }
  const linha = comando.map(aspas).join(" ");
  if (plataforma === "darwin") return abrir("osascript", ["-e", `tell application "Terminal" to do script ${JSON.stringify(linha)}`, "-e", 'tell application "Terminal" to activate']);
  // No fim, a janela espera um Enter (para a pessoa ler o que o programa disse).
  const comEspera = (l: string) => `${l}; echo; printf '%s' 'Aperte Enter para fechar.'; read _`;
  const terminais: [string, (linha: string) => string[]][] = [
    ["x-terminal-emulator", (l) => ["-e", "sh", "-c", comEspera(l)]],
    ["gnome-terminal", (l) => ["--", "sh", "-c", comEspera(l)]],
    ["konsole", (l) => ["-e", "sh", "-c", comEspera(l)]],
    ["xfce4-terminal", (l) => ["-x", "sh", "-c", comEspera(l)]],
    ["xterm", (l) => ["-e", "sh", "-c", comEspera(l)]],
  ];
  for (const [nome, args] of terminais) {
    const caminho = localizarPrograma(nome, ambiente);
    if (caminho) return abrir(caminho, args(linha));
  }
  return false;
}
