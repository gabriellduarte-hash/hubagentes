/**
 * Etapa 39 (§5.5): os critérios de pronto que o hub mede sozinho, antes de aceitar a entrega de
 * uma IA. O que não passa volta para a IA corrigir, junto com os números do texto (D97):
 * - o arquivo salvo existe e abre (PDF, Word, Excel, JSON, SVG, imagem);
 * - o PDF tem páginas, os gráficos que o texto cita e, na apresentação, uma página por slide;
 * - os arquivos do "Registro da etapa" (criados ou mudados) mudaram de verdade, pela cópia das pastas;
 * - os testes do projeto passam: o hub roda, só na pasta de código autorizada em que a parte mexeu.
 *
 * Quando não dá para medir (arquivo grande, teste que passa do tempo, comando que não existe), não
 * é problema: vira um aviso na entrega.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, sep } from "node:path";
import { campoVazio, type RegistroDaEtapa } from "@hubagentes/nucleo";
import type { CopiaDaPasta } from "./copias";

/** Um arquivo que a parte gravou pelas ferramentas do hub nesta tentativa. */
export interface ArquivoSalvo {
  caminho: string;
  ferramenta: string;
  /** Do salvar_arquivo em PDF: os gráficos que entraram, os que o texto cita mas não existem e os slides. */
  pdf?: InfoDoPdf | undefined;
}

export interface InfoDoPdf {
  graficos: number;
  faltando: string[];
  slides?: number | undefined;
}

export interface ProblemaDoCriterio {
  /** Uma linha curta, para a conversa. */
  texto: string;
  /** O que a IA precisa saber para corrigir (o fim da saída dos testes, por exemplo). */
  detalhe?: string | undefined;
}

export interface ResultadoDosCriterios {
  problemas: ProblemaDoCriterio[];
  /** O que passou, uma linha cada ("relatorio.pdf abre: 3 páginas, 2 gráficos"). */
  conferidos: string[];
  /** O que o hub não conseguiu medir (vai no aviso da entrega). */
  avisos: string[];
  /** As pastas em que os testes falharam: na volta, o hub roda de novo mesmo sem mudança. */
  testesFalhando: string[];
}

export interface ResultadoDoComando {
  codigo: number | null;
  saida: string;
  estourou: boolean;
}

export interface EntradaDosCriterios {
  salvos: readonly ArquivoSalvo[];
  registro?: RegistroDaEtapa | undefined;
  /** O que a parte mudou em cada pasta fotografada (Etapa 33). */
  mudancas: readonly CopiaDaPasta[];
  /** As pastas fotografadas antes da parte: nelas, o que não está nas mudanças não mudou. */
  fotografadas: readonly string[];
  /** Onde mais um arquivo do registro pode estar (as pastas em que a parte escreve, os Resultados). */
  ondeProcurar: readonly string[];
  /** Nomes que não contam no registro (os anexos e os arquivos que a parte só leu). */
  ignorar?: readonly string[] | undefined;
  /** As pastas autorizadas como projeto de código. */
  pastasDeCodigo: readonly string[];
  /** As pastas cujos testes falharam na volta anterior. */
  retestar?: readonly string[] | undefined;
  /** A parte pede gráfico (nas instruções ou no roteiro): o PDF sem nenhum não passa. */
  pedeGrafico?: boolean | undefined;
  /** Roda os testes. Sem ele (terminal bloqueado na tarefa), o hub não roda nada. */
  testar?: ((pasta: string, comando: string) => Promise<ResultadoDoComando>) | undefined;
  /** Antes de rodar cada comando (a conversa mostra "Conferindo: npm test"). */
  aoTestar?: ((comando: string) => void) | undefined;
}

