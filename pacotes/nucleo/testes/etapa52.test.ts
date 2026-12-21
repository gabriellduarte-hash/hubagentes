/**
 * D115: o que o teste do beta.11 mostrou. O comando como a pessoa lê, os caminhos que ele usa, a
 * etapa que não foi concluída, o histórico com a causa, o log inteiro, os links de arquivo e os
 * números com ponto decimal.
 */
import { describe, expect, it } from "vitest";
import {
  caminhosDoComando,
  comandoLimpo,
  type DadosDoEventoDaSessao,
  dadosDaTabela,
  type EventoDaSessao,
  execucoesDaSessao,
  gerarXlsx,
  historicoEmTexto,
  iasDoPlano,
  instrucoesDaEtapa,
  instrucoesDaSessao,
  leitorDaColuna,
  lerEntrega,
  logDaSessao,
  markdownParaHtml,
  markdownParaTexto,
  mudancasDaEtapa,
  pedidoDaEtapa,
  pedidoDaPropria,
  type PlanoDaSessao,
  resumoDoComando,
  riscoDoComando,
  separarArquivos,
  tentativaAnterior,
  textoDoXlsx,
  usoDaPropria,
} from "../src";

const PS = String.raw`"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command`;

describe("D115: o comando como a pessoa lê", () => {
  it("sem o terminal em volta (PowerShell, bash, cmd), e o resto como veio", () => {
    expect(comandoLimpo(`${PS} 'npm test'`)).toBe("npm test");
    expect(comandoLimpo(`${PS} "Get-Content \\"a b.csv\\" | Select -First 3"`)).toBe('Get-Content "a b.csv" | Select -First 3');
    expect(comandoLimpo("powershell.exe -NoProfile -ExecutionPolicy Bypass -Command Get-ChildItem -Force")).toBe("Get-ChildItem -Force");
    expect(comandoLimpo(`${PS} '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; python gerar.py'`)).toBe("python gerar.py");
    expect(comandoLimpo("/bin/bash -lc 'cat vendas.csv | head'")).toBe("cat vendas.csv | head");
    expect(comandoLimpo(`bash -lc 'echo '"'"'oi'"'"''`)).toBe("echo 'oi'");
    expect(comandoLimpo(["bash", "-lc", "npm run build"])).toBe("npm run build");
    expect(comandoLimpo(["C:\\Windows\\System32\\cmd.exe", "/d", "/c", "dir /b"])).toBe("dir /b");
    expect(comandoLimpo("cmd /c dir")).toBe("dir");
    // O que não é um terminal, um script em arquivo, ou aspas sem fechar: fica como veio.
    for (const c of ["npm test", "git commit -m 'bash -c x'", "bash instalar.sh", "powershell -File gerar.ps1", "python -c 'print(1)'"]) expect(comandoLimpo(c)).toBe(c);
    expect(comandoLimpo(`${PS} 'sem fechar`)).toBe("'sem fechar");
  });

  it("numa linha, com a conta do resto; um script aparece pelo programa que o roda", () => {
    expect(resumoDoComando("npm test")).toEqual({ linha: "npm test", mais: 0 });
    expect(resumoDoComando("cd x\nnpm i\n\nnpm test")).toEqual({ linha: "cd x", mais: 2 });
    expect(resumoDoComando(`${PS} "@'\nimport csv\nprint(1)\n'@ | python -"`)).toEqual({ linha: "python -", mais: 3 });
    expect(resumoDoComando("python3 - <<'EOF'\nimport csv\nprint(1)\nEOF")).toEqual({ linha: "python3 -", mais: 3 });
    expect(resumoDoComando("x".repeat(400)).linha).toHaveLength(160);
  });

  it("o cartão: a linha curta, o comando inteiro guardado e a saída", () => {
    const u = usoDaPropria("codex.comando", { command: `${PS} "@'\nprint(1)\n'@ | python -"`, acoes: [{ tipo: "outro" }] }, { ok: true, resultado: "1" });
    expect(u).toMatchObject({ equivalente: "terminal", resumo: "Rodou `python -` (+2 linhas)", detalhe: "@'\nprint(1)\n'@ | python -", saida: "1" });
    // Um comando de uma linha não repete nada no detalhe.
    expect(usoDaPropria("codex.comando", { command: `${PS} 'npm test'` }, { ok: true })).toEqual({ equivalente: "terminal", resumo: "Rodou `npm test`", alvo: undefined });
  });

  it("os caminhos que ele usa, para ver se sai da pasta", () => {
    expect(caminhosDoComando(String.raw`Copy-Item "C:\Users\ana\Meus Docs\a.xlsx" -Destination D:\copia`)).toEqual([String.raw`C:\Users\ana\Meus Docs\a.xlsx`, String.raw`D:\copia`]);
    expect(caminhosDoComando("cat ~/notas.txt ../fora.md $HOME/x && ls /mnt/dados")).toEqual(["~/notas.txt", "../fora.md", "~/x", "/mnt/dados"]);
    expect(caminhosDoComando(String.raw`Get-Content $env:USERPROFILE\a.txt, %USERPROFILE%\b.txt`)).toEqual([String.raw`~\a.txt`, String.raw`~\b.txt`]);
    // Endereços da web, opções e contas não são caminhos.
    for (const c of ["curl https://exemplo.com/a/b", "npm run build -- --base=./x", "python gerar.py 10000", "echo 10/2", "git log HEAD..main"]) expect(caminhosDoComando(c), c).toEqual([]);
  });

  it("o que sai do computador é diferente do que só mexe na pasta", () => {
    for (const c of ["git push", "npm publish", "gh pr create --fill", "sudo ls", "curl -X POST https://x.com -d @a.csv", "curl -F arq=@a https://x.com", "Invoke-RestMethod https://x.com -Method Post -Body $b", "Send-MailMessage -To a@b.c", "python -c 'import smtplib'"])
      expect(riscoDoComando(c)?.sai, c).toBe(true);
    for (const c of ["git commit -m x", "rm -rf build"]) expect(riscoDoComando(c)?.sai, c).toBe(false);
    for (const c of ["curl https://x.com -o a.json", "curl -X POST http://localhost:3000/api -d '{}'", "Invoke-WebRequest https://x.com -OutFile a.zip", "npm install"]) expect(riscoDoComando(c), c).toBeUndefined();
    expect(pedidoDaPropria("codex.comando", { command: `${PS} 'git push'` })).toMatchObject({ servico: "git", detalhe: "$ git push", sai: true });
  });
});

