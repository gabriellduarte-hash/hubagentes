/**
 * Caixa de ferramentas do hub (etapa 3): o que os agentes podem pedir para fazer no
 * computador. Cada ferramenta passa pelo motor de permissões antes de encostar no disco.
 *
 * - ler_arquivo: Word, Excel, PDF, texto, CSV, HTML, e-mail (o mesmo leitor dos anexos, D18).
 * - listar_pasta: o que tem numa pasta, para o agente achar o arquivo certo.
 * - salvar_arquivo: .docx e .xlsx de verdade (os geradores de D07) ou texto.
 */
import { type Dirent, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, normalize, resolve, sep } from "node:path";
import {
  arquivosDaSaida,
  type DadosDoGrafico,
  dadosDaTabela,
  dadosDasLinhas,
  emailsNoTexto,
  graficoSvg,
  htmlParaImprimir,
  LIMITE_DE_TEXTO,
  lerArquivo,
  markdownParaHtml,
  markdownParaTexto,
  nomeDeArquivo,
  PASTA_DE_CONHECIMENTO,
  slidesDoMarkdown,
  tabelaDoGrafico,
  type TipoDeDocumento,
  type TipoDeGrafico,
} from "@hubagentes/nucleo";
import { executarCodigo } from "./codigo";
import type { InfoDoPdf } from "./criterios";
import { chamarGithub, type ContaEmail, enviarEmail, previaDoEmail } from "./integracoes";
import { type BancoDeDados, consultarDados, linhasDaConsulta, montarBanco, tabelasDoArquivo } from "./dados";
import type { Acao, Permissoes } from "./permissoes";
import { buscarNaWeb, lerPagina } from "./web";
import { type Envio, enviarComCuidado, frasesDoNaoEnvio, type RegistroDeEnvios } from "./envios";

export interface PedidoDePermissao {
  ferramenta: string;
  acao: Acao;
  caminho: string;
  motivo: string;
  /** O que vai acontecer, para a pessoa decidir: o comando, ou o diff do commit (etapa 7). */
  detalhe?: string;
  /** Algo que merece atenção antes de permitir (D36): um destinatário que não está no pedido. */
  alerta?: string;
  /** D64: o que a IA quer, em palavras ("enviar pelo Gmail para"). Sem nada, a tela monta pela ação. */
  verbo?: string;
  /** D64: o rótulo do botão "sempre". null: sem o botão. Sem nada: "Sempre nesta pasta" (as pastas). */
  sempre?: string | null;
  /** D64: chamado quando a pessoa escolhe o "sempre" (no lugar de autorizar a pasta). */
  aoLembrar?: () => void;
  /** Etapa 33: os rótulos dos botões, quando "Permitir" e "Negar" não dizem o que acontece. */
  rotulos?: { sim: string; nao: string };
}

export interface ContextoCaixa {
  permissoes: Permissoes;
  /** Integrações (etapa 8): a conta de e-mail e o token do GitHub (do cofre). */
  integracoes?: {
    contaEmail(): { conta: ContaEmail; senha: string } | undefined;
    tokenGithub(): string | undefined;
    criarTransporte?: Parameters<typeof enviarEmail>[3];
    buscar?: typeof fetch;
  };
  /** D53: imprimir HTML em PDF (o app desktop faz com o Chromium dele; fora dele, não há). */
  gerarPdf?: ((html: string) => Promise<Uint8Array>) | undefined;
  /** Web (etapa 6): a chave da Tavily (opcional, D41) e, nos testes, o fetch e o DNS simulados. */
  web?: {
    chaveBusca(): string | undefined;
    buscar?: typeof fetch;
    resolver?: (host: string) => Promise<{ address: string }[]>;
  };
  /**
   * Os arquivos que a pessoa anexou a este pedido (D35), com o original guardado pelo hub. O
   * agente chega a eles pelo nome; anexar é a permissão (nenhuma pasta precisa ser liberada).
   */
  anexos?: readonly { nome: string; caminho: string }[];
  /** Os endereços de e-mail que a pessoa escreveu no pedido (D36), para conferir o destinatário. */
  emailsDoPedido?: readonly string[];
  /**
   * D53: os endereços que a pessoa aprovou ao agendar a tarefa (só numa execução do agendamento).
   * O envio para eles sai sem perguntar: ela já confirmou, e no horário ninguém está olhando.
   */
  enviosAprovados?: readonly string[] | undefined;
  /**
   * Etapa 15: a tarefa é de um projeto. O atualizar_projeto passa por aqui: o hub grava o estado
   * ou registra a proposta (ver projetos.ts).
   */
  projeto?: { atualizar(args: ArgsDoProjeto): Feito; buscar?(consulta: string): Feito } | undefined;
  /** Pergunta à pessoa e espera a resposta (a etapa fica parada). true = pode. */
  perguntar(pedido: PedidoDePermissao): Promise<boolean>;
  /**
   * Etapa 33: onde ficam os envios desta etapa (a chave de cada um), para nada sair duas vezes na
   * mesma execução. Sem isto (testes, comparação de IAs), o envio sai direto.
   */
  envios?: { registro: RegistroDeEnvios; tarefa_id: string; execucao_id: string; no_id: string } | undefined;
  /**
   * Etapa 35: a pasta Resultados da tarefa (a que a pessoa vê no app). O hub escreve lá sem
   * perguntar (é a pasta dele) e nunca por cima: um nome que já existe ganha " (2)".
   */
  resultados?: { pasta: string } | undefined;
  /** Etapa 35: lê um arquivo do Google Drive como texto (pela conexão do Google, com as regras dela). */
  drive?: { ler(id: string): Promise<string> } | undefined;
}

