import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { argumentosDaEtapa, criarClaudeCode } from "../src/claude-code";
import { criarCofre } from "../src/cofre";
import { criarGateway } from "../src/gateway";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

const FALSO = ["node", join(import.meta.dirname, "claude-code-falso.mjs")];

afterEach(() => {
  delete process.env.CLAUDE_FALSO_SEM_LOGIN;
  delete process.env.CLAUDE_FALSO_LER;
  delete process.env.CLAUDE_FALSO_PROPRIAS;
  delete process.env.CLAUDE_FALSO_ARGS;
});

describe("Claude Code da pessoa como motor (D39)", () => {
  it("confere se está instalado e se a pessoa entrou (o login é do próprio Claude Code)", async () => {
    const cc = criarClaudeCode(FALSO);
    expect(await cc.detectar()).toEqual({ instalado: true, versao: "2.1.400 (Claude Code)" });
    expect(await cc.conta()).toEqual({ logado: true, metodo: "claude.ai" });
    process.env.CLAUDE_FALSO_SEM_LOGIN = "1";
    expect(await cc.conta()).toEqual({ logado: false, metodo: "none" });
    expect(await criarClaudeCode(["comando-que-nao-existe-hubagentes"]).detectar()).toEqual({ instalado: false });
  });

  it("roda sem tela, sem as ferramentas próprias, só com o servidor MCP da etapa", () => {
    const args = argumentosDaEtapa(
      { instrucoes: "x", pedido: "y", cwd: "/tmp", modelo: "haiku", gateway: { url: "http://127.0.0.1:1/mcp/etapa/abc", ferramentas: ["ler_arquivo", "listar_pasta"] } },
      "/tmp/instrucoes.md",
    );
    expect(args.slice(0, 5)).toEqual(["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages"]);
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(args).toContain("--strict-mcp-config");
    expect(JSON.parse(args[args.indexOf("--mcp-config") + 1]!)).toEqual({ mcpServers: { hubagentes: { type: "http", url: "http://127.0.0.1:1/mcp/etapa/abc" } } });
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__hubagentes__ler_arquivo,mcp__hubagentes__listar_pasta");
    expect(args.slice(-2)).toEqual(["--model", "haiku"]);
    expect(argumentosDaEtapa({ instrucoes: "x", pedido: "y", cwd: "/tmp", modelo: "padrão" }, "/a")).not.toContain("--model");
  });

  it("Etapa 34: com as próprias, todo pedido de permissão vai para o hub", () => {
    const op = {
      instrucoes: "x",
      pedido: "y",
      cwd: "/p/loja",
      gateway: { url: "http://127.0.0.1:1/mcp/etapa/abc", ferramentas: ["enviar_email"], permissao: true },
      proprias: { ferramentas: ["Read", "Edit", "Bash"], pastas: ["/p/docs", "/p/notas"] },
    };
    const args = argumentosDaEtapa(op, "/a", undefined, { restrito: true });
    expect(args[args.indexOf("--tools") + 1]).toBe("Read,Edit,Bash");
    expect(args).toContain("--restricted");
    expect(args[args.indexOf("--permission-mode") + 1]).toBe("default");
    expect(args[args.indexOf("--permission-prompt-tool") + 1]).toBe("mcp__hubagentes__permissao");
    // Nem a leitura nas pastas de trabalho passa sem o hub.
    expect(JSON.parse(args[args.indexOf("--settings") + 1]!)).toEqual({ permissions: { ask: ["Read", "Edit", "Bash"] } });
    expect(args.slice(args.indexOf("--add-dir"), args.indexOf("--add-dir") + 3)).toEqual(["--add-dir", "/p/docs", "/p/notas"]);
    // As do hub que sobram seguem liberadas; a de permissão não (só o Claude Code chama).
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__hubagentes__enviar_email");
    // Antes da 2.1.248, sem o --restricted; sem a permissão pelo hub, nada das próprias.
    expect(argumentosDaEtapa(op, "/a")).not.toContain("--restricted");
    const semHub = argumentosDaEtapa({ ...op, gateway: { ...op.gateway, permissao: false } }, "/a");
    expect(semHub[semHub.indexOf("--tools") + 1]).toBe("");
    expect(semHub).not.toContain("--permission-prompt-tool");
  });

  it("sem login, a etapa para pedindo para entrar no terminal", async () => {
    process.env.CLAUDE_FALSO_SEM_LOGIN = "1";
    await expect(criarClaudeCode(FALSO).rodar({ instrucoes: "x", pedido: "y", cwd: pastaTemporaria() })).rejects.toMatchObject({
      tipo: "chave",
      ajuda: { texto: expect.stringContaining("claude auth login") },
    });
  });
});