const PLANO: PlanoDaSessao = {
  id: "p1",
  titulo: "Vendas",
  resumo: "Crio tudo.",
  estado: "aprovado",
  etapas: [
    { id: "e1", titulo: "Criar a planilha", descricao: "", depois_de: [], ia: "auto", modelo: "" },
    { id: "e2", titulo: "Gerar o PDF", descricao: "", depois_de: ["e1"], ia: "auto", modelo: "" },
    { id: "e3", titulo: "Enviar", descricao: "", depois_de: ["e2"], ia: "auto", modelo: "" },
  ],
};
const eventos = (...d: DadosDoEventoDaSessao[]): EventoDaSessao[] => d.map((e, i) => ({ ...e, id: `ev${i}`, seq: i + 1, em: new Date(Date.UTC(2026, 11, 19, 13, 0, i)).toISOString() }) as EventoDaSessao);
const mudancas = (copia: string) => ({ copia, pasta: "/p", antes: "a", depois: "b", total: 1, arquivos: [{ caminho: "vendas.csv", tipo: "criado" as const, mais: 10, menos: 0 }] });
const comFalha = eventos(
  { tipo: "voce", texto: "Crie a planilha e mande o PDF" },
  { tipo: "plano", via: "Codex", plano: PLANO },
  { tipo: "execucao", execucao: "x1", n: 1, plano: "p1", motivo: "voce" },
  { tipo: "etapa", execucao: "x1", etapa: "e1", provedor: "codex", modelo: "", via: "Codex" },
  { tipo: "entrega", execucao: "x1", etapa: "e1", texto: "Criei vendas.csv.", ms: 4000 },
  { tipo: "etapa", execucao: "x1", etapa: "e2", provedor: "codex", modelo: "", via: "Codex" },
  { tipo: "acao", execucao: "x1", etapa: "e2", resumo: "Rodou `python pdf.py`", equivalente: "terminal", ok: false, saida: "ValueError: could not convert string to float: '1.234,56'", detalhe: "python pdf.py\n# segunda linha" },
  { tipo: "pedido", pedido: "q1", execucao: "x1", etapa: "e2", verbo: "salvar em", caminho: "~/Área de Trabalho", motivo: "fica fora da pasta" },
  { tipo: "decisao", pedido: "q1", permitiu: false },
  { tipo: "falha", execucao: "x1", etapa: "e2", mensagem: "O PDF não saiu: formato dos números.", texto: "Deixei o rascunho.", mudancas: mudancas("c1") },
  { tipo: "fim", execucao: "x1", estado: "falhou", ms: 9000 },
);

