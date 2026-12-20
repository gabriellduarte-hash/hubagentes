/**
 * D115 (teste do beta.11 no Windows, com o Codex): a etapa que não terminou nunca aparece como
 * feita, "Permitir tudo nesta conversa", as aprovações do Codex pelas regras do hub, os arquivos
 * que abrem da conversa e o log. Tudo com IAs de mentira: nada sai do computador.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ErroMotor, type EventoDaSessao, execucoesDaSessao, lerArquivo, textoDoXlsx } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { comandoDeAbrir } from "../src/abrir";
import { type ContextoCaixa, executarFerramenta } from "../src/caixa";
import { criarCodex, erroDoTurno, type PedidoDoCodex } from "../src/codex";
import type { EntradaDoMotor } from "../src/motores";
import { criarPermissoes, lugarDe } from "../src/permissoes";
import { permissoesDaSessao } from "../src/sessoes";
import { type AmbienteDeTeste, ambienteDeTeste, ate, motorFalso, pastaTemporaria, type RoteiroFalso } from "./apoio";

const abertos: AmbienteDeTeste[] = [];
afterEach(() => {
  for (const a of abertos.splice(0)) {
    a.sessoes.fechar();
    a.banco.fechar();
  }
});
const montar = (...args: Parameters<typeof ambienteDeTeste>) => {
  const a = ambienteDeTeste(...args);
  abertos.push(a);
  return a;
};
const win = process.platform === "win32";

const PLANO = '<plano>{"titulo":"Relatório","resumo":"Faço o relatório.","quando":"","etapas":[{"titulo":"Fazer o relatório","descricao":"Faço e salvo na pasta."}]}</plano>';
/** Na conversa, o plano; na etapa, o roteiro do teste (com a vez dela). */
const comPlano = (naEtapa: (e: EntradaDoMotor, vez: number) => ReturnType<RoteiroFalso>, plano = PLANO): RoteiroFalso => {
  let vez = 0;
  return (e) => (e.pedido.includes("## A mensagem nova") ? plano : naEtapa(e, ++vez));
};

/** Manda o pedido, espera o plano e começa. */
async function comecar(a: AmbienteDeTeste, texto = "Faça o relatório de vendas", pasta?: string): Promise<string> {
  const s = a.sessoes.criar(pasta ? { pasta } : {});
  a.sessoes.falar(s.id, { texto });
  const plano = await ate(() => a.banco.eventos(s.id).find((e) => e.tipo === "plano"), Boolean);
  if (plano?.tipo !== "plano") throw new Error("sem plano");
  a.sessoes.comecar(s.id, plano.plano.id);
  return s.id;
}
const eventos = (a: AmbienteDeTeste, id: string) => a.banco.eventos(id);
const etapa = (a: AmbienteDeTeste, id: string) => execucoesDaSessao(eventos(a, id))[0]?.etapas[0];
const esperarEstado = (a: AmbienteDeTeste, id: string, estado: "feita" | "falhou") => ate(() => etapa(a, id), (e) => e?.estado === estado);
const pedidosDe = (a: AmbienteDeTeste, id: string) => eventos(a, id).flatMap((e) => (e.tipo === "pedido" ? [e] : []));
const abertosDe = (a: AmbienteDeTeste, id: string) => a.sessoes.estado()[id]?.pedidos ?? [];
const notas = (evs: readonly EventoDaSessao[]) => evs.flatMap((e) => (e.tipo === "nota" ? [e] : []));

