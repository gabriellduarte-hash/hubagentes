/**
 * Ferramentas de código do Patch (etapa 7, arquitetura §4.1): ler, buscar e editar código,
 * terminal e git, sempre dentro das pastas autorizadas e sob o motor de permissões.
 *
 * - Editar devolve o diff de cada mudança.
 * - Terminal: comandos que só leem ou testam rodam direto; o resto pergunta; os perigosos
 *   (sudo, rm -rf /, curl | sh, push...) são negados. Roda com tempo e saída limitados, sem
 *   as variáveis de ambiente que parecem segredo.
 * - Git: status, diff, log, branch e criar branch direto; commit SEMPRE pergunta, mostrando o
 *   diff; push e merge não existem aqui (ficam com a pessoa).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { type ContextoCaixa, curto, type Feito, liberar, protegerConhecimento } from "./caixa";
import { encerrarProcesso } from "./programas";

const LIMITE_SAIDA = 30_000;
const TEMPO_COMANDO = 120_000;
const IGNORADAS = new Set(["node_modules", ".git", "dist", "build", ".next", "target", "__pycache__", ".venv", "venv", ".cache", "coverage"]);

const cortarSaida = (texto: string) =>
  texto.length > LIMITE_SAIDA ? `[início cortado: ${texto.length - LIMITE_SAIDA} caracteres]\n${texto.slice(-LIMITE_SAIDA)}` : texto;

// ───────────── política de comandos ─────────────

export type DecisaoComando = { tipo: "permitir" } | { tipo: "pedir"; motivo: string } | { tipo: "negar"; motivo: string };

const PERIGOSOS: [RegExp, string][] = [
  [/(^|[\s;&|])(sudo|su|doas|pkexec)\s/, "pede privilégio de administrador"],
  [/\brm\s+(-[a-zA-Z]*\s+)*(\/|~|\$HOME|\*)(\s|$)/, "apagaria a raiz, a pasta pessoal ou tudo"],
  [/\b(mkfs|fdisk|parted)\b|\bdd\s+if=|>\s*\/dev\/(sd|nvme|hd)/, "mexe direto em discos"],
  [/\b(shutdown|reboot|poweroff|halt)\b/, "desliga ou reinicia o computador"],
  [/(curl|wget)[^|;&]*\|\s*(ba|z|da)?sh\b/, "baixa e roda um script da internet"],
  [/:\(\)\s*\{/, "é uma bomba de processos"],
  [/\bchmod\s+(-R\s+)?777\s+\//, "abre permissões do sistema"],
  [/\bgit\s+push\b/, "publicar (push) fica com você"],
  [/\.ssh\b|\.gnupg\b|\.aws\b|\.hubagentes\b|\.git-credentials\b/, "encosta em credenciais ou no cofre do hub"],
  // Windows (D43): o cmd e o PowerShell.
  [/\brunas\b|-verb\s+runas\b/i, "pede privilégio de administrador"],
  [/\b(del|erase|rd|rmdir|remove-item|ri)\b[^|&;]*\s("?[a-z]:\\?\*?"?|%userprofile%|%homepath%|\$env:userprofile|\$home|~)(\s|$)/i, "apagaria um disco ou a pasta pessoal"],
  [/\bformat(\.com)?\s+[a-z]:|\b(diskpart|bcdedit)\b|\bvssadmin\s+delete\b|\bcipher\s+\/w\b/i, "mexe direto em discos ou no sistema"],
  [/\b(restart|stop)-computer\b/i, "desliga ou reinicia o computador"],
  [/\b(iwr|irm|invoke-webrequest|invoke-restmethod)\b[^;&]*\|\s*(iex|invoke-expression)\b/i, "baixa e roda um script da internet"],
  [/\breg(\.exe)?\s+delete\s+hk(lm|ey_local_machine)\b/i, "apaga configurações do sistema"],
];

/** Começos de comando que só leem, testam ou constroem. */
const SEGUROS = [
  /^(ls|pwd|cat|head|tail|wc|grep|rg|tree|which|echo|true|stat|file|du -s?h?|diff)\b/,
  /^(dir|type|where|findstr)\b/i, // Windows: listar, ler e procurar
  /^find\b(?!.*(-delete|-exec))/,
  /^git (status|diff|log|show|branch( --list)?$|rev-parse|ls-files|blame)\b/,
  /^(npm|pnpm|yarn|bun) (test|t|run [\w:.-]+|ls|outdated|-v|--version)\b/,
  /^npx (vitest|tsc|jest|eslint|prettier --check|biome (check|lint)|mocha)\b/,
  /^(tsc|vitest|jest|eslint|mocha|pytest|ruff check|mypy|flake8|deno test|deno check)\b/,
  /^python3? (-m (pytest|unittest|mypy|ruff)\b|[\w./-]+\.py\b)/,
  /^node [\w./-]+\.(m?js|cjs|ts)\b/,
  /^(make|just) (test|check|lint|build)\b/,
  /^(cargo (test|build|check|clippy|fmt --check)|go (test|build|vet))\b/,
];