describe("D115: a etapa que não foi concluída", () => {
  it("a marca da IA vira o que faltou; o texto fica", () => {
    expect(lerEntrega("Fiz o relatório.\n\n<nao_concluida>Faltou enviar: sem conta de e-mail.</nao_concluida>")).toEqual({ texto: "Fiz o relatório.", faltou: "Faltou enviar: sem conta de e-mail." });
    expect(lerEntrega("<não_concluída>sem rede").faltou).toBe("sem rede");
    expect(lerEntrega("## Etapa não concluída\n\nNão achei um conversor de PDF.").faltou).toBe("Não achei um conversor de PDF.");
    expect(lerEntrega("**Etapa não foi concluída:** sem conversor.").faltou).toBe("sem conversor.");
    expect(lerEntrega("Salvei relatorio.pdf. A etapa não concluída de ontem agora está feita.")).toEqual({ texto: "Salvei relatorio.pdf. A etapa não concluída de ontem agora está feita." });
  });

  it("o estado guarda a causa, o que a IA escreveu e as mudanças de cada tentativa", () => {
    const [x] = execucoesDaSessao(comFalha);
    expect(x!.etapas[1]).toMatchObject({ estado: "falhou", falha: expect.stringContaining("formato"), parcial: "Deixei o rascunho." });
    const deNovo = execucoesDaSessao([
      ...comFalha.slice(0, -1),
      ...eventos({ tipo: "etapa", execucao: "x1", etapa: "e2", provedor: "codex", modelo: "", via: "Codex" }, { tipo: "entrega", execucao: "x1", etapa: "e2", texto: "PDF pronto.", ms: 1, mudancas: mudancas("c2") }),
    ])[0]!.etapas[1]!;
    expect([deNovo.estado, deNovo.falha, deNovo.parcial]).toEqual(["feita", undefined, undefined]);
    expect(mudancasDaEtapa(deNovo).map((m) => m.copia)).toEqual(["c1", "c2"]);
  });

  it("o histórico leva a causa e o que a pessoa negou; a próxima tentativa sabe o erro", () => {
    const t = historicoEmTexto(comFalha);
    expect(t).toContain("Gerar o PDF (NÃO CONCLUÍDA): O PDF não saiu");
    expect(t).toContain("could not convert string to float");
    expect(t).toContain("Enviar (não rodou)");
    expect(t).toContain("A pessoa não permitiu: salvar em ~/Área de Trabalho");
    const tentativa = tentativaAnterior(comFalha, "x1", "e2");
    expect(tentativa).toMatchObject({ motivo: expect.stringContaining("formato"), erros: [expect.stringContaining("python pdf.py")] });
    expect(tentativaAnterior(comFalha, "x1", "e1")).toBeUndefined();
    expect(pedidoDaEtapa({ pedido: "x", plano: PLANO, etapa: PLANO.etapas[1]!, entregas: [], recados: [], tentativa })).toMatch(/tentativa anterior[\s\S]*could not convert[\s\S]*outro caminho/);
  });

  it("o espaço do histórico é em caracteres, do fim para o começo", () => {
    const longa = eventos(...Array.from({ length: 60 }, (_, i): DadosDoEventoDaSessao => ({ tipo: "voce", texto: `mensagem ${i} ${"x".repeat(100)}` })));
    expect(historicoEmTexto(longa)).not.toContain("ficaram de fora");
    const curto = historicoEmTexto(longa, 1_000);
    expect(curto).toMatch(/^\(\d+ mensagens antes desta parte ficaram de fora\)/);
    expect(curto).toContain("mensagem 59");
    expect(curto).not.toContain("mensagem 10 ");
    expect(curto.length).toBeLessThan(1_200);
  });

  it("o log tem tudo, sem cortar: os comandos, as saídas, os pedidos e os erros", () => {
    const log = logDaSessao({ titulo: "Vendas" }, comFalha, { versao: "1", pasta: "/p", fuso: "UTC" });
    for (const t of ["# Vendas", "## Você", "Crie a planilha e mande o PDF", "Etapa 2 (Gerar o PDF)", "# segunda linha", "could not convert string to float", "negado", "não concluída", "vendas.csv (criado, +10 −0)", "Fim da execução: falhou"]) expect(log).toContain(t);
  });
});

