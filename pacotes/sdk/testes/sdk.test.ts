/**
 * Etapa 14: o SDK. Os modelos prontos saem válidos; o simulador testa cada tipo como o hub usa
 * (o código com as mesmas barreiras); a chave assina e o hub confere.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { criarPacote, empacotar, gerarChave, lerHubpkg, testarPacote, TIPOS_DE_MODELO, validarPastas } from "../src/index";

const pastas: string[] = [];
const temporaria = () => {
  const p = mkdtempSync(join(tmpdir(), "hubagentes-sdk-"));
  pastas.push(p);
  return p;
};
afterAll(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
});

describe("Etapa 14: os modelos prontos", () => {
  it("cada tipo sai válido, junto com os nativos", async () => {
    const raiz = temporaria();
    const criados = TIPOS_DE_MODELO.map((tipo) => criarPacote({ tipo, nome: `meu-${tipo}`, pasta: raiz, publicador: "com.minhaempresa", nomeDoPublicador: "Minha Empresa" }));
    expect(criados.map((c) => c.id)).toEqual([
      "com.minhaempresa.skill.meu-skill",
      "com.minhaempresa.tool.meu-tool",
      "com.minhaempresa.integration.meu-integration",
    ]);
    expect(criados[1]!.arquivos).toEqual(["README.md", "codigo.yaml", "hubagentes-mcp.d.mts", "hubagentes-mcp.mjs", "manifest.json", "servidor.mjs", "testes/exemplos.json"]);
    const v = await validarPastas(criados.map((c) => c.pasta));
    expect(v.linhas.filter((l) => !l.ok)).toEqual([]);
    expect(v.ok).toBe(true);
    // Sem avisos: as permissões pedidas são exatamente as usadas.
    expect(v.linhas.flatMap((l) => l.detalhes ?? [])).toEqual([]);
    const integracao = JSON.parse(readFileSync(join(criados[2]!.pasta, "manifest.json"), "utf8"));
    expect(integracao.permissions).toEqual(["code.run", "network.web", "credentials.use"]);
    expect(readFileSync(join(criados[2]!.pasta, "codigo.yaml"), "utf8")).toContain("variavel: MEU_INTEGRATION_TOKEN");
  });

  it("recusa nome, publicador reservado e pasta com coisas dentro", () => {
    const raiz = temporaria();
    expect(() => criarPacote({ tipo: "tool", nome: "Meu Pacote", pasta: raiz })).toThrow(/minúsculas, números e hífen/);
    expect(() => criarPacote({ tipo: "tool", nome: "ok", pasta: raiz, publicador: "com.hubagentes" })).toThrow(/reservado/);
    expect(() => criarPacote({ tipo: "tool", nome: "ok", pasta: raiz, publicador: "empresa" })).toThrow(/domínio invertido/);
    expect(() => criarPacote({ tipo: "workflow" as never, nome: "ok", pasta: raiz })).toThrow(/Tipo de pacote desconhecido/);
    criarPacote({ tipo: "skill", nome: "ok", pasta: raiz });
    expect(() => criarPacote({ tipo: "skill", nome: "ok", pasta: raiz })).toThrow(/não está vazia/);
  });

  it("o publicador padrão é dev.local; D82: o modelo de agente saiu e um pacote de agente não passa", async () => {
    const raiz = temporaria();
    const p = criarPacote({ tipo: "skill", nome: "passos", pasta: raiz });
    expect(p.id).toBe("dev.local.skill.passos");
    expect(() => criarPacote({ tipo: "agent" as never, nome: "nix", pasta: raiz })).toThrow(/não existem mais: o HUD de Criação não tem agentes/);
    // Um pacote de agente feito antes: o validar e o testar dizem por quê.
    const pasta = join(raiz, "velho");
    mkdirSync(pasta);
    writeFileSync(join(pasta, "manifest.json"), JSON.stringify({ schema_version: "1.0", id: "dev.local.agent.velho", type: "agent" }));
    const v = await validarPastas([pasta]);
    expect(v.ok).toBe(false);
    expect(v.linhas.find((l) => !l.ok)?.texto).toMatch(/pacotes de agente não se instalam mais/);
    const r = await testarPacote(pasta);
    expect(r.ok).toBe(false);
    expect(r.linhas.find((l) => !l.ok)?.detalhes?.join(" ")).toMatch(/skill \(um passo a passo\) ou numa ferramenta/);
  });
});

describe("Etapa 14: o simulador do hub", () => {
  it("tool: roda o código isolado, confere as ferramentas e os casos de testes/*.json", async () => {
    const { pasta } = criarPacote({ tipo: "tool", nome: "contador", pasta: temporaria() });
    const r = await testarPacote(pasta);
    expect(r.linhas.filter((l) => !l.ok)).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.isolamento?.arquivos).toBe(true);
    expect(r.casos.map((c) => [c.nome, c.ok])).toEqual([
      ["conta as palavras", true],
      ["confere a entrada pelo esquema", true],
      ["anota na pasta de dados", true],
    ]);
    expect(r.linhas.map((l) => l.texto)).toContain("ferramenta anotar (escrever: a pessoa aprova cada uso): Anotar");
    // A pasta de dados é temporária: nada fica na pasta do pacote.
    expect(() => readFileSync(join(pasta, "anotacoes.txt"))).toThrow();
  });

  it("tool: caso que falha, ferramenta que falta e código que não liga aparecem no relatório", async () => {
    const { pasta } = criarPacote({ tipo: "tool", nome: "contador", pasta: temporaria() });
    const servidor = join(pasta, "servidor.mjs");
    writeFileSync(servidor, readFileSync(servidor, "utf8").replace("    anotar: {", "    anotar_outro: {"));
    let r = await testarPacote(pasta, {
      casos: [
        { nome: "espera outra coisa", ferramenta: "contar_palavras", entrada: { texto: "a b" }, espera: { contem: "9 palavra" } },
        { nome: "não declarada", ferramenta: "apagar_tudo" },
        { nome: "nao_contem", ferramenta: "contar_palavras", entrada: { texto: "a b" }, espera: { nao_contem: "2 PALAVRA" } },
      ],
    });
    expect(r.ok).toBe(false);
    expect(r.linhas.find((l) => !l.ok)?.texto).toBe("ferramenta anotar: o codigo.yaml declara, mas o servidor não tem");
    expect(r.casos.map((c) => c.problema)).toEqual(['a resposta não tem "9 palavra"', "a ferramenta apagar_tudo não está no codigo.yaml", 'a resposta tem "2 PALAVRA"']);

    writeFileSync(servidor, 'throw new Error("quebrei no começo");\n');
    r = await testarPacote(pasta);
    expect(r.ok).toBe(false);
    expect(r.linhas.find((l) => !l.ok)).toMatchObject({ texto: "o código não ligou", detalhes: [expect.stringContaining("Error: quebrei no começo")] });
  });

  it("tool: as barreiras do hub valem no teste (ler fora da pasta, passar do tempo)", async () => {
    const { pasta } = criarPacote({ tipo: "tool", nome: "curioso", pasta: temporaria() });
    writeFileSync(
      join(pasta, "servidor.mjs"),
      `import { readFileSync } from "node:fs";
import { servir } from "./hubagentes-mcp.mjs";
servir({ nome: "curioso", versao: "0.1.0", ferramentas: {
  contar_palavras: { descricao: "lê fora", executar: () => readFileSync("/etc/hostname", "utf8") },
  anotar: { descricao: "demora", executar: () => new Promise(() => {}) },
} });
`,
    );
    const yaml = join(pasta, "codigo.yaml");
    writeFileSync(yaml, readFileSync(yaml, "utf8").replace("tempo_s: 10", "tempo_s: 1"));
    const r = await testarPacote(pasta, {
      casos: [
        { ferramenta: "contar_palavras", espera: { erro: true, contem: "--allow-fs-read" } },
        { ferramenta: "anotar", espera: { erro: true, contem: "limite de tempo (1 s)" } },
      ],
    });
    expect(r.casos.map((c) => [c.ok, c.resposta.slice(0, 80)])).toEqual([
      [true, expect.stringContaining("Access to this API has been restricted")],
      [true, expect.stringContaining("limite de tempo")],
    ]);
  });

  it("integration: a credencial vai na variável, e a rede só para o declarado (ou o liberado no teste)", async () => {
    const recebidos: { autorizacao?: string; caminho?: string }[] = [];
    const servidor: Server = createServer((req, res) => {
      recebidos.push({ autorizacao: req.headers.authorization, caminho: req.url });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ status: "no ar" }));
    });
    await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
    const porta = (servidor.address() as AddressInfo).port;
    try {
      const { pasta } = criarPacote({ tipo: "integration", nome: "minha-api", pasta: temporaria() });
      const arquivo = join(pasta, "servidor.mjs");
      writeFileSync(arquivo, readFileSync(arquivo, "utf8").replace('"https://api.exemplo.com"', `"http://127.0.0.1:${porta}"`));
      const caso = { nome: "consulta", ferramenta: "consultar", entrada: { caminho: "/v1/status" }, espera: { contem: "no ar" } };

      // Sem a credencial: a ferramenta diz onde guardar.
      let r = await testarPacote(pasta, { casos: [{ ...caso, espera: { erro: true, contem: "Falta a credencial MINHA_API_TOKEN" } }] });
      expect(r.casos[0]).toMatchObject({ ok: true });
      expect(r.linhas.map((l) => l.texto)).toContain("credencial token: não foi dada (--credencial token=valor); a variável MINHA_API_TOKEN fica vazia");

      // Com a credencial, mas o endereço não está na rede declarada: a guarda barra.
      r = await testarPacote(pasta, { credenciais: { token: "abc" }, casos: [{ ...caso, espera: { erro: true, contem: "não declarou a rede para 127.0.0.1" } }] });
      expect(r.casos[0]).toMatchObject({ ok: true });
      expect(recebidos).toEqual([]);

      // Liberado só no teste: chega, com a credencial.
      r = await testarPacote(pasta, { credenciais: { token: "abc" }, redeExtra: ["127.0.0.1"], casos: [caso] });
      expect(r.casos[0]).toMatchObject({ ok: true });
      expect(r.ok).toBe(true);
      expect(recebidos).toEqual([{ autorizacao: "Bearer abc", caminho: "/v1/status" }]);

      // Credencial que o pacote não declara: erro.
      r = await testarPacote(pasta, { credenciais: { outra: "x" }, casos: [] });
      expect(r.ok).toBe(false);
      expect(r.linhas.find((l) => !l.ok)?.texto).toBe("credencial outra: o codigo.yaml não declara esta credencial");
    } finally {
      await new Promise((pronto) => servidor.close(pronto));
    }
  });

  it("skill: o que a IA vê antes de carregar e o que o usar_skill devolve", async () => {
    const raiz = temporaria();
    const skill = criarPacote({ tipo: "skill", nome: "checklist-de-envio", pasta: raiz });
    const r = await testarPacote(skill.pasta);
    expect(r.ok).toBe(true);
    expect(r.texto).toMatch(/^# Skill: checklist-de-envio\n\n# Checklist de envio/);
    expect(r.linhas.at(-1)?.texto).toMatch(/instalada, vale para todas as partes$/);
  });

  it("pacote inválido: o relatório diz o que falta, sem lançar", async () => {
    const pasta = join(temporaria(), "quebrado");
    mkdirSync(pasta);
    writeFileSync(join(pasta, "manifest.json"), JSON.stringify({ schema_version: "1.0", type: "tool" }));
    const r = await testarPacote(pasta);
    expect(r.ok).toBe(false);
    expect(r.casos).toEqual([]);
    expect(r.linhas.some((l) => !l.ok && l.texto === pasta)).toBe(true);
  });
});

describe("Etapa 14: a chave para assinar", () => {
  it("gera uma chave Ed25519; o pacote assinado com ela confere, com a mesma impressão", () => {
    const chave = gerarChave();
    expect(chave.privada).toMatch(/^-----BEGIN PRIVATE KEY-----/);
    expect(chave.impressao).toMatch(/^[0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4}$/);
    const { pasta } = criarPacote({ tipo: "skill", nome: "assinada", pasta: temporaria() });
    const pacote = empacotar(pasta, { chavePrivada: chave.privada });
    expect(pacote.assinado).toBe(true);
    const lido = lerHubpkg(pacote.bytes);
    expect(lido.assinatura).toMatchObject({ chave: chave.impressao, publica: chave.publica });
    expect(gerarChave().impressao).not.toBe(chave.impressao);
  });
});
