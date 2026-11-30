// As notas de uma versão, tiradas do CHANGELOG.md (D46), para o Release do GitHub.
//   node scripts/notas.mjs 0.2.0-beta.1 > notas.md
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const versao = process.argv[2];
if (!versao) {
  console.error("Diga a versão: node scripts/notas.mjs 0.2.0-beta.1");
  process.exit(1);
}
const texto = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "CHANGELOG.md"), "utf8");
const inicio = texto.search(new RegExp(`^## ${versao.replace(/[.+-]/g, "\\$&")}\\b`, "m"));
if (inicio < 0) {
  console.error(`O CHANGELOG.md não tem a versão ${versao}.`);
  process.exit(1);
}
const resto = texto.slice(inicio).split("\n");
const fim = resto.findIndex((linha, i) => i > 0 && linha.startsWith("## "));
const secao = (fim > 0 ? resto.slice(1, fim) : resto.slice(1)).join("\n").trim();
console.log(`${secao}\n\nInstale pelo arquivo do seu sistema abaixo. Quem já tem o hubagentes recebe a atualização sozinho.\nTermos do beta: https://gabriellduarte-hash.github.io/hubagentes/termos.html · Privacidade: https://gabriellduarte-hash.github.io/hubagentes/privacidade.html`);
