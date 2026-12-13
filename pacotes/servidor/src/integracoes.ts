/**
 * Integrações (etapa 8, arquitetura fase 6): e-mail com envio de verdade e GitHub.
 *
 * - E-mail: pela conta da pessoa, por SMTP (Gmail com senha de app, ou outro provedor), com o
 *   nodemailer (MIT-0), ou entrando com o Google (D45: OAuth, envio pela API do Gmail). A senha vai para o cofre do sistema; o resto, para `<dados>/config.json`.
 *   Todo envio pede aprovação mostrando a mensagem (arquitetura §11: "Enviar e-mail: Aprovação").
 * - GitHub: API REST com um token da pessoa (cofre). Ler é direto; criar issue, comentar e abrir
 *   PR pedem aprovação. Push continua com a pessoa (D30).
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { enviarPeloGmail, lerCredencialGoogle } from "./google";
import { ErroDeEnvioIncerto, smtpIncerto } from "./envios";

// ───────────── config.json (deste computador) ─────────────

export function lerConfig<T = Record<string, unknown>>(pasta: string): T {
  try {
    return JSON.parse(readFileSync(join(pasta, "config.json"), "utf8")) as T;
  } catch {
    return {} as T;
  }
}

export function mudarConfig(pasta: string, mudanca: Record<string, unknown>) {
  const atual = lerConfig(pasta);
  const novo = { ...atual, ...mudanca };
  for (const [k, v] of Object.entries(mudanca)) if (v === undefined) delete (novo as Record<string, unknown>)[k];
  const arquivo = join(pasta, "config.json");
  const tmp = `${arquivo}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(novo, null, 2)}\n`);
  renameSync(tmp, arquivo);
}

// ───────────── e-mail ─────────────

export interface ContaEmail {
  /** D45: "google" envia pela API do Gmail (entrar com o Google); sem nada, SMTP. */
  tipo?: "smtp" | "google" | undefined;
  /** No Google: o ID do cliente OAuth com que a pessoa entrou. */
  cliente_id?: string | undefined;
  host: string;
  porta: number;
  /** TLS direto (porta 465). Falso: STARTTLS (porta 587). */
  seguro: boolean;
  usuario: string;
  /** Quem aparece como remetente (padrão: o usuário). */
  remetente?: string | undefined;
}

export interface Mensagem {
  para: string;
  assunto: string;
  /** Texto puro. */
  corpo: string;
  /** A mesma mensagem formatada (D36): negrito, listas e títulos de verdade. */
  html?: string | undefined;
  anexos?: { nome: string; dados: Uint8Array; tipo?: string }[];
}

type CriarTransporte = (opcoes: Record<string, unknown>) => {
  verify(): Promise<unknown>;
  sendMail(m: Record<string, unknown>): Promise<{ messageId?: string; message?: unknown }>;
};

const transportePadrao: CriarTransporte = (opcoes) => nodemailer.createTransport(opcoes) as unknown as ReturnType<CriarTransporte>;

function transporte(conta: ContaEmail, senha: string, criar: CriarTransporte) {
  return criar({
    host: conta.host,
    port: conta.porta,
    secure: conta.seguro,
    auth: { user: conta.usuario, pass: senha },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  });
}

/** Erros do SMTP em português, com o que fazer. */
function erroDeEmail(erro: unknown): Error {
  const texto = erro instanceof Error ? erro.message : String(erro);
  if (/auth|535|534|credentials|username and password/i.test(texto)) {
    return new Error("O servidor recusou o usuário ou a senha. No Gmail, use uma senha de app (não a senha normal).");
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timeout/i.test(texto)) return new Error("Não deu para falar com o servidor de e-mail: confira o endereço e a porta.");
  return new Error(`O envio falhou: ${texto.slice(0, 200)}`);
}

export async function testarContaEmail(conta: ContaEmail, senha: string, criar: CriarTransporte = transportePadrao) {
  try {
    await transporte(conta, senha, criar).verify();
  } catch (erro) {
    throw erroDeEmail(erro);
  }
}

export async function enviarEmail(conta: ContaEmail, senha: string, m: Mensagem, criar: CriarTransporte = transportePadrao, buscar: typeof fetch = fetch): Promise<string> {
  if (conta.tipo === "google") {
    // D45: com o Google, o "segredo" guardado é a credencial do OAuth (refresh token).
    const credencial = lerCredencialGoogle(senha);
    if (!credencial || !conta.cliente_id) throw new Error("A conta do Google precisa entrar de novo (Ferramentas > E-mail).");
    return enviarPeloGmail({ id: conta.cliente_id }, credencial, { de: conta.remetente || conta.usuario, ...m }, buscar);
  }
  try {
    const r = await transporte(conta, senha, criar).sendMail({
      from: conta.remetente || conta.usuario,
      to: m.para,
      subject: m.assunto,
      text: m.corpo,
      ...(m.html ? { html: m.html } : {}),
      attachments: (m.anexos ?? []).map((a) => ({ filename: a.nome, content: Buffer.from(a.dados), ...(a.tipo ? { contentType: a.tipo } : {}) })),
    });
    return r.messageId ?? "enviado";
  } catch (erro) {
    const e = erroDeEmail(erro);
    // Etapa 33: a conexão caiu com a mensagem já saindo? Não dá para saber se chegou ao servidor.
    if (smtpIncerto(erro)) throw new ErroDeEnvioIncerto(`A conexão com o servidor de e-mail caiu no meio do envio: não dá para saber se o e-mail saiu. (${e.message})`);
    throw e;
  }
}

/** A mensagem como a pessoa vai aprovar. */
export const previaDoEmail = (m: Mensagem) =>
  [`Para: ${m.para}`, `Assunto: ${m.assunto}`, "", m.corpo, ...(m.anexos?.length ? ["", `Anexos: ${m.anexos.map((a) => a.nome).join(", ")}`] : [])].join("\n");

// ───────────── GitHub ─────────────

export const BASE_GITHUB = process.env.HUBAGENTES_GITHUB_URL ?? "https://api.github.com";

export async function chamarGithub(
  token: string,
  metodo: "GET" | "POST",
  caminho: string,
  corpo?: unknown,
  buscar: typeof fetch = fetch,
): Promise<unknown> {
  let resposta: Response;
  try {
    resposta = await buscar(`${BASE_GITHUB}${caminho}`, {
      method: metodo,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "hubagentes",
        ...(corpo ? { "Content-Type": "application/json" } : {}),
      },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error("O GitHub não respondeu: confira a internet.");
  }
  const dados = (await resposta.json().catch(() => ({}))) as { message?: string };
  if (resposta.status === 401) throw new Error("O GitHub não aceitou o token: confira em Ferramentas.");
  if (resposta.status === 403 || resposta.status === 404) {
    throw new Error(`O GitHub negou (${resposta.status}): o token precisa de acesso a esse repositório (Issues e Pull requests). ${dados.message ?? ""}`.trim());
  }
  if (resposta.status === 422) throw new Error(`O GitHub recusou: ${dados.message ?? "dados inválidos"}. Num PR, a branch precisa já estar no GitHub.`);
  if (!resposta.ok) throw new Error(`O GitHub respondeu ${resposta.status}: ${dados.message ?? ""}`);
  return dados;
}
