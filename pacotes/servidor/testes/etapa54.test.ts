/**
 * Etapa 54 (D129): uma etapa chama um fluxo do n8n cadastrado em Ferramentas. A chave fica no
 * cofre, cada chamada pergunta (a não ser que o fluxo seja confiável) e a resposta volta para a IA.
 * Nenhum n8n de verdade: o fetch é de mentira.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type EventoDaSessao, execucoesDaSessao } from "@hubagentes/nucleo";
import { afterEach, describe, expect, it } from "vitest";
import { criarCofre } from "../src/cofre";
import { criarFluxos, idDoFluxo, LIMITES_DOS_FLUXOS } from "../src/fluxos";
import { iniciarServidor, type ServidorHub } from "../src/http";
import { type AmbienteDeTeste, ambienteDeTeste, ate, motorFalso, pastaTemporaria } from "./apoio";

const ambientes: AmbienteDeTeste[] = [];
const hubs: ServidorHub[] = [];
afterEach(async () => {
  for (const a of ambientes.splice(0)) a.banco.fechar();
  for (const h of hubs.splice(0)) await h.fechar();
});

type Chamada = { url: string; init: RequestInit };

/** Um n8n de mentira: anota cada chamada e responde o que o teste mandar. */
function n8nFalso(resposta: () => Response | Promise<Response> = () => new Response('{"numero":42}')) {
  const chamadas: Chamada[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init: init ?? {} });
    return resposta();
  }) as typeof fetch;
  return { chamadas, buscar };
}

function montarFluxos(resposta?: () => Response | Promise<Response>) {
  const dados = pastaTemporaria();
  const cofre = criarCofre(join(dados, "cofre"), "arquivo");
  const n8n = n8nFalso(resposta);
  return { dados, cofre, ...n8n, fluxos: criarFluxos({ dados, cofre, buscar: n8n.buscar }) };
}

const URL_DO_FLUXO = "http://localhost:5678/webhook/pedido";

