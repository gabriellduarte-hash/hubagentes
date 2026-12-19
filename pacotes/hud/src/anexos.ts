/**
 * Os arquivos anexados ao pedido: o texto sai aqui mesmo (Word, Excel, texto, CSV pelo núcleo; PDF
 * pelo pdf.js, carregado só quando alguém anexa um PDF) e o original fica guardado no hub, para a
 * IA abrir o arquivo de verdade.
 */
import { type AnexoDaConversa, LIMITE_DE_TEXTO, lerArquivo } from "@hubagentes/nucleo";
import { enviarAnexo } from "./api";

const LIMITE_DE_ARQUIVO = 25 * 1024 * 1024;

async function textoDoPdf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const { default: trabalhador } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = trabalhador;
  const carregamento = pdfjs.getDocument({ data: bytes });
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

/** O texto que dá para ler aqui (o original vai inteiro para o hub, mesmo quando não dá). */
async function textoDe(arquivo: File, bytes: Uint8Array): Promise<{ texto: string; aviso?: string }> {
  try {
    if (/\.pdf$/i.test(arquivo.name) || arquivo.type === "application/pdf") {
      const texto = await textoDoPdf(bytes);
      if (!texto) return { texto: "", aviso: `"${arquivo.name}" não tem texto (é uma imagem escaneada?). A IA recebe o arquivo original.` };
      return texto.length > LIMITE_DE_TEXTO ? { texto: texto.slice(0, LIMITE_DE_TEXTO), aviso: `"${arquivo.name}" é grande: entrou o começo do texto.` } : { texto };
    }
    const lido = lerArquivo(arquivo.name, bytes);
    return lido.aviso ? { texto: lido.texto, aviso: lido.aviso } : { texto: lido.texto };
  } catch {
    return { texto: "", aviso: `Não deu para ler "${arquivo.name}" aqui: a IA recebe o arquivo original.` };
  }
}

/** Lê e guarda um arquivo escolhido ou solto na conversa. */
export async function anexar(arquivo: File): Promise<AnexoDaConversa> {
  if (arquivo.size > LIMITE_DE_ARQUIVO) throw new Error(`"${arquivo.name}" passa de 25 MB. Anexe um arquivo menor.`);
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const [lido, original] = await Promise.all([textoDe(arquivo, bytes), enviarAnexo(arquivo)]);
  return { nome: arquivo.name, texto: lido.texto, ...(lido.aviso ? { aviso: lido.aviso } : {}), original: { id: original.id, tamanho: original.tamanho } };
}
