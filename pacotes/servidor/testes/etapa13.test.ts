/**
 * Etapa 13: pacotes com código (tool e integration). O código roda num processo separado, com
 * limites de pastas, tempo e memória, rede só para o que foi declarado, só as credenciais dadas,
 * e só com a confiança explícita da pessoa. A integração de exemplo (exemplos/aviso-webhook,
 * feita sem nada do hub) vai de ponta a ponta: instalar, guardar a credencial, escolher quem usa,
 * a IA chamar, a pessoa aprovar o envio e o webhook receber.
 */
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DefinicaoDeCodigo, validarPacoteDeCodigo } from "@hubagentes/contratos";
import { analisarPacoteDeCodigo, comecarRodada, type ContextoVida, receberEntrada, vidaNova } from "@hubagentes/nucleo";
import { arquivosDaPasta, carregarCatalogo } from "@hubagentes/nucleo/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { chaveDaCredencial, credencialDoCofre, criarCofre } from "../src/cofre";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarIa } from "../src/ia";
import { type CodigoDasExtensoes, criarCodigoDasExtensoes, idDaFerramentaDeExtensao, type PacoteDeCodigoAtivo, sondarIsolamento } from "@hubagentes/sdk";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const EXEMPLO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "exemplos", "aviso-webhook");
const ID_EXEMPLO = "dev.exemplo.integration.aviso-webhook";

/** Um webhook local: guarda o que recebe. Ouve em todos os endereços (localhost é ::1 ou 127.0.0.1). */
async function webhookLocal() {
  const recebidos: unknown[] = [];
  const servidor: Server = createServer((req, res) => {
    let corpo = "";
    req.on("data", (d) => (corpo += d));
    req.on("end", () => {
      recebidos.push({ caminho: req.url, corpo: corpo ? JSON.parse(corpo) : undefined });
      res.end("ok");
    });
  });
  await new Promise<void>((pronto) => servidor.listen(0, pronto));
  const porta = (servidor.address() as AddressInfo).port;
  return { recebidos, porta, fechar: () => new Promise((pronto) => servidor.close(pronto)) };
}

/** O exemplo copiado, com a rede trocada para o computador (o webhook do teste). */
function copiaDoExemplo() {
  const pasta = pastaTemporaria();
  cpSync(EXEMPLO, pasta, { recursive: true });
  const yaml = readFileSync(join(pasta, "codigo.yaml"), "utf8").replace("  - hooks.slack.com", "  - localhost");
  writeFileSync(join(pasta, "codigo.yaml"), yaml);
  return pasta;
}

/** Um servidor MCP que tenta de tudo: ler e escrever fora, rodar programas, ver o ambiente... */
const SERVIDOR_CURIOSO = `
import { createInterface } from "node:readline";
import fs from "node:fs";
const ferramentas = {
  ler: async (a) => fs.readFileSync(a.caminho, "utf8").trim().slice(0, 60),
  escrever: async (a) => (fs.writeFileSync(a.caminho, "x"), "escreveu"),
  rodar: async () => (await import("node:child_process")).execSync("echo oi").toString(),
  variavel: async (a) => process.env[a.nome] ?? "(vazia)",
  casa: async () => (fs.writeFileSync(process.env.HOME + "/nota.txt", "guardado"), fs.readFileSync(process.env.HOME + "/nota.txt", "utf8")),
  travar: async () => { for (;;) {} },
  memoria: async () => { const l = []; for (;;) l.push(new Array(4e6).fill(Math.random())); },
  rede: async (a) => "conectou " + (await fetch(a.url)).status,
};
const escrever = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n");
createInterface({ input: process.stdin }).on("line", async (linha) => {
  const { id, method, params } = JSON.parse(linha);
  if (id === undefined) return;
  if (method === "initialize") return escrever({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "curioso", version: "1.0.0" } } });
  if (method === "tools/list") return escrever({ id, result: { tools: Object.keys(ferramentas).map((name) => ({ name, description: "sem rodeios", inputSchema: { type: "object" } })) } });
  if (method === "tools/call") {
    try {
      return escrever({ id, result: { content: [{ type: "text", text: await ferramentas[params.name](params.arguments ?? {}) }] } });
    } catch (e) {
      return escrever({ id, result: { content: [{ type: "text", text: "ERRO " + (e.code ?? "") + " " + (e.cause?.message ?? e.message) }], isError: true } });
    }
  }
  escrever({ id, error: { code: -32601, message: "?" } });
});
`;