describe("D115: a etapa que não terminou", () => {
  it("o hub pede mais uma tentativa sozinho, com a causa; se der, a etapa fica feita", async () => {
    const ia = motorFalso(
      "codex",
      comPlano((e, vez) => {
        e.aoEvento?.({ tipo: "sessao", id: "thr_1", retomada: !!e.retomar });
        if (vez > 1) return "Gerei relatorio.pdf.";
        writeFileSync(join(e.cwd!, "rascunho.md"), "# Rascunho\n");
        e.aoEvento?.({ tipo: "ferramenta_propria", ferramenta: "codex.comando", argumentos: { command: "pandoc rascunho.md -o relatorio.pdf" }, ok: false, resultado: "pandoc: comando não encontrado" });
        return "Escrevi o rascunho.\n<nao_concluida>O PDF não saiu: não há conversor.</nao_concluida>";
      }),
    );
    const a = montar({ codex: ia });
    const id = await comecar(a);
    const e = await esperarEstado(a, id, "feita");
    expect(e?.entrega).toBe("Gerei relatorio.pdf.");
    expect(ia.pedidos).toHaveLength(3);
    const segunda = ia.pedidos[2]!;
    // Continua a conversa dela, sabendo a causa e o erro do comando.
    expect(segunda.retomar).toBe("thr_1");
    expect(segunda.pedido).toContain("O PDF não saiu: não há conversor.");
    expect(segunda.pedido).toContain("pandoc: comando não encontrado");
    // O que a primeira tentativa mudou aparece, com o "Desfazer" dela.
    const nota = notas(eventos(a, id)).find((n) => n.mudancas);
    expect(nota?.texto).toContain("não terminou");
    expect(nota?.mudancas?.arquivos).toMatchObject([{ caminho: "rascunho.md", tipo: "criado" }]);
    await a.sessoes.desfazer(id, nota!.mudancas!.copia);
    expect(existsSync(join(a.sessoes.pastaDaConversa(id), "rascunho.md"))).toBe(false);
  });

  it("não deu de novo: a execução para e espera a pessoa, com o que faltou (nunca 'feita')", async () => {
    const ia = motorFalso(
      "codex",
      comPlano((e, vez) => {
        if (vez === 2) writeFileSync(join(e.cwd!, "dados.csv"), "a,b\n1,2\n");
        return vez > 2 ? "Pronto." : `Fiz os dados.\n<nao_concluida>Faltou o gráfico (${vez}).</nao_concluida>`;
      }),
    );
    const a = montar({ codex: ia });
    const id = await comecar(a);
    const e = await esperarEstado(a, id, "falhou");
    expect(e).toMatchObject({ falha: "Faltou o gráfico (2).", parcial: "Fiz os dados." });
    expect(eventos(a, id).some((x) => x.tipo === "fim" || x.tipo === "entrega")).toBe(false);
    const falha = eventos(a, id).find((x) => x.tipo === "falha");
    if (falha?.tipo !== "falha" || !falha.mudancas) throw new Error("sem as mudanças da falha");
    await a.sessoes.desfazer(id, falha.mudancas.copia);
    expect(existsSync(join(a.sessoes.pastaDaConversa(id), "dados.csv"))).toBe(false);
    // "Tentar de novo" leva a causa junto.
    a.sessoes.tentarDeNovo(id, "e1");
    await esperarEstado(a, id, "feita");
    expect(ia.pedidos.at(-1)!.pedido).toContain("Faltou o gráfico (2).");
  });

  it("sem conta de e-mail: avisa já no plano, não insiste e mostra onde conectar", async () => {
    const plano = '<plano>{"titulo":"Relatório","resumo":"Envio.","quando":"","etapas":[{"titulo":"Enviar o relatório por e-mail","descricao":"Envio o PDF."}]}</plano>';
    const ia = motorFalso("codex", comPlano(() => "O PDF está pronto.\n<nao_concluida>Falta conectar o e-mail em Ferramentas.</nao_concluida>", plano));
    const a = montar({ codex: ia });
    const id = await comecar(a, "Envie o relatório para ana@exemplo.com");
    const e = await esperarEstado(a, id, "falhou");
    expect(e?.ir).toBe("ferramentas");
    expect(ia.pedidos).toHaveLength(2);
    expect(notas(eventos(a, id))[0]).toMatchObject({ ir: "ferramentas", texto: expect.stringContaining("nenhuma conta está conectada") });
    expect(ia.pedidos[0]!.instrucoes).toContain("Nenhuma conta de e-mail está conectada");
  });

  it("a pessoa negou: o hub não insiste contra um 'não'", async () => {
    const fora = join(pastaTemporaria(), "x.md");
    const ia = motorFalso(
      "ollama",
      comPlano(async (e) => {
        await e.executar("salvar_arquivo", { caminho: fora, conteudo: "x" }).catch(() => undefined);
        return "<nao_concluida>Não pude salvar fora da pasta.</nao_concluida>";
      }),
    );
    const a = montar({ ollama: ia });
    const id = await comecar(a);
    const [pedido] = await ate(() => abertosDe(a, id), (p) => p.length === 1);
    a.sessoes.responder(pedido!, false);
    await esperarEstado(a, id, "falhou");
    expect(ia.pedidos).toHaveLength(2);
  });

  it("a conexão caiu no meio do trabalho: continua de onde estava, uma vez", async () => {
    const ia = motorFalso(
      "codex",
      comPlano((e, vez) => {
        e.aoEvento?.({ tipo: "sessao", id: "thr_9", retomada: !!e.retomar });
        if (vez > 1) return "Terminei.";
        e.aoEvento?.({ tipo: "ferramenta_propria", ferramenta: "codex.comando", argumentos: { command: "npm test" }, ok: true, resultado: "ok" });
        throw new ErroMotor("resposta", "stream disconnected");
      }),
    );
    const a = montar({ codex: ia });
    const id = await comecar(a);
    await esperarEstado(a, id, "feita");
    expect(ia.pedidos).toHaveLength(3);
    expect(ia.pedidos[2]!.retomar).toBe("thr_9");
    expect(notas(eventos(a, id)).some((n) => n.texto.includes("stream disconnected"))).toBe(true);
  });

  it("o Codex recebe do hub o PDF, a planilha e o gráfico, e 'continue' vê o erro de antes", async () => {
    const ia = motorFalso("codex", comPlano(() => "<nao_concluida>O total não bate.</nao_concluida>"));
    const a = montar({ codex: ia }, { caixa: { gerarPdf: async () => new Uint8Array() } });
    const id = await comecar(a);
    await esperarEstado(a, id, "falhou");
    const naEtapa = ia.pedidos[1]!;
    expect(naEtapa.ferramentas.map((f) => f.id)).toEqual(expect.arrayContaining(["salvar_arquivo", "consultar_dados", "fazer_grafico"]));
    expect(naEtapa.instrucoes).toContain("PDF, Word e Excel: use salvar_arquivo");
    a.sessoes.parar(id);
    a.sessoes.falar(id, { texto: "por que falhou?" });
    await ate(() => ia.pedidos.length, (n) => n === 4);
    expect(ia.pedidos[3]!.pedido).toContain("NÃO CONCLUÍDA): O total não bate.");
  });
});