/** Decide o que fazer com um comando, pedaço por pedaço (&&, ||, ;, |). */
export function classificarComando(comando: string): DecisaoComando {
  for (const [padrao, motivo] of PERIGOSOS) if (padrao.test(comando)) return { tipo: "negar", motivo };
  if (/(^|[^>])>{1,2}(?!&)/.test(comando.replace(/2>&1|>\s*\/dev\/null/g, ""))) return { tipo: "pedir", motivo: "grava a saída num arquivo" };
  // Caminhos fora do projeto: "../", "/etc" ou "C:\" (opções do Windows, como /s e /q, não contam).
  if (/\.\.[\\/]/.test(comando) || /(^|\s)\/(?!dev\/null)(?![a-z?]{1,2}(?:[\s:]|$))[\w.]/i.test(comando) || /(^|[\s"'=])[a-z]:[\\/]/i.test(comando)) {
    return { tipo: "pedir", motivo: "usa caminhos fora do projeto" };
  }
  const pedacos = comando.split(/&&|\|\||;|\|/).map((p) => p.trim()).filter(Boolean);
  const desconhecido = pedacos.find((p) => !SEGUROS.some((s) => s.test(p)));
  if (desconhecido) return { tipo: "pedir", motivo: `"${desconhecido.split(/\s+/).slice(0, 3).join(" ")}" pode mudar coisas` };
  return { tipo: "permitir" };
}

/** Variáveis de ambiente sem segredo (tokens e chaves do hub não vão para os comandos). */
export function ambienteLimpo(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/token|secret|senha|password|passwd|api_?key|chave|credential|private/i.test(k)),
  );
}

/** Roda e junta a saída; mata o grupo de processos no tempo limite. */
function rodar(
  comando: string,
  args: string[] | null,
  pasta: string,
  tempo = TEMPO_COMANDO,
  mais: NodeJS.ProcessEnv = {},
  sinal?: AbortSignal,
): Promise<{ codigo: number | null; saida: string; estourou: boolean }> {
  return new Promise((pronto) => {
    const env = { ...ambienteLimpo(), ...mais };
    const filho = args
      ? spawn(comando, args, { cwd: pasta, env, detached: process.platform !== "win32", windowsHide: true })
      : spawn(comando, { cwd: pasta, env, shell: true, detached: process.platform !== "win32", windowsHide: true });
    let saida = "";
    let estourou = false;
    const juntar = (d: Buffer) => {
      saida += d.toString("utf8");
      if (saida.length > 4 * LIMITE_SAIDA) saida = saida.slice(-2 * LIMITE_SAIDA);
    };
    filho.stdout?.on("data", juntar);
    filho.stderr?.on("data", juntar);
    const relogio = setTimeout(() => {
      estourou = true;
      // O comando e o que ele abriu (no Windows, pelo taskkill /T).
      encerrarProcesso(filho, true);
    }, tempo);
    // Etapa 39: a pessoa parou a parte enquanto o hub rodava os testes.
    const parar = () => encerrarProcesso(filho, true);
    sinal?.addEventListener("abort", parar, { once: true });
    const fim = () => {
      clearTimeout(relogio);
      sinal?.removeEventListener("abort", parar);
    };
    filho.on("error", (e) => {
      fim();
      pronto({ codigo: 127, saida: `${saida}${e.message}`, estourou });
    });
    filho.on("close", (codigo) => {
      fim();
      pronto({ codigo, saida, estourou });
    });
  });
}

/**
 * Etapa 39: os testes que o hub roda para conferir uma parte de código. Sem terminal (CI=1, para
 * nenhum teste ficar esperando mudanças) e com mais tempo que um comando da IA.
 */
