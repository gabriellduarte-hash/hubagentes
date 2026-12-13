import { afterEach, describe, expect, it, vi } from "vitest";
import { SUGESTOES, sugerirReceita } from "../src/componentes/PedidoRapido";
import { temaEfetivo, useLoja } from "../src/estado/loja";
import { detectarProvedor, rotuloDoMotor } from "../src/motores/provedores";

afterEach(() => vi.unstubAllGlobals());

describe("visual v5 e primeiro uso (D33)", () => {
  it("o tema 'sistema' segue o claro/escuro do computador", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("dark") }));
    expect(temaEfetivo("sistema")).toBe("escuro");
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(temaEfetivo("sistema")).toBe("claro");
    expect(temaEfetivo("escuro")).toBe("escuro");
  });

  it("o botão de tema troca a partir do que está valendo (do 'sistema' escuro vai para o claro)", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    useLoja.setState({ tema: "sistema" });
    useLoja.getState().alternarTema();
    expect(useLoja.getState().tema).toBe("claro");
  });

  it("cada sugestão de primeiro pedido cai no tipo de trabalho da pílula", () => {
    for (const s of SUGESTOES) expect(sugerirReceita(s.pedido), s.texto).toBe(s.receita);
  });

  it("o Codex aparece como o plano do ChatGPT; as outras IAs, com o modelo", () => {
    expect(rotuloDoMotor("codex", "padrão")).toBe("ChatGPT (seu plano)");
    expect(rotuloDoMotor("openrouter", "openrouter/free")).toBe("OpenRouter · openrouter/free");
  });

  it("colar qualquer chave: o painel reconhece de qual IA ela é", () => {
    expect(detectarProvedor("gsk_abc123").provedor).toBe("groq");
    expect(detectarProvedor("AIzaSyTeste").provedor).toBe("gemini");
    expect(detectarProvedor("sk-ant-xyz").aviso).toMatch(/Anthropic/);
    expect(detectarProvedor("nada-a-ver")).toEqual({});
  });
});