export interface ArgsDoProjeto {
  documento: TipoDeDocumento;
  conteudo: string;
  titulo?: string | undefined;
  motivo?: string | undefined;
}

/** Um caminho dentro de alguma `.hubagentes/` (Etapa 15): os agentes escrevem lá só pelo atualizar_projeto. */
export const naPastaDeConhecimento = (caminho: string) => normalize(caminho).split(/[\\/]/).includes(PASTA_DE_CONHECIMENTO);

/** Recusa escrever na pasta de conhecimento por fora do atualizar_projeto. */
export function protegerConhecimento(caminho: string) {
  if (naPastaDeConhecimento(caminho)) {
    throw new Error(`${PASTA_DE_CONHECIMENTO} é a pasta de conhecimento do projeto: para registrar nela, use atualizar_projeto (o estado muda na hora; o resto vira proposta para a pessoa).`);
  }
}

/** O anexo do pedido com esse nome ("relatório.docx", "anexo:relatório.docx" ou um caminho que termina nele). */
export function anexoPorNome(ctx: ContextoCaixa, pedido: string) {
  const alvo = pedido.trim().replace(/^anexo:\s*/i, "").toLowerCase();
  const fim = alvo.split(/[\\/]/).pop() ?? alvo;
  return ctx.anexos?.find((a) => a.nome.toLowerCase() === alvo || a.nome.toLowerCase() === fim);
}

export interface Feito {
  /** O que volta para o modelo. */
  paraModelo: string;
  /** Uma linha para o registro da conversa ("Leu relatório.xlsx (2.300 caracteres)"). */
  resumo: string;
  caminho: string;
  /** Um arquivo para o visualizador abrir a partir da conversa (D53). */
  arquivo?: string;
  /** Etapa 39: o PDF salvo, para a conferência (os gráficos que entraram e os que faltaram). */
  pdf?: InfoDoPdf;
}

const LIMITE_LEITURA = 20 * 1024 * 1024;
const LIMITE_ESCRITA = 5 * 1024 * 1024;
const LIMITE_ITENS = 200;

/** "~/Documentos/x.docx": mais curto para a tela e para o modelo. */
export const curto = (caminho: string, casa = homedir()) =>
  caminho === casa ? "~" : caminho.startsWith(`${casa}${sep}`) ? `~${sep}${caminho.slice(casa.length + 1)}` : caminho;

const numero = (n: number) => n.toLocaleString("pt-BR");
const tamanho = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${numero(Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;

async function textoDoPdf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const carregamento = pdfjs.getDocument({ data: bytes, useSystemFonts: false });
  const doc = await carregamento.promise;
  const paginas: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const conteudo = await (await doc.getPage(i)).getTextContent();
    paginas.push(conteudo.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join(""));
    if (paginas.join("").length > LIMITE_DE_TEXTO) break;
  }
  await carregamento.destroy();
  return paginas.join("\n\n").replace(/[ \t]+\n/g, "\n").trim();
}

/** Confere a permissão; pergunta se precisar. Lança com o motivo se não puder. */
export async function liberar(ctx: ContextoCaixa, ferramenta: string, acao: Acao, caminho: string, detalhe?: string) {
  const d = ctx.permissoes.decidir(acao, caminho);
  if (d.tipo === "negar") throw new Error(`Não é permitido usar ${curto(caminho, ctx.permissoes.casa)}: ${d.motivo}.`);
  if (d.tipo === "pedir") {
    const ok = await ctx.perguntar({ ferramenta, acao, caminho, motivo: d.motivo, ...(detalhe ? { detalhe } : {}) });
    if (!ok) throw new Error(`A pessoa não permitiu ${acao === "escrever" ? "salvar em" : "abrir"} ${curto(caminho, ctx.permissoes.casa)} (${d.motivo}).`);
  }
}

const RESULTADOS = /^resultados(?:[\\/]|$)/i;

/** A pasta Resultados da tarefa, já criada e com o caminho real (ou undefined, fora de uma tarefa). */
function pastaDosResultados(ctx: ContextoCaixa): string | undefined {
  if (!ctx.resultados) return undefined;
  mkdirSync(ctx.resultados.pasta, { recursive: true });
  return realpathSync.native(ctx.resultados.pasta);
}

/**
 * Etapa 35: o caminho nos Resultados da tarefa ("Resultados/Reports/x.pdf", ou o caminho completo
 * de algo lá dentro), ou undefined se for outro lugar. Sair dos Resultados com ".." é erro.
 */
export function caminhoNosResultados(ctx: ContextoCaixa, pedido: string): string | undefined {
  const base = pastaDosResultados(ctx);
  return base ? dentroDosResultados(base, pedido, (c) => ctx.permissoes.resolver(c)) : undefined;
}

