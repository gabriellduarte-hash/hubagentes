import { describe, expect, it } from "vitest";
import {
  adaptadorDaIa,
  capacidadesDaIa,
  capacidadesQueFaltam,
  descreverCapacidades,
  type EventoDoMotor,
  type FaseDoTrabalho,
  mudancaNoTrabalho,
  necessidadesDaEtapa,
  pedidoAoRetomar,
  sugerirIa,
  textoDaJanela,
  textoDaRetomada,
} from "../src";

describe("Etapa 23: o contrato da v0.4 (núcleo)", () => {
  it("cada IA cai num dos quatro adaptadores", () => {
    expect(adaptadorDaIa("groq")).toBe("chat");
    expect(adaptadorDaIa("ollama")).toBe("chat");
    expect(adaptadorDaIa("claude")).toBe("claude");
    expect(adaptadorDaIa("codex")).toBe("codex");
    expect(adaptadorDaIa("claude_code")).toBe("claude_code");
  });

  it("as capacidades: as do adaptador, mais a imagem e a janela do modelo", () => {
    expect(capacidadesDaIa("codex")).toMatchObject({ retomar: true, lacoProprio: true, ajudaColegas: false, aprovacoesProprias: true, imagem: true, contexto: 200_000 });
    expect(capacidadesDaIa("claude_code")).toMatchObject({ retomar: true, lacoProprio: true, aprovacoesProprias: true, proprias: ["arquivos", "terminal", "web"] });
    expect(capacidadesDaIa("codex").proprias).toEqual(["arquivos", "terminal"]);
    expect(capacidadesDaIa("claude").proprias).toEqual([]);
    expect(capacidadesDaIa("gemini")).toMatchObject({ retomar: false, ajudaColegas: true, mcpDeFora: true, imagem: true });
    // Nas IAs em que depende do modelo, o hub não conta com imagem.
    expect(capacidadesDaIa("groq").imagem).toBe(false);
    expect(capacidadesDaIa("ollama").imagem).toBe(false);
  });

  it("em palavras, e o que falta para um pedido", () => {
    const codex = capacidadesDaIa("codex");
    expect(descreverCapacidades(codex)).toEqual([
      "texto ao vivo",
      "ferramentas do hub",
      "pode ser parada no meio",
      "continua a conversa ao refazer a etapa",
      "trabalha sozinho, com as próprias ferramentas",
      "pede aprovação dos comandos dela",
      "entende imagens",
      "ferramentas próprias: arquivos e comandos",
      "janela de 200 mil tokens",
    ]);
    expect(capacidadesQueFaltam(codex, { ajudaColegas: true, ferramentas: true })).toEqual(["ajudaColegas"]);
    expect(capacidadesQueFaltam(capacidadesDaIa("groq"), { ajudaColegas: true })).toEqual([]);
    expect(textoDaJanela(1_000_000)).toBe("1 milhão de tokens");
    expect(textoDaJanela(1_048_576)).toBe("1 milhão de tokens");
    expect(textoDaJanela(2_000_000)).toBe("2 milhões de tokens");
    expect(textoDaJanela(128_000)).toBe("128 mil tokens");
  });

  it("os eventos mudam a etapa rodando do mesmo jeito para as quatro IAs", () => {
    let t: FaseDoTrabalho = { fase: "pensando" };
    const aplicar = (ev: EventoDoMotor) => {
      const m = mudancaNoTrabalho(ev, t);
      if (m) t = { ...t, ...m };
    };
    aplicar({ tipo: "sessao", id: "thr_1", retomada: false });
    expect(t).toEqual({ fase: "pensando" });
    aplicar({ tipo: "texto", pedaco: "Vou " });
    aplicar({ tipo: "texto", pedaco: "ler." });
    expect(t.parcial).toBe("Vou ler.");
    aplicar({ tipo: "ferramenta_pedida", ferramenta: "ler_arquivo", argumentos: { caminho: "a.txt" } });
    expect(t).toMatchObject({ fase: "ferramenta", ferramenta: "ler_arquivo", parcial: "Vou ler." });
    aplicar({ tipo: "ferramenta_feita", ferramenta: "ler_arquivo", ok: true });
    expect(t).toMatchObject({ fase: "pensando", ferramenta: undefined, parcial: "Vou ler." });
    // Uma nova volta do modelo: o texto parcial recomeça.
    aplicar({ tipo: "pensando" });
    expect(t.parcial).toBeUndefined();
    for (const ev of [{ tipo: "uso", modelo: "m", entrada: 1, saida: 1 }, { tipo: "fim", texto: "ok" }, { tipo: "erro", mensagem: "x" }] as EventoDoMotor[]) {
      expect(mudancaNoTrabalho(ev, t)).toBeUndefined();
    }
    // O texto parcial guarda só o fim.
    expect(mudancaNoTrabalho({ tipo: "texto", pedaco: "x".repeat(5000) }, {})?.parcial).toHaveLength(4000);
  });

  it("a sessão retomada: o pedido de continuar e a nota da etapa", () => {
    const p = pedidoAoRetomar("Faça a triagem.");
    expect(p.startsWith("Nova tentativa desta etapa.")).toBe(true);
    expect(p.endsWith("Faça a triagem.")).toBe(true);
    expect(textoDaRetomada("codex")).toBe("continuou a conversa de antes no Codex");
    expect(textoDaRetomada("claude_code")).toBe("continuou a conversa de antes no Claude Code");
  });

  it("a sugestão de IA continua igual com as capacidades declaradas", () => {
    const nec = necessidadesDaEtapa({ perfil_modelo: "codigo", ferramentas: ["ler_arquivo"] });
    expect(sugerirIa(nec, ["groq", "codex"])?.provedor).toBe("codex");
    const longo = necessidadesDaEtapa({ perfil_modelo: "equilibrado", ferramentas: [] }, { tokens: 50_000 });
    // Material longo numa janela pequena perde pontos, como antes (agora pela janela declarada).
    expect(sugerirIa(longo, ["ollama", "gemini"])?.provedor).toBe("gemini");
  });
});