describe("D115: o que a IA recebe", () => {
  it("as ferramentas do hub no lugar de um conversor; sem conta, não finge que enviou", () => {
    const agora = new Date(2026, 11, 19);
    const com = instrucoesDaEtapa({ pasta: "/p", ferramentasDoHub: ["salvar_arquivo", "consultar_dados", "enviar_email"], propriasFerramentas: true, agora, pdf: true });
    expect(com).toContain("PDF, Word e Excel: use salvar_arquivo");
    expect(com).toContain("use enviar_email");
    expect(com).toContain("<nao_concluida>");
    const sem = instrucoesDaEtapa({ pasta: "/p", ferramentasDoHub: ["salvar_arquivo"], propriasFerramentas: true, agora, pdf: false });
    expect(sem).toContain("entregue .docx");
    expect(sem).toContain("falta conectar o e-mail");
    const base = { pasta: "/p", pastaEscolhida: false, ias: ["codex" as const], agora, podeLer: true };
    expect(instrucoesDaSessao({ ...base, email: false })).toContain("Nenhuma conta de e-mail está conectada");
    expect(instrucoesDaSessao({ ...base, email: true })).toContain("Há uma conta de e-mail conectada");
  });
});

describe("D115: os links para arquivos", () => {
  const painel = (md: string, arquivos?: ReadonlyMap<string, string>) => markdownParaHtml(md, { email: false, arquivos });

  it("um caminho do Windows com espaços e parênteses vira o botão do arquivo", () => {
    const html = painel(String.raw`[log_conversa_tarefa.txt](C:\Users\ana\Documents\quero gerar uma planilha… (b9757f)\log_conversa_tarefa.txt)`);
    expect(html).toContain(String.raw`data-arquivo="C:\Users\ana\Documents\quero gerar uma planilha… (b9757f)\log_conversa_tarefa.txt"`);
    expect(html).toContain(">log_conversa_tarefa.txt</button>");
    expect(html).not.toContain("](");
  });

  it("as outras formas: relativo, <…>, file://, com linha, imagem da pasta", () => {
    expect(painel("[r](relatorio.pdf)")).toContain('data-arquivo="relatorio.pdf"');
    expect(painel("[r](<minha pasta/r.pdf>)")).toContain('data-arquivo="minha pasta/r.pdf"');
    expect(painel("[r](file:///C:/Users/ana/r%20final.pdf)")).toContain('data-arquivo="C:/Users/ana/r final.pdf"');
    expect(painel("[a](src/a.ts:12)")).toContain('data-arquivo="src/a.ts"');
    expect(painel("![Vendas](graficos/v.svg)")).toContain('data-arquivo="graficos/v.svg"');
    // Um site continua um site; um alvo perigoso não vira nada.
    expect(painel("[s](https://exemplo.com/a_b__c__d)")).toBe('<p><a href="https://exemplo.com/a_b__c__d" target="_blank" rel="noopener noreferrer">s</a></p>');
    expect(painel("[x](javascript:alert(1))")).not.toMatch(/<(a|button)/);
    expect(painel('[x](a"onclick="y.txt)')).not.toContain('"onclick="');
  });

  it("um nome em código que é da conversa abre; os sublinhados ficam", () => {
    const daConversa = new Map([["log_final_v2.txt", "pasta/log_final_v2.txt"]]);
    expect(painel("Veja `log_final_v2.txt` e `npm test`.", daConversa)).toBe(
      '<p>Veja <code><button type="button" class="link-arquivo" data-arquivo="pasta/log_final_v2.txt" title="Abrir pasta/log_final_v2.txt">log_final_v2.txt</button></code> e <code>npm test</code>.</p>',
    );
    expect((painel("[`log_final_v2.txt`](log_final_v2.txt)", daConversa).match(/<button/g) ?? []).length).toBe(1);
    expect(painel("**Negrito** e __também__, mas a__b__c não.")).toBe("<p><strong>Negrito</strong> e <strong>também</strong>, mas a__b__c não.</p>");
  });

  it("o nome de um arquivo da conversa abre mesmo escrito sem marca, e só o nome inteiro", () => {
    const daConversa = new Map([
      ["vendas.csv", "vendas.csv"],
      ["graficos/total (1).svg", "graficos/total (1).svg"],
    ]);
    const abertos = (md: string) => [...painel(md, daConversa).matchAll(/data-arquivo="([^"]+)"[^>]*>([^<]+)/g)].map((m) => [m[1], m[2]]);
    expect(abertos("Criei vendas.csv e **graficos/total (1).svg**. Fim: vendas.csv.")).toEqual([
      ["vendas.csv", "vendas.csv"],
      ["graficos/total (1).svg", "graficos/total (1).svg"],
      ["vendas.csv", "vendas.csv"],
    ]);
    expect(abertos("Não é novas_vendas.csv, nem vendas.csv.bak, nem outra/vendas.csv, nem https://x.com/vendas.csv")).toEqual([]);
    expect(separarArquivos("Salvei vendas.csv na pasta.", daConversa)).toEqual([{ texto: "Salvei " }, { texto: "vendas.csv", arquivo: "vendas.csv" }, { texto: " na pasta." }]);
    expect(separarArquivos("Nada aqui.", new Map())).toEqual([{ texto: "Nada aqui." }]);
    // Num e-mail, o nome continua sendo só um nome.
    expect(markdownParaHtml("Criei vendas.csv", { arquivos: daConversa })).not.toContain("button");
  });

  it("no e-mail, só o nome: o caminho do computador não vai para quem recebe", () => {
    const md = String.raw`Segue [vendas.xlsx](C:\Users\ana\Meus Docs\vendas.xlsx).`;
    expect(markdownParaHtml(md)).toContain("Segue vendas.xlsx.");
    expect(markdownParaTexto(md)).toBe("Segue vendas.xlsx.");
  });
});

