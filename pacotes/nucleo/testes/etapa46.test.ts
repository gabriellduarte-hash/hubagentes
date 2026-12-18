/**
 * Etapa 46 (D106): conversar, perguntar e pedir. A intenção de cada mensagem sai das palavras,
 * sem chamar uma IA; na dúvida, o caminho mais leve.
 */
import { describe, expect, it } from "vitest";
import {
  Caderno,
  comecarRodada,
  type ContextoVida,
  contextoDaTarefa,
  conversaAnterior,
  entregarEtapa,
  etapaAtual,
  intencaoDaMensagem,
  mensagemDoEvento,
  mensagensDaTarefa,
  montarPacote,
  notaDosRecados,
  type OndeEstaAMensagem,
  pecasDaEtapa,
  pedidoDaConversa,
  recadosDaExecucao,
  receberEntrada,
  registrarNaTarefa,
  registrarRecado,
  sugestaoDeTarefa,
  type Tarefa,
  tituloDaConversa,
  vidaNova,
} from "../src/index";
import { catalogo } from "./apoio";

const TAREFA: Tarefa = {
  id: "t",
  nome: "Textos",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: "2026-12-18T10:00:00.000Z",
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "escrever", tipo: "parte", receita: "criador-conteudo", titulo: "Escrever o post", instrucoes: "Escreva o que for pedido." },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "escrever" },
      { de: "escrever", para: "resultado" },
    ],
  },
};

const INICIO: OndeEstaAMensagem = { lugar: "inicio" };
const DEPOIS: OndeEstaAMensagem = { lugar: "tarefa", entregue: true };
const RODANDO: OndeEstaAMensagem = { lugar: "tarefa", executando: true };
const intencao = (texto: string, onde: OndeEstaAMensagem = INICIO) => intencaoDaMensagem(texto, onde);

describe("Etapa 46: a intenção de cada mensagem", () => {
  it("pergunta, ideia e conversa são conversa", () => {
    for (const texto of [
      "O que é EBITDA?",
      "Como faço uma planilha de contas?",
      "Qual a diferença entre CSV e XLSX",
      "Por que a execução falhou?",
      "Faz sentido usar o Notion para isso?",
      "Dá pra usar o Excel no Linux?",
      "E se a gente vendesse pelo WhatsApp?",
      "Ideias de nome para a papelaria",
      "Liste ideias de posts para o Dia das Mães",
      "O que você acha do tom do texto?",
      "Me explica a diferença entre lucro e caixa",
      "Você pode me explicar o que é um pull request?",
      "Quero entender por que o total deu diferente",
      "obrigado!",
      "Bom dia",
      "Valeu, ficou ótimo",
      "E para as contas da casa, como você organizaria a planilha?",
    ]) {
      expect(intencao(texto), texto).toEqual({ intencao: "conversa", certeza: "alta" });
    }
  });

  it("um trabalho para entregar é tarefa: o verbo de fazer, o entregável ou a agenda", () => {
    for (const texto of [
      "Faça uma planilha das contas do mês",
      "Monte o relatório de vendas de novembro",
      "Crie 5 posts para o Instagram com ideias de promoção",
      "Por favor, resuma o documento anexo",
      "Pode montar a planilha com esses dados?",
      "Você consegue corrigir o bug do login?",
      "Preciso de um relatório das vendas por região",
      "Quero uma planilha com os boletos do mês",
      "Relatório das vendas de novembro por vendedor",
      "Um script que renomeia as fotos pela data",
      "Toda segunda, me mande o resumo das vendas",
      "Busque os 3 fornecedores mais baratos de papel A4",
      "Corrija a ortografia deste texto",
      "Ótimo, agora faça a versão em inglês",
      "Obrigado! Agora deixe mais curto",
    ]) {
      expect(intencao(texto), texto).toEqual({ intencao: "tarefa", certeza: "alta" });
    }
  });

  it("o e-mail no começo não perde o \"e\" (não é \"e\" de \"e agora\")", () => {
    expect(intencao("E-mail para a Ana com o orçamento")).toEqual({ intencao: "tarefa", certeza: "alta" });
  });

  it("sem sinal: no início e depois da entrega, conversa (baixa); na tarefa nova, o material dela", () => {
    expect(intencao("a reunião foi adiada")).toEqual({ intencao: "conversa", certeza: "baixa" });
    expect(intencao("achei o tom formal demais", DEPOIS)).toEqual({ intencao: "conversa", certeza: "baixa" });
    expect(intencao("vendas de novembro", { lugar: "tarefa" })).toEqual({ intencao: "tarefa", certeza: "baixa" });
    // Material colado (longo) e arquivos sem pergunta: trabalho.
    const colado = Array.from({ length: 6 }, (_, i) => `Cliente ${i}: pediu 20 cadernos`).join("\n");
    expect(intencao(colado)).toEqual({ intencao: "tarefa", certeza: "baixa" });
    expect(intencao("segue o extrato", { lugar: "inicio", anexos: 1 })).toEqual({ intencao: "tarefa", certeza: "baixa" });
    // Com arquivo, a pergunta continua pergunta.
    expect(intencao("Qual o total deste extrato?", { lugar: "inicio", anexos: 1 })).toEqual({ intencao: "conversa", certeza: "alta" });
    // "Faz um resumo disso?" costuma ser pedido, mas a interrogação deixa a dúvida.
    expect(intencao("Faz um resumo disso?")).toEqual({ intencao: "tarefa", certeza: "baixa" });
  });

  it("na tarefa, mudar o plano tem o seu caminho (com o pedido sem o \"mude o plano:\")", () => {
    expect(intencao("mude o plano: a tabela vem antes do texto", DEPOIS)).toEqual({ intencao: "mudar_plano", certeza: "alta", pedido: "a tabela vem antes do texto" });
    expect(intencao("Tire a etapa de revisão", DEPOIS)).toMatchObject({ intencao: "mudar_plano", pedido: "Tire a etapa de revisão" });
    expect(intencao("Adicione uma etapa que manda por e-mail", { lugar: "tarefa" })).toMatchObject({ intencao: "mudar_plano" });
    expect(intencao("Vamos por outro caminho: primeiro os dados", DEPOIS)).toMatchObject({ intencao: "mudar_plano" });
    // No início não há plano para mudar: "tire a etapa" é só um pedido.
    expect(intencao("Tire a etapa de revisão")).toMatchObject({ intencao: "tarefa" });
  });

  it("durante a execução: a pergunta é conversa (não para nada); o resto é recado", () => {
    expect(intencao("Quanto falta?", RODANDO)).toEqual({ intencao: "conversa", certeza: "alta" });
    expect(intencao("por que você abriu esse arquivo?", RODANDO)).toEqual({ intencao: "conversa", certeza: "alta" });
    expect(intencao("valeu", RODANDO)).toEqual({ intencao: "conversa", certeza: "alta" });
    expect(intencao("Use o arquivo vendas2.csv, o outro está velho", RODANDO)).toEqual({ intencao: "recado", certeza: "alta" });
    expect(intencao("Pode usar o arquivo novo?", RODANDO)).toEqual({ intencao: "recado", certeza: "alta" });
    expect(intencao("mude o plano: sem gráfico", RODANDO)).toMatchObject({ intencao: "recado" });
    expect(intencao("o total tem que bater com o do mês passado", RODANDO)).toEqual({ intencao: "recado", certeza: "baixa" });
  });
});

