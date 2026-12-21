/**
 * As IAs que fazem as etapas da equipe (D11, D25): um adaptador só para todos os provedores
 * que falam o formato de chat da OpenAI (/chat/completions).
 *
 * Roda igual no navegador e no hub (Node). Quem chama passa o `fetch`; o núcleo não chama
 * modelo nenhum por conta própria. As listas de modelos são lidas ao vivo, porque os
 * modelos (principalmente os grátis) mudam; o recomendado é escolhido por preferência
 * dentro do que existe hoje.
 */
import type { ProvedorMotor } from "./esquema";
import { NOME_DO_APP } from "./nome";

export type Provedor = ProvedorMotor;

export interface InfoProvedor {
  nome: string;
  /** Base do formato compatível com a OpenAI. */
  base: string;
  /**
   * oauth = login com a conta; chave = colar uma chave; local = sem chave (no computador);
   * codex = pelo Codex instalado (o hub abre o login do ChatGPT); app = um programa que a pessoa
   * instalou e em que ELA entrou (Claude Code, D39): o hub só confere; antigravity = o CLI do
   * Google (`agy`), com a conta Google da pessoa (Etapa 43, D104). Etapa 42: o hub instala os três.
   * acp = um agente que fala o ACP, pelo comando que a pessoa deu (Etapa 49, D113).
   */
  conecta: "oauth" | "chave" | "local" | "codex" | "app" | "antigravity" | "acp";
  /** assinatura = usa o plano da pessoa (ChatGPT, pelo Codex). */
  plano: "gratis" | "pago" | "local" | "assinatura";
  /** Aceita chamada direta do navegador (sem o hub). */
  navegador: boolean;
  /** Onde o usuário consegue a chave (ou instala, no caso local). */
  criarChave: string;
  /** Rótulo do botão que abre essa página. */
  rotuloCriar: string;
  /** Uma linha: para quem é. */
  resumo: string;
  /** Passo a passo para conseguir a chave, na ordem. */
  passos: string[];
  /** Como a chave costuma começar, para avisar quando colarem outra coisa. */
  prefixo?: string;
  limites: string;
  privacidade?: string;
  /** Um ajuste que a conta precisa para funcionar (ex.: privacidade do OpenRouter). */
  ajuste?: Ajuda;
  /** Preferência do modelo recomendado: id exato ou padrão, na ordem. */
  recomendados: (string | RegExp)[];
  /** Um modelo que não aparece na lista mas existe (ex.: o roteador grátis do OpenRouter). */
  modeloExtra?: { id: string; nome: string };
  /** Etapa 24: ainda em teste. O hub nunca escolhe sozinho; só quando a pessoa escolhe. */
  experimental?: boolean;
}

export interface Ajuda {
  texto: string;
  link?: string;
  rotulo?: string;
}

const PRIVACIDADE_OPENROUTER = "https://openrouter.ai/settings/privacy";

