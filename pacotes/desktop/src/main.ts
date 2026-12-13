/**
 * App desktop do HUD de Criação (etapa 9, D23; nome visível desde a D82): o hub roda aqui dentro e o
 * painel abre numa janela. O nome técnico (appId, pasta de dados, instaladores) continua "hubagentes".
 *
 * - Fechar a janela não desliga: o app fica na bandeja, e o agendador e as IAs seguem
 *   trabalhando sozinhos (D15, revista em D20). "Sair" na bandeja desliga tudo.
 * - Se um hub já estiver rodando na porta 4321 (npm run hub), a janela abre o painel dele.
 * - Links de fora abrem no navegador do sistema; o login do OpenRouter acontece na janela.
 * - `--verificar`: sobe o hub sem janela, confere que o painel responde e sai (para testes e CI).
 * - D46: atualiza sozinho pelos Releases do GitHub, no canal da versão (beta, na beta): confere ao
 *   abrir e uma vez por dia, baixa em segundo plano, e o painel mostra "atualizar". Instalar
 *   passa pelo hub, que espera as etapas em andamento terminarem.
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, Menu, nativeImage, shell, Tray } from "electron";
import electronUpdater from "electron-updater";
import { lerNativos } from "../../nucleo/src/node";
import { montarEquipe } from "../../nucleo/src/pacotes";
import { Armazem } from "../../servidor/src/armazem";
import { capturarRegistros } from "../../servidor/src/diagnostico";
import { type Atualizador, type EstadoAtualizacao, iniciarServidor, type ServidorHub } from "../../servidor/src/http";

/** Porta do hub (HUBAGENTES_PORTA muda; os testes usam outra, para nunca encostar no hub de verdade). */
const PORTA = Number(process.env.HUBAGENTES_PORTA ?? 4321);
const verificar = process.argv.includes("--verificar");
const aqui = dirname(fileURLToPath(import.meta.url));
/** Onde ficam o painel e os agentes nativos: dentro do app empacotado, ou ao lado do main.mjs em desenvolvimento. */
const recursos = app.isPackaged ? process.resourcesPath : aqui;

let janela: BrowserWindow | null = null;
let bandeja: Tray | null = null;
let hub: ServidorHub | null = null;
let saindo = false;

/** Ícone da bandeja desenhado aqui mesmo (o Loop: um quadrado de tinta com dois olhos), sem arquivo. */
function iconeDaBandeja() {
  const lado = 32;
  const pixels = Buffer.alloc(lado * lado * 4);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const i = (y * lado + x) * 4;
      const dentro = x >= 3 && x < 29 && y >= 8 && y < 24;
      const olho = (x >= 10 && x < 13 && y >= 13 && y < 19) || (x >= 19 && x < 22 && y >= 13 && y < 19);
      const [b, g, r, a] = !dentro ? [0, 0, 0, 0] : olho ? [255, 255, 255, 255] : [10, 10, 10, 255];
      pixels.set([b, g, r, a], i);
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: lado, height: lado });
}

/** Erros da atualização numa frase (sem o detalhe técnico, que vai para o console). */
function erroDeAtualizacao(erro: unknown): string {
  const texto = erro instanceof Error ? erro.message : String(erro);
  console.error("atualização:", texto);
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::|network/i.test(texto)) return "Sem internet para procurar a atualização.";
  if (/404|Cannot find|No published versions/i.test(texto)) return "Ainda não há versão publicada para este canal.";
  return "Não deu para atualizar agora. Tente de novo mais tarde.";
}

/**
 * D46: o atualizador do app (electron-updater, pelos Releases do GitHub). Só no app instalado:
 * em desenvolvimento, na verificação ou com HUBAGENTES_SEM_ATUALIZAR=1, não há.
 */