describe("Etapa 46: o que a IA da conversa recebe", () => {
  const ctx = (): ContextoVida => {
    let n = 0;
    return { agora: new Date("2026-12-18T10:00:00Z"), novoId: () => `id-${++n}`, catalogo, tarefa: TAREFA, caderno: Caderno.parse({}) };
  };

  it("as instruções dizem que não há trabalho aqui, e o pedido leva o contexto e o que já foi dito", () => {
    const { instrucoes, pedido } = pedidoDaConversa({
      mensagem: "E o mês passado?",
      contexto: "Tarefa: Vendas",
      antes: [
        { autor: "voce", texto: "Quanto vendemos?" },
        { autor: "ia", texto: "R$ 10 mil." },
      ],
    });
    expect(instrucoes).toContain("não faz trabalho");
    expect(instrucoes).toContain("TAREFA:");
    expect(pedido).toBe(["## O que já existe (para você se situar)", "Tarefa: Vendas", "", "## A conversa até aqui", "Pessoa: Quanto vendemos?", "Você: R$ 10 mil.", "", "## A mensagem agora", "E o mês passado?"].join("\n"));
    // Sem nada de antes, só a mensagem.
    expect(pedidoDaConversa({ mensagem: "oi" }).pedido).toBe("## A mensagem agora\noi");
  });

  it("o contexto da tarefa: o nome, o plano, o que acontece agora e a última entrega", () => {
    const c = ctx();
    let vida = receberEntrada(comecarRodada(vidaNova(), c), c, "Um post sobre o relógio Azul.");
    expect(etapaAtual(vida, catalogo)).toBeDefined();
    vida = entregarEtapa(vida, c, "O relógio Azul chegou.");
    const texto = contextoDaTarefa(TAREFA, vida, "Nada rodando");
    expect(texto).toContain("Tarefa: Textos");
    expect(texto).toContain("Plano: 1. Escrever o post");
    expect(texto).toContain("Agora: Nada rodando");
    expect(texto).toContain("### As últimas execuções");
    expect(texto).toContain("O relógio Azul chegou.");
  });

  it("as perguntas e respostas entram na conversa e vão junto para a próxima execução", () => {
    const c = ctx();
    let vida = registrarNaTarefa(vidaNova(), c, "pergunta", "Dá para ser em inglês?");
    vida = registrarNaTarefa(vida, c, "resposta", "Dá, sim.", { dados: { via: "Codex · gpt-5", tarefa: "Faça a versão em inglês" } });
    expect(mensagensDaTarefa(vida)).toEqual([
      { autor: "voce", texto: "Dá para ser em inglês?" },
      { autor: "ia", texto: "Dá, sim." },
    ]);
    expect(mensagemDoEvento(vida.eventos[1]!)).toMatchObject({ autor: "ia", via: "Codex · gpt-5", tarefa: "Faça a versão em inglês" });
    // Sem execução antes: a conversa vai sozinha para a próxima execução.
    expect(conversaAnterior(vida)).toBe(["### O que vocês conversaram depois", "Pessoa: Dá para ser em inglês?", "IA: Dá, sim."].join("\n"));
  });

  it("\"Fazer como tarefa\": a última linha TAREFA: vira o pedido e sai do texto", () => {
    expect(sugestaoDeTarefa("Posso montar, sim.\n\nTAREFA: Monte a planilha das contas de dezembro")).toEqual({
      texto: "Posso montar, sim.",
      pedido: "Monte a planilha das contas de dezembro",
    });
    expect(sugestaoDeTarefa("Claro.\n**TAREFA:** Resuma o contrato em 5 tópicos")).toEqual({ texto: "Claro.", pedido: "Resuma o contrato em 5 tópicos" });
    // A palavra no meio do texto não conta.
    expect(sugestaoDeTarefa("A TAREFA: é sua.\nOutra linha")).toEqual({ texto: "A TAREFA: é sua.\nOutra linha" });
    expect(sugestaoDeTarefa("Só uma resposta.")).toEqual({ texto: "Só uma resposta." });
  });

  it("o título da conversa do início é o começo da primeira mensagem", () => {
    expect(tituloDaConversa("O que é EBITDA?\nE o lucro?")).toBe("O que é EBITDA?");
    expect(tituloDaConversa("x".repeat(30) + " " + "y".repeat(40))).toBe(`${"x".repeat(30)}…`);
    expect(tituloDaConversa("  ")).toBe("Conversa");
  });
});

