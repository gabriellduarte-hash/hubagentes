import { describe, expect, it } from "vitest";
import {
  Agente,
  Caderno,
  comoNunca,
  LIMITES_DO_HUB,
  montarInstrucoes,
  montarPedido,
  REGRA_DE_PRECEDENCIA,
  verificarAgente,
} from "../src/index";
import { catalogo, catalogoComObrigatorias, papelaria } from "./apoio";

const assistente = catalogo.get("assistente-geral")!;
const nix = papelaria.agentes.find((a) => a.id === "dot")!;

describe("montarInstrucoes", () => {
  it("monta as camadas na ordem cargo → empresa → agente → limites", () => {
    const { secoes } = montarInstrucoes(assistente, nix, papelaria.caderno);
    expect(secoes.map((s) => s.camada)).toEqual(["cargo", "empresa", "agente", "limites"]);
  });

  it("apresenta o agente com nome, cargo e empresa", () => {
    const { texto } = montarInstrucoes(assistente, nix, papelaria.caderno);
    expect(texto).toContain("Você é Dot, Assistente Geral da empresa Papelaria Ponto Final.");
  });

  it("sem nome da empresa, as instruções não dizem 'da empresa' (D17)", () => {
    const { texto } = montarInstrucoes(assistente, nix, { ...papelaria.caderno, empresa: "" });
    expect(texto).toContain("Você é Dot, Assistente Geral.");
    expect(texto).toContain("## Sobre a empresa\n");
  });

  it("leva o caderno da empresa: pontos-chave, regras e glossário", () => {
    const { texto } = montarInstrucoes(assistente, nix, papelaria.caderno);
    expect(texto).toContain("- Entrega em até 2 dias úteis na região metropolitana.");
    expect(texto).toContain("- Trate o cliente pelo primeiro nome.");
    expect(texto).toContain("- lista escolar: lista de materiais");
  });

  it("junta os limites do cargo, da empresa, do agente e do hub, sem repetir 'Nunca'", () => {
    const { secoes } = montarInstrucoes(assistente, nix, papelaria.caderno);
    const limites = secoes.find((s) => s.camada === "limites")!.linhas;
    expect(limites[0]).toBe(REGRA_DE_PRECEDENCIA);
    expect(limites).toContain("- Nunca enviar mensagem em nome da empresa sem aprovação.");
    expect(limites).toContain("- Nunca prometa entrega no mesmo dia.");
    for (const limite of LIMITES_DO_HUB) expect(limites).toContain(`- ${limite}`);
    expect(limites.join("\n")).not.toMatch(/Nunca nunca/i);
  });

  it("um 'nunca' do agente vira limite, não regra comum", () => {
    const comLimite = Agente.parse({ ...nix, regras: [{ tipo: "nunca", texto: "Não marque reunião na sexta" }] });
    const { secoes } = montarInstrucoes(assistente, comLimite, papelaria.caderno);
    expect(secoes.find((s) => s.camada === "limites")!.linhas).toContain("- Nunca marque reunião na sexta.");
    expect(secoes.find((s) => s.camada === "agente")!.linhas.join("\n")).not.toContain("reunião");
  });

  it("leva as respostas do usuário junto com a pergunta", () => {
    const { texto } = montarInstrucoes(assistente, nix, papelaria.caderno);
    expect(texto).toContain("- De quem as mensagens são sempre urgentes? → Márcia (sócia) e qualquer escola cliente.");
  });

  it("a formalidade do agente aparece como ajuste que vale mais que a do cargo", () => {
    const informal = Agente.parse({ ...nix, tom: { formalidade: "baixa" } });
    const { secoes } = montarInstrucoes(assistente, informal, papelaria.caderno);
    expect(secoes.find((s) => s.camada === "cargo")!.linhas.join("\n")).toContain("Formalidade padrão do cargo: média");
    expect(secoes.find((s) => s.camada === "agente")!.linhas[0]).toMatch(/^Formalidade: baixa .* vale mais que o padrão/);
  });

  it("a observação de tom entra na camada do agente", () => {
    const { secoes } = montarInstrucoes(assistente, nix, papelaria.caderno);
    const linhas = secoes.find((s) => s.camada === "agente")!.linhas;
    expect(linhas).toContain("Sobre o tom: Pode usar emoji com moderação no WhatsApp, nunca no e-mail.");
    expect(linhas).toContain("- Assine as respostas como Equipe Papelaria Ponto Final.");
  });

  it("omite seções vazias", () => {
    const caderno = Caderno.parse({ empresa: "Sem Detalhes Ltda" });
    const semAjustes = Agente.parse({ id: "x", arquetipo: "assistente-geral", nome: "X" });
    const { secoes, texto } = montarInstrucoes(assistente, semAjustes, caderno);
    expect(secoes.map((s) => s.camada)).toEqual(["cargo", "limites"]);
    expect(texto).not.toContain("Glossário");
  });
});

describe("verificarAgente", () => {
  it("lista as perguntas obrigatórias sem resposta", () => {
    const novo = Agente.parse({ id: "x", arquetipo: "assistente-geral", nome: "X", respostas: { assinatura: "  " } });
    expect(verificarAgente(catalogoComObrigatorias.get("assistente-geral")!, novo)).toEqual([
      'falta responder "Como os rascunhos devem ser assinados?"',
      'falta responder "De quem as mensagens são sempre urgentes?"',
    ]);
  });

  it("agente com tudo respondido está pronto", () => {
    expect(verificarAgente(assistente, nix)).toEqual([]);
  });
});

describe("comoNunca", () => {
  it.each([
    ["enviar algo sem aprovação", "Nunca enviar algo sem aprovação."],
    ["Nunca prometa entrega no mesmo dia.", "Nunca prometa entrega no mesmo dia."],
    ["Não use gírias", "Nunca use gírias."],
    ["  NUNCA Fale de política;", "Nunca fale de política."],
  ])("%s → %s", (entrada, esperado) => {
    expect(comoNunca(entrada)).toBe(esperado);
  });
});

describe("montarPedido", () => {
  it("sem material recebido, avisa o agente", () => {
    const { texto } = montarPedido({ tarefa: "Faça X.", entradas: [], ajustes: [], checklist: ["Fiz X?"] });
    expect(texto).toContain("## Sua tarefa agora\nFaça X.");
    expect(texto).toContain("Nenhum. Trabalhe só com o que está nas suas instruções");
    expect(texto).toContain("## Antes de entregar, confira\n- Fiz X?");
    expect(texto).not.toContain("Ajustes pedidos");
  });

  it("mostra cada material com a origem", () => {
    const { texto } = montarPedido({
      tarefa: "Responda.",
      entradas: [
        { origem: "E-mails do dia", conteudo: "e-mail 1" },
        { origem: "Ana (Assistente Executivo)", conteudo: "triagem" },
      ],
      ajustes: [],
      checklist: ["ok?"],
    });
    expect(texto).toContain("### De: E-mails do dia\ne-mail 1\n\n### De: Ana (Assistente Executivo)\ntriagem");
  });

  it("num ajuste, mostra a versão anterior e o que mudar", () => {
    const { texto } = montarPedido({
      tarefa: "Responda.",
      entradas: [],
      ajustes: ["Assine como Beto."],
      anterior: "Resposta antiga",
      checklist: ["ok?"],
    });
    expect(texto).toContain("## Ajustes pedidos pelo usuário\nSua versão anterior:\nResposta antiga\n\nO que mudar:\n- Assine como Beto.");
  });
});