describe("Etapa 54: os fluxos em Ferramentas", () => {
  it("o nome vira o id da ferramenta; só http(s) e sem usuário e senha no endereço", () => {
    expect(idDoFluxo("Registrar pedido!")).toBe("registrar_pedido");
    expect(idDoFluxo("  Ação única  ")).toBe("acao_unica");
    const { fluxos } = montarFluxos();
    expect(() => fluxos.adicionar({ nome: "!!!", url: URL_DO_FLUXO })).toThrow(/Dê um nome/);
    expect(() => fluxos.adicionar({ nome: "X", url: "não é endereço" })).toThrow(/não é um endereço válido/);
    expect(() => fluxos.adicionar({ nome: "X", url: "ftp://n8n.local/webhook/x" })).toThrow(/http:\/\/ ou https:\/\//);
    expect(() => fluxos.adicionar({ nome: "X", url: "https://eu:senha@n8n.local/webhook/x" })).toThrow(/campo Chave/);
    expect(fluxos.lista()).toEqual([]);
  });

  it("a chave fica no cofre, nunca no config.json; editar sem chave mantém a de antes; tirar o fluxo apaga a chave", () => {
    const { dados, cofre, fluxos } = montarFluxos();
    fluxos.adicionar({ nome: "Registrar pedido", url: URL_DO_FLUXO, descricao: "registra o pedido", chave: "segredo-do-fluxo" });
    expect(readFileSync(join(dados, "config.json"), "utf8")).not.toContain("segredo-do-fluxo");
    expect(cofre.chave("fluxo:registrar_pedido")).toBe("segredo-do-fluxo");
    expect(fluxos.lista()).toEqual([{ id: "registrar_pedido", nome: "Registrar pedido", url: URL_DO_FLUXO, descricao: "registra o pedido", confiavel: false, com_chave: true }]);
    // Os fluxos não contam como IAs conectadas.
    expect(cofre.conexoes()).toEqual([]);

    // O mesmo nome troca o que existe; sem chave, a de antes fica.
    fluxos.adicionar({ nome: "Registrar pedido", url: URL_DO_FLUXO, descricao: "registra o pedido na planilha", confiavel: true });
    expect(fluxos.lista()).toMatchObject([{ descricao: "registra o pedido na planilha", confiavel: true, com_chave: true }]);
    // Chave vazia: tira.
    fluxos.adicionar({ nome: "Registrar pedido", url: URL_DO_FLUXO, chave: "" });
    expect(fluxos.lista()).toMatchObject([{ com_chave: false, confiavel: false }]);

    fluxos.adicionar({ nome: "Registrar pedido", url: URL_DO_FLUXO, chave: "outra" });
    fluxos.remover("registrar_pedido");
    expect(fluxos.lista()).toEqual([]);
    expect(cofre.chave("fluxo:registrar_pedido")).toBeUndefined();
  });

  it(`no máximo ${LIMITES_DOS_FLUXOS.fluxos} fluxos (trocar um que existe ainda vale)`, () => {
    const { fluxos } = montarFluxos();
    for (let i = 0; i < LIMITES_DOS_FLUXOS.fluxos; i++) fluxos.adicionar({ nome: `Fluxo ${i}`, url: URL_DO_FLUXO });
    expect(() => fluxos.adicionar({ nome: "Mais um", url: URL_DO_FLUXO })).toThrow(/No máximo 20/);
    expect(fluxos.adicionar({ nome: "Fluxo 3", url: `${URL_DO_FLUXO}-novo` }).url).toBe(`${URL_DO_FLUXO}-novo`);
  });

  it("cada fluxo vira uma ferramenta que diz o que faz; a chamada é um POST com JSON e a chave no cabeçalho", async () => {
    const { fluxos, chamadas } = montarFluxos();
    fluxos.adicionar({ nome: "Registrar pedido", url: URL_DO_FLUXO, descricao: "registra o pedido na planilha", chave: "segredo-do-fluxo" });
    const [f] = fluxos.ferramentas();
    expect(f).toMatchObject({ id: "fluxo__registrar_pedido", acesso: "externo" });
    expect(f!.descricao).toContain("registra o pedido na planilha");
    expect(f!.descricao).toContain("A pessoa confirma cada chamada");

    expect(await fluxos.chamar("fluxo__registrar_pedido", { texto: "pedido 42", dados: { cliente: "Loja A", total: 120 } })).toBe('{"numero":42}');
    expect(chamadas).toHaveLength(1);
    const { url, init } = chamadas[0]!;
    expect(url).toBe(URL_DO_FLUXO);
    expect(init).toMatchObject({ method: "POST", redirect: "error", headers: { "Content-Type": "application/json", Authorization: "Bearer segredo-do-fluxo" } });
    expect(JSON.parse(String(init.body))).toEqual({ texto: "pedido 42", dados: { cliente: "Loja A", total: 120 } });

    // Sem chave, sem o cabeçalho.
    fluxos.adicionar({ nome: "Registrar pedido", url: URL_DO_FLUXO, chave: "" });
    await fluxos.chamar("fluxo__registrar_pedido", {});
    expect(chamadas[1]!.init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(String(chamadas[1]!.init.body))).toEqual({});
  });

  it("os erros dizem o que conferir", async () => {
    let resposta = () => new Response("", { status: 200 });
    const { fluxos } = montarFluxos(() => resposta());
    fluxos.adicionar({ nome: "Registrar pedido", url: URL_DO_FLUXO });
    expect(await fluxos.chamar("fluxo__registrar_pedido", {})).toBe("O fluxo terminou sem resposta.");

    resposta = () => new Response("Authorization data is wrong!", { status: 403 });
    await expect(fluxos.chamar("fluxo__registrar_pedido", {})).rejects.toThrow(/respondeu 403 \(confira a chave\): Authorization data is wrong!/);
    resposta = () => new Response("not registered", { status: 404 });
    await expect(fluxos.chamar("fluxo__registrar_pedido", {})).rejects.toThrow(/endereço de teste só vale com o fluxo aberto/);
    resposta = () => {
      throw new TypeError("fetch failed");
    };
    await expect(fluxos.chamar("fluxo__registrar_pedido", {})).rejects.toThrow(/o n8n está ligado/);

    await expect(fluxos.chamar("fluxo__registrar_pedido", { dados: "não é objeto" })).rejects.toThrow(/não está no formato/);
    await expect(fluxos.chamar("fluxo__outro", {})).rejects.toThrow(/não está mais em Ferramentas/);
  });
});

describe("Etapa 54: a etapa chama o fluxo", () => {
  const PLANO = '<plano>{"titulo":"Pedido","resumo":"Registro o pedido.","quando":"","etapas":[{"titulo":"Registrar o pedido"}]}</plano>';

  async function montar(confiavel: boolean) {
    const { fluxos, chamadas } = montarFluxos();
    fluxos.adicionar({ nome: "Registrar pedido", url: URL_DO_FLUXO, descricao: "registra o pedido", confiavel, chave: "segredo-do-fluxo" });
    const respostas: string[] = [];
    const ia = motorFalso("ollama", async (e) => {
      if (e.pedido.includes("## A mensagem nova")) return PLANO;
      try {
        const r = await e.executar("fluxo__registrar_pedido", { texto: "pedido 42" });
        respostas.push(r);
        return `Registrado: ${r}`;
      } catch (erro) {
        respostas.push(`erro: ${erro instanceof Error ? erro.message : String(erro)}`);
        return "Segui sem o fluxo.";
      }
    });
    const a = ambienteDeTeste({ ollama: ia }, { fluxos });
    ambientes.push(a);
    const s = a.sessoes.criar({});
    a.sessoes.falar(s.id, { texto: "Registre o pedido 42" });
    const ev = await ate(() => a.banco.eventos(s.id).find((e) => e.tipo === "plano"), Boolean);
    a.sessoes.comecar(s.id, (ev as EventoDaSessao & { tipo: "plano" }).plano.id);
    const fim = () => ate(() => execucoesDaSessao(a.banco.eventos(s.id))[0]?.fim, Boolean);
    const acoes = () => a.banco.eventos(s.id).filter((e): e is EventoDaSessao & { tipo: "acao" } => e.tipo === "acao");
    return { a, sessao: s.id, ia, chamadas, respostas, fim, acoes };
  }

  it("um fluxo que não é confiável pergunta antes, mostrando o que vai; recusar chega à IA e nada é chamado", async () => {
    const { a, sessao, ia, chamadas, respostas, fim, acoes } = await montar(false);
    const pedido = await ate(() => a.banco.eventos(sessao).find((e) => e.tipo === "pedido"), Boolean);
    expect(pedido).toMatchObject({ caminho: "fluxo do n8n Registrar pedido", verbo: "mandar para o", sai: true, detalhe: expect.stringContaining("pedido 42") });
    // A etapa recebeu o fluxo entre as ferramentas.
    expect(ia.pedidos.at(-1)!.ferramentas.map((f) => f.id)).toContain("fluxo__registrar_pedido");
    a.sessoes.responder(pedido!.tipo === "pedido" ? pedido!.pedido : "", false);
    await fim();
    expect(chamadas).toEqual([]);
    expect(respostas).toEqual(["erro: A pessoa não permitiu chamar esse fluxo. Siga sem ele."]);
    expect(acoes()).toContainEqual(expect.objectContaining({ equivalente: "fluxo__registrar_pedido", ok: false }));
  });

  it("um fluxo confiável vai sem perguntar e a resposta dele volta para a IA", async () => {
    const { a, sessao, chamadas, respostas, fim, acoes } = await montar(true);
    await fim();
    expect(a.banco.eventos(sessao).some((e) => e.tipo === "pedido")).toBe(false);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]!.init.headers).toMatchObject({ Authorization: "Bearer segredo-do-fluxo" });
    expect(respostas).toEqual(['{"numero":42}']);
    expect(acoes()).toContainEqual(expect.objectContaining({ resumo: "Chamou o fluxo Registrar pedido", ok: true }));
  });
});

