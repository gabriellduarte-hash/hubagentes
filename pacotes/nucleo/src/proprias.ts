/**
 * Etapa 34 (§5.2): as ferramentas próprias de uma IA (as do Claude Code: Read, Edit, Bash...) no
 * vocabulário do hub. Serve para duas coisas:
 *
 * - **a permissão:** o pedido do Claude Code vira uma ação do hub (ler, escrever, executar) sobre
 *   um caminho, decidida pelo mesmo motor de permissões das ferramentas do hub;
 * - **a conversa:** cada uso vira um cartão igual ao da ferramenta equivalente do hub (o Edit
 *   aparece como "Editar código", o Bash como "Terminal").
 */
import { contarLinhas, linhasDe } from "./linhas";
import type { FerramentaPropria } from "./motor";

/**
 * Etapa 45: o que um comando do Codex fez, como o Codex conta (`commandActions`): leu um arquivo,
 * listou uma pasta, buscou um texto, ou outra coisa. O hub mostra "Leu x" no lugar de "Rodou cat x".
 */
export interface AcaoDoComando {
  tipo: "ler" | "listar" | "buscar" | "outro";
  caminho?: string | undefined;
  nome?: string | undefined;
  busca?: string | undefined;
}

/** As ações gravadas nos argumentos (o que não for uma ação conhecida vira "outro"). */
function acoesDe(bruto: unknown): AcaoDoComando[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((a) => {
    if (!a || typeof a !== "object") return [];
    const x = a as Record<string, unknown>;
    const tipo = x.tipo === "ler" || x.tipo === "listar" || x.tipo === "buscar" ? x.tipo : "outro";
    return [{ tipo, caminho: textoDe(x.caminho), nome: textoDe(x.nome), busca: textoDe(x.busca) }];
  });
}

/** As ferramentas do Claude Code que o hub liga, por serviço. */
export const FERRAMENTAS_DO_CLAUDE_CODE: Readonly<Record<FerramentaPropria, readonly string[]>> = {
  arquivos: ["Read", "Glob", "Grep", "Edit", "MultiEdit", "Write", "NotebookEdit"],
  terminal: ["Bash"],
  web: ["WebFetch", "WebSearch"],
};

/**
 * Etapa 49: as ações de um agente ACP, pelo tipo que ele dá a cada uma (`kind`: read, edit,
 * delete, move, search, execute, fetch). O hub não tira ferramentas de um agente ACP: decide cada
 * pedido de permissão dele (e registra o que ele fez sem pedir).
 */
export const FERRAMENTAS_DO_ACP: Readonly<Record<FerramentaPropria, readonly string[]>> = {
  arquivos: ["acp.read", "acp.search", "acp.edit", "acp.delete", "acp.move"],
  terminal: ["acp.execute"],
  web: ["acp.fetch"],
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
    case "Bash":
      return pedidoDoComando(textoDe(entrada.command) ?? "");
    // Etapa 45: o que o Codex fez com os comandos e os arquivos dele. O Codex pede a aprovação pelo
    // caminho dele; aqui é só o vocabulário do cartão e da visão de terminal.
    case "codex.comando": {
      const acoes = acoesDe(entrada.acoes);
      const todas = (tipo: AcaoDoComando["tipo"]) => acoes.length > 0 && acoes.every((a) => a.tipo === tipo);
      if (todas("ler")) return { servico: "arquivos", acao: "ler", alvo: acoes[0]!.caminho ?? acoes[0]!.nome, verbo: "ler", equivalente: "ler_arquivo" };
      if (todas("listar")) return { servico: "arquivos", acao: "listar", alvo: acoes[0]!.caminho, verbo: "listar", equivalente: "listar_pasta" };
      if (todas("buscar")) return { servico: "arquivos", acao: "listar", alvo: acoes[0]!.caminho, detalhe: acoes[0]!.busca, verbo: "buscar em", equivalente: "buscar_codigo" };
      return pedidoDoComando(textoDe(entrada.command) ?? "");
    }
    case "codex.arquivo": {
      const tipo = entrada.tipo === "criado" || entrada.tipo === "apagado" ? entrada.tipo : "mudou";
      return {
        servico: "arquivos",
        acao: tipo === "criado" ? "escrever" : "editar",
        alvo: textoDe(entrada.caminho),
        detalhe: textoDe(entrada.diff) && curtoDe(String(entrada.diff), 2000),
        verbo: tipo === "criado" ? "salvar" : tipo === "apagado" ? "apagar" : "editar",
        equivalente: tipo === "criado" ? "salvar_arquivo" : "editar_codigo",
      };
    }
    // Etapa 49: um agente ACP. A entrada é a que o hub monta da chamada dele (acp.ts).
    case "acp.read":
      return { servico: "arquivos", acao: "ler", alvo: textoDe(entrada.caminho), verbo: "ler", equivalente: "ler_arquivo" };
    case "acp.search":
      return { servico: "arquivos", acao: "listar", alvo: textoDe(entrada.caminho), detalhe: textoDe(entrada.titulo), verbo: "buscar em", equivalente: "buscar_codigo" };
    case "acp.edit":
    case "acp.delete":
    case "acp.move": {
      const novo = nome === "acp.edit" && !textoDe(entrada.antes) && textoDe(entrada.depois) !== undefined;
      return {
        servico: "arquivos",
        acao: novo ? "escrever" : "editar",
        alvo: textoDe(entrada.caminho),
        detalhe: nome === "acp.edit" ? trechoDaEdicao({ old_string: entrada.antes, new_string: entrada.depois }) : textoDe(entrada.titulo),
        verbo: nome === "acp.delete" ? "apagar" : nome === "acp.move" ? "mover" : novo ? "salvar" : "editar",
        equivalente: novo ? "salvar_arquivo" : "editar_codigo",
      };
    }
    case "acp.execute":
      return pedidoDoComando(textoDe(entrada.comando) ?? textoDe(entrada.titulo) ?? "");
    case "acp.fetch":
      return { servico: "web", acao: "ler", alvo: textoDe(entrada.url) ?? textoDe(entrada.titulo), verbo: "abrir a página", equivalente: "ler_pagina" };
    case "WebFetch":
      return { servico: "web", acao: "ler", alvo: textoDe(entrada.url), verbo: "abrir a página", equivalente: "ler_pagina" };
    case "WebSearch":
      return { servico: "web", acao: "ler", alvo: textoDe(entrada.query), verbo: "pesquisar na web:", equivalente: "buscar_web" };
    default:
      return undefined;
  }
}

