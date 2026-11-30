// Muda a versão do hubagentes em todo lugar (D46): a raiz, cada pacote e o núcleo (VERSAO).
//   npm run versao -- 0.2.0-beta.2
// Depois: anote a versão no CHANGELOG.md, faça o commit e crie a tag v0.2.0-beta.2.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const nova = process.argv[2];
if (!nova || !/^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(nova)) {
  console.error("Diga a versão nova: 0.2.0, ou 0.2.0-beta.2.");
  process.exit(1);
}
const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const arquivos = [join(raiz, "package.json"), ...readdirSync(join(raiz, "pacotes")).map((p) => join(raiz, "pacotes", p, "package.json"))];
for (const arquivo of arquivos) {
  const texto = readFileSync(arquivo, "utf8");
  const json = JSON.parse(texto);
  let mudado = json.version
    ? texto.replace(/"version":\s*"[^"]+"/, `"version": "${nova}"`)
    : JSON.stringify({ name: json.name, version: nova, ...json }, null, 2) + "\n";
  // Os pacotes dependem uns dos outros pela versão exata: vão juntos.
  mudado = mudado.replace(/("@hubagentes\/[\w-]+":\s*)"[^"]+"/g, `$1"${nova}"`);
  writeFileSync(arquivo, mudado);
}
const versao = join(raiz, "pacotes", "nucleo", "src", "versao.ts");
writeFileSync(versao, readFileSync(versao, "utf8").replace(/export const VERSAO = "[^"]+";/, `export const VERSAO = "${nova}";`));
console.log(`Versão ${nova} em ${arquivos.length} package.json e no núcleo. Agora: npm install --package-lock-only, CHANGELOG.md, commit e a tag v${nova}.`);
