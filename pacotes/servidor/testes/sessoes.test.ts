/**
 * D114: a conversa como num CLI, no servidor. Tudo com IAs de mentira (apoio.ts): nenhuma IA de
 * verdade roda, nada sai do computador.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ErroMotor, type EventoDaSessao, execucaoAberta, execucoesDaSessao } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { type AmbienteDeTeste, ambienteDeTeste, ate, ateParar, motorFalso, pastaTemporaria } from "./apoio";

const abertos: AmbienteDeTeste[] = [];
afterEach(() => {
  for (const a of abertos.splice(0)) {
    a.sessoes.fechar();
    a.banco.fechar();
  }
});
const montar = (...args: Parameters<typeof ambienteDeTeste>) => {
  const a = ambienteDeTeste(...args);
  abertos.push(a);
  return a;
};

const plano = (etapas: { titulo: string; depois_de?: number[] }[], extra: Record<string, unknown> = {}) =>
  `<plano>${JSON.stringify({ titulo: "Planilha de vendas", resumo: "Crio a planilha.", quando: "", etapas, ...extra })}</plano>`;

const eventosDe = (a: AmbienteDeTeste, id: string) => a.banco.eventos(id);
const idDoPedido = (e: EventoDaSessao | undefined) => (e?.tipo === "pedido" ? e.pedido : "");
const tipos = (evs: readonly EventoDaSessao[]) => evs.map((e) => e.tipo);
const ultimoPlano = (evs: readonly EventoDaSessao[]) => {
  const p = [...evs].reverse().find((e) => e.tipo === "plano");
  if (p?.tipo !== "plano") throw new Error("sem plano");
  return p.plano;
};

describe("D114: a conversa", () => {
  it("pergunta vira resposta; a conversa ganha um nome na hora, e depois o da IA", async () => {
    const ia = motorFalso("ollama", () => "<nome>Arquivo CSV</nome>\n\nUm CSV é um arquivo de texto com colunas separadas por vírgula.");
    const a = montar({ ollama: ia });
    const s = a.sessoes.criar();
    expect(a.sessoes.falar(s.id, { texto: "O que é um CSV?" })).toEqual({ recado: false });
    expect(a.banco.sessao(s.id)!.titulo).toBe("CSV");
    await ate(() => tipos(eventosDe(a, s.id)), (t) => t.includes("ia"));
    const ev = eventosDe(a, s.id);
    expect(ev[1]).toMatchObject({ tipo: "ia", provedor: "ollama", texto: "Um CSV é um arquivo de texto com colunas separadas por vírgula." });
    expect(a.banco.sessao(s.id)).toMatchObject({ titulo: "Arquivo CSV", nome_de: "ia" });
    // Na conversa a IA só lê: sem ferramentas que mudam nada, e o Codex em só leitura.
    expect(ia.pedidos[0]!.cautela).toEqual({ aprovacao: "untrusted", sandbox: "read-only" });
    expect(ia.pedidos[0]!.ferramentas.map((f) => f.id)).toEqual([]);
  });

  it("D118: o plano dá o nome e a pasta; o nome da pessoa vale mais, e mudar o nome não troca a pasta", async () => {
    const ia = motorFalso("codex", (e) => (e.pedido.includes("## A mensagem nova") ? plano([{ titulo: "Criar a planilha" }]) : "Pronto."));
    const a = montar({ codex: ia });
    const rodar = async (nome?: string) => {
      const s = a.sessoes.criar();
      if (nome) a.sessoes.mudar(s.id, { titulo: nome });
      a.sessoes.falar(s.id, { texto: "Quero que você crie uma planilha com as vendas fictícias do ano" });
      await ate(() => tipos(eventosDe(a, s.id)), (t) => t.includes("plano"));
      a.sessoes.comecar(s.id, ultimoPlano(eventosDe(a, s.id)).id);
      await ate(() => tipos(eventosDe(a, s.id)), (t) => t.includes("fim"));
      return s.id;
    };
    const [um, dois, meu] = [await rodar(), await rodar(), await rodar("Contas da loja")];
    expect([um, dois, meu].map((id) => a.banco.sessao(id)!.titulo)).toEqual(["Planilha de vendas", "Planilha de vendas", "Contas da loja"]);
    const pastas = [um, dois, meu].map((id) => a.sessoes.pastaDaConversa(id));
    expect(pastas).toEqual(["Planilha de vendas", "Planilha de vendas 2", "Contas da loja"].map((n) => join(a.saidas, n)));
    expect(pastas.every((p) => existsSync(p))).toBe(true);
    a.sessoes.mudar(um, { titulo: "Vendas 2026" });
    expect(a.sessoes.pastaDaConversa(um)).toBe(pastas[0]);
    // Outro plano na mesma conversa não muda o nome de quem já trabalhou.
    expect(ia.pedidos[0]!.instrucoes).toContain("comece a resposta com <nome>");
    a.sessoes.falar(dois, { texto: "Agora outra" });
    await ate(() => tipos(eventosDe(a, dois)).filter((t) => t === "plano").length, (n) => n === 2);
    expect(ia.pedidos.at(-1)!.instrucoes).not.toContain("<nome>");
    expect(a.banco.sessao(dois)!.titulo).toBe("Planilha de vendas");
  });

  it("D118: as conversas de antes ganham o nome curto e ficam na pasta delas", () => {
    const a = montar({});
    const pedido = "Crie uma planilha de vendas fictícia com dez mil linhas e monte um relatório com os totais";
    const antigo = `${pedido.slice(0, 61).trimEnd()}…`;
    const em = "2026-12-19T10:00:00.000Z";
    const guardar = (id: string, titulo: string, comPlano: boolean) => {
      a.banco.gravarSessao({ id, titulo, criada_em: em, atualizada_em: em, ativa: true, execucoes: 1 });
      a.banco.acrescentar(id, { tipo: "voce", texto: pedido }, `${id}-1`, em);
      if (comPlano) a.banco.acrescentar(id, { tipo: "plano", via: "codex", plano: { id: "p", titulo: "Criar a planilha e o relatório", resumo: "", estado: "aprovado", etapas: [] } }, `${id}-2`, em);
    };
    guardar("aaaaaa11", antigo, true);
    guardar("bbbbbb22", antigo, false);
    guardar("cccccc33", "O meu nome", true);
    const pasta = join(a.saidas, `${antigo} (aaaaaa)`);
    mkdirSync(pasta, { recursive: true });
    a.sessoes.retomarAoIniciar();
    expect(a.banco.sessao("aaaaaa11")).toMatchObject({ titulo: "Planilha e relatório", nome_de: "ia", pasta_do_hub: pasta, atualizada_em: em });
    expect(a.banco.sessao("bbbbbb22")!.titulo).toBe("Planilha de vendas fictícia");
    expect(a.banco.sessao("cccccc33")).toMatchObject({ titulo: "O meu nome", nome_de: "pessoa" });
    expect(a.sessoes.pastaDaConversa("aaaaaa11")).toBe(pasta);
    expect(a.sessoes.pastaDaConversa("bbbbbb22")).toBe(join(a.saidas, "Planilha de vendas fictícia"));
  });

  it("um pedido de trabalho vira plano proposto (e o novo troca o anterior)", async () => {
    let vez = 0;
    const ia = motorFalso("codex", () => (++vez === 1 ? plano([{ titulo: "Criar a planilha" }]) : plano([{ titulo: "Criar a planilha" }, { titulo: "Fazer o gráfico" }])));
    const a = montar({ codex: ia });
    const s = a.sessoes.criar();
    a.sessoes.falar(s.id, { texto: "Crie uma planilha de vendas fictícia" });
    await ate(() => tipos(eventosDe(a, s.id)), (t) => t.includes("plano"));
    a.sessoes.falar(s.id, { texto: "Mude o plano: inclua um gráfico" });
    await ate(() => tipos(eventosDe(a, s.id)).filter((t) => t === "plano").length, (n) => n === 2);
    const planos = eventosDe(a, s.id).flatMap((e) => (e.tipo === "plano" ? [e.plano] : []));
    expect(planos.map((p) => [p.estado, p.etapas.length])).toEqual([
      ["trocado", 1],
      ["proposto", 2],
    ]);
    // O pedido da conversa leva o que veio antes.
    expect(ia.pedidos[1]!.pedido).toContain("Crie uma planilha de vendas fictícia");
    expect(ia.pedidos[0]!.instrucoes).toContain("Nunca peça um arquivo que ela mandou criar");
  });

  it("sem IA conectada, a resposta diz o que fazer", async () => {
    const a = montar({});
    const s = a.sessoes.criar();
    a.sessoes.falar(s.id, { texto: "oi" });
    await ate(() => eventosDe(a, s.id).find((e) => e.tipo === "ia"), Boolean);
    expect(eventosDe(a, s.id)[1]).toMatchObject({ tipo: "ia", erro: expect.stringContaining("Conecte") });
  });

  it("a pasta escolhida tem que existir e não pode ser a pasta pessoal nem uma protegida", () => {
    const a = montar({ ollama: motorFalso("ollama", () => "") });
    const pasta = join(a.casa, "Projetos");
    mkdirSync(pasta);
    expect(a.sessoes.criar({ pasta }).pasta).toBe(pasta);
    expect(() => a.sessoes.criar({ pasta: join(a.casa, "nao-existe") })).toThrow(/não é uma pasta/);
    expect(() => a.sessoes.criar({ pasta: a.dados })).toThrow(/não pode/);
  });
});

/** Começa a conversa com um plano e devolve os ids. */
async function comPlano(a: AmbienteDeTeste, texto = "Crie uma planilha de vendas fictícia e um resumo", pasta?: string) {
  const s = a.sessoes.criar(pasta ? { pasta } : {});
  a.sessoes.falar(s.id, { texto });
  await ate(() => eventosDe(a, s.id).find((e) => e.tipo === "plano"), Boolean);
  return { sessao: s.id, plano: ultimoPlano(eventosDe(a, s.id)) };
}

