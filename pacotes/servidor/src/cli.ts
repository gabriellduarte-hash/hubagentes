/**
 * Linha de comando do hub.
 *
 *   hubagentes servir [--porta 4321]   HUD + API + MCP por HTTP + agendador
 *   hubagentes mcp                     MCP por stdio (é o que Claude Code, Gemini CLI etc. iniciam)
 *   hubagentes importar <arquivo>      traz um espaço exportado pelo HUD (substitui o atual)
 *   hubagentes onde                    mostra onde os dados ficam
 *
 * Para quem cria pacotes (SDK, Etapa 14), sem tocar nos dados do hub:
 *
 *   hubagentes criar <tipo> <nome>     cria um pacote pelo modelo pronto
 *   hubagentes validar [pasta ...]     confere pacotes (HPS) e a equipe
 *   hubagentes testar <pasta>          simula o hub: instruções do agente, skill, código isolado
 *   hubagentes empacotar <pasta>       gera o .hubpkg de um pacote
 *   hubagentes chave                   cria uma chave Ed25519 para assinar pacotes
 *
 * Em "mcp", nada pode ser escrito na saída padrão: ela é o canal do protocolo.
 * Mensagens para gente vão para a saída de erro (stderr).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { analisarPlanta, canalDaVersao, ErroHub, Espaco, VERSAO } from "@hubagentes/nucleo";
import { carregarCatalogo } from "@hubagentes/nucleo/node";
import {
  criarPacote,
  ehCodigo,
  empacotar,
  gerarChave,
  type Linha,
  lerPacoteDaPasta,
  PUBLICADOR_PADRAO,
  type ResultadoDoCaso,
  TIPOS_DE_MODELO,
  type TipoDeModelo,
  testarPacote,
  validarPastas,
} from "@hubagentes/sdk";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { capturarRegistros } from "./diagnostico";
import { Armazem, PASTA_PADRAO } from "./armazem";
import { fixarEquipeDoHub } from "./equipe";
import { criarExtensoes } from "./extensoes";
import { criarServidorMcp } from "./ferramentas";
import { pastaDeSaidasPadrao } from "./saidas";
import { iniciarServidor } from "./http";

const [comando = "ajuda", ...argumentos] = process.argv.slice(2);

// Os comandos do SDK pelo "npm run hubagentes -- ..." (que roda na raiz do repositório): as pastas
// valem a partir de onde a pessoa estava.
if (process.env.npm_lifecycle_event === "hubagentes" && process.env.INIT_CWD && ["criar", "validar", "testar", "empacotar", "chave"].includes(comando)) {
  process.chdir(process.env.INIT_CWD);
}

/** As opções que levam um valor (--saida arquivo); as outras são só a chave (--ajuda). */
const COM_VALOR = new Set(["porta", "dados", "saida", "chave", "pasta", "publicador", "nome-publicador", "personagem", "credencial", "rede"]);
const posicionais: string[] = [];
const opcoes = new Map<string, string[]>();
for (let i = 0; i < argumentos.length; i++) {
  const a = argumentos[i]!;
  if (!a.startsWith("--")) {
    posicionais.push(a);
    continue;
  }
  const nome = a.slice(2);
  const valor = COM_VALOR.has(nome) && i + 1 < argumentos.length ? argumentos[++i]! : "";
  opcoes.set(nome, [...(opcoes.get(nome) ?? []), valor]);
}
const opcao = (nome: string, padrao: string) => opcoes.get(nome)?.at(-1) || padrao;

