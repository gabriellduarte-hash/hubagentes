/**
 * O histórico pesquisável (Etapa 16, D54, D57): um índice FTS5 do SQLite sobre o que a equipe
 * fez e o que se sabe dos projetos:
 *
 * - as entregas das etapas (com o registro da etapa, quando veio);
 * - os pedidos (o material de cada execução);
 * - as notas que a pessoa escreveu;
 * - os documentos da pasta de conhecimento de cada projeto.
 *
 * O índice se atualiza na hora da busca, só com o que mudou: os eventos não mudam depois de
 * gravados, e os documentos têm uma assinatura (data e tamanho). Num SQLite sem FTS5, a mesma
 * tabela vira uma tabela comum e a busca vira um LIKE.
 */
import { readFileSync } from "node:fs";
import { lerPropriedades, type RegistroDaEtapa } from "@hubagentes/nucleo";
import type { Armazem } from "./armazem";
import { listarDocumentos } from "./projetos";

export type TipoNoHistorico = "entrega" | "pedido" | "nota" | "documento";

export interface AchadoNoHistorico {
  chave: string;
  tipo: TipoNoHistorico;
  titulo: string;
  /** O trecho que combinou, com as palavras entre «». */
  trecho: string;
  tarefa_id?: string | undefined;
  projeto?: string | undefined;
  /** A execução (entregas, pedidos e notas) ou o arquivo (documentos). */
  ref?: string | undefined;
  em: string;
}

const LIMITE_TEXTO = 20_000;

const usaFts = (armazem: Armazem) =>
  /fts5/i.test((armazem.db.prepare("SELECT sql FROM sqlite_master WHERE name = 'historico'").get() as { sql?: string } | undefined)?.sql ?? "");

const ROTULOS_DO_REGISTRO: Record<keyof RegistroDaEtapa, string> = { mudou: "Mudou", arquivos: "Arquivos", testes: "Testes", pendencias: "Pendências" };

const textoDoRegistro = (r: RegistroDaEtapa | undefined) =>
  r ? Object.entries(r).map(([k, v]) => `${ROTULOS_DO_REGISTRO[k as keyof RegistroDaEtapa] ?? k}: ${v}`).join("\n") : "";

interface Linha {
  titulo: string;
  texto: string;
  tipo: TipoNoHistorico;
  tarefa_id: string | null;
  projeto: string | null;
  ref: string | null;
  em: string;
}

