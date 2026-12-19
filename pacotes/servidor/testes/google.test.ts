import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { clienteGoogleEmbutido, comecarLogin, enviarPeloGmail, esquecerAcessosGoogle } from "../src/google";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { pastaTemporaria } from "./apoio";

const CLIENTE = "123-abc.apps.googleusercontent.com";
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString("base64url")}.y`;

/** Um Google de mentira: o endpoint de token, o envio do Gmail e a revogação. */
function googleFalso(op: { token?: (form: URLSearchParams) => Response } = {}) {
  const chamadas: { url: string; form?: URLSearchParams; cabecalhos: Headers; corpo?: string }[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const cabecalhos = new Headers(init?.headers);
    if (u.includes("/token")) {
      const form = new URLSearchParams(String(init?.body));
      chamadas.push({ url: u, form, cabecalhos });
      return op.token?.(form) ?? Response.json({ access_token: "ya29.acesso", refresh_token: "1//duradouro", expires_in: 3600, id_token: idToken("gabriel@gmail.com") });
    }
    if (u.includes("/messages/send")) {
      chamadas.push({ url: u, cabecalhos, corpo: Buffer.from(init?.body as Uint8Array).toString("utf8") });
      return Response.json({ id: "msg-1" });
    }
    if (u.includes("/revoke")) {
      chamadas.push({ url: u, cabecalhos });
      return new Response("", { status: 200 });
    }
    return new Response("?", { status: 404 });
  }) as typeof fetch;
  return { buscar, chamadas };
}

const abertos: ServidorHub[] = [];
afterEach(async () => {
  for (const h of abertos.splice(0)) await h.fechar();
  esquecerAcessosGoogle();
});

describe("entrar com o Google (D45)", () => {
  it("a URL de login pede só gmail.send e o e-mail, com PKCE (S256) e state, e volta para o hub", () => {
    const { url, pendente } = comecarLogin({ id: CLIENTE }, "http://127.0.0.1:4321/oauth/google");
    const q = new URL(url).searchParams;
    expect(url.startsWith("https://accounts.google.com/o/oauth2/v2/auth?")).toBe(true);
    expect(q.get("client_id")).toBe(CLIENTE);
    expect(q.get("redirect_uri")).toBe("http://127.0.0.1:4321/oauth/google");
    expect(q.get("response_type")).toBe("code");
    expect(q.get("scope")).toBe("openid email https://www.googleapis.com/auth/gmail.send");
    expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("code_challenge")).toBe(createHash("sha256").update(pendente.verificador).digest("base64url"));
    expect(pendente.verificador.length).toBeGreaterThanOrEqual(43);
    expect(q.get("state")).toBe(pendente.estado);
  });

  it("de ponta a ponta: configura o cliente, entra, volta e desconecta revogando", async () => {
    const google = googleFalso();
    const hub = await iniciarServidor({ dados: pastaTemporaria(), porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), cofre: criarCofre(pastaTemporaria(), "arquivo"), buscar: google.buscar });
    abertos.push(hub);
    const post = (caminho: string, corpo: unknown) => fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });

    expect((await post("/api/email/google/cliente", { id: "nao-e-um-cliente" })).status).toBe(400);
    expect((await post("/api/email/google/cliente", { id: CLIENTE })).status).toBe(200);
    expect(await (await fetch(`${hub.url}/api/email`)).json()).toMatchObject({ conectada: false, google: { configurado: true } });

    const { url } = (await (await post("/api/email/google/entrar", {})).json()) as { url: string };
    const q = new URL(url).searchParams;
    const volta = new URL(q.get("redirect_uri")!);
    expect(volta.pathname).toBe("/oauth/google");
    volta.searchParams.set("code", "codigo-do-google");
    volta.searchParams.set("state", q.get("state")!);

    const pagina = await fetch(volta);
    expect(pagina.status).toBe(200);
    expect(await pagina.text()).toContain("O HUD de Criação já envia pelo Gmail de gabriel@gmail.com");
    const troca = google.chamadas.find((c) => c.form?.get("grant_type") === "authorization_code")!;
    expect(troca.form?.get("code")).toBe("codigo-do-google");
    expect(createHash("sha256").update(troca.form!.get("code_verifier")!).digest("base64url")).toBe(q.get("code_challenge"));
    expect(troca.form?.get("redirect_uri")).toBe(q.get("redirect_uri"));
    expect(await (await fetch(`${hub.url}/api/email`)).json()).toMatchObject({ conectada: true, conta: { tipo: "google", usuario: "gabriel@gmail.com" } });

    // O mesmo state não vale duas vezes.
    expect((await fetch(volta)).status).toBe(400);

    expect((await post("/api/email/desconectar", {})).status).toBe(200);
    expect(google.chamadas.find((c) => c.url.includes("/revoke"))?.url).toContain("token=1%2F%2Fduradouro");
    expect(await (await fetch(`${hub.url}/api/email`)).json()).toMatchObject({ conectada: false });
  });

  it("acesso expirado (modo de teste do Google, 7 dias): o erro diz para entrar de novo", async () => {
    const google = googleFalso({ token: () => Response.json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, { status: 400 }) });
    await expect(
      enviarPeloGmail({ id: CLIENTE }, { refresh: "1//velho" }, { de: "eu@gmail.com", para: "a@b.com", assunto: "Oi", corpo: "Olá" }, google.buscar),
    ).rejects.toThrow(/entre com o Google de novo.*7 dias/);
    expect(google.chamadas.some((c) => c.url.includes("/messages/send"))).toBe(false);
  });

  it("D51: com o cliente dentro do app, a pessoa só clica em entrar (nada a configurar)", async () => {
    // Um ID de exemplo não vale: o app volta a pedir a configuração.
    process.env.HUBAGENTES_GOOGLE_CLIENTE_ID = "SEU-ID.apps.googleusercontent.com";
    expect(clienteGoogleEmbutido()).toBeUndefined();
    process.env.HUBAGENTES_GOOGLE_CLIENTE_ID = "999-embutido.apps.googleusercontent.com";
    try {
      const hub = await iniciarServidor({ dados: pastaTemporaria(), porta: 0, agendar: false, pastaSaidas: pastaTemporaria(), cofre: criarCofre(pastaTemporaria(), "arquivo") });
      abertos.push(hub);
      expect(await (await fetch(`${hub.url}/api/email`)).json()).toMatchObject({ conectada: false, google: { configurado: true, embutido: true } });
      const r = await fetch(`${hub.url}/api/email/google/entrar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const { url } = (await r.json()) as { url: string };
      expect(new URL(url).searchParams.get("client_id")).toBe("999-embutido.apps.googleusercontent.com");
    } finally {
      delete process.env.HUBAGENTES_GOOGLE_CLIENTE_ID;
    }
  });
});

