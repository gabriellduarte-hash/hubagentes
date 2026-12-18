/**
 * Armazém do hub: um banco SQLite (~/.hubagentes/espaco.db, etapa 4) que o HUD, o servidor
 * HTTP e o processo MCP (stdio) compartilham.
 *
 * - Cada seção (caderno, tarefas, projetos, operações, a vida de cada tarefa) é um documento com revisão.
 *   Quem escreve diz em qual revisão se baseou; se outra pessoa mudou a seção nesse meio-tempo,
 *   a escrita daquela seção é recusada (conflito) e quem escreveu recebe a versão atual.
 * - Dois processos podem escrever ao mesmo tempo (o servidor e o MCP aberto por uma IA): cada
 *   escrita é uma transação do SQLite (modo WAL), e quem chega depois espera até 5 s.
 * - Só as seções que mudaram são gravadas (antes, o arquivo inteiro era reescrito).
 * - Na primeira vez, o espaco.json de antes é importado e guardado como espaco.json.migrado.
 *
 * Usa o SQLite que já vem no Node (`node:sqlite`): sem módulo nativo para compilar (D23).
 *
 * Versões (D46): o formato do banco é numerado (`PRAGMA user_version`). Ao abrir:
 * - dados de uma versão mais nova do que este hub entende: recusa, sem mexer em nada;
 * - mudou a versão do app, ou o formato precisa migrar: primeiro uma cópia de segurança em
 *   `<dados>/backups` (as 5 últimas ficam), depois as migrações em ordem, numa transação;
 * - a versão do app que abriu por último fica no `meta` (versao_app).
 * O conteúdo de cada seção (JSON) se ajusta pelos esquemas do núcleo (campos novos com padrão).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Envio } from "./envios";
import {
  agentesAntigos,
  type Caderno,
  type ConversaSolta,
  ErroHub,
  Espaco,
  type EventoDaOperacao,
  type MensagemGuardada,
  migrarCaderno,
  migrarEspaco,
  migrarOperacao,
  migrarTarefa,
  migrarVida,
  type Operacao,
  type Projeto,
  type Tarefa,
  type TipoDeEventoDaOperacao,
  VERSAO,
  Vida,
} from "@hubagentes/nucleo";

/**
 * D82: as seções guardadas com agentes passam para o formato sem agentes. Os ajustes de cada
 * agente vão para o caderno, os blocos viram partes, o autor dos eventos vira a receita, as
 * operações perdem o dono, e a seção "agentes" sai. A cópia de segurança é feita antes (D46).
 */
function tirarAgentes(db: DatabaseSync) {
  const linha = db.prepare("SELECT valor FROM secoes WHERE nome = 'agentes'").get() as { valor: string } | undefined;
  const agentes = agentesAntigos(linha ? JSON.parse(linha.valor) : []);
  const gravar = db.prepare("UPDATE secoes SET valor = ? WHERE nome = ?");
  for (const l of db.prepare("SELECT nome, valor FROM secoes").all() as { nome: string; valor: string }[]) {
    const valor = JSON.parse(l.valor) as unknown;
    let novo: unknown = valor;
    if (l.nome === "caderno") novo = migrarCaderno(valor, agentes);
    else if (l.nome === "tarefas" && Array.isArray(valor)) novo = valor.map((t) => migrarTarefa(t, agentes));
    else if (l.nome === "operacoes" && Array.isArray(valor)) novo = valor.map(migrarOperacao);
    else if (l.nome.startsWith("vidas/")) novo = migrarVida(valor, agentes);
    if (novo !== valor) gravar.run(JSON.stringify(novo), l.nome);
  }
  db.prepare("DELETE FROM secoes WHERE nome = 'agentes'").run();
}

/**
 * As mudanças de formato do banco, em ordem (D46). A 1 é a base (meta, secoes, uso), que o
 * CREATE TABLE IF NOT EXISTS já monta. Uma mudança nova entra no fim, com `para` = a anterior + 1.
 */
