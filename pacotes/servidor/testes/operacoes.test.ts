import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fluxoDoModelo, modeloDeCorrecao, type Tarefa, type Vida } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import type { Armazem } from "../src/armazem";
import { criarCofre } from "../src/cofre";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { criarOperador, type ResultadoDoComando } from "../src/operacoes";
import { criarPermissoes } from "../src/permissoes";
import { armazemDeTeste, catalogo, pastaTemporaria, TAREFA } from "./apoio";

/** O hub com a tarefa de correção e uma pasta de repositório autorizada como código. */
function ambiente() {
  const armazem = armazemDeTeste();
  const casa = pastaTemporaria();
  const repo = join(casa, "loja");
  mkdirSync(repo);
  const permissoes = criarPermissoes(join(casa, ".dados"), casa);
  permissoes.autorizar(repo, true, true);
  const r = armazem.retrato();
  const correcao: Tarefa = {
    id: "corrigir",
    nome: "Corrigir os testes de loja",
    descricao: "",
    agendamento: { tipo: "manual" },
    fuso: "America/Sao_Paulo",
    ativa: true,
    criada_em: new Date().toISOString(),
    fluxo: fluxoDoModelo(modeloDeCorrecao("loja", "npm test")),
  };
  armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: [TAREFA, correcao] }]);
  return { armazem, permissoes, repo, casa };
}

/** Um operador com git e comando de mentira, e um relógio que a gente avança. */
function operador(armazem: Armazem, permissoes: ReturnType<typeof criarPermissoes>) {
  const estado = { sha: "aaa111", resultado: { codigo: 0, saida: "ok 12 testes", ms: 1200 } as ResultadoDoComando, comandos: [] as { comando: string; pasta: string }[], agora: new Date("2026-12-01T10:00:00Z") };
  const op = criarOperador({
    armazem,
    catalogo,
    permissoes,
    agora: () => estado.agora,
    git: async (args) => (args[0] === "rev-parse" ? `${estado.sha}\n` : `${estado.sha.slice(0, 7)} conserta o carrinho (Ana)\n`),
    rodarComando: async (comando, pasta) => {
      estado.comandos.push({ comando, pasta });
      return estado.resultado;
    },
  });
  return { op, estado };
}

const eventos = (armazem: Armazem, id: string) => armazem.eventosDaOperacao(id, 50).reverse();
const vida = (armazem: Armazem, tarefa: string): Vida | undefined => armazem.retrato().vidas[tarefa];

