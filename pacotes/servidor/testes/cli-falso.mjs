#!/usr/bin/env node
/**
 * Etapa 42: uma IA de terminal de mentira (Claude Code, agy ou Grok Build), para os testes do clis.ts.
 *
 * - CLI_FALSO_VERSAO: o que o --version diz ("quebrado": sai com erro).
 * - CLI_FALSO_ESTADO: um arquivo; existir = a pessoa entrou. Os argumentos do login vão em <estado>.args.
 * - CLI_FALSO_SOZINHO: o login termina sem código (como a volta pelo navegador).
 * - D133: `agent [--model x] stdio` vira o agente ACP de mentira, como o Grok Build (o login dele
 *   é o arquivo de CLI_FALSO_ESTADO).
 */
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const versao = process.env.CLI_FALSO_VERSAO ?? "1.0.0";
const estado = process.env.CLI_FALSO_ESTADO;
const logado = () => !!estado && existsSync(estado);
const ehAgente = args[0] === "agent" && args.at(-1) === "stdio";

if (ehAgente) {
  process.env.ACP_FALSO_GROK = "1";
  if (estado) process.env.ACP_FALSO_AUTH = estado;
  await import("./acp-falso.mjs");
}

if (args[0] === "--version") {
  if (versao === "quebrado") process.exit(3);
  console.log(`${versao} (falso)`);
  process.exit(0);
}
// Etapa 44: os modelos, como o `agy models` lista ("slug   Nome").
if (args[0] === "models") {
  console.log("gemini-falso-pro     Gemini Pro (falso)\ngemini-falso-flash   Gemini Flash (falso)");
  process.exit(0);
}
if ((args[0] === "auth" && args[1] === "status") || (args[0] === "login" && args[1] === "--status")) {
  if (args[0] === "auth") console.log(JSON.stringify({ loggedIn: logado(), authMethod: logado() ? "claude.ai" : "none" }));
  process.exit(logado() ? 0 : 1);
}
if ((args[0] === "auth" && args[1] === "login") || args[0] === "login") {
  if (estado) appendFileSync(`${estado}.args`, `${args.join(" ")}\n`);
  console.log("Opening browser to sign in…");
  console.log("\u001b[1mIf the browser didn't open, visit:\u001b[0m https://exemplo.test/entrar?codigo=abc.");
  process.stdout.write("Paste code here if prompted > ");
  if (process.env.CLI_FALSO_SOZINHO) {
    setTimeout(() => {
      if (estado) writeFileSync(estado, "1");
      process.exit(0);
    }, 150);
  } else {
    createInterface({ input: process.stdin }).on("line", (linha) => {
      if (linha.trim() === "CODIGO-CERTO") {
        if (estado) writeFileSync(estado, "1");
        console.log("Login successful.");
        process.exit(0);
      }
      console.error("Invalid code.");
      process.exit(1);
    });
  }
} else if (!ehAgente) {
  console.error(`não sei: ${args.join(" ")}`);
  process.exit(9);
}
