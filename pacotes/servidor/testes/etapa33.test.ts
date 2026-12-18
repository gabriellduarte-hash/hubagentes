/**
 * Etapa 33, a rede de segurança: a cópia das pastas antes de cada parte (com o "Desfazer") e os
 * envios que não saem duas vezes.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, decidirAprovacao, entregarEtapa, receberEntrada, registrarNaTarefa, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { criarCopias } from "../src/copias";
import {
  chaveDoEnvio,
  consultarEnvio,
  type DadosDoEnvio,
  type Envio,
  enviarComCuidado,
  enviarUmaVez,
  ErroDeEnvioIncerto,
  type RegistroDeEnvios,
  smtpIncerto,
} from "../src/envios";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarIa } from "../src/ia";
import { mudarConfig } from "../src/integracoes";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, planta, TAREFA } from "./apoio";

const git = (pasta: string, ...args: string[]) => execFileSync("git", args, { cwd: pasta, encoding: "utf8", env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1" } });

/** O arquivo e o tipo de cada mudança (sem as linhas da Etapa 45). */
const soArquivos = (lista: readonly { arquivo: string; tipo: string }[]) => lista.map(({ arquivo, tipo }) => ({ arquivo, tipo }));

describe("a cópia das pastas (sem Git, D101)", () => {
  /** Quantos objetos a pasta de dados guarda. */
  const objetos = (dados: string) => {
    const raiz = join(dados, "copias", "objetos");
    return existsSync(raiz) ? readdirSync(raiz).flatMap((g) => readdirSync(join(raiz, g))).length : 0;
  };

  it("fotografa, compara e desfaz: os bytes voltam exatos, o criado sai, o apagado volta", async () => {
    const pasta = pastaTemporaria();
    const copias = criarCopias({ dados: pastaTemporaria() });
    const binario = Buffer.from([0, 1, 2, 255, 13, 10, 0]);
    writeFileSync(join(pasta, "relatorio.md"), "linha 1\r\nlinha 2\r\n");
    writeFileSync(join(pasta, "imagem.bin"), binario);
    writeFileSync(join(pasta, "velho.txt"), "vai sumir");
    const antes = await copias.fotografar(pasta, "antes");

    writeFileSync(join(pasta, "relatorio.md"), "tudo novo\n");
    mkdirSync(join(pasta, "saida", "fundo"), { recursive: true });
    writeFileSync(join(pasta, "saida", "fundo", "novo.csv"), "a;b");
    writeFileSync(join(pasta, "imagem.bin"), Buffer.from("estragou"));
    unlinkSync(join(pasta, "velho.txt"));
    const copia = await copias.comparar(antes, "depois");

    expect(copia.total).toBe(4);
    expect(copia.mudancas).toEqual(
      expect.arrayContaining([
        // Etapa 45: as linhas que entraram e saíram (o binário fica sem a conta).
        { arquivo: "relatorio.md", tipo: "mudou", mais: 1, menos: 2 },
        { arquivo: "imagem.bin", tipo: "mudou" },
        { arquivo: "velho.txt", tipo: "apagado", mais: 0, menos: 1 },
        { arquivo: "saida/fundo/novo.csv", tipo: "criado", mais: 1, menos: 0 },
      ]),
    );

    const r = await copias.desfazer(copia);
    expect(r.desfeitos).toHaveLength(4);
    expect(r.mantidos).toEqual([]);
    expect(readFileSync(join(pasta, "relatorio.md"), "utf8")).toBe("linha 1\r\nlinha 2\r\n");
    expect(readFileSync(join(pasta, "imagem.bin")).equals(binario)).toBe(true);
    expect(readFileSync(join(pasta, "velho.txt"), "utf8")).toBe("vai sumir");
    expect(existsSync(join(pasta, "saida"))).toBe(false); // as pastas que ficaram vazias saem
  });

  it("o que mudou depois da parte fica como está (mesmo tamanho, logo depois da foto)", async () => {
    const pasta = pastaTemporaria();
    const copias = criarCopias({ dados: pastaTemporaria() });
    writeFileSync(join(pasta, "a.txt"), "original a");
    writeFileSync(join(pasta, "b.txt"), "original b");
    const antes = await copias.fotografar(pasta, "antes");
    writeFileSync(join(pasta, "a.txt"), "a da parte");
    writeFileSync(join(pasta, "b.txt"), "b da parte");
    const copia = await copias.comparar(antes, "depois");
    writeFileSync(join(pasta, "b.txt"), "b que a pessoa editou depois");

    const r = await copias.desfazer(copia);
    expect(r.desfeitos).toEqual([{ arquivo: "a.txt", tipo: "mudou" }]);
    expect(r.mantidos).toEqual([{ arquivo: "b.txt", motivo: "mudou depois da parte" }]);
    expect(readFileSync(join(pasta, "a.txt"), "utf8")).toBe("original a");
    expect(readFileSync(join(pasta, "b.txt"), "utf8")).toBe("b que a pessoa editou depois");
  });

  it("fora da cópia: o ignorado, node_modules e os grandes; o Git da pessoa nem percebe; o repositório de dentro entra", async () => {
    const pasta = pastaTemporaria();
    git(pasta, "init", "--quiet");
    writeFileSync(join(pasta, ".gitignore"), "segredo.env\n");
    writeFileSync(join(pasta, "segredo.env"), "X=1");
    mkdirSync(join(pasta, "node_modules", "pacote"), { recursive: true });
    writeFileSync(join(pasta, "node_modules", "pacote", "index.js"), "x");
    writeFileSync(join(pasta, "grande.bin"), Buffer.alloc(64));
    mkdirSync(join(pasta, "outro"));
    git(join(pasta, "outro"), "init", "--quiet");
    writeFileSync(join(pasta, "outro", "x.txt"), "x");
    writeFileSync(join(pasta, "texto.md"), "oi");
    const statusAntes = git(pasta, "status", "--porcelain");
    const copias = criarCopias({ dados: pastaTemporaria(), limiteTamanho: 32 });

    const antes = await copias.fotografar(pasta, "antes");
    expect(antes.fora).toBe(1); // grande.bin
    writeFileSync(join(pasta, "segredo.env"), "X=2");
    writeFileSync(join(pasta, "node_modules", "pacote", "index.js"), "y");
    writeFileSync(join(pasta, "texto.md"), "tchau");
    writeFileSync(join(pasta, "outro", "x.txt"), "mudou");
    const copia = await copias.comparar(antes, "depois");
    expect(soArquivos(copia.mudancas)).toEqual([
      { arquivo: "outro/x.txt", tipo: "mudou" },
      { arquivo: "texto.md", tipo: "mudou" },
    ]);

    // O repositório da pessoa continua igual: sem commits, sem nada no índice, sem pasta nova.
    expect(git(pasta, "status", "--porcelain")).toBe(statusAntes);
    expect(() => git(pasta, "rev-parse", "--verify", "-q", "HEAD")).toThrow();
  });

  it("os .gitignore de dentro valem para a subpasta e podem trazer de volta", async () => {
    const pasta = pastaTemporaria();
    writeFileSync(join(pasta, ".gitignore"), "*.log\nbuild/\n");
    mkdirSync(join(pasta, "sub", "build"), { recursive: true });
    writeFileSync(join(pasta, "sub", ".gitignore"), "!fica.log\n");
    writeFileSync(join(pasta, "a.log"), "1");
    writeFileSync(join(pasta, "sub", "fica.log"), "1");
    writeFileSync(join(pasta, "sub", "sai.log"), "1");
    writeFileSync(join(pasta, "sub", "build", "x.js"), "1");
    const copias = criarCopias({ dados: pastaTemporaria() });
    const antes = await copias.fotografar(pasta, "antes");
    for (const f of ["a.log", "sub/fica.log", "sub/sai.log", "sub/build/x.js"]) writeFileSync(join(pasta, f), "2");
    const copia = await copias.comparar(antes, "depois");
    expect(soArquivos(copia.mudancas)).toEqual([{ arquivo: "sub/fica.log", tipo: "mudou" }]);
  });

  it("não precisa do Git: funciona sem nenhum programa no PATH", async () => {
    const pasta = pastaTemporaria();
    writeFileSync(join(pasta, "a.txt"), "1");
    const copias = criarCopias({ dados: pastaTemporaria() });
    const path = process.env.PATH;
    process.env.PATH = "";
    try {
      const antes = await copias.fotografar(pasta, "antes");
      writeFileSync(join(pasta, "a.txt"), "2");
      const copia = await copias.comparar(antes, "depois");
      expect((await copias.desfazer(copia)).desfeitos).toEqual([{ arquivo: "a.txt", tipo: "mudou" }]);
    } finally {
      process.env.PATH = path;
    }
    expect(readFileSync(join(pasta, "a.txt"), "utf8")).toBe("1");
  });

  it("como o Git: a foto sem mudança é a mesma árvore e não guarda nada; uma mudança funda guarda só o caminho até ela", async () => {
    const pasta = pastaTemporaria();
    const dados = pastaTemporaria();
    for (let i = 0; i < 5; i++) {
      mkdirSync(join(pasta, `p${i}`, "fundo"), { recursive: true });
      for (let j = 0; j < 4; j++) writeFileSync(join(pasta, `p${i}`, "fundo", `${j}.txt`), `conteúdo ${i}-${j}`);
    }
    writeFileSync(join(pasta, "repetido-1.txt"), "igual");
    writeFileSync(join(pasta, "repetido-2.txt"), "igual");
    const copias = criarCopias({ dados });
    const primeira = await copias.fotografar(pasta, "1");
    // 20 arquivos + 1 conteúdo repetido (uma vez só) + 5 pastas fundo + 5 pastas p + a de cima
    expect(objetos(dados)).toBe(21 + 5 + 5 + 1);
    const igual = await copias.comparar(primeira, "2");
    expect(igual.total).toBe(0);
    expect(igual.depois.split("-")[1]).toBe(primeira.id.split("-")[1]);
    expect(objetos(dados)).toBe(32);

    writeFileSync(join(pasta, "p3", "fundo", "2.txt"), "mudou");
    const mudou = await copias.comparar(primeira, "3");
    expect(soArquivos(mudou.mudancas)).toEqual([{ arquivo: "p3/fundo/2.txt", tipo: "mudou" }]);
    expect(objetos(dados)).toBe(32 + 4); // o arquivo, fundo, p3 e a de cima
  });

  it("arquivo que virou pasta e pasta que virou arquivo: o Desfazer volta os dois", async () => {
    const pasta = pastaTemporaria();
    writeFileSync(join(pasta, "era-arquivo"), "arquivo");
    mkdirSync(join(pasta, "era-pasta"));
    writeFileSync(join(pasta, "era-pasta", "dentro.txt"), "dentro");
    const copias = criarCopias({ dados: pastaTemporaria() });
    const antes = await copias.fotografar(pasta, "antes");
    unlinkSync(join(pasta, "era-arquivo"));
    mkdirSync(join(pasta, "era-arquivo"));
    writeFileSync(join(pasta, "era-arquivo", "novo.txt"), "novo");
    rmSync(join(pasta, "era-pasta"), { recursive: true });
    writeFileSync(join(pasta, "era-pasta"), "agora é arquivo");
    const copia = await copias.comparar(antes, "depois");
    expect(copia.total).toBe(4);

    const r = await copias.desfazer(copia);
    expect(r.mantidos).toEqual([]);
    expect(readFileSync(join(pasta, "era-arquivo"), "utf8")).toBe("arquivo");
    expect(readFileSync(join(pasta, "era-pasta", "dentro.txt"), "utf8")).toBe("dentro");
  });

  it.skipIf(process.platform === "win32")("o Desfazer não escreve fora: a subpasta que virou atalho fica como está; o executável volta executável", async () => {
    const pasta = pastaTemporaria();
    const outra = pastaTemporaria();
    mkdirSync(join(pasta, "sub"));
    writeFileSync(join(pasta, "sub", "a.txt"), "antes");
    writeFileSync(join(pasta, "rodar.sh"), "echo oi\n", { mode: 0o755 });
    const copias = criarCopias({ dados: pastaTemporaria() });
    const antes = await copias.fotografar(pasta, "antes");
    writeFileSync(join(pasta, "sub", "a.txt"), "da parte");
    unlinkSync(join(pasta, "rodar.sh"));
    const copia = await copias.comparar(antes, "depois");
    // Depois da parte, "sub" vira um atalho para outra pasta, com o mesmo arquivo que a parte deixou.
    writeFileSync(join(outra, "a.txt"), "da parte");
    rmSync(join(pasta, "sub"), { recursive: true });
    symlinkSync(outra, join(pasta, "sub"));

    const r = await copias.desfazer(copia);
    expect(r.mantidos).toEqual([{ arquivo: "sub/a.txt", motivo: "a pasta dele virou um atalho para fora da pasta autorizada" }]);
    expect(readFileSync(join(outra, "a.txt"), "utf8")).toBe("da parte");
    expect(statSync(join(pasta, "rodar.sh")).mode & 0o111).not.toBe(0);
  });

  it("guarda as últimas fotos e limpa o que nenhuma usa; a cópia apagada e a do Git antigo avisam", async () => {
    const pasta = pastaTemporaria();
    const dados = pastaTemporaria();
    const copias = criarCopias({ dados, fotosGuardadas: 2, folgaDaLimpeza: 0 });
    const fotos = [];
    for (const v of ["v1", "v2", "v3"]) {
      writeFileSync(join(pasta, "a.txt"), `conteúdo ${v}`);
      fotos.push(await copias.fotografar(pasta, v));
    }
    const lugar = readdirSync(join(dados, "copias", "pastas"));
    expect(readdirSync(join(dados, "copias", "pastas", lugar[0]!, "fotos"))).toHaveLength(2);
    const hash = createHash("sha256").update("conteúdo v1").digest("hex");
    expect(existsSync(join(dados, "copias", "objetos", hash.slice(0, 2), hash.slice(2)))).toBe(false);

    await expect(copias.desfazer({ pasta, antes: fotos[0]!.id, depois: fotos[1]!.id })).rejects.toThrow("a cópia já não existe");
    await expect(copias.desfazer({ pasta, antes: "a".repeat(40), depois: "b".repeat(40) })).rejects.toThrow("versão de teste anterior");
    // As duas últimas seguem valendo.
    const r = await copias.desfazer({ pasta, antes: fotos[1]!.id, depois: fotos[2]!.id });
    expect(r.desfeitos).toEqual([{ arquivo: "a.txt", tipo: "mudou" }]);
    expect(readFileSync(join(pasta, "a.txt"), "utf8")).toBe("conteúdo v2");
  });

  it("pasta grande demais: sem cópia, com o motivo", async () => {
    const pasta = pastaTemporaria();
    for (let i = 0; i < 5; i++) writeFileSync(join(pasta, `${i}.txt`), String(i));
    const copias = criarCopias({ dados: pastaTemporaria(), limiteArquivos: 3 });
    await expect(copias.fotografar(pasta, "antes")).rejects.toThrow(/arquivos demais para a cópia/);
  });
});