describe("D114: a execução do plano", () => {
  it("as etapas independentes rodam juntas, divididas entre as IAs; a última recebe as entregas", async () => {
    const tresEtapas = plano([{ titulo: "Criar a planilha", depois_de: [] }, { titulo: "Pesquisar preços", depois_de: [] }, { titulo: "Escrever o resumo", depois_de: [1, 2] }]);
    const rodando = new Set<string>();
    let juntas = 0;
    let soltar!: () => void;
    const asDuas = new Promise<void>((r) => (soltar = r));
    const trabalho = (nome: string) => async (e: Parameters<Parameters<typeof motorFalso>[1]>[0]) => {
      if (e.pedido.includes("## A mensagem nova")) return tresEtapas;
      rodando.add(nome);
      juntas = Math.max(juntas, rodando.size);
      if (rodando.size >= 2) soltar();
      // Espera a outra etapa começar, sem depender da velocidade do computador (no Windows do CI, 60 ms
      // não bastavam). Se o hub rodasse uma depois da outra, a espera acabaria sozinha, e `juntas` seria 1.
      await Promise.race([asDuas, new Promise((r) => setTimeout(r, 3_000))]);
      rodando.delete(nome);
      const titulo = /## A sua etapa \(\d de 3\): (.+)/.exec(e.pedido)![1]!;
      if (titulo === "Criar a planilha") writeFileSync(join(e.cwd!, "vendas.csv"), "mes,valor\njan,10\n");
      return `Feito: ${titulo} (${nome})`;
    };
    const codex = motorFalso("codex", trabalho("codex"));
    const ollama = motorFalso("ollama", trabalho("ollama"));
    const a = montar({ codex, ollama }, { principal: "codex" });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    const x = execucoesDaSessao(eventosDe(a, sessao))[0]!;
    expect(x.etapas.map((e) => [e.id, e.estado, e.provedor])).toEqual([
      ["e1", "feita", "codex"],
      ["e2", "feita", "ollama"],
      ["e3", "feita", "codex"],
    ]);
    expect(juntas).toBe(2);
    // A etapa 3 recebeu o que as outras duas entregaram.
    const ultimo = codex.pedidos.at(-1)!.pedido;
    expect(ultimo).toContain("Feito: Criar a planilha (codex)");
    expect(ultimo).toContain("Feito: Pesquisar preços (ollama)");
    // A pasta da conversa fica nos resultados do hub, com o título.
    const pasta = codex.pedidos[1]!.cwd!;
    expect(pasta.startsWith(a.saidas)).toBe(true);
    expect(readFileSync(join(pasta, "vendas.csv"), "utf8")).toContain("jan");
    // A etapa que criou o arquivo mostra a mudança, com a cópia para o "Desfazer".
    expect(x.etapas[0]!.mudancas?.arquivos).toEqual([expect.objectContaining({ caminho: "vendas.csv", tipo: "criado" })]);
    // O Codex trabalha livre na pasta (o sandbox dele) e pede o que sai dela.
    expect(codex.pedidos[1]!.cautela).toEqual({ aprovacao: "on-request", sandbox: "workspace-write" });
  });

  it("o Desfazer volta a pasta como estava antes da etapa", async () => {
    const ia = motorFalso("codex", (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Mudar o texto" }]);
      writeFileSync(join(e.cwd!, "nota.md"), "depois");
      writeFileSync(join(e.cwd!, "nova.md"), "nova");
      return "Mudei.";
    });
    const a = montar({ codex: ia });
    const pasta = join(a.casa, "Trabalho");
    mkdirSync(pasta);
    writeFileSync(join(pasta, "nota.md"), "antes");
    const { sessao, plano: p } = await comPlano(a, "Mude a nota", pasta);
    a.sessoes.comecar(sessao, p.id);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim, Boolean);
    const copia = execucoesDaSessao(eventosDe(a, sessao))[0]!.etapas[0]!.mudancas!.copia;
    expect(await a.sessoes.desfazer(sessao, copia)).toEqual({ desfeitos: 2, mantidos: 0 });
    expect(readFileSync(join(pasta, "nota.md"), "utf8")).toBe("antes");
    expect(existsSync(join(pasta, "nova.md"))).toBe(false);
    await expect(a.sessoes.desfazer(sessao, copia)).rejects.toThrow(/já foi desfeito/);
  });

  it("D126: desfazer um arquivo só deixa o resto; depois, o Desfazer da etapa pula o que já voltou", async () => {
    const ia = motorFalso("codex", (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Mudar o texto" }]);
      writeFileSync(join(e.cwd!, "nota.md"), "depois");
      writeFileSync(join(e.cwd!, "nova.md"), "nova");
      writeFileSync(join(e.cwd!, "outra.md"), "outra");
      return "Mudei.";
    });
    const a = montar({ codex: ia });
    const pasta = join(a.casa, "Trabalho");
    mkdirSync(pasta);
    writeFileSync(join(pasta, "nota.md"), "antes");
    const { sessao, plano: p } = await comPlano(a, "Mude a nota", pasta);
    a.sessoes.comecar(sessao, p.id);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim, Boolean);
    const copia = execucoesDaSessao(eventosDe(a, sessao))[0]!.etapas[0]!.mudancas!.copia;

    // Recusar só a nota: ela volta, os arquivos novos ficam.
    expect(await a.sessoes.desfazer(sessao, copia, "nota.md")).toEqual({ desfeitos: 1, mantidos: 0 });
    expect(readFileSync(join(pasta, "nota.md"), "utf8")).toBe("antes");
    expect(readFileSync(join(pasta, "nova.md"), "utf8")).toBe("nova");
    expect(eventosDe(a, sessao).at(-1)).toMatchObject({ tipo: "desfeito", copia, arquivos: ["nota.md"], texto: "Desfez nota.md." });
    await expect(a.sessoes.desfazer(sessao, copia, "nota.md")).rejects.toThrow(/já foi desfeito/);
    await expect(a.sessoes.desfazer(sessao, copia, "../fora.md")).rejects.toThrow(/não está entre as mudanças/);
    // Mudou depois da etapa: fica, e a pessoa sabe por quê.
    writeFileSync(join(pasta, "outra.md"), "mexi eu");
    await expect(a.sessoes.desfazer(sessao, copia, "outra.md")).rejects.toThrow(/outra\.md ficou como está: mudou depois da parte/);

    // O Desfazer da etapa inteira não conta a nota de novo, e o que mudou depois fica.
    expect(await a.sessoes.desfazer(sessao, copia)).toEqual({ desfeitos: 1, mantidos: 1 });
    expect(existsSync(join(pasta, "nova.md"))).toBe(false);
    expect(readFileSync(join(pasta, "outra.md"), "utf8")).toBe("mexi eu");
    await expect(a.sessoes.desfazer(sessao, copia)).rejects.toThrow(/já foi desfeito/);
  });

  it("etapas ao mesmo tempo na mesma pasta: cada uma mostra e desfaz só o que ela escreveu", async () => {
    const duas = plano([{ titulo: "Criar a planilha", depois_de: [] }, { titulo: "Escrever as regras", depois_de: [] }]);
    let escritas = 0;
    const ia = motorFalso("ollama", async (e) => {
      if (e.pedido.includes("## A mensagem nova")) return duas;
      const primeira = e.pedido.includes("## A sua etapa (1 de 2)");
      await e.executar("salvar_arquivo", primeira ? { caminho: "vendas.csv", conteudo: "mes,valor" } : { caminho: "regras.md", conteudo: "# Regras" });
      escritas++;
      // As duas esperam a outra escrever: cada foto de depois pega os dois arquivos.
      await ate(() => escritas, (n) => n === 2);
      return "Feito.";
    });
    const a = montar({ ollama: ia });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    const [e1, e2] = execucoesDaSessao(eventosDe(a, sessao))[0]!.etapas;
    expect(e1!.mudancas).toMatchObject({ total: 1, arquivos: [expect.objectContaining({ caminho: "vendas.csv" })], sem: ["regras.md"] });
    expect(e2!.mudancas).toMatchObject({ total: 1, arquivos: [expect.objectContaining({ caminho: "regras.md" })], sem: ["vendas.csv"] });
    // Desfazer a etapa 1 não leva o arquivo da etapa 2.
    expect(await a.sessoes.desfazer(sessao, e1!.mudancas!.copia)).toEqual({ desfeitos: 1, mantidos: 0 });
    expect(existsSync(join(a.sessoes.pastaDaConversa(sessao), "vendas.csv"))).toBe(false);
    expect(readFileSync(join(a.sessoes.pastaDaConversa(sessao), "regras.md"), "utf8")).toBe("# Regras");
  });

  it("dentro da pasta, sem perguntar; fora dela, a pessoa confirma", async () => {
    const fora = pastaTemporaria();
    let resultadoFora = "";
    const ia = motorFalso("ollama", async (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Salvar" }]);
      await e.executar("salvar_arquivo", { caminho: "relatorio.md", conteudo: "# Relatório" });
      resultadoFora = await e.executar("salvar_arquivo", { caminho: join(fora, "copia.md"), conteudo: "# Cópia" }).catch((erro: Error) => erro.message);
      return "Salvei.";
    });
    const a = montar({ ollama: ia });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    const pedido = await ate(() => eventosDe(a, sessao).find((e) => e.tipo === "pedido"), Boolean);
    expect(pedido).toMatchObject({ verbo: "salvar em", motivo: expect.stringContaining("fora da pasta") });
    expect(Object.values(a.sessoes.estado()[sessao]!.trabalhos)[0]!.fase).toBe("permissao");
    a.sessoes.responder(idDoPedido(pedido), true);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim, Boolean);
    expect(resultadoFora).toContain("Salvo");
    expect(readFileSync(join(fora, "copia.md"), "utf8")).toBe("# Cópia");
    // Só um pedido (o de fora); o de dentro passou direto, e as duas ações ficaram registradas.
    const evs = eventosDe(a, sessao);
    expect(evs.filter((e) => e.tipo === "pedido")).toHaveLength(1);
    expect(evs.filter((e) => e.tipo === "acao").map((e) => e.tipo === "acao" && e.equivalente)).toEqual(["salvar_arquivo", "salvar_arquivo"]);
  });

  it("negar não trava: a IA recebe o motivo e segue", async () => {
    let resposta = "";
    const ia = motorFalso("ollama", async (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Salvar fora" }]);
      resposta = await e.executar("salvar_arquivo", { caminho: join(pastaTemporaria(), "x.md"), conteudo: "x" }).catch((erro: Error) => erro.message);
      return "Não deu para salvar fora; deixei o texto aqui.";
    });
    const a = montar({ ollama: ia });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    const pedido = await ate(() => eventosDe(a, sessao).find((e) => e.tipo === "pedido"), Boolean);
    a.sessoes.responder(idDoPedido(pedido), false);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    expect(resposta).toContain("não permitiu");
  });

  it("as ferramentas próprias do Claude Code: livres na pasta; fora e os comandos de risco perguntam", async () => {
    const decisoes: string[] = [];
    const ia = motorFalso("claude_code", async (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Editar" }]);
      const d = e.decidirPropria!;
      decisoes.push(JSON.stringify(await d({ ferramenta: "Write", entrada: { file_path: join(e.cwd!, "a.md"), content: "x" } })));
      decisoes.push(JSON.stringify(await d({ ferramenta: "TodoWrite", entrada: { todos: [] } })));
      decisoes.push(JSON.stringify(await d({ ferramenta: "Write", entrada: { file_path: join(e.cwd!, ".env"), content: "x" } })));
      return "ok";
    });
    const a = montar({ claude_code: ia });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    const pedido = await ate(() => eventosDe(a, sessao).find((e) => e.tipo === "pedido"), Boolean);
    expect(pedido).toMatchObject({ motivo: expect.stringContaining(".env") });
    a.sessoes.responder(idDoPedido(pedido), false);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim, Boolean);
    expect(decisoes.map((d) => JSON.parse(d).ok)).toEqual([true, true, false]);
    // As próprias ferramentas do Claude Code vão ligadas, sem o hub cortar nenhuma.
    expect(ia.pedidos[1]!.proprias?.ferramentas).toEqual(expect.arrayContaining(["Read", "Write", "Edit", "Bash"]));
  });
});