/** Um comando no vocabulário do hub: terminal, ou Git quando mexe no repositório. */
function pedidoDoComando(comando: string): PedidoProprio {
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

/** Etapa 45: as linhas que uma edição ou um arquivo novo mudam (o "+12 −3"). */
function linhasDaPropria(nome: string, entrada: Record<string, unknown>): { mais: number; menos: number } | undefined {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);
  switch (nome) {
    case "Write":
      return { mais: linhasDe(String(entrada.content ?? "")).length, menos: 0 };
    case "Edit":
      return contarLinhas(String(entrada.old_string ?? ""), String(entrada.new_string ?? ""));
    case "MultiEdit":
      if (!Array.isArray(entrada.edits)) return undefined;
      return (entrada.edits as Record<string, unknown>[]).reduce<{ mais: number; menos: number }>(
        (t, e) => {
          const l = contarLinhas(String(e.old_string ?? ""), String(e.new_string ?? ""));
          return { mais: t.mais + l.mais, menos: t.menos + l.menos };
        },
        { mais: 0, menos: 0 },
      );
    case "acp.edit":
      return entrada.depois === undefined ? undefined : contarLinhas(String(entrada.antes ?? ""), String(entrada.depois ?? ""));
    case "codex.arquivo": {
      const mais = num(entrada.mais);
      const menos = num(entrada.menos);
      return mais === undefined && menos === undefined ? undefined : { mais: mais ?? 0, menos: menos ?? 0 };
    }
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
): { equivalente: string; resumo: string; alvo?: string | undefined; saida?: string | undefined; mais?: number; menos?: number } | undefined {
  const p = pedidoDaPropria(nome, entrada);
  if (!p) return undefined;
  const alvo = p.alvo;
  const nomeDoArquivo = alvo ? (alvo.split(/[\\/]/).at(-1) ?? alvo) : "o arquivo";
  const resumo = (() => {
    switch (nome) {
      case "codex.comando":
        if (p.equivalente === "ler_arquivo") return `Leu ${nomeDoArquivo}`;
        if (p.equivalente === "listar_pasta") return `Listou ${alvo ?? "a pasta"}`;
        if (p.equivalente === "buscar_codigo") return `Buscou "${p.detalhe ?? ""}"`;
        return `Rodou \`${(textoDe(entrada.command) ?? "").split("\n")[0]!.slice(0, 200)}\``;
      case "codex.arquivo":
        return entrada.tipo === "criado" ? `Criou ${nomeDoArquivo}` : entrada.tipo === "apagado" ? `Apagou ${nomeDoArquivo}` : `Editou ${nomeDoArquivo}`;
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
      case "acp.read":
        return `Leu ${nomeDoArquivo}`;
      case "acp.search":
        return `Buscou: ${textoDe(entrada.titulo) ?? "no projeto"}`;
      case "acp.edit":
        return p.equivalente === "salvar_arquivo" ? `Criou ${nomeDoArquivo}` : `Editou ${nomeDoArquivo}`;
      case "acp.delete":
        return `Apagou ${nomeDoArquivo}`;
      case "acp.move":
        return `Moveu ${nomeDoArquivo}`;
      case "acp.execute":
        return `Rodou \`${(textoDe(entrada.comando) ?? textoDe(entrada.titulo) ?? "").split("\n")[0]!.slice(0, 200)}\``;
      case "acp.fetch":
        return `Leu a página ${(alvo ?? "").replace(/^https?:\/\//, "").slice(0, 80)}`;
      default:
        return nome;
    }
  })();
  // Etapa 49: o agente ACP fez sem pedir ao hub (ele não perguntou): fica dito no cartão.
  const semPedir = nome.startsWith("acp.") && entrada.sem_pedir === true ? " (sem pedir ao hub)" : "";
  // Na edição, o diff vai nos detalhes (a segunda linha em diante vira "Diff" no cartão).
  const diff = (nome === "Edit" || nome === "MultiEdit" || nome === "codex.arquivo" || nome === "acp.edit") && p.detalhe ? `\n${p.detalhe}` : "";
  const comando = nome === "Bash" || nome === "acp.execute" || (nome === "codex.comando" && (p.equivalente === "terminal" || p.equivalente === "git"));
  const saida = fim.resultado && (comando || !fim.ok) ? curtoDe(fim.resultado, 3000) : undefined;
  const linhas = linhasDaPropria(nome, entrada);
  return { equivalente: p.equivalente, resumo: `${resumo}${semPedir}${diff}`, alvo, ...(saida ? { saida } : {}), ...(linhas ? linhas : {}) };
}
