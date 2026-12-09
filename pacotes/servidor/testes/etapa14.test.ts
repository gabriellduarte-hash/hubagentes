/**
 * Etapa 14, o aceite: alguém cria e testa uma extensão usando só o SDK e a documentação.
 *
 * Pela linha de comando, como o guia (docs/sdk.md) ensina: criar a integração pelo modelo, trocar
 * o endereço do serviço, validar, testar com a credencial, criar a chave, empacotar assinado. Do
 * lado do hub: receber o .hubpkg, ver a assinatura, instalar com a confiança, guardar a
 * credencial, escolher quem usa e o agente chamar a ferramenta, que chega no serviço.
 */
import { execFile } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { criarCodigoDasExtensoes, idDaFerramentaDeExtensao } from "@hubagentes/sdk";
import { carregarCatalogo } from "@hubagentes/nucleo/node";
import { describe, expect, it } from "vitest";
import { credencialDoCofre, criarCofre } from "../src/cofre";
import { criarExtensoes } from "../src/extensoes";
import { armazemDeTeste, pastaTemporaria } from "./apoio";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "hubagentes.mjs");

/** Roda o CLI sem travar este processo (o serviço de mentira responde daqui). */
function rodar(args: string[], cwd: string, env: Record<string, string> = {}): Promise<{ codigo: number; saida: string }> {
  const ambiente: Record<string, string | undefined> = { ...process.env, ...env };
  delete ambiente.npm_lifecycle_event;
  return new Promise((pronto) => {
    execFile(process.execPath, [CLI, ...args], { cwd, env: ambiente, encoding: "utf8", timeout: 60_000 }, (erro, stdout, stderr) => {
      pronto({ codigo: erro ? (typeof erro.code === "number" ? erro.code : 1) : 0, saida: `${stdout}${stderr}` });
    });
  });
}

/** O serviço da pessoa (de mentira): responde só com o token certo. */
async function servicoLocal() {
  const recebidos: { token?: string; caminho?: string }[] = [];
  const servidor: Server = createServer((req, res) => {
    recebidos.push({ token: req.headers.authorization, caminho: req.url });
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ status: "no ar", caminho: req.url }));
  });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  const porta = (servidor.address() as AddressInfo).port;
  return { recebidos, porta, fechar: () => new Promise((pronto) => servidor.close(pronto)) };
}