const AJUDA = `hubagentes ${VERSAO}: painel de agentes de escritório

  servir [--porta 4321]    HUD + API + MCP por HTTP + agendador
  mcp                      MCP por stdio (para Claude Code, Gemini CLI, VS Code...)
  importar <arquivo.json>  traz um espaço exportado pelo HUD (substitui o atual)
  onde                     mostra onde os dados ficam
  versao                   mostra a versão (e o canal: beta ou estável)

Para criar pacotes (SDK; nada disso mexe nos dados do hub):

  criar <tipo> <nome> [--pasta .] [--publicador com.empresa] [--nome-publicador "Empresa"]
                           cria um pacote pelo modelo pronto: agent, skill, tool ou
                           integration (agente: --personagem Nome)
  validar [pasta ...]      confere pacotes HPS 1.0 (agente, skill, tool, integração):
                           sem pasta, os nativos; com pasta, o pacote de fora junto
                           com a equipe nativa
  testar <pasta> [outras pastas] [--credencial id=valor] [--rede endereço]
                           simula o hub: agente, as instruções que a IA recebe;
                           skill, o que o agente carrega; tool e integração, roda o
                           código com as barreiras do hub e os casos de testes/*.json.
                           --credencial id (sem =valor) lê da variável do codigo.yaml
  empacotar <pasta> [--saida arquivo.hubpkg] [--chave chave.pem]
                           confere o pacote e gera o .hubpkg para instalar em
                           Extensões; com --chave (Ed25519), sai assinado
  chave [--saida chave.pem]
                           cria uma chave Ed25519 para assinar pacotes

Opção comum: --dados <pasta>  (padrão: ${PASTA_PADRAO})
Guia: docs/sdk.md`;

const mostrarLinhas = (linhas: readonly Linha[]) => {
  for (const l of linhas) {
    console.log(`${l.ok ? "ok " : "ERRO"} ${l.texto}`);
    for (const d of l.detalhes ?? []) console.log(`       ${d}`);
  }
};

/**
 * Confere pacotes sem tocar nos dados: cada pacote (manifesto, definição, permissões), a equipe
 * inteira (papel, nome e capacidades únicos, D34) e as skills que cada agente pede (Etapa 11).
 * Sai com 1 se algo falhar.
 */
async function validar(pastas: string[]) {
  const v = await validarPastas(pastas);
  mostrarLinhas(v.linhas);
  if (!v.ok) process.exitCode = 1;
}

/** Etapa 14: cria um pacote pelo modelo pronto. */
function criar() {
  const [tipo, nome] = posicionais;
  if (!tipo || !nome || !(TIPOS_DE_MODELO as readonly string[]).includes(tipo)) {
    throw new Error(`Diga o tipo e o nome: hubagentes criar <${TIPOS_DE_MODELO.join(" | ")}> <nome> [--pasta .] [--publicador com.empresa]`);
  }
  const publicador = opcao("publicador", "");
  const r = criarPacote({
    tipo: tipo as TipoDeModelo,
    nome,
    pasta: opcao("pasta", "."),
    ...(publicador ? { publicador } : {}),
    ...(opcao("nome-publicador", "") ? { nomeDoPublicador: opcao("nome-publicador", "") } : {}),
    ...(opcao("personagem", "") ? { personagem: opcao("personagem", "") } : {}),
  });
  console.log(`ok  ${r.id}: ${r.arquivos.length} arquivo(s) em ${r.pasta}`);
  for (const a of r.arquivos) console.log(`       ${a}`);
  if (!publicador) console.log(`\nO publicador ficou ${PUBLICADOR_PADRAO}. Para publicar, use o seu domínio invertido: --publicador com.suaempresa.`);
  console.log(`\nPróximos passos: troque os textos de exemplo e rode
  hubagentes validar ${nome}
  hubagentes testar ${nome}${tipo === "integration" ? " --credencial token=SEU_TOKEN" : ""}
  hubagentes empacotar ${nome}`);
}

