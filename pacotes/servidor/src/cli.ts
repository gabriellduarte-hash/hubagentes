/**
 * Linha de comando do hub.
 *
 *   hubagentes servir [--porta 4321]   HUD + API + MCP por HTTP + agendador
 *   hubagentes mcp                     MCP por stdio (é o que Claude Code, Gemini CLI etc. iniciam)
 *   hubagentes importar <arquivo>      traz um espaço exportado pelo HUD (substitui o atual)
 *   hubagentes onde                    mostra onde os dados ficam
 *   hubagentes validar [pasta ...]     confere pacotes de agente (HPS) e a equipe (etapa 10)
 *   hubagentes empacotar <pasta>       gera o .hubpkg de um pacote (Etapa 12)
 *
 * Em "mcp", nada pode ser escrito na saída padrão: ela é o canal do protocolo.
 * Mensagens para gente vão para a saída de erro (stderr).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { temCodigo, validarEquipe } from "@hubagentes/contratos";
import {
  analisarPacoteDeCodigo,
  analisarPlanta,
  canalDaVersao,
  ErroHub,
  Espaco,
  montarRegistroDeSkills,
  type PacoteDeAgente,
  type PacoteDeCodigo,
  type PacoteDeSkill,
  VERSAO,
} from "@hubagentes/nucleo";
import { capturarRegistros } from "./diagnostico";
import {
  arquivosDaPasta,
  carregarCatalogo,
  lerPacoteDeAgente,
  lerPacoteDeSkill,
  lerPacotesDeAgente,
  lerPacotesDeSkill,
  PASTA_AGENTES_NATIVOS,
  PASTA_SKILLS_NATIVAS,
} from "@hubagentes/nucleo/node";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Armazem, PASTA_PADRAO } from "./armazem";
import { fixarEquipeDoHub } from "./equipe";
import { criarExtensoes } from "./extensoes";
import { criarServidorMcp } from "./ferramentas";
import { empacotar } from "./hubpkg";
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
  validar [pasta ...]      confere pacotes HPS 1.0 (agente, skill, tool, integração):
                           sem pasta, os nativos; com pasta, o pacote de fora junto
                           com a equipe nativa
  empacotar <pasta> [--saida arquivo.hubpkg] [--chave chave.pem]
                           confere o pacote e gera o .hubpkg para instalar em
                           Extensões; com --chave (Ed25519), sai assinado
  versao                   mostra a versão (e o canal: beta ou estável)

Opção comum: --dados <pasta>  (padrão: ${PASTA_PADRAO})`;

/**
 * Confere pacotes sem tocar nos dados: cada pacote de agente (manifesto, definição, permissões) e
 * de skill (manifesto e SKILL.md), a equipe inteira (papel, nome e capacidades únicos, D34) e as
 * skills que cada agente pede (Etapa 11). Sai com 1 se algo falhar.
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
  const skills: PacoteDeSkill[] = [];
  try {
    lidos.push(...(await lerPacotesDeAgente(PASTA_AGENTES_NATIVOS, { nativo: true })));
  } catch (erro) {
    mostrarErro("agentes nativos", erro);
  }
  try {
    skills.push(...(await lerPacotesDeSkill(PASTA_SKILLS_NATIVAS, { nativo: true })));
  } catch (erro) {
    mostrarErro("skills nativas", erro);
  }
  if (!pastas.length) for (const p of [...lidos, ...skills]) linha(true, `${p.manifesto.id} ${p.manifesto.version} (nativo)`);
  for (const pasta of pastas) {
    try {
      const tipo = tipoDoPacote(pasta);
      const p = lerPacoteDaPasta(pasta);
      if (tipo === "skill") skills.push(p as PacoteDeSkill);
      else if (tipo === "agent" || !tipo) lidos.push(p as PacoteDeAgente);
      const codigo = "definicao" in p ? p.definicao : undefined;
      linha(
        true,
        `${p.manifesto.id} ${p.manifesto.version}${codigo ? `: ${codigo.ferramentas.length} ferramenta(s), ${codigo.rede.length ? `rede para ${codigo.rede.join(", ")}` : "sem rede"}` : ""}`,
      );
      for (const a of p.avisos) console.log(`       aviso: ${a}`);
    } catch (erro) {
      mostrarErro(pasta, erro);
    }
  }
  const equipe = validarEquipe(lidos.map((p) => ({ pacote: p.manifesto.id, nativo: p.nativo, agente: p.agente })));
  if (equipe.ok) linha(true, `equipe: ${lidos.length} agentes, cada um com papel, nome e capacidades próprios`);
  else mostrarErro("equipe", new ErroHub("equipe", equipe.problemas));
  try {
    const registro = montarRegistroDeSkills(
      skills,
      lidos.map((p) => ({ cargo: p.agente.id, pacote: p.manifesto.id, skills: p.manifesto.dependencies.skills })),
    );
    const compartilhadas = [...registro.values()].filter((s) => s.cargos.length > 1).length;
    linha(true, `skills: ${registro.size}, ${compartilhadas} usadas por mais de um agente; cada skill pedida está instalada`);
  } catch (erro) {
    mostrarErro("skills", erro);
  }
  if (falhou) process.exitCode = 1;
}

/** Lê e valida o pacote de uma pasta pelo tipo (agente, skill, tool ou integração). */
function lerPacoteDaPasta(pasta: string): PacoteDeAgente | PacoteDeSkill | PacoteDeCodigo {
  const tipo = tipoDoPacote(pasta);
  if (tipo === "skill") return lerPacoteDeSkill(pasta, { nativo: false });
  if (tipo && temCodigo(tipo)) return analisarPacoteDeCodigo(arquivosDaPasta(resolve(pasta)), pasta, { nativo: false });
  return lerPacoteDeAgente(pasta, { nativo: false });
}

