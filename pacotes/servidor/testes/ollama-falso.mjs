// Ollama de mentira para o teste no navegador (porta do 1º argumento, padrão 4398). Responde à
// API nativa (versão, modelos, capacidades, download com progresso) e ao formato OpenAI (/v1)
// que o hub usa para conversar. O "modelo" chama ler_arquivo no anexo do pedido e depois
// entrega um resumo dizendo o que leu. Nunca use a porta do Ollama de verdade (11434).
import { createServer } from "node:http";

const porta = Number(process.argv[2] ?? 4398);
// D53: onde o cenário dos posts de Natal salva o arquivo (a pasta dos resultados do hub de teste).
const pastaDosPosts = process.argv[3];
const IMAGEM = (cor) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${cor}"/><circle cx="200" cy="150" r="70" fill="#fff" opacity=".35"/></svg>`;
const POSTS = [
  "Referências de posts de Natal:",
  "",
  `1. **Post da ceia**: mesa posta com luzes quentes e a marca no guardanapo. [Ver no Instagram](https://www.instagram.com/p/exemplo1) ![ceia](http://127.0.0.1:${porta}/img/ceia.svg)`,
  `2. **Post do presente**: caixa embrulhada com o produto em destaque. https://br.pinterest.com/pin/exemplo2 ![presente](http://127.0.0.1:${porta}/img/presente.svg)`,
  `3. **Post da árvore**: árvore montada com os produtos da loja. [Referência no Behance](https://www.behance.net/gallery/exemplo3) ![arvore](http://127.0.0.1:${porta}/img/arvore.svg)`,
  "",
  "> Copy sugerida: Neste Natal, o presente é estar junto.",
].join("\n");
const modelos = new Map(); // nome -> tamanho
const json = (res, corpo, status = 200) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(corpo));
};
const ler = (req) =>
  new Promise((ok) => {
    let t = "";
    req.on("data", (d) => (t += d));
    req.on("end", () => ok(t ? JSON.parse(t) : {}));
  });

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const corpo = req.method === "POST" ? await ler(req) : {};
  if (url.pathname === "/api/version") return json(res, { version: "0.13.0-falso" });
  if (url.pathname.startsWith("/img/")) {
    const cor = { "/img/ceia.svg": "#b8453a", "/img/presente.svg": "#2f6f4f", "/img/arvore.svg": "#c58b2a" }[url.pathname] ?? "#777";
    res.writeHead(200, { "Content-Type": "image/svg+xml" });
    return res.end(IMAGEM(cor));
  }
  if (url.pathname === "/api/tags") return json(res, { models: [...modelos].map(([name, size]) => ({ name, size })) });
  if (url.pathname === "/api/show") return json(res, { capabilities: ["completion", "tools"] });
  if (url.pathname === "/api/pull") {
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    const total = 2_500_000_000;
    res.write(`${JSON.stringify({ status: "pulling manifest" })}\n`);
    for (let i = 1; i <= 10; i++) {
      await new Promise((r) => setTimeout(r, 250));
      res.write(`${JSON.stringify({ status: "pulling abc", digest: "abc", total, completed: (total * i) / 10 })}\n`);
    }
    modelos.set(corpo.model, total);
    res.end(`${JSON.stringify({ status: "verifying sha256 digest" })}\n${JSON.stringify({ status: "success" })}\n`);
    return;
  }
  if (url.pathname === "/v1/models") return json(res, { data: [...modelos.keys()].map((id) => ({ id })) });
  if (url.pathname === "/v1/chat/completions") {
    const sistema = corpo.messages.find((m) => m.role === "system")?.content ?? "";
    const resultados = corpo.messages.filter((m) => m.role === "tool").map((m) => m.content);
    const anexo = /A pessoa anexou "([^"]+)"/.exec(sistema)?.[1];
    const pedido = corpo.messages.find((m) => m.role === "user")?.content ?? "";
    const etapa = sistema.includes("## Ferramentas");
    let mensagem;
    if (sistema.includes("Você monta o ROTEIRO") && sistema.includes("A equipe (id:") && /papel A4/i.test(pedido)) {
      // D38, no automático: a IA divide pela equipe; pesquisa e planilha não dependem uma da outra.
      const roteiro = {
        titulo: "Compra de papel A4",
        etapas: [
          { tipo: "fazer", descricao: "Pesquisar o preço do papel A4", cargo: "pesquisador", depende_de: [] },
          { tipo: "fazer", descricao: "Montar a planilha do consumo do mês", cargo: "analista-dados", depende_de: [] },
          { tipo: "fazer", descricao: "Recomendar quanto comprar", cargo: "estrategista", depende_de: [1, 2] },
        ],
        quando: { tipo: "agora" },
        duvidas: [],
      };
      return json(res, { model: corpo.model, choices: [{ message: { role: "assistant", content: JSON.stringify(roteiro) } }] });
    }
    // Etapa 27: a mensagem que continua a conversa chega com o resultado anterior no pedido.
    if (etapa && pedido.includes("## Conversa até aqui") && !sistema.includes("Você monta o ROTEIRO")) {
      const anterior = /Resultado:\n([^\n]+)/.exec(pedido)?.[1] ?? "";
      const curta = anterior.replace(/\*\*/g, "").split(/[.:]/)[0]?.trim() || "o resultado anterior";
      mensagem = { role: "assistant", content: `**Versão curta:** ${curta}. (Continuei a conversa: usei o resultado da execução anterior.)` };
      if (corpo.stream) {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        for (const pedaco of mensagem.content.match(/[\s\S]{1,12}/g) ?? [""]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pedaco } }] })}\n\n`);
        return res.end("data: [DONE]\n\n");
      }
      return json(res, { model: corpo.model, choices: [{ message: mensagem }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
    }
    // As etapas do pedido do papel demoram um pouco: dá para ver duas rodando ao mesmo tempo.
    if (/papel A4/i.test(pedido) && sistema.includes("## Ferramentas")) await new Promise((r) => setTimeout(r, 4000));
    // D53: os posts de Natal: salva o arquivo (pede permissão), depois escreve devagar (o rastro ao vivo).
    if (/posts de natal/i.test(pedido) && etapa && !sistema.includes("Você monta o ROTEIRO")) {
      const salvar = corpo.tools?.find((t) => t.function.name === "salvar_arquivo");
      if (salvar && pastaDosPosts && !resultados.length) {
        mensagem = { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "salvar_arquivo", arguments: JSON.stringify({ caminho: `${pastaDosPosts}/posts-de-natal.md`, conteudo: POSTS }) } }] };
      } else {
        mensagem = { role: "assistant", content: POSTS };
      }
      if (corpo.stream) {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        for (const pedaco of (mensagem.content ?? "").match(/[\s\S]{1,10}/g) ?? []) {
          await new Promise((r) => setTimeout(r, 120));
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pedaco } }] })}\n\n`);
        }
        if (mensagem.tool_calls) {
          await new Promise((r) => setTimeout(r, 1500));
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: mensagem.tool_calls.map((c, index) => ({ index, ...c })) } }] })}\n\n`);
        }
        return res.end("data: [DONE]\n\n");
      }
      return json(res, { model: corpo.model, choices: [{ message: mensagem }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
    }
    // Etapa 15: na tarefa de um projeto, atualiza o estado e propõe uma decisão; depois entrega.
    if (sistema.includes("## O projeto:") && corpo.tools?.some((t) => t.function.name === "atualizar_projeto") && !sistema.includes("Você monta o ROTEIRO")) {
      const chamadas = [
        { documento: "estado", conteudo: "# Estado atual\n\n## Em andamento\n\n- Catálogo de produtos revisado\n\n## Próximos passos\n\n- Fotos novas" },
        { documento: "decisao", titulo: "Catálogo em planilha única", conteudo: "Todos os produtos ficam numa planilha só, com o preço em R$.", motivo: "evitar dois catálogos" },
      ];
      const proxima = chamadas[resultados.length];
      mensagem = proxima
        ? { role: "assistant", content: null, tool_calls: [{ id: `p${resultados.length}`, type: "function", function: { name: "atualizar_projeto", arguments: JSON.stringify(proxima) } }] }
        : {
            role: "assistant",
            content:
              "Revisei o catálogo, atualizei o estado do projeto e propus a decisão da planilha única.\n\n## Registro da etapa\n- Mudou: catálogo revisado\n- Arquivos: ESTADO_ATUAL.md\n- Testes: conferi os preços\n- Pendências: fotografar os produtos novos",
          };
      if (corpo.stream) {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        for (const pedaco of (mensagem.content ?? "").match(/[\s\S]{1,12}/g) ?? [""]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pedaco } }] })}\n\n`);
        if (mensagem.tool_calls) res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: mensagem.tool_calls.map((c, index) => ({ index, ...c })) } }] })}\n\n`);
        return res.end("data: [DONE]\n\n");
      }
      return json(res, { model: corpo.model, choices: [{ message: mensagem }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
    }
    if (sistema.includes("Você monta o ROTEIRO")) {
      // Como uma IA: entende o pedido em etapas e pergunta o que ficou em aberto.
      const para = pedido.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [];
      const anexos = /Arquivos anexados ao pedido: (?!nenhum)/.test(sistema);
      const roteiro = {
        titulo: "Resumo do documento e envio",
        etapas: [
          { tipo: "fazer", descricao: anexos ? "Resumir o documento anexado" : "Fazer o que foi pedido" },
          ...(para.length ? [{ tipo: "enviar_email", descricao: "Enviar o resumo por e-mail", para }] : []),
        ],
        quando: { tipo: "agora" },
        duvidas: anexos && para.length && !/anex|original/i.test(pedido) ? ["Anexar também o arquivo original no e-mail?"] : [],
      };
      return json(res, { model: corpo.model, choices: [{ message: { role: "assistant", content: JSON.stringify(roteiro) } }] });
    }
    // Etapa 13: com a integração de aviso instalada, o "modelo" avisa a equipe pela ferramenta dela.
    const aviso = corpo.tools?.find((t) => /^ext__.*__enviar_aviso$/.test(t.function.name));
    if (aviso && etapa && /avise a equipe/i.test(pedido)) {
      mensagem = resultados.length
        ? { role: "assistant", content: `Avisei a equipe pelo webhook. A extensão respondeu: ${resultados[0]}` }
        : { role: "assistant", content: null, tool_calls: [{ id: "a1", type: "function", function: { name: aviso.function.name, arguments: JSON.stringify({ texto: "O relatório de vendas saiu." }) } }] };
    } else if (corpo.tools?.length && !resultados.length && (anexo || !etapa)) {
      // Como um modelo pequeno: tenta abrir o arquivo pelo nome (ou, no teste de conexão, chama a 1ª ferramenta).
      const nome = anexo ? "ler_arquivo" : corpo.tools[0].function.name;
      mensagem = { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: nome, arguments: JSON.stringify(anexo ? { caminho: anexo } : {}) } }] };
    } else {
      const viu = sistema.includes("não procure esses arquivos nas pastas") ? "As instruções disseram que o anexo já está no material." : "";
      // Como no teste do Gabriel: pediu e-mail, o "modelo" diz que enviou sem usar a ferramenta.
      const inventa = /envie por e-?mail/i.test(pedido) ? "\n\n**Observação:** O email foi enviado conforme instruído." : "";
      // D44: o pedido da planilha de pedidos (o teste do Gabriel no Windows) devolve uma tabela.
      const tabela = "| Data do pedido | Pedidos não faturados | Valor vendido |\n|---|---|---|\n| 25/11/2026 | 36 | R$ 20.915,89 |\n| 24/11/2026 | 24 | R$ 15.664,85 |";
      mensagem = {
        role: "assistant",
        content: etapa && /n[ãa]o faturados/i.test(pedido) ? tabela : etapa ? `**Resumo${anexo ? ` do ${anexo}` : ""}:** a loja tem problemas de estoque e atendimento. ${viu}${inventa}` : "pronto",
      };
    }
    if (corpo.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const texto = mensagem.content ?? "";
      for (const pedaco of texto.match(/[\s\S]{1,12}/g) ?? [""]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pedaco } }] })}\n\n`);
      if (mensagem.tool_calls) res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: mensagem.tool_calls.map((c, index) => ({ index, ...c })) } }] })}\n\n`);
      return res.end("data: [DONE]\n\n");
    }
    return json(res, { model: corpo.model, choices: [{ message: mensagem }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  json(res, { error: "não existe" }, 404);
}).listen(porta, "127.0.0.1", () => console.log(`ollama-falso em http://127.0.0.1:${porta}`));