/** Etapa 14: o simulador do hub. Sai com 1 se algo falhar. */
async function testar() {
  const [pasta, ...outras] = posicionais;
  if (!pasta) throw new Error("Diga a pasta do pacote: hubagentes testar <pasta> [--credencial id=valor] [--rede endereço]");
  const credenciais: Record<string, string> = {};
  for (const c of opcoes.get("credencial") ?? []) {
    const i = c.indexOf("=");
    const id = (i < 0 ? c : c.slice(0, i)).trim();
    if (!id) continue;
    if (i >= 0) {
      credenciais[id] = c.slice(i + 1);
      continue;
    }
    // Sem "=valor": da variável que o codigo.yaml declara (fica fora do histórico do terminal).
    try {
      const p = lerPacoteDaPasta(pasta);
      const variavel = ehCodigo(p) ? p.definicao.credenciais.find((x) => x.id === id)?.variavel : undefined;
      if (variavel && process.env[variavel]) credenciais[id] = process.env[variavel]!;
      else console.log(`aviso: --credencial ${id} sem valor, e a variável ${variavel ?? "(não declarada)"} está vazia`);
    } catch {
      // o testarPacote mostra o problema do pacote
    }
  }
  const mostrarCaso = (c: ResultadoDoCaso) => {
    console.log(`${c.ok ? "ok " : "ERRO"} caso: ${c.nome} (${c.ferramenta}, ${c.ms} ms)`);
    if (!c.ok) {
      console.log(`       ${c.problema}`);
      if (c.resposta) console.log(`       ${c.erro ? "erro" : "resposta"}: ${c.resposta.replace(/\s+/g, " ").slice(0, 300)}`);
    }
  };
  const r = await testarPacote(pasta, { outras, credenciais, redeExtra: (opcoes.get("rede") ?? []).filter(Boolean) });
  mostrarLinhas(r.linhas);
  if (r.casos.length) console.log(`\nCasos (testes/*.json):`);
  for (const c of r.casos) mostrarCaso(c);
  if (r.texto) {
    const titulo = r.pacote?.tipo === "agent" ? "As instruções que a IA recebe (sem as regras da empresa nem a tarefa)" : "O que a ferramenta usar_skill devolve";
    console.log(`\n--- ${titulo} ---\n${r.texto}\n---`);
  }
  const casos = r.casos.length ? `; casos: ${r.casos.filter((c) => c.ok).length} de ${r.casos.length}` : "";
  console.log(`\n${r.ok ? "Tudo certo" : "Há problemas"}${r.pacote ? ` em ${r.pacote.id} ${r.pacote.versao}` : ""}${casos}.`);
  if (!r.ok) process.exitCode = 1;
}

/** Etapa 14: uma chave Ed25519 para assinar pacotes (sem openssl). */
function chave() {
  const saida = resolve(opcao("saida", "chave.pem"));
  if (existsSync(saida)) throw new Error(`${saida} já existe. Escolha outro nome com --saida (a chave antiga é a que assina as versões já publicadas).`);
  const c = gerarChave();
  writeFileSync(saida, c.privada, { mode: 0o600 });
  console.log(`ok  chave Ed25519 em ${saida}
    impressão: ${c.impressao} (é o que aparece no hub como "Assinado por")

Guarde a chave fora da pasta do pacote e não compartilhe. Assine com:
  hubagentes empacotar <pasta> --chave ${opcao("saida", "chave.pem")}
As próximas versões precisam da mesma chave: o hub recusa uma atualização assinada com outra.`);
}

/**
 * Etapa 12: confere o pacote (como o validar) e gera o .hubpkg. Não mexe nos dados do hub.
 */
async function empacotarPasta() {
  const pasta = posicionais[0];
  if (!pasta) throw new Error("Diga a pasta do pacote: hubagentes empacotar <pasta> [--saida arquivo.hubpkg] [--chave chave.pem]");
  const p = lerPacoteDaPasta(pasta);
  for (const a of p.avisos) console.log(`aviso: ${a}`);
  const caminhoDaChave = opcao("chave", "");
  if (caminhoDaChave && !existsSync(caminhoDaChave)) throw new Error(`Não achei a chave ${caminhoDaChave}. Para criar uma: hubagentes chave --saida ${caminhoDaChave}`);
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
  if (comando === "validar") return validar(posicionais);
  if (comando === "empacotar") return empacotarPasta();
  if (comando === "criar") return criar();
  if (comando === "testar") return testar();
  if (comando === "chave") return chave();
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
      const caminho = posicionais[0];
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
  if (erro instanceof ErroHub) for (const d of erro.detalhes) console.error(`  ${d}`);
  process.exit(1);
});