describe("uma operação acompanha um repositório (o primeiro caso)", () => {
  function criar(armazem: Armazem, op: ReturnType<typeof operador>["op"], repo: string) {
    return op.criar({ nome: "Testes da loja", objetivo: "manter os testes passando", gatilho: { tipo: "commit", repositorio: repo }, acao: { tipo: "verificar", comando: "npm test", tarefa_se_falhar: "corrigir" } });
  }

  it("a primeira olhada só anota; um commit novo roda os testes sem IA; passou, só registra", async () => {
    const { armazem, permissoes, repo } = ambiente();
    const { op, estado } = operador(armazem, permissoes);
    const o = criar(armazem, op, repo);
    expect(o).toMatchObject({ id: "testes-da-loja", ativa: true });
    await op.conferir();
    expect(eventos(armazem, o.id)).toEqual([]);
    expect(estado.comandos).toEqual([]);

    estado.sha = "bbb222";
    await op.conferir();
    const ev = eventos(armazem, o.id);
    expect(ev.map((e) => e.tipo)).toEqual(["gatilho", "verificacao"]);
    expect(ev[0]!.texto).toBe(`Commit novo em ${repo}: bbb222 conserta o carrinho (Ana)`);
    expect(ev[1]!.texto).toMatch(/^`npm test` passou em 1 s\. Nenhuma IA foi chamada\.$/);
    expect(estado.comandos).toEqual([{ comando: "npm test", pasta: repo }]);
    // Nenhuma chamada de IA, e a tarefa de correção não rodou.
    expect((armazem.db.prepare("SELECT COUNT(*) AS n FROM uso").get() as { n: number }).n).toBe(0);
    expect(vida(armazem, "corrigir")?.rodadas ?? []).toEqual([]);

    await op.conferir(); // o mesmo commit não volta
    expect(eventos(armazem, o.id)).toHaveLength(2);
  });

  it("falhou: a tarefa de correção começa com a saída; quando ela termina, os testes rodam de novo", async () => {
    const { armazem, permissoes, repo } = ambiente();
    const { op, estado } = operador(armazem, permissoes);
    const o = criar(armazem, op, repo);
    await op.conferir();
    estado.sha = "ccc333";
    estado.resultado = { codigo: 1, saida: "FAIL carrinho.test.ts\n  esperado 3, veio 2", ms: 900 };
    await op.conferir();
    const v = vida(armazem, "corrigir")!;
    expect(v.rodadas[0]).toMatchObject({ gatilho: "operacao", estado: "em_andamento" });
    const material = v.eventos.find((e) => e.tipo === "entrada")!.texto;
    expect(material).toContain('O gatilho "Testes da loja" disparou (objetivo: manter os testes passando).');
    expect(material).toContain("FAIL carrinho.test.ts");
    expect(v.eventos.find((e) => e.tipo === "execucao_iniciada")?.texto).toBe('Execução #1, pelo gatilho "Testes da loja".');
    // A operação não é uma IA conectada: a IA da equipe pega as etapas (nada de "via").
    expect(v.eventos.some((e) => e.dados?.via)).toBe(false);
    expect(eventos(armazem, o.id).map((e) => e.tipo)).toEqual(["gatilho", "verificacao", "acao"]);

    // A pessoa aprovou e a correção terminou: a operação verifica de novo.
    estado.agora = new Date("2026-12-01T10:30:00Z");
    armazem.transacao((r) => {
      const atual = r.vidas.corrigir!;
      return { vidas: { corrigir: { ...atual, eventos: [...atual.eventos, { id: "fim", em: estado.agora.toISOString(), tipo: "concluida", autor: "sistema", texto: "Concluída." }] } }, resultado: undefined };
    });
    estado.resultado = { codigo: 0, saida: "ok", ms: 800 };
    await op.conferir();
    const ultimo = eventos(armazem, o.id).at(-1)!;
    expect(ultimo).toMatchObject({ tipo: "verificacao", dados: expect.objectContaining({ ok: true, depois_da_correcao: true }) });
    expect(ultimo.texto).toMatch(/^Depois da correção, `npm test` passou/);
  });

  it("sem a pasta marcada como projeto de código, a operação não roda o comando e diz por quê", async () => {
    const { armazem, permissoes, repo } = ambiente();
    permissoes.autorizar(repo, true, false);
    const { op, estado } = operador(armazem, permissoes);
    const o = criar(armazem, op, repo);
    await op.conferir();
    estado.sha = "ddd444";
    await op.conferir();
    expect(estado.comandos).toEqual([]);
    expect(eventos(armazem, o.id).at(-1)).toMatchObject({ tipo: "erro", texto: expect.stringContaining("projeto de código") });
  });
});