export function rodarTestesDoHub(pasta: string, comando: string, sinal?: AbortSignal, tempo = 5 * 60_000) {
  return rodar(comando, null, pasta, tempo, { CI: "1" }, sinal);
}

// ───────────── as ferramentas ─────────────

function lerTexto(caminho: string, ctx: ContextoCaixa): string {
  let info: ReturnType<typeof statSync>;
  try {
    info = statSync(caminho);
  } catch {
    throw new Error(`Não existe: ${curto(caminho, ctx.permissoes.casa)}.`);
  }
  if (info.isDirectory()) throw new Error(`${curto(caminho, ctx.permissoes.casa)} é uma pasta: use buscar_codigo ou listar_pasta.`);
  if (info.size > 2 * 1024 * 1024) throw new Error(`${curto(caminho, ctx.permissoes.casa)} passa de 2 MB.`);
  const bytes = readFileSync(caminho);
  if (bytes.includes(0)) throw new Error(`${curto(caminho, ctx.permissoes.casa)} não é texto.`);
  return bytes.toString("utf8");
}

async function lerCodigo(ctx: ContextoCaixa, a: { caminho: string; de?: number; ate?: number }): Promise<Feito> {
  const caminho = ctx.permissoes.resolver(a.caminho);
  await liberar(ctx, "ler_codigo", "ler", caminho);
  const linhas = lerTexto(caminho, ctx).split("\n");
  const de = Math.max(1, a.de ?? 1);
  const ate = Math.min(linhas.length, a.ate ?? de + 399, de + 1999);
  const largura = String(ate).length;
  const trecho = linhas.slice(de - 1, ate).map((l, i) => `${String(de + i).padStart(largura)} | ${l}`);
  const resto = ate < linhas.length ? `\n(o arquivo tem ${linhas.length} linhas; peça de=${ate + 1} para continuar)` : "";
  return {
    caminho,
    paraModelo: `${curto(caminho, ctx.permissoes.casa)} (linhas ${de}–${ate}):\n${trecho.join("\n")}${resto}`,
    resumo: `Leu ${curto(caminho, ctx.permissoes.casa)} (linhas ${de}–${ate})`,
  };
}

