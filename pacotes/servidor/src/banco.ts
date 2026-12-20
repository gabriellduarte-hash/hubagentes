/**
 * D114: o banco da v1 (`<dados>/hub.db`), só com o que o hub novo usa: as conversas, os eventos de
 * cada uma, as configurações deste computador e o uso das IAs. O banco de antes (`espaco.db`, das
 * tarefas e do caderno) fica no disco, sem ser mexido.
 */
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type DadosDoEventoDaSessao, type EventoDaSessao, NOME_DO_APP, type Provedor, type Sessao } from "@hubagentes/nucleo";

/** Onde ficam os dados do hub (o banco, as cópias, os anexos). */
export const PASTA_PADRAO = process.env.HUBAGENTES_DADOS ?? join(homedir(), ".hubagentes");

/** Onde ficam as pastas das conversas sem pasta escolhida: Documentos/hubagentes. */
export function pastaDeSaidasPadrao(): string {
  if (process.env.HUBAGENTES_SAIDAS) return process.env.HUBAGENTES_SAIDAS;
  for (const nome of ["Documentos", "Documents"]) {
    const pasta = join(homedir(), nome);
    if (existsSync(pasta)) return join(pasta, "hubagentes");
  }
  // Nunca dentro da pasta de dados (ela é protegida: as IAs não podem mexer lá).
  return join(homedir(), "hubagentes");
}

/** O formato do banco (PRAGMA user_version). Uma mudança nova entra em MIGRACOES, no fim. */
export const FORMATO_DO_HUB = 1;

