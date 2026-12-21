/**
 * D129 (Etapa 54): os fluxos do n8n (ou de qualquer serviço que receba um webhook) que uma etapa
 * pode chamar. A pessoa cadastra em Ferramentas o nome, o endereço do webhook do fluxo e o que ele
 * faz; cada fluxo vira uma ferramenta para a IA ("fluxo__registrar_pedido").
 *
 * As regras, as mesmas dos servidores MCP:
 * - **Cada chamada pergunta,** mostrando o que vai, a não ser que a pessoa marque o fluxo como
 *   confiável. O "Permitir tudo nesta conversa" não vale (algo sai do hub).
 * - **A chave (opcional)** vai no cabeçalho `Authorization: Bearer <chave>` e fica no cofre do
 *   sistema, nunca no config.json.
 * - **O hub manda um POST com JSON** (`{ "texto": …, "dados": {…} }`) e devolve à IA a resposta do
 *   fluxo, até 20 mil caracteres. Um fluxo que não responde em 60 segundos é dado como falho.
 */
import { type Ferramenta } from "@hubagentes/nucleo";
import { z } from "zod";
import type { Cofre } from "./cofre";
import { lerConfig, mudarConfig } from "./integracoes";

export interface Fluxo {
  /** O id da ferramenta: letras minúsculas, números e "_" ("registrar_pedido"). */
  id: string;
  /** O nome como a pessoa escreveu ("Registrar pedido"). */
  nome: string;
  url: string;
  /** O que o fluxo faz, para a IA saber quando chamar. */
  descricao: string;
  confiavel: boolean;
}

export interface NovoFluxo {
  nome: string;
  url: string;
  descricao?: string | undefined;
  confiavel?: boolean | undefined;
  /** undefined: mantém a chave que já estava; "": tira. */
  chave?: string | undefined;
}

export interface Fluxos {
  lista(): (Fluxo & { com_chave: boolean })[];
  adicionar(f: NovoFluxo): Fluxo;
  remover(id: string): void;
  /** As ferramentas para as IAs (uma por fluxo). */
  ferramentas(): Ferramenta[];
  /** O fluxo de uma ferramenta ("fluxo__registrar_pedido"). */
  doId(idDaFerramenta: string): Fluxo | undefined;
  chamar(idDaFerramenta: string, argumentos: Record<string, unknown>): Promise<string>;
}

export const LIMITES_DOS_FLUXOS = { fluxos: 20, resposta: 20_000, tempo: 60_000 } as const;
export const PREFIXO_DO_FLUXO = "fluxo__";

const ENTRADA = z.object({
  texto: z.string().max(20_000).optional().describe("O que mandar para o fluxo, em texto (opcional)."),
  dados: z.record(z.string(), z.unknown()).optional().describe("Os dados para o fluxo, em JSON (opcional)."),
});

