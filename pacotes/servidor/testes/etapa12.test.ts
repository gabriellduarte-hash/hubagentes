/**
 * Etapa 12: o gerenciador de pacotes. Skills feitas fora do repositório entram no hub sem mexer
 * no núcleo (D82: pacotes de agente não entram mais): de uma pasta (desenvolvimento) e de um .hubpkg (com hashes e
 * assinatura opcional), com consentimento das permissões, dependências por faixa de versão,
 * atualização, volta à versão anterior, desativação e remoção que não apaga o trabalho.
 */
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { skillsDaReceita } from "@hubagentes/nucleo";
import { carregarCatalogo } from "@hubagentes/nucleo/node";
import { strToU8, zipSync } from "fflate";
import { afterEach, describe, expect, it } from "vitest";
import { Armazem } from "../src/armazem";
import { criarExtensoes } from "../src/extensoes";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { empacotar, lerHubpkg, sha256 } from "@hubagentes/sdk";
import { armazemDeTeste, pastaTemporaria } from "./apoio";

const COMPAT = { hub: ">=0.1.0 <1.0.0" };

function escrever(pasta: string, arquivos: Record<string, string>) {
  for (const [nome, texto] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(pasta, nome)), { recursive: true });
    writeFileSync(join(pasta, nome), texto);
  }
  return pasta;
}

/** Uma skill de fora: com.exemplo.skill.funil-de-vendas. */
function skillDeFora(versao = "1.0.0", passo = "Liste as etapas do funil e a conversão entre elas.") {
  return escrever(pastaTemporaria(), {
    "manifest.json": JSON.stringify({
      schema_version: "1.0",
      id: "com.exemplo.skill.funil-de-vendas",
      name: "Funil de vendas",
      version: versao,
      type: "skill",
      publisher: { id: "com.exemplo", name: "Exemplo" },
      compatibility: COMPAT,
      entrypoint: { skill: "SKILL.md" },
    }),
    "SKILL.md": `---\nname: funil-de-vendas\ndescription: Analisar um funil de vendas etapa por etapa. Use quando a tarefa falar de conversão.\n---\n\n# Funil de vendas\n\n${passo}\n`,
  });
}

/** Uma skill de fora que depende da funil-de-vendas e de uma nativa. */
function skillQueDepende(faixa = "^1.0.0") {
  return escrever(pastaTemporaria(), {
    "manifest.json": JSON.stringify({
      schema_version: "1.0",
      id: "com.exemplo.skill.funil-avancado",
      name: "Funil avançado",
      version: "1.0.0",
      type: "skill",
      publisher: { id: "com.exemplo", name: "Exemplo" },
      compatibility: COMPAT,
      entrypoint: { skill: "SKILL.md" },
      dependencies: { skills: { "com.exemplo.skill.funil-de-vendas": faixa, "com.hubagentes.skill.resumo-executivo": "^1.0.0" } },
    }),
    "SKILL.md": "---\nname: funil-avancado\ndescription: Comparar o funil de vendas entre meses. Use depois do funil de vendas.\n---\n\n# Funil avançado\n\nCompare a conversão de cada etapa mês a mês.\n",
  });
}

/** Um agente de fora, como se fazia antes da D82 (o hub recusa). */
function agenteDeFora(opcoes: { versao?: string; nome?: string; capacidade?: string; web?: boolean; faixaSkill?: string } = {}) {
  const ferramentas = ["ler_arquivo", ...(opcoes.web ? ["buscar_web"] : [])];
  return escrever(pastaTemporaria(), {
    "manifest.json": JSON.stringify({
      schema_version: "1.0",
      id: "com.exemplo.agent.analista-vendas",
      name: "Analista de Vendas",
      version: opcoes.versao ?? "1.0.0",
      type: "agent",
      description: "Lê o funil e as vendas e aponta onde a conversão cai.",
      publisher: { id: "com.exemplo", name: "Exemplo" },
      compatibility: COMPAT,
      entrypoint: { definition: "agent/agent.yaml" },
      dependencies: {
        skills: { "com.exemplo.skill.funil-de-vendas": opcoes.faixaSkill ?? "^1.0.0", "com.hubagentes.skill.resumo-executivo": "^1.0.0" },
      },
      permissions: ["files.read", "artifacts.create", ...(opcoes.web ? ["network.web"] : [])],
    }),
    "agent/agent.yaml": `id: analista-vendas
nome: Analista de Vendas
personagem:
  nome: ${opcoes.nome ?? "Vega"}
  lema: Acha onde a venda escapa.
icone: grafico
descricao: Lê o funil e as vendas e aponta onde a conversão cai.
tarefa_padrao: Analise o funil de vendas do material e diga onde a conversão cai.
personalidade:
  tom: direto
  formalidade: media
missao: Mostrar onde a venda se perde.
sabe_fazer:
  - analisar funil de vendas
entrega:
  - análise do funil
nunca:
  - inventar número de venda
checklist:
  - Cada número veio do material?
perguntas:
  - id: produto
    pergunta: Qual produto vende mais?
capacidades:
  - ${opcoes.capacidade ?? "vendas.funil"}
ferramentas:
${ferramentas.map((f) => `  - ${f}`).join("\n")}
`,
  });
}