async function buscarCodigo(ctx: ContextoCaixa, a: { padrao: string; caminho?: string; arquivos?: string }): Promise<Feito> {
  const pasta = ctx.permissoes.resolver(a.caminho);
  await liberar(ctx, "buscar_codigo", "listar", pasta);
  let regex: RegExp;
  try {
    regex = new RegExp(a.padrao, "i");
  } catch {
    regex = new RegExp(a.padrao.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  }
  const filtro = a.arquivos?.trim() ? new RegExp(`^${a.arquivos.trim().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i") : undefined;
  const achados: string[] = [];
  let vistos = 0;
  const andar = (dir: string) => {
    if (achados.length >= 100 || vistos > 3000) return;
    let itens: import("node:fs").Dirent[];
    try {
      itens = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const i of itens) {
      if (achados.length >= 100) return;
      const caminho = join(dir, i.name);
      if (i.isDirectory()) {
        if (!IGNORADAS.has(i.name) && !i.name.startsWith(".")) andar(caminho);
        continue;
      }
      if (!i.isFile() || (filtro && !filtro.test(i.name))) continue;
      vistos++;
      let texto: string;
      try {
        if (statSync(caminho).size > 1024 * 1024) continue;
        const bytes = readFileSync(caminho);
        if (bytes.includes(0)) continue;
        texto = bytes.toString("utf8");
      } catch {
        continue;
      }
      texto.split("\n").forEach((linha, n) => {
        if (achados.length < 100 && regex.test(linha)) achados.push(`${relative(pasta, caminho)}:${n + 1}: ${linha.trim().slice(0, 200)}`);
      });
    }
  };
  andar(pasta);
  return {
    caminho: pasta,
    paraModelo: achados.length ? `${achados.length >= 100 ? "Primeiros 100 resultados" : `${achados.length} resultado(s)`} para /${a.padrao}/:\n${achados.join("\n")}` : `Nada encontrado para /${a.padrao}/.`,
    resumo: `Buscou "${a.padrao}" em ${curto(pasta, ctx.permissoes.casa)} (${achados.length} ${achados.length === 1 ? "resultado" : "resultados"})`,
  };
}

/** Diff curto da troca, com 2 linhas de contexto e o número das linhas. */
export function diffDaTroca(nome: string, antes: string, inicio: number, velho: string, novo: string): string {
  const linhaInicio = antes.slice(0, inicio).split("\n").length;
  const todas = antes.split("\n");
  const velhas = velho.split("\n");
  const novas = novo.split("\n");
  const ctxAntes = todas.slice(Math.max(0, linhaInicio - 3), linhaInicio - 1);
  const ctxDepois = todas.slice(linhaInicio - 1 + velhas.length, linhaInicio - 1 + velhas.length + 2);
  return [
    `--- a/${nome}`,
    `+++ b/${nome}`,
    `@@ linha ${linhaInicio} @@`,
    ...ctxAntes.map((l) => `  ${l}`),
    ...velhas.map((l) => `- ${l}`),
    ...novas.map((l) => `+ ${l}`),
    ...ctxDepois.map((l) => `  ${l}`),
  ].join("\n");
}

async function editarCodigo(ctx: ContextoCaixa, a: { caminho: string; procurar: string; trocar: string }): Promise<Feito> {
  const caminho = ctx.permissoes.resolver(a.caminho);
  protegerConhecimento(caminho);
  const nome = basename(caminho);
  if (!a.procurar) {
    if (existsSync(caminho)) throw new Error(`${curto(caminho, ctx.permissoes.casa)} já existe: use procurar com o trecho a trocar.`);
    await liberar(ctx, "editar_codigo", "escrever", caminho);
    mkdirSync(dirname(caminho), { recursive: true });
    writeFileSync(caminho, a.trocar);
    return {
      caminho,
      paraModelo: `Criado: ${curto(caminho, ctx.permissoes.casa)} (${a.trocar.split("\n").length} linhas).`,
      resumo: `Criou ${curto(caminho, ctx.permissoes.casa)}`,
    };
  }
  const antes = lerTexto(caminho, ctx);
  const vezes = antes.split(a.procurar).length - 1;
  if (vezes === 0) throw new Error(`Não achei o trecho exato em ${nome}. Leia o arquivo de novo (ler_codigo) e copie o trecho igualzinho.`);
  if (vezes > 1) throw new Error(`O trecho aparece ${vezes} vezes em ${nome}: inclua linhas em volta para ficar único.`);
  const inicio = antes.indexOf(a.procurar);
  const diff = diffDaTroca(nome, antes, inicio, a.procurar, a.trocar);
  await liberar(ctx, "editar_codigo", "editar", caminho, diff);
  const tmp = `${caminho}.${process.pid}.tmp`;
  writeFileSync(tmp, antes.slice(0, inicio) + a.trocar + antes.slice(inicio + a.procurar.length));
  renameSync(tmp, caminho);
  return { caminho, paraModelo: `Editado:\n${diff}`, resumo: `Editou ${curto(caminho, ctx.permissoes.casa)}\n${diff}` };
}

async function terminal(ctx: ContextoCaixa, a: { comando: string; pasta?: string }): Promise<Feito> {
  const pasta = ctx.permissoes.resolver(a.pasta);
  const politica = classificarComando(a.comando);
  if (politica.tipo === "negar") throw new Error(`Comando bloqueado: ${politica.motivo}.`);
  // A pasta precisa ser de projeto de código; o comando, seguro (senão, pergunta mostrando o comando).
  const pastaOk = ctx.permissoes.decidir("executar", pasta);
  if (pastaOk.tipo === "negar") throw new Error(`Não é permitido rodar em ${curto(pasta, ctx.permissoes.casa)}: ${pastaOk.motivo}.`);
  if (pastaOk.tipo === "pedir" || politica.tipo === "pedir") {
    const motivo = pastaOk.tipo === "pedir" ? pastaOk.motivo : (politica as { motivo: string }).motivo;
    const ok = await ctx.perguntar({ ferramenta: "terminal", acao: "executar", caminho: pasta, motivo, detalhe: `$ ${a.comando}` });
    if (!ok) throw new Error(`A pessoa não deixou rodar: ${a.comando}`);
  }
  if (!existsSync(pasta) || !statSync(pasta).isDirectory()) throw new Error(`A pasta ${curto(pasta, ctx.permissoes.casa)} não existe.`);
  const r = await rodar(a.comando, null, pasta);
  const fim = r.estourou ? "[parado: passou de 2 minutos]" : `[código de saída ${r.codigo}]`;
  return {
    caminho: pasta,
    paraModelo: `$ ${a.comando}\n${cortarSaida(r.saida.trimEnd())}\n${fim}`,
    resumo: `Rodou \`${a.comando}\` (${r.estourou ? "parado por tempo" : r.codigo === 0 ? "deu certo" : `saída ${r.codigo}`})`,
  };
}

async function gitDo(ctx: ContextoCaixa, a: { acao: string; nome?: string; mensagem?: string; pasta?: string }): Promise<Feito> {
  const pasta = ctx.permissoes.resolver(a.pasta);
  const pastaOk = ctx.permissoes.decidir("executar", pasta);
  if (pastaOk.tipo === "negar") throw new Error(`Não é permitido usar git em ${curto(pasta, ctx.permissoes.casa)}.`);
  if (pastaOk.tipo === "pedir") {
    const ok = await ctx.perguntar({ ferramenta: "git", acao: "executar", caminho: pasta, motivo: pastaOk.motivo, detalhe: `git ${a.acao}` });
    if (!ok) throw new Error("A pessoa não deixou usar o git aqui.");
  }
  const git = async (...args: string[]) => {
    const r = await rodar("git", args, pasta, 60_000);
    if (r.codigo !== 0) throw new Error(`git ${args[0]} falhou: ${r.saida.trim().slice(0, 600)}`);
    return r.saida.trimEnd();
  };
  const curta = curto(pasta, ctx.permissoes.casa);
  switch (a.acao) {
    case "status":
      return { caminho: pasta, paraModelo: (await git("status", "--short", "--branch")) || "(nada mudou)", resumo: `git status em ${curta}` };
    case "diff": {
      const d = await git("diff", "HEAD");
      return { caminho: pasta, paraModelo: cortarSaida(d) || "(sem mudanças)", resumo: `git diff em ${curta}` };
    }
    case "log":
      return { caminho: pasta, paraModelo: await git("log", "--oneline", "-n", "15"), resumo: `git log em ${curta}` };
    case "branch":
      return { caminho: pasta, paraModelo: await git("branch", "--list"), resumo: `git branch em ${curta}` };
    case "criar_branch": {
      const nome = a.nome?.trim() ?? "";
      if (!/^[\w][\w./-]{0,80}$/.test(nome) || nome.includes("..")) throw new Error("Dê um nome de branch simples, como corrige-soma.");
      await git("switch", "-c", nome);
      return { caminho: pasta, paraModelo: `Branch ${nome} criada e escolhida.`, resumo: `Criou a branch ${nome} em ${curta}` };
    }
    case "commit": {
      const mensagem = a.mensagem?.trim();
      if (!mensagem) throw new Error("Escreva a mensagem do commit.");
      await git("add", "-A");
      const diff = await git("diff", "--cached", "--stat", "--patch");
      if (!diff) throw new Error("Não há mudanças para o commit.");
      // Commit sempre pergunta, mostrando o diff (arquitetura §4.1).
      const ok = await ctx.perguntar({
        ferramenta: "git",
        acao: "escrever",
        caminho: pasta,
        motivo: `commit "${mensagem}": confira o diff`,
        detalhe: cortarSaida(diff),
      });
      if (!ok) {
        await git("reset", "-q");
        throw new Error("A pessoa não aprovou o commit. As mudanças continuam nos arquivos, sem commit.");
      }
      await git("commit", "-q", "-m", mensagem);
      const hash = await git("rev-parse", "--short", "HEAD");
      return { caminho: pasta, paraModelo: `Commit ${hash}: ${mensagem}`, resumo: `Fez o commit ${hash} em ${curta}: ${mensagem}` };
    }
    default:
      throw new Error(`Ação de git desconhecida: ${a.acao}.`);
  }
}

export async function executarCodigo(id: string, args: Record<string, unknown>, ctx: ContextoCaixa): Promise<Feito> {
  switch (id) {
    case "ler_codigo":
      return lerCodigo(ctx, args as { caminho: string; de?: number; ate?: number });
    case "buscar_codigo":
      return buscarCodigo(ctx, args as { padrao: string; caminho?: string; arquivos?: string });
    case "editar_codigo":
      return editarCodigo(ctx, args as { caminho: string; procurar: string; trocar: string });
    case "terminal":
      return terminal(ctx, args as { comando: string; pasta?: string });
    case "git":
      return gitDo(ctx, args as { acao: string; nome?: string; mensagem?: string; pasta?: string });
    default:
      throw new Error(`Ferramenta de código desconhecida: ${id}.`);
  }
}
