import { describe, expect, it } from "vitest";
import { dizQueEnviouEmail, emailDaSaida, emailsDoPedido, markdownParaHtml, markdownParaTexto, montarPedido, tituloDoMarkdown } from "../src/index";

/** O começo da entrega do teste do Gabriel (2026-11-28), com o mesmo jeito de escrever. */
const ENTREGA = `**Resumo do Documento - Estudo de Caso: Loja de Calçados Passo Certo**  
A Loja Passo Certo enfrenta desafios de gestão.  

**Perguntas e Respostas:**  
1. **Princípios Ágeis para Comunicação e Adaptação:**  
   - **Transparência e Colaboração:** Compartilhar informações em tempo real.  
   - **Iteração Contínua:** Revisar processos regularmente.  

2. **Metodologia Mais Adequada:**  
   - **Kanban:** Ideal para organizar fluxos de trabalho.`;

describe("e-mail a partir do Markdown da entrega (D36)", () => {
  it("o texto puro sai sem asteriscos, com listas legíveis", () => {
    const t = markdownParaTexto(ENTREGA);
    expect(t).not.toContain("**");
    expect(t.split("\n")[0]).toBe("Resumo do Documento - Estudo de Caso: Loja de Calçados Passo Certo");
    expect(t).toContain("1. Princípios Ágeis para Comunicação e Adaptação:");
    expect(t).toContain("   • Transparência e Colaboração: Compartilhar informações em tempo real.");
    expect(markdownParaTexto("# Título\n\nUm *destaque* e `código`.\n\n---\n\n[site](https://x.com)")).toBe("Título\n\nUm destaque e código.\n\nsite (https://x.com)");
  });

  it("o HTML tem negrito, listas aninhadas e escapa o que vier de fora", () => {
    const h = markdownParaHtml(ENTREGA);
    expect(h).toContain("<strong>Resumo do Documento - Estudo de Caso: Loja de Calçados Passo Certo</strong>");
    expect(h).toMatch(/<ol[^>]*><li[^>]*><strong>Princípios Ágeis para Comunicação e Adaptação:<\/strong><ul[^>]*><li[^>]*><strong>Transparência e Colaboração:<\/strong> Compartilhar/);
    expect(h).toMatch(/<\/ul><\/li><li[^>]*><strong>Metodologia Mais Adequada:<\/strong>/);
    expect(markdownParaHtml("<script>alert(1)</script> & [x](javascript:alert(1))")).not.toMatch(/<script>|href="javascript/);
    expect(markdownParaHtml("**a**\n\n- b", { email: false })).toBe("<p><strong>a</strong></p>\n<ul><li>b</li></ul>");
    expect(markdownParaHtml("| A | B |\n|---|---|\n| 1 | 2 |")).toMatch(/<table[^>]*><tr><th[^>]*>A<\/th><th[^>]*>B<\/th><\/tr><tr><td[^>]*>1<\/td>/);
  });

  it("o resultado por e-mail: assunto do conteúdo, nada sobre tarefa ou agentes", () => {
    const r = emailDaSaida({ rotulo: "Resultado", formato: "texto", conteudo: ENTREGA }, "Pedidos para Dot", "a@b.com")!;
    expect(r.email.assunto).toBe("Resumo do Documento - Estudo de Caso: Loja de Calçados Passo Certo");
    expect(r.email.corpo).not.toMatch(/Pedidos para Dot|Segue o resultado da tarefa|\*\*/);
    expect(r.email.html).toContain("<strong>");
    expect(tituloDoMarkdown("")).toBeUndefined();
    expect(tituloDoMarkdown("ok")).toBeUndefined();
    // Primeira linha longa, como no teste no navegador: vale o negrito do começo.
    expect(tituloDoMarkdown("**Resumo do Estudo de Caso.docx:** a loja tem problemas de estoque e atendimento. As instruções disseram que o anexo já está no material.")).toBe("Resumo do Estudo de Caso.docx");
    expect(tituloDoMarkdown("A loja tem problemas. E mais coisas.")).toBe("A loja tem problemas. E mais coisas");
    expect(tituloDoMarkdown(`${"palavra ".repeat(30)}fim`)).toMatch(/^palavra( palavra)+…$/);
    // O nome da tarefa nunca vira assunto: sem título, vale o rótulo do resultado.
    expect(emailDaSaida({ rotulo: "Resultado", formato: "texto", conteudo: "x" }, "Pedidos para Dot", "a@b.com")!.email.assunto).toBe("Resultado");
  });
});

describe("destino e envio de verdade (D36)", () => {
  it("os e-mails do pedido vêm do que a pessoa escreveu, não do anexo", () => {
    const material = "Resuma e envie para Fulano@Empresa.com.br.\n\n### Arquivo anexado: contrato.docx\n\nContato: outro@fornecedor.com";
    expect(emailsDoPedido(material)).toEqual(["fulano@empresa.com.br"]);
    expect(emailsDoPedido("sem endereço")).toEqual([]);
  });

  it("reconhece quando o texto diz que um e-mail foi enviado (e não as ressalvas)", () => {
    expect(dizQueEnviouEmail("**Email Enviado para a@b.com:**")).toBe(true);
    expect(dizQueEnviouEmail("O email foi enviado conforme instruído.")).toBe(true);
    expect(dizQueEnviouEmail("Enviei o e-mail para a diretoria.")).toBe(true);
    expect(dizQueEnviouEmail("O e-mail não foi enviado: falta conectar a conta.")).toBe(false);
    expect(dizQueEnviouEmail("Rascunho do e-mail a ser enviado:")).toBe(false);
    expect(dizQueEnviouEmail("Resumo do estudo de caso.")).toBe(false);
  });

  it("toda etapa pede a entrega limpa, sem relato do processo nem [Seu Nome]", () => {
    const p = montarPedido({ tarefa: "Resuma", entradas: [], ajustes: [], checklist: [] }).texto;
    expect(p).toContain("Entregue só o resultado pedido, do jeito que ele vai ser usado.");
    expect(p).toContain("[Seu Nome]");
  });
});