function dentroDosResultados(base: string, pedido: string, resolver: (c: string) => string): string | undefined {
  const t = pedido.trim();
  const dentro = (c: string) => c === base || c.startsWith(base + sep);
  if (RESULTADOS.test(t)) {
    const alvo = resolve(base, t.replace(RESULTADOS, ""));
    if (!dentro(alvo)) throw new Error("Esse caminho sai da pasta Resultados da tarefa.");
    return alvo;
  }
  if (!isAbsolute(t) && !t.startsWith("~")) return undefined;
  const alvo = resolver(t);
  return dentro(alvo) ? alvo : undefined;
}

/** "Resultados/graficos/x.svg": como o caminho aparece para a IA e no cartão. */
const nosResultados = (ctx: ContextoCaixa, caminho: string) => {
  const base = pastaDosResultados(ctx);
  return base && caminho.startsWith(base) ? `Resultados${caminho.slice(base.length).replace(/\\/g, "/")}` : caminho;
};

/** Um nome livre: "x.pdf", ou "x (2).pdf" se já existir (nos Resultados, nada é sobrescrito). */
function nomeLivre(caminho: string): string {
  if (!existsSync(caminho)) return caminho;
  const ext = extname(caminho);
  const raiz = caminho.slice(0, caminho.length - ext.length);
  for (let n = 2; ; n++) {
    const outro = `${raiz} (${n})${ext}`;
    if (!existsSync(outro)) return outro;
  }
}

/** O SVG de um gráfico dos Resultados (só os .svg de lá: o PDF não abre outros arquivos). */
function svgDosResultados(ctx: ContextoCaixa, caminho: string): string | undefined {
  try {
    return lerSvg(caminhoNosResultados(ctx, caminho.replace(/^<|>$/g, "")));
  } catch {
    return undefined;
  }
}

function lerSvg(alvo: string | undefined): string | undefined {
  try {
    if (!alvo || extname(alvo).toLowerCase() !== ".svg" || statSync(alvo).size > 2 * 1024 * 1024) return undefined;
    const svg = readFileSync(alvo, "utf8");
    return /^\s*<svg[\s>]/.test(svg) ? svg : undefined;
  } catch {
    return undefined;
  }
}

/**
 * D87: os gráficos para um PDF feito fora da execução (o botão "PDF" do resultado, o anexo do
 * e-mail): os .svg da pasta Resultados da tarefa, e nada de fora dela nem da pasta dos resultados.
 */
export function figurasDaTarefa(pastaSaidas: string, tarefa: string): (caminho: string) => string | undefined {
  const pasta = join(pastaSaidas, nomeDeArquivo(tarefa));
  return (caminho) => {
    try {
      if (!existsSync(pasta)) return undefined;
      const saidas = realpathSync.native(pastaSaidas);
      const base = realpathSync.native(pasta);
      if (!base.startsWith(saidas + sep)) return undefined;
      return lerSvg(dentroDosResultados(base, caminho.replace(/^<|>$/g, ""), (c) => resolve(c)));
    } catch {
      return undefined;
    }
  };
}

/** O id de um arquivo do Google Drive, pelo link ou por "drive:<id>". */
export function idDoDrive(referencia: string): string | undefined {
  const t = referencia.trim();
  const m =
    /^drive:\s*([\w-]{10,})$/i.exec(t) ??
    /docs\.google\.com\/(?:spreadsheets|document|presentation)\/d\/([\w-]{10,})/.exec(t) ??
    /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/.exec(t);
  return m?.[1];
}

/** O texto que veio do Drive: às vezes um JSON com o conteúdo num campo (fica o texto mais longo). */
function textoDoDrive(bruto: string): string {
  const t = bruto.trim();
  if (!t.startsWith("{")) return t;
  try {
    const textos: string[] = [];
    const juntar = (v: unknown) => {
      if (typeof v === "string") textos.push(v);
      else if (v && typeof v === "object") for (const x of Object.values(v)) juntar(x);
    };
    juntar(JSON.parse(t));
    return textos.sort((a, b) => b.length - a.length)[0] ?? t;
  } catch {
    return t;
  }
}

/**
 * A planilha como banco de dados: um anexo do pedido (pelo nome), um arquivo do Google Drive (pelo
 * link) ou um arquivo do computador (com a permissão da pasta). Quem chama fecha o banco.
 */
async function abrirPlanilha(ctx: ContextoCaixa, pedido: string, ferramenta: string): Promise<{ banco: BancoDeDados; caminho: string; tabelas: number }> {
  const id = idDoDrive(pedido);
  let nome: string;
  let bytes: Uint8Array;
  if (id) {
    if (!ctx.drive) throw new Error("Para ler do Google Drive, conecte o Google em Conexões (ou baixe a planilha para uma pasta liberada).");
    // O Drive devolve texto (as planilhas, como tabela): lido como CSV.
    nome = `drive:${id}.csv`;
    bytes = new TextEncoder().encode(textoDoDrive(await ctx.drive.ler(id)));
  } else {
    const anexo = anexoPorNome(ctx, pedido);
    // Planilha anexada: lê o original guardado pelo hub, com o nome dela (o formato vem da extensão).
    nome = anexo ? anexo.nome : ctx.permissoes.resolver(pedido);
    if (!anexo) await liberar(ctx, ferramenta, "ler", nome);
    try {
      const real = anexo ? anexo.caminho : nome;
      const info = statSync(real);
      if (info.isDirectory()) throw new Error("pasta");
      if (info.size > LIMITE_LEITURA) throw new Error(`${curto(nome, ctx.permissoes.casa)} passa de 20 MB.`);
      bytes = new Uint8Array(readFileSync(real));
    } catch (erro) {
      if (erro instanceof Error && erro.message.includes("MB")) throw erro;
      throw new Error(`Não existe ou não é um arquivo: ${curto(nome, ctx.permissoes.casa)}.`);
    }
  }
  const tabelas = tabelasDoArquivo(nome, bytes);
  const mostrar = id ? `o arquivo do Drive ${id}` : curto(nome, ctx.permissoes.casa);
  if (!tabelas.length) throw new Error(`${mostrar} não tem uma tabela que dê para consultar.`);
  return { banco: montarBanco(tabelas), caminho: id ? `drive:${id}` : nome, tabelas: tabelas.length };
}