describe("os outros gatilhos e as regras", () => {
  it("arquivo: só o que combina com o padrão; a janela junta os eventos numa ação só", async () => {
    const { armazem, permissoes, casa } = ambiente();
    const entrada = join(casa, "Entrada");
    mkdirSync(entrada);
    permissoes.autorizar(entrada, false);
    writeFileSync(join(entrada, "velho.csv"), "a");
    const { op, estado } = operador(armazem, permissoes);
    const o = op.criar({ nome: "Pedidos novos", gatilho: { tipo: "arquivo", pasta: entrada, padrao: "*.csv" }, acao: { tipo: "tarefa", tarefa: TAREFA.id }, janela_segundos: 60 });
    await op.conferir();
    writeFileSync(join(entrada, "pedido-1.csv"), "1");
    writeFileSync(join(entrada, "nota.txt"), "x");
    await op.conferir();
    expect(eventos(armazem, o.id).map((e) => e.texto)).toEqual([expect.stringMatching(/^Arquivo novo: .*pedido-1\.csv/)]);
    expect(vida(armazem, TAREFA.id)?.rodadas ?? []).toEqual([]); // a janela ainda está aberta
    writeFileSync(join(entrada, "pedido-2.csv"), "2");
    await op.conferir();
    estado.agora = new Date("2026-12-01T10:01:30Z");
    await op.conferir();
    const v = vida(armazem, TAREFA.id)!;
    expect(v.rodadas).toHaveLength(1);
    const material = v.eventos.find((e) => e.tipo === "entrada")!.texto;
    expect(material).toMatch(/pedido-1\.csv[\s\S]*pedido-2\.csv/);
    expect(material).not.toContain("nota.txt");
  });

  it("execução: quando outra tarefa termina, roda a ação; com a execução da ação aberta, pula", async () => {
    const { armazem, permissoes } = ambiente();
    const { op, estado } = operador(armazem, permissoes);
    const o = op.criar({ nome: "Depois da correção", gatilho: { tipo: "execucao", tarefa: "corrigir", quando: "concluida" }, acao: { tipo: "tarefa", tarefa: TAREFA.id } });
    await op.conferir();
    const terminar = (id: string, em: string, erro = false) =>
      armazem.transacao((r) => {
        const v = r.vidas.corrigir ?? { eventos: [], rodadas: [] };
        const novos = [...(erro ? [{ id: `${id}-erro`, em, tipo: "erro" as const, autor: "sistema", texto: "Falhou.", execucao_id: id }] : []), { id: `${id}-fim`, em, tipo: "concluida" as const, autor: "sistema", texto: "Concluída.", execucao_id: id }];
        return { vidas: { corrigir: { ...v, eventos: [...v.eventos, ...novos] } }, resultado: undefined };
      });
    terminar("x1", "2026-12-01T11:00:00.000Z", true); // com falha: "concluida" não conta
    await op.conferir();
    expect(vida(armazem, TAREFA.id)?.rodadas ?? []).toEqual([]);
    terminar("x2", "2026-12-01T11:05:00.000Z");
    await op.conferir();
    expect(vida(armazem, TAREFA.id)!.rodadas).toHaveLength(1);
    terminar("x3", "2026-12-01T11:10:00.000Z");
    await op.conferir();
    expect(eventos(armazem, o.id).at(-1)).toMatchObject({ tipo: "pulado", texto: expect.stringContaining("ainda tem a execução #1 aberta") });
    void estado;
  });

  it("pausada não dispara; ao retomar, o que aconteceu na pausa não dispara", async () => {
    const { armazem, permissoes, repo } = ambiente();
    const { op, estado } = operador(armazem, permissoes);
    const o = op.criar({ nome: "Repo", gatilho: { tipo: "commit", repositorio: repo }, acao: { tipo: "verificar", comando: "npm test" } });
    await op.conferir();
    op.ativar(o.id, false);
    estado.sha = "eee555";
    await op.conferir();
    expect(estado.comandos).toEqual([]);
    op.ativar(o.id, true);
    await op.conferir(); // o marcador recomeça: o commit da pausa vira a base
    expect(estado.comandos).toEqual([]);
    estado.sha = "fff666";
    await op.conferir();
    expect(estado.comandos).toHaveLength(1);
    expect(eventos(armazem, o.id).map((e) => e.tipo)).toEqual(["pausada", "ativada", "gatilho", "verificacao"]);
  });

  it("limite: falhas demais em 24 horas disparam, no máximo uma vez por dia", async () => {
    const { armazem, permissoes } = ambiente();
    const { op, estado } = operador(armazem, permissoes);
    const o = op.criar({ nome: "Falhas", gatilho: { tipo: "limite", falhas_acima_de: 2 }, acao: { tipo: "tarefa", tarefa: TAREFA.id } });
    const falha = () =>
      armazem.registrarUso({ em: estado.agora.toISOString(), tarefa_id: "x", provedor: "groq", modelo: "m", tokens_entrada: 0, tokens_saida: 0, ms: 1, ferramentas: 0, ok: false });
    falha();
    falha();
    await op.conferir();
    expect(eventos(armazem, o.id)).toEqual([]);
    falha();
    await op.conferir();
    expect(eventos(armazem, o.id).map((e) => e.tipo)).toEqual(["gatilho", "acao"]);
    falha();
    await op.conferir();
    expect(eventos(armazem, o.id)).toHaveLength(2);
  });

  it("uma operação incompleta é recusada com o motivo", () => {
    const { armazem, permissoes } = ambiente();
    const { op } = operador(armazem, permissoes);
    expect(() => op.criar({ nome: "Ruim", gatilho: { tipo: "commit", repositorio: "" }, acao: { tipo: "tarefa", tarefa: TAREFA.id } } as never)).toThrow(/não está completa/);
  });
});