export const MIGRACOES: readonly { para: number; o_que: string; fazer: (db: DatabaseSync) => void }[] = [
  { para: 1, o_que: "base: meta, secoes e uso (etapa 4)", fazer: () => undefined },
  {
    para: 2,
    o_que: "a fila dos dados de uso (D48)",
    fazer: (db) =>
      db.exec(`CREATE TABLE IF NOT EXISTS telemetria (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        em TEXT NOT NULL,
        evento TEXT NOT NULL,
        dados TEXT NOT NULL,
        enviado INTEGER NOT NULL DEFAULT 0
      )`),
  },
  {
    para: 3,
    o_que: "o histórico pesquisável (Etapa 16): FTS5, ou uma tabela comum se o SQLite não tiver",
    fazer: (db) => {
      db.exec("CREATE TABLE IF NOT EXISTS historico_fontes (chave TEXT PRIMARY KEY, assinatura TEXT NOT NULL)");
      try {
        db.exec(
          `CREATE VIRTUAL TABLE IF NOT EXISTS historico USING fts5(
            titulo, texto, chave UNINDEXED, tipo UNINDEXED, tarefa_id UNINDEXED, projeto UNINDEXED, ref UNINDEXED, em UNINDEXED,
            tokenize = 'unicode61 remove_diacritics 2'
          )`,
        );
      } catch {
        // Um SQLite sem FTS5: a busca vira um LIKE (mais lenta, mesma resposta).
        db.exec("CREATE TABLE IF NOT EXISTS historico (titulo TEXT, texto TEXT, chave TEXT, tipo TEXT, tarefa_id TEXT, projeto TEXT, ref TEXT, em TEXT)");
      }
    },
  },
  {
    para: 4,
    o_que: "o uso do contexto em cada chamada (Etapa 17): tokens do pacote, janela da IA e cortes",
    fazer: (db) => {
      const colunas = new Set((db.prepare("PRAGMA table_info(uso)").all() as { name: string }[]).map((c) => c.name));
      for (const coluna of ["contexto", "janela", "cortes"]) {
        if (!colunas.has(coluna)) db.exec(`ALTER TABLE uso ADD COLUMN ${coluna} INTEGER NOT NULL DEFAULT 0`);
      }
    },
  },
  {
    para: 5,
    o_que: "os eventos das operações (Etapa 19)",
    fazer: (db) =>
      db.exec(`CREATE TABLE IF NOT EXISTS eventos_operacao (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operacao_id TEXT NOT NULL,
        em TEXT NOT NULL,
        tipo TEXT NOT NULL,
        texto TEXT NOT NULL,
        dados TEXT
      );
      CREATE INDEX IF NOT EXISTS eventos_operacao_op ON eventos_operacao (operacao_id, em);`),
  },
  {
    para: 6,
    o_que: "os pacotes instalados (Etapa 12): versões, dependências, permissões aprovadas e eventos",
    fazer: (db) =>
      db.exec(`CREATE TABLE IF NOT EXISTS pacotes (
        id TEXT PRIMARY KEY,
        tipo TEXT NOT NULL,
        nome TEXT NOT NULL,
        publicador TEXT NOT NULL,
        versao TEXT NOT NULL,
        estado TEXT NOT NULL,
        origem TEXT NOT NULL,
        caminho TEXT NOT NULL,
        chave TEXT,
        instalado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pacote_versoes (
        pacote_id TEXT NOT NULL,
        versao TEXT NOT NULL,
        origem TEXT NOT NULL,
        caminho TEXT NOT NULL,
        hash TEXT,
        chave TEXT,
        permissoes TEXT NOT NULL,
        instalada_em TEXT NOT NULL,
        PRIMARY KEY (pacote_id, versao)
      );
      CREATE TABLE IF NOT EXISTS pacote_dependencias (
        pacote_id TEXT NOT NULL,
        versao TEXT NOT NULL,
        tipo TEXT NOT NULL,
        dependencia TEXT NOT NULL,
        faixa TEXT NOT NULL,
        PRIMARY KEY (pacote_id, versao, dependencia)
      );
      CREATE TABLE IF NOT EXISTS pacote_permissoes (
        pacote_id TEXT NOT NULL,
        permissao TEXT NOT NULL,
        aprovada_em TEXT NOT NULL,
        PRIMARY KEY (pacote_id, permissao)
      );
      CREATE TABLE IF NOT EXISTS eventos_pacote (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pacote_id TEXT NOT NULL,
        em TEXT NOT NULL,
        acao TEXT NOT NULL,
        versao TEXT,
        texto TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS eventos_pacote_id ON eventos_pacote (pacote_id, em);`),
  },
  {
    para: 7,
    o_que: "os pacotes com código (Etapa 13): a confiança dada e quem usa as ferramentas",
    fazer: (db) =>
      db.exec(`CREATE TABLE IF NOT EXISTS pacote_codigo (
        pacote_id TEXT PRIMARY KEY,
        confiado_em TEXT NOT NULL,
        cargos TEXT,
        credenciais TEXT NOT NULL DEFAULT '[]'
      );`),
  },
  { para: 8, o_que: "D82: sem agentes (os ajustes vão para o caderno, os blocos viram partes)", fazer: tirarAgentes },
  {
    para: 9,
    o_que: "Etapa 33: os envios para fora, cada um com a chave e o estado (não sai duas vezes)",
    fazer: (db) =>
      db.exec(`CREATE TABLE IF NOT EXISTS envios (
        chave TEXT PRIMARY KEY,
        tarefa_id TEXT,
        execucao_id TEXT,
        no_id TEXT,
        tipo TEXT NOT NULL,
        destino TEXT NOT NULL,
        resumo TEXT NOT NULL,
        estado TEXT NOT NULL,
        processo TEXT NOT NULL,
        criado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL,
        detalhe TEXT
      );
      CREATE INDEX IF NOT EXISTS envios_execucao ON envios (execucao_id);`),
  },
  {
    para: 10,
    o_que: "Etapa 46: as conversas do início (perguntas e respostas fora das tarefas)",
    fazer: (db) =>
      db.exec(`CREATE TABLE IF NOT EXISTS conversas (
        id TEXT PRIMARY KEY,
        titulo TEXT NOT NULL,
        criada_em TEXT NOT NULL,
        atualizada_em TEXT NOT NULL,
        mensagens TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS conversas_atualizada ON conversas (atualizada_em);`),
  },
  {
    para: 11,
    o_que: "Etapa 48: a conversa na página de um projeto",
    fazer: (db) => {
      // Como as outras, pode rodar de novo sem estragar (a coluna só entra se faltar).
      const colunas = db.prepare("PRAGMA table_info(conversas)").all() as { name: string }[];
      if (!colunas.some((c) => c.name === "projeto")) db.exec("ALTER TABLE conversas ADD COLUMN projeto TEXT");
      db.exec("CREATE INDEX IF NOT EXISTS conversas_projeto ON conversas (projeto, atualizada_em)");
    },
  },
];
export const FORMATO_DO_BANCO = MIGRACOES.at(-1)!.para;
/** Etapa 46: quantas mensagens uma conversa do início guarda (as mais antigas saem). */
export const MENSAGENS_POR_CONVERSA = 200;