export const PROVEDORES: Record<Provedor, InfoProvedor> = {
  codex: {
    nome: "ChatGPT (Codex)",
    base: "",
    conecta: "codex",
    plano: "assinatura",
    navegador: false,
    criarChave: "https://developers.openai.com/codex/cli",
    rotuloCriar: "Como instalar o Codex",
    resumo: "Usa o seu plano do ChatGPT, pelo Codex instalado no seu computador.",
    passos: ["Clique em Instalar: o hub baixa o instalador oficial do Codex.", "Clique em Entrar e entre com a sua conta do ChatGPT no navegador."],
    limites: "Vale o limite do seu plano do ChatGPT.",
    recomendados: ["padrão"],
    modeloExtra: { id: "padrão", nome: "Modelo do seu plano" },
  },
  antigravity: {
    nome: "Antigravity (Google)",
    base: "",
    conecta: "antigravity",
    plano: "assinatura",
    navegador: false,
    criarChave: "https://antigravity.google/docs/cli",
    rotuloCriar: "Sobre o Antigravity CLI",
    resumo: "O Antigravity do Google, pelo agy (o CLI oficial), com a sua conta Google. Experimental.",
    passos: [
      "Clique em Instalar: o hub baixa o instalador oficial do Google.",
      "Clique em Entrar e entre com a sua conta Google no navegador. Se a página mostrar um código, cole no hub.",
    ],
    limites: "Vale a cota da sua conta Google no Antigravity.",
    privacidade: "A conversa de cada etapa fica no próprio Antigravity, para continuar quando você refaz a etapa.",
    recomendados: ["padrão"],
    modeloExtra: { id: "padrão", nome: "Modelo padrão do Antigravity" },
    experimental: true,
  },
  acp: {
    nome: "Outro agente (ACP)",
    base: "",
    conecta: "acp",
    plano: "assinatura",
    navegador: false,
    criarChave: "https://agentclientprotocol.com",
    rotuloCriar: "Sobre o ACP e os agentes",
    resumo: "Qualquer agente que fale o ACP (Agent Client Protocol), pelo comando dele. O login é do próprio agente. Experimental.",
    passos: [
      "Instale o agente e entre na conta dele pelo terminal, como ele ensina.",
      "Escreva o comando que abre o agente no modo ACP (o site dele diz qual é) e clique em Conectar e testar.",
    ],
    limites: "Vale o limite da conta do próprio agente.",
    privacidade: "O agente trabalha na pasta de trabalho do hub e pede permissão ao hub para mexer em arquivos, rodar comandos e abrir páginas. O que ele fizer sem pedir fica registrado na conversa, e o que ele mudar nos arquivos dá para desfazer.",
    recomendados: ["padrão"],
    modeloExtra: { id: "padrão", nome: "Modelo do próprio agente" },
    experimental: true,
  },
  claude_code: {
    nome: "Claude Code (seu plano)",
    base: "",
    conecta: "app",
    plano: "assinatura",
    navegador: false,
    criarChave: "https://code.claude.com/docs/en/quickstart",
    rotuloCriar: "Como instalar o Claude Code",
    resumo: "Usa o seu plano do Claude, pelo Claude Code. O login é do próprio Claude Code: o hub nunca vê a sua senha.",
    passos: [
      "Clique em Instalar: o hub baixa o instalador oficial do Claude Code.",
      "Clique em Entrar: o login abre no navegador. Se a página mostrar um código, cole no hub.",
    ],
    limites: "Vale o limite do seu plano do Claude.",
    recomendados: ["padrão"],
    modeloExtra: { id: "padrão", nome: "Modelo do seu plano" },
  },
  openrouter: {
    nome: "OpenRouter",
    base: "https://openrouter.ai/api/v1",
    conecta: "oauth",
    plano: "gratis",
    navegador: true,
    criarChave: "https://openrouter.ai/settings/keys",
    rotuloCriar: "Abrir as chaves do OpenRouter",
    resumo: "O mais fácil: entra com a sua conta, sem copiar chave. Vários modelos grátis, e o hub usa um que estiver disponível.",
    passos: [
      "Clique em Conectar com o OpenRouter.",
      "Entre ou crie a conta (Google, GitHub ou e-mail).",
      `Autorize o ${NOME_DO_APP}. Você volta para cá já conectado e testado.`,
    ],
    prefixo: "sk-or-",
    limites: "Grátis: 20 pedidos por minuto e 50 por dia (1.000 por dia depois de comprar 10 créditos uma vez). Números de nov/2026.",
    privacidade: "Os modelos grátis podem usar o conteúdo para treino. Evite dados reais de clientes.",
    ajuste: {
      texto:
        "Para os modelos grátis funcionarem, a privacidade da conta precisa permitir os modelos que podem treinar com os dados. Sem isso, o OpenRouter responde \"No endpoints found matching your data policy\".",
      link: PRIVACIDADE_OPENROUTER,
      rotulo: "Abrir a privacidade do OpenRouter",
    },
    recomendados: ["openrouter/free"],
    modeloExtra: { id: "openrouter/free", nome: "Automático: um modelo grátis disponível" },
  },
  gemini: {
    nome: "Gemini (Google)",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    conecta: "chave",
    plano: "gratis",
    navegador: true,
    criarChave: "https://aistudio.google.com/apikey",
    rotuloCriar: "Abrir o Google AI Studio",
    resumo: "Os modelos do Google, com cota grátis generosa. Basta uma conta Google, sem cartão.",
    passos: [
      "Abra o Google AI Studio e entre com a sua conta Google.",
      'Clique em "Create API key" (Criar chave de API). Se pedir, aceite os termos e escolha ou crie um projeto.',
      "Copie a chave (começa com AIza) e cole aqui.",
    ],
    prefixo: "AIza",
    limites: "A cota grátis aparece no Google AI Studio e muda por modelo.",
    privacidade: "No plano grátis, o Google pode usar o conteúdo para melhorar os produtos. Evite dados reais de clientes.",
    recomendados: [/^gemini-\d+(\.\d+)?-flash$/, /^gemini-flash-latest$/, /^gemini-\d+(\.\d+)?-flash-lite$/, /flash/],
  },
  groq: {
    nome: "Groq",
    base: "https://api.groq.com/openai/v1",
    conecta: "chave",
    plano: "gratis",
    navegador: true,
    criarChave: "https://console.groq.com/keys",
    rotuloCriar: "Abrir o console do Groq",
    resumo: "Modelos abertos muito rápidos, com cota grátis por modelo.",
    passos: [
      "Abra o console do Groq e entre (Google, GitHub ou e-mail).",
      `Clique em "Create API Key", dê um nome (por exemplo, ${NOME_DO_APP}) e confirme.`,
      "Copie a chave (começa com gsk_) e cole aqui. Ela só aparece uma vez.",
    ],
    prefixo: "gsk_",
    limites: "Grátis por modelo (ex.: 1.000 pedidos e 200 mil tokens por dia no gpt-oss-120b). Números de nov/2026.",
    recomendados: ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "moonshotai/kimi-k2-instruct", /qwen3/],
  },
  grok: {
    nome: "Grok (xAI)",
    base: "https://api.x.ai/v1",
    conecta: "chave",
    plano: "pago",
    navegador: false,
    criarChave: "https://console.x.ai",
    rotuloCriar: "Abrir o console da xAI",
    resumo: "Os modelos Grok, da xAI. Pago por uso: precisa de crédito no console da xAI (a assinatura do X ou do Grok não vale aqui).",
    passos: [
      "Abra o console da xAI e entre (ou crie a conta).",
      "Em Billing, adicione crédito.",
      `Em "API Keys", clique em "Create API Key", dê um nome (por exemplo, ${NOME_DO_APP}), copie e cole aqui.`,
    ],
    prefixo: "xai-",
    limites: "Cobra por uso. Defina um limite de gasto no console da xAI.",
    recomendados: [/^grok-\d+(\.\d+)?$/, /^grok-\d+(\.\d+)?-fast/, /^grok-\d+(\.\d+)?-mini/, /^grok-/],
  },
  github: {
    nome: "GitHub Models",
    base: "https://models.github.ai/inference",
    conecta: "chave",
    plano: "gratis",
    navegador: false,
    criarChave: "https://github.com/settings/personal-access-tokens/new",
    rotuloCriar: "Criar o token no GitHub",
    resumo: "Modelos da OpenAI, Meta e outros, grátis com a sua conta do GitHub (com limite diário baixo).",
    passos: [
      "Abra a página de tokens do GitHub e entre na sua conta.",
      `Dê um nome (por exemplo, ${NOME_DO_APP}) e escolha a validade.`,
      'Em "Permissions", adicione "Models" com acesso "Read-only".',
      'Clique em "Generate token", copie (começa com github_pat_) e cole aqui.',
    ],
    prefixo: "github_pat_",
    limites: "Prévia gratuita, com limites diários baixos que mudam por modelo.",
    recomendados: [/^openai\/gpt-5(\.\d+)?-mini$/, "openai/gpt-4.1-mini", "openai/gpt-4o-mini", "openai/gpt-4.1", /llama-3\.3-70b/],
  },
  mistral: {
    nome: "Mistral",
    base: "https://api.mistral.ai/v1",
    conecta: "chave",
    plano: "gratis",
    navegador: false,
    criarChave: "https://console.mistral.ai/api-keys",
    rotuloCriar: "Abrir o console da Mistral",
    resumo: "Modelos europeus, bons em português. Plano grátis com limite por segundo.",
    passos: [
      "Abra o console da Mistral e crie a conta (pede verificação por telefone).",
      "Quando pedir um plano, escolha o gratuito (Experiment).",
      'Em "API Keys", clique em "Create new key", copie e cole aqui.',
    ],
    limites: "Grátis com limite por segundo e por mês; os números ficam em Limits, no console.",
    privacidade: "No plano grátis, a Mistral pode usar os pedidos para treino.",
    recomendados: ["mistral-small-latest", "mistral-medium-latest", "mistral-large-latest"],
  },
  ollama: {
    nome: "Ollama (no seu computador)",
    base: "http://localhost:11434/v1",
    conecta: "local",
    plano: "local",
    navegador: false,
    criarChave: "https://ollama.com/download",
    rotuloCriar: "Baixar o Ollama",
    resumo: "Roda o modelo no seu próprio computador: nada sai da máquina e não tem cota. Precisa de bastante memória.",
    passos: [
      "Instale o Ollama e abra o programa.",
      "Em IAs, no Ollama, o hub sugere o modelo certo para o seu computador e baixa com um clique.",
      "Escolha o modelo e clique em Conectar.",
    ],
    limites: "Sem cota: o limite é o seu computador. Modelos pequenos erram mais.",
    recomendados: [/qwen3/, /gpt-oss/, /llama3\.[13]/, /gemma3/, /mistral/],
  },
  openai: {
    nome: "OpenAI",
    base: "https://api.openai.com/v1",
    conecta: "chave",
    plano: "pago",
    navegador: true,
    criarChave: "https://platform.openai.com/api-keys",
    rotuloCriar: "Abrir as chaves da OpenAI",
    resumo: "Os modelos GPT. Pago: precisa de crédito na conta da API (a assinatura do ChatGPT não vale aqui).",
    passos: [
      "Entre na plataforma da OpenAI.",
      "Em Billing, adicione crédito. A assinatura do ChatGPT não serve para a API.",
      'Em "API keys", clique em "Create new secret key", copie (começa com sk-) e cole aqui.',
    ],
    prefixo: "sk-",
    limites: "Cobra por uso. Defina um limite de gasto no painel da OpenAI.",
    recomendados: [/^gpt-5(\.\d+)?-mini$/, "gpt-4.1-mini", "gpt-4o-mini"],
  },
  claude: {
    nome: "Claude (API)",
    base: "",
    conecta: "chave",
    plano: "pago",
    navegador: false,
    criarChave: "https://platform.claude.com/settings/keys",
    rotuloCriar: "Abrir as chaves da Anthropic",
    resumo: "Os modelos Claude pela API oficial da Anthropic. Pago por uso; só com o hub ligado.",
    passos: [
      "Entre na plataforma da Anthropic (Claude Console).",
      "Em Billing, adicione crédito. A assinatura do Claude não serve para a API (para usar o plano, conecte o Claude Code).",
      'Em "API keys", crie uma chave, copie (começa com sk-ant-) e cole aqui.',
    ],
    prefixo: "sk-ant-",
    limites: "Cobra por uso. Defina um limite de gasto no Claude Console.",
    recomendados: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
  },
};