function criarAtualizador(): Atualizador | undefined {
  if (!app.isPackaged || verificar || process.env.HUBAGENTES_SEM_ATUALIZAR === "1") return undefined;
  const { autoUpdater } = electronUpdater;
  let estado: EstadoAtualizacao = { estado: "parada" };
  autoUpdater.autoDownload = true;
  // Fechar o app pela bandeja também instala o que já baixou.
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = /-beta\b/.test(app.getVersion());
  autoUpdater.on("checking-for-update", () => (estado = { estado: "procurando" }));
  autoUpdater.on("update-not-available", () => (estado = { estado: "em_dia" }));
  autoUpdater.on("update-available", (info) => (estado = { estado: "baixando", versao: info.version, progresso: 0 }));
  autoUpdater.on("download-progress", (p) => (estado = { ...estado, estado: "baixando", progresso: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", (info) => (estado = { estado: "pronta", versao: info.version }));
  autoUpdater.on("error", (erro) => (estado = { estado: "erro", erro: erroDeAtualizacao(erro) }));
  const procurar = async () => {
    if (estado.estado === "baixando" || estado.estado === "pronta") return;
    try {
      await autoUpdater.checkForUpdates();
    } catch (erro) {
      estado = { estado: "erro", erro: erroDeAtualizacao(erro) };
    }
  };
  setTimeout(() => void procurar(), 15_000);
  setInterval(() => void procurar(), 24 * 60 * 60_000);
  return {
    estado: () => estado,
    procurar,
    instalar: () => {
      saindo = true;
      autoUpdater.quitAndInstall(false, true);
    },
  };
}

/**
 * D53: imprime HTML em PDF com o Chromium do app (acentos, emojis e tabelas como na tela). Uma
 * janela invisível, sem JavaScript, abre um arquivo temporário (um endereço data: tem limite de
 * tamanho) e imprime em A4.
 */
async function gerarPdf(html: string): Promise<Uint8Array> {
  const pasta = mkdtempSync(join(tmpdir(), "hubagentes-pdf-"));
  const arquivo = join(pasta, "documento.html");
  writeFileSync(arquivo, html, "utf8");
  const janelaPdf = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true } });
  try {
    await janelaPdf.loadFile(arquivo);
    const pdf = await janelaPdf.webContents.printToPDF({ pageSize: "A4", printBackground: true, preferCSSPageSize: true });
    return new Uint8Array(pdf);
  } finally {
    janelaPdf.destroy();
    rmSync(pasta, { recursive: true, force: true });
  }
}

/**
 * Etapa 24 (D66): o Python que vem no instalador e o worker do Antigravity. O servidor lê os dois
 * do ambiente; quem já definiu (testes, desenvolvimento) fica com o seu.
 */
function pythonDoApp() {
  const base = join(recursos, "python");
  const executavel = process.platform === "win32" ? join(base, "python.exe") : [join(base, "bin", "python3.12"), join(base, "bin", "python3")].find((c) => existsSync(c));
  if (executavel && existsSync(executavel) && !process.env.HUBAGENTES_PYTHON) process.env.HUBAGENTES_PYTHON = JSON.stringify([executavel, "-I"]);
  const worker = join(recursos, "python-worker", "antigravity_worker.py");
  if (existsSync(worker) && !process.env.HUBAGENTES_WORKER_ANTIGRAVITY) process.env.HUBAGENTES_WORKER_ANTIGRAVITY = worker;
}

async function subirHub(): Promise<string> {
  capturarRegistros(); // D49: as últimas linhas de erro e aviso, para o diagnóstico
  pythonDoApp();
  // Etapa 12: os nativos lidos uma vez servem ao catálogo e ao gerenciador de pacotes.
  const nativos = await lerNativos(join(recursos, "agentes-nativos"), join(recursos, "skills-nativas"));
  const catalogo = montarEquipe(nativos.agentes, nativos.skills);
  const pastaHud = join(recursos, "hud");
  try {
    hub = await iniciarServidor({
      armazem: new Armazem(),
      catalogo,
      nativos: () => nativos,
      porta: PORTA,
      pastaHud: existsSync(pastaHud) ? pastaHud : undefined,
      // Os resultados vão para os Documentos de verdade da pessoa: no Windows, a pasta pode estar
      // no OneDrive, e o Electron pergunta ao sistema onde ela fica (D43).
      pastaSaidas: process.env.HUBAGENTES_SAIDAS ?? join(app.getPath("documents"), "hubagentes"),
      atualizacao: criarAtualizador(),
      gerarPdf,
    });
    return hub.url;
  } catch (erro) {
    // A porta já está em uso: provavelmente o hub do terminal (npm run hub). Usa o dele.
    // Na verificação, nunca: ela tem que testar o próprio hub, não encostar num que já existe.
    if (!verificar && erro instanceof Error && /já está em uso/.test(erro.message)) return `http://localhost:${PORTA}`;
    throw erro;
  }
}