describe("D115: os números como estão no arquivo", () => {
  it("a coluna inteira diz se o ponto é decimal ou milhar", () => {
    const ler = (v: string[]) => v.map((x) => (leitorDaColuna(v).ler(x) as { numero?: number }).numero);
    expect(ler(["1234.56", "12.345", "8"])).toEqual([1234.56, 12.345, 8]);
    expect(ler(["1,234.56", "980.10"])).toEqual([1234.56, 980.1]);
    expect(ler(["1.234,56", "R$ 12,00"])).toEqual([1234.56, 12]);
    expect(ler(["1.840", "12.345"])).toEqual([1840, 12345]);
    expect(leitorDaColuna(["1.840", "12.345"]).ambigua).toBe(true);
    expect(leitorDaColuna(["1.840", "12.345,10"]).ambigua).toBe(false);
    expect(leitorDaColuna(["1.84", "abc"]).ler("1.84").tipo).toBe("texto");
  });

  it("a planilha do hub: ponto decimal vira número, e as datas voltam como datas", () => {
    const xlsx = gerarXlsx([{ nome: "V", cabecalho: true, linhas: [["data", "valor", "nome"], ["15/01/2026", "1234.56", "a"], ["16/01/2026", "12.345", "b"]] }]);
    expect(textoDoXlsx(xlsx)).toContain("| 2026-01-15 | 1234.56 | a |");
    expect(textoDoXlsx(xlsx, { virgula: true })).toContain("| 2026-01-16 | 12,345 | b |");
    expect(dadosDaTabela("| mês | total |\n|---|---|\n| jan | 1234.56 |\n| fev | 980.1 |").series[0]!.valores).toEqual([1234.56, 980.1]);
  });
});