async function lerArquivoDoDisco(ctx: ContextoCaixa, args: { caminho: string }): Promise<Feito> {
  const anexo = anexoPorNome(ctx, args.caminho);
  if (anexo) {
    // O texto do anexo já está no material: não precisa ler de novo nem procurar nas pastas.
    return {
      caminho: anexo.nome,
      paraModelo: `${anexo.nome} é um arquivo anexado ao pedido: o texto completo já está no material desta etapa, na seção "Arquivo anexado: ${anexo.nome}". Use esse texto. Para mandar o original por e-mail, ponha "${anexo.nome}" em anexos do enviar_email.`,
      resumo: `Usou o anexo ${anexo.nome} (já estava no pedido)`,
    };
  }
  const caminho = ctx.permissoes.resolver(args.caminho);
  await liberar(ctx, "ler_arquivo", "ler", caminho);
  let info: ReturnType<typeof statSync>;
  try {
    info = statSync(caminho);
  } catch {
    throw new Error(`Não existe: ${curto(caminho, ctx.permissoes.casa)}. Use listar_pasta para ver o que há na pasta.`);
  }
  if (info.isDirectory()) throw new Error(`${curto(caminho, ctx.permissoes.casa)} é uma pasta: use listar_pasta.`);
  if (info.size > LIMITE_LEITURA) throw new Error(`${curto(caminho, ctx.permissoes.casa)} passa de 20 MB.`);
  const bytes = new Uint8Array(readFileSync(caminho));
  let texto: string;
  let aviso: string | undefined;
  if (extname(caminho).toLowerCase() === ".pdf") {
    texto = await textoDoPdf(bytes);
    if (!texto) throw new Error(`${curto(caminho, ctx.permissoes.casa)} não tem texto (é uma imagem escaneada?).`);
    if (texto.length > LIMITE_DE_TEXTO) {
      texto = texto.slice(0, LIMITE_DE_TEXTO);
      aviso = `entraram os primeiros ${numero(LIMITE_DE_TEXTO)} caracteres`;
    }
  } else {
    const lido = lerArquivo(basename(caminho), bytes);
    if (!lido.texto) throw new Error(lido.aviso ?? `${curto(caminho, ctx.permissoes.casa)} não tem texto.`);
    texto = lido.texto;
    aviso = lido.aviso;
  }
  return {
    caminho,
    paraModelo: `Conteúdo de ${curto(caminho, ctx.permissoes.casa)}${aviso ? ` (${aviso})` : ""}:\n\n${texto}`,
    resumo: `Leu ${curto(caminho, ctx.permissoes.casa)} (${numero(texto.length)} caracteres)`,
  };
}

async function listarPasta(ctx: ContextoCaixa, args: { caminho?: string | undefined }): Promise<Feito> {
  const caminho = ctx.permissoes.resolver(args.caminho);
  await liberar(ctx, "listar_pasta", "listar", caminho);
  let itens: Dirent[];
  try {
    itens = readdirSync(caminho, { withFileTypes: true });
  } catch {
    throw new Error(`Não deu para abrir a pasta ${curto(caminho, ctx.permissoes.casa)}: ela existe?`);
  }
  const visiveis = itens.filter((i) => !i.name.startsWith("."));
  const linhas = visiveis
    .filter((i) => !i.name.startsWith("."))
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
    .slice(0, LIMITE_ITENS)
    .map((i) => {
      if (i.isDirectory()) return `${i.name}/`;
      try {
        const s = statSync(join(caminho, i.name));
        return `${i.name} (${tamanho(s.size)}, ${s.mtime.toLocaleDateString("pt-BR")})`;
      } catch {
        return i.name;
      }
    });
  const total = visiveis.length;
  return {
    caminho,
    paraModelo:
      `Pasta ${curto(caminho, ctx.permissoes.casa)} (${total} itens${total > LIMITE_ITENS ? `, mostrando ${LIMITE_ITENS}` : ""}):\n` +
      (linhas.length ? linhas.map((l) => `- ${l}`).join("\n") : "(vazia)"),
    resumo: `Olhou a pasta ${curto(caminho, ctx.permissoes.casa)} (${total} itens)`,
  };
}

const TEXTO = new Set([".md", ".txt", ".csv", ".json", ".html", ".htm", ".xml", ".yaml", ".yml", ".eml", ".tsv"]);