describe("D115: Permitir tudo nesta conversa", () => {
  const bash = (command: string) => ({ ferramenta: "Bash", entrada: { command } });
  const ler = (file_path: string) => ({ ferramenta: "Read", entrada: { file_path } });

  it("um clique libera as pastas e os comandos; o que sai do computador ainda pergunta", async () => {
    const fora = pastaTemporaria();
    const respostas: boolean[] = [];
    const ia = motorFalso(
      "claude_code",
      comPlano(async (e) => {
        const pedir = async (p: { ferramenta: string; entrada: Record<string, unknown> }) => respostas.push((await e.decidirPropria!(p)).ok);
        await Promise.all([pedir(ler(join(fora, "a.txt"))), pedir(ler(join(fora, "b.txt")))]);
        await pedir({ ferramenta: "Write", entrada: { file_path: join(fora, "c.txt"), content: "x" } });
        await pedir(bash("rm -rf saida"));
        await pedir(bash("git push origin main"));
        return "Pronto.";
      }),
    );
    const a = montar({ claude_code: ia });
    const id = await comecar(a);
    const dois = await ate(() => abertosDe(a, id), (p) => p.length === 2);
    a.sessoes.responder(dois[0]!, true, true);
    // O segundo, que já esperava, passou junto; o próximo que chega à pessoa é o push.
    const push = await ate(() => abertosDe(a, id), (p) => p.length === 1 && p[0] !== dois[1]);
    expect(a.banco.sessao(id)?.liberada).toBe(true);
    expect(pedidosDe(a, id)).toHaveLength(3);
    expect(pedidosDe(a, id)[2]).toMatchObject({ sai: true, motivo: expect.stringContaining("para fora do computador") });
    // "Permitir tudo" num envio vale só para ele (e aqui a pessoa nega).
    a.sessoes.responder(push[0]!, false, true);
    await esperarEstado(a, id, "feita");
    expect(respostas).toEqual([true, true, true, true, false]);
    expect(eventos(a, id).filter((e) => e.tipo === "decisao")).toMatchObject([{ permitiu: true, tudo: true }, { permitiu: true }, { permitiu: false }]);
  });

  it("'tudo' num pedido de envio não libera a conversa; o menu liga e desliga", async () => {
    const ia = motorFalso("claude_code", comPlano(async (e) => ((await e.decidirPropria!(bash("git push"))).ok ? "Enviado." : "Não.")));
    const a = montar({ claude_code: ia });
    const id = await comecar(a);
    const [push] = await ate(() => abertosDe(a, id), (p) => p.length === 1);
    a.sessoes.responder(push!, true, true);
    await esperarEstado(a, id, "feita");
    expect(a.banco.sessao(id)?.liberada).toBeUndefined();
    expect(a.sessoes.mudar(id, { liberada: true }).liberada).toBe(true);
    expect(a.sessoes.mudar(id, { liberada: false }).liberada).toBeUndefined();
  });

  it("as pastas protegidas continuam proibidas, mesmo com tudo liberado", async () => {
    let chave: { ok: boolean; motivo?: string } = { ok: true };
    let comando: { ok: boolean; motivo?: string } = { ok: true };
    const ia = motorFalso(
      "claude_code",
      comPlano(async (e) => {
        chave = await e.decidirPropria!(ler("~/.ssh/id_rsa"));
        comando = await e.decidirPropria!(bash("cat ~/.ssh/id_rsa"));
        return "Pronto.";
      }),
    );
    const a = montar({ claude_code: ia });
    const s = a.sessoes.criar();
    a.sessoes.mudar(s.id, { liberada: true });
    a.sessoes.falar(s.id, { texto: "Faça o relatório" });
    const p = await ate(() => eventos(a, s.id).find((e) => e.tipo === "plano"), Boolean);
    a.sessoes.comecar(s.id, p?.tipo === "plano" ? p.plano.id : "");
    await esperarEstado(a, s.id, "feita");
    expect(chave).toMatchObject({ ok: false, motivo: expect.stringContaining("protegida") });
    expect(comando).toMatchObject({ ok: false, motivo: expect.stringContaining("protegida") });
    expect(pedidosDe(a, s.id)).toHaveLength(0);
  });
});

