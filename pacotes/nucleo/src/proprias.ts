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
  /** D115: algo sai do computador (push, publicar, um POST) ou pede administrador: nem o "permitir tudo" cobre. */
  sai?: boolean | undefined;
  /** D115: o comando inteiro, para achar os caminhos que ele usa. */
  comando?: string | undefined;
}

const textoDe = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
const curtoDe = (t: string, n = 2000) => (t.length > n ? `${t.slice(0, n)}…` : t);

/** Um endereço deste computador (um servidor de teste): mandar dados para ele não é enviar para fora. */
const LOCAL = /\b(?:localhost|127\.0\.0\.1|\[::1\])/i;

/**
 * Comandos que mexem no histórico do Git, publicam ou apagam muito: pedem sempre, com o comando à
 * vista. `sai`: algo sai do computador ou pede administrador (D115: nem o "permitir tudo" cobre).
 */
const ARRISCADOS: readonly { padrao: RegExp; motivo: string; sai?: boolean; menosLocal?: boolean }[] = [
  { padrao: /\bgit\s+(?:-C\s+\S+\s+)?push\b/, motivo: "manda o código para fora do computador", sai: true },
  { padrao: /\b(npm|pnpm|yarn)\s+publish\b|\bgh\s+(pr|release|repo)\s+(create|merge|delete)\b/, motivo: "publica fora do computador", sai: true },
  { padrao: /(?:^\s*|[;&|(]\s*)(?:sudo|doas|su)(?:\s|$)|-Verb\s+['"]?RunAs\b/i, motivo: "pede acesso de administrador", sai: true },
  { padrao: /\bcurl\b[^|]*\|\s*(ba|z)?sh\b|\bwget\b[^|]*\|\s*(ba|z)?sh\b|\b(?:irm|iwr|Invoke-RestMethod|Invoke-WebRequest)\b[^|\n]*\|\s*(?:iex|Invoke-Expression)\b/i, motivo: "baixa e roda um programa da internet", sai: true },
  { padrao: /\bSend-MailMessage\b|\bOutlook\.Application\b|\bsmtplib\b|\bsendmail\b|\bmailx?\s+-s\b/i, motivo: "envia uma mensagem para fora", sai: true },
  {
    padrao: /\bcurl\b[^\n|;]*\s(?:-d|-F|-T|--data(?:-\w+)?|--form(?:-string)?|--json|--upload-file|-X\s*['"]?(?:POST|PUT|PATCH|DELETE))(?=[\s'"=@]|$)|\b(?:irm|iwr|Invoke-RestMethod|Invoke-WebRequest)\b[^\n|;]*-Method\s+['"]?(?:Post|Put|Patch|Delete)\b/i,
    motivo: "manda dados para fora do computador",
    sai: true,
    menosLocal: true,
  },
  {
    padrao: /\bgit\s+(?:-C\s+\S+\s+)?(?:(?:commit|reset|rebase|merge|tag|clean|restore|filter-branch)\b|checkout\s+--(?:\s|$)|stash\s+(?:drop|clear)\b|branch\s+-[dD]\b)/,
    motivo: "mexe no histórico do Git",
  },
  { padrao: /\brm\s+(-[a-zA-Z]*[rRf][a-zA-Z]*\s+)+/, motivo: "apaga arquivos" },
];

/** Por que o comando sempre pergunta, e se algo sai do computador (undefined: segue a regra da pasta). */
export function riscoDoComando(comando: string): { motivo: string; sai: boolean } | undefined {
  const r = ARRISCADOS.find((x) => x.padrao.test(comando) && !(x.menosLocal && LOCAL.test(comando)));
  return r ? { motivo: r.motivo, sai: r.sai === true } : undefined;
}

/** Por que o comando sempre pergunta (undefined: segue a regra da pasta). */
export const comandoArriscado = (comando: string): string | undefined => riscoDoComando(comando)?.motivo;

// ───────────── D115: o comando como a pessoa lê ─────────────

/** As palavras de uma linha de comando (aspas e barras como no terminal). undefined: aspas sem fechar. */
function palavrasDoComando(texto: string): string[] | undefined {
  const palavras: string[] = [];
  let atual = "";
  let dentro = false;
  let aspas = "";
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (aspas) {
      if (c === aspas) aspas = "";
      else if (aspas === '"' && c === "\\" && /["\\$`]/.test(texto[i + 1] ?? "")) atual += texto[++i]!;
      else atual += c;
    } else if (/\s/.test(c)) {
      if (dentro) palavras.push(atual);
      atual = "";
      dentro = false;
    } else {
      dentro = true;
      if (c === "'" || c === '"') aspas = c;
      else if (c === "\\" && i + 1 < texto.length) atual += texto[++i]!;
      else atual += c;
    }
  }
  if (aspas) return undefined;
  if (dentro) palavras.push(atual);
  return palavras;
}

/** Os terminais que as IAs põem em volta do comando, com a opção que vem antes dele. */
const TERMINAIS: Record<string, { comando: RegExp; pula: RegExp; comValor?: RegExp }> = {
  powershell: { comando: /^-c(?:ommand)?$/i, pula: /^-(?:NoProfile|NoLogo|NonInteractive|NoExit|MTA|STA|Login)$/i, comValor: /^-(?:ExecutionPolicy|ep|ex|WindowStyle|OutputFormat|InputFormat)$/i },
  bash: { comando: /^-[a-z]*c$/i, pula: /^(?:-[lie]+|--login|--noprofile|--norc)$/ },
  cmd: { comando: /^\/[ck]$/i, pula: /^\/(?:d|s|q|a|u|v:on|e:on)$/i },
};
TERMINAIS.pwsh = TERMINAIS.powershell!;
for (const n of ["sh", "zsh", "dash", "ash", "ksh"]) TERMINAIS[n] = TERMINAIS.bash!;

/**
 * O comando sem o terminal em volta: `"C:\\WINDOWS\\…\\powershell.exe" -Command 'npm test'` e
 * `bash -lc "npm test"` viram `npm test`. O que não der para entender fica como veio.
 */
export function comandoLimpo(comando: string | readonly string[]): string {
  const emLista = typeof comando !== "string";
  const inteiro = emLista ? comando.join(" ") : comando.trim();
  const m = /^("[^"]*"|'[^']*'|\S+)\s+([\s\S]+)$/.exec(inteiro);
  const programa = (emLista ? (comando[0] ?? "") : (m?.[1] ?? "")).replace(/^["']|["']$/g, "");
  const terminal = TERMINAIS[(programa.split(/[\\/]+/).at(-1) ?? "").toLowerCase().replace(/\.exe$/, "")];
  if (!terminal) return inteiro;
  let limpo: string | undefined;
  if (emLista) {
    const i = comando.findIndex((p, n) => n > 0 && terminal.comando.test(p));
    if (i > 0) limpo = comando.slice(i + 1).join(" ");
  } else {
    let resto = m?.[2] ?? "";
    for (;;) {
      const op = /^(\S+)(?:\s+([\s\S]*))?$/.exec(resto);
      if (!op) break;
      if (terminal.comando.test(op[1]!)) {
        const dentro = op[2] ?? "";
        const palavras = /^["']/.test(dentro.trim()) ? palavrasDoComando(dentro) : undefined;
        limpo = palavras?.length === 1 ? palavras[0] : dentro;
        break;
      }
      if (terminal.comValor?.test(op[1]!)) resto = (op[2] ?? "").replace(/^\S+\s*/, "");
      else if (terminal.pula.test(op[1]!)) resto = op[2] ?? "";
      else break;
    }
  }
  if (!limpo?.trim()) return inteiro;
  // O Codex põe a codificação na frente do comando, no Windows: não é do trabalho.
  return limpo.replace(/^\s*(?:\[Console\]::(?:Output|Input)Encoding\s*=\s*\[(?:System\.)?Text\.(?:Encoding\]::UTF8|UTF8Encoding\]::new\([^)]*\))\s*;?\s*)+/i, "").trim() || limpo.trim();
}

const cortarLinha = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/**
 * O comando numa linha, e quantas linhas ficaram de fora. Um script passado para um programa
 * (`@'…'@ | python -`, `python - <<'EOF'`) aparece pelo programa, não pela primeira linha dele.
 */
export function resumoDoComando(comando: string, limite = 160): { linha: string; mais: number } {
  const limpo = comandoLimpo(comando);
  const linhas = limpo.split("\n").filter((l) => l.trim());
  const colado = /^@(['"])[^\S\n]*\n([\s\S]*?)\n\1@\s*\|\s*([^\n]+)/.exec(limpo);
  if (colado) return { linha: cortarLinha(colado[3]!.trim(), limite), mais: linhas.length - 1 };
  const aqui = /^(.*?)\s*<<-?\s*(['"]?)([A-Za-z_]\w*)\2(.*)$/.exec(linhas[0] ?? "");
  if (aqui && linhas.length > 1) return { linha: cortarLinha(`${aqui[1]}${aqui[4]}`.trim(), limite), mais: linhas.length - 1 };
  return { linha: cortarLinha((linhas[0] ?? "").trim(), limite), mais: Math.max(0, linhas.length - 1) };
}

/** "Rodou `npm test`", "Rodou `python -` (+40 linhas)". */
function rodou(comando: string): string {
  const { linha, mais } = resumoDoComando(comando);
  return `Rodou \`${linha}\`${mais ? ` (+${mais} ${mais === 1 ? "linha" : "linhas"})` : ""}`;
}

/** Como um caminho começa: C:\, \\servidor\, /, ~, .., $HOME, $env:USERPROFILE. */
const COMECO_DE_CAMINHO = String.raw`(?:[A-Za-z]:[\\/]|\\\\[\w.-]+\\|~(?=[\\/]|$)|\.\.(?=[\\/]|$)|\/(?=[\w.])|\$(?:HOME|\{HOME\}|env:USERPROFILE)\b|%USERPROFILE%)`;

/**
 * Os caminhos que um comando cita (entre aspas, com espaços; ou soltos), para o hub ver se ele sai
 * da pasta da conversa. `~`, `$HOME` e `%USERPROFILE%` voltam como `~`. É uma leitura do texto: um
 * caminho montado por um script não aparece aqui.
 */
export function caminhosDoComando(comando: string): string[] {
  const achados = new Set<string>();
  const guardar = (bruto: string) => {
    const t = bruto.replace(/^(?:\$(?:HOME|\{HOME\}|env:USERPROFILE)\b|%USERPROFILE%)/i, "~").replace(/[.,;:]+$/, (p) => (/^\.\.?$/.test(bruto) ? p : ""));
    if (t) achados.add(t);
  };
  const semAspas = comando.replace(new RegExp(String.raw`(["'])(${COMECO_DE_CAMINHO}[^"'\n]*)\1`, "gi"), (_, _a, c: string) => {
    guardar(c);
    return " ";
  });
  for (const m of semAspas.matchAll(new RegExp(String.raw`(?:^|[\s=(,;])(${COMECO_DE_CAMINHO}[^\s"'\x60;|&<>(),]*)`, "gi"))) guardar(m[1]!);
  return [...achados].slice(0, 50);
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
  const limpo = comandoLimpo(comando);
  const git = /^\s*git\s/.test(limpo) || /[;&|]\s*git\s/.test(limpo);
  const risco = riscoDoComando(limpo);
  return {
    servico: git ? "git" : "terminal",
    acao: "executar",
    detalhe: `$ ${limpo}`,
    verbo: "rodar um comando em",
    equivalente: git ? "git" : "terminal",
    comando: limpo,
    semprePergunta: risco?.motivo,
    ...(risco?.sai ? { sai: true } : {}),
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
): { equivalente: string; resumo: string; alvo?: string | undefined; saida?: string | undefined; detalhe?: string | undefined; mais?: number; menos?: number } | undefined {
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
        return rodou(textoDe(entrada.command) ?? "");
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
        return rodou(textoDe(entrada.command) ?? "");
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
        return rodou(textoDe(entrada.comando) ?? textoDe(entrada.titulo) ?? "");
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
  // D115: o comando inteiro, quando a linha não mostra tudo (a pessoa abre para ver).
  const inteiro = comando ? (p.comando ?? "") : "";
  const detalhe = inteiro && resumoDoComando(inteiro).linha !== inteiro.trim() ? curtoDe(inteiro, 6000) : undefined;
  return { equivalente: p.equivalente, resumo: `${resumo}${semPedir}${diff}`, alvo, ...(saida ? { saida } : {}), ...(detalhe ? { detalhe } : {}), ...(linhas ? linhas : {}) };
}
