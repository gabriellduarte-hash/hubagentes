/**
 * Os nomes curtos das IAs e dos modelos, como no protótipo: "Claude Code · sonnet",
 * "Automático · o hub escolhe". Puro (os testes usam).
 */
import { PROVEDORES, type Provedor } from "@hubagentes/nucleo";

export const NOME_CURTO: Record<Provedor, string> = {
  codex: "Codex",
  claude_code: "Claude Code",
  antigravity: "Antigravity",
  acp: "Agente ACP",
  ollama: "Ollama",
  openrouter: "OpenRouter",
  gemini: "Gemini",
  groq: "Groq",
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
  groq: "chave de API",
  github: "chave de API",
  mistral: "chave de API",
  openai: "chave de API",
  claude: "chave de API",
};

/** As notas dos modelos conhecidos (o resto mostra o nome que a IA dá). */
const NOTA_DO_MODELO: Record<string, string> = {
  sonnet: "equilibrado",
  opus: "mais forte",
  haiku: "mais rápido",
  padrão: "o da sua conta",
};

export const nomeDaIa = (p: Provedor | "auto" | undefined) => (!p || p === "auto" ? "Automático" : (NOME_CURTO[p] ?? PROVEDORES[p]?.nome ?? p));

/** "" (ou o automático) = "Automático"; o resto como a IA chama. */
export const nomeDoModelo = (modelo: string | undefined) => (!modelo ? "Automático" : modelo);

export const notaDoModelo = (id: string, nome?: string) => NOTA_DO_MODELO[id] ?? (nome && nome !== id ? nome : "");

/** As IAs que o hub instala e em que a pessoa entra pelo navegador. */
export const IAS_DE_TERMINAL = ["codex", "claude_code", "antigravity"] as const;

/** O que aparece na linha de uma etapa: "Claude Code · sonnet". */
export const iaEModelo = (provedor: Provedor | "auto" | undefined, modelo: string | undefined) => `${nomeDaIa(provedor)} · ${nomeDoModelo(modelo)}`;
