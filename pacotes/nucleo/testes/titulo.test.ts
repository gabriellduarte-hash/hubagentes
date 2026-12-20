/** D118: os nomes curtos das conversas: pelas palavras do pedido, e depois pela IA. */
import { describe, expect, it } from "vitest";
import { nomeDaIaLimpo, nomeDoPedido, parcialVisivel, SEM_NOME, separarNome } from "../src";

describe("D118: o nome de uma conversa", () => {
  it.each([
    ["Quero um site simples para a padaria, com cardápio e horários.", "Site simples para a padaria"],
    ["Oi, por favor crie uma planilha de vendas fictícia e monte um relatório com os totais por mês.", "Planilha de vendas fictícia"],
    ["Faça um dashboard em HTML com as vendas, com filtros por loja e por mês.", "Dashboard em HTML"],
    ["Você pode me ajudar a montar um currículo?", "Currículo"],
    ["Preciso de um contrato de aluguel para um apartamento", "Contrato de aluguel para um apartamento"],
    ["Resuma o contrato anexado e liste os prazos.", "Resumo do contrato anexado"],
    ["Compare os três orçamentos de embalagem e salve uma tabela nos meus Documentos.", "Comparação dos três orçamentos de embalagem"],
    ["pesquisar preços de notebook até 4 mil", "Pesquisa de preços de notebook até 4 mil"],
    ["Pesquisa de preços", "Pesquisa de preços"],
    ["Lista de compras da semana", "Lista de compras da semana"],
    ["Analise vendas.xlsx e diga o que caiu", "Análise de vendas.xlsx"],
    ["Toda segunda às 8h, leia a planilha de vendas e compare com a semana anterior.", "Leitura da planilha de vendas"],
    ["De segunda a sexta às 7h, resuma os e-mails da noite", "Resumo dos e-mails da noite"],
    ["Todo dia às 9h resuma a planilha", "Resumo da planilha"],
    ["Quero que você olhe os orçamentos de embalagem e me diga qual compensa", "Orçamentos de embalagem"],
    ["Mude o título da página", "Mudança do título da página"],
    ["Transforme o PDF em planilha", "PDF em planilha"],
    ["Ajuste de estoque", "Ajuste de estoque"],
    ["Pesquise cursos de Python do iniciante ao avançado", "Pesquisa de cursos de Python"],
    ["Monte um relatório de vendas das lojas do Norte e do Sul", "Relatório de vendas das lojas"],
    ["O que é um CSV?", "CSV"],
    ["qual a capital da França?", "Capital da França"],
    ["\n# Crie uma planilha\nmais coisa", "Planilha"],
    ["x".repeat(100), `${"X".padEnd(43, "x")}…`],
    ["Oi", SEM_NOME],
    ["bom dia!", SEM_NOME],
    ["???", SEM_NOME],
  ])("%j vira %j", (pedido, nome) => expect(nomeDoPedido(pedido)).toBe(nome));

  it("um pedido longo para no limite, sem terminar numa palavra de ligação", () => {
    const nome = nomeDoPedido("Crie uma apresentação institucional completa para a diretoria da empresa sobre resultados");
    expect(nome.length).toBeLessThanOrEqual(44);
    expect(nome).toBe("Apresentação institucional completa");
  });

  it("o nome da IA perde o verbo, as aspas e o ponto; vazio não vale", () => {
    expect(nomeDaIaLimpo("Planilha de vendas")).toBe("Planilha de vendas");
    expect(nomeDaIaLimpo('"Criar a planilha de vendas."')).toBe("Planilha de vendas");
    expect(nomeDaIaLimpo("Enviar o relatório por e-mail")).toBe("Envio do relatório por e-mail");
    expect(nomeDaIaLimpo("Criar a planilha e o relatório")).toBe("Planilha e relatório");
    expect(nomeDaIaLimpo("dashboard com filtros")).toBe("Dashboard com filtros");
    expect(nomeDaIaLimpo(" ** ")).toBeUndefined();
  });

  it("a marca <nome> sai da resposta e dá o nome; sem ela, nada muda", () => {
    expect(separarNome("<nome>Receita de bolo</nome>\n\nBata os ovos.")).toEqual({ texto: "Bata os ovos.", nome: "Receita de bolo" });
    expect(separarNome("Bata os ovos.")).toEqual({ texto: "Bata os ovos." });
    expect(separarNome("<nome></nome>Oi!")).toEqual({ texto: "Oi!" });
    expect(separarNome("<nome>Bolo\nBata")).toEqual({ texto: "Bolo\nBata" });
  });

  it("enquanto a IA escreve, nem a marca nem o JSON do plano aparecem", () => {
    for (const p of ["<", "<no", "<nome>", "<nome>Receita de", "<nome>Receita</no", "<nome>Receita</nome>", "<pla"]) expect(parcialVisivel(p), p).toEqual({ texto: "", plano: false });
    expect(parcialVisivel("<nome>Receita</nome>\n\nBata os")).toEqual({ texto: "Bata os", plano: false });
    expect(parcialVisivel('Vou fazer assim:\n<plano>{"titulo":"V')).toEqual({ texto: "Vou fazer assim:", plano: true });
    expect(parcialVisivel("Se a < b, então")).toEqual({ texto: "Se a < b, então", plano: false });
  });
});