/** O registro dos envios em memória (no hub, é o banco). */
function registroEmMemoria(): RegistroDeEnvios & { mapa: Map<string, Envio> } {
  const mapa = new Map<string, Envio>();
  return { mapa, lerEnvio: (c) => mapa.get(c), gravarEnvio: (e) => void mapa.set(e.chave, e) };
}

const DADOS: DadosDoEnvio = { execucao_id: "ex-1", tipo: "email", destinos: ["Ana@Empresa.com", "bia@empresa.com"], assunto: "Relatório  da semana", resumo: "relatório" };

describe("os envios sem repetição", () => {
  it("a chave não liga para a ordem, maiúsculas e espaços; outra execução é outra chave", () => {
    expect(chaveDoEnvio({ ...DADOS, destinos: ["bia@empresa.com", "ana@empresa.com"], assunto: " relatório da semana" })).toBe(chaveDoEnvio(DADOS));
    expect(chaveDoEnvio({ ...DADOS, execucao_id: "ex-2" })).not.toBe(chaveDoEnvio(DADOS));
    expect(chaveDoEnvio({ ...DADOS, assunto: "Outro" })).not.toBe(chaveDoEnvio(DADOS));
  });

  it("o mesmo envio na mesma execução sai uma vez só", async () => {
    const registro = registroEmMemoria();
    let vezes = 0;
    const enviar = async () => ++vezes;
    expect((await enviarUmaVez(registro, DADOS, enviar)).situacao).toBe("enviado");
    expect((await enviarUmaVez(registro, DADOS, enviar)).situacao).toBe("ja_enviado");
    expect((await enviarUmaVez(registro, { ...DADOS, execucao_id: "ex-2" }, enviar)).situacao).toBe("enviado");
    expect(vezes).toBe(2);
  });

  it("falhou antes de sair: pode tentar de novo", async () => {
    const registro = registroEmMemoria();
    await expect(enviarUmaVez(registro, DADOS, async () => Promise.reject(new Error("senha errada")))).rejects.toThrow("senha errada");
    expect(registro.mapa.get(chaveDoEnvio(DADOS))?.estado).toBe("falhou");
    expect((await enviarUmaVez(registro, DADOS, async () => "ok")).situacao).toBe("enviado");
  });

  it("na dúvida, a pessoa decide: 'já saiu' não envia; 'enviar de novo' envia uma vez", async () => {
    const registro = registroEmMemoria();
    await expect(enviarUmaVez(registro, DADOS, async () => Promise.reject(new ErroDeEnvioIncerto("caiu no meio")))).rejects.toThrow("caiu no meio");
    expect(consultarEnvio(registro, DADOS)?.situacao).toBe("incerto");

    let vezes = 0;
    let aprovacoes = 0;
    const perguntas = (deNovo: boolean) => ({ aprovar: async () => (aprovacoes++, true), naDuvida: async () => deNovo });
    const jaSaiu = await enviarComCuidado(registro, DADOS, async () => ++vezes, perguntas(false));
    expect(jaSaiu.situacao).toBe("ja_saiu");
    expect(vezes).toBe(0);
    expect((await enviarComCuidado(registro, DADOS, async () => ++vezes, perguntas(true))).situacao).toBe("ja_enviado");

    const outro = { ...DADOS, execucao_id: "ex-3" };
    await expect(enviarUmaVez(registro, outro, async () => Promise.reject(new ErroDeEnvioIncerto("caiu")))).rejects.toThrow();
    expect((await enviarComCuidado(registro, outro, async () => ++vezes, perguntas(true))).situacao).toBe("enviado");
    expect(vezes).toBe(1);
    expect(aprovacoes).toBe(0); // a pergunta da dúvida já mostra a mensagem: não pergunta duas vezes
  });

  it("o hub fechou no meio do envio (outro processo marcou 'enviando'): vira dúvida", async () => {
    const registro = registroEmMemoria();
    const agora = new Date().toISOString();
    registro.gravarEnvio({ chave: chaveDoEnvio(DADOS), tipo: "email", destino: "", resumo: "", estado: "enviando", processo: "outro", criado_em: agora, atualizado_em: agora });
    expect(consultarEnvio(registro, DADOS)).toMatchObject({ situacao: "incerto", envio: { detalhe: "o hub fechou no meio do envio" } });
  });

  it("o SMTP: só a queda depois do envelope é dúvida", () => {
    expect(smtpIncerto({ code: "EAUTH", message: "Invalid login" })).toBe(false);
    expect(smtpIncerto({ code: "EENVELOPE", command: "RCPT TO" })).toBe(false);
    expect(smtpIncerto({ code: "ETIMEDOUT", command: "CONN" })).toBe(false);
    expect(smtpIncerto({ code: "ETIMEDOUT", message: "Timeout" })).toBe(true);
    expect(smtpIncerto({ code: "ESOCKET", command: "DATA", message: "socket hang up" })).toBe(true);
    expect(smtpIncerto({ responseCode: 550, command: "DATA" })).toBe(false);
  });

  it("o banco guarda os envios (o hub reiniciado continua sabendo)", async () => {
    const armazem = armazemDeTeste();
    await enviarUmaVez(armazem, DADOS, async () => "ok");
    expect(consultarEnvio(armazem, DADOS)?.situacao).toBe("ja_enviado");
    expect(armazem.lerEnvio(chaveDoEnvio(DADOS))).toMatchObject({ estado: "enviado", execucao_id: "ex-1", destino: "Ana@Empresa.com, bia@empresa.com" });
  });
});