function abrirJanela(url: string) {
  if (janela) {
    janela.show();
    janela.focus();
    return;
  }
  janela = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 380,
    title: "HUD de Criação",
    backgroundColor: "#f7f6f3",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const local = (alvo: string) => /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(alvo);
  // Login do OpenRouter acontece na janela (a volta é para o localhost); o resto vai para o navegador.
  const permitidoNaJanela = (alvo: string) => local(alvo) || /^https:\/\/openrouter\.ai\/(auth|sign)/.test(alvo);
  janela.webContents.setWindowOpenHandler(({ url: alvo }) => {
    if (/^https?:/.test(alvo)) void shell.openExternal(alvo);
    return { action: "deny" };
  });
  janela.webContents.on("will-navigate", (evento, alvo) => {
    if (permitidoNaJanela(alvo)) return;
    evento.preventDefault();
    if (/^https?:/.test(alvo)) void shell.openExternal(alvo);
  });
  janela.on("close", (evento) => {
    // Fechar esconde: o hub segue na bandeja, com o agendador e a IA da equipe.
    if (!saindo && bandeja) {
      evento.preventDefault();
      janela?.hide();
    }
  });
  janela.on("closed", () => {
    janela = null;
  });
  void janela.loadURL(url);
}

function montarBandeja(url: string) {
  try {
    bandeja = new Tray(iconeDaBandeja());
  } catch {
    bandeja = null; // sistema sem bandeja: fechar a janela fecha o app
    return;
  }
  const menu = () =>
    Menu.buildFromTemplate([
      // D46: a versão (e o canal) à vista, para relatar problemas.
      { label: `HUD de Criação ${app.getVersion()}${/-beta\b/.test(app.getVersion()) ? " (beta)" : ""}`, enabled: false },
      { type: "separator" },
      { label: "Abrir o HUD de Criação", click: () => abrirJanela(url) },
      {
        label: "Abrir junto com o computador",
        type: "checkbox",
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ["--na-bandeja"] }),
      },
      { type: "separator" },
      {
        label: "Sair (para as tarefas agendadas)",
        click: () => {
          saindo = true;
          app.quit();
        },
      },
    ]);
  bandeja.setToolTip("HUD de Criação: as tarefas seguem rodando aqui");
  bandeja.setContextMenu(menu());
  bandeja.on("click", () => abrirJanela(url));
}

async function iniciar() {
  const url = await subirHub();
  if (verificar) {
    const resposta = await fetch(`${url}/api/espaco`, { headers: { Accept: "application/json" } });
    const painel = await fetch(url);
    const html = await painel.text();
    console.log(
      JSON.stringify({ hub: url, api: resposta.status, painel: painel.status, temPainel: html.includes("<div id=\"raiz\"") || html.includes("id=\"root\""), electron: process.versions.electron, node: process.versions.node }),
    );
    await hub?.fechar();
    app.exit(resposta.ok && painel.ok ? 0 : 1);
    return;
  }
  montarBandeja(url);
  // Aberto pelo login do computador: começa só na bandeja.
  if (!process.argv.includes("--na-bandeja")) abrirJanela(url);
}

if (!verificar && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => janela ? abrirJanela("") : undefined);
  app.on("window-all-closed", () => {
    // Com bandeja, o app segue; sem bandeja (alguns Linux), fechar a janela fecha o app.
    if (!bandeja) app.quit();
  });
  app.on("before-quit", () => {
    saindo = true;
  });
  app.on("will-quit", (evento) => {
    if (hub) {
      evento.preventDefault();
      const h = hub;
      hub = null;
      void h.fechar().finally(() => app.quit());
    }
  });
  app
    .whenReady()
    .then(iniciar)
    .catch((erro: unknown) => {
      console.error("hubagentes:", erro);
      app.exit(1);
    });
}