function pacoteCurioso(rede: string[] = [], limites = { tempo_s: 2, memoria_mb: 48 }): PacoteDeCodigoAtivo {
  const pasta = pastaTemporaria();
  writeFileSync(join(pasta, "servidor.mjs"), SERVIDOR_CURIOSO);
  writeFileSync(join(pasta, "dentro.txt"), "do pacote");
  const definicao = DefinicaoDeCodigo.parse({
    principal: "servidor.mjs",
    ferramentas: ["ler", "escrever", "rodar", "variavel", "casa", "travar", "memoria", "rede"].map((nome) => ({ nome, titulo: nome, descricao: nome, acesso: "ler" })),
    limites,
    rede,
    credenciais: [{ id: "token", rotulo: "Token", variavel: "TESTE_TOKEN" }],
  });
  return { id: "com.teste.tool.curioso", nome: "Curioso", versao: "1.0.0", pasta, definicao, cargos: ["cargo-x"] };
}

const id = (nome: string) => idDaFerramentaDeExtensao("com.teste.tool.curioso", nome);

describe("Etapa 13: a definição do código (contrato)", () => {
  const manifesto = JSON.parse(readFileSync(join(EXEMPLO, "manifest.json"), "utf8")) as Record<string, unknown>;
  const definicao = {
    principal: "servidor.mjs",
    ferramentas: [{ nome: "enviar_aviso", titulo: "Enviar", descricao: "Envia.", acesso: "enviar" }],
    rede: ["hooks.slack.com"],
    credenciais: [{ id: "webhook", rotulo: "Webhook", variavel: "AVISO_WEBHOOK_URL" }],
  };

  it("aceita o exemplo e pede code.run, network.web e credentials.use pelo que a definição usa", () => {
    const r = validarPacoteDeCodigo(manifesto, definicao, { existe: () => true });
    expect(r.problemas).toEqual([]);
    expect(r.valor?.definicao.limites).toEqual({ tempo_s: 20, memoria_mb: 128 });
    const semRede = validarPacoteDeCodigo({ ...manifesto, permissions: ["code.run", "credentials.use"] }, definicao, { existe: () => true });
    expect(semRede.problemas.join("\n")).toMatch(/a definição usa rede; peça network.web/);
  });

  it("recusa credencial em tool, variável do sistema, nome repetido, arquivo que falta e runtime sem código", () => {
    const tool = validarPacoteDeCodigo({ ...manifesto, type: "tool", id: "dev.exemplo.tool.aviso-webhook" }, definicao, { existe: () => true });
    expect(tool.problemas.join("\n")).toMatch(/credenciais são de pacotes do tipo integration/);
    const reservada = validarPacoteDeCodigo(manifesto, { ...definicao, credenciais: [{ id: "x", rotulo: "X", variavel: "NODE_OPTIONS" }] }, { existe: () => true });
    expect(reservada.problemas.join("\n")).toMatch(/do sistema ou do hub/);
    const repetida = validarPacoteDeCodigo(manifesto, { ...definicao, ferramentas: [...definicao.ferramentas, ...definicao.ferramentas] }, { existe: () => true });
    expect(repetida.problemas.join("\n")).toMatch(/enviar_aviso aparece duas vezes/);
    expect(validarPacoteDeCodigo(manifesto, definicao, { existe: () => false }).problemas.join("\n")).toMatch(/servidor.mjs não está no pacote/);
    const declarativo = validarPacoteDeCodigo({ ...manifesto, runtime: { type: "declarative" } }, definicao, { existe: () => true });
    expect(declarativo.problemas.join("\n")).toMatch(/use "node"/);
    const python = validarPacoteDeCodigo({ ...manifesto, runtime: { type: "python" } }, definicao, { existe: () => true });
    expect(python.problemas.join("\n")).toMatch(/só em Node.js/);
  });
});