/**
 * Os modelos do Claude pela API (D39). Lista fixa: o hub fala com a Anthropic só pelo SDK oficial,
 * no servidor; o teste de conexão confere o modelo de verdade.
 */
export const MODELOS_CLAUDE: readonly ModeloIa[] = [
  { id: "claude-opus-5-5", nome: "Claude Opus 5.5", recomendado: true, ferramentas: true },
  { id: "claude-sonnet-5-5", nome: "Claude Sonnet 5.5", ferramentas: true },
  { id: "claude-haiku-5-5", nome: "Claude Haiku 5.5 (econômico)", ferramentas: true },
];

/** O Claude Code escolhe pelo plano; dá para pedir um apelido (D39). */
export const MODELOS_CLAUDE_CODE: readonly ModeloIa[] = [
  { id: "padrão", nome: "Modelo do seu plano", recomendado: true },
  { id: "opus", nome: "Opus" },
  { id: "sonnet", nome: "Sonnet" },
  { id: "haiku", nome: "Haiku (econômico)" },
];

// Ollama em outra porta ou outra máquina (e os testes, com um Ollama de mentira):
// HUBAGENTES_OLLAMA_URL. Só no Node; no navegador não há process.
const enderecoOllama = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.HUBAGENTES_OLLAMA_URL;
if (enderecoOllama) PROVEDORES.ollama.base = `${enderecoOllama.replace(/\/+$/, "")}/v1`;

/** A ordem em que as IAs aparecem: as grátis mais fáceis primeiro. */
export const ORDEM_PROVEDORES: Provedor[] = ["codex", "claude_code", "openrouter", "gemini", "groq", "github", "mistral", "ollama", "openai", "claude", "grok", "antigravity", "acp"];

/**
 * De qual IA é a chave, pelo jeito que ela começa (para a pessoa só colar). Sem certeza,
 * devolve undefined e a tela pergunta. O Claude pela API entra só pela página dele.
 */
export function detectarProvedor(chave: string): { provedor?: Provedor; aviso?: string } {
  const c = chave.trim();
  if (c.startsWith("sk-or-")) return { provedor: "openrouter" };
  if (c.startsWith("AIza")) return { provedor: "gemini" };
  if (c.startsWith("gsk_")) return { provedor: "groq" };
  if (c.startsWith("github_pat_") || c.startsWith("ghp_")) return { provedor: "github" };
  if (c.startsWith("sk-ant-")) return { aviso: "É uma chave da Anthropic (Claude): ainda não está entre as IAs do hub." };
  if (c.startsWith("xai-")) return { provedor: "grok" };
  if (c.startsWith("sk-")) return { provedor: "openai" };
  if (/^[A-Za-z0-9]{32}$/.test(c)) return { provedor: "mistral" };
  return {};
}

/**
 * O que deu errado, já com o tipo que decide o que a tela sugere:
 * chave (não aceita), cota (acabou por agora), rede (sem conexão), modelo (fora do ar),
 * config (a conta precisa de um ajuste) e resposta (o resto).
 */
/**
 * Uma conversa sem ferramentas feita por outro caminho (D39: o Claude pela API, pelo SDK oficial
 * no hub). O roteiro e o plano usam quando a IA não é do formato compatível com a OpenAI.
 */
export type ConversaExterna = (
  modelo: string,
  mensagens: readonly { role: "system" | "user" | "assistant"; content: string }[],
) => Promise<{ texto: string }>;

/** As mensagens simples (sem ferramentas) de uma conversa, para a conversa externa. */
export const mensagensSimples = (mensagens: readonly MensagemChat[]) =>
  mensagens.map((m) => ({ role: m.role as "system" | "user" | "assistant", content: typeof m.content === "string" ? m.content : "" }));

export type TipoErroMotor = "chave" | "cota" | "rede" | "resposta" | "modelo" | "config";

