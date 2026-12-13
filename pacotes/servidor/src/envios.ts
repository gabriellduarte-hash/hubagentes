/**
 * Etapa 33, os envios sem repetição (plano v0.5, §5.6). Cada envio para fora (por enquanto, o
 * e-mail) ganha uma chave: a execução, os destinatários e o assunto. O hub guarda o estado de cada
 * chave no banco:
 *
 * - **enviado:** não sai de novo na mesma execução, nem com "Tentar de novo", nem na troca de IA,
 *   nem se a IA reescrever o texto. A IA recebe "já saiu" e segue;
 * - **enviando:** está saindo agora (outra parte, no mesmo hub) ou o hub fechou no meio;
 * - **incerto:** a conexão caiu depois de a mensagem começar a sair, ou o hub fechou no meio. Na
 *   dúvida, o hub não tenta sozinho: a pessoa confere e decide (enviar de novo ou "já saiu");
 * - **falhou:** o servidor recusou antes de sair (senha, destinatário). Pode tentar de novo.
 *
 * Numa execução nova (o agendamento da semana seguinte, outro pedido), a chave é outra.
 */
import { createHash, randomUUID } from "node:crypto";

export type EstadoDoEnvio = "enviando" | "enviado" | "incerto" | "falhou";

export interface Envio {
  chave: string;
  tarefa_id?: string | undefined;
  execucao_id?: string | undefined;
  no_id?: string | undefined;
  /** "email" (e, depois, outros envios: publicar, criar evento). */
  tipo: string;
  destino: string;
  resumo: string;
  estado: EstadoDoEnvio;
  /** O processo do hub que marcou "enviando" (outro processo = o hub fechou no meio). */
  processo: string;
  criado_em: string;
  atualizado_em: string;
  detalhe?: string | undefined;
}

/** Onde os envios ficam (o armazém do hub; nos testes, um Map). */
export interface RegistroDeEnvios {
  lerEnvio(chave: string): Envio | undefined;
  gravarEnvio(envio: Envio): void;
}

/** Este processo do hub. */
export const PROCESSO = randomUUID();

/** A conexão caiu depois de a mensagem começar a sair: não dá para saber se saiu. */
export class ErroDeEnvioIncerto extends Error {}

export interface DadosDoEnvio {
  tarefa_id?: string | undefined;
  execucao_id?: string | undefined;
  no_id?: string | undefined;
  tipo: string;
  destinos: readonly string[];
  assunto: string;
  resumo: string;
}

const normalizar = (t: string) => t.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

/** A chave do envio: a execução, o tipo, os destinatários (sem ordem) e o assunto. */
export function chaveDoEnvio(d: Pick<DadosDoEnvio, "execucao_id" | "tipo" | "destinos" | "assunto">): string {
  const destinos = [...new Set(d.destinos.map((x) => normalizar(x)).filter(Boolean))].sort();
  return createHash("sha256")
    .update(JSON.stringify([d.execucao_id ?? "", d.tipo, destinos, normalizar(d.assunto)]))
    .digest("hex")
    .slice(0, 32);
}

export type SituacaoDoEnvio =
  | { situacao: "enviado"; resultado: unknown; envio: Envio }
  | { situacao: "ja_enviado"; envio: Envio }
  | { situacao: "esta_saindo"; envio: Envio }
  | { situacao: "incerto"; envio: Envio };

/**
 * O que já aconteceu com este envio na execução: saiu, está saindo (outra parte, neste hub) ou ficou
 * a dúvida. undefined: nunca saiu (ou falhou antes de sair), então pode enviar.
 */
