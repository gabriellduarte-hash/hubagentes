/** Etapa 49 (D113): o cartão "Outro agente (ACP)" na página IAs. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CartaoIa } from "../src/componentes/PaginaMotores";
import { useMotores } from "../src/motores/conexoes";
import { conversaPorChat } from "../src/motores/provedores";

/**
 * O render do servidor lê o estado inicial do zustand (o "server snapshot"), não o atual: o teste
 * troca o estado inicial durante o render e devolve depois.
 */
function cartao(estado: Partial<ReturnType<typeof useMotores.getState>>): string {
  const inicial = useMotores.getInitialState();
  const antes = { modo: inicial.modo, conexoes: inicial.conexoes };
  Object.assign(inicial, estado);
  try {
    return renderToStaticMarkup(createElement(CartaoIa, { provedor: "acp", aberto: true, alternar: () => {} }));
  } finally {
    Object.assign(inicial, antes);
  }
}

describe("Etapa 49: conectar um agente ACP pelo painel", () => {

  it("com o hub: um campo de texto para o comando (não de senha) e o Conectar e testar", () => {
    const html = cartao({ modo: "hub", conexoes: {} });
    expect(html).toContain("Outro agente (ACP)");
    expect(html).toContain('aria-label="Comando do agente ACP"');
    expect(html).toMatch(/<input type="text"[^>]*aria-label="Comando do agente ACP"/);
    expect(html).toContain("O comando do agente no modo ACP");
    expect(html).toContain("Conectar e testar");
    expect(html).toContain("Sobre o ACP e os agentes");
    expect(html).not.toContain("Lembrar neste navegador");
  });

  it("sem o hub: avisa que precisa dele, sem campo", () => {
    const html = cartao({ modo: "navegador", conexoes: {} });
    expect(html).toContain("só funciona com o hub ligado");
    expect(html).not.toContain("Comando do agente ACP");
  });

  it("conectado: o comando fica guardado e o login é do próprio agente", () => {
    const html = cartao({ modo: "hub", conexoes: { acp: { desde: "2026-12-18T12:00:00.000Z", onde: "sistema" } } as never });
    expect(html).toContain("o comando no cofre do sistema e o login no próprio agente");
    expect(html).toContain("Desconectar");
  });

  it("faz a etapa inteira pelo laço dele, como o Codex: o roteiro fica o simples", () => {
    expect(conversaPorChat("acp")).toBe(false);
    expect(conversaPorChat("openrouter")).toBe(true);
  });
});
