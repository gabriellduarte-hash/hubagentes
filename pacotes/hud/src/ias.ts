/**
 * Os nomes curtos das IAs e dos modelos, como no protótipo: "Claude Code · sonnet",
 * "Automático · o hub escolhe". Puro (os testes usam).
 */
import { PROVEDORES, type Provedor } from "@hubagentes/nucleo";
import type { EstadoDasIas } from "./tipos";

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

/** D116: o que decide o "Automático": a IA da conversa e as conectadas (a mesma regra do servidor). */
export interface BaseDasIas {
  base: { provedor: Provedor; modelo: string };
  conectadas: Provedor[];
}

/** A IA da conversa: a do seletor (se ainda está conectada), ou a principal. */
export function baseDasIas(daConversa: { provedor: Provedor; modelo: string } | undefined, ias: EstadoDasIas): BaseDasIas | undefined {
  const conectadas = ias.conexoes.map((c) => c.provedor);
  const base = daConversa && conectadas.includes(daConversa.provedor) ? daConversa : (ias.principal ?? (conectadas[0] ? { provedor: conectadas[0], modelo: "" } : undefined));
  return base ? { base, conectadas } : undefined;
}

/** "" (ou o automático) = "Automático"; o resto como a IA chama. */
export const nomeDoModelo = (modelo: string | undefined) => (!modelo ? "Automático" : modelo);

export const notaDoModelo = (id: string, nome?: string) => NOTA_DO_MODELO[id] ?? (nome && nome !== id ? nome : "");

/** As IAs que o hub instala e em que a pessoa entra pelo navegador. */
export const IAS_DE_TERMINAL = ["codex", "claude_code", "antigravity"] as const;

/** O que aparece na linha de uma etapa: "Claude Code · sonnet"; no Automático, a IA que vai rodar. */
export const iaEModelo = (provedor: Provedor | "auto" | undefined, modelo: string | undefined, vai?: Provedor | undefined) =>
  (!provedor || provedor === "auto") && vai ? `Automático · ${nomeDaIa(vai)}` : `${nomeDaIa(provedor)} · ${nomeDoModelo(modelo)}`;