describe("D114: quando algo dá errado", () => {
  it("a etapa que falha espera a pessoa; 'Tentar de novo' em outra IA termina", async () => {
    const codex = motorFalso("codex", (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Criar" }]);
      throw new ErroMotor("chave", "A conta do Codex saiu.");
    });
    const ollama = motorFalso("ollama", () => "Criei no Ollama.");
    const a = montar({ codex, ollama }, { principal: "codex" });
    const { sessao, plano: p } = await comPlano(a);
    // A pessoa escolheu o Codex para a etapa: nenhuma outra assume sozinha (D131).
    a.sessoes.ajustar(sessao, p.id, "e1", "codex", "");
    a.sessoes.comecar(sessao, p.id);
    await ate(() => eventosDe(a, sessao).find((e) => e.tipo === "falha"), Boolean);
    expect(execucaoAberta(eventosDe(a, sessao))?.etapas[0]!.estado).toBe("falhou");
    a.sessoes.tentarDeNovo(sessao, "e1", { provedor: "ollama", modelo: "" });
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    expect(execucoesDaSessao(eventosDe(a, sessao))[0]!.etapas[0]).toMatchObject({ provedor: "ollama", entrega: "Criei no Ollama." });
  });

  it("um erro passageiro tenta de novo sozinho", async () => {
    let vezes = 0;
    const ia = motorFalso("ollama", (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Criar" }]);
      if (++vezes === 1) throw new ErroMotor("resposta", "A IA não respondeu.");
      return "Feito.";
    });
    const a = montar({ ollama: ia });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    expect(vezes).toBe(2);
  });

  it("um recado durante a etapa recomeça a mesma IA continuando a conversa dela", async () => {
    const ia = motorFalso("codex", async (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Escrever" }]);
      e.aoEvento?.({ tipo: "sessao", id: "thread-1", retomada: !!e.retomar });
      if (!e.retomar) return ateParar(e.sinal);
      return "Escrevi em reais.";
    });
    const a = montar({ codex: ia });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    await ate(() => ia.pedidos.length, (n) => n === 2);
    expect(a.sessoes.falar(sessao, { texto: "use reais, não dólares" })).toEqual({ recado: true });
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    const retomada = ia.pedidos[2]!;
    expect(retomada.retomar).toBe("thread-1");
    expect(retomada.pedido).toContain("use reais, não dólares");
    expect(eventosDe(a, sessao).filter((e) => e.tipo === "etapa").map((e) => e.tipo === "etapa" && !!e.retomada)).toEqual([false, true]);
  });

  it("parar fecha a execução como parada", async () => {
    const ia = motorFalso("ollama", (e) => (e.pedido.includes("## A mensagem nova") ? plano([{ titulo: "Demorar" }]) : ateParar(e.sinal)));
    const a = montar({ ollama: ia });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    await ate(() => ia.pedidos.length, (n) => n === 2);
    a.sessoes.parar(sessao);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "parada");
    expect(execucoesDaSessao(eventosDe(a, sessao))[0]!.etapas[0]!.estado).toBe("parada");
    expect(eventosDe(a, sessao).some((e) => e.tipo === "falha")).toBe(false);
  });
});

