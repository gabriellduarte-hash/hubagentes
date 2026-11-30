import { gerarXlsx } from "@hubagentes/nucleo";
import { describe, expect, it } from "vitest";
import { pastaTemporaria } from "./apoio";
import { executarFerramenta } from "../src/caixa";
import { consultarDados, montarBanco, tabelasDoArquivo } from "../src/dados";
import { criarPermissoes } from "../src/permissoes";
import { buscarNaTavily, buscarNaWeb, esquecerBuscas, enderecoInterno, lerPagina, resultadosDoDuckDuckGo } from "../src/web";

const csv = new TextEncoder().encode("produto;valor;desconto\nCaderno;R$ 1.840,00;10%\nLápis;R$ 90,50;0%\nCaderno;R$ 200,00;5%\n");

describe("consultar dados (etapa 6)", () => {
  it("CSV com valores brasileiros vira tabela com números; SQL soma de verdade", () => {
    const banco = montarBanco(tabelasDoArquivo("vendas.csv", csv));
    expect(consultarDados(banco)).toMatch(/Tabela "dados": 3 linhas\.\nColunas: produto \(texto\), valor \(número\), desconto \(número\)/);
    const r = consultarDados(banco, "SELECT produto, SUM(valor) AS total FROM dados GROUP BY produto ORDER BY total DESC");
    expect(r).toContain("| Caderno | 2040 |");
    expect(r).toContain("| Lápis | 90.5 |");
  });

  it("planilha .xlsx: cada aba vira uma tabela", () => {
    const xlsx = gerarXlsx([
      { nome: "Vendas", linhas: [["Mês", "Total"], ["Jan", "R$ 100,00"], ["Fev", "R$ 150,00"]] },
      { nome: "Custos", linhas: [["Item", "Valor"], ["Aluguel", "R$ 80,00"]] },
    ]);
    const banco = montarBanco(tabelasDoArquivo("contas.xlsx", xlsx));
    expect(consultarDados(banco, 'SELECT SUM(total) AS t FROM vendas')).toContain("| 250 |");
    expect(consultarDados(banco, "SELECT item FROM custos")).toContain("| Aluguel |");
  });

  it("só consulta: nada de mudar os dados, uma consulta por vez", () => {
    const banco = montarBanco(tabelasDoArquivo("vendas.csv", csv));
    expect(() => consultarDados(banco, "DELETE FROM dados")).toThrow(/Só dá para consultar/);
    expect(() => consultarDados(banco, "SELECT 1; DROP TABLE dados")).toThrow(/uma consulta por vez/);
    expect(() => consultarDados(banco, "SELECT coluna_que_nao_existe FROM dados")).toThrow(/As tabelas são/);
  });
});

