/**
 * Etapa 34 (§5.2): as ferramentas próprias de uma IA (as do Claude Code: Read, Edit, Bash...) no
 * vocabulário do hub. Serve para duas coisas:
 *
 * - **a permissão:** o pedido do Claude Code vira uma ação do hub (ler, escrever, executar) sobre
 *   um caminho, decidida pelo mesmo motor de permissões das ferramentas do hub;
 * - **a conversa:** cada uso vira um cartão igual ao da ferramenta equivalente do hub (o Edit
 *   aparece como "Editar código", o Bash como "Terminal").
 */
import type { FerramentaPropria } from "./motor";

/** As ferramentas do Claude Code que o hub liga, por serviço. */
export const FERRAMENTAS_DO_CLAUDE_CODE: Readonly<Record<FerramentaPropria, readonly string[]>> = {
  arquivos: ["Read", "Glob", "Grep", "Edit", "MultiEdit", "Write", "NotebookEdit"],
  terminal: ["Bash"],
  web: ["WebFetch", "WebSearch"],
};

/** As do hub que fazem o mesmo: quando a IA traz as dela, o hub não entrega estas (§5.2). */
export const DO_HUB_POR_PROPRIA: Readonly<Record<FerramentaPropria, readonly string[]>> = {
  arquivos: ["ler_arquivo", "listar_pasta", "salvar_arquivo", "ler_codigo", "buscar_codigo", "editar_codigo"],
  terminal: ["terminal"],
  web: ["buscar_web", "ler_pagina"],
};

/** O pedido de uma ferramenta própria, como o hub decide. */
export interface PedidoProprio {
  /** O serviço do hub que vale (o modo da tarefa: automático, manual ou bloqueado). */
  servico: FerramentaPropria | "git";
  acao: "ler" | "listar" | "escrever" | "editar" | "executar";
  /** O arquivo, a pasta, o endereço ou a busca. Sem caminho: a pasta da parte. */
  alvo?: string | undefined;
  /** O comando, ou o trecho que muda (para a pessoa ver antes de permitir). */
  detalhe?: string | undefined;
  /** "editar", "rodar o comando": o que aparece no cartão. */
  verbo: string;
  /** A ferramenta do hub que faz o mesmo (o cartão e o modo da tarefa seguem ela). */
  equivalente: string;
  /** Um comando que sempre pergunta, mesmo numa pasta de código (commit, push, apagar tudo...). */
  semprePergunta?: string | undefined;
}

const textoDe = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
const curtoDe = (t: string, n = 2000) => (t.length > n ? `${t.slice(0, n)}…` : t);

