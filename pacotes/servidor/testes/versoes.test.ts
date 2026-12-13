import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { VERSAO } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { Armazem, FORMATO_DO_BANCO } from "../src/armazem";
import { type EstadoAtualizacao, iniciarServidor, type ServidorHub } from "../src/http";
import { armazemDeTeste, catalogo } from "./apoio";
import { pastaTemporaria } from "./apoio";

const formato = (a: Armazem) => (a.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
const versaoGravada = (a: Armazem) => (a.db.prepare("SELECT valor FROM meta WHERE chave = 'versao_app'").get() as { valor: string }).valor;
const copias = (pasta: string) => {
  try {
    return readdirSync(join(pasta, "backups"));
  } catch {
    return [];
  }
};

describe("versões dos dados (D46)", () => {
  it("banco novo: já no formato atual, com a versão do app, sem cópia de segurança", () => {
    const pasta = pastaTemporaria();
    const a = new Armazem(pasta);
    expect(formato(a)).toBe(FORMATO_DO_BANCO);
    expect(versaoGravada(a)).toBe(VERSAO);
    expect(copias(pasta)).toEqual([]);
    a.db.close();
  });

  it("dados de uma versão anterior (ou de antes da D46): cópia antes, migração, e os dados continuam lá", () => {
    const pasta = pastaTemporaria();
    const a = new Armazem(pasta);
    a.substituir({ versao: 2, caderno: { empresa: "Papelaria Moema" } as never, agentes: [], tarefas: [] });
    a.db.exec("PRAGMA user_version = 0");
    a.db.prepare("UPDATE meta SET valor = '0.1.0' WHERE chave = 'versao_app'").run();
    a.db.close();
    const b = new Armazem(pasta);
    expect(formato(b)).toBe(FORMATO_DO_BANCO);
    expect(versaoGravada(b)).toBe(VERSAO);
    expect(copias(pasta)).toEqual([expect.stringMatching(/^espaco-0\.1\.0-.*\.db$/)]);
    expect(b.retrato().espaco.caderno.empresa).toBe("Papelaria Moema");
    // A cópia é um banco de verdade, com os dados de antes.
    const copia = new DatabaseSync(join(pasta, "backups", copias(pasta)[0]!), { readOnly: true });
    const caderno = copia.prepare("SELECT valor FROM secoes WHERE nome = 'caderno'").get() as { valor: string };
    expect(JSON.parse(caderno.valor).empresa).toBe("Papelaria Moema");
    copia.close();
    b.db.close();
  });

  it("D82: dados com agentes (formato 7) passam para partes, com a cópia antes", () => {
    const pasta = pastaTemporaria();
    const a = new Armazem(pasta);
    const escrever = a.db.prepare("INSERT OR REPLACE INTO secoes (nome, rev, valor) VALUES (?, ?, ?)");
    const agentes = [
      {
        id: "a1",
        arquetipo: "assistente-geral",
        nome: "Dot",
        tom: { formalidade: "alta" },
        respostas: { contexto: "Papelaria de bairro" },
        regras: [{ tipo: "nunca", texto: "Prometer prazo" }],
        autonomia: "reativo",
        motor: { provedor: "groq", modelo: "m" },
      },
    ];
    const tarefa = {
      id: "t1",
      nome: "Resumo",
      agendamento: { tipo: "manual" },
      ativa: true,
      criada_em: "2026-12-01T10:00:00.000Z",
      fluxo: {
        nos: [
          { id: "in", tipo: "entrada", rotulo: "Pedido" },
          { id: "p1", tipo: "agente", agente_id: "a1", tarefa: "Resumir o pedido" },
          { id: "out", tipo: "saida", rotulo: "Resumo", formato: "texto" },
        ],
        ligacoes: [
          { de: "in", para: "p1" },
          { de: "p1", para: "out" },
        ],
      },
    };
    escrever.run("agentes", 1, JSON.stringify(agentes));
    escrever.run("caderno", 1, JSON.stringify({ empresa: "Papelaria Moema", sobre: "", pontos_chave: [], regras: [], glossario: [], documentos: [] }));
    escrever.run("tarefas", 1, JSON.stringify([tarefa]));
    escrever.run("vidas/t1", 1, JSON.stringify({ eventos: [{ id: "e1", em: "2026-12-01T10:05:00.000Z", tipo: "entrega", autor: "a1", texto: "Feito." }], rodadas: [] }));
    escrever.run("operacoes", 1, JSON.stringify([{ id: "o1", nome: "Toda manhã", dono: "a1" }]));
    a.db.exec("PRAGMA user_version = 7");
    a.db.close();

    const b = new Armazem(pasta);
    expect(formato(b)).toBe(FORMATO_DO_BANCO);
    expect(copias(pasta)).toHaveLength(1);
    expect(b.db.prepare("SELECT COUNT(*) AS n FROM secoes WHERE nome = 'agentes'").get()).toEqual({ n: 0 });
    const r = b.retrato();
    const nova = r.espaco.tarefas[0]!;
    expect(nova.fluxo.nos[1]).toEqual({ id: "p1", tipo: "parte", receita: "assistente-geral", instrucoes: "Resumir o pedido", motor: { provedor: "groq", modelo: "m" } });
    expect(nova.autonomia).toBe("reativo");
    expect(r.espaco.caderno.tom).toEqual({ formalidade: "alta" });
    expect(r.espaco.caderno.regras).toEqual([{ tipo: "nunca", texto: "Prometer prazo" }]);
    expect(r.espaco.caderno.respostas).toEqual({ "assistente-geral": { contexto: "Papelaria de bairro" } });
    expect(r.vidas.t1!.eventos[0]!.autor).toBe("assistente-geral");
    expect(r.espaco.operacoes[0]).not.toHaveProperty("dono");
    // A cópia guarda os agentes de antes, como estavam.
    const copia = new DatabaseSync(join(pasta, "backups", copias(pasta)[0]!), { readOnly: true });
    expect(JSON.parse((copia.prepare("SELECT valor FROM secoes WHERE nome = 'agentes'").get() as { valor: string }).valor)[0].nome).toBe("Dot");
    copia.close();
    b.db.close();
  });

  it("guarda só as 5 cópias mais novas", () => {
    const pasta = pastaTemporaria();
    new Armazem(pasta).db.close();
    for (let i = 0; i < 7; i++) {
      const a = new Armazem(pasta);
      a.db.prepare("UPDATE meta SET valor = ? WHERE chave = 'versao_app'").run(`0.1.${i}`);
      a.db.close();
    }
    new Armazem(pasta).db.close();
    expect(copias(pasta).filter((n) => n.endsWith(".db"))).toHaveLength(5);
  });

  it("dados de uma versão mais nova: recusa, com o que fazer, e não mexe em nada", () => {
    const pasta = pastaTemporaria();
    const a = new Armazem(pasta);
    a.db.exec(`PRAGMA user_version = ${FORMATO_DO_BANCO + 1}`);
    a.db.close();
    expect(() => new Armazem(pasta)).toThrow(/versão mais nova do HUD de Criação .*Atualize o HUD de Criação\. Nada foi mexido\./);
    expect(copias(pasta)).toEqual([]);
  });
});

describe("a atualização do app, pelo hub (D46)", () => {
  const abertos: ServidorHub[] = [];
  afterEach(async () => {
    for (const h of abertos.splice(0)) await h.fechar();
  });

  it("fora do app desktop, não há atualização (atualiza-se pelo git)", async () => {
    const hub = await iniciarServidor({ armazem: armazemDeTeste(), catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria() });
    abertos.push(hub);
    expect(await (await fetch(`${hub.url}/api/atualizacao`)).json()).toMatchObject({ disponivel: false, versao_atual: VERSAO, canal: "beta" });
  });

  it("procurar pede ao app; instalar só com a versão pronta, e então o app instala", async () => {
    let estado: EstadoAtualizacao = { estado: "baixando", versao: "0.2.0-beta.2", progresso: 40 };
    let procurou = 0;
    let instalou = 0;
    const hub = await iniciarServidor({
      armazem: armazemDeTeste(),
      catalogo,
      porta: 0,
      agendar: false,
      pastaSaidas: pastaTemporaria(),
      atualizacao: { estado: () => estado, procurar: async () => void procurou++, instalar: () => void instalou++ },
    });
    abertos.push(hub);
    const post = (acao: string) => fetch(`${hub.url}/api/atualizacao/${acao}`, { method: "POST" });
    expect(await (await fetch(`${hub.url}/api/atualizacao`)).json()).toMatchObject({ disponivel: true, estado: "baixando", versao: "0.2.0-beta.2", progresso: 40 });
    await post("procurar");
    expect(procurou).toBe(1);
    const cedo = await post("instalar");
    expect(cedo.status).toBe(409);
    expect(instalou).toBe(0);
    estado = { estado: "pronta", versao: "0.2.0-beta.2" };
    expect((await post("instalar")).status).toBe(200);
    await new Promise((pronto) => setTimeout(pronto, 400));
    expect(instalou).toBe(1);
  });
});