describe("D116: a IA de cada etapa", () => {
  const etapa = (id: string, depois_de: string[], ia: "auto" | "claude_code" = "auto") => ({ id, titulo: id, descricao: "", depois_de, ia, modelo: "" });
  const quem = (etapas: ReturnType<typeof etapa>[], conectadas: ("codex" | "claude_code" | "openrouter" | "ollama")[]) =>
    [...iasDoPlano({ etapas }, { provedor: "codex", modelo: "gpt" }, conectadas)].map(([id, e]) => [id, e.provedor, e.modelo]);

  it("a escolhida no cartão vale só para aquela etapa; as outras ficam com a da conversa", () => {
    const pedido = [etapa("e1", []), etapa("e2", ["e1"], "claude_code"), etapa("e3", ["e1", "e2"]), etapa("e4", ["e3"])];
    expect(quem(pedido, ["openrouter", "ollama", "claude_code", "codex"])).toEqual([
      ["e1", "codex", "gpt"],
      ["e2", "claude_code", ""],
      ["e3", "codex", "gpt"],
      ["e4", "codex", "gpt"],
    ]);
  });

  it("as que rodam juntas se dividem, sem usar as IAs da nuvem", () => {
    const juntas = [etapa("e1", []), etapa("e2", []), etapa("e3", []), etapa("e4", ["e1", "e2", "e3"])];
    expect(quem(juntas, ["openrouter", "claude_code", "codex"]).map((e) => e[1])).toEqual(["codex", "claude_code", "codex", "codex"]);
    expect(iasDoPlano({ etapas: juntas }, { provedor: "codex", modelo: "" }, ["claude_code", "codex"]).get("e2")?.escolha).toContain("Codex, Claude Code");
    expect(quem(juntas, ["codex"]).map((e) => e[1])).toEqual(["codex", "codex", "codex", "codex"]);
    // D131: o painel e o servidor passam a mesma ordem (a de IAs), e é ela que decide quem ajuda.
    expect(quem(juntas, ["codex", "claude_code", "ollama"]).map((e) => e[1])).toEqual(["codex", "claude_code", "ollama", "codex"]);
    expect(quem(juntas, ["codex", "ollama", "claude_code"]).map((e) => e[1])).toEqual(["codex", "ollama", "claude_code", "codex"]);
  });
});