describe("D115: as aprovações do Codex", () => {
  it("na pasta da conversa passa sem perguntar; fora dela, ou com resposta exigida, a pessoa decide", async () => {
    const respostas: Record<string, boolean> = {};
    const ia = motorFalso(
      "codex",
      comPlano(async (e) => {
        const s = new AbortController().signal;
        const pedir = async (nome: string, p: Partial<PedidoDoCodex>) => (respostas[nome] = await e.perguntar!({ tipo: "comando", motivo: "", detalhe: "", cwd: e.cwd!, ...p }, s));
        await pedir("na pasta", { comando: "python gerar.py" });
        await pedir("arquivo da pasta", { tipo: "arquivos", caminhos: [{ caminho: join(e.cwd!, "a.csv"), escrever: true }] });
        await pedir("rede", { tipo: "acesso", caminhos: [] });
        await pedir("protegida", { tipo: "acesso", caminhos: [{ caminho: "~/.ssh", escrever: false }] });
        await pedir("fora", { comando: "ls ~/Fotos", motivo: "ver as fotos" });
        await pedir("pasta de fora", { tipo: "acesso", caminhos: [{ caminho: "~/Fotos", escrever: true }] });
        await pedir("humano", { comando: "npm test", humano: true });
        return "Pronto.";
      }),
    );
    const a = montar({ codex: ia });
    const id = await comecar(a);
    for (const permitir of [true, false]) {
      const [p] = await ate(() => abertosDe(a, id), (x) => x.length === 1);
      a.sessoes.responder(p!, permitir);
    }
    // Com a conversa liberada, o que o Codex diz que precisa de uma pessoa ainda pergunta.
    a.sessoes.mudar(id, { liberada: true });
    const [humano] = await ate(() => abertosDe(a, id), (x) => x.length === 1);
    a.sessoes.responder(humano!, true);
    await esperarEstado(a, id, "feita");
    expect(respostas).toEqual({ "na pasta": true, "arquivo da pasta": true, rede: true, protegida: false, fora: true, "pasta de fora": false, humano: true });
    const [fora, pasta, h] = pedidosDe(a, id);
    expect(fora).toMatchObject({ motivo: expect.stringContaining("fora da pasta desta conversa"), detalhe: expect.stringContaining("O Codex diz: ver as fotos") });
    expect(pasta!.caminho.replace(/\\/g, "/")).toBe("~/Fotos");
    expect(h).toMatchObject({ sai: true });
  });

  it("no protocolo: cada tipo de pedido recebe a resposta no formato dele", async () => {
    const fileSystem = { read: ["/dados"], write: ["/saida"], entries: [{ path: { type: "path", path: "/outra" }, access: "write" }] };
    process.env.CODEX_FALSO_PEDIDOS = JSON.stringify([
      { method: "item/commandExecution/requestApproval", params: { itemId: "c1", command: "/bin/bash -lc 'npm test'", cwd: "/projeto", kind: "humanCommand" } },
      { antes: { type: "fileChange", id: "f1", status: "inProgress", changes: [{ path: "/projeto/a.ts", kind: { type: "add" }, diff: "x\n" }] }, method: "item/fileChange/requestApproval", params: { itemId: "f1", reason: "criar o arquivo" } },
      { method: "item/permissions/requestApproval", params: { itemId: "p1", cwd: "/projeto", reason: "ler os dados", permissions: { network: { enabled: true }, fileSystem } } },
      { method: "item/permissions/requestApproval", params: { itemId: "p2", cwd: "/projeto", reason: null, permissions: { network: null, fileSystem: { read: null, write: null, entries: [{ path: { type: "special", value: { kind: "root" } }, access: "read" }] } } } },
    ]);
    const codex = criarCodex(() => [process.execPath, fileURLToPath(new URL("codex-falso.mjs", import.meta.url))]);
    try {
      const pedidos: PedidoDoCodex[] = [];
      const r = await codex.rodar({
        instrucoes: "",
        pedido: "x",
        cwd: pastaTemporaria(),
        sinal: new AbortController().signal,
        perguntar: async (p) => (pedidos.push(p), pedidos.length < 4),
      });
      expect(pedidos).toMatchObject([
        { tipo: "comando", comando: "npm test", humano: true, cwd: "/projeto" },
        { tipo: "arquivos", motivo: "criar o arquivo", caminhos: [{ caminho: "/projeto/a.ts", escrever: true }] },
        {
          tipo: "acesso",
          motivo: "ler os dados",
          caminhos: [
            { caminho: "/dados", escrever: false },
            { caminho: "/saida", escrever: true },
            { caminho: "/outra", escrever: true },
          ],
        },
        { tipo: "acesso", incompleto: true, caminhos: [] },
      ]);
      expect(JSON.parse(r.texto)).toEqual([
        { decision: "accept" },
        { decision: "accept" },
        { permissions: { network: { enabled: true }, fileSystem }, scope: "turn" },
        { permissions: {}, scope: "turn" },
      ]);
    } finally {
      delete process.env.CODEX_FALSO_PEDIDOS;
      codex.fechar();
    }
  });

  it("o turno que falha diz a causa: limite da conta, login ou conexão", () => {
    const de = (codexErrorInfo: unknown, message = "falhou") => erroDoTurno({ status: "failed", error: { message, codexErrorInfo, additionalDetails: "detalhe" } });
    expect(de("usageLimitExceeded")).toMatchObject({ tipo: "cota", message: "falhou (detalhe)" });
    expect(de("unauthorized")).toMatchObject({ tipo: "chave" });
    expect(de({ responseStreamDisconnected: { httpStatusCode: 502 } })).toMatchObject({ tipo: "resposta" });
    expect(de("badRequest")).toMatchObject({ tipo: "config" });
    expect(erroDoTurno({ status: "interrupted" }).message).toBe("O Codex parou a tarefa.");
  });
});