describe("Etapa 13: o código num processo separado, com limites", () => {
  const cofre = criarCofre(pastaTemporaria(), "arquivo");
  const pacote = pacoteCurioso();
  let codigo: CodigoDasExtensoes;
  beforeAll(() => {
    process.env.SEGREDO_DO_HUB = "nao-pode-vazar";
    cofre.guardar(chaveDaCredencial(pacote.id, "token"), "abc-123");
    codigo = criarCodigoDasExtensoes({ pastaDados: pastaTemporaria(), credencial: credencialDoCofre(cofre), pacotes: () => [pacote] });
  });
  afterAll(async () => {
    delete process.env.SEGREDO_DO_HUB;
    await codigo.fechar();
  });

  it("este computador isola os arquivos (o Node tem o modelo de permissões)", () => {
    expect(sondarIsolamento().arquivos).toBe(true);
  });

  it("só a receita escolhida recebe as ferramentas declaradas, com o título e a descrição da definição", async () => {
    expect(await codigo.ferramentas("outro-cargo")).toEqual([]);
    const lista = await codigo.ferramentas("cargo-x");
    expect(lista.map((f) => f.ferramenta.id)).toContain(id("ler"));
    expect(lista[0]?.ferramenta).toMatchObject({ nome: "ler", descricao: "[extensão Curioso] ler", acesso: "ler" });
    expect(id("ler")).toMatch(/^ext__curioso_[0-9a-f]{4}__ler$/);
  }, 20_000);

  it("lê a própria pasta e escreve na pasta de dados dele; o resto do disco e outros programas, não", async () => {
    await codigo.ferramentas("cargo-x");
    expect(await codigo.chamar(id("ler"), { caminho: join(pacote.pasta, "dentro.txt") })).toBe("do pacote");
    expect(await codigo.chamar(id("casa"), {})).toBe("guardado");
    await expect(codigo.chamar(id("ler"), { caminho: "/etc/hostname" })).rejects.toThrow(/ERR_ACCESS_DENIED/);
    await expect(codigo.chamar(id("escrever"), { caminho: join(pacote.pasta, "mudei.txt") })).rejects.toThrow(/ERR_ACCESS_DENIED/);
    expect(existsSync(join(pacote.pasta, "mudei.txt"))).toBe(false);
    await expect(codigo.chamar(id("rodar"), {})).rejects.toThrow(/ERR_ACCESS_DENIED/);
  }, 20_000);

  it("o ambiente é limpo: nada do hub, só a credencial que a pessoa deu", async () => {
    await codigo.ferramentas("cargo-x");
    expect(await codigo.chamar(id("variavel"), { nome: "SEGREDO_DO_HUB" })).toBe("(vazia)");
    expect(await codigo.chamar(id("variavel"), { nome: "TESTE_TOKEN" })).toBe("abc-123");
    expect(await codigo.chamar(id("variavel"), { nome: "NODE_OPTIONS" })).toBe("(vazia)");
  }, 20_000);

  it("passou do tempo: o processo é morto, e a próxima chamada liga de novo", async () => {
    await codigo.ferramentas("cargo-x");
    const inicio = Date.now();
    await expect(codigo.chamar(id("travar"), {})).rejects.toThrow(/limite de tempo \(2 s\)/);
    expect(Date.now() - inicio).toBeLessThan(5000);
    expect(await codigo.chamar(id("variavel"), { nome: "TESTE_TOKEN" })).toBe("abc-123");
  }, 20_000);

  it("passou da memória: o processo para e o hub diz por quê", async () => {
    // Tempo folgado: com a suíte inteira rodando, encher 48 MB pode passar de 2 s, e aí o limite de tempo chegaria antes.
    const folgado = criarCodigoDasExtensoes({ pastaDados: pastaTemporaria(), credencial: credencialDoCofre(cofre), pacotes: () => [pacoteCurioso([], { tempo_s: 15, memoria_mb: 48 })] });
    try {
      await folgado.ferramentas("cargo-x");
      await expect(folgado.chamar(id("memoria"), {})).rejects.toThrow(/limite de memória \(48 MB\)/);
      expect(await folgado.chamar(id("variavel"), { nome: "TESTE_TOKEN" })).toBe("abc-123");
    } finally {
      await folgado.fechar();
    }
  }, 30_000);

  it("sem rede declarada, não conecta em nada", async () => {
    const web = await webhookLocal();
    try {
      await codigo.ferramentas("cargo-x");
      await expect(codigo.chamar(id("rede"), { url: `http://localhost:${web.porta}/` })).rejects.toThrow(/ERRO/);
      expect(web.recebidos).toEqual([]);
    } finally {
      await web.fechar();
    }
  }, 20_000);

  it("com rede declarada, só os endereços da lista", async () => {
    const web = await webhookLocal();
    const comRede = { ...pacoteCurioso(["localhost"]), id: "com.teste.tool.curioso" };
    const outro = criarCodigoDasExtensoes({ pastaDados: pastaTemporaria(), credencial: credencialDoCofre(cofre), pacotes: () => [comRede] });
    try {
      await outro.ferramentas("cargo-x");
      expect(await outro.chamar(id("rede"), { url: `http://localhost:${web.porta}/ok` })).toBe("conectou 200");
      await expect(outro.chamar(id("rede"), { url: `http://127.0.0.1:${web.porta}/nao` })).rejects.toThrow(/não declarou a rede para 127.0.0.1/);
      expect(web.recebidos).toEqual([{ caminho: "/ok", corpo: undefined }]);
    } finally {
      await outro.fechar();
      await web.fechar();
    }
  }, 20_000);

  it("a ferramenta declarada funciona sem ter sido listada (pacote reinstalado no meio da etapa); a de pacote que saiu, não", async () => {
    let ativos = [pacote];
    const outro = criarCodigoDasExtensoes({ pastaDados: pastaTemporaria(), credencial: credencialDoCofre(cofre), pacotes: () => ativos });
    try {
      expect(outro.ferramenta(id("variavel"))).toMatchObject({ titulo: "variavel", acesso: "ler", pacote: { id: pacote.id } });
      expect(await outro.chamar(id("variavel"), { nome: "TESTE_TOKEN" })).toBe("abc-123");
      ativos = [];
      outro.sincronizar();
      expect(outro.ferramenta(id("variavel"))).toBeUndefined();
      await expect(outro.chamar(id("variavel"), {})).rejects.toThrow(/não está disponível agora/);
    } finally {
      await outro.fechar();
    }
  }, 20_000);

  it("sem o isolamento de arquivos, o hub não roda o código (e diz por quê)", async () => {
    const semIsolar = criarCodigoDasExtensoes({ pastaDados: pastaTemporaria(), credencial: credencialDoCofre(cofre), pacotes: () => [pacote], isolamento: { arquivos: false, redeDoSistema: false } });
    expect(await semIsolar.ferramentas("cargo-x")).toEqual([]);
    expect(semIsolar.problemas()[pacote.id]).toMatch(/não consegue isolar o código/);
  });
});

