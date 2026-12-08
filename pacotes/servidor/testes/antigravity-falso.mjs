#!/usr/bin/env node
/**
 * Um "Python do hub" de mentira para os testes do Antigravity (Etapa 24). Faz dois papéis:
 * - `-c <script> <pasta>`: a detecção. Responde a versão do Python (ANTIGRAVITY_FALSO_PYTHON, ou
 *   3.12.16) e a do pacote, se a pasta tem o `google_antigravity-<versão>.dist-info`.
 * - `-m pip install --target <pasta> ... google-antigravity==<versão>`: a instalação. Cria a marca.
 * - `<worker>`: o worker. Lê o pedido da entrada padrão e manda os eventos do contrato.
 *
 * ANTIGRAVITY_FALSO_REGISTRO=<arquivo> guarda o que o worker recebeu (sem a chave: só se ela veio
 * pela entrada e não pelo ambiente nem pelos argumentos). ANTIGRAVITY_FALSO_ESPERA=1 espera o
 * "parar". Com o Tool Gateway e ANTIGRAVITY_FALSO_LER, usa ler_arquivo do hub.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const args = process.argv.slice(2);
const sai = (ev) => process.stdout.write(`${JSON.stringify(ev)}\n`);

if (args[0] === "-c") {
  const pasta = args[2] ?? "";
  const marca = existsSync(pasta) ? readdirSync(pasta).find((n) => /^google_antigravity-.+\.dist-info$/.test(n)) : undefined;
  const versao = marca ? marca.replace(/^google_antigravity-/, "").replace(/\.dist-info$/, "") : null;
  console.log(JSON.stringify({ python: process.env.ANTIGRAVITY_FALSO_PYTHON ?? "3.12.16", antigravity: versao }));
  process.exit(0);
}

if (args[0] === "-m" && args[1] === "pip") {
  if (process.env.ANTIGRAVITY_FALSO_REGISTRO) appendFileSync(process.env.ANTIGRAVITY_FALSO_REGISTRO, `${JSON.stringify({ pip: args.slice(2) })}\n`);
  const pasta = args[args.indexOf("--target") + 1];
  const versao = args.at(-1).split("==")[1];
  mkdirSync(join(pasta, `google_antigravity-${versao}.dist-info`), { recursive: true });
  process.exit(0);
}

// O worker.
const linhas = createInterface({ input: process.stdin });
const iterador = linhas[Symbol.asyncIterator]();
const pedido = JSON.parse((await iterador.next()).value);
const chaveNoAmbiente = Object.values(process.env).includes(pedido.chave) || process.argv.includes(pedido.chave);
if (process.env.ANTIGRAVITY_FALSO_REGISTRO) {
  const { chave: _chave, ...resto } = pedido;
  appendFileSync(process.env.ANTIGRAVITY_FALSO_REGISTRO, `${JSON.stringify({ ...resto, chaveRecebida: pedido.chave, chaveNoAmbiente, cwd: process.cwd() })}\n`);
}
sai({ tipo: "sessao", id: pedido.conversa, retomada: pedido.retomar });
sai({ tipo: "pensando" });

if (process.env.ANTIGRAVITY_FALSO_ESPERA === "1") {
  for await (const linha of { [Symbol.asyncIterator]: () => iterador }) {
    if (JSON.parse(linha).parar) {
      if (process.env.ANTIGRAVITY_FALSO_REGISTRO) appendFileSync(process.env.ANTIGRAVITY_FALSO_REGISTRO, `${JSON.stringify({ parou: true })}\n`);
      sai({ tipo: "erro", classe: "parada", mensagem: "A etapa foi parada." });
      process.exit(0);
    }
  }
}

const texto = pedido.retomar ? pedido.pedido_ao_retomar : pedido.pedido;
let resposta = pedido.pedido.includes("pronto") ? "pronto" : `Feito pelo Antigravity. pedido: ${texto.slice(0, 22)}`;
if (pedido.gateway) {
  const cliente = new Client({ name: "antigravity-falso", version: "0.0.0" });
  await cliente.connect(new StreamableHTTPClientTransport(new URL(pedido.gateway)));
  const { tools } = await cliente.listTools();
  resposta += `\nferramentas: ${tools.map((t) => t.name).join(", ")}`;
  if (process.env.ANTIGRAVITY_FALSO_LER) {
    const r = await cliente.callTool({ name: "ler_arquivo", arguments: { caminho: process.env.ANTIGRAVITY_FALSO_LER } });
    resposta += `\nleu: ${String(r.content?.[0]?.text ?? "").replace(/\s+/g, " ").slice(0, 300)}`;
  }
  await cliente.close();
}
for (const pedaco of resposta.match(/[\s\S]{1,10}/g) ?? []) sai({ tipo: "texto", pedaco });
sai({ tipo: "fim", texto: resposta, modelo: "gemini-4-hydrogen", entrada: 21, saida: 8 });
process.exit(0);