describe("Etapa 46: o recado durante a execução", () => {
  const ctx = (): ContextoVida => {
    let n = 0;
    return { agora: new Date("2026-12-18T10:00:00Z"), novoId: () => `r-${++n}`, catalogo, tarefa: TAREFA, caderno: Caderno.parse({}) };
  };

  it("fica na execução aberta (na linha da etapa), e a IA recebe os desta execução, na ordem", () => {
    const c = ctx();
    // Sem execução aberta, nada muda.
    expect(registrarRecado(vidaNova(), c, "use só os urgentes")).toEqual(vidaNova());
    let vida = receberEntrada(comecarRodada(vidaNova(), c), c, "Um post sobre o relógio Azul.");
    const execucao = vida.execucao!.id;
    vida = registrarRecado(vida, c, "Mais curto", "escrever");
    vida = registrarRecado(vida, c, "E sem emojis", "escrever");
    expect(vida.eventos.at(-1)).toMatchObject({ tipo: "nota", autor: "voce", execucao_id: execucao, no_id: "escrever", texto: "Recado para a IA: E sem emojis", dados: { recado: "E sem emojis" } });
    expect(recadosDaExecucao(vida, execucao)).toEqual(["Mais curto", "E sem emojis"]);
    expect(recadosDaExecucao(vida, "outra")).toEqual([]);
    expect(notaDosRecados([])).toBeUndefined();
    const nota = notaDosRecados(recadosDaExecucao(vida, execucao))!;
    expect(nota).toContain("vale o recado, e o mais recente vale mais");
    expect(nota.endsWith("1. Mais curto\n2. E sem emojis")).toBe(true);
  });

  it("vai no fim do pedido da etapa e nunca é cortado", () => {
    const etapa = {
      instrucoes: { texto: "", secoes: [{ camada: "instrucoes", titulo: "Instruções", linhas: ["Escreva o post."] }] },
      pedido: { texto: "", secoes: [{ camada: "material", titulo: "Material recebido", linhas: ["### De: Pedido", "x".repeat(40_000)] }] },
    } as unknown as Parameters<typeof pecasDaEtapa>[0];
    const pacote = montarPacote(pecasDaEtapa(etapa, { recados: "## Recados da pessoa durante esta execução\n1. Mais curto" }), 4_000, 3_000);
    expect(pacote.uso.cortes).toBeGreaterThan(0);
    expect(pacote.pedido.endsWith("## Recados da pessoa durante esta execução\n1. Mais curto")).toBe(true);
  });
});
