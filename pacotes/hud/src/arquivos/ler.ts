/**
 * Arquivos anexados na conversa ou no pedido (D18): o texto sai aqui mesmo, no navegador.
 * Word, Excel, texto, CSV, HTML e e-mail são lidos pelo núcleo; PDF pelo pdf.js (Mozilla,
 * Apache-2.0), carregado só quando alguém anexa um PDF.
 */
import { type AnexoDoPedido, LIMITE_DE_TEXTO, lerArquivo } from "@hubagentes/nucleo";

export interface Anexo {
  nome: string;
  texto: string;
  aviso?: string | undefined;
  /** Com o hub ligado: o original guardado lá (D35), para o agente anexar num e-mail ou consultar. */
  original?: { id: string; tamanho: number } | undefined;
}

/** As referências dos originais guardados no hub, para o evento de entrada (D35). */
export function referenciasDosAnexos(anexos: readonly Anexo[]): AnexoDoPedido[] {
  return anexos.flatMap((a) => (a.original ? [{ id: a.original.id, nome: a.nome, tamanho: a.original.tamanho }] : []));
}

/** Arquivos acima disso nem são abertos: travariam o navegador e estourariam as IAs. */
const LIMITE_DE_ARQUIVO = 20 * 1024 * 1024;

/** Para o seletor de arquivos: o que dá para ler. */
export const ACEITOS = ".docx,.xlsx,.pdf,.txt,.md,.csv,.tsv,.json,.html,.htm,.eml,.xml,.yaml,.yml,.log";

async function textoDoPdf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const { default: trabalhador } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = trabalhador;
  const carregamento = pdfjs.getDocument({ data: bytes });
  const doc = await carregamento.promise;
  const paginas: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const conteudo = await (await doc.getPage(i)).getTextContent();
    paginas.push(
      conteudo.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join(""),
    );
    if (paginas.join("").length > LIMITE_DE_TEXTO) break;
  }
  await carregamento.destroy();
  return paginas.join("\n\n").replace(/[ \t]+\n/g, "\n").trim();
}

/** O texto de um arquivo escolhido ou solto. Lança erro amigável se não der para ler. */
export async function lerArquivoNoNavegador(arquivo: File): Promise<Anexo> {
  if (arquivo.size > LIMITE_DE_ARQUIVO) throw new Error(`"${arquivo.name}" passa de 20 MB. Anexe um arquivo menor.`);
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (/\.pdf$/i.test(arquivo.name) || arquivo.type === "application/pdf") {
    let texto = await textoDoPdf(bytes);
    if (!texto) return { nome: arquivo.name, texto: "", aviso: `"${arquivo.name}" não tem texto (é uma imagem escaneada?).` };
    let aviso: string | undefined;
    if (texto.length > LIMITE_DE_TEXTO) {
      texto = texto.slice(0, LIMITE_DE_TEXTO);
      aviso = `"${arquivo.name}" é grande: entraram os primeiros ${LIMITE_DE_TEXTO.toLocaleString("pt-BR")} caracteres.`;
    }
    return { nome: arquivo.name, texto, aviso };
  }
  return { nome: arquivo.name, ...lerArquivo(arquivo.name, bytes) };
}

/** O material que vai para a execução: o que a pessoa escreveu e cada arquivo, com o nome. */
export function materialCom(texto: string, anexos: readonly Anexo[]): string {
  return [texto.trim(), ...anexos.filter((a) => a.texto.trim()).map((a) => `### Arquivo anexado: ${a.nome}\n\n${a.texto.trim()}`)]
    .filter(Boolean)
    .join("\n\n");
}