/** O tipo do pacote numa pasta, pelo manifesto (sem validar: quem valida é o leitor do tipo). */
function tipoDoPacote(pasta: string): string | undefined {
  try {
    const dados = JSON.parse(readFileSync(join(pasta, "manifest.json"), "utf8")) as { type?: unknown };
    return typeof dados.type === "string" ? dados.type : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Etapa 12: confere o pacote (como o validar) e gera o .hubpkg. Não mexe nos dados do hub.
 */
async function empacotarPasta() {
  const pasta = argumentos.find((a, i) => !a.startsWith("--") && !["--saida", "--chave"].includes(argumentos[i - 1] ?? ""));
  if (!pasta) throw new Error("Diga a pasta do pacote: hubagentes empacotar <pasta> [--saida arquivo.hubpkg] [--chave chave.pem]");
  const p = lerPacoteDaPasta(pasta);
  for (const a of p.avisos) console.log(`aviso: ${a}`);
  const caminhoDaChave = opcao("chave", "");
  if (caminhoDaChave && !existsSync(caminhoDaChave)) throw new Error(`Não achei a chave ${caminhoDaChave}. Para criar uma: openssl genpkey -algorithm ed25519 -out chave.pem`);
  const r = empacotar(pasta, caminhoDaChave ? { chavePrivada: readFileSync(caminhoDaChave, "utf8") } : {});
  const saida = resolve(opcao("saida", r.nome));
  writeFileSync(saida, r.bytes);
  console.log(`ok  ${r.manifesto.id} ${r.manifesto.version}: ${r.arquivos.length} arquivo(s)${r.assinado ? ", assinado" : ""}
    ${saida}
    sha256 do conteúdo: ${r.hash}
Instale no hub em Extensões > Instalar de um arquivo.`);
}

async function principal() {
  if (comando === "versao" || comando === "--versao" || comando === "--version") {
    console.log(`hubagentes ${VERSAO} (${canalDaVersao() === "beta" ? "beta" : "estável"})`);
    return;
  }
  if (comando === "validar") return validar(argumentos.filter((a) => !a.startsWith("--")));
  if (comando === "empacotar") return empacotarPasta();
  const armazem = new Armazem(opcao("dados", PASTA_PADRAO));
  switch (comando) {
    case "mcp": {
      const catalogo = await carregarCatalogo();
      // Etapa 12: os pacotes instalados também; se a pessoa instalar outro com o MCP aberto, ele relê.
      const extensoes = criarExtensoes({ armazem, catalogo });
      await extensoes.carregar().catch((erro) => console.error("Pacotes instalados:", erro instanceof Error ? erro.message : erro));
      extensoes.vigiar();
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
      const catalogo = await carregarCatalogo();
      await criarExtensoes({ armazem, catalogo }).carregar();
      fixarEquipeDoHub(armazem, catalogo);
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