/** Uma conversa do início na lista (sem as mensagens). */
export interface ResumoDaConversa {
  id: string;
  titulo: string;
  criada_em: string;
  atualizada_em: string;
  /** Etapa 48: a do projeto (o id). */
  projeto?: string | undefined;
  mensagens: number;
}
const BACKUPS_GUARDADOS = 5;

export interface Secao<T> {
  rev: number;
  valor: T;
}

interface ArquivoHub {
  formato: 1;
  revisao: number;
  caderno: Secao<Caderno>;
  tarefas: Secao<Tarefa[]>;
  /** Etapa 15: os projetos. Só o hub escreve (o painel lê): criar mexe no disco e nas permissões. */
  projetos: Secao<Projeto[]>;
  /** Etapa 19: as operações. Só o hub escreve: o estado delas (o marcador) muda a cada conferida. */
  operacoes: Secao<Operacao[]>;
  vidas: Record<string, Secao<Vida>>;
}

/** O estado inteiro, como o HUD e as ferramentas leem. */
export interface Retrato {
  revisao: number;
  revisoes: Record<string, number>;
  espaco: { caderno: Caderno; tarefas: Tarefa[]; projetos: Projeto[]; operacoes: Operacao[] };
  vidas: Record<string, Vida>;
}

/** Uma seção mudada pelo HUD: "caderno", "tarefas" ou "vidas/<id da tarefa>" (os projetos, não). */
export interface Mudanca {
  secao: string;
  /** Revisão da seção em que a mudança se baseou (0 = a seção não existia). */
  base: number;
  /** Valor novo; null apaga (só para vidas). */
  valor: unknown;
}

export const PASTA_PADRAO = process.env.HUBAGENTES_DADOS ?? join(homedir(), ".hubagentes");

const cadernoVazio = (): Caderno => ({
  empresa: "",
  sobre: "",
  pontos_chave: [],
  regras: [],
  glossario: [],
  documentos: [],
  tom: {},
  respostas: {},
});

const arquivoVazio = (): ArquivoHub => ({
  formato: 1,
  revisao: 0,
  caderno: { rev: 0, valor: cadernoVazio() },
  tarefas: { rev: 0, valor: [] },
  projetos: { rev: 0, valor: [] },
  operacoes: { rev: 0, valor: [] },
  vidas: {},
});

// ─── checagens de forma ───
// O HUD manda rascunhos (nome vazio enquanto se digita, por exemplo), então aqui só
// conferimos a forma. As regras completas valem na hora de executar (diagnosticarPlanta).

const eObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const eTexto = (x: unknown) => typeof x === "string";

function formaCaderno(x: unknown): x is Caderno {
  return (
    eObjeto(x) &&
    eTexto(x.empresa) &&
    eTexto(x.sobre) &&
    Array.isArray(x.pontos_chave) &&
    Array.isArray(x.regras) &&
    Array.isArray(x.glossario) &&
    Array.isArray(x.documentos)
  );
}

function formaTarefas(x: unknown): x is Tarefa[] {
  return (
    Array.isArray(x) &&
    x.every(
      (t) =>
        eObjeto(t) &&
        eTexto(t.id) &&
        eTexto(t.nome) &&
        eObjeto(t.agendamento) &&
        eTexto(t.agendamento.tipo) &&
        typeof t.ativa === "boolean" &&
        eTexto(t.criada_em) &&
        eObjeto(t.fluxo) &&
        Array.isArray(t.fluxo.nos) &&
        Array.isArray(t.fluxo.ligacoes),
    )
  );
}