const abertos: ServidorHub[] = [];
afterEach(async () => {
  await Promise.all(abertos.splice(0).map((s) => s.fechar()));
});

describe("as rotas das operações", () => {
  it("cria, lista com os textos, os eventos, o gasto e as tarefas que começam sozinhas; pausa e remove", async () => {
    const { armazem, permissoes, repo } = ambiente();
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: r.espaco.tarefas.map((t) => (t.id === TAREFA.id ? { ...t, agendamento: { tipo: "semanal", dias: ["seg"], hora: "09:00" } } : t)) }]);
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), permissoes, cofre: criarCofre(pastaTemporaria(), "arquivo") });
    abertos.push(hub);
    const post = (c: string, corpo: unknown = {}) => fetch(`${hub.url}${c}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const criada = (await (await post("/api/operacoes", { nome: "Testes", gatilho: { tipo: "commit", repositorio: repo }, acao: { tipo: "verificar", comando: "npm test", tarefa_se_falhar: "corrigir" } })).json()) as { operacao: { id: string } };
    expect(criada.operacao.id).toBe("testes");
    expect((await post("/api/operacoes", { nome: "Ruim" })).status).toBe(400);
    const lista = (await (await fetch(`${hub.url}/api/operacoes`)).json()) as {
      operacoes: { gatilho_texto: string; acao_texto: string; texto_na_tarefa: string; tarefa_id: string | null; gasto: { chamadas: number }; eventos: unknown[] }[];
      tarefas: { tarefa_id: string; quando: string | null; gatilhos: string[] }[];
      soltos: string[];
    };
    expect(lista.operacoes[0]).toMatchObject({
      gatilho_texto: `Commit novo em ${repo}`,
      acao_texto: 'Roda `npm test` sem IA; se falhar, "Corrigir os testes de loja"',
      texto_na_tarefa: `Commit novo em ${repo}: antes, roda \`npm test\` sem IA e só começa se falhar`,
      tarefa_id: "corrigir",
      gasto: { chamadas: 0 },
    });
    // Etapa 38: a agendada (pelo horário) e a de correção (pelo gatilho), na ordem das tarefas.
    expect(lista.tarefas).toEqual([
      expect.objectContaining({ tarefa_id: TAREFA.id, quando: "Toda seg às 09:00", gatilhos: [] }),
      expect.objectContaining({ tarefa_id: "corrigir", quando: null, gatilhos: ["testes"] }),
    ]);
    expect(lista.soltos).toEqual([]);
    // Sem nome, o gatilho criado na tarefa ganha o nome dele.
    const semNome = (await (await post("/api/operacoes", { gatilho: { tipo: "execucao", tarefa: "corrigir" }, acao: { tipo: "tarefa", tarefa: TAREFA.id } })).json()) as { operacao: { id: string; nome: string } };
    expect(semNome.operacao.nome).toBe('Depois de "Corrigir os testes de loja"');
    expect((await post(`/api/operacoes/${semNome.operacao.id}/remover`)).status).toBe(200);
    expect((await post("/api/operacoes/testes/pausar")).status).toBe(200);
    expect(armazem.retrato().espaco.operacoes[0]!.ativa).toBe(false);
    expect((await post("/api/operacoes/testes/remover")).status).toBe(200);
    expect(armazem.retrato().espaco.operacoes).toEqual([]);
  });
});