async function salvarArquivo(ctx: ContextoCaixa, args: { caminho: string; conteudo: string; formato?: "documento" | "apresentacao" | undefined }): Promise<Feito> {
  // Etapa 35: nos Resultados da tarefa, sem perguntar e sem sobrescrever.
  const naPastaDoHub = caminhoNosResultados(ctx, args.caminho);
  const caminho = naPastaDoHub ? nomeLivre(naPastaDoHub) : ctx.permissoes.resolver(args.caminho);
  const ext = extname(caminho).toLowerCase();
  let dados: Uint8Array;
  let pdf: InfoDoPdf | undefined;
  if (ext === ".docx" || ext === ".xlsx") {
    const formato = ext === ".docx" ? "documento" : "planilha";
    const gerado = arquivosDaSaida({ rotulo: basename(caminho, ext), formato, conteudo: args.conteudo }).find((a) => a.nome.endsWith(ext));
    if (!gerado) throw new Error(`Não deu para montar o ${ext}: confira se o conteúdo está em Markdown.`);
    dados = gerado.dados;
  } else if (ext === ".pdf") {
    // D53: PDF pelo Chromium do app desktop. Fora dele, o agente sabe o que fazer.
    if (!ctx.gerarPdf) throw new Error("Gerar PDF só funciona no app do HUD de Criação. Salve em .docx (o Word salva como PDF).");
    // Etapa 35: os gráficos dos Resultados entram no PDF; "apresentacao" sai em slides deitados.
    // Etapa 39: conta os gráficos que entraram e os que o texto cita mas não existem (a conferência).
    pdf = { graficos: 0, faltando: [], ...(args.formato === "apresentacao" ? { slides: slidesDoMarkdown(args.conteudo).length } : {}) };
    const contar = pdf;
    const figura = (c: string, nome: string) => {
      const svg = svgDosResultados(ctx, c);
      if (svg) contar.graficos++;
      else contar.faltando.push(nome || basename(c));
      return svg;
    };
    dados = await ctx.gerarPdf(htmlParaImprimir(args.conteudo, basename(caminho, ext), { formato: args.formato, figura }));
  } else if (TEXTO.has(ext)) {
    dados = new TextEncoder().encode(args.conteudo);
  } else {
    throw new Error(`Ainda não sei salvar ${ext || "arquivo sem extensão"}. Use .docx, .pdf, .xlsx, .md, .txt, .csv ou .json.`);
  }
  if (dados.length > LIMITE_ESCRITA) throw new Error("O arquivo passa de 5 MB.");
  if (!naPastaDoHub) {
    protegerConhecimento(caminho);
    await liberar(ctx, "salvar_arquivo", "escrever", caminho);
  }
  mkdirSync(dirname(caminho), { recursive: true });
  const tmp = `${caminho}.${process.pid}.tmp`;
  writeFileSync(tmp, dados);
  renameSync(tmp, caminho);
  const mostrar = naPastaDoHub ? nosResultados(ctx, caminho) : curto(caminho, ctx.permissoes.casa);
  return {
    caminho,
    paraModelo: `Salvo: ${mostrar} (${tamanho(dados.length)}).`,
    resumo: `Salvou ${mostrar} (${tamanho(dados.length)})`,
    ...(pdf ? { pdf } : {}),
  };
}

async function consultarArquivo(ctx: ContextoCaixa, args: { caminho: string; sql?: string | undefined }): Promise<Feito> {
  const { banco, caminho, tabelas } = await abrirPlanilha(ctx, args.caminho, "consultar_dados");
  const mostrar = caminho.startsWith("drive:") ? `o arquivo do Drive` : curto(caminho, ctx.permissoes.casa);
  try {
    const resultado = consultarDados(banco, args.sql);
    return {
      caminho,
      paraModelo: resultado,
      resumo: args.sql?.trim()
        ? `Consultou ${mostrar}: ${args.sql.trim().replace(/\s+/g, " ").slice(0, 120)}`
        : `Abriu as tabelas de ${mostrar} (${tabelas} ${tabelas === 1 ? "tabela" : "tabelas"})`,
    };
  } finally {
    banco.db.close();
  }
}

/** Um nome de arquivo sem espaço nem acento (o caminho vai dentro de ![...](...) no Markdown). */
const lesma = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "grafico";

/**
 * Etapa 35: o gráfico em SVG, com os números calculados pelo hub (a consulta na planilha) ou de uma
 * tabela pronta. Fica nos Resultados da tarefa; a IA recebe a linha para pôr no relatório e os
 * números, para escrever sobre eles.
 */