describe("Etapa 14: o aceite, do criar ao agente usando", () => {
  it("cria, testa, assina e empacota pela linha de comando; o hub instala e o agente usa", async () => {
    const servico = await servicoLocal();
    const raiz = pastaTemporaria();
    try {
      // 1. Criar pelo modelo.
      let r = await rodar(["criar", "integration", "avisos-da-loja", "--publicador", "com.minhaloja", "--nome-publicador", "Minha Loja"], raiz);
      expect(r.saida).toContain("ok  com.minhaloja.integration.avisos-da-loja: 7 arquivo(s)");
      expect(r.codigo).toBe(0);
      const pasta = join(raiz, "avisos-da-loja");

      // 2. Trocar o endereço do serviço (no codigo.yaml e no servidor.mjs) e escrever um caso.
      const yaml = join(pasta, "codigo.yaml");
      writeFileSync(yaml, readFileSync(yaml, "utf8").replace("  - api.exemplo.com", "  - 127.0.0.1"));
      const servidor = join(pasta, "servidor.mjs");
      writeFileSync(servidor, readFileSync(servidor, "utf8").replace('"https://api.exemplo.com"', `"http://127.0.0.1:${servico.porta}"`));
      writeFileSync(join(pasta, "testes", "servico.json"), JSON.stringify({ nome: "consulta o status", ferramenta: "consultar", entrada: { caminho: "/v1/status" }, espera: { contem: "no ar" } }));

      // 3. Validar e testar (a credencial pela variável do codigo.yaml, fora do histórico).
      r = await rodar(["validar", "avisos-da-loja"], raiz);
      expect(r.codigo).toBe(0);
      expect(r.saida).toContain("ok  com.minhaloja.integration.avisos-da-loja 0.1.0: 1 ferramenta(s), rede para 127.0.0.1");
      r = await rodar(["testar", "avisos-da-loja", "--credencial", "token"], raiz, { AVISOS_DA_LOJA_TOKEN: "tk-do-teste" });
      expect(r.saida).toContain("ok  caso: consulta o status (consultar");
      expect(r.saida).toContain("Tudo certo em com.minhaloja.integration.avisos-da-loja 0.1.0; casos: 3 de 3.");
      expect(r.codigo).toBe(0);
      expect(servico.recebidos).toEqual([{ token: "Bearer tk-do-teste", caminho: "/v1/status" }]);

      // Um caso que falha faz o testar sair com erro.
      writeFileSync(join(pasta, "testes", "errado.json"), JSON.stringify({ ferramenta: "consultar", entrada: { caminho: "/x" }, espera: { contem: "fora do ar" } }));
      r = await rodar(["testar", "avisos-da-loja", "--credencial", "token=outro"], raiz);
      expect(r.codigo).toBe(1);
      expect(r.saida).toContain('a resposta não tem "fora do ar"');
      rmSync(join(pasta, "testes", "errado.json"));

      // 4. A chave (fora da pasta do pacote) e o .hubpkg assinado.
      r = await rodar(["chave", "--saida", "chave.pem"], raiz);
      expect(r.codigo).toBe(0);
      const impressao = /impressão: ([0-9a-f ]{19})/.exec(r.saida)?.[1];
      expect(impressao).toBeTruthy();
      r = await rodar(["empacotar", "avisos-da-loja", "--chave", "chave.pem", "--saida", "loja.hubpkg"], raiz);
      expect(r.saida).toContain("ok  com.minhaloja.integration.avisos-da-loja 0.1.0: 8 arquivo(s), assinado");
      expect(r.codigo).toBe(0);

      // 5. O hub: recebe, mostra quem assinou e o que o código pode fazer.
      const armazem = armazemDeTeste();
      const catalogo = await carregarCatalogo();
      const cofre = criarCofre(pastaTemporaria(), "arquivo");
      const extensoes = criarExtensoes({ armazem, catalogo, cofre });
      await extensoes.carregar();
      const exame = await extensoes.receber(new Uint8Array(readFileSync(join(raiz, "loja.hubpkg"))), "loja.hubpkg");
      expect(exame.problemas).toEqual([]);
      expect(exame).toMatchObject({
        ok: true,
        assinatura: { estado: "assinado", chave: impressao },
        pacote: { id: "com.minhaloja.integration.avisos-da-loja", publicador: { id: "com.minhaloja", nome: "Minha Loja" } },
        codigo: { ferramentas: [{ nome: "consultar", acesso: "ler" }], rede: ["127.0.0.1"], credenciais: [{ id: "token", variavel: "AVISOS_DA_LOJA_TOKEN" }] },
      });
      const id = exame.pacote!.id;
      await extensoes.instalar(exame.fonte as { token: string }, ["code.run", "network.web", "credentials.use"], true);
      await extensoes.guardarCredencial(id, "token", "tk-do-hub");
      await extensoes.definirUso(id, ["pesquisador"]);

      // 6. O agente recebe a ferramenta e chama: chega no serviço com a credencial do cofre.
      const codigo = criarCodigoDasExtensoes({ pastaDados: armazem.pasta, credencial: credencialDoCofre(cofre), pacotes: () => extensoes.codigos() });
      try {
        expect(await codigo.ferramentas("assistente-geral")).toEqual([]);
        const [ferramenta] = await codigo.ferramentas("pesquisador");
        expect(ferramenta).toMatchObject({ titulo: "Consultar a API", acesso: "ler", ferramenta: { id: idDaFerramentaDeExtensao(id, "consultar"), acesso: "ler" } });
        const resposta = await codigo.chamar(ferramenta!.ferramenta.id, { caminho: "/v1/pedidos" });
        expect(JSON.parse(resposta)).toEqual({ status: "no ar", caminho: "/v1/pedidos" });
        expect(servico.recebidos.at(-1)).toEqual({ token: "Bearer tk-do-hub", caminho: "/v1/pedidos" });
      } finally {
        await codigo.fechar();
      }
    } finally {
      await servico.fechar();
    }
  }, 120_000);

  it("a ajuda lista os comandos do SDK, e erros dizem o que fazer", async () => {
    const raiz = pastaTemporaria();
    expect((await rodar(["ajuda"], raiz)).saida).toMatch(/criar <tipo> <nome>[\s\S]*testar <pasta>[\s\S]*chave \[--saida chave\.pem\][\s\S]*Guia: docs\/sdk\.md/);
    let r = await rodar(["criar", "planilha", "x"], raiz);
    expect(r.codigo).toBe(1);
    expect(r.saida).toContain("Diga o tipo e o nome: hubagentes criar <agent | skill | tool | integration> <nome>");
    r = await rodar(["criar", "tool", "Nome Errado"], raiz);
    expect(r.codigo).toBe(1);
    expect(r.saida).toMatch(/O nome "Nome Errado" não serve/);
    r = await rodar(["empacotar", "nao-existe", "--chave", "sumiu.pem"], raiz);
    expect(r.codigo).toBe(1);
    r = await rodar(["chave"], raiz);
    expect(r.codigo).toBe(0);
    r = await rodar(["chave"], raiz);
    expect(r.codigo).toBe(1);
    expect(r.saida).toContain("já existe");
  }, 60_000);
});