/** Quantas pastas de testes o hub roda por entrega, no máximo. */
const MAXIMO_DE_TESTES = 2;
const LIMITE_LEITURA = 30 * 1024 * 1024;
const DOCUMENTOS = new Set([
  ".pdf", ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".md", ".txt", ".csv", ".tsv", ".json", ".html", ".htm",
  ".svg", ".png", ".jpg", ".jpeg", ".gif", ".xml", ".yaml", ".yml",
]);
const ZIP = new Set([".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".zip"]);
/** Mudar só estes não pede testes (texto, documentos e imagens). */
const NAO_E_CODIGO = new Set([".md", ".txt", ".pdf", ".docx", ".xlsx", ".pptx", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".csv", ".tsv"]);

const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};
const naoDiferencia = process.platform === "win32" || process.platform === "darwin";
const comparavel = (p: string) => (naoDiferencia ? p.toLowerCase() : p);
const dentro = (p: string, pasta: string) => comparavel(p) === comparavel(pasta) || comparavel(p).startsWith(comparavel(pasta.endsWith(sep) ? pasta : pasta + sep));
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ───────────── o arquivo abre ─────────────

/**
 * As páginas de um PDF: os objetos /Type /Page. Com os objetos comprimidos (sem nenhum à vista),
 * o /Count da árvore de páginas; sem os dois, undefined (não deu para contar).
 */
export function paginasDoPdf(bytes: Uint8Array): number | undefined {
  const texto = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
  const paginas = texto.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;
  if (paginas) return paginas;
  let maior = 0;
  for (const m of texto.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g)) {
    maior = Math.max(maior, Number(m[1] ?? m[2]));
  }
  if (maior) return maior;
  return /\/ObjStm\b/.test(texto) ? undefined : 0;
}

export type ArquivoConferido = { ok: true; paginas?: number | undefined } | { ok: false; motivo: string };

/** O arquivo existe e abre? Pelo começo dele (a assinatura do formato); o PDF, também pelas páginas. */
export function conferirArquivo(caminho: string): ArquivoConferido {
  let info: ReturnType<typeof statSync>;
  try {
    info = statSync(caminho);
  } catch {
    return { ok: false, motivo: "não existe" };
  }
  if (!info.isFile()) return { ok: true };
  const ext = extname(caminho).toLowerCase();
  if (!DOCUMENTOS.has(ext)) return { ok: true };
  if (info.size === 0) return { ok: false, motivo: "está vazio" };
  if (info.size > LIMITE_LEITURA) return { ok: true };
  let bytes: Buffer;
  try {
    bytes = readFileSync(caminho);
  } catch {
    return { ok: false, motivo: "não abre (sem permissão de leitura)" };
  }
  const comeca = (...assinatura: number[]) => assinatura.every((b, i) => bytes[i] === b);
  switch (ext) {
    case ".pdf": {
      if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) return { ok: false, motivo: "não abre: não é um PDF" };
      const paginas = paginasDoPdf(bytes);
      if (paginas === 0) return { ok: false, motivo: "não abre: o PDF não tem páginas" };
      return { ok: true, paginas };
    }
    case ".png":
      return comeca(0x89, 0x50, 0x4e, 0x47) ? { ok: true } : { ok: false, motivo: "não abre: não é uma imagem PNG" };
    case ".jpg":
    case ".jpeg":
      return comeca(0xff, 0xd8, 0xff) ? { ok: true } : { ok: false, motivo: "não abre: não é uma imagem JPEG" };
    case ".gif":
      return comeca(0x47, 0x49, 0x46, 0x38) ? { ok: true } : { ok: false, motivo: "não abre: não é uma imagem GIF" };
    case ".json":
      try {
        JSON.parse(bytes.toString("utf8").replace(/^﻿/, ""));
        return { ok: true };
      } catch {
        return { ok: false, motivo: "não abre: o JSON está quebrado" };
      }
    case ".svg":
      return /<svg[\s>]/i.test(bytes.toString("utf8")) ? { ok: true } : { ok: false, motivo: "não abre: não é um SVG" };
    default:
      if (ZIP.has(ext)) return comeca(0x50, 0x4b, 0x03, 0x04) ? { ok: true } : { ok: false, motivo: "não abre: o arquivo está corrompido" };
      return { ok: true };
  }
}