describe("Etapa 54: /api/fluxos", () => {
  it("lista sem a chave, adiciona, troca e tira; um endereço ruim volta 400", async () => {
    const casa = pastaTemporaria();
    const hub = await iniciarServidor({ dados: join(casa, ".hubagentes"), porta: 0, agendar: false, pastaSaidas: join(casa, "Documentos", "hubagentes") });
    hubs.push(hub);
    const post = async (caminho: string, corpo: unknown) => {
      const r = await fetch(`${hub.url}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
    };
    expect(await (await fetch(`${hub.url}/api/fluxos`)).json()).toEqual({ fluxos: [] });

    const ruim = await post("/api/fluxos/adicionar", { nome: "Pedido", url: "ftp://x" });
    expect(ruim.status).toBe(400);
    expect(ruim.corpo.erro).toMatch(/http:\/\//);

    const bom = await post("/api/fluxos/adicionar", { nome: "Pedido", url: URL_DO_FLUXO, descricao: "registra", confiavel: true, chave: "segredo-do-fluxo" });
    expect(bom.status).toBe(200);
    expect(bom.corpo).toEqual({ fluxos: [{ id: "pedido", nome: "Pedido", url: URL_DO_FLUXO, descricao: "registra", confiavel: true, com_chave: true }] });
    const lista = await (await fetch(`${hub.url}/api/fluxos`)).text();
    expect(lista).not.toContain("segredo-do-fluxo");

    // Editar sem mandar a chave mantém a que estava.
    const editado = await post("/api/fluxos/adicionar", { nome: "Pedido", url: URL_DO_FLUXO, descricao: "registra", confiavel: false });
    expect(editado.corpo.fluxos).toMatchObject([{ confiavel: false, com_chave: true }]);

    expect((await post("/api/fluxos/remover", { id: "pedido" })).corpo).toEqual({ fluxos: [] });
    expect((await post("/api/fluxos/outra", {})).status).toBe(404);
  });
});
