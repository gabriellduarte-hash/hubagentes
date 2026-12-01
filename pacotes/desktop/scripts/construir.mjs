// Monta o app desktop (etapa 9): junta o main do Electron, o hub e o núcleo num arquivo só,
// e copia o painel (hud/dist) e os agentes nativos (pacotes HPS) para dist/.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const pacotes = join(raiz, "..");
const dist = join(raiz, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

await build({
  entryPoints: [join(raiz, "src/main.ts")],
  outfile: join(dist, "main.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  // Ficam de fora: o Electron, os módulos nativos e os que carregam arquivos próprios.
  external: ["electron", "electron-updater", "@napi-rs/keyring", "pdfjs-dist", "pdfjs-dist/*", "nodemailer"],
  banner: { js: 'import { createRequire as __criarRequire } from "node:module"; const require = __criarRequire(import.meta.url);' },
  // D51: o cliente OAuth do Google vem dentro do app (no CI, da variável e do segredo do repositório).
  define: {
    "process.env.HUBAGENTES_GOOGLE_CLIENTE_ID": JSON.stringify(process.env.HUBAGENTES_GOOGLE_CLIENTE_ID ?? ""),
    "process.env.HUBAGENTES_GOOGLE_CLIENTE_SEGREDO": JSON.stringify(process.env.HUBAGENTES_GOOGLE_CLIENTE_SEGREDO ?? ""),
  },
  logLevel: "warning",
});

const hud = join(pacotes, "hud/dist");
if (!existsSync(hud)) throw new Error("Gere o painel antes: npm run build (na raiz).");
cpSync(hud, join(dist, "hud"), { recursive: true });
cpSync(join(pacotes, "../agentes-nativos"), join(dist, "agentes-nativos"), { recursive: true });
// D47: os termos do beta no instalador (a pessoa aceita ao instalar). Texto puro, com BOM para
// o instalador do Windows mostrar os acentos.
const termos = readFileSync(join(pacotes, "../docs/termos-do-beta.md"), "utf8")
  .replace(/^#{1,6}\s+/gm, "")
  .replace(/\*\*([^*]+)\*\*/g, "$1")
  .replace(/`([^`]+)`/g, "$1")
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, texto, alvo) => (alvo.endsWith(".md") ? texto : `${texto} (${alvo})`));
writeFileSync(join(dist, "termos-do-beta.txt"), `\ufeff${termos}`);
console.log("App montado em pacotes/desktop/dist (main.mjs, hud/, agentes-nativos/, termos-do-beta.txt).");
