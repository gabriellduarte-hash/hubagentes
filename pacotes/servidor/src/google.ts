/**
 * Entrar com o Google (D45): OAuth de app de computador, do jeito que o Google recomenda.
 *
 * - O retorno do login vem para o próprio hub (http://127.0.0.1:<porta>/oauth/google), com PKCE
 *   (S256) e um `state` de uso único que vale 10 minutos.
 * - As permissões são só `gmail.send` (enviar em nome da pessoa; o Google a classifica como
 *   "sensível", não "restrita") e o e-mail da conta (openid, email).
 * - O cliente OAuth é do projeto no Google Cloud de quem cuida do hub (docs/google-oauth.md): o
 *   ID fica na configuração. O segredo é opcional em app de computador (o Google não o trata como
 *   confidencial) e vai para o cofre, junto com o refresh token.
 * - Enviar: a mensagem é montada pelo nodemailer (em memória, sem rede) e sai pela API do Gmail,
 *   no envio por upload (aceita anexos grandes). O token de acesso é renovado sozinho.
 */
import { createHash, randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { ErroDeEnvioIncerto } from "./envios";

export const GOOGLE = {
  autorizar: process.env.HUBAGENTES_GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
  token: process.env.HUBAGENTES_GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
  revogar: process.env.HUBAGENTES_GOOGLE_REVOKE_URL ?? "https://oauth2.googleapis.com/revoke",
  gmail: process.env.HUBAGENTES_GMAIL_URL ?? "https://gmail.googleapis.com",
};

export const ESCOPOS_GOOGLE = ["openid", "email", "https://www.googleapis.com/auth/gmail.send"] as const;

/**
 * D51: o cliente OAuth que vem dentro do app, para a pessoa só clicar em "Entrar com o Google".
 * No app desktop, o build do CI troca estas leituras pelos valores (variável e segredo do
 * repositório no GitHub; nunca no código). No `npm run hub`, vêm do ambiente. Em app de
 * computador, o Google não trata o segredo como confidencial, mas ele fica fora do repositório
 * público mesmo assim (o GitHub avisa e o Google pode cancelar segredo publicado).
 */
/** O formato de um ID de cliente OAuth do Google ("123456789012-abc….apps.googleusercontent.com"). */
export const ID_DE_CLIENTE_GOOGLE = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

export function clienteGoogleEmbutido(): ClienteGoogle | undefined {
  const bruto = (process.env.HUBAGENTES_GOOGLE_CLIENTE_ID ?? "").trim();
  // Um ID fora do formato (como o "SEU-ID…" de exemplo) não vale: o app pede a configuração.
  const id = ID_DE_CLIENTE_GOOGLE.test(bruto) ? bruto : "";
  const segredo = (process.env.HUBAGENTES_GOOGLE_CLIENTE_SEGREDO ?? "").trim();
  return id ? { id, ...(segredo ? { segredo } : {}) } : undefined;
}

type Buscar = typeof fetch;

export interface ClienteGoogle {
  id: string;
  segredo?: string | undefined;
}

export interface LoginPendente {
  estado: string;
  verificador: string;
  retorno: string;
  criado: number;
}

/** O que fica no cofre (no lugar da senha do SMTP): o refresh token e, se houver, o segredo do cliente. */
export interface CredencialGoogle {
  refresh: string;
  segredo?: string | undefined;
}

const base64url = (b: Uint8Array) => Buffer.from(b).toString("base64url");

/** A URL de login do Google e o que guardar até a volta (PKCE e state). */
export function comecarLogin(cliente: ClienteGoogle, retorno: string, escopos: readonly string[] = ESCOPOS_GOOGLE): { url: string; pendente: LoginPendente } {
  const verificador = base64url(randomBytes(48)); // 64 caracteres (o Google pede de 43 a 128)
  const desafio = base64url(createHash("sha256").update(verificador).digest());
  const estado = base64url(randomBytes(24));
  const url = new URL(GOOGLE.autorizar);
  url.search = new URLSearchParams({
    client_id: cliente.id,
    redirect_uri: retorno,
    response_type: "code",
    scope: escopos.join(" "),
    code_challenge: desafio,
    code_challenge_method: "S256",
    state: estado,
    access_type: "offline",
    // Para o Google mandar um refresh token novo mesmo se a pessoa já tiver autorizado antes.
    prompt: "consent",
  }).toString();
  return { url: url.toString(), pendente: { estado, verificador, retorno, criado: Date.now() } };
}

type RespostaToken = { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string; error?: string; error_description?: string };

/** Erros do Google em português, com o que fazer. */
function erroDoGoogle(d: RespostaToken | undefined, status?: number): Error {
  const codigo = d?.error ?? "";
  if (codigo === "invalid_grant") {
    return new Error(
      "O acesso do Google expirou ou foi revogado: entre com o Google de novo (Ferramentas > E-mail). Enquanto o app estiver em modo de teste no Google Cloud, isso acontece a cada 7 dias.",
    );
  }
  if (codigo === "invalid_client" || codigo === "unauthorized_client") {
    return new Error("O Google não reconheceu o cliente OAuth: confira o ID (e o segredo, se usar) em Ferramentas > E-mail.");
  }
  if (codigo === "access_denied") return new Error("O login com o Google foi cancelado.");
  return new Error(`O Google recusou${status ? ` (${status})` : ""}${d?.error_description ? `: ${d.error_description}` : codigo ? `: ${codigo}` : "."}`);
}

async function pedirToken(corpo: Record<string, string>, buscar: Buscar): Promise<RespostaToken> {
  let r: Response;
  try {
    r = await buscar(GOOGLE.token, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(corpo).toString(),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error("Não deu para falar com o Google: confira a internet.");
  }
  const d = (await r.json().catch(() => undefined)) as RespostaToken | undefined;
  if (!r.ok || !d) throw erroDoGoogle(d, r.status);
  return d;
}

/** O e-mail da conta, de dentro do id_token (que veio direto do Google, pela conexão segura). */
export function emailDoIdToken(idToken: string | undefined): string | undefined {
  const meio = idToken?.split(".")[1];
  if (!meio) return undefined;
  try {
    const dados = JSON.parse(Buffer.from(meio, "base64url").toString("utf8")) as { email?: string };
    return typeof dados.email === "string" ? dados.email : undefined;
  } catch {
    return undefined;
  }
}

/** Tokens de acesso em memória (duram cerca de 1 hora), pelo refresh token. */
const acessos = new Map<string, { token: string; expira: number }>();

/** A volta do login: troca o código pelo refresh token e descobre o e-mail da conta. */
export async function terminarLogin(cliente: ClienteGoogle, pendente: LoginPendente, codigo: string, buscar: Buscar = fetch): Promise<{ email: string; refresh: string; escopos: string[] }> {
  const d = await pedirToken(
    {
      client_id: cliente.id,
      ...(cliente.segredo ? { client_secret: cliente.segredo } : {}),
      code: codigo,
      code_verifier: pendente.verificador,
      grant_type: "authorization_code",
      redirect_uri: pendente.retorno,
    },
    buscar,
  );
  const email = emailDoIdToken(d.id_token);
  if (!d.refresh_token) throw new Error("O Google não mandou o acesso duradouro (refresh token). Tente entrar de novo.");
  if (!email) throw new Error("O Google não informou o e-mail da conta. Tente entrar de novo.");
  if (d.access_token) acessos.set(d.refresh_token, { token: d.access_token, expira: Date.now() + (d.expires_in ?? 3600) * 1000 });
  return { email, refresh: d.refresh_token, escopos: (d.scope ?? "").split(/\s+/).filter(Boolean) };
}

export async function tokenDeAcesso(cliente: ClienteGoogle, credencial: CredencialGoogle, buscar: Buscar): Promise<string> {
  const guardado = acessos.get(credencial.refresh);
  if (guardado && guardado.expira > Date.now() + 60_000) return guardado.token;
  const segredo = credencial.segredo ?? cliente.segredo;
  const d = await pedirToken(
    { client_id: cliente.id, ...(segredo ? { client_secret: segredo } : {}), grant_type: "refresh_token", refresh_token: credencial.refresh },
    buscar,
  );
  if (!d.access_token) throw erroDoGoogle(d);
  acessos.set(credencial.refresh, { token: d.access_token, expira: Date.now() + (d.expires_in ?? 3600) * 1000 });
  return d.access_token;
}

/**
 * Etapa 20: o teste de saúde da conta Google. Renova o acesso (o Google diz quais permissões a
 * pessoa deu) sem enviar nada. Erro: a mensagem diz o que fazer (expirou, foi revogado...).
 */
export async function testarGoogle(cliente: ClienteGoogle, credencial: CredencialGoogle, buscar: Buscar = fetch): Promise<{ escopos: string[] }> {
  const segredo = credencial.segredo ?? cliente.segredo;
  const d = await pedirToken(
    { client_id: cliente.id, ...(segredo ? { client_secret: segredo } : {}), grant_type: "refresh_token", refresh_token: credencial.refresh },
    buscar,
  );
  if (!d.access_token) throw erroDoGoogle(d);
  acessos.set(credencial.refresh, { token: d.access_token, expira: Date.now() + (d.expires_in ?? 3600) * 1000 });
  return { escopos: (d.scope ?? "").split(/\s+/).filter(Boolean) };
}

/** Esquece os tokens de acesso guardados (para os testes). */
export const esquecerAcessosGoogle = () => acessos.clear();

export interface MensagemGmail {
  de: string;
  para: string;
  assunto: string;
  corpo: string;
  html?: string | undefined;
  anexos?: { nome: string; dados: Uint8Array; tipo?: string | undefined }[] | undefined;
}

/** A mensagem completa (RFC 822), montada pelo nodemailer em memória. */
export async function mensagemBruta(m: MensagemGmail): Promise<Buffer> {
  const montador = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
  const info = (await montador.sendMail({
    from: m.de,
    to: m.para,
    subject: m.assunto,
    text: m.corpo,
    ...(m.html ? { html: m.html } : {}),
    attachments: (m.anexos ?? []).map((a) => ({ filename: a.nome, content: Buffer.from(a.dados), ...(a.tipo ? { contentType: a.tipo } : {}) })),
  })) as { message: Buffer };
  return info.message;
}

/** Envia pela API do Gmail, com a conta da pessoa. Devolve o id da mensagem. */
export async function enviarPeloGmail(cliente: ClienteGoogle, credencial: CredencialGoogle, m: MensagemGmail, buscar: Buscar = fetch): Promise<string> {
  const token = await tokenDeAcesso(cliente, credencial, buscar);
  const bruta = await mensagemBruta(m);
  let r: Response;
  try {
    r = await buscar(`${GOOGLE.gmail}/upload/gmail/v1/users/me/messages/send?uploadType=media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "message/rfc822" },
      body: new Uint8Array(bruta),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    // Etapa 33: a mensagem pode ter chegado ao Gmail antes de a conexão cair.
    throw new ErroDeEnvioIncerto("A conexão com o Gmail caiu no meio do envio: não dá para saber se o e-mail saiu.");
  }
  if (r.status >= 500) throw new ErroDeEnvioIncerto(`O Gmail respondeu com um erro dele (${r.status}) no meio do envio: não dá para saber se o e-mail saiu.`);
  if (r.status === 401) {
    acessos.delete(credencial.refresh);
    throw new Error("O Gmail recusou o acesso: entre com o Google de novo (Ferramentas > E-mail).");
  }
  if (r.status === 403) throw new Error("O Gmail não deixou enviar: a permissão de envio (gmail.send) não foi dada no login. Entre com o Google de novo e marque a permissão.");
  if (!r.ok) throw new Error(`O Gmail recusou o envio (${r.status}).`);
  const d = (await r.json().catch(() => ({}))) as { id?: string };
  return d.id ?? "enviado";
}

/** Ao desconectar: avisa o Google para invalidar o acesso. Se a rede falhar, o hub esquece do mesmo jeito. */
export async function revogarGoogle(credencial: CredencialGoogle, buscar: Buscar = fetch) {
  acessos.delete(credencial.refresh);
  await buscar(`${GOOGLE.revogar}?token=${encodeURIComponent(credencial.refresh)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}

/** Lê a credencial guardada no cofre (o "segredo" da conta de e-mail, quando é Google). */
export function lerCredencialGoogle(texto: string): CredencialGoogle | undefined {
  try {
    const d = JSON.parse(texto) as Partial<CredencialGoogle>;
    return typeof d.refresh === "string" ? { refresh: d.refresh, ...(typeof d.segredo === "string" ? { segredo: d.segredo } : {}) } : undefined;
  } catch {
    return undefined;
  }
}
