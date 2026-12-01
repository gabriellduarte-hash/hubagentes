// O site público do hubagentes (GitHub Pages, D47): só a política de privacidade e os termos do
// beta, convertidos de docs/ com o mesmo Markdown dos e-mails do hub. O workflow "paginas"
// publica a pasta site/. Endereço: https://gabriellduarte-hash.github.io/hubagentes/
//   npx tsx scripts/paginas.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { markdownParaHtml, VERSAO } from "../pacotes/nucleo/src/index";

export const BASE_DO_SITE = "https://gabriellduarte-hash.github.io/hubagentes";
const raiz = join(import.meta.dirname, "..");
const saida = join(raiz, "site");

const PAGINAS = [
  { de: "docs/privacidade.md", para: "privacidade.html", titulo: "Política de privacidade" },
  { de: "docs/termos-do-beta.md", para: "termos.html", titulo: "Termos do beta" },
];

/** Os links entre os dois textos viram os endereços publicados. */
const comLinks = (md: string) =>
  md.replace(/\]\(privacidade\.md\)/g, `](${BASE_DO_SITE}/privacidade.html)`).replace(/\]\(termos-do-beta\.md\)/g, `](${BASE_DO_SITE}/termos.html)`);

/**
 * Junta as linhas quebradas de um mesmo parágrafo ou item (o Markdown dos docs quebra em ~100
 * colunas), para a página não quebrar no meio da frase.
 */
function juntarLinhas(md: string): string {
  const saida: string[] = [];
  for (const linha of md.split("\n")) {
    const anterior = saida.at(-1);
    const novoBloco = /^\s*([-*+] |\d+\. |#|>|\||```)/.test(linha) || !linha.trim();
    // Linhas de cabeçalho seguidas ("**Versão:** …" e "**Contato:** …") ficam separadas.
    const cabecalho = /^\*\*[^*]+:\*\*/.test(linha) && /^\*\*[^*]+:\*\*/.test(anterior ?? "");
    if (anterior !== undefined && anterior.trim() && !novoBloco && !cabecalho && !/^\s*(#|```|\|)/.test(anterior)) {
      saida[saida.length - 1] = `${anterior.replace(/\s+$/, "")} ${linha.trim()}`;
    } else {
      saida.push(linha);
    }
  }
  return saida.join("\n");
}

const escapar = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

const pagina = (titulo: string, corpo: string) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapar(titulo)} · hubagentes</title>
<style>
  :root { color-scheme: light dark; --texto: #1d1d1b; --fundo: #faf9f6; --suave: #6b6a65; }
  @media (prefers-color-scheme: dark) { :root { --texto: #ecebe6; --fundo: #161615; --suave: #a3a29c; } }
  body { margin: 0; background: var(--fundo); color: var(--texto); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 42rem; margin: 0 auto; padding: 32px 16px 64px; overflow-wrap: anywhere; }
  a { color: inherit; }
  code { font-size: 0.92em; }
  footer { margin-top: 40px; color: var(--suave); font-size: 14px; }
</style>
</head>
<body>
<main>
${corpo}
<footer>hubagentes ${escapar(VERSAO)} · <a href="${BASE_DO_SITE}/">início</a> · <a href="${BASE_DO_SITE}/privacidade.html">privacidade</a> · <a href="${BASE_DO_SITE}/termos.html">termos do beta</a></footer>
</main>
</body>
</html>
`;

mkdirSync(saida, { recursive: true });
for (const p of PAGINAS) {
  writeFileSync(join(saida, p.para), pagina(p.titulo, markdownParaHtml(comLinks(juntarLinhas(readFileSync(join(raiz, p.de), "utf8"))))));
}
// A página inicial (D52): o que o Google pede para a tela de permissão: o nome do app, o que ele
// faz, por que pede dados do Google e o link para a política de privacidade.
const inicio = `# hubagentes

O hubagentes é um app para o seu computador (Windows e Linux): uma equipe de agentes de IA que faz
tarefas de escritório por você (resumir documentos, montar planilhas, pesquisar, escrever
e-mails), sob as suas permissões. Ele está em beta fechado (versão ${VERSAO}).

## Como ele usa a sua conta Google

O hubagentes pede ao Google só duas coisas:

- **Enviar e-mails em seu nome** (\`gmail.send\`): para mandar, pela sua conta do Gmail, os e-mails que você mesmo confirma no app. Cada envio mostra o destinatário, o assunto e o anexo, e só sai depois do seu clique.
- **O endereço da sua conta**: para mostrar qual conta está conectada.

Ele **não lê** a sua caixa de entrada, não guarda os seus e-mails e não envia nada para servidores do hubagentes: o acesso fica no cofre do seu computador, e "Desconectar" pede ao Google para cancelá-lo. O uso dessas informações segue a [Política de Dados do Usuário dos Serviços de API do Google](https://developers.google.com/terms/api-services-user-data-policy), incluindo os requisitos de Uso Limitado.

## Links

- [Política de privacidade](${BASE_DO_SITE}/privacidade.html)
- [Termos do beta](${BASE_DO_SITE}/termos.html)

Contato: [gabrielduarty@hotmail.com](mailto:gabrielduarty@hotmail.com)`;
writeFileSync(join(saida, "index.html"), pagina("hubagentes", markdownParaHtml(juntarLinhas(inicio))));
console.log(`Site montado em ${saida}: index.html, ${PAGINAS.map((p) => p.para).join(", ")}.`);
