/**
 * Etapa 31: os cartões de operação. Cada uso de ferramenta vira um cartão com o tipo, o estado e
 * os detalhes; o de agora (executando, esperando você) fica no fim e vira o gravado.
 */
import { describe, expect, it } from "vitest";
import { cartaoAoVivo, cartaoDoUso, cartoesDaEtapa, contarEstados, nomeDaOperacao, tipoDaOperacao } from "../src/index";

const uso = (texto: string, dados: Record<string, unknown>, id = "e1") => ({ id, em: "2026-12-08T10:00:00.000Z", tipo: "ferramenta" as const, texto, dados });

describe("o cartão de um uso gravado", () => {
  it("concluído, com o tipo, a IA, o arquivo e os parâmetros nos detalhes", () => {
    const c = cartaoDoUso(
      uso("Salvou ~/Trabalho/resumo.md", {
        ferramenta: "salvar_arquivo",
        caminho: "~/Trabalho/resumo.md",
        arquivo: "/home/x/Trabalho/resumo.md",
        ok: true,
        via: "Groq · llama",
        parametros: '{\n  "caminho": "resumo.md"\n}',
        permissao: { resposta: "antes" },
      }),
    );
    expect(c).toMatchObject({
      tipo: "arquivos",
      estado: "concluido",
      nome: "Salvar arquivo",
      resumo: "Salvou ~/Trabalho/resumo.md",
      alvo: "~/Trabalho/resumo.md",
      via: "Groq · llama",
      arquivo: "/home/x/Trabalho/resumo.md",
      permissao: "Seguiu pela aprovação de antes",
      aberto: false,
    });
    expect(c.detalhes).toEqual([{ rotulo: "Parâmetros", texto: '{\n  "caminho": "resumo.md"\n}' }]);
  });

  it("o diff da edição e a saída do comando vão para os detalhes; testes têm tipo próprio", () => {
    const editou = cartaoDoUso(uso("Editou ~/app/a.ts\n- velho\n+ novo", { ferramenta: "editar_codigo", ok: true }));
    expect(editou.resumo).toBe("Editou ~/app/a.ts");
    expect(editou.detalhes[0]).toEqual({ rotulo: "Diff", texto: "- velho\n+ novo" });
    const testes = cartaoDoUso(uso("Rodou `npm test` (saída 1)", { ferramenta: "terminal", ok: true, saida: "1 failed" }));
    expect(testes).toMatchObject({ tipo: "testes", detalhes: [{ rotulo: "Saída", texto: "1 failed" }] });
    expect(cartaoDoUso(uso("Rodou `ls` (deu certo)", { ferramenta: "terminal", ok: true })).tipo).toBe("terminal");
  });

  it("falhou, cancelado (a pessoa negou) e bloqueado (a política)", () => {
    expect(cartaoDoUso(uso("Não existe: x.md", { ferramenta: "ler_arquivo", ok: false }))).toMatchObject({ estado: "falhou", aberto: true });
    expect(cartaoDoUso(uso("A pessoa não permitiu", { ferramenta: "enviar_email", ok: false, permissao: { resposta: false } }))).toMatchObject({
      estado: "cancelado",
      permissao: "Você não permitiu",
    });
    expect(cartaoDoUso(uso("E-mail está bloqueado", { ferramenta: "enviar_email", ok: false, bloqueada: true })).estado).toBe("bloqueado");
  });

  it("os nomes das ferramentas de fora", () => {
    expect(nomeDaOperacao("google__gmail__send_message")).toBe("Gmail · send_message");
    expect(nomeDaOperacao("mcp__notion__buscar_pagina")).toBe("notion · buscar_pagina");
    expect(tipoDaOperacao("mcp__notion__buscar_pagina")).toBe("integracao");
    expect(tipoDaOperacao("pedir_ajuda")).toBe("delegacao");
  });
});

describe("o cartão de agora", () => {
  const base = { via: "Groq", desde: "2026-12-08T10:01:00.000Z" };

  it("esperando você: aberto, com o que vai acontecer e o porquê", () => {
    const c = cartaoAoVivo({
      ...base,
      fase: "permissao",
      frase: "Dot quer rodar um comando em ~/app",
      pedido: { ferramenta: "terminal", caminho: "~/app", motivo: "fora da lista segura", detalhe: "$ npm test" },
    });
    expect(c).toMatchObject({ id: "vivo", estado: "aguardando_aprovacao", tipo: "testes", aberto: true, alvo: "~/app" });
    expect(c?.detalhes.map((d) => d.rotulo)).toEqual(["O que vai acontecer", "Por que pergunta"]);
  });

  it("executando, preparando (o que sai do hub) e nada quando só pensa", () => {
    expect(cartaoAoVivo({ ...base, fase: "ferramenta", ferramenta: "ler_arquivo", frase: "Lendo a.xlsx" })?.estado).toBe("executando");
    expect(cartaoAoVivo({ ...base, fase: "ferramenta", ferramenta: "enviar_email", frase: "Preparando o e-mail" })?.estado).toBe("preparando");
    expect(cartaoAoVivo({ ...base, fase: "delegando", frase: "Pedindo ajuda ao Byte" })).toMatchObject({ tipo: "delegacao", estado: "executando" });
    expect(cartaoAoVivo({ ...base, fase: "pensando", frase: "Pensando" })).toBeUndefined();
  });

  it("a lista: os gravados na ordem e o de agora no fim; a contagem por estado", () => {
    const eventos = [
      uso("Leu a.xlsx", { ferramenta: "ler_arquivo", ok: true }, "e1"),
      { id: "n1", em: base.desde, tipo: "nota" as const, texto: "uma nota", dados: {} },
      uso("Não existe", { ferramenta: "ler_arquivo", ok: false }, "e2"),
    ];
    const lista = cartoesDaEtapa(eventos, { ...base, fase: "ferramenta", ferramenta: "salvar_arquivo", frase: "Salvando" });
    expect(lista.map((c) => [c.id, c.estado])).toEqual([
      ["e1", "concluido"],
      ["e2", "falhou"],
      ["vivo", "executando"],
    ]);
    expect(contarEstados(lista)).toEqual({ concluido: 1, falhou: 1, executando: 1 });
  });
});