describe("D131: a ordem das IAs", () => {
  it("no Automático, se a IA da etapa falha, a seguinte da ordem assume (com uma nota); se todas falham, espera a pessoa", async () => {
    const codex = motorFalso("codex", (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Criar" }]);
      throw new ErroMotor("cota", "O limite do plano acabou por agora.");
    });
    const ollama = motorFalso("ollama", () => ({ texto: "Criei no Ollama.", modelo: "qwen3:8b" }));
    const a = montar({ ollama, codex }, { principal: "codex" });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    expect(execucoesDaSessao(eventosDe(a, sessao))[0]!.etapas[0]).toMatchObject({ provedor: "ollama", entrega: "Criei no Ollama." });
    const nota = eventosDe(a, sessao).find((e) => e.tipo === "nota" && e.etapa === "e1");
    expect(nota).toMatchObject({ texto: expect.stringMatching(/^Codex falhou: o limite do plano acabou por agora\. Ollama assumiu a etapa, por ser a seguinte na ordem definida em IAs\.$/) });
    expect(eventosDe(a, sessao).some((e) => e.tipo === "falha")).toBe(false);

    // Todas falham: cada uma tenta uma vez, e a etapa espera a pessoa.
    const ruim = motorFalso("ollama", () => {
      throw new ErroMotor("rede", "Sem conexão com o Ollama.");
    });
    const b = montar({ codex, ollama: ruim }, { principal: "codex" });
    const outro = await comPlano(b);
    b.sessoes.comecar(outro.sessao, outro.plano.id);
    await ate(() => eventosDe(b, outro.sessao).find((e) => e.tipo === "falha"), Boolean);
    expect(ruim.pedidos.length).toBe(1);
    expect(execucaoAberta(eventosDe(b, outro.sessao))?.etapas[0]).toMatchObject({ estado: "falhou", provedor: "ollama" });
  });

  it("depois de um 'não' da pessoa, a falha é a resposta dela: nenhuma outra IA assume", async () => {
    const ollama = motorFalso("ollama", async (e) => {
      if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Salvar fora" }]);
      await e.executar("salvar_arquivo", { caminho: join(pastaTemporaria(), "x.md"), conteudo: "x" }).catch(() => undefined);
      throw new ErroMotor("config", "Não deu para continuar sem a permissão.");
    });
    const codex = motorFalso("codex", () => "Salvei.");
    const a = montar({ ollama, codex }, { principal: "ollama" });
    const { sessao, plano: p } = await comPlano(a);
    a.sessoes.comecar(sessao, p.id);
    const pedido = await ate(() => eventosDe(a, sessao).find((e) => e.tipo === "pedido"), Boolean);
    a.sessoes.responder(idDoPedido(pedido), false);
    await ate(() => eventosDe(a, sessao).find((e) => e.tipo === "falha"), Boolean);
    expect(codex.pedidos.length).toBe(0);
  });

  it("na conversa, sem IA escolhida no seletor, a seguinte responde quando a principal falha; o hub lembra o modelo de verdade", async () => {
    const codex = motorFalso("codex", () => {
      throw new ErroMotor("chave", "A conta do Codex saiu.");
    });
    const ollama = motorFalso("ollama", () => ({ texto: "Um CSV separa as colunas por vírgula.", modelo: "qwen3:8b" }));
    const a = montar({ codex, ollama }, { principal: "codex" });
    const s = a.sessoes.criar();
    a.sessoes.falar(s.id, { texto: "O que é um CSV?" });
    await ate(() => tipos(eventosDe(a, s.id)), (t) => t.includes("ia"));
    const ev = eventosDe(a, s.id);
    expect(tipos(ev)).toEqual(["voce", "nota", "ia"]);
    expect(ev[1]).toMatchObject({ texto: expect.stringMatching(/^Codex falhou: a conta do Codex saiu\. Ollama assumiu a resposta/) });
    expect(ev[2]).toMatchObject({ provedor: "ollama", texto: "Um CSV separa as colunas por vírgula." });
    // A mensagem vai uma vez só para a IA que assumiu (a nota não entra no histórico).
    expect(ollama.pedidos[0]!.pedido.match(/O que é um CSV\?/g)?.length).toBe(1);

    // Com uma IA escolhida no seletor, ela responde (ou falha) sozinha.
    const t = a.sessoes.criar();
    a.sessoes.mudar(t.id, { ia: { provedor: "codex", modelo: "" } });
    a.sessoes.falar(t.id, { texto: "E um TSV?" });
    await ate(() => tipos(eventosDe(a, t.id)), (x) => x.includes("ia"));
    expect(eventosDe(a, t.id).find((e) => e.tipo === "ia")).toMatchObject({ provedor: "codex", erro: expect.stringMatching(/Codex saiu/) });
    expect(ollama.pedidos.length).toBe(1);
  });
});