describe("web (etapa 6)", () => {
  it("reconhece endereços internos (rede local, o próprio computador, metadados de nuvem)", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.20.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:192.168.0.1"]) {
      expect(enderecoInterno(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "142.250.79.46", "2606:4700::6810:84e5"]) expect(enderecoInterno(ip), ip).toBe(false);
  });

  it("ler_pagina recusa o próprio computador e redirecionamento para a rede local", async () => {
    await expect(lerPagina("http://localhost:4321/api/espaco")).rejects.toThrow(/próprio computador/);
    await expect(lerPagina("http://192.168.0.1/")).rejects.toThrow(/rede local/);
    const buscar = (async (url: URL) =>
      String(url).includes("publico")
        ? new Response(null, { status: 302, headers: { location: "http://10.0.0.1/admin" } })
        : new Response("segredo", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    const resolver = async () => [{ address: "93.184.216.34" }];
    await expect(lerPagina("https://publico.exemplo/", { buscar, resolver })).rejects.toThrow(/rede local/);
  });

  it("ler_pagina tira o texto do HTML", async () => {
    const buscar = (async () =>
      new Response("<html><head><style>x{}</style></head><body><h1>Papel A4</h1><p>R$ 22,50 o pacote</p><script>alert(1)</script></body></html>", {
        headers: { "content-type": "text/html; charset=utf-8" },
      })) as unknown as typeof fetch;
    const r = await lerPagina("https://loja.exemplo/papel", { buscar, resolver: async () => [{ address: "93.184.216.34" }] });
    expect(r.texto).toContain("Papel A4");
    expect(r.texto).toContain("R$ 22,50 o pacote");
    expect(r.texto).not.toContain("alert");
  });

  it("buscar_web pela Tavily (opcional): resultados e chave recusada", async () => {
    const pedidos: unknown[] = [];
    const buscar = (async (_url: string, init: RequestInit) => {
      pedidos.push(JSON.parse(String(init.body)));
      return Response.json({ answer: "Cerca de R$ 25.", results: [{ title: "Loja", url: "https://loja.exemplo", content: "Papel A4 por R$ 24,90" }] });
    }) as unknown as typeof fetch;
    const r = await buscarNaTavily("preço papel A4", "tvly-x", buscar);
    expect(r).toEqual({ resposta: "Cerca de R$ 25.", resultados: [{ titulo: "Loja", url: "https://loja.exemplo", trecho: "Papel A4 por R$ 24,90" }] });
    expect(pedidos[0]).toMatchObject({ query: "preço papel A4", max_results: 5 });
    const recusa = (async () => new Response("no", { status: 401 })) as unknown as typeof fetch;
    await expect(buscarNaTavily("x", "errada", recusa)).rejects.toThrow(/não aceitou a chave/);
  });
});

/** Uma página de resultados do DuckDuckGo (HTML simples), com um anúncio e um link embrulhado. */
const PAGINA_DDG = `<html><body>
<div class="result results_links results_links_deep result--ad ">
  <h2 class="result__title"><a rel="nofollow" class="result__a" href="https://duckduckgo.com/y.js?ad_domain=loja.exemplo&amp;u3=x">Anúncio</a></h2>
  <a class="result__snippet" href="https://duckduckgo.com/y.js?x">Compre já</a>
</div>
<div class="result results_links results_links_deep web-result ">
  <h2 class="result__title"><a rel="nofollow" class="result__a" href="https://www.papelaria.exemplo/a4">Resma de papel A4 &amp; 500 folhas</a></h2>
  <a class="result__snippet" href="https://www.papelaria.exemplo/a4">Resma <b>A4</b> por R$ 24,90 &mdash; frete grátis</a>
</div>
<div class="result results_links results_links_deep web-result ">
  <h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fpreco.exemplo%2Fpapel&amp;rut=abc">Preço médio do papel</a></h2>
  <a class="result__snippet" href="x">Média de R$ 26</a>
</div>
</body></html>`;

describe("busca na web sem conta (D41)", () => {
  it("lê os resultados do DuckDuckGo, sem os anúncios, com o endereço de verdade", () => {
    expect(resultadosDoDuckDuckGo(PAGINA_DDG)).toEqual([
      { titulo: "Resma de papel A4 & 500 folhas", url: "https://www.papelaria.exemplo/a4", trecho: "Resma A4 por R$ 24,90 — frete grátis" },
      { titulo: "Preço médio do papel", url: "https://preco.exemplo/papel", trecho: "Média de R$ 26" },
    ]);
  });

  it("com a Tavily sem chave desligada, busca pelo DuckDuckGo; a mesma consulta logo depois sai da memória", async () => {
    esquecerBuscas();
    process.env.HUBAGENTES_TAVILY_SEM_CHAVE = "0";
    const pedidos: { url: string; corpo: string; agente: string | null }[] = [];
    const buscar = (async (url: string, init: RequestInit) => {
      pedidos.push({ url: String(url), corpo: String(init.body), agente: new Headers(init.headers).get("User-Agent") });
      return new Response(PAGINA_DDG, { status: 200, headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const r = await buscarNaWeb("preço papel A4", { buscar });
    expect(r).toMatchObject({ fonte: "DuckDuckGo", resultados: [{ url: "https://www.papelaria.exemplo/a4" }, { url: "https://preco.exemplo/papel" }] });
    expect(r.aviso).toBeUndefined();
    expect(pedidos[0]!.url).toMatch(/\/html\/$/);
    expect(new URLSearchParams(pedidos[0]!.corpo).get("q")).toBe("preço papel A4");
    expect(pedidos[0]!.agente).toBe("hubagentes (agente de pesquisa)");
    await buscarNaWeb("Preço  papel A4 ", { buscar });
    expect(pedidos).toHaveLength(1);
    delete process.env.HUBAGENTES_TAVILY_SEM_CHAVE;
  });

  it("D44: sem a conta, a busca vai pela Tavily sem chave; se ela chegar ao limite, pelo DuckDuckGo", async () => {
    esquecerBuscas();
    const cabecalhos: Headers[] = [];
    const semChave = (async (url: string, init: RequestInit) => {
      cabecalhos.push(new Headers(init.headers));
      return String(url).includes("/search") ? Response.json({ results: [{ title: "Loja", url: "https://loja.exemplo", content: "Resma A4 por R$ 24,90" }] }) : new Response("?", { status: 500 });
    }) as unknown as typeof fetch;
    expect(await buscarNaWeb("preço papel A4", { buscar: semChave })).toMatchObject({ fonte: "Tavily (sem conta)", resultados: [{ trecho: "Resma A4 por R$ 24,90" }] });
    expect(cabecalhos[0]!.get("X-Tavily-Access-Mode")).toBe("keyless");
    expect(cabecalhos[0]!.get("Authorization")).toBeNull();
    const noLimite = (async (url: string) =>
      String(url).includes("/search") ? new Response("Keyless limit reached. Get a free API key at app.tavily.com.", { status: 429 }) : new Response(PAGINA_DDG, { status: 200 })) as unknown as typeof fetch;
    const r = await buscarNaWeb("outra busca", { buscar: noLimite });
    expect(r.fonte).toBe("DuckDuckGo");
    expect(r.aviso).toMatch(/Tavily sem conta chegou ao limite.*DuckDuckGo/);
  });

  it("com a Tavily: vai por ela; se ela falhar, cai no DuckDuckGo e diz por quê", async () => {
    esquecerBuscas();
    const tavily = (async (url: string) =>
      String(url).includes("/search") ? Response.json({ results: [{ title: "T", url: "https://t.exemplo", content: "c" }] }) : new Response("?", { status: 500 })) as unknown as typeof fetch;
    expect(await buscarNaWeb("x", { chave: "tvly-x", buscar: tavily })).toMatchObject({ fonte: "Tavily", resultados: [{ url: "https://t.exemplo" }] });
    const semCota = (async (url: string) =>
      String(url).includes("/search") ? new Response("", { status: 432 }) : new Response(PAGINA_DDG, { status: 200 })) as unknown as typeof fetch;
    const r = await buscarNaWeb("y", { chave: "tvly-x", buscar: semCota });
    expect(r.fonte).toBe("DuckDuckGo");
    expect(r.aviso).toMatch(/buscas grátis da Tavily acabaram.*DuckDuckGo/);
  });

  it("DuckDuckGo pedindo pausa: o erro diz para tentar depois e que a Tavily é opcional", async () => {
    esquecerBuscas();
    const pausa = (async () => new Response("", { status: 202 })) as unknown as typeof fetch;
    await expect(buscarNaWeb("z", { buscar: pausa })).rejects.toThrow(/pediu uma pausa.*Tavily \(opcional, grátis\)/);
    esquecerBuscas();
    const bloqueio = (async () => new Response("<html>anomaly detected, please solve the challenge</html>", { status: 200 })) as unknown as typeof fetch;
    await expect(buscarNaWeb("w", { buscar: bloqueio })).rejects.toThrow(/pediu uma pausa/);
    esquecerBuscas();
    const vazia = (async () => new Response('<div class="no-results">No results.</div>', { status: 200 })) as unknown as typeof fetch;
    expect(await buscarNaWeb("asdfqwer", { buscar: vazia })).toMatchObject({ fonte: "DuckDuckGo", resultados: [] });
  });

  it("a ferramenta buscar_web funciona sem chave e diz na conversa por onde buscou", async () => {
    esquecerBuscas();
    process.env.HUBAGENTES_TAVILY_SEM_CHAVE = "0";
    const buscar = (async () => new Response(PAGINA_DDG, { status: 200 })) as unknown as typeof fetch;
    const feito = await executarFerramenta("buscar_web", { consulta: "preço papel A4" }, {
      permissoes: criarPermissoes(pastaTemporaria(), pastaTemporaria()),
      perguntar: async () => false,
      web: { chaveBusca: () => undefined, buscar },
    });
    expect(feito.resumo).toBe('Buscou na web pelo DuckDuckGo: "preço papel A4" (2 resultados)');
    expect(feito.paraModelo).toContain("busca pelo DuckDuckGo");
    expect(feito.paraModelo).toContain("https://www.papelaria.exemplo/a4");
    delete process.env.HUBAGENTES_TAVILY_SEM_CHAVE;
  });
});
