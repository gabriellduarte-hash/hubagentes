/**
 * Etapa 36 (§5.3 do plano da v0.5): o que o pedido precisa, conferido antes de mostrar o plano.
 * Para cada necessidade, nesta ordem:
 * 1. uma IA conectada faz sozinha, com as ferramentas dela (§5.2);
 * 2. o hub tem a ferramenta;
 * 3. a conexão existe, mas falta entrar: o plano mostra o "Conectar" (e-mail, Google, Notion, Slack
 *    ou um servidor MCP que pede login);
 * 4. não existe: o plano diz o que falta e o caminho (uma extensão ou um servidor MCP de fora).
 *
 * As necessidades saem das palavras do pedido e das etapas do plano, sem IA: o mesmo pedido dá
 * sempre a mesma conferência, e ela aparece junto com o plano simples, na hora.
 */
import { ORDEM_PROVEDORES, type Provedor } from "./ia";
import { nomeDaIa } from "./colaboracao";
import type { Roteiro } from "./esquema";
import { adaptadorDaIa, FERRAMENTAS_PROPRIAS, type FerramentaPropria } from "./motor";

/** O que o hub sabe das conexões na hora de conferir (a tela monta pelo /api/conexoes). */
export interface ConexoesDoPlano {
  /** As IAs conectadas. */
  ias: readonly Provedor[];
  /** A conta de e-mail para enviar (SMTP ou o Google). */
  email: boolean;
  /** O Google (Gmail, Agenda, Drive) pelos servidores oficiais (D64). */
  google: boolean;
  /** Os servidores MCP de fora: o nome e se já responde (false: pede login). */
  mcp?: Readonly<Record<string, boolean>>;
  /** Os nomes das outras ferramentas (das extensões e dos servidores MCP), para achar quem cobre um serviço. */
  outras?: readonly string[];
  /** O app imprime PDF (só o app do HUD de Criação). Sem saber, conta que sim. */
  pdf?: boolean;
}

/** Como a necessidade fica resolvida. */
export type SituacaoDaNecessidade = "ia" | "hub" | "conectar" | "falta";

/** O botão "Conectar" do plano: qual conexão ele abre. */
export type AlvoDeConexao = "email" | "google" | "notion" | "slack" | `mcp:${string}`;