/** Comandos que mexem no histórico do Git, publicam ou apagam muito: pedem sempre, com o comando à vista. */
const ARRISCADOS: readonly [RegExp, string][] = [
  [
    /\bgit\s+(?:-C\s+\S+\s+)?(?:(?:commit|push|reset|rebase|merge|tag|clean|restore|filter-branch)\b|checkout\s+--(?:\s|$)|stash\s+(?:drop|clear)\b|branch\s+-[dD]\b)/,
    "mexe no histórico do Git",
  ],
  [/\brm\s+(-[a-zA-Z]*[rRf][a-zA-Z]*\s+)+/, "apaga arquivos"],
  [/(?:^\s*|[;&|(]\s*)(?:sudo|doas|su)(?:\s|$)/, "pede acesso de administrador"],
  [/\b(npm|pnpm|yarn)\s+publish\b|\bgh\s+(pr|release|repo)\s+(create|merge|delete)\b/, "publica fora do computador"],
  [/\bcurl\b[^|]*\|\s*(ba|z)?sh\b|\bwget\b[^|]*\|\s*(ba|z)?sh\b/, "baixa e roda um programa da internet"],
];

/** Por que o comando sempre pergunta (undefined: segue a regra da pasta). */
export function comandoArriscado(comando: string): string | undefined {
  return ARRISCADOS.find(([padrao]) => padrao.test(comando))?.[1];
}

/** O pedido de uma ferramenta do Claude Code no vocabulário do hub (undefined: o hub não conhece, nega). */
export function pedidoDaPropria(nome: string, entrada: Record<string, unknown>): PedidoProprio | undefined {
  const arquivo = textoDe(entrada.file_path) ?? textoDe(entrada.notebook_path);
  switch (nome) {
    case "Read":
      return { servico: "arquivos", acao: "ler", alvo: arquivo, verbo: "ler", equivalente: "ler_arquivo" };
    case "Glob":
      return { servico: "arquivos", acao: "listar", alvo: textoDe(entrada.path), detalhe: textoDe(entrada.pattern), verbo: "listar", equivalente: "listar_pasta" };
    case "Grep":
      return { servico: "arquivos", acao: "listar", alvo: textoDe(entrada.path), detalhe: textoDe(entrada.pattern), verbo: "buscar em", equivalente: "buscar_codigo" };
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return { servico: "arquivos", acao: "editar", alvo: arquivo, detalhe: trechoDaEdicao(entrada), verbo: "editar", equivalente: "editar_codigo" };
    case "Write":
      return { servico: "arquivos", acao: "escrever", alvo: arquivo, detalhe: textoDe(entrada.content) && curtoDe(String(entrada.content), 1500), verbo: "salvar", equivalente: "salvar_arquivo" };
    case "Bash": {
      const comando = textoDe(entrada.command) ?? "";
      const git = /^\s*git\s/.test(comando) || /[;&|]\s*git\s/.test(comando);
      return {
        servico: git ? "git" : "terminal",
        acao: "executar",
        detalhe: `$ ${comando}`,
        verbo: "rodar um comando em",
        equivalente: git ? "git" : "terminal",
        semprePergunta: comandoArriscado(comando),
      };
    }
    case "WebFetch":
      return { servico: "web", acao: "ler", alvo: textoDe(entrada.url), verbo: "abrir a página", equivalente: "ler_pagina" };
    case "WebSearch":
      return { servico: "web", acao: "ler", alvo: textoDe(entrada.query), verbo: "pesquisar na web:", equivalente: "buscar_web" };
    default:
      return undefined;
  }
}

/** O que a edição muda, para a pessoa ver ("- antes" / "+ depois"). */
function trechoDaEdicao(entrada: Record<string, unknown>): string | undefined {
  const par = (antes: unknown, depois: unknown) =>
    [
      ...String(antes ?? "")
        .split("\n")
        .map((l) => `- ${l}`),
      ...String(depois ?? "")
        .split("\n")
        .map((l) => `+ ${l}`),
    ].join("\n");
  if (Array.isArray(entrada.edits)) {
    return curtoDe(
      (entrada.edits as Record<string, unknown>[]).map((e) => par(e.old_string, e.new_string)).join("\n\n"),
      2000,
    );
  }
  if (entrada.old_string !== undefined || entrada.new_string !== undefined) return curtoDe(par(entrada.old_string, entrada.new_string), 2000);
  if (textoDe(entrada.new_source)) return curtoDe(String(entrada.new_source), 2000);
  return undefined;
}

/** O uso de uma ferramenta própria, pronto para virar cartão na conversa. undefined: não registra (a lista de tarefas dela). */
export function usoDaPropria(
  nome: string,
  entrada: Record<string, unknown>,
  fim: { ok: boolean; resultado?: string | undefined },
): { equivalente: string; resumo: string; alvo?: string | undefined; saida?: string | undefined } | undefined {
  const p = pedidoDaPropria(nome, entrada);
  if (!p) return undefined;
  const alvo = p.alvo;
  const nomeDoArquivo = alvo ? (alvo.split(/[\\/]/).at(-1) ?? alvo) : "o arquivo";
  const resumo = (() => {
    switch (nome) {
      case "Read":
        return `Leu ${nomeDoArquivo}`;
      case "Glob":
        return `Listou ${p.detalhe ?? "a pasta"}`;
      case "Grep":
        return `Buscou "${p.detalhe ?? ""}"`;
      case "Edit":
      case "NotebookEdit":
        return `Editou ${nomeDoArquivo}`;
      case "MultiEdit":
        return `Editou ${nomeDoArquivo} (${Array.isArray(entrada.edits) ? entrada.edits.length : 1} trechos)`;
      case "Write":
        return `Salvou ${nomeDoArquivo}`;
      case "Bash":
        return `Rodou \`${(textoDe(entrada.command) ?? "").split("\n")[0]!.slice(0, 200)}\``;
      case "WebFetch":
        return `Leu a página ${(alvo ?? "").replace(/^https?:\/\//, "").slice(0, 80)}`;
      case "WebSearch":
        return `Buscou na web: "${alvo ?? ""}"`;
      default:
        return nome;
    }
  })();
  // Na edição, o diff vai nos detalhes (a segunda linha em diante vira "Diff" no cartão).
  const diff = (nome === "Edit" || nome === "MultiEdit") && p.detalhe ? `\n${p.detalhe}` : "";
  const saida = fim.resultado && (nome === "Bash" || !fim.ok) ? curtoDe(fim.resultado, 3000) : undefined;
  return { equivalente: p.equivalente, resumo: `${resumo}${diff}`, alvo, ...(saida ? { saida } : {}) };
}