// ───────────── com a IA: o enviar_email ─────────────

type Corpo = { messages: { role: string; content: string | null }[] };
const PEDIDO = "Mande o resumo por e-mail para destino@empresa.com.br";

/** Um modelo que chama as ferramentas do roteiro, uma por vez, e depois entrega. */
function modelo(chamadas: { nome: string; argumentos: Record<string, unknown> }[], entrega: string) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }] });
    const corpo = JSON.parse(String(init?.body)) as Corpo;
    const pedido = String(corpo.messages.find((m) => m.role === "user")?.content ?? "");
    if (pedido.includes("Responda apenas com a palavra: pronto")) return Response.json({ model: "m", choices: [{ message: { content: "pronto" } }] });
    const feitas = corpo.messages.filter((m) => m.role === "tool").length;
    const proxima = chamadas[feitas];
    const message = proxima
      ? { content: null, tool_calls: [{ id: `c${feitas}`, type: "function", function: { name: proxima.nome, arguments: JSON.stringify(proxima.argumentos) } }] }
      : { content: entrega };
    return Response.json({ model: "m", choices: [{ message }] });
  }) as typeof fetch;
}

const EMAIL = { nome: "enviar_email", argumentos: { para: "destino@empresa.com.br", assunto: "Resumo", corpo: "Olá!" } };