async function fazerGrafico(
  ctx: ContextoCaixa,
  a: { tipo: TipoDeGrafico; titulo: string; caminho?: string | undefined; sql?: string | undefined; tabela?: string | undefined },
): Promise<Feito> {
  const base = pastaDosResultados(ctx);
  if (!base) throw new Error("Os gráficos ficam nos Resultados de uma tarefa: rode esta parte dentro de uma tarefa.");
  let dados: DadosDoGrafico;
  let primeira = "Item";
  let deOnde: string;
  if (a.caminho?.trim()) {
    const { banco, caminho } = await abrirPlanilha(ctx, a.caminho, "fazer_grafico");
    try {
      if (!a.sql?.trim()) throw new Error(`Falta a consulta (sql): a primeira coluna são os nomes e as outras, os números.\n\n${banco.descricao}`);
      const r = linhasDaConsulta(banco, a.sql);
      dados = dadosDasLinhas(r.colunas, r.linhas);
      primeira = r.colunas[0] ?? primeira;
    } finally {
      banco.db.close();
    }
    deOnde = caminho.startsWith("drive:") ? "do Drive" : `de ${basename(caminho)}`;
  } else if (a.tabela?.trim()) {
    dados = dadosDaTabela(a.tabela);
    deOnde = "de uma tabela";
  } else {
    throw new Error("Passe o caminho da planilha e a consulta (sql), ou a tabela pronta em Markdown.");
  }
  const svg = graficoSvg(a.tipo, a.titulo, dados);
  const hoje = new Date();
  const dia = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  const pasta = join(base, "graficos");
  mkdirSync(pasta, { recursive: true });
  let arquivo = join(pasta, `${dia}-${lesma(a.titulo)}.svg`);
  for (let n = 2; existsSync(arquivo); n++) arquivo = join(pasta, `${dia}-${lesma(a.titulo)}-${n}.svg`);
  writeFileSync(arquivo, svg);
  const rel = nosResultados(ctx, arquivo);
  const tipos = { barras: "barras", linhas: "linhas", pizza: "pizza" } as const;
  return {
    caminho: arquivo,
    arquivo,
    paraModelo: [
      `Gráfico pronto (${tipos[a.tipo]}): ${rel}`,
      "Para pôr num relatório ou numa apresentação em PDF (salvar_arquivo com .pdf), escreva esta linha no texto, sozinha:",
      `![${a.titulo.replace(/[[\]]/g, "")}](${rel})`,
      "",
      "Os números do gráfico (escreva sobre estes, sem arredondar diferente):",
      tabelaDoGrafico(dados, primeira),
    ].join("\n"),
    resumo: `Fez o gráfico "${a.titulo}" (${tipos[a.tipo]}, ${dados.rotulos.length} ${dados.rotulos.length === 1 ? "item" : "itens"} ${deOnde})`,
  };
}

async function buscar(ctx: ContextoCaixa, args: { consulta: string }): Promise<Feito> {
  // D44: a Tavily (com a conta da pessoa, ou sem chave); de reserva, o DuckDuckGo.
  const r = await buscarNaWeb(args.consulta, { chave: ctx.web?.chaveBusca(), ...(ctx.web?.buscar ? { buscar: ctx.web.buscar } : {}) });
  const linhas = r.resultados.map((x, i) => `${i + 1}. ${x.titulo}\n   ${x.url}\n   ${x.trecho}`);
  const n = r.resultados.length;
  return {
    caminho: args.consulta,
    paraModelo: `${r.resposta ? `Resumo da busca: ${r.resposta}\n\n` : ""}Resultados para "${args.consulta}" (busca ${r.fonte === "DuckDuckGo" ? "pelo" : "pela"} ${r.fonte}):\n${linhas.join("\n") || "(nada encontrado: tente outras palavras, mais curtas)"}`,
    resumo: `Buscou na web ${r.fonte === "DuckDuckGo" ? "pelo" : "pela"} ${r.fonte}: "${args.consulta}" (${n} ${n === 1 ? "resultado" : "resultados"})${r.aviso ? `; ${r.aviso}` : ""}`,
  };
}

async function abrirPagina(ctx: ContextoCaixa, args: { url: string }): Promise<Feito> {
  const { texto, url } = await lerPagina(args.url, { ...(ctx.web?.buscar ? { buscar: ctx.web.buscar } : {}), ...(ctx.web?.resolver ? { resolver: ctx.web.resolver } : {}) });
  return {
    caminho: url,
    paraModelo: `Texto de ${url}:\n\n${texto}`,
    resumo: `Leu a página ${url.replace(/^https?:\/\//, "").slice(0, 80)} (${numero(texto.length)} caracteres)`,
  };
}