describe("D132: uma IA que saiu do hub", () => {
  it("um plano guardado com o Groq na etapa roda no Automático; a conversa com o Groq no seletor vai para a principal", async () => {
    const codex = motorFalso("codex", (e) => (e.pedido.includes("## A mensagem nova") && e.pedido.includes("planilha") ? plano([{ titulo: "Criar" }]) : "Criei."));
    const a = montar({ codex }, { principal: "codex" });
    const { sessao, plano: p } = await comPlano(a);
    const evento = eventosDe(a, sessao).find((e) => e.tipo === "plano")!;
    if (evento.tipo !== "plano") throw new Error("sem plano");
    a.banco.trocarEvento(evento.id, { tipo: "plano", via: evento.via, plano: { ...evento.plano, etapas: evento.plano.etapas.map((e) => ({ ...e, ia: "groq" as never, modelo: "llama" })) } });
    a.sessoes.comecar(sessao, p.id);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    expect(execucoesDaSessao(eventosDe(a, sessao))[0]!.etapas[0]).toMatchObject({ provedor: "codex", entrega: "Criei." });

    const s = a.sessoes.criar();
    a.sessoes.mudar(s.id, { ia: { provedor: "groq" as never, modelo: "" } });
    a.sessoes.falar(s.id, { texto: "oi" });
    await ate(() => tipos(eventosDe(a, s.id)), (t) => t.includes("ia"));
    expect(eventosDe(a, s.id).find((e) => e.tipo === "ia")).toMatchObject({ provedor: "codex" });
  });
});