describe("com o git de verdade", () => {
  it("lê o commit novo de um repositório de verdade", async () => {
    const { execFileSync } = await import("node:child_process");
    const { armazem, permissoes, repo } = ambiente();
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, env: { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x" } });
    try {
      git("init", "-q");
    } catch {
      return; // sem git neste computador
    }
    writeFileSync(join(repo, "a.txt"), "1");
    git("add", ".");
    git("commit", "-qm", "primeiro");
    const comandos: string[] = [];
    const op = criarOperador({ armazem, catalogo, permissoes, rodarComando: async (c) => (comandos.push(c), { codigo: 0, saida: "ok", ms: 5 }) });
    const o = op.criar({ nome: "Repo real", gatilho: { tipo: "commit", repositorio: repo }, acao: { tipo: "verificar", comando: "npm test" } });
    await op.conferir();
    writeFileSync(join(repo, "a.txt"), "2");
    git("commit", "-qam", "conserta o total");
    await op.conferir();
    expect(armazem.eventosDaOperacao(o.id).at(-1)?.texto).toMatch(/^Commit novo em .*: [0-9a-f]{7} conserta o total \(Ana\)$/);
    expect(comandos).toEqual(["npm test"]);
  });
});

describe("Etapa 38: o gatilho mora na tarefa", () => {
  it("sem nome, o gatilho se chama pelo que ele é; com a tarefa pausada, ele não começa a execução", async () => {
    const { armazem, permissoes } = ambiente();
    const { op } = operador(armazem, permissoes);
    const o = op.criar({ gatilho: { tipo: "execucao", tarefa: "corrigir", quando: "qualquer" }, acao: { tipo: "tarefa", tarefa: TAREFA.id } });
    expect(o.nome).toBe('Depois de "Corrigir os testes de loja"');
    await op.conferir(); // a primeira olhada só anota
    const r = armazem.retrato();
    armazem.aplicar([{ secao: "tarefas", base: r.revisoes.tarefas ?? 0, valor: r.espaco.tarefas.map((t) => (t.id === TAREFA.id ? { ...t, ativa: false } : t)) }]);
    armazem.transacao(() => ({
      vidas: { corrigir: { eventos: [{ id: "f1", em: "2026-12-01T11:00:00.000Z", tipo: "concluida" as const, autor: "sistema", texto: "Concluída.", execucao_id: "x1" }], rodadas: [] } },
      resultado: undefined,
    }));
    await op.conferir();
    expect(vida(armazem, TAREFA.id)?.rodadas ?? []).toEqual([]);
    expect(eventos(armazem, o.id).at(-1)).toMatchObject({ tipo: "pulado", texto: `"${TAREFA.nome}" está pausada: o gatilho não começou a execução.` });
  });

  it("a pasta do gatilho ganha só leitura, e só se ainda não estava liberada", async () => {
    const { armazem, permissoes, repo, casa } = ambiente();
    const pedidos = join(casa, "pedidos");
    mkdirSync(pedidos);
    const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), permissoes, cofre: criarCofre(pastaTemporaria(), "arquivo") });
    abertos.push(hub);
    const post = (c: string, corpo: unknown) => fetch(`${hub.url}${c}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    expect((await post("/api/permissoes/pastas", { caminho: pedidos, se_faltar: true })).status).toBe(200);
    expect((await post("/api/permissoes/pastas", { caminho: repo, se_faltar: true })).status).toBe(200);
    const pastas = permissoes.pastas();
    expect(pastas.find((p) => p.caminho.endsWith("pedidos"))).toMatchObject({ escrita: false });
    // O repositório já era projeto de código: continua (autorizar de novo tiraria a escrita).
    expect(pastas.find((p) => p.caminho.endsWith("loja"))).toMatchObject({ escrita: true, codigo: true });
  });
});