async function mandarEmail(ctx: ContextoCaixa, a: { para: string; assunto: string; corpo: string; anexos?: string[] }): Promise<Feito> {
  const conta = ctx.integracoes?.contaEmail();
  if (!conta) throw new Error("O e-mail não está conectado: a pessoa conecta a conta em Ferramentas. Enquanto isso, entregue o texto do e-mail como rascunho.");
  const anexos: { nome: string; dados: Uint8Array }[] = [];
  let total = 0;
  for (const bruto of a.anexos ?? []) {
    // Um arquivo anexado ao pedido vai com o nome original, sem procurar nas pastas (D35).
    const doPedido = anexoPorNome(ctx, bruto);
    const caminho = doPedido ? doPedido.caminho : ctx.permissoes.resolver(bruto);
    if (!doPedido) await liberar(ctx, "enviar_email", "ler", caminho);
    let dados: Uint8Array;
    try {
      dados = new Uint8Array(readFileSync(caminho));
    } catch {
      throw new Error(`Não achei ${bruto}. Para anexar um arquivo do pedido, use o nome exato dele${ctx.anexos?.length ? `: ${ctx.anexos.map((x) => x.nome).join(", ")}` : ""}.`);
    }
    total += dados.length;
    if (total > 10 * 1024 * 1024) throw new Error("Os anexos passam de 10 MB.");
    anexos.push({ nome: doPedido ? doPedido.nome : basename(caminho), dados });
  }
  // D36: o corpo chega como o agente escreveu (Markdown): vai limpo no texto e formatado no HTML.
  const mensagem = { para: a.para, assunto: a.assunto, corpo: markdownParaTexto(a.corpo), html: markdownParaHtml(a.corpo), anexos };
  // O destinatário veio do pedido? Se não, a aprovação avisa (o agente pode ter trocado ou inventado).
  const pedidos = ctx.emailsDoPedido ?? [];
  const destinos = emailsNoTexto(a.para);
  const estranhos = destinos.filter((d) => !pedidos.includes(d));
  const alerta = !estranhos.length
    ? undefined
    : pedidos.length
      ? `O pedido fala em ${pedidos.join(", ")}, e este e-mail vai para ${estranhos.join(", ")}. Confira antes de permitir.`
      : `${estranhos.join(", ")} não aparece no pedido. Confira o destinatário antes de permitir.`;
  // Enviar sempre pergunta, mostrando a mensagem (arquitetura §11). D53: menos quando a pessoa já
  // aprovou estes endereços ao agendar (e esta execução é a do agendamento).
  const aprovados = (ctx.enviosAprovados ?? []).map((x) => x.toLowerCase());
  const jaAprovado = destinos.length > 0 && destinos.every((d) => aprovados.includes(d));
  const aprovar = async () =>
    jaAprovado ||
    (await ctx.perguntar({
      ferramenta: "enviar_email",
      acao: "enviar",
      caminho: a.para,
      motivo: "um e-mail sai em seu nome",
      detalhe: previaDoEmail(mensagem),
      ...(alerta ? { alerta } : {}),
    }));
  const enviar = () => enviarEmail(conta.conta, conta.senha, mensagem, ctx.integracoes?.criarTransporte, ctx.integracoes?.buscar);
  const feito: Feito = {
    caminho: a.para,
    paraModelo: `E-mail enviado para ${a.para}.`,
    resumo: `Enviou o e-mail "${a.assunto}" para ${a.para}${anexos.length ? ` (${anexos.length} anexo${anexos.length > 1 ? "s" : ""})` : ""}${jaAprovado ? ", como você aprovou ao agendar" : ""}`,
  };
  const negado = () => new Error("A pessoa não aprovou o envio. Entregue o e-mail como rascunho.");
  if (!ctx.envios) {
    if (!(await aprovar())) throw negado();
    await enviar();
    return feito;
  }
  // Etapa 33: uma vez só por execução, destinatários e assunto (mesmo com "Tentar de novo" ou outra IA).
  const { registro, ...onde } = ctx.envios;
  const dados = { ...onde, tipo: "email", destinos: destinos.length ? destinos : [a.para], assunto: a.assunto, resumo: `"${a.assunto}" para ${a.para}` };
  const fim = await enviarComCuidado(registro, dados, enviar, {
    aprovar,
    // Na dúvida, o hub não tenta sozinho: a pessoa confere na caixa de saída e decide.
    naDuvida: (envio) => ctx.perguntar(perguntaDaDuvida("enviar_email", a.para, envio, previaDoEmail(mensagem))),
  });
  if (fim.situacao === "negado") throw negado();
  if (fim.situacao !== "enviado") return { caminho: a.para, ...frasesDoNaoEnvio(fim, `o e-mail "${a.assunto}" para ${a.para}`) };
  return feito;
}

/** Etapa 33: a pergunta de quando não dá para saber se o envio saiu da outra vez. */
export function perguntaDaDuvida(ferramenta: string, para: string, envio: Envio, detalhe: string): PedidoDePermissao {
  return {
    ferramenta,
    acao: "enviar",
    caminho: para,
    motivo: `não dá para saber se isto saiu da outra vez (${envio.detalhe ?? "a conexão caiu no meio"}). Confira na sua caixa de saída antes de decidir`,
    verbo: "enviar de novo para",
    detalhe,
    sempre: null,
    rotulos: { sim: "Enviar de novo", nao: "Já saiu, não enviar" },
  };
}

interface ArgsGithub {
  acao: "repos" | "issues" | "ler_issue" | "pulls" | "criar_issue" | "comentar" | "criar_pr";
  repo?: string;
  numero?: number;
  titulo?: string;
  texto?: string;
  branch?: string;
  base?: string;
}