// ───────────── o registro da etapa ─────────────

/**
 * Os arquivos que o "Registro da etapa" diz que criou ou mudou. `exato`: o nome inteiro do item (com
 * espaços, se tiver); sem ele, só um pedaço com extensão (aí o hub não afirma que falta).
 */
export function arquivosDoRegistro(campo: string | undefined): { nome: string; exato: boolean }[] {
  if (!campo || campoVazio(campo)) return [];
  const achados = new Map<string, boolean>();
  for (const pedaco of campo.split(/[,;\n]|\s+e\s+(?=\S)/)) {
    // Os que a parte só leu ("vendas.xlsx (lido)") não contam.
    if (/\b(lid[oa]s?|leitura|consultad[oa]s?|entrada|anexad[oa]s?|anexos?|fontes?|origem)\b/i.test(pedaco)) continue;
    const link = /\]\(([^)\s]+)\)/.exec(pedaco)?.[1];
    const crase = /`([^`]+)`/.exec(pedaco)?.[1];
    const limpo = (link ?? crase ?? pedaco)
      .replace(/^\s*[-*•]\s*/, "")
      .replace(/[*_"'“”]/g, "")
      // A descrição depois do nome: "relatorio.pdf (novo)", "a.ts: o cálculo", "b.ts — testes".
      .replace(/(\s+\(|\s+[—–]|\s+-\s|:\s).*$/, "")
      .replace(/^(criad[oa]s?|mudad[oa]s?|editad[oa]s?|novos?|novas?|alterad[oa]s?)\s*:?\s+/i, "")
      .trim()
      .replace(/[.:]$/, "");
    if (/\.[A-Za-z][A-Za-z0-9]{0,5}$/.test(limpo) && !/^https?:/i.test(limpo)) {
      achados.set(limpo, true);
      continue;
    }
    const pedacoComExtensao = /[~\w.\\/-]*[\w-]\.[A-Za-z][A-Za-z0-9]{0,5}(?![\w/])/.exec(limpo)?.[0];
    if (pedacoComExtensao && !achados.has(pedacoComExtensao)) achados.set(pedacoComExtensao, false);
  }
  return [...achados].slice(0, 20).map(([nome, exato]) => ({ nome, exato }));
}

/** O nome do registro, sem o "Resultados/" do hub e com barras de um tipo só. */
const nomeNormal = (nome: string) => nome.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^Resultados\//i, "");

/** O caminho termina com o nome (inteiro, ou depois de uma barra)? Sem barra no nome, vale o nome do arquivo. */
function bate(caminho: string, nome: string): boolean {
  const c = comparavel(caminho.replace(/\\/g, "/"));
  const n = comparavel(nomeNormal(nome));
  if (c === n || c.endsWith(`/${n}`)) return true;
  return !n.includes("/") && comparavel(basename(caminho)) === n;
}

function conferirRegistro(e: EntradaDosCriterios, mudados: readonly string[], problemas: ProblemaDoCriterio[]) {
  const ignorar = new Set((e.ignorar ?? []).map((n) => comparavel(basename(n))));
  // Uma pasta só conta como "não mudou" se a lista de mudanças dela veio inteira.
  const completas = e.fotografadas.filter((p) => {
    const c = e.mudancas.find((m) => comparavel(m.pasta) === comparavel(real(p)) || comparavel(m.pasta) === comparavel(p));
    return !c || c.total <= c.mudancas.length;
  });
  for (const { nome, exato } of arquivosDoRegistro(e.registro?.arquivos)) {
    if (ignorar.has(comparavel(basename(nomeNormal(nome))))) continue;
    if (mudados.some((m) => bate(m, nome))) continue;
    const relativo = nomeNormal(nome);
    const candidatos = isAbsolute(nome) ? [nome] : [...new Set([...e.fotografadas, ...e.ondeProcurar])].map((p) => join(p, relativo));
    const achado = candidatos.find((c) => existsSync(c));
    if (achado) {
      const pasta = completas.find((p) => dentro(real(achado), real(p)));
      if (pasta) {
        problemas.push({
          texto: `${relativo} está no registro como criado ou mudado, mas não mudou nesta parte`,
          detalhe: `O "Registro da etapa" cita ${nome} em Arquivos, mas a cópia das pastas mostra que ele não mudou nesta parte. Faça a mudança que faltou ou tire o arquivo do registro.`,
        });
      }
      continue;
    }
    if (!exato) continue;
    // Um caminho (com pasta) que não está em lugar nenhum não existe. Um nome solto pode estar numa
    // subpasta: o hub só afirma quando a parte não criou nem mudou arquivo nenhum (com as pastas fotografadas).
    const caminho = isAbsolute(nome) || relativo.includes("/");
    if (caminho && (isAbsolute(nome) || e.ondeProcurar.length || e.fotografadas.length)) {
      problemas.push({
        texto: `${relativo} está no registro, mas não existe`,
        detalhe: `O "Registro da etapa" cita ${nome} em Arquivos, mas o hub não achou esse arquivo${isAbsolute(nome) ? "" : " nas pastas em que a parte escreve nem nos Resultados"}. Salve o arquivo (e confira o nome) ou tire-o do registro.`,
      });
    } else if (!mudados.length && e.fotografadas.length) {
      problemas.push({
        texto: `${relativo} está no registro, mas a parte não criou nem mudou nenhum arquivo`,
        detalhe: `O "Registro da etapa" cita ${nome} em Arquivos, mas a parte não salvou nem mudou nenhum arquivo (pela cópia das pastas). Salve o arquivo ou tire-o do registro.`,
      });
    }
  }
}

// ───────────── os testes ─────────────

function lerPequeno(caminho: string): string {
  try {
    return statSync(caminho).size < 512 * 1024 ? readFileSync(caminho, "utf8") : "";
  } catch {
    return "";
  }
}

function temTestesPython(pasta: string): boolean {
  const ehTeste = (n: string) => /^test_.*\.py$|_test\.py$/.test(n);
  try {
    if (readdirSync(pasta).some(ehTeste)) return true;
    for (const sub of ["tests", "test"]) {
      const p = join(pasta, sub);
      if (existsSync(p) && statSync(p).isDirectory() && readdirSync(p).some(ehTeste)) return true;
    }
  } catch {
    // pasta que não dá para ler: sem testes
  }
  return false;
}

/** O comando dos testes de uma pasta (npm, pytest, cargo, go, make), ou nada. */
export function comandoDeTestes(pasta: string): string | undefined {
  const tem = (n: string) => existsSync(join(pasta, n));
  if (tem("package.json")) {
    try {
      const pacote = JSON.parse(lerPequeno(join(pasta, "package.json"))) as { scripts?: Record<string, unknown> };
      const teste = pacote.scripts?.test;
      if (typeof teste === "string" && teste.trim() && !/no test specified/i.test(teste)) {
        return tem("pnpm-lock.yaml") ? "pnpm test" : tem("yarn.lock") ? "yarn test" : "npm test";
      }
    } catch {
      // package.json torto: segue procurando
    }
  }
  if (tem("Cargo.toml")) return "cargo test";
  if (tem("go.mod")) return "go test ./...";
  const python =
    tem("pytest.ini") || tem("conftest.py") || (tem("pyproject.toml") && /\[tool\.pytest/.test(lerPequeno(join(pasta, "pyproject.toml")))) || temTestesPython(pasta);
  if (python) {
    const venv = process.platform === "win32" ? join(".venv", "Scripts", "python.exe") : join(".venv", "bin", "python");
    return `${tem(venv) ? venv : process.platform === "win32" ? "python" : "python3"} -m pytest -q`;
  }
  if (tem("Makefile") && /^test\s*:/m.test(lerPequeno(join(pasta, "Makefile")))) return "make test";
  return undefined;
}

/** As pastas para testar: a mais perto de cada arquivo de código mudado, sem sair da pasta de código. */
function pastasParaTestar(e: EntradaDosCriterios, mudados: readonly string[]): string[] {
  const codigo = e.pastasDeCodigo.map(real);
  const raizes: string[] = [];
  const juntar = (p: string) => {
    if (!raizes.some((r) => comparavel(r) === comparavel(p))) raizes.push(p);
  };
  for (const arquivo of mudados) {
    if (NAO_E_CODIGO.has(extname(arquivo).toLowerCase())) continue;
    const arquivoReal = real(arquivo);
    const raiz = codigo.find((p) => dentro(arquivoReal, p));
    if (!raiz) continue;
    for (let d = dirname(arquivoReal); dentro(d, raiz); d = dirname(d)) {
      if (comandoDeTestes(d)) {
        juntar(d);
        break;
      }
      if (comparavel(d) === comparavel(raiz) || dirname(d) === d) break;
    }
  }
  for (const p of e.retestar ?? []) if (existsSync(p) && comandoDeTestes(p)) juntar(p);
  return raizes.slice(0, MAXIMO_DE_TESTES);
}

const fimDaSaida = (saida: string, limite = 2500) => {
  const limpa = saida.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").trim();
  return limpa.length > limite ? `…${limpa.slice(-limite)}` : limpa;
};

/** O registro diz que os testes passaram? */
const registroDizQuePassou = (testes: string | undefined) =>
  !!testes && !campoVazio(testes) && /\b(passa(ram|m|ndo|ou)?|ok|verde|sucesso|todos? (os )?testes)\b/i.test(testes) && !/\bfalh|\bn[aã]o passa/i.test(testes);

async function rodarTestes(e: EntradaDosCriterios, pastas: readonly string[], r: ResultadoDosCriterios) {
  if (!e.testar) return;
  for (const pasta of pastas) {
    const comando = comandoDeTestes(pasta);
    if (!comando) continue;
    const onde = basename(pasta) || pasta;
    e.aoTestar?.(comando);
    let feito: ResultadoDoComando;
    try {
      feito = await e.testar(pasta, comando);
    } catch (erro) {
      r.avisos.push(`O hub não conseguiu rodar os testes (${comando} em ${onde}): ${erro instanceof Error ? erro.message : String(erro)}.`);
      continue;
    }
    if (feito.estourou) {
      r.avisos.push(`Os testes (${comando} em ${onde}) passaram do tempo, e o hub não conseguiu conferir.`);
      continue;
    }
    if (feito.codigo === 127 || feito.codigo === 9009) {
      r.avisos.push(`O hub não conseguiu rodar os testes: ${comando.split(" ")[0]} não está instalado neste computador.`);
      continue;
    }
    if (feito.codigo === 0) {
      r.conferidos.push(`testes passaram (${comando} em ${onde})`);
      continue;
    }
    const disse = registroDizQuePassou(e.registro?.testes) ? `; o registro diz "${e.registro!.testes!.slice(0, 80)}"` : "";
    r.testesFalhando.push(pasta);
    r.problemas.push({
      texto: `os testes não passam (${comando} em ${onde}${disse})`,
      detalhe: [
        `O hub rodou \`${comando}\` em ${pasta}, e terminou com erro (código ${feito.codigo ?? "?"}). O fim da saída:`,
        "```",
        fimDaSaida(feito.saida),
        "```",
        "Corrija o código (ou o teste, se o teste estiver errado) até os testes passarem.",
      ].join("\n"),
    });
  }
}

