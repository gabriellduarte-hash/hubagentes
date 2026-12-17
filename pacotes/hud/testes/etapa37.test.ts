/** Etapa 37 na tela (§4): o plano sem risco começa sozinho; com risco, o cartão diz por quê. */
import { conferirNecessidades, planoDoPedido, riscosDoPlano, roteiroSimples } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { caminhoRecomendado, ordemDosCaminhos } from "../src/componentes/PrimeiroUso";
import { comecaSozinho, emLista } from "../src/componentes/RoteiroProposto";
import type { Deteccao } from "../src/motores/conexoes";

const SEGUNDA = new Date(2026, 11, 14, 10, 0);
const SEM_NADA = { email: false, google: false, mcp: {}, outras: [], pdf: true, ias: [] };

describe("Etapa 37: aprovar só quando há risco", () => {
  const pedido = "Resuma este relatório em cinco tópicos.";
  const roteiro = roteiroSimples(pedido);
  const base = { permitido: true, politica: "risco" as const, roteiro, riscos: [], necessidades: conferirNecessidades(roteiro, pedido, SEM_NADA) };

  it("sem perguntas, dúvidas, pendências nem risco: começa sozinho", () => {
    expect(comecaSozinho(base)).toBe(true);
  });

  it("não começa sozinho com a política \"sempre\", numa tarefa assistida, ou enquanto confere as conexões", () => {
    expect(comecaSozinho({ ...base, politica: "sempre" })).toBe(false);
    expect(comecaSozinho({ ...base, permitido: false })).toBe(false);
    expect(comecaSozinho({ ...base, necessidades: null })).toBe(false);
  });

  it("com risco, dúvida, pergunta, conta a conectar ou agendamento, pede o OK", () => {
    expect(comecaSozinho({ ...base, riscos: ["apaga coisas"] })).toBe(false);
    expect(comecaSozinho({ ...base, roteiro: { ...roteiro, duvidas: ["Qual relatório?"] } })).toBe(false);
    const exemplo = "Puxe os dados da minha planilha de vendas toda segunda-feira e gere uma apresentação em PDF com os insights.";
    const comPerguntas = planoDoPedido(exemplo, [], SEGUNDA);
    expect(comPerguntas.perguntas?.length).toBeGreaterThan(0);
    expect(comecaSozinho({ ...base, roteiro: comPerguntas })).toBe(false);
    const envia = "Resuma as notícias do setor e envie por e-mail para ana@empresa.com.";
    const plano = roteiroSimples(envia);
    const necessidades = conferirNecessidades(plano, envia, SEM_NADA);
    expect(comecaSozinho({ ...base, roteiro: plano, necessidades, riscos: [] })).toBe(false);
    expect(riscosDoPlano(plano, envia)).toEqual(["envia por e-mail para ana@empresa.com"]);
  });

  it("os motivos numa frase: \"a, b e c\"", () => {
    expect(emLista([])).toBe("");
    expect(emLista(["envia um e-mail"])).toBe("envia um e-mail");
    expect(emLista(["a", "b", "c"])).toBe("a, b e c");
  });
});

describe("Etapa 37 (§7, risco 1): o primeiro uso, até uma IA funcionando", () => {
  const OLLAMA_DESLIGADO: Deteccao["ollama"] = { instalado: false, rodando: false, modelos: [], recomendado: { id: "qwen3:4b", tamanhoGb: 2.5, motivo: "equilibrado" }, memoriaGb: 8, plataforma: "linux" };
  const NADA: Deteccao = { codex: { instalado: false }, claudeCode: { instalado: false }, ollama: OLLAMA_DESLIGADO };

  it("nada instalado: as três IAs de conta (o hub instala e abre o login); os outros jeitos abaixo", () => {
    const r = caminhoRecomendado(NADA);
    expect(r.caminho).toBeNull();
    expect(r.fala).toContain("O hub instala o programa oficial");
    expect(ordemDosCaminhos(r.caminho)).toEqual({ visiveis: [], outros: ["openrouter", "ollama", "chave"] });
  });

  it("o que já está no computador vem primeiro: a conta pronta antes do programa sem login", () => {
    expect(caminhoRecomendado({ ...NADA, claudeCode: { instalado: true, conta: { logado: true } } }).caminho).toBe("claude");
    expect(caminhoRecomendado({ ...NADA, codex: { instalado: true, conta: { tipo: "chatgpt" } }, claudeCode: { instalado: true, conta: { logado: false } } }).caminho).toBe("chatgpt");
    expect(caminhoRecomendado({ ...NADA, codex: { instalado: true } }).caminho).toBe("chatgpt");
    expect(caminhoRecomendado({ ...NADA, claudeCode: { instalado: true } }).caminho).toBe("claude");
    expect(caminhoRecomendado({ ...NADA, antigravity: { instalado: true } }).caminho).toBe("antigravity");
    // O Antigravity com a conta Google pronta passa na frente de um Codex sem login.
    expect(caminhoRecomendado({ ...NADA, codex: { instalado: true }, antigravity: { instalado: true, logado: true } }).caminho).toBe("antigravity");
    expect(caminhoRecomendado({ ...NADA, ollama: { ...OLLAMA_DESLIGADO, rodando: true, modelos: [{ id: "qwen3:4b", tamanhoGb: 2.5 }] } }).caminho).toBe("ollama");
    // O Ollama ligado mas sem modelo ainda pede baixar: nada recomendado, as três IAs de conta à vista.
    expect(caminhoRecomendado({ ...NADA, ollama: { ...OLLAMA_DESLIGADO, rodando: true } }).caminho).toBeNull();
    // Já conectado (a página IAs): a conexão vale mais que a detecção.
    expect(caminhoRecomendado(null, { claude_code: {} }).caminho).toBe("claude");
    expect(caminhoRecomendado(null, { antigravity: {} }).caminho).toBe("antigravity");
  });

  it("uma principal recomendada não se repete; as outras ficam em \"Outros jeitos\"", () => {
    // As três IAs de conta ficam sempre no bloco de cima (IasDeTerminal); aqui só os outros jeitos.
    expect(ordemDosCaminhos("chatgpt")).toEqual({ visiveis: [], outros: ["openrouter", "ollama", "chave"] });
    expect(ordemDosCaminhos("ollama")).toEqual({ visiveis: ["ollama"], outros: ["openrouter", "chave"] });
  });
});