/** Um registro de consumo (etapa 4): uma chamada a um modelo. */
export interface RegistroUso {
  em: string;
  tarefa_id: string;
  execucao_id?: string | undefined;
  no_id?: string | undefined;
  provedor: string;
  modelo: string;
  tokens_entrada: number;
  tokens_saida: number;
  ms: number;
  ferramentas: number;
  ok: boolean;
  /** Etapa 17: os tokens estimados do pacote de contexto, a janela da IA e quantos pedaços foram cortados. */
  contexto?: number | undefined;
  janela?: number | undefined;
  cortes?: number | undefined;
}

type Linha = { nome: string; rev: number; valor: string };

export class Armazem {
  /** O banco (espaco.db). */
  readonly arquivo: string;
  readonly db: DatabaseSync;

  constructor(readonly pasta: string = PASTA_PADRAO) {
    mkdirSync(pasta, { recursive: true });
    this.arquivo = join(pasta, "espaco.db");
    const existia = existsSync(this.arquivo);
    this.db = new DatabaseSync(this.arquivo);
    this.db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    // D46: dados de um hub mais novo? Não mexe em nada.
    const formato = this.formato();
    if (formato > FORMATO_DO_BANCO) {
      this.db.close();
      throw new ErroHub(
        `Os dados em ${pasta} são de uma versão mais nova do HUD de Criação (formato ${formato}; esta versão, ${VERSAO}, lê até o ${FORMATO_DO_BANCO}). Atualize o HUD de Criação. Nada foi mexido.`,
      );
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS secoes (nome TEXT PRIMARY KEY, rev INTEGER NOT NULL, valor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS uso (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        em TEXT NOT NULL,
        tarefa_id TEXT NOT NULL,
        execucao_id TEXT,
        no_id TEXT,
        agente_id TEXT, -- de antes de D82 (sem uso)
        provedor TEXT NOT NULL,
        modelo TEXT NOT NULL,
        tokens_entrada INTEGER NOT NULL DEFAULT 0,
        tokens_saida INTEGER NOT NULL DEFAULT 0,
        ms INTEGER NOT NULL DEFAULT 0,
        ferramentas INTEGER NOT NULL DEFAULT 0,
        ok INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS uso_em ON uso (em);
    `);
    this.atualizarFormato(existia, formato);
    this.importarJsonAntigo();
  }

  /** O formato do banco (PRAGMA user_version; 0 = de antes da D46, ou novo). */
  private formato(): number {
    return (this.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  }

  /**
   * D46: se o app mudou de versão ou o formato precisa migrar, guarda uma cópia antes; depois
   * aplica as migrações que faltam, numa transação (outro processo pode estar abrindo junto).
   */
  private atualizarFormato(existia: boolean, formato: number) {
    const anterior = (this.db.prepare("SELECT valor FROM meta WHERE chave = 'versao_app'").get() as { valor: string } | undefined)?.valor;
    if (existia && (formato < FORMATO_DO_BANCO || (anterior !== undefined && anterior !== VERSAO))) {
      this.copiaDeSeguranca(anterior ?? `formato-${formato}`);
    }
    this.emTransacao(() => {
      const agora = this.formato();
      for (const m of MIGRACOES) if (m.para > agora) m.fazer(this.db);
      if (agora < FORMATO_DO_BANCO) this.db.exec(`PRAGMA user_version = ${FORMATO_DO_BANCO}`);
      this.db.prepare("INSERT OR REPLACE INTO meta (chave, valor) VALUES ('versao_app', ?)").run(VERSAO);
    });
  }

  /** Uma cópia do banco em <dados>/backups (VACUUM INTO: uma foto consistente, mesmo no modo WAL). */
  private copiaDeSeguranca(de: string) {
    const pasta = join(this.pasta, "backups");
    mkdirSync(pasta, { recursive: true });
    const quando = new Date().toISOString().replace(/[:.]/g, "-");
    const destino = join(pasta, `espaco-${de.replace(/[^\w.-]/g, "_")}-${quando}.db`);
    this.db.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
    const copias = readdirSync(pasta)
      .filter((n) => /^espaco-.*\.db$/.test(n))
      .map((n) => ({ n, em: statSync(join(pasta, n)).mtimeMs }))
      .sort((a, b) => b.em - a.em);
    for (const velha of copias.slice(BACKUPS_GUARDADOS)) rmSync(join(pasta, velha.n), { force: true });
  }

  /** O espaco.json de antes da etapa 4 vira o banco, uma vez só; o arquivo fica de backup. */
  private importarJsonAntigo() {
    const antigo = join(this.pasta, "espaco.json");
    if (!existsSync(antigo)) return;
    this.emTransacao(() => {
      const ja = (this.db.prepare("SELECT COUNT(*) AS n FROM secoes").get() as { n: number }).n;
      if (ja > 0 || !existsSync(antigo)) return;
      const dados = JSON.parse(readFileSync(antigo, "utf8")) as ArquivoHub;
      if (dados.formato !== 1) throw new ErroHub(`${antigo}: formato desconhecido.`);
      const antigos = dados as ArquivoHub & { agentes?: Secao<unknown> };
      this.escrever("caderno", dados.caderno);
      if (antigos.agentes) this.escrever("agentes", antigos.agentes);
      this.escrever("tarefas", dados.tarefas);
      for (const [id, secao] of Object.entries(dados.vidas)) this.escrever(`vidas/${id}`, secao);
      tirarAgentes(this.db);
      this.definirRevisao(dados.revisao);
    });
    if (existsSync(antigo)) renameSync(antigo, `${antigo}.migrado`);
  }

  /** Etapa 16: escrever várias linhas numa transação só (o índice do histórico). */
  emLote<T>(fazer: () => T): T {
    return this.emTransacao(fazer);
  }

  /** Uma escrita por vez, entre processos (o SQLite espera a vez até 5 s). */
  private emTransacao<T>(fazer: () => T): T {
    try {
      this.db.exec("BEGIN IMMEDIATE");
    } catch (erro) {
      if (/busy|locked/i.test(String((erro as Error).message))) throw new ErroHub("O banco do hub está ocupado por outro processo.");
      throw erro;
    }
    try {
      const resultado = fazer();
      this.db.exec("COMMIT");
      return resultado;
    } catch (erro) {
      this.db.exec("ROLLBACK");
      throw erro;
    }
  }

  private escrever(nome: string, secao: Secao<unknown>) {
    this.db.prepare("INSERT OR REPLACE INTO secoes (nome, rev, valor) VALUES (?, ?, ?)").run(nome, secao.rev, JSON.stringify(secao.valor));
  }

  private definirRevisao(revisao: number) {
    this.db.prepare("INSERT OR REPLACE INTO meta (chave, valor) VALUES ('revisao', ?)").run(String(revisao));
  }

  private lerArquivo(): ArquivoHub {
    const dados = arquivoVazio();
    dados.revisao = this.revisao();
    for (const l of this.db.prepare("SELECT nome, rev, valor FROM secoes").all() as Linha[]) {
      const valor = JSON.parse(l.valor) as never;
      // D82: o tom e as respostas entraram no caderno; um caderno de antes ganha os vazios.
      if (l.nome === "caderno") dados.caderno = { rev: l.rev, valor: { ...cadernoVazio(), ...(valor as object) } };
      else if (l.nome === "tarefas" || l.nome === "projetos" || l.nome === "operacoes") dados[l.nome] = { rev: l.rev, valor };
      else if (l.nome.startsWith("vidas/")) dados.vidas[l.nome.slice(6)] = { rev: l.rev, valor };
    }
    return dados;
  }

  private retratoDe(d: ArquivoHub): Retrato {
    const revisoes: Record<string, number> = { caderno: d.caderno.rev, tarefas: d.tarefas.rev, projetos: d.projetos.rev, operacoes: d.operacoes.rev };
    const vidas: Record<string, Vida> = {};
    for (const [id, s] of Object.entries(d.vidas)) {
      revisoes[`vidas/${id}`] = s.rev;
      vidas[id] = s.valor;
    }
    return {
      revisao: d.revisao,
      revisoes,
      espaco: { caderno: d.caderno.valor, tarefas: d.tarefas.valor, projetos: d.projetos.valor, operacoes: d.operacoes.valor },
      vidas,
    };
  }

  retrato(): Retrato {
    return this.retratoDe(this.lerArquivo());
  }

  /** Só a revisão geral (barato: para saber se algo mudou). */
  revisao(): number {
    const linha = this.db.prepare("SELECT valor FROM meta WHERE chave = 'revisao'").get() as { valor: string } | undefined;
    return Number(linha?.valor ?? 0);
  }

  /**
   * Transação das ferramentas e do agendador: lê o estado, decide, e grava as vidas
   * que mudaram. Tudo dentro de uma transação, então ninguém escreve no meio.
   */
  transacao<T>(fazer: (atual: Retrato) => { vidas?: Record<string, Vida>; resultado: T }): T {
    return this.emTransacao(() => {
      const dados = this.lerArquivo();
      const { vidas, resultado } = fazer(this.retratoDe(dados));
      const mudadas = Object.entries(vidas ?? {});
      if (mudadas.length) {
        let revisao = dados.revisao;
        for (const [id, vida] of mudadas) this.escrever(`vidas/${id}`, { rev: ++revisao, valor: vida });
        this.definirRevisao(revisao);
      }
      return resultado;
    });
  }

  /**
   * Etapa 15: muda os projetos (só o hub faz: criar mexe no disco e nas permissões). Devolver
   * `projetos` grava a seção; sem ela, nada muda.
   */
  alterarProjetos<T>(fazer: (atual: Retrato) => { projetos?: Projeto[]; resultado: T }): T {
    return this.emTransacao(() => {
      const dados = this.lerArquivo();
      const { projetos, resultado } = fazer(this.retratoDe(dados));
      if (projetos) {
        const revisao = dados.revisao + 1;
        this.escrever("projetos", { rev: revisao, valor: projetos });
        this.definirRevisao(revisao);
      }
      return resultado;
    });
  }

  /** Etapa 19: muda as operações (só o hub). Devolver `operacoes` grava; `silencioso` não sobe a revisão (o marcador). */
  alterarOperacoes<T>(fazer: (atual: Retrato) => { operacoes?: Operacao[]; resultado: T; silencioso?: boolean }): T {
    return this.emTransacao(() => {
      const dados = this.lerArquivo();
      const { operacoes, resultado, silencioso } = fazer(this.retratoDe(dados));
      if (operacoes) {
        const revisao = silencioso ? dados.operacoes.rev : dados.revisao + 1;
        this.escrever("operacoes", { rev: revisao, valor: operacoes });
        if (!silencioso) this.definirRevisao(revisao);
      }
      return resultado;
    });
  }

  /** Etapa 19: um evento de operação. Guarda 90 dias (questão 12 do plano). */
  registrarEventoDaOperacao(operacaoId: string, tipo: TipoDeEventoDaOperacao, texto: string, dados?: Record<string, unknown>, em = new Date()): void {
    this.db.prepare("INSERT INTO eventos_operacao (operacao_id, em, tipo, texto, dados) VALUES (?, ?, ?, ?, ?)").run(operacaoId, em.toISOString(), tipo, texto, dados ? JSON.stringify(dados) : null);
    const limite = new Date(em.getTime() - 90 * 24 * 3600_000).toISOString();
    this.db.prepare("DELETE FROM eventos_operacao WHERE em < ?").run(limite);
  }

  eventosDaOperacao(operacaoId: string, limite = 20): EventoDaOperacao[] {
    return (
      this.db.prepare("SELECT id, operacao_id, em, tipo, texto, dados FROM eventos_operacao WHERE operacao_id = ? ORDER BY id DESC LIMIT ?").all(operacaoId, limite) as {
        id: number;
        operacao_id: string;
        em: string;
        tipo: TipoDeEventoDaOperacao;
        texto: string;
        dados: string | null;
      }[]
    ).map((l) => ({ ...l, dados: l.dados ? (JSON.parse(l.dados) as Record<string, unknown>) : undefined })) as EventoDaOperacao[];
  }

  /** Etapa 19: o que as tarefas gastaram desde uma data (chamadas de IA e tokens), para o "quanto gastou". */
  gastoDasTarefas(tarefas: readonly string[], desde: string): { chamadas: number; tokens: number } {
    if (!tarefas.length) return { chamadas: 0, tokens: 0 };
    const l = this.db
      .prepare(`SELECT COUNT(*) AS chamadas, SUM(tokens_entrada + tokens_saida) AS tokens FROM uso WHERE em >= ? AND tarefa_id IN (${tarefas.map(() => "?").join(",")})`)
      .get(desde, ...tarefas) as { chamadas: number; tokens: number | null };
    return { chamadas: l.chamadas, tokens: l.tokens ?? 0 };
  }

  /** Mudanças vindas do HUD, seção a seção. Seção com revisão desatualizada vira conflito. */
  aplicar(mudancas: readonly Mudanca[]): { retrato: Retrato; conflitos: string[]; recusadas: string[] } {
    return this.emTransacao(() => {
      const dados = this.lerArquivo();
      const conflitos: string[] = [];
      const recusadas: string[] = [];
      let revisao = dados.revisao;

      for (const m of mudancas) {
        const atual =
          m.secao === "caderno" || m.secao === "tarefas"
            ? dados[m.secao].rev
            : m.secao.startsWith("vidas/")
              ? (dados.vidas[m.secao.slice(6)]?.rev ?? 0)
              : null;
        if (atual === null) {
          recusadas.push(m.secao);
          continue;
        }
        if (m.base !== atual) {
          conflitos.push(m.secao);
          continue;
        }

        if (m.secao === "caderno" && formaCaderno(m.valor)) {
          dados.caderno = { rev: ++revisao, valor: m.valor };
          this.escrever("caderno", dados.caderno);
        } else if (m.secao === "tarefas" && formaTarefas(m.valor)) {
          dados.tarefas = { rev: ++revisao, valor: m.valor };
          this.escrever("tarefas", dados.tarefas);
        } else if (m.secao.startsWith("vidas/")) {
          const id = m.secao.slice(6);
          if (m.valor === null) {
            delete dados.vidas[id];
            this.db.prepare("DELETE FROM secoes WHERE nome = ?").run(m.secao);
            revisao++;
          } else {
            const vida = Vida.safeParse(m.valor);
            if (!vida.success) {
              recusadas.push(m.secao);
              continue;
            }
            dados.vidas[id] = { rev: ++revisao, valor: vida.data };
            this.escrever(m.secao, dados.vidas[id]);
          }
        } else {
          recusadas.push(m.secao);
          continue;
        }
      }

      if (revisao !== dados.revisao) this.definirRevisao(revisao);
      dados.revisao = revisao;
      return { retrato: this.retratoDe(dados), conflitos, recusadas };
    });
  }

  /** Troca tudo por um espaço importado (as vidas começam vazias). */
  substituir(espaco: unknown): Retrato {
    // D82: um espaço exportado antes (com agentes) entra migrado.
    const valido = Espaco.parse(migrarEspaco(espaco));
    return this.emTransacao(() => {
      const rev = this.revisao() + 1;
      // Os projetos e as operações são deste computador (pastas daqui): o espaço importado não os troca.
      const { projetos, operacoes } = this.lerArquivo();
      this.db.exec("DELETE FROM secoes WHERE nome NOT IN ('projetos', 'operacoes')");
      const novo: ArquivoHub = {
        formato: 1,
        revisao: rev,
        caderno: { rev, valor: valido.caderno },
        tarefas: { rev, valor: valido.tarefas },
        projetos,
        operacoes,
        vidas: {},
      };
      this.escrever("caderno", novo.caderno);
      this.escrever("tarefas", novo.tarefas);
      this.definirRevisao(rev);
      return this.retratoDe(novo);
    });
  }

  // ─── envios (Etapa 33) ───

  /** O envio com esta chave (o e-mail desta execução para estes destinatários, com este assunto). */
  lerEnvio(chave: string): Envio | undefined {
    const linha = this.db.prepare("SELECT * FROM envios WHERE chave = ?").get(chave) as Record<string, string | null> | undefined;
    if (!linha) return undefined;
    const opcional = (k: string) => (linha[k] ? { [k]: linha[k] } : {});
    return {
      chave: linha.chave!,
      ...opcional("tarefa_id"),
      ...opcional("execucao_id"),
      ...opcional("no_id"),
      tipo: linha.tipo!,
      destino: linha.destino!,
      resumo: linha.resumo!,
      estado: linha.estado as Envio["estado"],
      processo: linha.processo!,
      criado_em: linha.criado_em!,
      atualizado_em: linha.atualizado_em!,
      ...opcional("detalhe"),
    } as Envio;
  }

  gravarEnvio(e: Envio) {
    this.db
      .prepare(
        `INSERT INTO envios (chave, tarefa_id, execucao_id, no_id, tipo, destino, resumo, estado, processo, criado_em, atualizado_em, detalhe)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(chave) DO UPDATE SET estado = excluded.estado, processo = excluded.processo, atualizado_em = excluded.atualizado_em,
           detalhe = excluded.detalhe, resumo = excluded.resumo, no_id = COALESCE(excluded.no_id, envios.no_id)`,
      )
      .run(e.chave, e.tarefa_id ?? null, e.execucao_id ?? null, e.no_id ?? null, e.tipo, e.destino, e.resumo, e.estado, e.processo, e.criado_em, e.atualizado_em, e.detalhe ?? null);
  }

  // ─── conversas do início (Etapa 46, D106) ───

  /**
   * As conversas mais recentes, sem as mensagens. Sem projeto, as do início; com, as da página
   * daquele projeto (Etapa 48).
   */
  conversas(limite = 30, projeto?: string): ResumoDaConversa[] {
    const onde = projeto ? "WHERE projeto = ?" : "WHERE projeto IS NULL";
    const linhas = this.db
      .prepare(`SELECT id, titulo, criada_em, atualizada_em, projeto, json_array_length(mensagens) AS n FROM conversas ${onde} ORDER BY atualizada_em DESC LIMIT ?`)
      .all(...(projeto ? [projeto, limite] : [limite])) as {
      id: string;
      titulo: string;
      criada_em: string;
      atualizada_em: string;
      projeto: string | null;
      n: number;
    }[];
    return linhas.map((l) => ({ id: l.id, titulo: l.titulo, criada_em: l.criada_em, atualizada_em: l.atualizada_em, ...(l.projeto ? { projeto: l.projeto } : {}), mensagens: l.n }));
  }

  lerConversa(id: string): ConversaSolta | undefined {
    const linha = this.db.prepare("SELECT * FROM conversas WHERE id = ?").get(id) as Record<string, string | null> | undefined;
    if (!linha) return undefined;
    return {
      id: linha.id!,
      titulo: linha.titulo!,
      criada_em: linha.criada_em!,
      atualizada_em: linha.atualizada_em!,
      ...(linha.projeto ? { projeto: linha.projeto } : {}),
      mensagens: JSON.parse(linha.mensagens!) as MensagemGuardada[],
    };
  }

  /** Grava a conversa inteira (as mensagens mais antigas saem depois de MENSAGENS_POR_CONVERSA). */
  gravarConversa(c: ConversaSolta) {
    const mensagens = c.mensagens.slice(-MENSAGENS_POR_CONVERSA);
    this.db
      .prepare(
        `INSERT INTO conversas (id, titulo, criada_em, atualizada_em, projeto, mensagens) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET titulo = excluded.titulo, atualizada_em = excluded.atualizada_em, mensagens = excluded.mensagens`,
      )
      .run(c.id, c.titulo, c.criada_em, c.atualizada_em, c.projeto ?? null, JSON.stringify(mensagens));
  }

  apagarConversa(id: string): boolean {
    return Number(this.db.prepare("DELETE FROM conversas WHERE id = ?").run(id).changes) > 0;
  }

  /** Etapa 48: o projeto saiu do hub; as conversas da página dele saem junto. */
  apagarConversasDoProjeto(projeto: string): number {
    return Number(this.db.prepare("DELETE FROM conversas WHERE projeto = ?").run(projeto).changes);
  }

  // ─── consumo (etapa 4) ───

  /** Guarda uma chamada a um modelo: tokens, tempo e quantas ferramentas usou. */
  registrarUso(uso: RegistroUso) {
    this.db
      .prepare(
        `INSERT INTO uso (em, tarefa_id, execucao_id, no_id, provedor, modelo, tokens_entrada, tokens_saida, ms, ferramentas, ok, contexto, janela, cortes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        uso.em,
        uso.tarefa_id,
        uso.execucao_id ?? null,
        uso.no_id ?? null,
        uso.provedor,
        uso.modelo,
        uso.tokens_entrada,
        uso.tokens_saida,
        uso.ms,
        uso.ferramentas,
        uso.ok ? 1 : 0,
        uso.contexto ?? 0,
        uso.janela ?? 0,
        uso.cortes ?? 0,
      );
  }

  /** Somas do consumo desde uma data (ISO), por provedor. Filtra por tarefa ou execução se pedir. */
  consumo(desde: string, filtro: { tarefa_id?: string; execucao_id?: string } = {}) {
    const condicoes = ["em >= ?"];
    const valores: (string | number)[] = [desde];
    if (filtro.tarefa_id) {
      condicoes.push("tarefa_id = ?");
      valores.push(filtro.tarefa_id);
    }
    if (filtro.execucao_id) {
      condicoes.push("execucao_id = ?");
      valores.push(filtro.execucao_id);
    }
    return this.db
      .prepare(
        `SELECT provedor, COUNT(*) AS chamadas, SUM(tokens_entrada) AS entrada, SUM(tokens_saida) AS saida, SUM(ms) AS ms
         FROM uso WHERE ${condicoes.join(" AND ")} GROUP BY provedor ORDER BY chamadas DESC`,
      )
      .all(...valores) as { provedor: string; chamadas: number; entrada: number; saida: number; ms: number }[];
  }

  /**
   * Os números do desempenho (D40) desde uma data: o total, por IA e por dia. Os
   * planos e roteiros (sem tarefa) ficam de fora: não são etapas.
   */
  desempenho(desde: string) {
    type Linha = { etapas: number; falhas: number; ms_medio: number; tokens: number; ferramentas: number };
    const campos = `COUNT(*) AS etapas, SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END) AS falhas, CAST(AVG(ms) AS INTEGER) AS ms_medio,
      SUM(tokens_entrada + tokens_saida) AS tokens, SUM(ferramentas) AS ferramentas`;
    const onde = "em >= ? AND tarefa_id NOT LIKE '(%'";
    const limpar = <T extends Partial<Linha>>(l: T) => ({ ...l, etapas: l.etapas ?? 0, falhas: l.falhas ?? 0, ms_medio: l.ms_medio ?? 0, tokens: l.tokens ?? 0, ferramentas: l.ferramentas ?? 0 });
    const total = limpar(this.db.prepare(`SELECT ${campos} FROM uso WHERE ${onde}`).get(desde) as Partial<Linha>);
    // Etapa 17: o uso do contexto (a média do pacote, a maior janela e as etapas que tiveram corte).
    const contexto = `CAST(AVG(CASE WHEN contexto > 0 THEN contexto END) AS INTEGER) AS contexto_medio, MAX(janela) AS janela,
      SUM(CASE WHEN cortes > 0 THEN 1 ELSE 0 END) AS com_corte`;
    const por_ia = (
      this.db.prepare(`SELECT provedor, modelo, ${campos}, ${contexto} FROM uso WHERE ${onde} GROUP BY provedor, modelo ORDER BY etapas DESC`).all(desde) as (Linha & {
        provedor: string;
        modelo: string;
        contexto_medio: number | null;
        janela: number | null;
        com_corte: number | null;
      })[]
    ).map((l) => ({ ...limpar(l), contexto_medio: l.contexto_medio ?? 0, janela: l.janela ?? 0, com_corte: l.com_corte ?? 0 }));
    const por_dia = this.db
      .prepare(`SELECT substr(em, 1, 10) AS dia, COUNT(*) AS etapas, SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END) AS falhas FROM uso WHERE ${onde} GROUP BY dia ORDER BY dia`)
      .all(desde) as { dia: string; etapas: number; falhas: number }[];
    return { total, por_ia, por_dia };
  }

  fechar() {
    this.db.close();
  }
}