const abertos: ServidorHub[] = [];
afterEach(async () => {
  while (abertos.length) await abertos.pop()!.fechar();
});

async function subir(armazem: Armazem = armazemDeTeste()) {
  const catalogo = await carregarCatalogo();
  const hub = await iniciarServidor({ armazem, catalogo, porta: 0, agendar: false, pastaSaidas: pastaTemporaria() });
  abertos.push(hub);
  const api = async (caminho: string, corpo?: unknown) => {
    const r = await fetch(`${hub.url}/api/pacotes${caminho}`, corpo === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    return { status: r.status, dados: (await r.json()) as Record<string, any> };
  };
  const receber = async (bytes: Uint8Array, nome = "pacote.hubpkg") => {
    const r = await fetch(`${hub.url}/api/pacotes/receber`, { method: "POST", headers: { "X-Nome": encodeURIComponent(nome) }, body: Buffer.from(bytes) });
    return (await r.json()) as Record<string, any>;
  };
  return { armazem, catalogo, hub, api, receber };
}

describe("Etapa 12: o arquivo .hubpkg", () => {
  it("empacota de forma reproduzível e lê de volta, com o hash de cada arquivo", () => {
    const pasta = skillDeFora();
    const a = empacotar(pasta);
    const b = empacotar(pasta);
    expect(Buffer.from(a.bytes).equals(Buffer.from(b.bytes))).toBe(true);
    expect(a.nome).toBe("com.exemplo.skill.funil-de-vendas-1.0.0.hubpkg");
    const lido = lerHubpkg(a.bytes);
    expect([...lido.arquivos.keys()].sort()).toEqual(["SKILL.md", "manifest.json"]);
    expect(lido.integridade.files["SKILL.md"]).toBe(sha256(readFileSync(join(pasta, "SKILL.md"))));
    expect(lido.hash).toBe(a.hash);
    expect(lido.assinatura).toBeUndefined();
  });

  it("recusa arquivo mudado, arquivo a mais ou a menos, caminho para fora, link simbólico e bomba de zip", () => {
    const lido = lerHubpkg(empacotar(skillDeFora()).bytes);
    const hashes = new Map(Object.entries(lido.integridade.files));
    const base: Record<string, Uint8Array> = { ...Object.fromEntries(lido.arquivos), "hubpkg.json": lido.bytesDaIntegridade };
    expect(() => lerHubpkg(zipSync({ ...base, "SKILL.md": strToU8("outro texto") }))).toThrow(/hash não confere/);
    expect(() => lerHubpkg(zipSync({ ...base, "extra.md": strToU8("x") }))).toThrow(/não na lista de hashes/);
    const semSkill = { ...base };
    delete semSkill["SKILL.md"];
    expect(() => lerHubpkg(zipSync(semSkill))).toThrow(/não no zip/);
    expect(() => lerHubpkg(zipSync({ ...base, "../fora.md": strToU8("x") }))).toThrow(/sai do pacote/);
    expect(() => lerHubpkg(zipSync({ ...base, "atalho.md": [strToU8("/etc/passwd"), { attrs: 0o120777 << 16, os: 3 }] }))).toThrow(/link simbólico/);
    expect(() => lerHubpkg(zipSync({ "hubpkg.json": strToU8("{}"), "manifest.json": strToU8("{}") }))).toThrow(/fora do formato/);
    expect(() => lerHubpkg(strToU8("não é zip"))).toThrow(/não é um \.hubpkg/);
    expect(hashes.size).toBe(2);

    // Bomba: 4 MB de zeros declarados como 100 bytes. Para no limite, sem descompactar tudo.
    const bomba = Buffer.from(zipSync({ ...base, "zeros.txt": new Uint8Array(4 * 1024 * 1024) }, { level: 9 }));
    const nome = Buffer.from("zeros.txt");
    for (let i = 0; i < bomba.length - 4; i++) {
      const sinal = bomba.readUInt32LE(i);
      if (sinal === 0x02014b50 && bomba.subarray(i + 46, i + 46 + nome.length).equals(nome)) bomba.writeUInt32LE(100, i + 24);
      if (sinal === 0x04034b50 && bomba.subarray(i + 30, i + 30 + nome.length).equals(nome)) bomba.writeUInt32LE(100, i + 22);
    }
    expect(() => lerHubpkg(new Uint8Array(bomba))).toThrow(/bomba de zip/);
  });

  it("assinatura Ed25519: confere, e recusa a assinatura mexida", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
    const r = empacotar(skillDeFora(), { chavePrivada: pem });
    expect(r.assinado).toBe(true);
    const lido = lerHubpkg(r.bytes);
    expect(lido.assinatura?.chave).toMatch(/^[0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4}$/);

    const sig = JSON.parse(Buffer.from(lido.assinatura!.bytes).toString()) as { signature: string };
    const errada = Buffer.from(sig.signature, "base64");
    errada[0] = errada[0]! ^ 0xff;
    const mexida = { ...sig, signature: errada.toString("base64") };
    const zip = zipSync({ ...Object.fromEntries(lido.arquivos), "hubpkg.json": lido.bytesDaIntegridade, "hubpkg.sig": strToU8(JSON.stringify(mexida)) });
    expect(() => lerHubpkg(zip)).toThrow(/assinatura do \.hubpkg não confere/);
    expect(() => empacotar(skillDeFora(), { chavePrivada: "não é chave" })).toThrow(/chave privada PEM/);
  });
});

