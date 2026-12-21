/**
 * Os nomes curtos das IAs e dos modelos, como no protótipo: "Claude Code · sonnet",
 * "Automático · o hub escolhe". Puro (os testes usam).
 */
import { MODELOS_CLAUDE, PROVEDORES, type Provedor, tipoDeIa } from "@hubagentes/nucleo";
import type { EstadoDasIas } from "./tipos";

export const NOME_CURTO: Record<Provedor, string> = {
  codex: "Codex",
  claude_code: "Claude Code",
  antigravity: "Antigravity",
  acp: "Agente ACP",
  ollama: "Ollama",
  openrouter: "OpenRouter",
  gemini: "Gemini",
  grok: "Grok Build",
  github: "GitHub Models",
  mistral: "Mistral",
  openai: "OpenAI",
  claude: "Claude API",
};

/** A nota de cada IA no seletor (de onde vem o acesso). */
export const NOTA_DA_IA: Record<Provedor, string> = {
  codex: "conta ChatGPT",
  claude_code: "conta Claude",
  antigravity: "conta Google",
  acp: "o seu agente",
  ollama: "no computador",
  openrouter: "conta OpenRouter",
  gemini: "chave de API",
  grok: "conta do grok.com",
  github: "chave de API",
  mistral: "chave de API",
  openai: "chave de API",
  claude: "chave de API",
};

/** D131: uma linha sobre cada IA, na galeria "Para conectar". */
export const DESCRICAO_CURTA: Record<Provedor, string> = {
  codex: "o seu plano do ChatGPT",
  claude_code: "o seu plano do Claude",
  antigravity: "conta Google, experimental",
  acp: "outro agente, pelo comando dele",
  ollama: "no computador, sem conta",
  openrouter: "entra com a conta, modelos grátis",
  gemini: "chave grátis do Google AI Studio",
  grok: "conta do grok.com, experimental",
  github: "grátis com a conta do GitHub",
  mistral: "chave grátis, boa em português",
  openai: "chave paga da API",
  claude: "chave paga da Anthropic",
};

/** As notas dos modelos conhecidos, pela família (o resto mostra o nome que a IA dá). */
const NOTA_DA_FAMILIA: Record<string, string> = {
  sonnet: "equilibrado",
  opus: "mais forte",
  haiku: "mais rápido",
};

/**
 * D131: o nome do modelo para a tela, nunca "padrão": "claude-sonnet-5-5" vira "Sonnet 5.5"; os
 * apelidos do Claude Code ("opus") ganham a versão atual da lista do Claude; o resto fica como a IA chama.
 */
export function nomeDoModeloNaTela(id: string): string {
  const m = id.trim();
  const novo = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(\[1m\])?$/i.exec(m);
  if (novo) return `${maiuscula(novo[1]!)} ${novo[2]}${novo[3] ? `.${novo[3]}` : ""}${novo[4] ? " 1M" : ""}`;
  const antigo = /^claude-(\d+)(?:-(\d))?-([a-z]+)(?:-\d{8})?$/i.exec(m);
  if (antigo) return `${maiuscula(antigo[3]!)} ${antigo[1]}${antigo[2] ? `.${antigo[2]}` : ""}`;
  if (/^(opus|sonnet|haiku)$/i.test(m)) {
    const atual = MODELOS_CLAUDE.find((c) => c.id.startsWith(`claude-${m.toLowerCase()}-`));
    return atual ? nomeDoModeloNaTela(atual.id) : maiuscula(m);
  }
  return nomeDeOutroModelo(m);
}
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();

/** As marcas que não ficam só com a primeira letra maiúscula. */
const GRAFIA: Record<string, string> = { gpt: "GPT", oss: "OSS", deepseek: "DeepSeek", openai: "OpenAI", ai: "AI", vl: "VL", moe: "MoE", qwq: "QwQ" };

/**
 * D131: o id dos outros modelos, legível: "grok-4" → "Grok 4", "gemini-2.5-flash" → "Gemini 2.5 Flash",
 * "openai/gpt-oss-20b:free" → "GPT-OSS 20B (grátis)", "qwen3:8b" → "Qwen3 8B". Um nome que já
 * vem escrito (com espaço ou maiúscula) fica como está.
 */