export function consultarEnvio(
  registro: RegistroDeEnvios,
  dados: Pick<DadosDoEnvio, "execucao_id" | "tipo" | "destinos" | "assunto">,
  agora = new Date(),
): Exclude<SituacaoDoEnvio, { situacao: "enviado" }> | undefined {
  const anterior = registro.lerEnvio(chaveDoEnvio(dados));
  if (!anterior) return undefined;
  if (anterior.estado === "enviado") return { situacao: "ja_enviado", envio: anterior };
  if (anterior.estado === "enviando" && anterior.processo === PROCESSO) return { situacao: "esta_saindo", envio: anterior };
  if (anterior.estado === "enviando" || anterior.estado === "incerto") {
    // O hub fechou no meio do envio (outro processo marcou "enviando"): ficou a dúvida.
    const incerto: Envio = {
      ...anterior,
      estado: "incerto",
      atualizado_em: anterior.estado === "incerto" ? anterior.atualizado_em : agora.toISOString(),
      detalhe: anterior.detalhe ?? "o hub fechou no meio do envio",
    };
    if (anterior.estado !== "incerto") registro.gravarEnvio(incerto);
    return { situacao: "incerto", envio: incerto };
  }
  return undefined;
}

/**
 * Envia uma vez só. `forcar`: a pessoa decidiu enviar de novo (depois de conferir, ou no "Enviar de
 * novo…"). O erro de `enviar` volta para quem chamou, com o estado já gravado.
 */
export async function enviarUmaVez<T>(
  registro: RegistroDeEnvios,
  dados: DadosDoEnvio,
  enviar: () => Promise<T>,
  opcoes: { forcar?: boolean; agora?: () => Date } = {},
): Promise<SituacaoDoEnvio & { resultado?: T }> {
  const agora = opcoes.agora ?? (() => new Date());
  const chave = chaveDoEnvio(dados);
  const anterior = registro.lerEnvio(chave);
  if (!opcoes.forcar) {
    const antes = consultarEnvio(registro, dados, agora());
    if (antes) return antes;
  }
  const base: Envio = {
    chave,
    ...(dados.tarefa_id ? { tarefa_id: dados.tarefa_id } : {}),
    ...(dados.execucao_id ? { execucao_id: dados.execucao_id } : {}),
    ...(dados.no_id ? { no_id: dados.no_id } : {}),
    tipo: dados.tipo,
    destino: dados.destinos.join(", "),
    resumo: dados.resumo,
    estado: "enviando",
    processo: PROCESSO,
    criado_em: anterior?.criado_em ?? agora().toISOString(),
    atualizado_em: agora().toISOString(),
  };
  registro.gravarEnvio(base);
  try {
    const resultado = await enviar();
    const feito: Envio = { ...base, estado: "enviado", atualizado_em: agora().toISOString() };
    registro.gravarEnvio(feito);
    return { situacao: "enviado", resultado, envio: feito };
  } catch (erro) {
    const texto = erro instanceof Error ? erro.message : String(erro);
    registro.gravarEnvio({ ...base, estado: erro instanceof ErroDeEnvioIncerto ? "incerto" : "falhou", atualizado_em: agora().toISOString(), detalhe: texto.slice(0, 300) });
    throw erro;
  }
}

export interface PerguntasDoEnvio {
  /** A aprovação de sempre, para um envio novo. true = pode enviar. */
  aprovar: () => Promise<boolean>;
  /** Ficou a dúvida da outra vez. true = enviar de novo; false = já saiu (a pessoa conferiu). */
  naDuvida: (envio: Envio) => Promise<boolean>;
}

export type FimDoEnvio<T> =
  | { situacao: "enviado"; resultado: T; envio: Envio }
  | { situacao: "ja_enviado" | "esta_saindo" | "ja_saiu"; envio: Envio }
  | { situacao: "negado" };

/**
 * O envio inteiro, como as ferramentas fazem: o que já saiu não sai de novo (nem pergunta); na
 * dúvida, a pessoa decide no lugar da aprovação de sempre (a pergunta mostra a mesma mensagem); o
 * envio novo pergunta como antes.
 */