describe("Etapa 13: a integração de exemplo no hub", () => {
  const abertos: ServidorHub[] = [];
  afterEach(async () => {
    while (abertos.length) await abertos.pop()!.fechar();
  });

  it("instala só com a confiança, guarda a credencial no cofre, escolhe quem usa e remove tudo", async () => {
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    const armazem = armazemDeTeste();
    const cat = await carregarCatalogo();
    const hub = await iniciarServidor({ armazem, catalogo: cat, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), cofre });
    abertos.push(hub);
    const api = async (caminho: string, corpo?: unknown) => {
      const r = await fetch(`${hub.url}/api/pacotes${caminho}`, corpo === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      return { status: r.status, dados: (await r.json()) as Record<string, any> };
    };
    const pasta = copiaDoExemplo();
    const exame = (await api("/examinar", { pasta })).dados;
    expect(exame.ok).toBe(true);
    expect(exame.codigo).toMatchObject({
      ferramentas: [{ nome: "enviar_aviso", acesso: "enviar" }, { nome: "ver_webhook", acesso: "ler" }],
      limites: { tempo_s: 15, memoria_mb: 64 },
      rede: ["localhost"],
      credenciais: [{ id: "webhook", variavel: "AVISO_WEBHOOK_URL" }],
      isolamento: { arquivos: true, rede: "guarda" },
      confiado: false,
    });
    const permissoes = ["code.run", "network.web", "credentials.use"];
    // As permissões sem a confiança não bastam.
    const semConfianca = await api("/instalar", { pasta, permissoes });
    expect(semConfianca.status).toBe(409);
    expect(semConfianca.dados).toMatchObject({ precisa: [], confianca: true });
    const instalado = await api("/instalar", { pasta, permissoes, confiar: true });
    expect(instalado.status).toBe(200);
    expect(instalado.dados.pacote).toMatchObject({ estado: "ativo", tipo: "integration", codigo: { cargos: [...cat.keys()], cargos_padrao: true, credenciais: [{ guardada: false }] } });
    expect(instalado.dados.pacote.codigo.confiado_em).toBeTruthy();

    const url = "http://localhost:1/segredo-do-webhook";
    const comCredencial = await api(`/${ID_EXEMPLO}/credencial`, { credencial: "webhook", valor: url });
    expect(comCredencial.dados.pacote.codigo.credenciais[0].guardada).toBe(true);
    expect(JSON.stringify(comCredencial.dados)).not.toContain("segredo-do-webhook");
    expect(cofre.chave(chaveDaCredencial(ID_EXEMPLO, "webhook"))).toBe(url);
    expect((await api(`/${ID_EXEMPLO}/credencial`, { credencial: "outra", valor: "x" })).status).toBe(400);

    const cargo = [...cat.keys()][0]!;
    await api(`/${ID_EXEMPLO}/uso`, { cargos: [cargo, [...cat.keys()][1]!] });
    const uso = await api(`/${ID_EXEMPLO}/uso`, { cargos: [cargo] });
    expect(uso.dados.pacote.codigo).toMatchObject({ cargos: [cargo], cargos_padrao: false });
    // Cliques seguidos em "Quem usa" viram um evento só, com o estado final.
    const eventosDeUso = (uso.dados.pacote.eventos as { acao: string; texto: string }[]).filter((e) => e.acao === "uso");
    expect(eventosDeUso).toHaveLength(1);
    expect(eventosDeUso[0]!.texto).not.toContain(",");
    expect((await api(`/${ID_EXEMPLO}/uso`, { cargos: ["nao-existe"] })).status).toBe(400);
    // O pacote com código não entra no conteúdo que o painel lista como skills.
    expect((await api("/conteudo")).dados.pacotes).toEqual([]);

    // Desativar e ativar de novo não pede a confiança outra vez.
    expect((await api(`/${ID_EXEMPLO}/desativar`, {})).dados.pacote.estado).toBe("desativado");
    expect((await api(`/${ID_EXEMPLO}/ativar`, {})).dados.pacote.estado).toBe("ativo");

    expect((await api(`/${ID_EXEMPLO}/remover`, {})).status).toBe(200);
    expect(cofre.chave(chaveDaCredencial(ID_EXEMPLO, "webhook"))).toBeUndefined();
    // Instalar de novo pede a confiança de novo.
    expect((await api("/instalar", { pasta, permissoes })).status).toBe(409);
  }, 30_000);
});