describe("Tool Gateway: as ferramentas do hub para o Claude Code (D39)", () => {
  let http: Server | undefined;
  afterEach(() => http?.close());

  it("com os arquivos em manual, o Claude Code usa o ler_arquivo do hub, com permissão e registro", async () => {
    const gateway = criarGateway(() => `http://127.0.0.1:${(http!.address() as AddressInfo).port}`);
    http = createServer(async (req, res) => {
      const partes: Buffer[] = [];
      for await (const p of req) partes.push(p as Buffer);
      const texto = Buffer.concat(partes).toString();
      await gateway.tratar(req, res, texto ? JSON.parse(texto) : undefined);
    });
    await new Promise<void>((pronto) => http!.listen(0, "127.0.0.1", pronto));

    const pasta = pastaTemporaria();
    writeFileSync(join(pasta, "pedido.txt"), "Pedido do cliente: 3 caixas de papel A4.");
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(pasta, false);
    process.env.CLAUDE_FALSO_LER = join(pasta, "pedido.txt");

    const armazem = armazemDeTeste();
    // Etapa 34: em manual, cada uso espera a pessoa; o hub fica com as ferramentas de arquivo dele.
    const r0 = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r0.revisoes.tarefas ?? 0, valor: [{ ...TAREFA, servicos: { arquivos: "manual" } }] }]);
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes,
      pastaSaidas: pastaTemporaria(),
      claudeCode: criarClaudeCode(FALSO),
      gateway,
      esperas: [0],
    });
    try {
      // Conectar: instalado, logado e respondendo; vira a IA da equipe.
      const conexao = await ia.conectar("claude_code", "");
      expect(conexao).toMatchObject({ daEquipe: true, teste: { modelo: "padrão", respondeu: "claude-opus-5-5", streaming: true } });

      let n = 0;
      armazem.transacao((r) => {
        const tarefa = r.espaco.tarefas[0]!;
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno };
        return { vidas: { [TAREFA.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "3 e-mails de clientes") }, resultado: undefined };
      });
      const rodando = Promise.all(ia.rodar());
      const pedido = await pedidoNovo(ia);
      expect(pedido).toMatchObject({ ferramenta: "ler_arquivo", motivo: expect.stringContaining("manual") });
      ia.responder(TAREFA.id, pedido!.id, true);
      await rodando;
      const eventos = armazem.retrato().vidas[TAREFA.id]!.eventos;
      const entrega = eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.texto).toContain("Triagem feita pelo Claude Code.");
      expect(entrega?.texto).toMatch(/ferramentas: .*ler_arquivo/);
      expect(entrega?.texto).toMatch(/leu: Conteúdo de .*pedido\.txt: Pedido do cliente: 3 caixas/);
      expect(entrega?.texto).toContain("sem ferramentas próprias: true");
      expect(entrega?.dados?.via).toBe("Claude Code · claude-opus-5-5");
      // O uso da ferramenta entrou na conversa, como o das outras IAs.
      expect(eventos.find((e) => e.tipo === "ferramenta")?.texto).toMatch(/pedido\.txt/);
      // O endereço da etapa saiu do ar.
      expect(gateway.abertos()).toBe(0);
      // O consumo entra na conta, com os tokens que o Claude Code informou.
      const uso = armazem.db.prepare("SELECT provedor, tokens_entrada, tokens_saida FROM uso WHERE tarefa_id = ?").get(TAREFA.id);
      expect(uso).toMatchObject({ provedor: "claude_code", tokens_entrada: 40, tokens_saida: 9 });
    } finally {
      ia.parar();
    }
  }, 20_000); // sobe o Claude Code de mentira e o MCP: com a suíte inteira rodando, passa dos 5 s

  it("Etapa 34: o Claude Code edita e roda comandos na pasta da parte, e cada pedido aparece no cartão", async () => {
    const gateway = criarGateway(() => `http://127.0.0.1:${(http!.address() as AddressInfo).port}`);
    http = createServer(async (req, res) => {
      const partes: Buffer[] = [];
      for await (const p of req) partes.push(p as Buffer);
      const texto = Buffer.concat(partes).toString();
      await gateway.tratar(req, res, texto ? JSON.parse(texto) : undefined);
    });
    await new Promise<void>((pronto) => http!.listen(0, "127.0.0.1", pronto));

    // A pasta da parte (projeto de código) e uma de documentos, para salvar.
    const loja = pastaTemporaria();
    const docs = pastaTemporaria();
    writeFileSync(join(loja, "README.md"), "# Loja\nVersão 1\n");
    writeFileSync(join(loja, ".env"), "SENHA=segredo\n");
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(loja, true, true);
    permissoes.autorizar(docs, true, false);
    const registroDeArgs = join(pastaTemporaria(), "args.jsonl");
    process.env.CLAUDE_FALSO_ARGS = registroDeArgs;
    process.env.CLAUDE_FALSO_PROPRIAS = JSON.stringify([
      { nome: "Read", entrada: { file_path: "README.md" } },
      { nome: "Edit", entrada: { file_path: join(loja, "README.md"), old_string: "Versão 1", new_string: "Versão 2" } },
      { nome: "Bash", entrada: { command: "npm test", description: "Roda os testes" } },
      { nome: "Read", entrada: { file_path: join(loja, ".env") } },
      { nome: "Bash", entrada: { command: "git push origin main" } },
      { nome: "Write", entrada: { file_path: join(docs, "notas.md"), content: "Versão 2 publicada." } },
      { nome: "WebFetch", entrada: { url: "https://exemplo.com" } },
    ]);

    const armazem = armazemDeTeste();
    const r0 = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r0.revisoes.tarefas ?? 0, valor: [CODIGO] }]);
    const ia = criarIa({
      armazem,
      catalogo,
      cofre: criarCofre(pastaTemporaria(), "arquivo"),
      permissoes,
      pastaSaidas: pastaTemporaria(),
      claudeCode: criarClaudeCode(FALSO),
      gateway,
      esperas: [0],
    });
    try {
      await ia.conectar("claude_code", "");
      let n = 0;
      armazem.transacao((r) => {
        const tarefa = r.espaco.tarefas[0]!;
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa, caderno: r.espaco.caderno };
        return { vidas: { [CODIGO.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Suba a versão no README e publique.") }, resultado: undefined };
      });
      const rodando = Promise.all(ia.rodar());

      // O .env pede (costuma ter senhas): a pessoa nega no cartão.
      const env = await pedidoNovo(ia);
      expect(env).toMatchObject({ ferramenta: "ler_arquivo", acao: "ler", motivo: expect.stringContaining(".env") });
      expect(Object.values(ia.estado().trabalhos)[0]?.fase).toBe("permissao");
      ia.responder(CODIGO.id, env!.id, false);
      // O push sempre pergunta, com o comando à vista e sem "sempre permitir": a pessoa deixa.
      const push = await pedidoNovo(ia, [env!.id]);
      expect(push).toMatchObject({ ferramenta: "git", acao: "executar", detalhe: "$ git push origin main", sempre: null });
      ia.responder(CODIGO.id, push!.id, true);
      await rodando;

      // Os argumentos: as próprias certas, a pasta da parte e a de documentos, a permissão pelo hub.
      const args = JSON.parse(readFileSync(registroDeArgs, "utf8").trim().split("\n").at(-1)!) as string[];
      const ferramentas = args[args.indexOf("--tools") + 1]!.split(",");
      expect(ferramentas).toEqual(expect.arrayContaining(["Read", "Edit", "Write", "Bash"]));
      expect(ferramentas).not.toContain("WebFetch"); // a receita não tem web
      expect(args).toContain("--restricted"); // o falso diz 2.1.400
      expect(args[args.indexOf("--add-dir") + 1]).toBe(docs);
      expect(args[args.indexOf("--permission-prompt-tool") + 1]).toBe("mcp__hubagentes__permissao");
      // O hub não entrega o que o Claude Code já tem; o git do hub continua.
      const liberadas = args[args.indexOf("--allowedTools") + 1]!.split(",");
      expect(liberadas).toContain("mcp__hubagentes__git");
      for (const id of ["ler_arquivo", "editar_codigo", "terminal", "ler_codigo"]) expect(liberadas).not.toContain(`mcp__hubagentes__${id}`);

      const eventos = armazem.retrato().vidas[CODIGO.id]!.eventos;
      const entrega = eventos.find((e) => e.tipo === "entrega")!;
      expect(entrega.texto).toContain("com a nota das ferramentas próprias");
      // Cada pedido teve a decisão certa, e o Claude Code fez só o que o hub deixou.
      const linhas = entrega.texto.split("\n").filter((l) => /^(Read|Edit|Bash|Write|WebFetch): /.test(l));
      expect(linhas).toEqual([
        "Read: ok",
        "Edit: ok",
        "Bash: ok",
        expect.stringMatching(/^Read: Permission denied: A pessoa não permitiu/),
        "Bash: ok",
        "Write: ok",
        "WebFetch: No such tool available: WebFetch",
      ]);
      expect(readFileSync(join(loja, "README.md"), "utf8")).toBe("# Loja\nVersão 2\n");
      expect(readFileSync(join(docs, "notas.md"), "utf8")).toBe("Versão 2 publicada.");
      expect(existsSync(join(loja, ".env"))).toBe(true);

      // Cada uso virou um cartão, como os das ferramentas do hub.
      const cartoes = eventos.filter((e) => e.tipo === "ferramenta");
      const cartao = (re: RegExp) => cartoes.find((e) => re.test(e.texto));
      expect(cartao(/^Leu README\.md/)?.dados).toMatchObject({ ferramenta: "ler_arquivo", propria: "Read", ok: true });
      expect(cartao(/^Editou README\.md/)?.texto).toBe("Editou README.md\n- Versão 1\n+ Versão 2");
      expect(cartao(/^Rodou `npm test`/)?.dados).toMatchObject({ ferramenta: "terminal", saida: `rodou em ${loja}: npm test` });
      expect(cartao(/^Leu \.env/)?.dados).toMatchObject({ ok: false, permissao: expect.anything() });
      expect(cartao(/^Rodou `git push origin main`/)?.dados).toMatchObject({ ferramenta: "git", ok: true, permissao: expect.anything() });
      expect(cartao(/^Salvou notas\.md/)?.dados).toMatchObject({ ferramenta: "salvar_arquivo", ok: true });
      expect(gateway.abertos()).toBe(0);
    } finally {
      ia.parar();
    }
  }, 20_000);
});

/** Etapa 34: uma tarefa de código com uma parte só (a do desenvolvedor). */
const CODIGO: Tarefa = {
  id: "loja",
  nome: "Versão da loja",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: new Date().toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "codigo", tipo: "parte", receita: "desenvolvedor", titulo: "Subir a versão", instrucoes: "Suba a versão e publique." },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "codigo" },
      { de: "codigo", para: "resultado" },
    ],
  },
};

/** O próximo pedido de permissão aberto no cartão (fora os já vistos). */
async function pedidoNovo(ia: ReturnType<typeof criarIa>, vistos: readonly string[] = []) {
  for (let i = 0; i < 500; i++) {
    const pedido = Object.values(ia.estado().pedidos).find((p) => !vistos.includes(p.id));
    if (pedido) return pedido;
    await new Promise((r) => setTimeout(r, 10));
  }
  return undefined;
}
