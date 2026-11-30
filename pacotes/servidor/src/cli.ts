/**
 * Linha de comando do hub.
 *
 *   hubagentes servir [--porta 4321]   HUD + API + MCP por HTTP + agendador
 *   hubagentes mcp                     MCP por stdio (é o que Claude Code, Gemini CLI etc. iniciam)
 *   hubagentes importar <arquivo>      traz um espaço exportado pelo HUD (substitui o atual)
 *   hubagentes onde                    mostra onde os dados ficam
 *   hubagentes validar [pasta ...]     confere pacotes de agente (HPS) e a equipe (etapa 10)
 *
 * Em "mcp", nada pode ser escrito na saída padrão: ela é o canal do protocolo.
 * Mensagens para gente vão para a saída de erro (stderr).
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validarEquipe } from "@hubagentes/contratos";
import { analisarPlanta, canalDaVersao, ErroHub, Espaco, type PacoteDeAgente, VERSAO } from "@hubagentes/nucleo";
import { capturarRegistros } from "./diagnostico";
import { carregarCatalogo, lerPacoteDeAgente, lerPacotesDeAgente, PASTA_AGENTES_NATIVOS } from "@hubagentes/nucleo/node";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Armazem, PASTA_PADRAO } from "./armazem";
import { fixarEquipeDoHub } from "./equipe";
import { criarServidorMcp } from "./ferramentas";
import { pastaDeSaidasPadrao } from "./saidas";
import { iniciarServidor } from "./http";

const [comando = "ajuda", ...argumentos] = process.argv.slice(2);
const opcao = (nome: string, padrao: string) => {
  const i = argumentos.indexOf(`--${nome}`);
  return i >= 0 && argumentos[i + 1] ? argumentos[i + 1]! : padrao;
};

const AJUDA = `hubagentes ${VERSAO}: painel de agentes de escritório

  servir [--porta 4321]    HUD + API + MCP por HTTP + agendador
  mcp                      MCP por stdio (para Claude Code, Gemini CLI, VS Code...)
  importar <arquivo.json>  traz um espaço exportado pelo HUD (substitui o atual)
  onde                     mostra onde os dados ficam
  validar [pasta ...]      confere pacotes de agente (HPS 1.0): sem pasta, os nativos;
                           com pasta, o pacote de fora junto com a equipe nativa
  versao                   mostra a versão (e o canal: beta ou estável)

Opção comum: --dados <pasta>  (padrão: ${PASTA_PADRAO})`;

/**
 * Confere pacotes de agente sem tocar nos dados: cada pacote (manifesto, definição, permissões)
 * e a equipe inteira (papel, nome e capacidades únicos, D34). Sai com 1 se algo falhar.
 */
async function validar(pastas: string[]) {
  let falhou = false;
  const linha = (ok: boolean, texto: string) => console.log(`${ok ? "ok " : "ERRO"} ${texto}`);
  const mostrarErro = (onde: string, erro: unknown) => {
    falhou = true;
    linha(false, onde);
    for (const d of erro instanceof ErroHub ? erro.detalhes : [erro instanceof Error ? erro.message : String(erro)]) console.log(`       ${d}`);
  };
  const lidos: PacoteDeAgente[] = [];
  try {
    lidos.push(...(await lerPacotesDeAgente(PASTA_AGENTES_NATIVOS, { nativo: true })));
  } catch (erro) {
    mostrarErro("agentes nativos", erro);
  }
  if (!pastas.length) for (const p of lidos) linha(true, `${p.manifesto.id} ${p.manifesto.version} (nativo)`);
  for (const pasta of pastas) {
    try {
      const p = lerPacoteDeAgente(pasta, { nativo: false });
      lidos.push(p);
      linha(true, `${p.manifesto.id} ${p.manifesto.version}`);
      for (const a of p.avisos) console.log(`       aviso: ${a}`);
    } catch (erro) {
      mostrarErro(pasta, erro);
    }
  }
  const equipe = validarEquipe(lidos.map((p) => ({ pacote: p.manifesto.id, nativo: p.nativo, agente: p.agente })));
  if (equipe.ok) linha(true, `equipe: ${lidos.length} agentes, cada um com papel, nome e capacidades próprios`);
  else mostrarErro("equipe", new ErroHub("equipe", equipe.problemas));
  if (falhou) process.exitCode = 1;
}

async function principal() {
  if (comando === "versao" || comando === "--versao" || comando === "--version") {
    console.log(`hubagentes ${VERSAO} (${canalDaVersao() === "beta" ? "beta" : "estável"})`);
    return;
  }
  if (comando === "validar") return validar(argumentos.filter((a) => !a.startsWith("--")));
  const armazem = new Armazem(opcao("dados", PASTA_PADRAO));
  switch (comando) {
    case "mcp": {
      const catalogo = await carregarCatalogo();
      fixarEquipeDoHub(armazem, catalogo);
      const servidor = criarServidorMcp({
        armazem,
        catalogo,
        urlHud: process.env.HUBAGENTES_URL ?? "http://localhost:4321",
      });
      await servidor.connect(new StdioServerTransport());
      console.error(`hubagentes MCP (stdio) pronto. Dados: ${armazem.arquivo}`);
      return;
    }
    case "servir": {
      capturarRegistros(); // D49: as últimas linhas de erro e aviso, para o diagnóstico
      const catalogo = await carregarCatalogo();
      const pastaHud = fileURLToPath(new URL("../../hud/dist/", import.meta.url));
      const hub = await iniciarServidor({
        armazem,
        catalogo,
        porta: Number(opcao("porta", process.env.PORT ?? "4321")),
        pastaHud: existsSync(pastaHud) ? pastaHud : undefined,
      });
      console.log(`
  hubagentes ${VERSAO} no ar

  Painel:     ${hub.url}
  MCP (HTTP): ${hub.url}/mcp
  Dados:      ${armazem.arquivo}
  Arquivos:   ${pastaDeSaidasPadrao(armazem.pasta)}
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
    case "importar": {
      const caminho = argumentos[0];
      if (!caminho) throw new Error("Diga qual arquivo: hubagentes importar <arquivo.json>");
      const dados: unknown = JSON.parse(readFileSync(caminho, "utf8"));
      const espaco = Espaco.safeParse(dados);
      if (!espaco.success) {
        analisarPlanta(dados, caminho); // mostra o erro detalhado se também não for planta
        throw new Error("Este arquivo é uma planta (versão anterior). Importe pelo HUD: Importar, no menu.");
      }
      armazem.substituir(espaco.data);
      fixarEquipeDoHub(armazem, await carregarCatalogo());
      const r = armazem.retrato();
      console.log(`Importado: ${r.espaco.tarefas.length} tarefa(s), ${r.espaco.agentes.length} agente(s). Dados: ${armazem.arquivo}`);
      return;
    }
    case "onde":
      console.log(`Dados:    ${armazem.arquivo}\nArquivos: ${pastaDeSaidasPadrao(armazem.pasta)}`);
      return;
    default:
      console.log(AJUDA);
  }
}

principal().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
