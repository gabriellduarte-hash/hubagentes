// Gera os JSON Schema do HPS em esquemas/ (npm run esquemas -w @hubagentes/contratos).
import { writeFileSync } from "node:fs";
import { gerarEsquemas } from "../src/esquemas";

for (const [nome, esquema] of Object.entries(gerarEsquemas())) {
  writeFileSync(new URL(`../esquemas/${nome}`, import.meta.url), `${JSON.stringify(esquema, null, 2)}\n`);
  console.log(`esquemas/${nome}`);
}