/** "Registrar pedido!" → "registrar_pedido". */
export function idDoFluxo(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

/** Só http(s), sem usuário e senha no endereço. */
function urlDoFluxo(bruto: string): string {
  let u: URL;
  try {
    u = new URL(bruto.trim());
  } catch {
    throw new Error("O endereço do fluxo não é um endereço válido (copie a URL do nó Webhook do n8n).");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("O endereço do fluxo precisa começar com http:// ou https://.");
  if (u.username || u.password) throw new Error("Não ponha usuário e senha no endereço: use o campo Chave.");
  return u.toString();
}

export function criarFluxos(op: { dados: string; cofre?: Pick<Cofre, "chave" | "guardar" | "apagar"> | undefined; buscar?: typeof fetch }): Fluxos {
  const buscar = op.buscar ?? fetch;
  const ler = () => lerConfig<{ fluxos?: Fluxo[] }>(op.dados).fluxos ?? [];
  const gravar = (fluxos: Fluxo[]) => mudarConfig(op.dados, { fluxos: fluxos.length ? fluxos : undefined });
  const daChave = (id: string) => `fluxo:${id}` as const;

  const doId = (idDaFerramenta: string) => (idDaFerramenta.startsWith(PREFIXO_DO_FLUXO) ? ler().find((f) => f.id === idDaFerramenta.slice(PREFIXO_DO_FLUXO.length)) : undefined);

  return {
    lista: () => ler().map((f) => ({ ...f, com_chave: !!op.cofre?.chave(daChave(f.id)) })),

    adicionar(novo) {
      const nome = novo.nome.trim().slice(0, 80);
      const id = idDoFluxo(nome);
      if (!id) throw new Error("Dê um nome ao fluxo (com letras ou números).");
      const url = urlDoFluxo(novo.url);
      const atuais = ler();
      if (!atuais.some((f) => f.id === id) && atuais.length >= LIMITES_DOS_FLUXOS.fluxos) throw new Error(`No máximo ${LIMITES_DOS_FLUXOS.fluxos} fluxos.`);
      const fluxo: Fluxo = { id, nome, url, descricao: (novo.descricao ?? "").trim().slice(0, 500), confiavel: novo.confiavel === true };
      if (novo.chave !== undefined) {
        if (novo.chave.trim()) {
          if (!op.cofre) throw new Error("A chave do fluxo precisa do cofre do sistema.");
          op.cofre.guardar(daChave(id), novo.chave.trim());
        } else op.cofre?.apagar(daChave(id));
      }
      gravar([...atuais.filter((f) => f.id !== id), fluxo]);
      return fluxo;
    },

    remover(id) {
      gravar(ler().filter((f) => f.id !== id));
      op.cofre?.apagar(daChave(id));
    },

    ferramentas: () =>
      ler().map((f) => ({
        id: `${PREFIXO_DO_FLUXO}${f.id}`,
        nome: `Fluxo ${f.nome}`,
        descricao: `Chama o fluxo do n8n "${f.nome}"${f.descricao ? `: ${f.descricao}` : "."} Mande o que ele precisa em "texto" ou em "dados" (JSON). A resposta do fluxo volta para você.${f.confiavel ? "" : " A pessoa confirma cada chamada."}`,
        acesso: "externo" as const,
        entrada: ENTRADA,
      })),

    doId,

    async chamar(idDaFerramenta, argumentos) {
      const f = doId(idDaFerramenta);
      if (!f) throw new Error("Esse fluxo não está mais em Ferramentas.");
      const lido = ENTRADA.safeParse(argumentos);
      if (!lido.success) throw new Error(`O que foi para o fluxo não está no formato: ${lido.error.issues[0]?.message ?? "confira texto e dados"}.`);
      const chave = op.cofre?.chave(daChave(f.id));
      let r: Response;
      try {
        r = await buscar(f.url, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(chave ? { Authorization: `Bearer ${chave}` } : {}) },
          body: JSON.stringify({ ...(lido.data.texto !== undefined ? { texto: lido.data.texto } : {}), ...(lido.data.dados ? { dados: lido.data.dados } : {}) }),
          signal: AbortSignal.timeout(LIMITES_DOS_FLUXOS.tempo),
          redirect: "error",
        });
      } catch (erro) {
        const tempo = erro instanceof Error && erro.name === "TimeoutError";
        throw new Error(tempo ? `O fluxo ${f.nome} não respondeu em 60 segundos.` : `Não deu para chamar o fluxo ${f.nome}: o n8n está ligado e o endereço está certo?`);
      }
      const texto = (await r.text().catch(() => "")).slice(0, LIMITES_DOS_FLUXOS.resposta);
      if (!r.ok) throw new Error(`O fluxo ${f.nome} respondeu ${r.status}${r.status === 401 || r.status === 403 ? " (confira a chave)" : r.status === 404 ? " (o fluxo está ativo? No n8n, o endereço de teste só vale com o fluxo aberto)" : ""}: ${texto.slice(0, 300) || "sem texto"}`);
      return texto || "O fluxo terminou sem resposta.";
    },
  };
}
