/**
 * Colaboração entre IAs (Etapa 21, D54, D55). Cada etapa pode ter a sua IA (planejar com uma,
 * fazer com outra, revisar com uma terceira). A passagem entre elas é sempre pelo hub: cada etapa
 * recebe o pacote de contexto (Etapa 17) com o pedido e as entregas anteriores, venha de que IA
 * vier, e a conversa registra a passagem.
 *
 * Aqui fica o que é puro:
 * - **o que a etapa precisa:** ferramentas, código, imagem, contexto longo, raciocínio, custo,
 *   pelo cargo e pelo material;
 * - **a sugestão de IA:** entre as conectadas, a que mais combina, com o motivo em palavras. É só
 *   sugestão: a pessoa escolhe no roteiro ou no bloco;
 * - **a revisão independente:** o Hex com uma IA diferente das que fizeram o trabalho.
 */
import type { Arquetipo } from "./esquema";
import { janelaDoModelo } from "./contexto";
import { PROVEDORES, type Provedor } from "./ia";

export interface NecessidadesDaEtapa {
  ferramentas: boolean;
  codigo: boolean;
  imagem: boolean;
  contextoLongo: boolean;
  raciocinio: boolean;
  economico: boolean;
}

/** O que a etapa precisa: pelo perfil e pelas ferramentas do cargo, e pelo tamanho do material. */
export function necessidadesDaEtapa(
  cargo: Pick<Arquetipo, "perfil_modelo" | "ferramentas"> | undefined,
  material: { tokens?: number; imagens?: boolean } = {},
): NecessidadesDaEtapa {
  const perfil = cargo?.perfil_modelo ?? "equilibrado";
  return {
    ferramentas: (cargo?.ferramentas.length ?? 0) > 0,
    codigo: perfil === "codigo",
    imagem: perfil === "visao" || !!material.imagens,
    contextoLongo: (material.tokens ?? 0) > 20_000,
    raciocinio: perfil === "raciocinio",
    economico: perfil === "economico" || perfil === "local",
  };
}

/** O quanto cada IA vale em cada necessidade (0 a 3). Simples e explicável, como as regras do Desempenho. */
const PESOS: Readonly<Record<Provedor, Partial<Record<keyof NecessidadesDaEtapa, number>>>> = {
  claude: { ferramentas: 3, codigo: 2, imagem: 3, contextoLongo: 3, raciocinio: 3 },
  claude_code: { ferramentas: 3, codigo: 3, imagem: 2, contextoLongo: 3, raciocinio: 3, economico: 2 },
  codex: { ferramentas: 3, codigo: 3, imagem: 1, contextoLongo: 3, raciocinio: 2, economico: 2 },
  openai: { ferramentas: 3, codigo: 2, imagem: 3, contextoLongo: 3, raciocinio: 2 },
  gemini: { ferramentas: 2, codigo: 2, imagem: 3, contextoLongo: 3, raciocinio: 2, economico: 3 },
  groq: { ferramentas: 2, codigo: 1, imagem: 1, contextoLongo: 2, economico: 3 },
  mistral: { ferramentas: 2, codigo: 2, imagem: 1, contextoLongo: 1, economico: 3 },
  openrouter: { ferramentas: 1, codigo: 1, imagem: 1, contextoLongo: 1, economico: 3 },
  github: { ferramentas: 1, codigo: 1, imagem: 1, economico: 3 },
  ollama: { ferramentas: 1, codigo: 1, imagem: 1, economico: 3 },
};

const MOTIVOS: Record<keyof NecessidadesDaEtapa, string> = {
  ferramentas: "usa ferramentas",
  codigo: "código",
  imagem: "imagens",
  contextoLongo: "material longo",
  raciocinio: "raciocínio",
  economico: "economia",
};

export interface SugestaoDeIa {
  provedor: Provedor;
  /** "código e usa ferramentas": as necessidades em que ela é mais forte. */
  motivo: string;
  pontos: number;
}

/**
 * A IA que mais combina com a etapa, entre as conectadas (na ordem delas, em empate). `evitar`:
 * as que não servem (as que fizeram o trabalho, na revisão independente).
 */
export function sugerirIa(nec: NecessidadesDaEtapa, conectadas: readonly Provedor[], evitar: readonly Provedor[] = []): SugestaoDeIa | undefined {
  const pedidas = (Object.keys(nec) as (keyof NecessidadesDaEtapa)[]).filter((k) => nec[k]);
  let melhor: SugestaoDeIa | undefined;
  for (const provedor of conectadas) {
    if (evitar.includes(provedor)) continue;
    const pesos = PESOS[provedor] ?? {};
    // Material longo numa IA de janela pequena é um problema, não só "menos pontos".
    const pequena = nec.contextoLongo && janelaDoModelo(provedor) < 32_000;
    const pontos = pedidas.reduce((n, k) => n + (pesos[k] ?? 0), 0) - (pequena ? 5 : 0);
    if (melhor && pontos <= melhor.pontos) continue;
    const fortes = pedidas.filter((k) => (pesos[k] ?? 0) >= 2).map((k) => MOTIVOS[k]);
    melhor = { provedor, pontos, motivo: fortes.length ? fortes.join(" e ") : "a que está conectada" };
  }
  return melhor;
}

/** "Codex", "Claude Code": o nome curto da IA para a conversa. */
export const nomeDaIa = (p: string) => (p in PROVEDORES ? PROVEDORES[p as Provedor].nome.replace(/\s*\(.*\)$/, "") : p);