export interface NecessidadeDoPlano {
  /** "enviar_email", "drive", "notion", "fora:whatsapp"… */
  id: string;
  /** O que o pedido precisa, curto: "Enviar o e-mail". */
  descricao: string;
  situacao: SituacaoDaNecessidade;
  /** Quem resolve, nas situações "ia" e "hub", numa frase curta: "o Claude Code pesquisa sozinho". */
  quem?: string;
  /** Na situação "conectar": a conexão que o botão abre. */
  conectar?: AlvoDeConexao;
  /** O que acontece se começar sem resolver (nas situações "conectar" e "falta"). */
  semIsso?: string;
  /** Na situação "falta": o caminho para resolver. */
  caminho?: string;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Só o que a pessoa escreveu (sem o texto dos arquivos anexados). */
const textoDaPessoa = (pedido: string) => {
  const corte = pedido.search(/^### Arquivo( anexado)?:/m);
  return (corte >= 0 ? pedido.slice(0, corte) : pedido).trim();
};

/** Verbos de mexer num serviço (não só escrever sobre ele): "publique no Instagram", "mande no WhatsApp". */
const MEXER =
  "(?:publi\\w*|postar|poste|postem|envi\\w*|mand\\w*|dispar\\w*|respond\\w*|ler|leia|le|busqu\\w*|buscar|baix\\w*|atualiz\\w*|abr[ai]\\w*|coloc\\w*|coloqu\\w*|registr\\w*|lanc\\w*|sincroniz\\w*|integr\\w*|conect\\w*|acess\\w*|verifi\\w*|monitor\\w*|acompanh\\w*|pux\\w*|pegu\\w*|pegar|import\\w*|export\\w*|adicion\\w*|avis\\w*|notifi\\w*|compartilh\\w*|agend\\w*|salv\\w*|guard\\w*|suba|subir)";

const mexeEm = (texto: string, servico: string) => new RegExp(`\\b${MEXER}\\b(?:\\s+\\S+){0,6}?\\s+${servico}\\b`).test(texto);

/** Os serviços que o hub ainda não tem. `sempre`: qualquer menção já é usar o serviço (um card no Trello). */
const DE_FORA: readonly { chave: string; nome: string; termo: string; sempre?: boolean }[] = [
  { chave: "whatsapp", nome: "WhatsApp", termo: "whats\\s?app|zap" },
  { chave: "telegram", nome: "Telegram", termo: "telegram" },
  { chave: "teams", nome: "Microsoft Teams", termo: "(?:microsoft\\s+)?teams" },
  { chave: "discord", nome: "Discord", termo: "discord" },
  { chave: "instagram", nome: "Instagram", termo: "instagram|insta" },
  { chave: "facebook", nome: "Facebook", termo: "facebook" },
  { chave: "linkedin", nome: "LinkedIn", termo: "linkedin" },
  { chave: "tiktok", nome: "TikTok", termo: "tik\\s?tok" },
  { chave: "youtube", nome: "YouTube", termo: "youtube" },
  { chave: "trello", nome: "Trello", termo: "trello", sempre: true },
  { chave: "jira", nome: "Jira", termo: "jira", sempre: true },
  { chave: "asana", nome: "Asana", termo: "asana", sempre: true },
  { chave: "clickup", nome: "ClickUp", termo: "click\\s?up", sempre: true },
  { chave: "hubspot", nome: "HubSpot", termo: "hubspot", sempre: true },
  { chave: "salesforce", nome: "Salesforce", termo: "salesforce", sempre: true },
  { chave: "pipedrive", nome: "Pipedrive", termo: "pipedrive", sempre: true },
  { chave: "airtable", nome: "Airtable", termo: "airtable", sempre: true },
  { chave: "zendesk", nome: "Zendesk", termo: "zendesk", sempre: true },
  { chave: "dropbox", nome: "Dropbox", termo: "dropbox", sempre: true },
  { chave: "onedrive", nome: "OneDrive", termo: "one\\s?drive", sempre: true },
  { chave: "sharepoint", nome: "SharePoint", termo: "sharepoint", sempre: true },
  { chave: "shopify", nome: "Shopify", termo: "shopify", sempre: true },
];

const LER_EMAIL =
  /\b(caixa de entrada|inbox|e-?mails? (recebidos|que (chegaram|recebi|chegou))|(leia|ler|le|olhe|veja|resuma|resumir|responda|responder|separe|triagem d[eo]s?|classifique|organize)\s+(os |meus |o |as |minhas )?(ultimos |novos )?(e-?mails?|mensagens do gmail)|(no|do|meu) gmail)\b/;
const AGENDA = /\b(google agenda|google calendar|calendario|minha agenda|(marc|agend)\w* (uma |a )?reunia|eventos? da (minha )?agenda)/;
const DRIVE =
  /(docs\.google\.com|drive\.google\.com|\bdrive:\s*[\w-]{10,}|\bgoogle drive\b|\b(no|do|meu|pelo) drive\b|\bplanilhas? do google\b|\bgoogle (planilhas|sheets|docs|documentos)\b|\bdocumentos? do google\b)/;
const ESCREVER_PLANILHA_GOOGLE =
  /\b(atualiz|preench|escrev|edit|lanc|registr|adicion|coloc|coloqu|inser|anot|grav|salv)\w*\b(?:\s+\S+){0,8}?\s+(na |a |nas |as )?(planilhas? do google|google (planilhas|sheets))\b/;
const WEB = /\b(pesquis(e|ar|a na|em|ando)\b|na internet|na web|noticias|busqu\w* (na|pela) (internet|web)|concorrentes)/;
const GRAFICO = /\bgrafic/;
const PDF = /\b(pdf|apresentac\w*|slides?)\b/;
const PLANILHA = /(\bplanilhas?\b|\.xlsx\b|\.csv\b|\bexcel\b)/;
const CODIGO = /\b(codigo|script|repositorio|bug|refator\w*|commit|testes automatizados)\b/;
const ENVIAR_EMAIL = /\b(envi\w*|mand\w*|encaminh\w*|dispar\w*)\b[^.!?\n]{0,60}\be-?mail/;

/** A primeira IA conectada (na ordem do hub) com esta ferramenta própria. */
function iaCom(ias: readonly Provedor[], propria: FerramentaPropria): Provedor | undefined {
  return ORDEM_PROVEDORES.find((p) => ias.includes(p) && FERRAMENTAS_PROPRIAS[adaptadorDaIa(p)].includes(propria));
}

const CAMINHO_DE_FORA = (nome: string) =>
  `Instale uma extensão que fale com o ${nome} (página Extensões) ou adicione o servidor MCP do ${nome} em Ferramentas › Servidores MCP de fora.`;

/**
 * As necessidades do pedido, conferidas (§5.3). Devolve só o que o pedido usa; um pedido que só
 * escreve um texto não precisa de nada e devolve a lista vazia.
 */
export function conferirNecessidades(roteiro: Roteiro, pedido: string, conexoes: ConexoesDoPlano): NecessidadeDoPlano[] {
  const texto = semAcento([textoDaPessoa(pedido), ...roteiro.etapas.map((e) => e.descricao)].join("\n"));
  const lista: NecessidadeDoPlano[] = [];
  const mcp = conexoes.mcp ?? {};
  const outras = (conexoes.outras ?? []).map(semAcento);

  // Enviar e-mail: a conta de e-mail do hub (SMTP ou o Google).
  if (roteiro.etapas.some((e) => e.tipo === "enviar_email") || ENVIAR_EMAIL.test(texto)) {
    lista.push(
      conexoes.email
        ? { id: "enviar_email", descricao: "Enviar o e-mail", situacao: "hub", quem: "o hub envia pela sua conta, e cada envio pede o seu clique" }
        : {
            id: "enviar_email",
            descricao: "Enviar o e-mail",
            situacao: "conectar",
            conectar: "email",
            semIsso: "o e-mail fica pronto como rascunho, para você enviar.",
          },
    );
  }

  // O Google (Gmail, Agenda, Drive): uma conexão só.
  const google = (id: string, descricao: string, semIsso: string) =>
    lista.push(
      conexoes.google
        ? { id, descricao, situacao: "hub", quem: "o hub usa o seu Google" }
        : { id, descricao, situacao: "conectar", conectar: "google", semIsso },
    );
  if (LER_EMAIL.test(texto)) google("ler_email", "Ler os e-mails do Gmail", "a IA não lê a sua caixa de entrada; cole os e-mails no pedido.");
  if (AGENDA.test(texto)) google("agenda", "Usar a Agenda do Google", "a IA não vê nem marca eventos na sua agenda.");
  if (DRIVE.test(texto)) google("drive", "Ler do Google Drive", "a IA não abre o arquivo do Drive; baixe e anexe ao pedido.");
  if (ESCREVER_PLANILHA_GOOGLE.test(texto)) {
    lista.push({
      id: "planilha_google",
      descricao: "Escrever na planilha do Google",
      situacao: "falta",
      semIsso: "a planilha do Google não muda.",
      caminho:
        "Escrever no Google Planilhas ainda não dá (vem depois). Por enquanto, o hub lê a planilha pelo link e salva o resultado em .xlsx nos Resultados, para você subir no Drive.",
    });
  }

  // Notion e Slack: os servidores oficiais, com o login da pessoa (D81).
  for (const [nome, titulo, termo] of [
    ["notion", "Notion", /\bnotion\b/],
    ["slack", "Slack", /\bslack\b/],
  ] as const) {
    if (!termo.test(texto)) continue;
    lista.push(
      mcp[nome]
        ? { id: nome, descricao: `Usar o ${titulo}`, situacao: "hub", quem: `o hub usa o seu ${titulo}` }
        : {
            id: nome,
            descricao: `Usar o ${titulo}`,
            situacao: "conectar",
            conectar: nome,
            semIsso: nome === "slack" ? "a IA entrega o texto, e você posta no Slack." : "a IA entrega o texto, e você cola no Notion.",
          },
    );
  }

  // Pesquisar na web: a IA que pesquisa sozinha, senão a busca do hub (sem conta).
  if (WEB.test(texto)) {
    const ia = iaCom(conexoes.ias, "web");
    lista.push(
      ia
        ? { id: "web", descricao: "Pesquisar na web", situacao: "ia", quem: `o ${nomeDaIa(ia)} pesquisa sozinho` }
        : { id: "web", descricao: "Pesquisar na web", situacao: "hub", quem: "o hub pesquisa, sem precisar de conta" },
    );
  }

  // Planilha do computador, gráfico e PDF: as ferramentas de escritório do hub (D87).
  if (PLANILHA.test(texto) && !lista.some((n) => n.id === "drive")) {
    lista.push({ id: "planilha", descricao: "Ler a planilha e calcular", situacao: "hub", quem: "o hub lê de novo a cada vez" });
  }
  if (GRAFICO.test(texto)) lista.push({ id: "grafico", descricao: "Fazer o gráfico", situacao: "hub", quem: "o hub desenha a partir de uma tabela ou planilha" });
  if (PDF.test(texto)) {
    lista.push(
      conexoes.pdf === false
        ? {
            id: "pdf",
            descricao: "Montar o PDF",
            situacao: "falta",
            semIsso: "o resultado sai em .docx.",
            caminho: "O PDF sai no app do HUD de Criação. Abra o pedido pelo app, ou peça em .docx (o Word salva como PDF).",
          }
        : { id: "pdf", descricao: "Montar o PDF", situacao: "hub", quem: "o hub monta, com os gráficos" },
    );
  }

  // Código: a IA que edita e roda comandos sozinha, senão as ferramentas de código do hub.
  if (CODIGO.test(texto)) {
    const ia = iaCom(conexoes.ias, "terminal");
    lista.push(
      ia
        ? { id: "codigo", descricao: "Mexer no código", situacao: "ia", quem: `o ${nomeDaIa(ia)} edita e roda comandos sozinho` }
        : { id: "codigo", descricao: "Mexer no código", situacao: "hub", quem: "o hub edita numa pasta de código liberada" },
    );
  }

  // Os serviços que o hub não tem: uma extensão ou um servidor MCP de fora pode cobrir.
  for (const s of DE_FORA) {
    const termo = `(?:${s.termo})`;
    const usa = s.sempre ? new RegExp(`\\b${termo}\\b`).test(texto) : mexeEm(texto, termo);
    if (!usa) continue;
    const servidor = Object.keys(mcp).find((n) => semAcento(n).includes(s.chave));
    const descricao = `Usar o ${s.nome}`;
    if (servidor && mcp[servidor]) lista.push({ id: `fora:${s.chave}`, descricao, situacao: "hub", quem: `pelo servidor MCP ${servidor}` });
    else if (servidor) {
      lista.push({ id: `fora:${s.chave}`, descricao, situacao: "conectar", conectar: `mcp:${servidor}`, semIsso: `a IA não usa o ${s.nome}.` });
    } else if (outras.some((o) => o.includes(s.chave))) lista.push({ id: `fora:${s.chave}`, descricao, situacao: "hub", quem: "por uma extensão instalada" });
    else {
      lista.push({
        id: `fora:${s.chave}`,
        descricao,
        situacao: "falta",
        semIsso: `a IA entrega o texto, e você leva ao ${s.nome}.`,
        caminho: `O hub ainda não fala com o ${s.nome}. ${CAMINHO_DE_FORA(s.nome)}`,
      });
    }
  }
  return lista;
}

/** O que precisa da pessoa antes de começar (conectar ou o que falta). */
export const pendenciasDoPlano = (lista: readonly NecessidadeDoPlano[]) => lista.filter((n) => n.situacao === "conectar" || n.situacao === "falta");