export class ErroMotor extends Error {
  constructor(
    readonly tipo: TipoErroMotor,
    mensagem: string,
    readonly status?: number,
    readonly ajuda?: Ajuda,
  ) {
    super(mensagem);
  }
}

export interface ModeloIa {
  id: string;
  nome: string;
  /** true = grátis; undefined = o provedor não diz (vale a cota da conta). */
  gratis?: boolean;
  /** Sabe chamar ferramentas (quando o provedor informa). */
  ferramentas?: boolean;
  recomendado?: boolean;
}

export type Buscar = typeof fetch;

/** A mensagem de erro, nos formatos que os provedores usam ({error}, [{error}], {message}). */
function mensagemDe(corpo: unknown): string | undefined {
  const item = Array.isArray(corpo) ? corpo[0] : corpo;
  const erro = (item as { error?: unknown; message?: unknown } | null)?.error ?? (item as { message?: unknown } | null)?.message;
  if (typeof erro === "string") return erro;
  const msg = (erro as { message?: unknown } | undefined)?.message;
  return typeof msg === "string" ? msg : undefined;
}

/** Traduz a recusa do provedor em algo que a pessoa sabe resolver. */
export function erroDoProvedor(provedor: Provedor, status: number, mensagem: string, modelo?: string): ErroMotor {
  const info = PROVEDORES[provedor];
  if (provedor === "openrouter" && /data policy|no endpoints found matching/i.test(mensagem)) {
    return new ErroMotor("config", "O OpenRouter bloqueou os modelos grátis pela configuração de privacidade da sua conta.", status, {
      texto: "Abra a privacidade do OpenRouter, permita os modelos grátis (os que podem treinar com os dados) e tente de novo.",
      link: PRIVACIDADE_OPENROUTER,
      rotulo: "Abrir a privacidade do OpenRouter",
    });
  }
  if (
    (status === 404 || status === 400) &&
    /model.{0,40}(not found|does not exist|not supported|unknown|invalid|unavailable)|no such model|model_not_found|unknown model|not a valid model/i.test(
      mensagem,
    )
  ) {
    return new ErroMotor("modelo", `O modelo ${modelo ? `"${modelo}" ` : ""}não está disponível agora.`, status, {
      texto: "Escolha outro modelo em IAs. O recomendado já vem marcado.",
    });
  }
  if (status === 401 || status === 403 || (status === 400 && /api.?key|chave|token|unauthori[sz]ed|credential/i.test(mensagem))) {
    return new ErroMotor(
      "chave",
      `${info.nome} não aceitou a chave.`,
      status,
      provedor === "github"
        ? { texto: 'Confira se o token tem a permissão "Models" (Read-only) e se não venceu.', link: info.criarChave, rotulo: info.rotuloCriar }
        : { texto: "Confira se copiou a chave inteira, sem espaços, ou crie outra.", link: info.criarChave, rotulo: info.rotuloCriar },
    );
  }
  if (status === 402) {
    return new ErroMotor("cota", `Sem crédito no ${info.nome} para este modelo.`, status, {
      texto: info.plano === "pago" ? "Adicione crédito na conta ou use uma IA grátis." : "Use um modelo grátis (o recomendado é grátis).",
    });
  }
  if (status === 429) {
    return new ErroMotor("cota", `A cota do ${info.nome} acabou por agora.`, status, {
      texto: "Os limites grátis são por minuto e por dia: espere um pouco e tente de novo, ou conecte outra IA.",
    });
  }
  if (status >= 500) {
    return new ErroMotor("resposta", `O ${info.nome} está com problema agora (${status}).`, status, {
      texto: "Tente de novo em alguns minutos, ou use outra IA.",
    });
  }
  return new ErroMotor("resposta", `O ${info.nome} recusou o pedido (${status}): ${mensagem}`, status);
}

function erroDeRede(provedor: Provedor): ErroMotor {
  if (provedor === "ollama") {
    return new ErroMotor("rede", "O Ollama não respondeu neste computador.", undefined, {
      texto: "Abra o programa do Ollama (ou rode ollama serve no terminal) e tente de novo.",
      link: PROVEDORES.ollama.criarChave,
      rotulo: PROVEDORES.ollama.rotuloCriar,
    });
  }
  return new ErroMotor("rede", `Sem conexão com o ${PROVEDORES[provedor].nome}.`, undefined, {
    texto: "Confira a internet e tente de novo.",
  });
}

async function pedir(provedor: Provedor, buscar: Buscar, url: string, init: RequestInit, modelo?: string): Promise<unknown> {
  let resposta: Response;
  try {
    resposta = await buscar(url, init);
  } catch (erro) {
    if ((erro as { name?: string }).name === "AbortError") throw erro;
    if ((erro as { name?: string }).name === "TimeoutError") {
      throw new ErroMotor("rede", `O ${PROVEDORES[provedor].nome} demorou demais para responder.`, undefined, {
        texto: "Tente de novo; se continuar, troque o modelo.",
      });
    }
    throw erroDeRede(provedor);
  }
  const texto = await resposta.text();
  let corpo: unknown;
  try {
    corpo = texto ? JSON.parse(texto) : undefined;
  } catch {
    corpo = undefined;
  }
  if (!resposta.ok) throw erroDoProvedor(provedor, resposta.status, mensagemDe(corpo) ?? (texto.slice(0, 200) || resposta.statusText), modelo);
  // O OpenRouter às vezes responde 200 com o erro do modelo de origem dentro.
  const erroInterno = (corpo as { error?: { code?: number } } | undefined)?.error;
  if (erroInterno) throw erroDoProvedor(provedor, Number(erroInterno.code) || 500, mensagemDe(corpo) ?? "erro do modelo", modelo);
  return corpo;
}

function cabecalhos(provedor: Provedor, chave: string): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (chave) h.Authorization = `Bearer ${chave}`;
  if (provedor === "openrouter") {
    // Identifica o app no OpenRouter (aparece no painel de uso da pessoa).
    h["X-Title"] = "hubagentes";
  }
  return h;
}

/** Tokens que o provedor informou (etapa 4: consumo). */
export interface UsoTokens {
  entrada: number;
  saida: number;
}

export interface RespostaIa {
  texto: string;
  /** O modelo que respondeu (o roteador grátis do OpenRouter diz qual escolheu). */
  modelo: string;
  ms: number;
  uso?: UsoTokens;
}

