// Confere o cliente OAuth do Google que vai dentro do app (D51), sem mostrar o segredo:
// 1. o ID existe e aceita o retorno no computador (a tela de login abre, sem página de erro);
// 2. o segredo é aceito: uma troca com um código falso deve dar "invalid_grant" (o Google
//    reconheceu o cliente e só recusou o código); segredo errado dá "invalid_client".
// Sem cliente configurado, não há o que conferir. Sai com erro só se estiver configurado e errado.
//   HUBAGENTES_GOOGLE_CLIENTE_ID=… HUBAGENTES_GOOGLE_CLIENTE_SEGREDO=… node scripts/conferir-google.mjs
import { createHash, randomBytes } from "node:crypto";

const id = (process.env.HUBAGENTES_GOOGLE_CLIENTE_ID ?? "").trim();
const bruto = process.env.HUBAGENTES_GOOGLE_CLIENTE_SEGREDO ?? "";
const segredo = bruto.trim();
/** Sobre o segredo, sem mostrá-lo: o tamanho, o começo esperado e se veio com espaço ou quebra de linha. */
const sobreOSegredo = () =>
  `tamanho ${segredo.length} (o do Google costuma ter 35), ${segredo.startsWith("GOCSPX-") ? "começa com GOCSPX-" : "NÃO começa com GOCSPX-"}${bruto !== segredo ? ", tinha espaço ou quebra de linha nas pontas (tirados)" : ""}${/\s/.test(segredo) ? ", TEM espaço no meio" : ""}`;
const RETORNO = "http://127.0.0.1:4321/oauth/google";
if (!id) {
  console.log("Sem cliente do Google: nada a conferir.");
  process.exit(0);
}
if (!/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(id)) {
  console.error(`ERRO: o ID "${id}" não está no formato do Google (números-letras.apps.googleusercontent.com).`);
  process.exit(1);
}
const verificador = randomBytes(48).toString("base64url");
const desafio = createHash("sha256").update(verificador).digest("base64url");

// 1. O ID e o retorno.
const login = new URL("https://accounts.google.com/o/oauth2/v2/auth");
login.search = new URLSearchParams({
  client_id: id,
  redirect_uri: RETORNO,
  response_type: "code",
  scope: "openid email https://www.googleapis.com/auth/gmail.send",
  code_challenge: desafio,
  code_challenge_method: "S256",
  state: "conferir",
}).toString();
const r1 = await fetch(login, { redirect: "manual" });
const destino = r1.headers.get("location") ?? "";
if (/\/signin\/oauth\/error/.test(destino)) {
  const bruto = new URL(destino).searchParams.get("authError") ?? "";
  const motivo = Buffer.from(bruto, "base64url").toString("latin1").replace(/[^\x20-\x7e]+/g, " ").trim();
  console.error(`ERRO no ID do cliente: o Google respondeu "${motivo}".`);
  process.exit(1);
}
console.log("ID do cliente: ok (a tela de login do Google abre, com o retorno no computador).");

// 2. O segredo.
if (!segredo) {
  console.error("ERRO: falta o segredo do cliente (este tipo de cliente o exige: \"client_secret is missing\").");
  process.exit(1);
}
const r2 = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ client_id: id, client_secret: segredo, code: "4/conferir-hubagentes", grant_type: "authorization_code", redirect_uri: RETORNO, code_verifier: verificador }),
});
const d = await r2.json().catch(() => ({}));
if (d.error === "invalid_grant") {
  console.log(`Segredo do cliente: ok (o Google aceitou o cliente e só recusou o código de teste, como esperado; ${sobreOSegredo()}).`);
  process.exit(0);
}
console.error(`ERRO no segredo do cliente: o Google respondeu "${d.error ?? r2.status}${d.error_description ? `: ${d.error_description}` : ""}". O segredo guardado: ${sobreOSegredo()}.`);
process.exit(1);