describe("D115: os lugares do computador", () => {
  it("a pasta da conversa, os programas e o rascunho passam; o resto da pasta pessoal pergunta; credenciais nunca", () => {
    const casa = pastaTemporaria();
    const p = criarPermissoes(join(casa, ".hubagentes"), casa);
    const pasta = join(casa, "Documentos", "conversa");
    mkdirSync(pasta, { recursive: true });
    const lugar = (c: string, escrever = false) => lugarDe(p, pasta, c, escrever);
    expect(lugar(join(pasta, "sub", "x.csv"))).toBe("dentro");
    expect(lugar(join(casa, "Documentos"))).toBe("fora");
    expect(lugar(casa)).toBe("fora");
    expect(lugar(join(casa, ".cache", "pip"), true)).toBe("livre");
    expect(lugar(join(casa, ".nvm", "versions", "node"))).toBe("livre");
    expect(lugar(join(casa, ".nvm", "x"), true)).toBe("fora");
    expect(lugar(join(casa, ".ssh", "id_rsa"))).toBe("protegido");
    expect(lugar(join(casa, ".hubagentes", "hub.db"))).toBe("protegido");
    if (win) {
      expect(lugar(join(process.env.SystemRoot!, "System32", "WindowsPowerShell"))).toBe("livre");
      expect(lugar(join(process.env.SystemRoot!, "x"), true)).toBe("fora");
      expect(lugar("D:\\Fotos")).toBe("fora");
    } else {
      expect(lugar("/dev/null")).toBe("livre");
      expect(lugar("/usr/bin/python3")).toBe("livre");
      expect(lugar("/usr/local/x", true)).toBe("fora");
      expect(lugar("/mnt/hd/fotos")).toBe("fora");
      expect(lugar("/")).toBe("fora");
      expect(lugar("/etc/shadow")).toBe("protegido");
    }
    // Com a pasta pessoal de verdade, a temporária do sistema é rascunho.
    const real = criarPermissoes(join(casa, "outro"), homedir());
    expect(lugarDe(real, pasta, join(tmpdir(), "rascunho-da-ia", "x.py"), true)).toBe("livre");
  });

  it("o programa de abrir de cada sistema recebe o caminho como argumento", () => {
    expect(comandoDeAbrir("/x/a b.pdf", { mostrar: false }, "linux")).toEqual({ programa: "xdg-open", args: ["/x/a b.pdf"] });
    expect(comandoDeAbrir("/x/a b.pdf", { mostrar: true }, "darwin")).toEqual({ programa: "open", args: ["-R", "/x/a b.pdf"] });
    expect(comandoDeAbrir("C:\\x\\a b.pdf", { mostrar: true }, "win32")).toEqual({ programa: "explorer.exe", args: ['/select,"C:\\x\\a b.pdf"'], literal: true });
  });
});