async function usarGithub(ctx: ContextoCaixa, a: ArgsGithub): Promise<Feito> {
  const token = ctx.integracoes?.tokenGithub();
  if (!token) throw new Error("O GitHub não está conectado: a pessoa conecta o token em Ferramentas.");
  const gh = (metodo: "GET" | "POST", caminho: string, corpo?: unknown) => chamarGithub(token, metodo, caminho, corpo, ctx.integracoes?.buscar);
  const repo = a.repo?.trim() ?? "";
  const precisaRepo = () => {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Diga o repositório como dono/nome.");
  };
  const aprovar = async (motivo: string, detalhe: string) => {
    const ok = await ctx.perguntar({ ferramenta: "github", acao: "enviar", caminho: repo, motivo, detalhe });
    if (!ok) throw new Error("A pessoa não aprovou: nada foi publicado no GitHub.");
  };
  type Item = { number: number; title: string; state?: string; html_url?: string; full_name?: string; description?: string | null; body?: string | null; user?: { login?: string }; pull_request?: unknown };
  switch (a.acao) {
    case "repos": {
      const lista = (await gh("GET", "/user/repos?per_page=30&sort=updated")) as Item[];
      return { caminho: "github", paraModelo: lista.map((r) => `- ${r.full_name}${r.description ? `: ${r.description}` : ""}`).join("\n") || "(nenhum)", resumo: `Listou os repositórios do GitHub (${lista.length})` };
    }
    case "issues": {
      precisaRepo();
      const lista = ((await gh("GET", `/repos/${repo}/issues?state=open&per_page=20`)) as Item[]).filter((i) => !i.pull_request);
      return { caminho: repo, paraModelo: lista.map((i) => `#${i.number} ${i.title}`).join("\n") || "(nenhuma issue aberta)", resumo: `Listou as issues de ${repo} (${lista.length})` };
    }
    case "pulls": {
      precisaRepo();
      const lista = (await gh("GET", `/repos/${repo}/pulls?state=open&per_page=20`)) as Item[];
      return { caminho: repo, paraModelo: lista.map((i) => `#${i.number} ${i.title}`).join("\n") || "(nenhum PR aberto)", resumo: `Listou os PRs de ${repo} (${lista.length})` };
    }
    case "ler_issue": {
      precisaRepo();
      if (!a.numero) throw new Error("Diga o número da issue.");
      const i = (await gh("GET", `/repos/${repo}/issues/${a.numero}`)) as Item;
      const comentarios = (await gh("GET", `/repos/${repo}/issues/${a.numero}/comments?per_page=20`)) as Item[];
      const texto = [`#${i.number} ${i.title} (${i.state})`, i.body ?? "", ...comentarios.map((c) => `--- ${c.user?.login ?? "?"}:\n${c.body ?? ""}`)].join("\n\n");
      return { caminho: repo, paraModelo: texto, resumo: `Leu a issue #${a.numero} de ${repo}` };
    }
    case "criar_issue": {
      precisaRepo();
      if (!a.titulo) throw new Error("Dê um título para a issue.");
      await aprovar("vai abrir uma issue pública em seu nome", `${repo}\n\n${a.titulo}\n\n${a.texto ?? ""}`);
      const i = (await gh("POST", `/repos/${repo}/issues`, { title: a.titulo, body: a.texto ?? "" })) as Item;
      return { caminho: repo, paraModelo: `Issue #${i.number} aberta: ${i.html_url}`, resumo: `Abriu a issue #${i.number} em ${repo}: ${a.titulo}` };
    }
    case "comentar": {
      precisaRepo();
      if (!a.numero || !a.texto) throw new Error("Diga o número e o texto do comentário.");
      await aprovar(`vai comentar na #${a.numero} em seu nome`, a.texto);
      await gh("POST", `/repos/${repo}/issues/${a.numero}/comments`, { body: a.texto });
      return { caminho: repo, paraModelo: `Comentário publicado na #${a.numero}.`, resumo: `Comentou na #${a.numero} de ${repo}` };
    }
    case "criar_pr": {
      precisaRepo();
      if (!a.titulo || !a.branch) throw new Error("Diga o título e a branch do PR (a branch precisa estar no GitHub).");
      const base = a.base || "main";
      await aprovar(`vai abrir um PR de ${a.branch} para ${base}`, `${a.titulo}\n\n${a.texto ?? ""}`);
      const pr = (await gh("POST", `/repos/${repo}/pulls`, { title: a.titulo, head: a.branch, base, body: a.texto ?? "" })) as Item;
      return { caminho: repo, paraModelo: `PR #${pr.number} aberto: ${pr.html_url}`, resumo: `Abriu o PR #${pr.number} em ${repo}: ${a.titulo}` };
    }
  }
}

/** Roda a ferramenta pedida pelo agente (os argumentos já vêm validados pelo esquema). */
export async function executarFerramenta(id: string, args: Record<string, unknown>, ctx: ContextoCaixa): Promise<Feito> {
  switch (id) {
    case "ler_arquivo":
      return lerArquivoDoDisco(ctx, args as { caminho: string });
    case "listar_pasta":
      return listarPasta(ctx, args as { caminho?: string });
    case "salvar_arquivo":
      return salvarArquivo(ctx, args as { caminho: string; conteudo: string; formato?: "documento" | "apresentacao" });
    case "consultar_dados":
      return consultarArquivo(ctx, args as { caminho: string; sql?: string });
    case "fazer_grafico":
      return fazerGrafico(ctx, args as { tipo: TipoDeGrafico; titulo: string; caminho?: string; sql?: string; tabela?: string });
    case "buscar_web":
      return buscar(ctx, args as { consulta: string });
    case "ler_pagina":
      return abrirPagina(ctx, args as { url: string });
    case "enviar_email":
      return mandarEmail(ctx, args as { para: string; assunto: string; corpo: string; anexos?: string[] });
    case "github":
      return usarGithub(ctx, args as unknown as ArgsGithub);
    case "atualizar_projeto":
      if (!ctx.projeto) throw new Error("Esta tarefa não é de um projeto: não há pasta de conhecimento para atualizar.");
      return ctx.projeto.atualizar(args as unknown as ArgsDoProjeto);
    case "buscar_no_projeto":
      if (!ctx.projeto?.buscar) throw new Error("Esta tarefa não é de um projeto: não há histórico de projeto para buscar.");
      return ctx.projeto.buscar(String(args.consulta ?? ""));
    case "ler_codigo":
    case "buscar_codigo":
    case "editar_codigo":
    case "terminal":
    case "git":
      return executarCodigo(id, args, ctx);
    default:
      throw new Error(`A ferramenta "${id}" ainda não existe no hub.`);
  }
}
