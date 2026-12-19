/** As chamadas ao hub (a mesma origem do painel). Um erro do hub vira ErroDoHub com a ajuda. */

export class ErroDoHub extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
    readonly ajuda?: { texto: string; link?: string; rotulo?: string } | undefined,
  ) {
    super(mensagem);
  }
}

export async function pedir<T>(caminho: string, corpo?: unknown, metodo?: "GET" | "POST" | "DELETE"): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(caminho, {
      method: metodo ?? (corpo === undefined ? "GET" : "POST"),
      ...(corpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
    });
  } catch {
    throw new ErroDoHub("O hub não respondeu. Ele está ligado?", 0);
  }
  const texto = await resposta.text();
  let dados: unknown;
  try {
    dados = texto ? JSON.parse(texto) : {};
  } catch {
    dados = { erro: texto };
  }
  if (!resposta.ok || (dados && typeof dados === "object" && "erro" in dados && resposta.status >= 400)) {
    const d = dados as { erro?: string; ajuda?: ErroDoHub["ajuda"] };
    throw new ErroDoHub(d.erro || `O hub respondeu ${resposta.status}.`, resposta.status, d.ajuda);
  }
  return dados as T;
}

/** Guarda o original de um anexo no hub (o id volta para a mensagem). */
export async function enviarAnexo(arquivo: File): Promise<{ id: string; tamanho: number; nome: string }> {
  const resposta = await fetch("/api/anexos", { method: "POST", headers: { "X-Nome": encodeURIComponent(arquivo.name) }, body: arquivo });
  const dados = (await resposta.json().catch(() => ({}))) as { id?: string; tamanho?: number; nome?: string; erro?: string };
  if (!resposta.ok || !dados.id) throw new ErroDoHub(dados.erro ?? "O hub não guardou o anexo.", resposta.status);
  return { id: dados.id, tamanho: dados.tamanho ?? arquivo.size, nome: dados.nome ?? arquivo.name };
}

export const mensagemDe = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

/** Abre um endereço fora do painel (no app, o navegador do sistema). */
export const abrirFora = (url: string) => void window.open(url, "_blank", "noopener");

/** O endereço para baixar ou abrir um arquivo de uma pasta de conversa. */
export const enderecoDoArquivo = (caminho: string) => `/api/arquivo/bruto?caminho=${encodeURIComponent(caminho)}`;