describe("D115: os arquivos", () => {
  it("abre só o que é da conversa; um script aparece na pasta, sem rodar", async () => {
    const fora = join(pastaTemporaria(), "copia (final).html");
    const ia = motorFalso(
      "ollama",
      comPlano(async (e) => {
        await e.executar("salvar_arquivo", { caminho: fora, conteudo: "<p>oi</p>" });
        writeFileSync(join(e.cwd!, "painel de vendas.html"), "<p>oi</p>");
        writeFileSync(join(e.cwd!, "instalar.bat"), "echo oi");
        return "Pronto.";
      }),
    );
    const a = montar({ ollama: ia });
    const vazia = a.sessoes.criar();
    expect(() => a.sessoes.paraAbrir(vazia.id, "")).toThrow(/ainda não existe/);
    const id = await comecar(a);
    const [p] = await ate(() => abertosDe(a, id), (x) => x.length === 1);
    a.sessoes.responder(p!, true);
    await esperarEstado(a, id, "feita");
    const pasta = a.sessoes.pastaDaConversa(id);
    const abrir = (c: string) => a.sessoes.paraAbrir(id, c);
    const painel = join(pasta, "painel de vendas.html");
    expect(abrir("")).toMatchObject({ pasta: true, abre: true });
    for (const forma of ["painel de vendas.html", "painel%20de%20vendas.html", painel, `file://${win ? "/" : ""}${encodeURI(painel.replace(/\\/g, "/"))}`, "painel de vendas.html:12"]) {
      expect(abrir(forma)).toMatchObject({ caminho: painel, pasta: false, abre: true });
    }
    expect(abrir("instalar.bat")).toMatchObject({ abre: false });
    // Fora da pasta, só o que a própria conversa escreveu.
    expect(abrir(fora)).toMatchObject({ caminho: fora, abre: true });
    const outro = join(pastaTemporaria(), "segredo.txt");
    writeFileSync(outro, "x");
    expect(() => abrir(outro)).toThrow(/fora da pasta/);
    expect(() => abrir("sumiu.pdf")).toThrow(/Não achei sumiu.pdf/);
    expect(() => abrir(join(a.dados, "hub.db"))).toThrow(/protegida|Não achei/);
  });

  const naCaixa = (extra: Partial<ContextoCaixa> = {}) => {
    const casa = pastaTemporaria();
    const pasta = join(casa, "conversa");
    mkdirSync(pasta);
    return { pasta, ctx: { permissoes: permissoesDaSessao(criarPermissoes(join(casa, ".hubagentes"), casa), pasta), pastaDeTrabalho: pasta, perguntar: async () => false, ...extra } satisfies ContextoCaixa };
  };

  it('um .csv grande vira .xlsx pelo "de", com os números como números', async () => {
    const { pasta, ctx } = naCaixa();
    const linhas = Array.from({ length: 10_000 }, (_, i) => `2026-01-0${(i % 9) + 1};Loja ${i % 5};${i},50`);
    writeFileSync(join(pasta, "vendas.csv"), `data;loja;valor\n${linhas.join("\n")}\n`);
    await executarFerramenta("salvar_arquivo", { caminho: "vendas.xlsx", de: "vendas.csv", conteudo: "Vendas" }, ctx);
    const bytes = new Uint8Array(readFileSync(join(pasta, "vendas.xlsx")));
    const texto = textoDoXlsx(bytes);
    expect(texto).toContain("Vendas");
    expect(lerArquivo("vendas.xlsx", bytes).texto).toContain("Loja 1");
    const total = await executarFerramenta("consultar_dados", { caminho: "vendas.xlsx", sql: "select count(*) as linhas, sum(valor) as total from vendas" }, ctx);
    expect(total.paraModelo.replace(/\D+/g, " ")).toContain("10000 50000000");
    await expect(executarFerramenta("salvar_arquivo", { caminho: "x.docx", de: "vendas.csv", conteudo: "V" }, ctx)).rejects.toThrow(/só vale para .xlsx/);
  });

  it("o PDF leva as imagens da pasta (e só as da pasta)", async () => {
    let html = "";
    const { pasta, ctx } = naCaixa({ gerarPdf: async (h) => ((html = h), new TextEncoder().encode("%PDF-1.4")) });
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    writeFileSync(join(pasta, "grafico.png"), png);
    const fora = join(pastaTemporaria(), "fora.png");
    writeFileSync(fora, png);
    await executarFerramenta("salvar_arquivo", { caminho: "r.pdf", conteudo: `# Relatório\n\n![Vendas por mês](grafico.png)\n\n![Outra](${fora})` }, ctx);
    expect(html).toContain(`data:image/png;base64,${png.toString("base64")}`);
    expect(html.match(/data:image\/png/g)).toHaveLength(1);
  });
});