const MIGRACOES: { para: number; sql: string }[] = [
  {
    para: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS sessoes (id TEXT PRIMARY KEY, atualizada_em TEXT NOT NULL, valor TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS sessoes_atualizada ON sessoes (atualizada_em);
      CREATE TABLE IF NOT EXISTS eventos (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        sessao TEXT NOT NULL,
        id TEXT NOT NULL UNIQUE,
        em TEXT NOT NULL,
        tipo TEXT NOT NULL,
        valor TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS eventos_sessao ON eventos (sessao, seq);
      CREATE TABLE IF NOT EXISTS config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS uso (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        em TEXT NOT NULL,
        sessao TEXT,
        execucao TEXT,
        etapa TEXT,
        provedor TEXT NOT NULL,
        modelo TEXT NOT NULL,
        tokens_entrada INTEGER NOT NULL DEFAULT 0,
        tokens_saida INTEGER NOT NULL DEFAULT 0,
        ms INTEGER NOT NULL DEFAULT 0,
        ok INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS uso_em ON uso (em);
    `,
  },
];

export interface UsoDaIa {
  sessao?: string | undefined;
  execucao?: string | undefined;
  etapa?: string | undefined;
  provedor: Provedor;
  modelo: string;
  entrada: number;
  saida: number;
  ms: number;
  ok: boolean;
}

export class Banco {
  readonly db: DatabaseSync;
  readonly arquivo: string;
  /** Sobe a cada mudança (o painel compara para saber o que buscar). */
  private revisaoAtual = 0;
  /** As trocas de eventos (para o painel buscar só o que mudou); as mais velhas saem. */
  private trocas: { rev: number; sessao: string; id: string }[] = [];
  private trocasAntesDe = 0;
  private ouvintes = new Set<(sessao: string | undefined) => void>();

  constructor(readonly pasta: string = PASTA_PADRAO) {
    mkdirSync(pasta, { recursive: true });
    this.arquivo = join(pasta, "hub.db");
    this.db = new DatabaseSync(this.arquivo);
    this.db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    const formato = (this.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
    if (formato > FORMATO_DO_HUB) {
      this.db.close();
      throw new Error(`Os dados em ${pasta} são de uma versão mais nova do ${NOME_DO_APP}. Atualize o app. Nada foi mexido.`);
    }
    for (const m of MIGRACOES) if (m.para > formato) this.db.exec(m.sql);
    if (formato < FORMATO_DO_HUB) this.db.exec(`PRAGMA user_version = ${FORMATO_DO_HUB}`);
  }

  get revisao() {
    return this.revisaoAtual;
  }

  /** Avisa a cada mudança (com a conversa que mudou, quando é uma). Devolve o "parar de ouvir". */
  aoMudar(f: (sessao: string | undefined) => void): () => void {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  }

  private mudou(sessao?: string) {
    this.revisaoAtual++;
    for (const f of this.ouvintes) f(sessao);
  }

  // ───────────── as conversas ─────────────

  sessoes(limite = 200): Sessao[] {
    return (this.db.prepare("SELECT valor FROM sessoes ORDER BY atualizada_em DESC LIMIT ?").all(limite) as { valor: string }[]).map((l) => JSON.parse(l.valor) as Sessao);
  }

  sessao(id: string): Sessao | undefined {
    const l = this.db.prepare("SELECT valor FROM sessoes WHERE id = ?").get(id) as { valor: string } | undefined;
    return l ? (JSON.parse(l.valor) as Sessao) : undefined;
  }

  gravarSessao(s: Sessao) {
    this.db.prepare("INSERT OR REPLACE INTO sessoes (id, atualizada_em, valor) VALUES (?, ?, ?)").run(s.id, s.atualizada_em, JSON.stringify(s));
    this.mudou(s.id);
  }

  /** Muda a conversa numa função (lê, muda, grava). Lança se ela não existe. */
  mudarSessao(id: string, mudar: (s: Sessao) => Sessao): Sessao {
    const atual = this.sessao(id);
    if (!atual) throw new Error("Essa conversa não existe mais.");
    const nova = mudar(atual);
    this.gravarSessao(nova);
    return nova;
  }

  apagarSessao(id: string) {
    this.emTransacao(() => {
      this.db.prepare("DELETE FROM eventos WHERE sessao = ?").run(id);
      this.db.prepare("DELETE FROM sessoes WHERE id = ?").run(id);
    });
    this.mudou(id);
  }

  // ───────────── os eventos ─────────────

  /** Os eventos da conversa, na ordem (`desde`: só os depois deste seq). */
  eventos(sessao: string, desde = 0): EventoDaSessao[] {
    return (this.db.prepare("SELECT seq, id, em, valor FROM eventos WHERE sessao = ? AND seq > ? ORDER BY seq").all(sessao, desde) as { seq: number; id: string; em: string; valor: string }[]).map(
      (l) => ({ ...(JSON.parse(l.valor) as DadosDoEventoDaSessao), id: l.id, seq: l.seq, em: l.em }) as EventoDaSessao,
    );
  }

  evento(id: string): (EventoDaSessao & { sessao: string }) | undefined {
    const l = this.db.prepare("SELECT seq, sessao, id, em, valor FROM eventos WHERE id = ?").get(id) as { seq: number; sessao: string; id: string; em: string; valor: string } | undefined;
    return l ? ({ ...(JSON.parse(l.valor) as DadosDoEventoDaSessao), id: l.id, seq: l.seq, em: l.em, sessao: l.sessao } as EventoDaSessao & { sessao: string }) : undefined;
  }

  /** Acrescenta um evento e marca a conversa como mexida agora. */
  acrescentar(sessao: string, dados: DadosDoEventoDaSessao, id: string, em: string): EventoDaSessao {
    const evento = this.emTransacao(() => {
      const r = this.db.prepare("INSERT INTO eventos (sessao, id, em, tipo, valor) VALUES (?, ?, ?, ?, ?)").run(sessao, id, em, dados.tipo, JSON.stringify(dados));
      const s = this.sessao(sessao);
      if (s) this.db.prepare("UPDATE sessoes SET atualizada_em = ?, valor = ? WHERE id = ?").run(em, JSON.stringify({ ...s, atualizada_em: em }), sessao);
      return { ...dados, id, seq: Number(r.lastInsertRowid), em } as EventoDaSessao;
    });
    this.mudou(sessao);
    return evento;
  }

  /** Troca os dados de um evento (o plano editado, por exemplo), mantendo o lugar dele. */
  trocarEvento(id: string, dados: DadosDoEventoDaSessao) {
    const atual = this.evento(id);
    if (!atual) throw new Error("Esse evento não existe mais.");
    this.db.prepare("UPDATE eventos SET valor = ?, tipo = ? WHERE id = ?").run(JSON.stringify(dados), dados.tipo, id);
    this.mudou(atual.sessao);
    this.trocas.push({ rev: this.revisaoAtual, sessao: atual.sessao, id });
    if (this.trocas.length > 2000) this.trocasAntesDe = this.trocas.shift()!.rev;
  }

  /**
   * Os eventos trocados depois da revisão `rev` (o painel já tinha a versão velha). undefined: não
   * dá para saber (o hub reiniciou ou a lista já descartou), e o painel recarrega a conversa toda.
   */
  trocadosDesde(sessao: string, rev: number): EventoDaSessao[] | undefined {
    if (rev > this.revisaoAtual || rev < this.trocasAntesDe) return undefined;
    const ids = new Set(this.trocas.filter((t) => t.sessao === sessao && t.rev > rev).map((t) => t.id));
    return [...ids].flatMap((id) => {
      const e = this.evento(id);
      if (!e) return [];
      const { sessao: _, ...evento } = e;
      return [evento as EventoDaSessao];
    });
  }

  // ───────────── as configurações deste computador ─────────────

  config<T>(chave: string): T | undefined {
    const l = this.db.prepare("SELECT valor FROM config WHERE chave = ?").get(chave) as { valor: string } | undefined;
    return l ? (JSON.parse(l.valor) as T) : undefined;
  }

  gravarConfig(chave: string, valor: unknown) {
    if (valor === undefined) this.db.prepare("DELETE FROM config WHERE chave = ?").run(chave);
    else this.db.prepare("INSERT OR REPLACE INTO config (chave, valor) VALUES (?, ?)").run(chave, JSON.stringify(valor));
    this.mudou(undefined);
  }

  // ───────────── o uso das IAs ─────────────

  registrarUso(u: UsoDaIa, em = new Date().toISOString()) {
    this.db
      .prepare("INSERT INTO uso (em, sessao, execucao, etapa, provedor, modelo, tokens_entrada, tokens_saida, ms, ok) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(em, u.sessao ?? null, u.execucao ?? null, u.etapa ?? null, u.provedor, u.modelo, u.entrada, u.saida, u.ms, u.ok ? 1 : 0);
  }

  /** Falhas de IA nas últimas 24 horas (o gatilho "limite"). */
  falhasRecentes(agora = new Date()): number {
    const desde = new Date(agora.getTime() - 86_400_000).toISOString();
    return (this.db.prepare("SELECT COUNT(*) AS n FROM uso WHERE ok = 0 AND em >= ?").get(desde) as { n: number }).n;
  }

  emTransacao<T>(fazer: () => T): T {
    if (this.db.isTransaction) return fazer();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = fazer();
      this.db.exec("COMMIT");
      return r;
    } catch (erro) {
      this.db.exec("ROLLBACK");
      throw erro;
    }
  }

  fechar() {
    this.db.close();
  }
}