describe("Etapa 12: instalar, atualizar, voltar, desativar e remover", () => {
  it("skills de fora entram com consentimento, valem para todas as partes e saem sem apagar o trabalho", async () => {
    const { api, receber, catalogo, armazem, hub } = await subir();
    const pastaDepende = skillQueDepende();

    // A skill que ela pede ainda não está instalada: o exame mostra o que falta.
    let exame = (await api("/examinar", { pasta: pastaDepende })).dados;
    expect(exame.ok).toBe(false);
    expect(exame.dependencias).toContainEqual(expect.objectContaining({ id: "com.exemplo.skill.funil-de-vendas", ok: false }));
    expect(exame.dependencias).toContainEqual(expect.objectContaining({ id: "com.hubagentes.skill.resumo-executivo", ok: true, instalada: "1.0.0" }));
    expect(exame.problemas.join(" ")).toMatch(/precisa de com\.exemplo\.skill\.funil-de-vendas/);

    // A skill, de um .hubpkg: não pede permissão nenhuma.
    exame = await receber(empacotar(skillDeFora()).bytes, "funil.hubpkg");
    expect(exame).toMatchObject({ ok: true, acao: "instalar", permissoes: [], assinatura: { estado: "sem_assinatura" } });
    let r = await api("/instalar", { token: exame.fonte.token, permissoes: [] });
    expect(r.status).toBe(200);
    expect(catalogo.skills?.get("funil-de-vendas")?.versao).toBe("1.0.0");
    // D82: uma skill de fora vale para todas as partes, de qualquer receita.
    expect(skillsDaReceita(catalogo, "assistente-geral").map((x) => x.nome)).toContain("funil-de-vendas");
    expect(skillsDaReceita(catalogo, "desenvolvedor").map((x) => x.nome)).toContain("funil-de-vendas");

    // A que depende, de uma pasta (modo de desenvolvimento).
    exame = (await api("/examinar", { pasta: pastaDepende })).dados;
    expect(exame.ok).toBe(true);
    expect(exame.pacote.skill).toMatchObject({ nome: "funil-avancado" });
    expect(exame.pacote).not.toHaveProperty("agente");
    r = await api("/instalar", { pasta: pastaDepende, permissoes: [] });
    expect(r.status).toBe(200);
    expect(r.dados.pacote).toMatchObject({ estado: "ativo", origem: "pasta", pasta: pastaDepende });
    expect(catalogo.skills?.has("funil-avancado")).toBe(true);

    // O painel recebe os arquivos para montar o mesmo catálogo.
    const conteudo = (await api("/conteudo")).dados.pacotes as { id: string; arquivos: Record<string, string> }[];
    expect(conteudo.map((p) => p.id).sort()).toEqual(["com.exemplo.skill.funil-avancado", "com.exemplo.skill.funil-de-vendas"]);
    expect(Object.keys(conteudo.find((p) => p.id.endsWith("funil-de-vendas"))!.arquivos).sort()).toEqual(["SKILL.md", "manifest.json"]);

    // Quem depende segura: a skill base não se desativa com a outra ativa.
    r = await api("/com.exemplo.skill.funil-de-vendas/desativar", {});
    expect(r.status).toBe(400);
    expect(r.dados.detalhes.join(" ")).toMatch(/com\.exemplo\.skill\.funil-avancado deixaria de funcionar/);
    let lista = (await api("")).dados;
    expect(lista.pacotes.find((p: { id: string }) => p.id.endsWith("funil-de-vendas")).dependentes).toEqual(["com.exemplo.skill.funil-avancado"]);
    // D82: a lista dos nativos tem só as skills (as receitas são internas).
    expect(lista.nativos.map((p: { tipo: string }) => p.tipo)).toEqual(Array(6).fill("skill"));

    // Atualizar a skill (1.1.0) e voltar à 1.0.0.
    exame = await receber(empacotar(skillDeFora("1.1.0", "Passo novo da versão 1.1.")).bytes);
    expect(exame).toMatchObject({ ok: true, acao: "atualizar", versao_atual: "1.0.0" });
    r = await api("/instalar", { token: exame.fonte.token, permissoes: [] });
    expect(r.dados.pacote).toMatchObject({ versao: "1.1.0", anterior: "1.0.0" });
    expect(catalogo.skills?.get("funil-de-vendas")?.texto).toContain("Passo novo");
    // A mesma versão com outro conteúdo, ou uma mais antiga, não entram por cima.
    exame = await receber(empacotar(skillDeFora("1.1.0", "Outro texto.")).bytes);
    expect(exame.problemas.join(" ")).toMatch(/já está instalada com outro conteúdo/);
    exame = await receber(empacotar(skillDeFora("0.9.0")).bytes);
    expect(exame.problemas.join(" ")).toMatch(/mais antiga/);
    r = await api("/com.exemplo.skill.funil-de-vendas/voltar", {});
    expect(r.dados.pacote).toMatchObject({ versao: "1.0.0" });
    expect(catalogo.skills?.get("funil-de-vendas")?.texto).not.toContain("Passo novo");

    // Desativar e ativar a que depende.
    await api("/com.exemplo.skill.funil-avancado/desativar", {});
    expect(catalogo.skills?.has("funil-avancado")).toBe(false);
    expect((await api("")).dados.pacotes.find((p: { id: string }) => p.id.endsWith("funil-avancado")).estado).toBe("desativado");
    await api("/com.exemplo.skill.funil-avancado/ativar", {});
    expect(catalogo.skills?.has("funil-avancado")).toBe(true);

    // Os nativos são protegidos (as receitas também).
    r = await api("/com.hubagentes.agent.analista-dados/remover", {});
    expect(r.status).toBe(403);
    r = await api("/com.hubagentes.skill.resumo-executivo/desativar", {});
    expect(r.status).toBe(403);

    // Remover não apaga o trabalho: as tarefas ficam, e a pasta da pessoa também.
    r = await api("/com.exemplo.skill.funil-avancado/remover", {});
    expect(r.status).toBe(200);
    expect(catalogo.skills?.has("funil-avancado")).toBe(false);
    expect(existsSync(join(pastaDepende, "manifest.json"))).toBe(true);
    expect(armazem.retrato().espaco.tarefas.map((t) => t.id)).toEqual(["emails"]);
    r = await api("/com.exemplo.skill.funil-de-vendas/remover", {});
    expect(r.status).toBe(200);
    expect(existsSync(join(armazem.pasta, "pacotes", "com.exemplo.skill.funil-de-vendas"))).toBe(false);
    expect(catalogo.skills?.has("funil-de-vendas")).toBe(false);
    lista = (await api("")).dados;
    expect(lista.pacotes).toEqual([]);
    const eventos = armazem.db.prepare("SELECT acao FROM eventos_pacote WHERE pacote_id = ? ORDER BY id").all("com.exemplo.skill.funil-avancado") as { acao: string }[];
    expect(eventos.map((e) => e.acao)).toEqual(["instalou", "desativou", "ativou", "removeu"]);
    expect(hub.url).toMatch(/^http/);
  });

  it("D82: um pacote de agente não entra, e o exame diz por quê; a faixa errada também não", async () => {
    const { api: api2, receber, catalogo } = await subir();
    let r = (await api2("/examinar", { pasta: agenteDeFora() })).dados;
    expect(r.ok).toBe(false);
    expect(r.problemas.join(" ")).toMatch(/pacotes de agente não se instalam mais, porque o HUD de Criação não tem agentes/);
    expect(r.problemas.join(" ")).toMatch(/skill \(um passo a passo\) ou uma ferramenta/);
    const inst = await api2("/instalar", { pasta: agenteDeFora(), permissoes: ["files.read", "artifacts.create"] });
    expect(inst.status).toBe(400);
    expect(catalogo.has("analista-vendas")).toBe(false);
    // Do .hubpkg, igual.
    const exame = await receber(empacotar(agenteDeFora()).bytes, "agente.hubpkg");
    expect(exame.ok).toBe(false);
    expect(exame.problemas.join(" ")).toMatch(/não se instalam mais/);

    const base = await receber(empacotar(skillDeFora()).bytes);
    await api2("/instalar", { token: base.fonte.token, permissoes: [] });
    r = (await api2("/examinar", { pasta: skillQueDepende("^2.0.0") })).dados;
    expect(r.problemas.join(" ")).toMatch(/na faixa \^2\.0\.0, e a instalada é a 1\.0\.0/);
    r = (await api2("/examinar", { pasta: "relativo/nao" })).dados;
    expect(r.erro).toMatch(/caminho completo/);
  });

  it("ao subir de novo, os pacotes voltam; arquivos mexidos depois de instalados ficam de fora, com o motivo", async () => {
    const armazem = armazemDeTeste();
    const primeiro = await subir(armazem);
    const exame = await primeiro.receber(empacotar(skillDeFora()).bytes);
    await primeiro.api("/instalar", { token: exame.fonte.token, permissoes: [] });
    await primeiro.api("/instalar", { pasta: skillQueDepende(), permissoes: [] });
    await abertos.pop()!.fechar();

    const segundo = await subir(new Armazem(armazem.pasta));
    expect(segundo.catalogo.skills?.has("funil-avancado")).toBe(true);
    expect(segundo.catalogo.skills?.has("funil-de-vendas")).toBe(true);
    await abertos.pop()!.fechar();

    // Alguém mexeu no SKILL.md extraído: a skill fica de fora, e a que depende dela também.
    writeFileSync(join(armazem.pasta, "pacotes", "com.exemplo.skill.funil-de-vendas", "1.0.0", "SKILL.md"), "---\nname: funil-de-vendas\ndescription: mexido\n---\nmexido");
    const terceiro = await subir(new Armazem(armazem.pasta));
    expect(terceiro.catalogo.skills?.has("funil-de-vendas")).toBe(false);
    expect(terceiro.catalogo.skills?.has("funil-avancado")).toBe(false);
    expect(terceiro.catalogo.has("analista-dados")).toBe(true);
    const lista = (await terceiro.api("")).dados.pacotes as { id: string; estado: string; problemas: string[] }[];
    expect(lista.find((p) => p.id.endsWith("funil-de-vendas"))).toMatchObject({ estado: "com_problema", problemas: ["SKILL.md não confere com o hash"] });
    expect(lista.find((p) => p.id.endsWith("funil-avancado"))?.problemas.join(" ")).toMatch(/precisa de com\.exemplo\.skill\.funil-de-vendas/);

    // Outro processo (o MCP por stdio) lê os mesmos pacotes do banco.
    const outro = await carregarCatalogo();
    await criarExtensoes({ armazem: new Armazem(armazem.pasta), catalogo: outro }).carregar();
    expect(outro.has("analista-dados")).toBe(true);
    expect(outro.skills?.has("funil-avancado")).toBe(false);
  });

  it("assinatura: a chave de quem assinou não muda por baixo dos panos", async () => {
    const { api, receber } = await subir();
    const chave = () => generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }).toString();
    const minha = chave();
    let exame = await receber(empacotar(skillDeFora(), { chavePrivada: minha }).bytes);
    expect(exame.assinatura.estado).toBe("assinado");
    await api("/instalar", { token: exame.fonte.token, permissoes: [] });
    expect((await api("")).dados.pacotes[0].assinatura.chave).toBe(exame.assinatura.chave);

    exame = await receber(empacotar(skillDeFora("1.1.0"), { chavePrivada: chave() }).bytes);
    expect(exame.problemas.join(" ")).toMatch(/assinado com outra chave/);
    exame = await receber(empacotar(skillDeFora("1.1.0")).bytes);
    expect(exame.problemas.join(" ")).toMatch(/veio assinada .* e esta não veio/);
    exame = await receber(empacotar(skillDeFora("1.1.0"), { chavePrivada: minha }).bytes);
    expect(exame.ok).toBe(true);
  });
});
