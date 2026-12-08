// Etapa 24 (D66): o Python do hub dentro do instalador, para o Antigravity (o SDK do Google só
// existe em Python). É um Python sem instalador (python-build-standalone), numa versão fixa e
// conferida pelo SHA-256 publicado na release. Só o hub usa; a pessoa não precisa instalar nada.
//
//   node scripts/python.mjs          (o "empacotar" já chama, depois do construir)
//
// Baixa uma vez para pacotes/desktop/.cache-python e extrai em dist/python. Num sistema sem
// Python na lista, o app sai sem ele (o Antigravity aparece como "sem Python"), sem quebrar o build.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RELEASE = "20261201";
const PYTHON = "3.12.16";
/** Conferidos no SHA256SUMS da release (github.com/astral-sh/python-build-standalone), em 2026-12-08. */
const ARQUIVOS = {
  "win32-x64": { triplo: "x86_64-pc-windows-msvc", sha256: "952f83b16f7e8023bac5e1c48dba9e4c1b9a14d63341eb5433c05869093acb97" },
  "linux-x64": { triplo: "x86_64-unknown-linux-gnu", sha256: "9c494efad4224aa6f6ed2e0083ff26abd2a743c6698451fd99758974b453a617" },
  "darwin-arm64": { triplo: "aarch64-apple-darwin", sha256: "36a3944fac60849b70a557f7b3ae6bbe71ffd8776a903b836e9517067de83f65" },
  "darwin-x64": { triplo: "x86_64-apple-darwin", sha256: "67787e702e1deee0e5b718668371b122ae3df669298890c47a5a1b03874b1607" },
};

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const destino = join(raiz, "dist", "python");
const alvo = process.env.HUBAGENTES_PYTHON_ALVO ?? `${process.platform}-${process.arch}`;
const escolhido = ARQUIVOS[alvo];

rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
if (!escolhido) {
  console.warn(`Aviso: sem Python do hub para ${alvo}; o app sai sem ele (o Antigravity fica indisponível).`);
  process.exit(0);
}

const nome = `cpython-${PYTHON}+${RELEASE}-${escolhido.triplo}-install_only_stripped.tar.gz`;
const cache = join(raiz, ".cache-python");
const arquivo = join(cache, nome);
const sha = (caminho) => createHash("sha256").update(readFileSync(caminho)).digest("hex");

if (!existsSync(arquivo) || sha(arquivo) !== escolhido.sha256) {
  mkdirSync(cache, { recursive: true });
  const url = `https://github.com/astral-sh/python-build-standalone/releases/download/${RELEASE}/${encodeURIComponent(nome)}`;
  console.log(`Baixando o Python ${PYTHON} do hub (${alvo})…`);
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(`Não deu para baixar o Python do hub: ${resposta.status} ${resposta.statusText}`);
  writeFileSync(arquivo, Buffer.from(await resposta.arrayBuffer()));
}
const conferido = sha(arquivo);
if (conferido !== escolhido.sha256) {
  rmSync(arquivo, { force: true });
  throw new Error(`O Python baixado não confere (SHA-256 ${conferido}, esperado ${escolhido.sha256}). Nada foi empacotado.`);
}

// O pacote traz a pasta python/ no topo: extrai em dist/.
rmSync(destino, { recursive: true, force: true });
const tar = spawnSync("tar", ["-xzf", arquivo, "-C", join(raiz, "dist")], { stdio: "inherit" });
if (tar.status !== 0) throw new Error("Não deu para extrair o Python do hub (tar).");
const executavel = alvo.startsWith("win32") ? join(destino, "python.exe") : join(destino, "bin", "python3");
if (!existsSync(executavel)) throw new Error(`O Python extraído não tem ${executavel}.`);
console.log(`Python ${PYTHON} do hub em pacotes/desktop/dist/python (SHA-256 conferido).`);
