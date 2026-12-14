/** Etapa 36 na tela: o que o pedido precisa vira o botão certo, dentro do plano. */
import { conferirNecessidades, roteiroSimples } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { agruparPendencias, conexoesDaResposta, rotuloDoConectar } from "../src/componentes/NecessidadesDoPlano";

/** Como o /api/conexoes responde num hub sem nada conectado, com um servidor MCP que pede login. */
const RESPOSTA = {
  conexoes: [
    { id: "google", conectada: false },
    { id: "email", conectada: false },
    { id: "busca", conectada: true },
    { id: "github", conectada: false },
    { id: "mcp:notion", conectada: false },
    { id: "pastas", conectada: true },
  ],
  ferramentas: [
    { id: "consultar_dados", nome: "Consultar dados", origem: "hub" },
    { id: "mcp__agenda__listar", nome: "listar", origem: "agenda" },
  ],
};

describe("Etapa 36: o botão certo, sem sair do plano", () => {
  it("lê o /api/conexoes: e-mail, Google, os servidores MCP e as ferramentas que não são do hub", () => {
    expect(conexoesDaResposta(RESPOSTA, false)).toEqual({
      email: false,
      google: false,
      mcp: { notion: false },
      outras: ["mcp__agenda__listar", "listar", "agenda"],
      pdf: false,
    });
    expect(conexoesDaResposta({}).pdf).toBeUndefined();
  });

  it("um pedido que usa contas não conectadas: um botão por conexão, com o nome dela", () => {
    const pedido = "Leia os e-mails da caixa de entrada e a minha agenda, salve o resumo no Notion e envie por e-mail para ana@empresa.com.";
    const lista = conferirNecessidades(roteiroSimples(pedido), pedido, { ...conexoesDaResposta(RESPOSTA), ias: [] });
    const { conectar, faltam } = agruparPendencias(lista);
    // O Google cobre o Gmail e a Agenda num botão só.
    expect(conectar.map((c) => [rotuloDoConectar(c.alvo), c.itens.map((n) => n.id)])).toEqual([
      ["Conectar o e-mail", ["enviar_email"]],
      ["Conectar o Google", ["ler_email", "agenda"]],
      ["Conectar o Notion", ["notion"]],
    ]);
    expect(faltam).toEqual([]);
    expect(rotuloDoConectar("mcp:whatsapp-negocios")).toBe("Entrar no whatsapp-negocios");
  });

  it("conectado, a linha passa para o 'Pronto'", () => {
    const pedido = "Salve o resumo no Notion.";
    const ligado = { ...RESPOSTA, conexoes: RESPOSTA.conexoes.map((c) => (c.id === "mcp:notion" ? { ...c, conectada: true } : c)) };
    const { conectar, prontas } = agruparPendencias(conferirNecessidades(roteiroSimples(pedido), pedido, { ...conexoesDaResposta(ligado), ias: [] }));
    expect(conectar).toEqual([]);
    expect(prontas.map((n) => [n.id, n.quem])).toEqual([["notion", "o hub usa o seu Notion"]]);
  });
});