/** Uma mensagem da conversa com o modelo, no formato de chat da OpenAI. */
export type MensagemChat =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ChamadaDoModelo[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** Um pedido de ferramenta feito pelo modelo. `arguments` vem como texto JSON. */
export interface ChamadaDoModelo {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

/** Ferramenta oferecida ao modelo (formato "tools" da OpenAI). */
export interface FerramentaParaModelo {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface RespostaChat {
  texto: string;
  chamadas: ChamadaDoModelo[];
  modelo: string;
  uso: UsoTokens;
  /** A resposta chegou aos pedaços (streaming). */
  transmitida?: boolean;
}

/** Lê a resposta em streaming (SSE do formato de chat da OpenAI), avisando cada pedaço de texto. */
async function lerTransmissao(
  provedor: Provedor,
  resposta: Response,
  modelo: string,
  aoTexto: (pedaco: string) => void,
): Promise<RespostaChat> {
  let texto = "";
  let modeloUsado = modelo;
  const uso = { entrada: 0, saida: 0 };
  const chamadas: { id: string; nome: string; argumentos: string }[] = [];
  const leitor = resposta.body!.getReader();
  const decodificador = new TextDecoder();
  let resto = "";
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    resto += decodificador.decode(value, { stream: true });
    const linhas = resto.split("\n");
    resto = linhas.pop() ?? "";
    for (const linha of linhas) {
      const dado = linha.trim();
      if (!dado.startsWith("data:")) continue;
      const corpo = dado.slice(5).trim();
      if (!corpo || corpo === "[DONE]") continue;
      let pedaco: {
        model?: string;
        error?: unknown;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        choices?: { delta?: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[];
      };
      try {
        pedaco = JSON.parse(corpo);
      } catch {
        continue;
      }
      if (pedaco.error) throw erroDoProvedor(provedor, 500, mensagemDe(pedaco) ?? "erro no meio da resposta", modelo);
      if (pedaco.model) modeloUsado = pedaco.model;
      if (pedaco.usage) {
        uso.entrada = Number(pedaco.usage.prompt_tokens ?? 0) || uso.entrada;
        uso.saida = Number(pedaco.usage.completion_tokens ?? 0) || uso.saida;
      }
      const delta = pedaco.choices?.[0]?.delta;
      if (delta?.content) {
        texto += delta.content;
        aoTexto(delta.content);
      }
      for (const c of delta?.tool_calls ?? []) {
        const i = c.index ?? chamadas.length;
        chamadas[i] ??= { id: "", nome: "", argumentos: "" };
        if (c.id) chamadas[i]!.id = c.id;
        if (c.function?.name) chamadas[i]!.nome += c.function.name;
        if (c.function?.arguments) chamadas[i]!.argumentos += c.function.arguments;
      }
    }
  }
  return {
    texto: texto.trim(),
    chamadas: chamadas
      .filter((c) => c?.nome)
      .map((c, i) => ({ id: c.id || `chamada-${Date.now()}-${i}`, type: "function" as const, function: { name: c.nome, arguments: c.argumentos || "{}" } })),
    modelo: modeloUsado,
    uso,
    transmitida: true,
  };
}

/**
 * Uma volta da conversa: manda as mensagens (e as ferramentas, se houver) e devolve o texto e
 * as ferramentas que o modelo pediu. É a base de gerarTexto e do agente com ferramentas.
 */
export async function conversar(
  provedor: Provedor,
  chave: string,
  modelo: string,
  mensagens: readonly MensagemChat[],
  opcoes: {
    ferramentas?: readonly FerramentaParaModelo[];
    sinal?: AbortSignal;
    buscar?: Buscar;
    /** Com isto, pede a resposta em streaming e avisa cada pedaço de texto. */
    aoTexto?: (pedaco: string) => void;
  } = {},
): Promise<RespostaChat> {
  const buscar = opcoes.buscar ?? fetch;
  if (opcoes.aoTexto) {
    let resposta: Response;
    try {
      resposta = await buscar(`${PROVEDORES[provedor].base}/chat/completions`, {
        method: "POST",
        headers: cabecalhos(provedor, chave),
        body: JSON.stringify({
          model: modelo,
          messages: mensagens,
          stream: true,
          stream_options: { include_usage: true },
          ...(opcoes.ferramentas?.length ? { tools: opcoes.ferramentas, tool_choice: "auto" } : {}),
        }),
        ...(opcoes.sinal ? { signal: opcoes.sinal } : {}),
      });
    } catch (erro) {
      if ((erro as { name?: string }).name === "AbortError") throw erro;
      throw erroDeRede(provedor);
    }
    if (!resposta.ok) {
      const texto = await resposta.text();
      let bruto: unknown;
      try {
        bruto = JSON.parse(texto);
      } catch {
        bruto = undefined;
      }
      throw erroDoProvedor(provedor, resposta.status, mensagemDe(bruto) ?? (texto.slice(0, 200) || resposta.statusText), modelo);
    }
    if ((resposta.headers.get("content-type") ?? "").includes("text/event-stream") && resposta.body) {
      return lerTransmissao(provedor, resposta, modelo, opcoes.aoTexto);
    }
    // O provedor ignorou o streaming: lê como resposta normal.
    const bruto = (await resposta.json().catch(() => undefined)) as Parameters<typeof respostaDoCorpo>[0];
    const r = respostaDoCorpo(bruto, modelo);
    if (r.texto) opcoes.aoTexto(r.texto);
    return r;
  }
  const corpo = (await pedir(
    provedor,
    buscar,
    `${PROVEDORES[provedor].base}/chat/completions`,
    {
      method: "POST",
      headers: cabecalhos(provedor, chave),
      body: JSON.stringify({
        model: modelo,
        messages: mensagens,
        ...(opcoes.ferramentas?.length ? { tools: opcoes.ferramentas, tool_choice: "auto" } : {}),
      }),
      ...(opcoes.sinal ? { signal: opcoes.sinal } : {}),
    },
    modelo,
  )) as
    | {
        model?: string;
        choices?: { message?: { content?: unknown; tool_calls?: unknown } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      }
    | undefined;
  return respostaDoCorpo(corpo, modelo);
}

function respostaDoCorpo(
  corpo:
    | {
        model?: string;
        choices?: { message?: { content?: unknown; tool_calls?: unknown } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        error?: unknown;
      }
    | undefined,
  modelo: string,
): RespostaChat {
  const mensagem = corpo?.choices?.[0]?.message;
  const conteudo = mensagem?.content;
  const texto =
    typeof conteudo === "string"
      ? conteudo
      : Array.isArray(conteudo)
        ? conteudo.map((p) => (typeof p === "string" ? p : ((p as { text?: string }).text ?? ""))).join("")
        : "";
  const brutas = Array.isArray(mensagem?.tool_calls) ? (mensagem.tool_calls as Partial<ChamadaDoModelo>[]) : [];
  const chamadas = brutas
    .filter((c) => typeof c.function?.name === "string")
    .map((c, i) => ({
      // Alguns provedores mandam id vazio; o modelo precisa dele para casar a resposta.
      id: c.id || `chamada-${Date.now()}-${i}`,
      type: "function" as const,
      function: {
        name: c.function!.name,
        arguments: typeof c.function!.arguments === "string" ? c.function!.arguments : JSON.stringify(c.function!.arguments ?? {}),
      },
    }));
  const uso = { entrada: Number(corpo?.usage?.prompt_tokens ?? 0) || 0, saida: Number(corpo?.usage?.completion_tokens ?? 0) || 0 };
  return { texto: texto.trim(), chamadas, modelo: corpo?.model || modelo, uso };
}

/**
 * Faz uma etapa: as instruções do agente viram a mensagem de sistema e o pedido da etapa,
 * a mensagem do usuário.
 */
export async function gerarTexto(
  provedor: Provedor,
  chave: string,
  modelo: string,
  instrucoes: string,
  pedido: string,
  opcoes: { sinal?: AbortSignal; buscar?: Buscar; aoTexto?: (pedaco: string) => void } = {},
): Promise<RespostaIa> {
  const inicio = Date.now();
  const r = await conversar(
    provedor,
    chave,
    modelo,
    [
      { role: "system", content: instrucoes },
      { role: "user", content: pedido },
    ],
    opcoes,
  );
  if (!r.texto) {
    throw new ErroMotor("resposta", "O modelo respondeu vazio.", undefined, { texto: "Tente de novo ou troque o modelo." });
  }
  return { texto: r.texto, modelo: r.modelo, ms: Date.now() - inicio, uso: r.uso };
}

const NAO_E_TEXTO = /whisper|tts|guard|playai|orpheus|speech|embed|audio|realtime|transcribe|image|imagine|video|dall-e|moderation|search|computer-use|veo|imagen|lyria|aqa/i;

/** Põe o recomendado em primeiro, depois os grátis, depois em ordem alfabética. */
export function ordenarModelos(provedor: Provedor, modelos: ModeloIa[]): ModeloIa[] {
  const candidatos = candidatosRecomendados(provedor, modelos);
  const posicao = new Map(candidatos.map((m, i) => [m.id, i]));
  return modelos
    .map((m) => ({ ...m, recomendado: m.id === candidatos[0]?.id }))
    .sort(
      (a, b) =>
        (posicao.get(a.id) ?? 999) - (posicao.get(b.id) ?? 999) ||
        Number(b.gratis === true) - Number(a.gratis === true) ||
        a.nome.localeCompare(b.nome),
    );
}

/** Modelos de texto do provedor, com o recomendado primeiro. */
export async function listarModelos(provedor: Provedor, chave: string | undefined, buscar: Buscar = fetch): Promise<ModeloIa[]> {
  const info = PROVEDORES[provedor];
  // O Codex escolhe o modelo do plano; o hub não lista.
  if (provedor === "codex") return [{ id: "padrão", nome: "Modelo do seu plano", recomendado: true }];
  // D39: o Claude só pelo SDK oficial, no servidor; aqui a lista conhecida.
  if (provedor === "claude") return [...MODELOS_CLAUDE];
  if (provedor === "claude_code") return [...MODELOS_CLAUDE_CODE];
  // Etapa 49: o agente ACP usa o modelo dele.
  if (provedor === "acp") return [{ id: "padrão", nome: "Modelo do próprio agente", recomendado: true }];
  let modelos: ModeloIa[];
  if (provedor === "openrouter") {
    // A lista do OpenRouter é pública. Grátis: id com ":free" ou preço "0".
    const corpo = (await pedir(provedor, buscar, `${info.base}/models`, {})) as {
      data?: { id: string; name?: string; pricing?: { prompt?: string; completion?: string }; supported_parameters?: string[] }[];
    };
    modelos = (corpo?.data ?? []).map((m) => ({
      id: m.id,
      nome: m.name ?? m.id,
      gratis: m.id.endsWith(":free") || (m.pricing?.prompt === "0" && m.pricing?.completion === "0"),
      ...(m.supported_parameters ? { ferramentas: m.supported_parameters.includes("tools") } : {}),
    }));
  } else {
    if (!chave && info.conecta === "chave") throw new ErroMotor("chave", `Conecte o ${info.nome} para ver os modelos.`);
    if (provedor === "gemini") {
      // A lista nativa diz quais modelos geram texto (supportedGenerationMethods).
      const corpo = (await pedir(provedor, buscar, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", {
        headers: { "x-goog-api-key": chave ?? "" },
      })) as { models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] };
      modelos = (corpo?.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent") && /gemini|gemma/i.test(m.name))
        .map((m) => ({ id: m.name.replace(/^models\//, ""), nome: m.displayName ?? m.name }));
    } else if (provedor === "github") {
      const corpo = (await pedir(provedor, buscar, "https://models.github.ai/catalog/models", {
        headers: cabecalhos(provedor, chave ?? ""),
      })) as { id: string; name?: string; supported_output_modalities?: string[]; capabilities?: string[] }[];
      modelos = (Array.isArray(corpo) ? corpo : [])
        .filter((m) => !m.supported_output_modalities || m.supported_output_modalities.includes("text"))
        .map((m) => ({
          id: m.id,
          nome: m.name ?? m.id,
          gratis: true,
          ...(m.capabilities ? { ferramentas: m.capabilities.includes("tool-calling") } : {}),
        }));
    } else {
      const corpo = (await pedir(provedor, buscar, `${info.base}/models`, { headers: cabecalhos(provedor, chave ?? "") })) as {
        data?: { id: string; name?: string }[];
      };
      modelos = (corpo?.data ?? []).map((m) => ({
        id: m.id,
        nome: m.name ?? m.id,
        ...(info.plano !== "pago" ? { gratis: true } : {}),
      }));
    }
  }
  modelos = modelos.filter((m) => !NAO_E_TEXTO.test(m.id));
  if (info.modeloExtra && !modelos.some((m) => m.id === info.modeloExtra!.id)) {
    modelos.unshift({ ...info.modeloExtra, gratis: true, ferramentas: true });
  }
  return ordenarModelos(provedor, modelos);
}

/** Versão no id ("gemini-2.5-flash" → 2.5), para preferir a mais nova entre as que casam. */
const versao = (id: string) => Number(/(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0);

/** Os modelos que vale tentar, na ordem de preferência; sem nenhum, os grátis. */
export function candidatosRecomendados(provedor: Provedor, modelos: readonly ModeloIa[]): ModeloIa[] {
  const escolhidos: ModeloIa[] = [];
  for (const preferencia of PROVEDORES[provedor].recomendados) {
    const casam = modelos
      .filter((m) => (typeof preferencia === "string" ? m.id === preferencia : preferencia.test(m.id)))
      .filter((m) => !/preview|exp(erimental)?\b|-\d{4}-\d{2}-\d{2}$|thinking|vision/i.test(m.id) || typeof preferencia === "string")
      .sort((a, b) => versao(b.id) - versao(a.id));
    for (const m of casam) if (!escolhidos.some((e) => e.id === m.id)) escolhidos.push(m);
  }
  if (!escolhidos.length) {
    escolhidos.push(...modelos.filter((m) => m.gratis !== false).slice(0, 3));
  }
  return escolhidos;
}

export interface ResultadoTeste {
  /** O modelo que passou no teste (o que fica escolhido). */
  modelo: string;
  /** Quem respondeu de fato (o roteador grátis diz qual usou). */
  respondeu: string;
  ms: number;
  totalModelos: number;
  /** Só no teste completo: o modelo chama ferramentas? responde em streaming? */
  ferramentas?: boolean;
  streaming?: boolean;
}

/**
 * Teste de verdade: lista os modelos (confere a chave) e pede uma resposta curtinha ao
 * recomendado. Se um modelo estiver fora do ar ou sem cota, tenta o próximo (até 3).
 * Chave recusada ou ajuste de conta param na hora, com a explicação.
 */
/** Teste completo, depois da resposta: o modelo chama ferramenta? Responde em streaming? */
async function capacidades(provedor: Provedor, chave: string, modelo: string, buscar: Buscar): Promise<{ ferramentas: boolean; streaming: boolean }> {
  const verificar: FerramentaParaModelo = {
    type: "function",
    function: { name: "verificar", description: "Confirma que a conexão funciona.", parameters: { type: "object", properties: { ok: { type: "string" } }, required: ["ok"] } },
  };
  const sinal = () => AbortSignal.timeout(45_000);
  const ferramentas = await conversar(provedor, chave, modelo, [{ role: "user", content: "Chame a ferramenta verificar com ok igual a sim." }], {
    ferramentas: [verificar],
    buscar,
    sinal: sinal(),
  })
    .then((r) => r.chamadas.some((c) => c.function.name === "verificar"))
    .catch(() => false);
  const streaming = await conversar(provedor, chave, modelo, [{ role: "user", content: "Responda: ok" }], { buscar, sinal: sinal(), aoTexto: () => undefined })
    .then((r) => r.transmitida === true)
    .catch(() => false);
  return { ferramentas, streaming };
}

export async function testarIa(
  provedor: Provedor,
  chave: string,
  opcoes: { modelo?: string; buscar?: Buscar; tempo?: number; completo?: boolean } = {},
): Promise<ResultadoTeste> {
  const buscar = opcoes.buscar ?? fetch;
  const modelos = await listarModelos(provedor, chave, buscar);
  // OpenRouter: a lista é pública, então ela não prova que a chave vale. O teste de geração prova.
  const candidatos = opcoes.modelo ? [opcoes.modelo] : candidatosRecomendados(provedor, modelos).slice(0, 3).map((m) => m.id);
  if (!candidatos.length) {
    throw new ErroMotor(
      "modelo",
      `Nenhum modelo disponível no ${PROVEDORES[provedor].nome}.`,
      undefined,
      provedor === "ollama" ? { texto: "Baixe um modelo em IAs, no Ollama, ou no terminal: ollama pull qwen3:4b" } : undefined,
    );
  }
  let ultimo: unknown;
  for (const modelo of candidatos) {
    try {
      const sinal = AbortSignal.timeout(opcoes.tempo ?? 60_000);
      const r = await gerarTexto(provedor, chave, modelo, "Você testa uma conexão.", "Responda apenas com a palavra: pronto", {
        buscar,
        sinal,
      });
      const base: ResultadoTeste = { modelo, respondeu: r.modelo, ms: r.ms, totalModelos: modelos.length };
      return opcoes.completo ? { ...base, ...(await capacidades(provedor, chave, modelo, buscar)) } : base;
    } catch (erro) {
      ultimo = erro;
      if (erro instanceof ErroMotor && (erro.tipo === "chave" || erro.tipo === "config" || erro.tipo === "rede")) throw erro;
    }
  }
  throw ultimo;
}

// ───────────── Perfis de modelo (etapa 4, arquitetura §9) ─────────────

export type PerfilModelo = "economico" | "equilibrado" | "raciocinio" | "codigo" | "visao" | "local";

export const PERFIS: Readonly<Record<PerfilModelo, { nome: string; descricao: string }>> = {
  economico: { nome: "Econômico", descricao: "rápido e leve, para pedidos simples" },
  equilibrado: { nome: "Equilibrado", descricao: "uso geral" },
  raciocinio: { nome: "Raciocínio", descricao: "análises e problemas difíceis" },
  codigo: { nome: "Código", descricao: "programação" },
  visao: { nome: "Visão", descricao: "imagens e documentos visuais" },
  local: { nome: "Local", descricao: "modelos no próprio computador" },
};

/**
 * Preferência de modelo por perfil, em cada IA. Os nomes mudam com o tempo: quando nada
 * casa, vale o modelo da equipe. Nunca troca de IA (os dados não vão para outro provedor).
 */
const PREFERENCIAS: Readonly<Record<PerfilModelo, Partial<Record<Provedor, (string | RegExp)[]>>>> = {
  economico: {
    gemini: [/^gemini-[\d.]+-flash-lite$/, /^gemini-[\d.]+-flash$/],
    groq: ["llama-3.1-8b-instant", "openai/gpt-oss-20b"],
    github: [/gpt-4\.1-nano$/, /gpt-4o-mini$/],
    mistral: [/^ministral-8b/, "mistral-small-latest"],
    openai: [/^gpt-5(\.\d+)?-nano$/, /^gpt-4\.1-nano$/, /^gpt-4o-mini$/],
    claude: ["claude-haiku-5-5"],
    claude_code: ["haiku"],
  },
  equilibrado: {},
  raciocinio: {
    openrouter: [/deepseek.*r1.*:free$/, "openrouter/free"],
    gemini: [/^gemini-[\d.]+-pro$/, /^gemini-[\d.]+-flash$/],
    groq: ["openai/gpt-oss-120b", /qwen3/],
    github: [/o4-mini$/, /o3-mini$/, /deepseek-r1/],
    mistral: [/^magistral-medium/, /^magistral/, "mistral-large-latest"],
    openai: [/^o\d+(-mini)?$/, /^gpt-5(\.\d+)?$/],
    claude: ["claude-opus-5-5"],
  },
  codigo: {
    openrouter: [/coder.*:free$/, /qwen3.*:free$/, "openrouter/free"],
    gemini: [/^gemini-[\d.]+-pro$/, /^gemini-[\d.]+-flash$/],
    groq: [/qwen3/, "openai/gpt-oss-120b"],
    github: [/codestral/, /gpt-4\.1$/],
    mistral: [/^devstral/, /^codestral/],
    ollama: [/coder/, /qwen3/],
    openai: [/codex/, /^gpt-5(\.\d+)?$/],
  },
  visao: {
    openrouter: [/(vl|vision).*:free$/, "openrouter/free"],
    gemini: [/^gemini-[\d.]+-flash$/],
    groq: [/llama-4-(scout|maverick)/],
    github: [/gpt-4o$/, /gpt-4\.1$/],
    mistral: [/^pixtral/, /mistral-medium/],
    ollama: [/vl|llava|vision/],
    openai: [/^gpt-5(\.\d+)?$/, /^gpt-4o$/],
  },
  local: {},
};

/** O modelo do perfil dentro da lista desta IA; sem nada que case, a `reserva` (o modelo da equipe). */
export function modeloDoPerfil(provedor: Provedor, perfil: PerfilModelo, modelos: readonly ModeloIa[], reserva: string): string {
  const preferencias = PREFERENCIAS[perfil][provedor] ?? [];
  const ids = new Set(modelos.map((m) => m.id));
  for (const p of preferencias) {
    if (typeof p === "string") {
      if (ids.has(p)) return p;
      continue;
    }
    const achado = modelos
      .filter((m) => p.test(m.id) && !/preview|exp(erimental)?\b|-\d{4}-\d{2}-\d{2}$/i.test(m.id))
      .sort((a, b) => versao(b.id) - versao(a.id))[0];
    if (achado) return achado.id;
  }
  return reserva;
}

/**
 * Outro modelo da mesma IA para tentar quando um sai do ar ou estoura a cota por minuto
 * (arquitetura §9: troca só entre compatíveis). Se o atual é grátis, só troca por grátis.
 */
export function modeloReserva(provedor: Provedor, modelos: readonly ModeloIa[], jaTentados: readonly string[]): string | undefined {
  const atual = modelos.find((m) => m.id === jaTentados.at(-1));
  return candidatosRecomendados(provedor, modelos)
    .concat(modelos.filter((m) => m.gratis === true))
    .find((m) => !jaTentados.includes(m.id) && (atual?.gratis !== true || m.gratis === true))?.id;
}

/** Onde a IA roda: no computador, numa assinatura (a conta da pessoa) ou na nuvem com chave (cobra por uso). */
export type TipoDeIa = "local" | "assinatura" | "nuvem";

export function tipoDeIa(provedor: Provedor): TipoDeIa {
  if (provedor === "ollama") return "local";
  if (provedor === "codex" || provedor === "claude_code" || provedor === "antigravity" || provedor === "acp") return "assinatura";
  return "nuvem";
}

/** O nome para usar no meio de uma frase: "Gemini", "Ollama" (sem o parêntese). O do ChatGPT é "Codex", como no painel. */
export const nomeCurto = (provedor: Provedor) => (provedor === "codex" ? "Codex" : PROVEDORES[provedor].nome.replace(/ \(.*\)$/, ""));

/** O selo "via" da atividade: "Gemini · gemini-2.5-flash"; sem modelo (o hub escolheu a IA e ela usa o padrão dela), só "Gemini". */
export const viaDoMotor = (provedor: Provedor, modelo: string) => (modelo.trim() ? `${nomeCurto(provedor)} · ${modelo}` : nomeCurto(provedor));

/** Uso dos modelos grátis do OpenRouter hoje, se o provedor informar. */
export async function usoOpenRouter(
  chave: string,
  buscar: Buscar = fetch,
): Promise<{ usados: number; limite: number; restantes: number } | undefined> {
  try {
    const corpo = (await pedir("openrouter", buscar, `${PROVEDORES.openrouter.base}/key`, {
      headers: cabecalhos("openrouter", chave),
    })) as { data?: { free_model_daily_requests?: { used?: number; limit?: number; remaining?: number } } };
    const uso = corpo?.data?.free_model_daily_requests;
    if (!uso || typeof uso.limit !== "number") return undefined;
    return { usados: uso.used ?? 0, limite: uso.limit, restantes: uso.remaining ?? uso.limit - (uso.used ?? 0) };
  } catch {
    return undefined;
  }
}

// ───────────── Conectar a conta do OpenRouter (OAuth PKCE) ─────────────

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** Segredo de uso único que prova, na troca, que foi este navegador que pediu o login. */
export function novoVerificador(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

export async function desafioS256(verificador: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador));
  return base64url(new Uint8Array(hash));
}

/**
 * Endereço do login no OpenRouter. A chave nasce com limite de US$ 1 e expira em 30 dias:
 * os modelos grátis custam zero, então o limite só protege se a chave vazar (D11).
 */
export function enderecoDeConexao(retorno: string, desafio: string): string {
  const q = new URLSearchParams({
    callback_url: retorno,
    code_challenge: desafio,
    code_challenge_method: "S256",
    key_label: "hubagentes",
    limit: "1",
    expiration: "30-days",
  });
  return `https://openrouter.ai/auth?${q}`;
}

/** Troca o código que voltou do login por uma chave do usuário. */
export async function trocarCodigo(codigo: string, verificador: string, buscar: Buscar = fetch): Promise<string> {
  const corpo = (await pedir("openrouter", buscar, `${PROVEDORES.openrouter.base}/auth/keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: codigo, code_verifier: verificador, code_challenge_method: "S256" }),
  })) as { key?: string } | undefined;
  if (!corpo?.key) throw new ErroMotor("resposta", "O OpenRouter não devolveu a chave. Tente conectar de novo.");
  return corpo.key;
}
