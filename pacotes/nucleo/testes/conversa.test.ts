/**
 * Etapa 27: a conversa que trabalha sozinha. A IA de cada etapa sai da escolha do hub quando a
 * pessoa não escolheu (sem copiar e colar), a troca que muda dados ou custo pede permissão, e a
 * mensagem depois de uma execução continua a conversa com o resultado anterior.
 */
import { describe, expect, it } from "vitest";
import {
  comecarRodada,
  type ContextoVida,
  CONVERSA,
  conversaAnterior,
  entregarEtapa,
  escolherIa,
  etapasAtuais,
  necessidadesDaEtapa,
  permissaoParaTrocar,
  receberEntrada,
  type Tarefa,
  vidaNova,
} from "../src/index";
import { catalogo } from "./apoio";

const DEV = necessidadesDaEtapa(catalogo.get("desenvolvedor"));
const ASSISTENTE = necessidadesDaEtapa(catalogo.get("assistente-geral"));

describe("Etapa 27: a permissão para trocar de IA", () => {
  it("pede quando os dados saem do computador ou quando passa a cobrar por uso", () => {
    expect(permissaoParaTrocar("ollama", "gemini")).toBe("dados");
    expect(permissaoParaTrocar("ollama", "claude")).toBe("dados");
    expect(permissaoParaTrocar("groq", "claude")).toBe("custo");
    expect(permissaoParaTrocar(undefined, "openai")).toBe("custo");
    // Entre as grátis e as de assinatura, e de uma paga para outra: só a nota na conversa.
    expect(permissaoParaTrocar("codex", "gemini")).toBeUndefined();
    expect(permissaoParaTrocar("gemini", "claude_code")).toBeUndefined();
    expect(permissaoParaTrocar("claude", "openai")).toBeUndefined();
    expect(permissaoParaTrocar(undefined, "gemini")).toBeUndefined();
  });
});

describe("Etapa 27: a escolha da IA pelo hub", () => {
  it("a IA da equipe sai na frente; outra só ganha quando combina claramente mais", () => {
    // Código com a Groq na equipe e o Codex conectado: vai o Codex.
    expect(escolherIa(DEV, ["groq", "codex"], { preferida: "groq", de: "groq" })).toMatchObject({ provedor: "codex", motivo: "usa ferramentas e código" });
    // Com o Claude Code na equipe, ele mesmo programa bem: fica.
    expect(escolherIa(DEV, ["claude_code", "codex"], { preferida: "claude_code", de: "claude_code" })?.provedor).toBe("claude_code");
    // O assistente com a Groq: fica a da equipe.
    expect(escolherIa(ASSISTENTE, ["groq", "gemini", "codex"], { preferida: "groq", de: "groq" })?.provedor).toBe("groq");
  });

  it("não tira os dados do computador nem passa a cobrar sem a pessoa", () => {
    // O Ollama na equipe: as da nuvem pediriam permissão, então fica o Ollama.
    expect(escolherIa(DEV, ["ollama", "codex"], { preferida: "ollama", de: "ollama" })?.provedor).toBe("ollama");
    // O Ollama desligado e só a nuvem: a melhor vem com o pedido de permissão.
    expect(escolherIa(DEV, ["gemini"], { de: "ollama" })).toMatchObject({ provedor: "gemini", permissao: "dados" });
    // Sem IA na equipe, uma grátis vai sozinha; a paga espera a pessoa.
    expect(escolherIa(ASSISTENTE, ["claude", "groq"])).toMatchObject({ provedor: "groq" });
    expect(escolherIa(ASSISTENTE, ["claude"])).toMatchObject({ provedor: "claude", permissao: "custo" });
    // As que já falharam não voltam; sem nenhuma, nada.
    expect(escolherIa(DEV, ["groq", "codex"], { evitar: ["codex"] })?.provedor).toBe("groq");
    expect(escolherIa(DEV, [], {})).toBeUndefined();
  });
});

const AGORA = new Date(2026, 11, 7, 10, 0);
const TAREFA: Tarefa = {
  id: "t",
  nome: "Textos",
  descricao: "",
  agendamento: { tipo: "manual" },
  fuso: "America/Sao_Paulo",
  ativa: true,
  criada_em: AGORA.toISOString(),
  fluxo: {
    nos: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido" },
      { id: "escrever", tipo: "agente", agente_id: "glitch", tarefa: "Escreva o que for pedido." },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: "texto" },
    ],
    ligacoes: [
      { de: "pedido", para: "escrever" },
      { de: "escrever", para: "resultado" },
    ],
  },
};

