/**
 * App desktop do EQUINOX (etapa 9, D23; nome visível desde a D82): o hub roda aqui dentro e o
 * painel abre numa janela. D128: o instalador e o atalho se chamam EQUINOX; o nome técnico (appId,
 * executável, pasta de dados) continua "hubagentes".
 *
 * - Fechar a janela não desliga: o app fica na bandeja, e as conversas agendadas e as IAs seguem
 *   trabalhando sozinhas (D15, revista em D20). "Sair" na bandeja desliga tudo.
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
import { NOME_DO_APP } from "@hubagentes/nucleo";
import { capturarRegistros } from "../../servidor/src/diagnostico";
import { type Atualizador, type EstadoAtualizacao, iniciarServidor, type ServidorHub } from "../../servidor/src/http";

/** Porta do hub (HUBAGENTES_PORTA muda; os testes usam outra, para nunca encostar no hub de verdade). */
const PORTA = Number(process.env.HUBAGENTES_PORTA ?? 4321);
const verificar = process.argv.includes("--verificar");
const aqui = dirname(fileURLToPath(import.meta.url));
/** Onde fica o painel: dentro do app empacotado, ou ao lado do main.mjs em desenvolvimento. */
const recursos = app.isPackaged ? process.resourcesPath : aqui;

let janela: BrowserWindow | null = null;
let bandeja: Tray | null = null;
let hub: ServidorHub | null = null;
let saindo = false;

/** O ícone da bandeja desenhado aqui mesmo, sem arquivo: o ◈ num quadrado preto (como o simbolo.svg). */
function iconeDaBandeja() {
  const lado = 32;
  const amostras = 4; // por lado de cada ponto: as bordas saem lisas
  const pixels = Buffer.alloc(lado * lado * 4);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const soma = [0, 0, 0, 0]; // azul, verde, vermelho, opacidade
      for (let s = 0; s < amostras * amostras; s++) {
        // Do centro, na medida do desenho (20 × 20).
        const dx = Math.abs(((x + ((s % amostras) + 0.5) / amostras) * 20) / lado - 10);
        const dy = Math.abs(((y + (Math.floor(s / amostras) + 0.5) / amostras) * 20) / lado - 10);
        const canto = Math.hypot(Math.max(0, dx - 5.5), Math.max(0, dy - 5.5));
        if (canto > 4.5) continue;
        const contorno = Math.abs(dx + dy - 7.2) / Math.SQRT2 <= 0.8;
        const cor = dx + dy <= 3.4 ? [138, 195, 76] : contorno ? [255, 255, 255] : [0, 0, 0];
        cor.forEach((c, i) => (soma[i]! += c));
        soma[3]! += 255;
      }
      pixels.set(soma.map((v) => Math.round(v / amostras ** 2)), (y * lado + x) * 4);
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

/** D115: os arquivos da conversa abrem no programa do sistema (ou aparecem selecionados na pasta). */
async function abrirArquivo(caminho: string, como: { mostrar: boolean }): Promise<void> {
  if (como.mostrar) return shell.showItemInFolder(caminho);
  const erro = await shell.openPath(caminho);
  // Sem um programa para esse tipo de arquivo: mostra onde ele está.
  if (erro) shell.showItemInFolder(caminho);
}

async function subirHub(): Promise<string> {
  capturarRegistros(); // D49: as últimas linhas de erro e aviso, para o diagnóstico
  const pastaHud = join(recursos, "hud");
  try {
    hub = await iniciarServidor({
      porta: PORTA,
      pastaHud: existsSync(pastaHud) ? pastaHud : undefined,
      // Os resultados vão para os Documentos de verdade da pessoa: no Windows, a pasta pode estar
      // no OneDrive, e o Electron pergunta ao sistema onde ela fica (D43).
      pastaSaidas: process.env.HUBAGENTES_SAIDAS ?? join(app.getPath("documents"), "hubagentes"),
      atualizacao: criarAtualizador(),
      gerarPdf,
      abrirArquivo,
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
    title: NOME_DO_APP,
    backgroundColor: "#161616",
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
    // Fechar esconde: o hub segue na bandeja, com as conversas agendadas e as execuções.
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
      { label: `${NOME_DO_APP} ${app.getVersion()}${/-beta\b/.test(app.getVersion()) ? " (beta)" : ""}`, enabled: false },
      { type: "separator" },
      { label: `Abrir o ${NOME_DO_APP}`, click: () => abrirJanela(url) },
      {
        label: "Abrir junto com o computador",
        type: "checkbox",
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ["--na-bandeja"] }),
      },
      { type: "separator" },
      {
        label: "Sair (para as conversas agendadas)",
        click: () => {
          saindo = true;
          app.quit();
        },
      },
    ]);
  bandeja.setToolTip(`${NOME_DO_APP}: as execuções e os horários seguem aqui`);
  bandeja.setContextMenu(menu());
  bandeja.on("click", () => abrirJanela(url));
}

async function iniciar() {
  const url = await subirHub();
  if (verificar) {
    const resposta = await fetch(`${url}/api/versao`, { headers: { Accept: "application/json" } });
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

// D128: o instalador se chama EQUINOX, mas o nome do app para o Electron vem do package.json
// ("@hubagentes/desktop"): as configurações do painel (o tema, o menu fixo) ficam na mesma pasta.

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
