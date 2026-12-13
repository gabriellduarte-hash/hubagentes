import { describe, expect, it } from "vitest";
import {
  Caderno,
  comoNunca,
  LIMITES_DO_HUB,
  montarInstrucoes,
  montarPedido,
  perguntasPendentes,
  REGRA_DE_PRECEDENCIA,
} from "../src/index";
import { catalogo, catalogoComObrigatorias, papelaria } from "./apoio";

const assistente = catalogo.get("assistente-geral")!;
const caderno = papelaria.caderno;

describe("montarInstrucoes", () => {
  it("monta as camadas na ordem receita → empresa → preferências → limites", () => {
    const { secoes } = montarInstrucoes(assistente, caderno);
    expect(secoes.map((s) => s.camada)).toEqual(["receita", "empresa", "preferencias", "limites"]);
  });

  it("diz o trabalho e a empresa, sem personagem nem cargo (D82)", () => {
    const { texto } = montarInstrucoes(assistente, caderno);
    expect(texto).toContain("## O seu trabalho: Assistente Geral");
    expect(texto).toContain("Você faz uma parte de uma tarefa para a empresa Papelaria Ponto Final.");
    expect(texto).not.toContain("Dot");
    expect(texto).not.toMatch(/Você é /);
  });

  it("sem nome da empresa, as instruções não dizem 'para a empresa' (D17)", () => {
    const { texto } = montarInstrucoes(assistente, { ...caderno, empresa: "" });
    expect(texto).toContain("Você faz uma parte de uma tarefa. O hub coordena");
    expect(texto).toContain("## Sobre a empresa\n");
  });

  it("leva o caderno da empresa: pontos-chave, regras e glossário", () => {
    const { texto } = montarInstrucoes(assistente, caderno);
    expect(texto).toContain("- Entrega em até 2 dias úteis na região metropolitana.");
    expect(texto).toContain("- Trate o cliente pelo primeiro nome.");
    // A regra que era do agente entrou no caderno (migração da D82).
    expect(texto).toContain("- Assine as respostas como Equipe Papelaria Ponto Final.");
    expect(texto).toContain("- lista escolar: lista de materiais");
  });

  it("junta os limites da receita, da empresa e do hub, sem repetir 'Nunca'", () => {
    const { secoes } = montarInstrucoes(assistente, caderno);
    const limites = secoes.find((s) => s.camada === "limites")!.linhas;
    expect(limites[0]).toBe(REGRA_DE_PRECEDENCIA);
    expect(limites).toContain("- Nunca enviar mensagem em nome da empresa sem aprovação.");
    expect(limites).toContain("- Nunca prometa entrega no mesmo dia.");
    for (const limite of LIMITES_DO_HUB) expect(limites).toContain(`- ${limite}`);
    expect(limites.join("\n")).not.toMatch(/Nunca nunca/i);
  });

  it("leva as respostas da pessoa para esta receita, junto com a pergunta", () => {
    const { texto } = montarInstrucoes(assistente, caderno);
    expect(texto).toContain("- De quem as mensagens são sempre urgentes? → Márcia (sócia) e qualquer escola cliente.");
    // As respostas de outra receita não entram.
    expect(texto).not.toContain("R$ 1.234,56");
  });

  it("a formalidade escolhida pela pessoa vale mais que o padrão da receita", () => {
    const { secoes } = montarInstrucoes(assistente, { ...caderno, tom: { formalidade: "baixa" } });
    expect(secoes.find((s) => s.camada === "receita")!.linhas.join("\n")).toContain("Formalidade padrão: média");
    expect(secoes.find((s) => s.camada === "preferencias")!.linhas[0]).toMatch(/^Formalidade: baixa .* vale mais que o padrão/);
  });

  it("a observação de tom entra nas preferências", () => {
    const { secoes } = montarInstrucoes(assistente, caderno);
    const linhas = secoes.find((s) => s.camada === "preferencias")!.linhas;
    expect(linhas).toContain("Sobre o tom: Pode usar emoji com moderação no WhatsApp, nunca no e-mail.");
  });

  it("omite seções vazias", () => {
    const vazio = Caderno.parse({ empresa: "Sem Detalhes Ltda" });
    const { secoes, texto } = montarInstrucoes(assistente, vazio);
    expect(secoes.map((s) => s.camada)).toEqual(["receita", "limites"]);
    expect(texto).not.toContain("Glossário");
  });
});

describe("perguntasPendentes", () => {
  it("lista as perguntas obrigatórias sem resposta", () => {
    const novo = Caderno.parse({ respostas: { "assistente-geral": { assinatura: "  " } } });
    expect(perguntasPendentes(catalogoComObrigatorias.get("assistente-geral")!, novo)).toEqual([
      'falta responder "Como os rascunhos devem ser assinados?"',
      'falta responder "De quem as mensagens são sempre urgentes?"',
    ]);
  });

  it("com tudo respondido, nada pendente", () => {
    expect(perguntasPendentes(catalogoComObrigatorias.get("assistente-geral")!, caderno)).toEqual([]);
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
  it("sem material recebido, avisa a IA", () => {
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
        { origem: "Separar e resumir os e-mails", conteudo: "triagem" },
      ],
      ajustes: [],
      checklist: ["ok?"],
    });
    expect(texto).toContain("### De: E-mails do dia\ne-mail 1\n\n### De: Separar e resumir os e-mails\ntriagem");
  });

  it("num ajuste, mostra a versão anterior e o que mudar", () => {
    const { texto } = montarPedido({
      tarefa: "Responda.",
      entradas: [],
      ajustes: ["Assine como Beto."],
      anterior: "Resposta antiga",
      checklist: ["ok?"],
    });
    expect(texto).toContain("## Ajustes pedidos\nSua versão anterior:\nResposta antiga\n\nO que mudar:\n- Assine como Beto.");
  });
});
