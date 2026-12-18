/**
 * Etapa 49 (D113): o ACP, um conector genérico. Um agente de mentira que fala a versão 1 do
 * protocolo (acp-falso.mjs) faz a etapa: o texto, as ações, a lista de afazeres, o contexto, a
 * permissão pelo hub, a sessão retomada, a parada no meio e os erros de versão e de login.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { comecarRodada, type ContextoVida, ErroMotor, receberEntrada, type Tarefa, vidaNova } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { comandoDoAcp, rodarNoAcp, testarAcp } from "../src/acp";
import { criarCofre } from "../src/cofre";
import { criarGateway, type PedidoDoMotor } from "../src/gateway";
import { criarIa } from "../src/ia";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria } from "./apoio";

const AGENTE = [process.execPath, join(import.meta.dirname, "acp-falso.mjs")];

afterEach(() => {
  for (const v of ["ACP_FALSO_REGISTRO", "ACP_FALSO_VERSAO", "ACP_FALSO_LOGIN", "ACP_FALSO_SEM_MCP", "ACP_FALSO_DEVAGAR", "ACP_FALSO_GRAVA"]) delete process.env[v];
});

/** O que o agente recebeu (cada mensagem do hub, na ordem). */
function recebido(arquivo: string): Record<string, unknown>[] {
  return readFileSync(arquivo, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

function comRegistro() {
  const arquivo = join(pastaTemporaria(), "acp.jsonl");
  process.env.ACP_FALSO_REGISTRO = arquivo;
  return arquivo;
}

describe("Etapa 49: o comando do agente", () => {
  it("em partes, com aspas para caminhos com espaço, ou como lista JSON", () => {
    expect(comandoDoAcp("gemini --experimental-acp")).toEqual(["gemini", "--experimental-acp"]);
    expect(comandoDoAcp('  "C:\\Program Files\\agente\\agente.exe"   --acp ')).toEqual(["C:\\Program Files\\agente\\agente.exe", "--acp"]);
    expect(comandoDoAcp("node 'meu agente.mjs' ''")).toEqual(["node", "meu agente.mjs", ""]);
    expect(comandoDoAcp('["node", "agente.mjs"]')).toEqual(["node", "agente.mjs"]);
    expect(comandoDoAcp("   ")).toEqual([]);
    expect(() => comandoDoAcp('node "sem fim')).toThrow("aspas sem fechar");
  });
});

describe("Etapa 49: uma etapa num agente ACP", () => {
  it("o texto, as ações (o que fez sem pedir fica marcado), a permissão pelo hub, os afazeres e o contexto", async () => {
    const registro = comRegistro();
    const cwd = pastaTemporaria();
    const pedidos: PedidoDoMotor[] = [];
    const acoes: { ferramenta: string; entrada: Record<string, unknown>; ok: boolean; resultado: string }[] = [];
    const eventos: string[] = [];
    let texto = "";
    const r = await rodarNoAcp({
      comando: AGENTE,
      cwd,
      instrucoes: "Você é o desenvolvedor.",
      pedido: "Ajuste o total.",
      sinal: AbortSignal.timeout(15_000),
      gateway: { url: "http://127.0.0.1:9/mcp/etapa/abc" },
      ferramentasDoHub: ["salvar_arquivo"],
      decidir: async (p) => {
        pedidos.push(p);
        return { ok: true };
      },
      aoTexto: (p) => (texto += p),
      aoAcao: (p, fim) => acoes.push({ ferramenta: p.ferramenta, entrada: p.entrada, ...fim }),
      aoAfazeres: (itens) => eventos.push(`afazeres:${itens.map((i) => `${i.texto}=${i.estado}`).join(",")}`),
      aoContexto: (usados, janela) => eventos.push(`contexto:${usados}/${janela}`),
      aoSessao: (id, retomada) => eventos.push(`sessao:${id}:${retomada}`),
    });
    expect(r).toMatchObject({ texto: "Vou ler e ajustar. Editei o total.", agente: "Agente de Mentira 0.1", parada: "end_turn" });
    expect(texto).toBe(r.texto);
    expect(eventos).toEqual(["sessao:sessao-1:false", "afazeres:Ler o arquivo=feito,Mudar o total=fazendo", "contexto:5000/200000"]);

    // A edição passou pelo hub, com o caminho e o trecho que muda.
    expect(pedidos).toEqual([
      { ferramenta: "acp.edit", entrada: { titulo: "Editar totais.py", caminho: `${cwd}/totais.py`, antes: "total = 0\n", depois: "total = sum(linhas)\nprint(total)\n" } },
    ]);
    // As ações viram cartões; o comando que ele rodou sem pedir fica marcado (a leitura, não).
    expect(acoes.map((a) => [a.ferramenta, a.ok, a.entrada.sem_pedir ?? false])).toEqual([
      ["acp.read", true, false],
      ["acp.edit", true, false],
      ["acp.execute", true, true],
    ]);
    expect(acoes[0]).toMatchObject({ entrada: { caminho: `${cwd}/vendas.csv` }, resultado: "dia;total\n1;100" });
    expect(acoes[2]).toMatchObject({ entrada: { comando: "npm test" }, resultado: "1 passou" });

    // O que o agente recebeu: a versão 1, sem os arquivos e o terminal do hub, a pasta de trabalho,
    // as ferramentas do hub pelo MCP por HTTP e as instruções com o pedido.
    const m = recebido(registro);
    expect(m[0]).toMatchObject({
      method: "initialize",
      params: { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: "hubagentes" } },
    });
    expect(m[1]).toMatchObject({ method: "session/new", params: { cwd, mcpServers: [{ type: "http", name: "hubagentes", url: "http://127.0.0.1:9/mcp/etapa/abc", headers: [] }] } });
    expect(m[2]).toMatchObject({ method: "session/prompt", params: { sessionId: "sessao-1", prompt: [{ type: "text", text: "Você é o desenvolvedor.\n\n---\n\nAjuste o total." }] } });
    // A permissão foi "só desta vez" (nunca "sempre"); o que o hub não oferece volta como erro.
    expect(m.find((x) => x.result && (x.result as { outcome?: unknown }).outcome)).toMatchObject({ result: { outcome: { outcome: "selected", optionId: "sim" } } });
    expect(m.find((x) => "fs" in x)).toMatchObject({ fs: { code: -32601 } });
  });

  it("o hub nega: o agente segue sem a edição", async () => {
    const r = await rodarNoAcp({
      comando: AGENTE,
      cwd: pastaTemporaria(),
      instrucoes: "x",
      pedido: "y",
      sinal: AbortSignal.timeout(15_000),
      decidir: async () => ({ ok: false, motivo: "não" }),
    });
    expect(r.texto).toContain("Não deixaram editar.");
  });

  it("sem decisão do hub (a conversa), todo pedido do agente é negado", async () => {
    const r = await rodarNoAcp({ comando: AGENTE, cwd: pastaTemporaria(), instrucoes: "x", pedido: "y", sinal: AbortSignal.timeout(15_000) });
    expect(r.texto).toContain("Não deixaram editar.");
  });

  it("continua a sessão de antes com session/load (a conversa repetida não entra no texto)", async () => {
    const registro = comRegistro();
    const sessoes: string[] = [];
    const r = await rodarNoAcp({
      comando: AGENTE,
      cwd: pastaTemporaria(),
      instrucoes: "x",
      pedido: "y",
      retomar: "sessao-7",
      sinal: AbortSignal.timeout(15_000),
      aoSessao: (id, retomada) => sessoes.push(`${id}:${retomada}`),
    });
    expect(sessoes).toEqual(["sessao-7:true"]);
    expect(r.texto).not.toContain("conversa de antes");
    expect(recebido(registro).map((x) => x.method).filter(Boolean)).toEqual(["initialize", "session/load", "session/prompt"]);
  });

  it("um agente que não aceita MCP por HTTP: o pedido diz que as ferramentas do hub não chegaram", async () => {
    const registro = comRegistro();
    process.env.ACP_FALSO_SEM_MCP = "1";
    await rodarNoAcp({ comando: AGENTE, cwd: pastaTemporaria(), instrucoes: "x", pedido: "y", gateway: { url: "http://127.0.0.1:9/x" }, sinal: AbortSignal.timeout(15_000) });
    const m = recebido(registro);
    expect(m[1]).toMatchObject({ method: "session/new", params: { mcpServers: [] } });
    expect(JSON.stringify(m[2])).toContain("não aceita servidores MCP por HTTP");
  });

  it("parar no meio: o hub manda session/cancel e a etapa termina na hora", async () => {
    const registro = comRegistro();
    process.env.ACP_FALSO_DEVAGAR = "1";
    const controle = new AbortController();
    const inicio = Date.now();
    const rodando = rodarNoAcp({ comando: AGENTE, cwd: pastaTemporaria(), instrucoes: "x", pedido: "y", sinal: controle.signal, aoTexto: () => controle.abort(new Error("parou")) });
    await expect(rodando).rejects.toThrow("parou");
    expect(Date.now() - inicio).toBeLessThan(4000);
    await new Promise((r) => setTimeout(r, 300));
    expect(recebido(registro).some((x) => x.method === "session/cancel")).toBe(true);
  });

  it("os erros dizem o que fazer: outra versão do protocolo, o login do agente e o comando que não existe", async () => {
    const base = { cwd: pastaTemporaria(), instrucoes: "x", pedido: "y", sinal: AbortSignal.timeout(15_000) };
    process.env.ACP_FALSO_VERSAO = "2";
    await expect(rodarNoAcp({ ...base, comando: AGENTE })).rejects.toThrow("O agente fala a versão 2 do ACP; o hub fala a 1.");
    delete process.env.ACP_FALSO_VERSAO;
    process.env.ACP_FALSO_LOGIN = "1";
    const login = await rodarNoAcp({ ...base, comando: AGENTE }).catch((e: unknown) => e);
    expect(login).toBeInstanceOf(ErroMotor);
    expect((login as Error).message).toBe("Agente de Mentira 0.1 pede login. Entre nele pelo terminal, como ele ensina, e tente de novo: o hub nunca vê a sua conta.");
    delete process.env.ACP_FALSO_LOGIN;
    await expect(rodarNoAcp({ ...base, comando: ["/nao/existe/agente-acp"] })).rejects.toThrow('O agente ACP não foi encontrado ("/nao/existe/agente-acp")');
  });

  it("o teste da conexão abre uma sessão sem mandar pedido", async () => {
    const registro = comRegistro();
    expect(await testarAcp(AGENTE, pastaTemporaria())).toEqual({ agente: "Agente de Mentira 0.1", carregaSessao: true, ferramentasDoHub: true });
    expect(recebido(registro).map((x) => x.method)).toEqual(["initialize", "session/new"]);
  });
});

const CODIGO: Tarefa = {
  id: "loja",
  nome: "Totais da loja",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: new Date().toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "codigo", tipo: "parte", receita: "desenvolvedor", titulo: "Ajustar o total", instrucoes: "Ajuste o cálculo do total.", motor: { provedor: "acp", modelo: "padrão" } },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "codigo" },
      { de: "codigo", para: "resultado" },
    ],
  },
};