// ───────────── tudo junto ─────────────

/** Confere os critérios que dá para medir. Nunca falha: o que não dá para medir vira aviso. */
export async function conferirCriterios(e: EntradaDosCriterios): Promise<ResultadoDosCriterios> {
  const r: ResultadoDosCriterios = { problemas: [], conferidos: [], avisos: [], testesFalhando: [] };
  const mudancasNasPastas = e.mudancas.flatMap((c) => c.mudancas.map((m) => ({ caminho: join(c.pasta, m.arquivo), tipo: m.tipo })));
  const mudados = [...new Set([...e.salvos.map((s) => s.caminho), ...mudancasNasPastas.map((m) => m.caminho)])];

  // O arquivo existe e abre: os salvos pelo hub e os documentos que a IA gravou sozinha.
  const conferir = new Map<string, InfoDoPdf | undefined>();
  for (const s of e.salvos) if (s.ferramenta === "salvar_arquivo") conferir.set(s.caminho, s.pdf);
  for (const m of mudancasNasPastas) {
    if (m.tipo !== "apagado" && DOCUMENTOS.has(extname(m.caminho).toLowerCase()) && !conferir.has(m.caminho)) conferir.set(m.caminho, undefined);
  }
  const pdfs: { nome: string; graficos: number }[] = [];
  for (const [caminho, pdf] of [...conferir].slice(0, 20)) {
    const nome = basename(caminho);
    const c = conferirArquivo(caminho);
    if (!c.ok) {
      r.problemas.push({
        texto: `${nome} ${c.motivo}`,
        detalhe: `O hub conferiu ${caminho} e ele ${c.motivo}. Salve o arquivo de novo, completo.`,
      });
      continue;
    }
    if (pdf) {
      pdfs.push({ nome, graficos: pdf.graficos });
      if (pdf.faltando.length) {
        r.problemas.push({
          texto: `${nome}: ${plural(pdf.faltando.length, "gráfico citado no texto não existe", "gráficos citados no texto não existem")} (${pdf.faltando.slice(0, 4).join(", ")})`,
          detalhe: `O texto do PDF cita ${pdf.faltando.length === 1 ? "este gráfico, que não foi feito" : "estes gráficos, que não foram feitos"}: ${pdf.faltando.join(", ")}. Faça cada gráfico com fazer_grafico e use no texto o caminho que ele devolve (Resultados/graficos/…svg), ou tire a imagem.`,
        });
        continue;
      }
      if (pdf.slides && c.paginas !== undefined && c.paginas < pdf.slides) {
        r.problemas.push({
          texto: `${nome}: a apresentação tem ${pdf.slides} slides, mas o PDF saiu com ${plural(c.paginas, "página", "páginas")}`,
          detalhe: `A apresentação tem ${pdf.slides} slides no texto, mas o PDF saiu com ${plural(c.paginas, "página", "páginas")}. Separe os slides com títulos (# ou ##) ou com uma linha "---" e salve de novo.`,
        });
        continue;
      }
    }
    const detalhes = [
      ...(c.paginas !== undefined ? [plural(c.paginas, "página", "páginas")] : []),
      ...(pdf?.graficos ? [plural(pdf.graficos, "gráfico", "gráficos")] : []),
    ];
    if (r.conferidos.length < 6) r.conferidos.push(`${nome} abre${detalhes.length ? `: ${detalhes.join(", ")}` : ""}`);
  }
  // A parte pede gráfico e o PDF que ela fez não tem nenhum.
  if (e.pedeGrafico && pdfs.length && pdfs.every((p) => p.graficos === 0)) {
    const nome = pdfs[0]!.nome;
    r.problemas.push({
      texto: `${nome} não tem gráfico, e a parte pede`,
      detalhe: `A parte pede gráfico, mas ${nome} saiu sem nenhum. Faça o gráfico com fazer_grafico, ponha no texto como imagem (![nome](Resultados/graficos/…svg)) e salve o PDF de novo.`,
    });
  }

  conferirRegistro(e, mudados, r.problemas);
  await rodarTestes(e, pastasParaTestar(e, mudados), r);
  return r;
}