describe("D114: agendar", () => {
  it("o horário roda o plano guardado, com o aviso de que começou sozinha", async () => {
    let agora = new Date(2026, 11, 14, 7, 0); // segunda, 7h
    const ia = motorFalso("ollama", (e) => (e.pedido.includes("## A mensagem nova") ? plano([{ titulo: "Relatório" }], { quando: "toda segunda às 8h" }) : "Relatório pronto."));
    const a = montar({ ollama: ia }, { agora: () => agora });
    const { sessao, plano: p } = await comPlano(a, "Toda segunda às 8h, faça o relatório");
    expect(p.agendamento).toEqual({ tipo: "semanal", dias: ["seg"], hora: "08:00" });
    a.sessoes.agendar(sessao, p.id);
    expect(a.sessoes.conferirAgendas(new Date(2026, 11, 14, 7, 30))).toEqual([]);
    agora = new Date(2026, 11, 14, 8, 1);
    expect(a.sessoes.conferirAgendas(agora)).toHaveLength(1);
    await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim?.estado, (e) => e === "feita");
    expect(execucoesDaSessao(eventosDe(a, sessao))[0]!.motivo).toBe("agenda");
    expect(ia.pedidos.at(-1)!.pedido).toContain("começou sozinha, pelo horário");
    // O mesmo horário não roda duas vezes.
    expect(a.sessoes.conferirAgendas(new Date(2026, 11, 14, 8, 5))).toEqual([]);
  });

  it("sem horário no plano, agendar pede quando", async () => {
    const ia = motorFalso("ollama", () => plano([{ titulo: "Fazer" }]));
    const a = montar({ ollama: ia });
    const { sessao, plano: p } = await comPlano(a);
    expect(() => a.sessoes.agendar(sessao, p.id)).toThrow(/Diga quando/);
    expect(a.sessoes.agendar(sessao, p.id, { tipo: "uma_vez", data: "2026-12-20", hora: "10:00" }).agendamento?.tipo).toBe("uma_vez");
  });
});