function contexto(): ContextoVida {
  let n = 0;
  return {
    agora: AGORA,
    novoId: () => `id-${++n}`,
    catalogo,
    tarefa: TAREFA,
    caderno: { empresa: "", sobre: "", pontos_chave: [], regras: [], glossario: [], documentos: [] },
    agentes: [{ id: "glitch", arquetipo: "criador-conteudo", nome: "Glitch", tom: {}, respostas: {}, regras: [] }],
  };
}

describe("Etapa 27: a conversa continua", () => {
  it("a segunda mensagem leva o pedido e o resultado da primeira", () => {
    const ctx = contexto();
    let vida = receberEntrada(comecarRodada(vidaNova(), ctx), ctx, "Escreva um post sobre o lançamento do relógio Azul.");
    expect(vida.execucao?.conversa).toBeUndefined(); // a primeira começa limpa
    vida = entregarEtapa(vida, ctx, "O relógio Azul chegou: leve, resistente e com a cara do verão.");
    expect(vida.rodadas.at(-1)?.estado).toBe("concluida");

    vida = receberEntrada(comecarRodada(vida, ctx), ctx, "Agora deixe mais curto.");
    expect(vida.execucao?.conversa).toContain("### Execução #1");
    expect(vida.execucao?.conversa).toContain("Pedido: Escreva um post sobre o lançamento do relógio Azul.");
    expect(vida.execucao?.conversa).toContain("O relógio Azul chegou");
    const [etapa] = etapasAtuais(vida, catalogo);
    expect(etapa?.pedido.texto).toContain("## Conversa até aqui");
    expect(etapa?.pedido.texto).toContain("O relógio Azul chegou");
    // O pedido de agora continua sendo o material.
    expect(etapa?.pedido.texto).toMatch(/## Material recebido[\s\S]*Agora deixe mais curto\./);
  });

  it("lembra até 10: as duas últimas inteiras, as antigas resumidas, com teto; o agendamento começa limpo", () => {
    const ctx = contexto();
    let vida = vidaNova();
    for (let n = 1; n <= 12; n++) {
      const resultado = `R${n} ${"palavra ".repeat(800)}`;
      vida = entregarEtapa(receberEntrada(comecarRodada(vida, ctx), ctx, `Pedido ${n}`), ctx, resultado);
    }
    const conversa = conversaAnterior(vida)!;
    expect(conversa).not.toContain("Pedido: Pedido 2\n");
    expect(conversa).toContain("### Execução #3 (resumida)");
    expect(conversa).toContain("### Execução #11\n");
    expect(conversa).toContain("### Execução #12\n");
    // A resumida corta em 600 caracteres; a inteira, em 4.000.
    const blocos = conversa.split("\n\n### ");
    expect(blocos.find((b) => b.includes("#3 (resumida)"))!.length).toBeLessThan(800);
    expect(blocos.find((b) => b.startsWith("Execução #12"))!.length).toBeGreaterThan(3_500);
    expect(conversa.length).toBeLessThanOrEqual(CONVERSA.total);
    // Menos memória: só as que a política pede; 0, nenhuma.
    expect(conversaAnterior(vida, 2)).not.toContain("resumida");
    expect(conversaAnterior(vida, 0)).toBeUndefined();

    const agendada = comecarRodada(vida, ctx, "agendamento", AGORA);
    expect(receberEntrada(agendada, ctx, "Treze").execucao?.conversa).toBeUndefined();
  });

  it("a política escolhe quantas a conversa lembra", () => {
    const ctx = { ...contexto(), caderno: { ...contexto().caderno, politica: { conversa_execucoes: 1 } } } as ContextoVida;
    let vida = vidaNova();
    for (const n of [1, 2]) vida = entregarEtapa(receberEntrada(comecarRodada(vida, ctx), ctx, `Pedido ${n}`), ctx, `R${n}`);
    const nova = receberEntrada(comecarRodada(vida, ctx), ctx, "Pedido 3");
    expect(nova.execucao?.conversa).toContain("Pedido: Pedido 2");
    expect(nova.execucao?.conversa).not.toContain("Pedido: Pedido 1");
  });
});