function nomeDeOutroModelo(id: string): string {
  if (!id || /[\sA-Z]/.test(id)) return id;
  const gratis = /:free$/.test(id);
  const base = id
    .replace(/^[^/]+\//, "")
    .replace(/:(free|latest)$/, "")
    .replace(/-(latest|\d{8}|\d{4}-\d{2}-\d{2})$/, "");
  const partes = base.split(/[-:_]/).filter(Boolean);
  const saida: string[] = [];
  for (const parte of partes) {
    const anterior = saida[saida.length - 1];
    // "gpt-5.1" e "gpt-oss" se escrevem juntos, como a OpenAI escreve.
    if (anterior === "GPT" && saida.length === 1) {
      saida[0] = `GPT-${GRAFIA[parte] ?? parte}`;
      continue;
    }
    if (/^\d+(\.\d+)?[bmk]$/i.test(parte)) saida.push(parte.toUpperCase());
    else if (/^o\d/.test(parte) || /^\d/.test(parte)) saida.push(parte);
    else saida.push(GRAFIA[parte] ?? parte.charAt(0).toUpperCase() + parte.slice(1));
  }
  const nome = saida.join(" ") || id;
  return gratis ? `${nome} (grátis)` : nome;
}

const automatico = (modelo: string | undefined) => !modelo || modelo === "auto" || modelo === "padrão";

/**
 * D131: o modelo que a IA usa, para mostrar: o escolhido (com o nome que ela usou de verdade, quando
 * o hub já viu) ou, no automático, o que ela usou da última vez. Sem saber ainda, undefined (a tela
 * mostra só a IA, nunca "padrão").
 */
export function modeloNaTela(reais: Record<string, string> | undefined, provedor: Provedor | "auto" | undefined, modelo: string | undefined): string | undefined {
  if (!provedor || provedor === "auto") return undefined;
  const pedido = automatico(modelo) ? "padrão" : modelo!;
  const real = reais?.[`${provedor}:${pedido}`];
  if (real) return nomeDoModeloNaTela(real);
  return pedido === "padrão" ? undefined : nomeDoModeloNaTela(pedido);
}

/** As IAs conectadas, na ordem em que assumem (D131). */
export const ordemDasIas = (ias: EstadoDasIas): Provedor[] => ias.ordem?.map((x) => x.provedor) ?? ias.conexoes.map((c) => c.provedor);

/** O modelo de uma IA na ordem ("" = o automático dela). */
export const modeloNaOrdem = (ias: EstadoDasIas, provedor: Provedor): string => ias.ordem?.find((x) => x.provedor === provedor)?.modelo ?? "";

// Uma IA que saiu do hub (D132) ainda aparece no histórico, com o id em maiúscula ("Groq").
export const nomeDaIa = (p: Provedor | "auto" | undefined) => (!p || p === "auto" ? "Automático" : (NOME_CURTO[p] ?? PROVEDORES[p]?.nome ?? p.charAt(0).toUpperCase() + p.slice(1)));

/** D116: o que decide o "Automático": a IA da conversa e as conectadas (a mesma regra do servidor). */
export interface BaseDasIas {
  base: { provedor: Provedor; modelo: string };
  conectadas: Provedor[];
}

/** A IA da conversa: a do seletor (se ainda está conectada), ou a principal. */
export function baseDasIas(daConversa: { provedor: Provedor; modelo: string } | undefined, ias: EstadoDasIas): BaseDasIas | undefined {
  const conectadas = ordemDasIas(ias);
  const base = daConversa && conectadas.includes(daConversa.provedor) ? daConversa : (ias.principal ?? (conectadas[0] ? { provedor: conectadas[0], modelo: "" } : undefined));
  return base ? { base, conectadas } : undefined;
}

/** O modelo para mostrar, ou "Automático" quando o hub ainda não sabe qual ele é. */
export const nomeDoModelo = (modelo: string | undefined, reais?: Record<string, string>, provedor?: Provedor) =>
  (provedor ? modeloNaTela(reais, provedor, modelo) : automatico(modelo) ? undefined : nomeDoModeloNaTela(modelo!)) ?? "Automático";

/** A nota de um modelo no menu: "mais forte" (Opus), ou o nome que a IA dá, quando é outro. */
export function notaDoModelo(id: string, nome?: string): string {
  const familia = /^(?:claude-)?(opus|sonnet|haiku)\b/i.exec(id)?.[1]?.toLowerCase();
  if (familia) return NOTA_DA_FAMILIA[familia]!;
  // D133: o nome que a IA dá igual ao da tela ("Grok 4.5 Fast") não se repete na nota.
  const igual = nome?.trim().toLowerCase() === nomeDoModeloNaTela(id).toLowerCase();
  return nome && nome !== id && !igual && !/^modelo (do|padrão)/i.test(nome) ? nome : "";
}

/** A nota do modelo automático de uma IA: o da conta (as de assinatura) ou o recomendado. */
export const notaDoAutomatico = (provedor: Provedor) => (tipoDeIa(provedor) === "assinatura" ? "o da sua conta" : "o recomendado");

/** As IAs que o hub instala e em que a pessoa entra pelo navegador. */
export const IAS_DE_TERMINAL = ["codex", "claude_code", "antigravity", "grok"] as const;

/** O que aparece na linha de uma etapa: "Claude Code · Sonnet 5.5"; no Automático, a IA que vai rodar. */
export const iaEModelo = (provedor: Provedor | "auto" | undefined, modelo: string | undefined, vai?: Provedor | undefined, reais?: Record<string, string>) =>
  (!provedor || provedor === "auto") && vai
    ? `Automático · ${nomeDaIa(vai)}`
    : `${nomeDaIa(provedor)} · ${provedor && provedor !== "auto" ? nomeDoModelo(modelo, reais, provedor) : nomeDoModelo(modelo)}`;