/** Uma tarefa de uma parte só, feita pelo agente ACP, com a receita dada. */
const comReceita = (receita: string): Tarefa => ({
  ...CODIGO,
  fluxo: { ...CODIGO.fluxo, nos: CODIGO.fluxo.nos.map((n) => (n.tipo === "parte" ? { ...n, receita } : n)) },
});

describe("Etapa 49: o agente ACP no hub", () => {
  let http: Server | undefined;
  afterEach(() => {
    http?.close();
    http = undefined;
  });

  /** Um hub com o gateway de verdade, a pasta de código liberada e o agente de mentira conectado pelo comando. */
  async function hubComAgente(tarefa: Tarefa) {
    const gateway = criarGateway(() => `http://127.0.0.1:${(http!.address() as AddressInfo).port}`);
    http = createServer(async (req, res) => {
      const partes: Buffer[] = [];
      for await (const p of req) partes.push(p as Buffer);
      const texto = Buffer.concat(partes).toString();
      await gateway.tratar(req, res, texto ? JSON.parse(texto) : undefined);
    });
    await new Promise<void>((pronto) => http!.listen(0, "127.0.0.1", pronto));
    const registro = comRegistro();
    process.env.ACP_FALSO_GRAVA = "1";
    const loja = pastaTemporaria();
    writeFileSync(join(loja, "totais.py"), "total = 0\n");
    const permissoes = criarPermissoes(pastaTemporaria(), pastaTemporaria());
    permissoes.autorizar(loja, true, true);
    const armazem = armazemDeTeste();
    const r0 = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r0.revisoes.tarefas ?? 0, valor: [tarefa] }]);
    const ia = criarIa({ armazem, catalogo, cofre: criarCofre(pastaTemporaria(), "arquivo"), permissoes, pastaSaidas: pastaTemporaria(), gateway, esperas: [0] });
    // O comando é a "chave": o hub testa (sem mandar pedido) e guarda em partes.
    const conexao = await ia.conectar("acp", `"${process.execPath}" ${join(import.meta.dirname, "acp-falso.mjs")}`);
    const rodar = async () => {
      let n = 0;
      armazem.transacao((r) => {
        const t = r.espaco.tarefas[0]!;
        const ctx: ContextoVida = { agora: new Date(), novoId: () => `id-${++n}`, catalogo, tarefa: t, caderno: r.espaco.caderno };
        return { vidas: { [tarefa.id]: receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "O total está errado.") }, resultado: undefined };
      });
      await Promise.all(ia.rodar());
      return armazem.retrato().vidas[tarefa.id]!.eventos;
    };
    return { ia, gateway, registro, loja, conexao, rodar };
  }

  it("conecta pelo comando, faz a etapa na pasta de código com as regras do hub, e cada ação vira um cartão", async () => {
    const { ia, gateway, registro, loja, conexao, rodar } = await hubComAgente(CODIGO);
    try {
      expect(conexao.teste).toMatchObject({ respondeu: "Agente de Mentira 0.1", ferramentas: true });
      const eventos = await rodar();

      const entrega = eventos.find((e) => e.tipo === "entrega");
      expect(entrega?.texto).toContain("Editei o total.");
      const cartoes = eventos.filter((e) => e.tipo === "ferramenta");
      expect(cartoes.map((e) => e.texto.split("\n")[0])).toEqual(["Leu vendas.csv", "Editou totais.py", "Rodou `npm test` (sem pedir ao hub)"]);
      expect(cartoes[1]!.dados).toMatchObject({ ferramenta: "editar_codigo", propria: "acp.edit", ok: true, mais: 2, menos: 1 });
      expect(cartoes[2]!.dados).toMatchObject({ ferramenta: "terminal", propria: "acp.execute", saida: "1 passou" });

      // O agente trabalhou na pasta de código liberada, com as ferramentas do hub pelo MCP.
      const novo = recebido(registro).filter((x) => x.method === "session/new").at(-1)!;
      expect(novo).toMatchObject({ params: { cwd: loja, mcpServers: [{ type: "http", name: "hubagentes" }] } });
      expect(gateway.abertos()).toBe(0);

      // A cópia de antes (Etapa 33): o que ele mudou dá para desfazer.
      expect(readFileSync(join(loja, "totais.py"), "utf8")).toBe("total = sum(linhas)\nprint(total)\n");
      const copia = eventos.find((e) => e.dados?.copia);
      expect(copia?.texto).toMatch(/mudou 2 arquivos .*Dá para desfazer/);
    } finally {
      ia.parar();
    }
  }, 30_000);

  it("numa etapa só de leitura, o hub nega a edição, e o que o agente gravou sem pedir ainda dá para desfazer", async () => {
    const { ia, rodar, loja } = await hubComAgente(comReceita("revisor-qualidade"));
    try {
      const eventos = await rodar();
      expect(eventos.find((e) => e.tipo === "entrega")?.texto).toContain("Não deixaram editar.");
      expect(readFileSync(join(loja, "totais.py"), "utf8")).toBe("total = 0\n");
      // O log dos testes foi gravado sem pedir: a pasta de trabalho do agente entra na cópia mesmo
      // sem ferramenta de escrita na etapa (como a do Codex).
      expect(readFileSync(join(loja, "testes.log"), "utf8")).toBe("1 passou\n");
      const copia = eventos.find((e) => e.dados?.copia);
      expect(copia?.texto).toMatch(/mudou 1 arquivo .*Dá para desfazer/);
    } finally {
      ia.parar();
    }
  }, 30_000);
});