export async function enviarComCuidado<T>(
  registro: RegistroDeEnvios,
  dados: DadosDoEnvio,
  enviar: () => Promise<T>,
  perguntas: PerguntasDoEnvio,
): Promise<FimDoEnvio<T>> {
  const antes = consultarEnvio(registro, dados);
  if (antes?.situacao === "ja_enviado" || antes?.situacao === "esta_saindo") return antes;
  let duvida = antes?.situacao === "incerto" ? antes.envio : undefined;
  if (!duvida && !(await perguntas.aprovar())) return { situacao: "negado" };
  // Duas voltas no máximo: enquanto a pessoa decidia, outra parte pode ter enviado (ou ficado na dúvida).
  for (let volta = 0; volta < 2; volta++) {
    if (duvida && !(await perguntas.naDuvida(duvida))) return { situacao: "ja_saiu", envio: confirmarEnvio(registro, dados) };
    const r = await enviarUmaVez(registro, dados, enviar, { forcar: !!duvida });
    if (r.situacao === "enviado") return { situacao: "enviado", resultado: r.resultado as T, envio: r.envio };
    if (r.situacao !== "incerto") return r;
    duvida = r.envio;
  }
  throw new Error("O envio ficou na dúvida duas vezes seguidas: confira na caixa de saída antes de tentar de novo.");
}

/** As frases de quando o envio não saiu de novo (para a IA e para a conversa). */
export function frasesDoNaoEnvio(fim: { situacao: "ja_enviado" | "esta_saindo" | "ja_saiu"; envio: Envio }, oQue: string): { paraModelo: string; resumo: string } {
  const quando =
    fim.situacao === "ja_enviado"
      ? `já saiu ${quandoFoi(fim.envio.atualizado_em)}`
      : fim.situacao === "esta_saindo"
        ? "está saindo agora, em outra parte"
        : "já tinha saído (você conferiu)";
  return {
    paraModelo: `Não enviei de novo: ${oQue} ${quando} nesta execução. Não tente enviar outra vez; siga com o resto.`,
    resumo: `Não enviou de novo: ${oQue} ${quando}`,
  };
}

/** A pessoa conferiu e o envio já tinha saído: fica "enviado" (e não sai de novo). */
export function confirmarEnvio(registro: RegistroDeEnvios, dados: DadosDoEnvio, agora = new Date()): Envio {
  const chave = chaveDoEnvio(dados);
  const anterior = registro.lerEnvio(chave);
  const envio: Envio = {
    chave,
    ...(dados.tarefa_id ? { tarefa_id: dados.tarefa_id } : {}),
    ...(dados.execucao_id ? { execucao_id: dados.execucao_id } : {}),
    ...(dados.no_id ? { no_id: dados.no_id } : {}),
    tipo: dados.tipo,
    destino: dados.destinos.join(", "),
    resumo: dados.resumo,
    estado: "enviado",
    processo: PROCESSO,
    criado_em: anterior?.criado_em ?? agora.toISOString(),
    atualizado_em: agora.toISOString(),
    detalhe: "a pessoa confirmou que já tinha saído",
  };
  registro.gravarEnvio(envio);
  return envio;
}

/**
 * Um erro do SMTP (nodemailer) quer dizer "não sei se saiu"? Só quando a conexão caiu depois do
 * envelope (no DATA, ou sem resposta ao fim da mensagem). Senha errada, destinatário recusado ou
 * servidor fora do ar antes de começar: falhou de vez, e pode tentar de novo.
 */
export function smtpIncerto(erro: unknown): boolean {
  const e = (erro ?? {}) as { code?: unknown; command?: unknown; responseCode?: unknown; message?: unknown };
  const codigo = typeof e.code === "string" ? e.code : "";
  const comando = typeof e.command === "string" ? e.command.toUpperCase() : "";
  if (["EAUTH", "EENVELOPE", "ECONNECTION", "EDNS", "EMESSAGE", "ETLS", "EOAUTH2"].includes(codigo)) return false;
  if (/^(CONN|EHLO|HELO|LHLO|STARTTLS|AUTH|MAIL|RCPT)/.test(comando)) return false;
  if (typeof e.responseCode === "number" && e.responseCode >= 400) return false;
  const texto = `${codigo} ${typeof e.message === "string" ? e.message : ""}`;
  return /ETIMEDOUT|ESOCKET|ECONNRESET|EPIPE|timeout|socket|connection closed/i.test(texto);
}

/** "às 10:32" (ou "em 12/12 às 10:32", se não foi hoje). */
export function quandoFoi(iso: string, agora = new Date()): string {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === agora.toDateString() ? `às ${hora}` : `em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${hora}`;
}