describe("D114: enviar para fora pede a confirmação", () => {
  for (const permitir of [true, false]) {
    it(permitir ? "o e-mail sai só depois do 'Permitir', com a mensagem no cartão" : "negado: nada sai, e a IA sabe", async () => {
      const enviados: Record<string, unknown>[] = [];
      const criarTransporte = () => ({ verify: async () => true, sendMail: async (m: Record<string, unknown>) => (enviados.push(m), { messageId: "x" }) });
      let resultado = "";
      const ia = motorFalso("ollama", async (e) => {
        if (e.pedido.includes("## A mensagem nova")) return plano([{ titulo: "Enviar o resumo" }]);
        expect(e.ferramentas.map((f) => f.id)).toContain("enviar_email");
        resultado = await e.executar("enviar_email", { para: "marcia@papelaria.com", assunto: "Resumo do dia", corpo: "3 e-mails urgentes." }).catch((erro: Error) => erro.message);
        return resultado;
      });
      const a = montar(
        { ollama: ia },
        {
          caixa: {
            integracoes: {
              contaEmail: () => ({ conta: { host: "smtp.exemplo.com", porta: 465, seguro: true, usuario: "eu@exemplo.com" }, senha: "senha-de-app" }),
              tokenGithub: () => undefined,
              criarTransporte: criarTransporte as never,
            },
          },
        },
      );
      const { sessao, plano: p } = await comPlano(a, "Mande o resumo do dia para marcia@papelaria.com");
      a.sessoes.comecar(sessao, p.id);
      const pedido = await ate(() => eventosDe(a, sessao).find((e) => e.tipo === "pedido"), Boolean);
      expect(pedido).toMatchObject({ caminho: "marcia@papelaria.com", detalhe: expect.stringContaining("Resumo do dia") });
      expect(enviados).toHaveLength(0);
      a.sessoes.responder(idDoPedido(pedido), permitir);
      await ate(() => execucoesDaSessao(eventosDe(a, sessao))[0]?.fim, Boolean);
      if (permitir) {
        expect(enviados).toEqual([expect.objectContaining({ to: "marcia@papelaria.com", subject: "Resumo do dia" })]);
        expect(resultado).toContain("enviado");
      } else {
        expect(enviados).toHaveLength(0);
        expect(resultado).toMatch(/não/);
      }
    });
  }
});