function montar(buscar: typeof fetch, sendMail: (m: Record<string, unknown>) => Promise<{ messageId?: string }>) {
  const armazem: Armazem = armazemDeTeste();
  const cofre = criarCofre(pastaTemporaria(), "arquivo");
  const ia = criarIa({
    armazem,
    catalogo,
    cofre,
    permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()),
    pastaSaidas: pastaTemporaria(),
    buscar,
    esperas: [0, 0],
    criarTransporte: () => ({ verify: async () => true, sendMail }),
  });
  let n = 0;
  armazem.transacao((r) => {
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `e-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno };
    return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, PEDIDO) }, resultado: undefined };
  });
  return { armazem, ia, cofre };
}

async function conectar(ia: ReturnType<typeof criarIa>, armazem: Armazem, cofre: ReturnType<typeof criarCofre>) {
  await ia.conectar("groq", "gsk_x");
  mudarConfig(armazem.pasta, { email: { host: "smtp.exemplo.com", porta: 465, seguro: true, usuario: "eu@exemplo.com" } });
  cofre.guardar("email", "senha-de-app");
}

async function proximoPedido(ia: ReturnType<typeof criarIa>, ja: Set<string>) {
  for (let i = 0; i < 300; i++) {
    const p = Object.values(ia.estado().pedidos).find((x) => !ja.has(x.id));
    if (p) {
      ja.add(p.id);
      return p;
    }
    await new Promise((r) => setTimeout(r, 10));
  }
  return undefined;
}

/** Os usos de ferramenta da primeira parte (as seguintes também tentam enviar, e o hub também segura). */
const usos = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos.filter((e) => e.tipo === "ferramenta" && e.no_id === "triagem").map((e) => e.texto);
const entrega = (armazem: Armazem) => armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "entrega");

describe("o enviar_email com a chave do envio", () => {
  it("a IA manda o mesmo e-mail duas vezes: sai uma, e a segunda nem pergunta", async () => {
    const enviados: unknown[] = [];
    const { armazem, ia, cofre } = montar(modelo([EMAIL, EMAIL], "Enviei."), async (m) => (enviados.push(m), { messageId: "x" }));
    try {
      await conectar(ia, armazem, cofre);
      const vistos = new Set<string>();
      const pedido = await proximoPedido(ia, vistos);
      expect(pedido).toMatchObject({ ferramenta: "enviar_email", caminho: "destino@empresa.com.br" });
      ia.responder(TAREFA.id, pedido!.id, true);
      for (let i = 0; i < 300 && !entrega(armazem); i++) await new Promise((r) => setTimeout(r, 10));
      expect(enviados).toHaveLength(1);
      expect(usos(armazem)).toEqual([expect.stringMatching(/^Enviou o e-mail "Resumo"/), expect.stringMatching(/^Não enviou de novo: o e-mail "Resumo" para destino@empresa.com.br já saiu às /)]);
      expect(entrega(armazem)?.dados?.aviso).toBeUndefined(); // "Enviei" é verdade
    } finally {
      ia.parar();
    }
  });

  it("a conexão caiu no meio: a IA tenta de novo e a pessoa decide ('Já saiu, não enviar')", async () => {
    let tentativas = 0;
    const sendMail = async () => {
      tentativas++;
      throw Object.assign(new Error("Connection closed unexpectedly"), { code: "ESOCKET", command: "DATA" });
    };
    const { armazem, ia, cofre } = montar(modelo([EMAIL, EMAIL], "Pronto."), sendMail);
    try {
      await conectar(ia, armazem, cofre);
      const vistos = new Set<string>();
      const primeiro = await proximoPedido(ia, vistos);
      ia.responder(TAREFA.id, primeiro!.id, true);
      const duvida = await proximoPedido(ia, vistos);
      expect(duvida).toMatchObject({ rotulos: { sim: "Enviar de novo", nao: "Já saiu, não enviar" }, sempre: null });
      expect(duvida?.motivo).toMatch(/não dá para saber se isto saiu da outra vez/);
      ia.responder(TAREFA.id, duvida!.id, false);
      for (let i = 0; i < 300 && !entrega(armazem); i++) await new Promise((r) => setTimeout(r, 10));
      expect(tentativas).toBe(1);
      expect(usos(armazem)).toEqual([
        expect.stringMatching(/^A conexão com o servidor de e-mail caiu no meio do envio: não dá para saber se o e-mail saiu/),
        'Não enviou de novo: o e-mail "Resumo" para destino@empresa.com.br já tinha saído (você conferiu)',
      ]);
    } finally {
      ia.parar();
    }
  });
});

describe("a parte que mexe em arquivos", () => {
  it("o que ela mudou vai para a conversa, com a cópia para o Desfazer", async () => {
    const casa = pastaTemporaria();
    const trabalho = join(casa, "Trabalho");
    mkdirSync(trabalho);
    writeFileSync(join(trabalho, "pedidos.csv"), "a;b");
    const permissoes = criarPermissoes(join(casa, ".hubagentes"), casa);
    permissoes.autorizar(trabalho, true);
    const armazem = armazemDeTeste();
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes,
      pastaSaidas: pastaTemporaria(),
      buscar: modelo([{ nome: "salvar_arquivo", argumentos: { caminho: "resumo.md", conteudo: "# Resumo" } }], "Salvei o resumo."),
      esperas: [0, 0],
    });
    let n = 0;
    armazem.transacao((r) => {
      const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: r.espaco.caderno };
      return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Resuma os pedidos.") }, resultado: undefined };
    });
    try {
      await ia.conectar("groq", "gsk_x");
      const nota = () => armazem.retrato().vidas[TAREFA.id]!.eventos.find((e) => e.tipo === "nota" && e.dados?.copia);
      for (let i = 0; i < 300 && !nota(); i++) await new Promise((r) => setTimeout(r, 10));
      expect(readFileSync(join(trabalho, "resumo.md"), "utf8")).toBe("# Resumo");
      expect(nota()?.texto).toMatch(/mudou 1 arquivo em .*Trabalho\. Dá para desfazer\.$/);
      expect(nota()).toMatchObject({ no_id: "triagem", dados: { copia: { total: 1, pastas: [{ pasta: trabalho, mudancas: [{ arquivo: "resumo.md", tipo: "criado" }] }] } } });
    } finally {
      ia.parar();
    }
  });
});

// ───────────── pelo servidor: "Enviar agora" e o "Desfazer" ─────────────

const abertos: ServidorHub[] = [];
afterEach(async () => {
  await Promise.all(abertos.splice(0).map((s) => s.fechar()));
});

describe("as rotas da Etapa 33", () => {
  it("'Enviar agora' duas vezes: a segunda responde que já saiu; 'Enviar de novo…' força", async () => {
    const armazem = armazemDeTeste();
    const enviados: Record<string, unknown>[] = [];
    const criarTransporte = () => ({ verify: async () => true, sendMail: async (m: Record<string, unknown>) => (enviados.push(m), { messageId: "x" }) });
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), cofre: criarCofre(pastaTemporaria(), "arquivo"), criarTransporte });
    abertos.push(hub);
    let n = 0;
    const ctx: ContextoVida = { agora: new Date(), novoId: () => `s-${++n}`, catalogo, tarefa: TAREFA, caderno: planta.caderno };
    let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Liste o resumo financeiro e envie para marcia@papelaria.com");
    vida = entregarEtapa(vida, ctx, "triagem");
    vida = entregarEtapa(vida, ctx, "Para: a@x.com\nAssunto: Pedido\n\nOlá!");
    vida = entregarEtapa(vida, ctx, "| Quem | Valor |\n|---|---|\n| Lápis | R$ 1.840,00 |");
    vida = decidirAprovacao(vida, ctx, "revisar", "aprovar");
    const post = (caminho: string, corpo: unknown) =>
      fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    await fetch(`${hub.url}/api/espaco`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mudancas: [{ secao: "vidas/emails", base: 0, valor: vida }] }),
    });
    await post("/api/email/conectar", { host: "smtp.gmail.com", porta: 465, seguro: true, usuario: "eu@gmail.com", senha: "abcd" });
    const concluida = armazem.retrato().vidas.emails!.eventos.find((e) => e.tipo === "concluida")!;
    const planilha = (concluida.dados!.saidas as { no_id: string; formato: string }[]).find((x) => x.formato === "planilha")!;
    const corpo = { tarefa: "emails", execucao_id: concluida.execucao_id, no_id: planilha.no_id, para: "marcia@papelaria.com" };

    expect((await post("/api/email/enviar-saida", corpo)).status).toBe(200);
    const segunda = await post("/api/email/enviar-saida", corpo);
    expect(segunda.status).toBe(409);
    expect(await segunda.json()).toMatchObject({ ja_enviado: true, erro: expect.stringMatching(/^Este e-mail já saiu para marcia@papelaria.com às /) });
    expect(enviados).toHaveLength(1);
    expect((await post("/api/email/enviar-saida", { ...corpo, forcar: true })).status).toBe(200);
    expect(enviados).toHaveLength(2);
  });

  it("'Desfazer' volta os arquivos da parte, uma vez só, e a conversa registra", async () => {
    const armazem = armazemDeTeste();
    const trabalho = pastaTemporaria();
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(trabalho, true, false);
    const copias = criarCopias({ dados: armazem.pasta });
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), permissoes, copias });
    abertos.push(hub);

    writeFileSync(join(trabalho, "planilha.csv"), "original");
    const antes = await copias.fotografar(trabalho, "antes");
    writeFileSync(join(trabalho, "planilha.csv"), "estragada");
    writeFileSync(join(trabalho, "lixo.txt"), "criado pela parte");
    const pasta = await copias.comparar(antes, "depois");
    armazem.transacao((r) => {
      const ctx: ContextoVida = { agora: new Date(), novoId: () => "nota-1", catalogo, tarefa: TAREFA, caderno: r.espaco.caderno };
      const v = registrarNaTarefa(vidaNova(), ctx, "nota", '"Triagem" mudou 2 arquivos.', { no_id: "triagem", dados: { copia: { id: "cp-1", total: 2, pastas: [pasta] } } });
      return { vidas: { [TAREFA.id]: v }, resultado: undefined };
    });
    const desfazer = () => fetch(`${hub.url}/api/copias/desfazer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tarefa: TAREFA.id, copia: "cp-1" }) });

    const r = await desfazer();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ desfeitos: 2, mantidos: [] });
    expect(readFileSync(join(trabalho, "planilha.csv"), "utf8")).toBe("original");
    expect(existsSync(join(trabalho, "lixo.txt"))).toBe(false);
    const nota = armazem.retrato().vidas[TAREFA.id]!.eventos.findLast((e) => e.tipo === "nota");
    expect(nota).toMatchObject({ texto: expect.stringMatching(/^Você desfez o que ".+" mudou: 2 arquivos voltaram como estavam\.$/), dados: { desfeita: "cp-1" } });
    expect((await desfazer()).status).toBe(409);
  });
});
