/**
 * "Enviar diagnóstico" (D49): um pacote para a pessoa anexar quando relatar um problema. Ela vê
 * tudo antes, baixa e decide se manda. Nada sai sozinho.
 *
 * Só o técnico:
 * - a versão, o sistema, o formato dos dados e o estado da atualização;
 * - quais IAs e ferramentas estão conectadas (nunca as chaves);
 * - quantas conversas e execuções, e as falhas de IA dos últimos 7 dias;
 * - os erros recentes e as últimas linhas do registro do hub.
 *
 * Os textos passam por `limparTexto`: caminhos com o nome do usuário viram "~", e e-mails,
 * chaves, tokens e os parâmetros dos endereços somem. Pedidos, arquivos e resultados não entram.
 */
import { arch, homedir, release, totalmem } from "node:os";
import { canalDaVersao, VERSAO } from "@hubagentes/nucleo";
import { type Banco, FORMATO_DO_HUB } from "./banco";

/** As últimas linhas de erro e aviso do hub (em memória). */
const registros: string[] = [];
let capturando = false;

/** Guarda as últimas 200 linhas de console.error e console.warn, sem mudar o que aparece no terminal. */
export function capturarRegistros() {
  if (capturando) return;
  capturando = true;
  for (const nivel of ["error", "warn"] as const) {
    const original = console[nivel].bind(console);
    console[nivel] = (...partes: unknown[]) => {
      const linha = partes.map((p) => (p instanceof Error ? p.message : typeof p === "string" ? p : JSON.stringify(p))).join(" ");
      registros.push(`${new Date().toISOString()} ${nivel === "error" ? "ERRO" : "AVISO"} ${linha}`.slice(0, 1000));
      if (registros.length > 200) registros.splice(0, registros.length - 200);
      original(...partes);
    };
  }
}

const escaparRegex = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Tira do texto o que identifica a pessoa ou dá acesso a algo. */
export function limparTexto(texto: string, casa = homedir()): string {
  let t = texto;
  // A pasta pessoal (com o nome do usuário), com \ ou /, e no Windows sem diferenciar maiúsculas.
  for (const forma of new Set([casa, casa.replace(/\\/g, "/"), casa.replace(/\//g, "\\")])) {
    if (forma.length > 2) t = t.replace(new RegExp(escaparRegex(forma), "gi"), "~");
  }
  return t
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, "<e-mail>")
    .replace(/\b(sk-ant-[\w-]+|sk-or-[\w-]+|sk-[\w-]{16,}|tvly-[\w-]+|gsk_[\w-]+|gh[pousr]_[\w-]+|github_pat_[\w-]+|AIza[\w-]{20,}|ya29\.[\w.-]+|1\/\/[\w.-]+|phc_[\w-]+)/g, "<chave>")
    .replace(/(https?:\/\/[^\s?#"']+)\?[^\s"']*/g, "$1?<…>")
    .replace(/\b[A-Za-z0-9+/=_-]{40,}\b/g, "<…>");
}

export interface FontesDoDiagnostico {
  banco: Banco;
  /** As IAs conectadas (provedor e onde a chave fica), sem as chaves. */
  ias: () => { conexoes: { provedor: string; onde?: string }[]; principal?: { provedor: string; modelo: string } | undefined };
  ferramentas: () => { busca: boolean; email: "google" | "smtp" | "nenhum"; github: boolean; mcp: number };
  atualizacao?: () => unknown;
  desktop: boolean;
}

/** O pacote de diagnóstico, pronto para mostrar e baixar. */
export function montarDiagnostico(f: FontesDoDiagnostico, casa = homedir()) {
  const limpar = (t: string) => limparTexto(t, casa);
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const uso = f.banco.db
    .prepare("SELECT provedor, modelo, COUNT(*) AS chamadas, SUM(1 - ok) AS falhas, CAST(AVG(ms) AS INTEGER) AS ms_medio FROM uso WHERE em >= ? GROUP BY provedor, modelo")
    .all(desde);
  const erros = f.banco.db
    .prepare("SELECT em, valor FROM eventos WHERE tipo IN ('falha', 'ia') AND em >= ? ORDER BY seq DESC LIMIT 60")
    .all(desde)
    .flatMap((l) => {
      const v = JSON.parse(String((l as { valor: string }).valor)) as { mensagem?: string; erro?: string };
      const texto = v.mensagem ?? v.erro;
      return texto ? [{ em: String((l as { em: string }).em), texto: limpar(texto).slice(0, 300) }] : [];
    })
    .slice(0, 20);
  const ias = f.ias();
  const contar = (sql: string) => Number((f.banco.db.prepare(sql).get() as { n: number }).n);
  return {
    gerado_em: new Date().toISOString(),
    hubagentes: { versao: VERSAO, canal: canalDaVersao(), formato_dos_dados: FORMATO_DO_HUB, desktop: f.desktop, atualizacao: f.atualizacao?.() ?? null },
    sistema: {
      plataforma: process.platform,
      arquitetura: arch(),
      versao_do_sistema: release(),
      node: process.versions.node,
      electron: process.versions.electron ?? null,
      memoria_gb: Math.round(totalmem() / 1e9),
    },
    ias: {
      conectadas: ias.conexoes.map((c) => ({ provedor: c.provedor, chave_em: c.onde ?? null })),
      principal: ias.principal ?? null,
    },
    ferramentas: f.ferramentas(),
    contagens: {
      conversas: contar("SELECT COUNT(*) AS n FROM sessoes"),
      execucoes: contar("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'execucao'"),
    },
    uso_7_dias: uso,
    erros_recentes: erros,
    registro_do_hub: registros.slice(-100).map(limpar),
  };
}
