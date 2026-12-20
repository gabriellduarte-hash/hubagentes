/**
 * Linha de comando do hub (D114).
 *
 *   hubagentes servir [--porta 4321]   HUD + API + MCP por HTTP + agendador e gatilhos
 *   hubagentes mcp                     MCP por stdio (o que Claude Desktop, editores etc. iniciam):
 *                                      fala com o hub aberto, pelo endereço dele
 *   hubagentes onde                    mostra onde os dados ficam
 *   hubagentes versao                  a versão e o canal
 *
 * Em "mcp", nada pode ser escrito na saída padrão: ela é o canal do protocolo.
 * Mensagens para gente vão para a saída de erro (stderr).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canalDaVersao, NOME_DO_APP, VERSAO } from "@hubagentes/nucleo";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { PASTA_PADRAO, pastaDeSaidasPadrao } from "./banco";
import { capturarRegistros } from "./diagnostico";
import { iniciarServidor } from "./http";
import { criarServidorMcp, hubPeloEndereco } from "./mcp";

const [comando = "ajuda", ...argumentos] = process.argv.slice(2);

const opcoes = new Map<string, string>();
for (let i = 0; i < argumentos.length; i++) {
  const a = argumentos[i]!;
  if (a.startsWith("--") && i + 1 < argumentos.length) opcoes.set(a.slice(2), argumentos[++i]!);
}
const opcao = (nome: string, padrao: string) => opcoes.get(nome) || padrao;

const AJUDA = `hubagentes ${VERSAO}: o ${NOME_DO_APP} (uma camada que conecta as suas IAs e trabalha como um CLI)

  servir [--porta 4321]    HUD + API + MCP por HTTP + agendador
  mcp                      MCP por stdio (para Claude Desktop, editores...): precisa do hub aberto
  onde                     mostra onde os dados ficam
  versao                   mostra a versão (e o canal: beta ou estável)

Opção comum: --dados <pasta>  (padrão: ${PASTA_PADRAO})`;

async function principal() {
  if (comando === "versao" || comando === "--versao" || comando === "--version") {
    console.log(`hubagentes ${VERSAO} (${canalDaVersao() === "beta" ? "beta" : "estável"})`);
    return;
  }
  const dados = opcao("dados", PASTA_PADRAO);
  switch (comando) {
    case "mcp": {
      const url = process.env.HUBAGENTES_URL ?? "http://127.0.0.1:4321";
      await criarServidorMcp(hubPeloEndereco(url), url.replace("127.0.0.1", "localhost")).connect(new StdioServerTransport());
      console.error(`hubagentes MCP (stdio) pronto. Fala com o hub em ${url}.`);
      return;
    }
    case "servir": {
      capturarRegistros();
      const pastaHud = fileURLToPath(new URL("../../hud/dist/", import.meta.url));
      const hub = await iniciarServidor({
        dados,
        porta: Number(opcao("porta", process.env.PORT ?? "4321")),
        pastaHud: existsSync(pastaHud) ? pastaHud : undefined,
      });
      console.log(`
  hubagentes ${VERSAO} no ar

  Painel:     ${hub.url}
  MCP (HTTP): ${hub.url}/mcp
  Dados:      ${join(dados, "hub.db")}
  Conversas:  ${pastaDeSaidasPadrao()}
${existsSync(pastaHud) ? "" : "\n  Atenção: o HUD não foi gerado. Rode npm run build (ou use npm run hub).\n"}
  Ctrl+C para desligar.`);
      const desligar = async () => {
        await hub.fechar();
        process.exit(0);
      };
      process.on("SIGINT", desligar);
      process.on("SIGTERM", desligar);
      return;
    }
    case "onde":
      console.log(`Dados:     ${join(dados, "hub.db")}\nConversas: ${pastaDeSaidasPadrao()}`);
      return;
    default:
      console.log(AJUDA);
  }
}

principal().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