/** Põe no índice o que é novo ou mudou, e tira o que sumiu (tarefa excluída, documento apagado). */
export function atualizarHistorico(armazem: Armazem): void {
  const r = armazem.retrato();
  const db = armazem.db;
  const indexadas = new Map((db.prepare("SELECT chave, assinatura FROM historico_fontes").all() as { chave: string; assinatura: string }[]).map((l) => [l.chave, l.assinatura]));
  const linhas = new Map<string, { assinatura: string; linha: () => Linha }>();

  for (const tarefa of r.espaco.tarefas) {
    const vida = r.vidas[tarefa.id];
    if (!vida) continue;
    const numero = new Map(vida.rodadas.map((x) => [x.id, x.numero]));
    // D82: quem entregou é a parte; o título dela está no evento de quando a etapa começou.
    const titulos = new Map(vida.eventos.flatMap((e) => (e.tipo === "etapa" && typeof e.dados?.titulo === "string" ? [[`${e.execucao_id}|${e.no_id}`, e.dados.titulo] as const] : [])));
    const nomeDe = (e: (typeof vida.eventos)[number]) =>
      e.autor === "voce" ? "Você" : e.autor === "sistema" ? "hub" : (titulos.get(`${e.execucao_id}|${e.no_id}`) ?? e.autor);
    for (const e of vida.eventos) {
      const tipo: TipoNoHistorico | undefined =
        e.tipo === "entrega" ? "entrega" : e.tipo === "entrada" ? "pedido" : e.tipo === "nota" && e.autor === "voce" ? "nota" : undefined;
      if (!tipo || !e.texto.trim()) continue;
      // O evento não muda; a tarefa pode mudar de nome ou de projeto.
      const assinatura = `${tarefa.nome}|${tarefa.projeto ?? ""}`;
      linhas.set(`evento:${e.id}`, {
        assinatura,
        linha: () => {
          const n = e.execucao_id ? numero.get(e.execucao_id) : undefined;
          const registro = tipo === "entrega" ? textoDoRegistro(e.dados?.registro as RegistroDaEtapa | undefined) : "";
          return {
            titulo: `${tarefa.nome}${n ? ` · execução #${n}` : ""} · ${tipo === "pedido" ? "pedido" : nomeDe(e)}`,
            texto: `${e.texto}${registro ? `\n\n${registro}` : ""}`.slice(0, LIMITE_TEXTO),
            tipo,
            tarefa_id: tarefa.id,
            projeto: tarefa.projeto ?? null,
            ref: e.execucao_id ?? null,
            em: e.em,
          };
        },
      });
    }
  }

  for (const projeto of r.espaco.projetos) {
    let documentos: ReturnType<typeof listarDocumentos> = [];
    try {
      documentos = listarDocumentos(projeto);
    } catch {
      documentos = [];
    }
    for (const d of documentos) {
      if (d.conflito) continue;
      linhas.set(`doc:${projeto.id}:${d.caminho}`, {
        assinatura: `${d.alterado_em}|${d.tamanho}`,
        linha: () => {
          let corpo = "";
          try {
            // Sem os "#" dos títulos: o trecho achado fica limpo.
            corpo = lerPropriedades(readFileSync(d.absoluto, "utf8")).corpo.replace(/^#{1,6}\s+/gm, "");
          } catch {
            corpo = "";
          }
          return {
            titulo: `${d.titulo} (${d.caminho})`,
            texto: corpo.slice(0, LIMITE_TEXTO),
            tipo: "documento",
            tarefa_id: null,
            projeto: projeto.id,
            ref: d.absoluto,
            em: d.alterado_em,
          };
        },
      });
    }
  }

  const mudou = [...linhas].some(([chave, l]) => indexadas.get(chave) !== l.assinatura) || [...indexadas.keys()].some((c) => !linhas.has(c));
  if (!mudou) return;
  armazem.emLote(() => {
    const apagar = db.prepare("DELETE FROM historico WHERE chave = ?");
    const inserir = db.prepare("INSERT INTO historico (titulo, texto, chave, tipo, tarefa_id, projeto, ref, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    const fonte = db.prepare("INSERT OR REPLACE INTO historico_fontes (chave, assinatura) VALUES (?, ?)");
    const tirar = db.prepare("DELETE FROM historico_fontes WHERE chave = ?");
    for (const [chave, l] of linhas) {
      if (indexadas.get(chave) === l.assinatura) continue;
      const x = l.linha();
      apagar.run(chave);
      inserir.run(x.titulo, x.texto, chave, x.tipo, x.tarefa_id, x.projeto, x.ref, x.em);
      fonte.run(chave, l.assinatura);
    }
    for (const chave of indexadas.keys()) {
      if (linhas.has(chave)) continue;
      apagar.run(chave);
      tirar.run(chave);
    }
  });
}

/** As palavras da consulta (letras e números), no máximo 8. */
const palavrasDe = (consulta: string) => consulta.normalize("NFC").match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];

/** Palavras que não ajudam a achar nada (a busca automática da Etapa 17 tira). */
const VAZIAS = new Set(
  "para pela pelo pelos pelas com sem que uma umas uns como mais menos isso isto esse essa este esta aqui sobre entre quando onde quem qual quais muito pouco cada todo toda todos todas depois antes também ainda seja sejam fazer feito faça diga voce você sua seus suas meus minha nosso nossa trabalho tarefa pedido material recebido agora entrega etapa".split(" "),
);

/** As palavras que distinguem um texto longo (o pedido de uma etapa): as mais longas, sem repetir. */
function palavrasChave(texto: string, maximo = 10): string[] {
  const vistas = new Set<string>();
  const todas = texto.normalize("NFC").match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  for (const p of todas) {
    const chave = p.toLowerCase();
    if (!VAZIAS.has(semAcento(chave)) && !/^\d+$/.test(chave)) vistas.add(chave);
  }
  return [...vistas].sort((a, b) => b.length - a.length).slice(0, maximo);
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O trecho em volta da primeira palavra achada (para a busca sem FTS5). */
function trechoSimples(texto: string, palavras: readonly string[]): string {
  const plano = semAcento(texto);
  const pos = Math.max(0, Math.min(...palavras.map((p) => plano.indexOf(semAcento(p))).filter((i) => i >= 0)));
  const inicio = Math.max(0, pos - 60);
  return `${inicio ? "…" : ""}${texto.slice(inicio, pos + 120).replace(/\s+/g, " ").trim()}…`;
}

/**
 * Procura no histórico (as palavras, em qualquer ordem, também pelo começo: "decis" acha
 * "decisão"; acentos não importam). Com `projeto`, só o dele.
 */
export function buscarNoHistorico(
  armazem: Armazem,
  consulta: string,
  op: {
    projeto?: string | undefined;
    limite?: number;
    /** Etapa 17: qualquer uma das palavras-chave (a busca automática, sobre um texto longo). */
    qualquer?: boolean;
    /** Deixa de fora o que veio desta execução (o próprio pedido). */
    excluirRef?: string | undefined;
  } = {},
): AchadoNoHistorico[] {
  const palavras = op.qualquer ? palavrasChave(consulta) : palavrasDe(consulta);
  if (!palavras.length) return [];
  atualizarHistorico(armazem);
  const limite = Math.min(Math.max(op.limite ?? 20, 1), 50);
  const db = armazem.db;
  type Resultado = Omit<AchadoNoHistorico, "tarefa_id" | "projeto" | "ref"> & { tarefa_id: string | null; projeto: string | null; ref: string | null };
  let achados: Resultado[];
  if (usaFts(armazem)) {
    const expressao = palavras.map((p) => `"${p.replace(/"/g, '""')}"*`).join(op.qualquer ? " OR " : " ");
    achados = db
      .prepare(
        `SELECT chave, tipo, titulo, tarefa_id, projeto, ref, em, snippet(historico, 1, '«', '»', '…', 14) AS trecho
         FROM historico WHERE historico MATCH ? ${op.projeto ? "AND projeto = ?" : ""} ${op.excluirRef ? "AND (ref IS NULL OR ref != ?)" : ""}
         ORDER BY bm25(historico, 4.0, 1.0) LIMIT ?`,
      )
      .all(...[expressao, ...(op.projeto ? [op.projeto] : []), ...(op.excluirRef ? [op.excluirRef] : []), limite]) as unknown as Resultado[];
  } else {
    const condicoes = palavras.map(() => "(titulo || ' ' || texto) LIKE ?");
    const linhas = db
      .prepare(
        `SELECT chave, tipo, titulo, tarefa_id, projeto, ref, em, texto FROM historico WHERE (${condicoes.join(op.qualquer ? " OR " : " AND ")}) ${op.projeto ? "AND projeto = ?" : ""} ${op.excluirRef ? "AND (ref IS NULL OR ref != ?)" : ""} ORDER BY em DESC LIMIT ?`,
      )
      .all(...[...palavras.map((p) => `%${p}%`), ...(op.projeto ? [op.projeto] : []), ...(op.excluirRef ? [op.excluirRef] : []), limite]) as unknown as (Resultado & { texto: string })[];
    achados = linhas.map(({ texto, ...l }) => ({ ...l, trecho: trechoSimples(texto, palavras) }));
  }
  return achados.map((a) => ({
    chave: a.chave,
    tipo: a.tipo,
    titulo: a.titulo,
    trecho: a.trecho,
    em: a.em,
    ...(a.tarefa_id ? { tarefa_id: a.tarefa_id } : {}),
    ...(a.projeto ? { projeto: a.projeto } : {}),
    ...(a.ref ? { ref: a.ref } : {}),
  }));
}

const ROTULO: Record<TipoNoHistorico, string> = { entrega: "entrega", pedido: "pedido", nota: "nota", documento: "documento" };

/** A busca do agente (buscar_no_projeto): os achados como texto para o modelo. */
export function achadosParaOModelo(consulta: string, achados: readonly AchadoNoHistorico[], nomeDoProjeto: string): string {
  if (!achados.length) return `Nada no histórico do projeto "${nomeDoProjeto}" para "${consulta}". Tente outras palavras.`;
  return [
    `Achados no histórico do projeto "${nomeDoProjeto}" para "${consulta}" (os mais relevantes primeiro):`,
    ...achados.map(
      (a, i) =>
        `${i + 1}. [${ROTULO[a.tipo]}] ${a.titulo}, ${a.em.slice(0, 10)}: ${a.trecho.replace(/\s+/g, " ")}${a.tipo === "documento" && a.ref ? ` (leia inteiro com ler_arquivo: ${a.ref})` : ""}`,
    ),
  ].join("\n");
}