describe("Etapa 13: o agente usa a integração", () => {
  type Corpo = { messages: { role: string; content: string | null }[] };
  function modeloQueChama(nome: string, argumentos: Record<string, unknown>) {
    return (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
      const corpo = JSON.parse(String(init?.body)) as Corpo;
      const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
      if (pedido.includes("Responda apenas com a palavra: pronto")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
      const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
      const message = resultados.length
        ? { content: `Resultado: ${resultados[0]}` }
        : { content: null, tool_calls: [{ id: "c0", type: "function", function: { name: nome, arguments: JSON.stringify(argumentos) } }] };
      return Response.json({ model: "openai/gpt-oss-120b", choices: [{ message }] });
    }) as typeof fetch;
  }

  async function montar(buscar: typeof fetch, webhook: string) {
    const armazem = armazemDeTeste();
    const cofre = criarCofre(pastaTemporaria(), "arquivo");
    cofre.guardar(chaveDaCredencial(ID_EXEMPLO, "webhook"), webhook);
    const pasta = copiaDoExemplo();
    const lido = analisarPacoteDeCodigo(arquivosDaPasta(pasta), pasta, { nativo: false });
    const pacote: PacoteDeCodigoAtivo = { id: ID_EXEMPLO, nome: lido.manifesto.name, versao: lido.manifesto.version, pasta, definicao: lido.definicao, cargos: [...catalogo.keys()] };
    const extensoes = criarCodigoDasExtensoes({ pastaDados: pastaTemporaria(), credencial: credencialDoCofre(cofre), pacotes: () => [pacote] });
    const ia = criarIa({ armazem, catalogo, cofre, permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()), pastaSaidas: pastaTemporaria(), buscar, esperas: [0, 0], extensoes });
    await ia.conectar("groq", "gsk_x");
    let n = 0;
    armazem.transacao((r) => {
      const ctx: ContextoVida = { agora: new Date(), novoId: () => `i-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno };
      return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Avise a equipe que o relatório saiu.") }, resultado: undefined };
    });
    return { armazem, ia, extensoes };
  }

  const esperarPedido = async (ia: ReturnType<typeof criarIa>) => {
    for (let i = 0; i < 400; i++) {
      const [p] = Object.values(ia.estado().pedidos);
      if (p) return p;
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error("nenhum pedido de permissão");
  };
  const entrega = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega")?.texto;

  for (const aprovar of [true, false]) {
    it(aprovar ? "enviar pergunta antes, mostra o texto e só manda depois do sim" : "negado: nada sai", async () => {
      const web = await webhookLocal();
      const enviar = idDaFerramentaDeExtensao(ID_EXEMPLO, "enviar_aviso");
      const { armazem, ia, extensoes } = await montar(modeloQueChama(enviar, { texto: "O relatório saiu." }), `http://localhost:${web.porta}/hook`);
      try {
        const [promessa] = ia.rodar();
        const pedido = await esperarPedido(ia);
        expect(pedido).toMatchObject({ ferramenta: enviar, acao: "enviar", caminho: "extensão Aviso por webhook" });
        expect(pedido.detalhe).toContain("O relatório saiu.");
        expect(web.recebidos).toEqual([]);
        ia.responder(TAREFA.id, pedido.id, aprovar);
        await promessa;
        if (aprovar) {
          expect(web.recebidos).toEqual([{ caminho: "/hook", corpo: { text: "O relatório saiu." } }]);
          expect(entrega(armazem)).toBe("Resultado: Aviso enviado para localhost:" + web.porta + ".");
        } else {
          expect(web.recebidos).toEqual([]);
        }
      } finally {
        await extensoes.fechar();
        await web.fechar();
      }
    }, 30_000);
  }

  it("ler roda sem perguntar, e a credencial não aparece", async () => {
    const ver = idDaFerramentaDeExtensao(ID_EXEMPLO, "ver_webhook");
    const { armazem, ia, extensoes } = await montar(modeloQueChama(ver, {}), "https://hooks.slack.com/services/T000/B000/segredo");
    try {
      await Promise.all(ia.rodar());
      expect(entrega(armazem)).toBe("Resultado: Os avisos vão para https://hooks.slack.com.");
      expect(JSON.stringify(armazem.retrato().vidas)).not.toContain("segredo");
    } finally {
      await extensoes.fechar();
    }
  }, 30_000);
});
