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
import type { Arquetipo, ModoDaTarefa } from "./esquema";
import { PROVEDORES, type Provedor } from "./ia";
import { capacidadesDaIa } from "./motor";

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
  // Experimental: nunca sai na sugestão nem na escolha automática (só quando a pessoa escolhe).
  antigravity: { ferramentas: 2, codigo: 2, imagem: 2, contextoLongo: 3, raciocinio: 2, economico: 2 },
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
export function sugerirIa(
  nec: NecessidadesDaEtapa,
  conectadas: readonly Provedor[],
  evitar: readonly Provedor[] = [],
  /** Etapa 24: as experimentais entram só quando a pessoa as escolheu (a IA da equipe). */
  experimentais = false,
): SugestaoDeIa | undefined {
  const pedidas = (Object.keys(nec) as (keyof NecessidadesDaEtapa)[]).filter((k) => nec[k]);
  let melhor: SugestaoDeIa | undefined;
  for (const provedor of conectadas) {
    if (evitar.includes(provedor) || (PROVEDORES[provedor].experimental && !experimentais)) continue;
    // Etapa 23: o que a IA declara que faz. Etapa com ferramentas não vai para quem não usa as do hub.
    const cap = capacidadesDaIa(provedor);
    if (nec.ferramentas && !cap.ferramentas) continue;
    const pesos = PESOS[provedor] ?? {};
    // Material longo numa IA de janela pequena é um problema, não só "menos pontos".
    const pequena = nec.contextoLongo && cap.contexto < 32_000;
    const pontos = pedidas.reduce((n, k) => n + (pesos[k] ?? 0), 0) - (pequena ? 5 : 0);
    if (melhor && pontos <= melhor.pontos) continue;
    const fortes = pedidas.filter((k) => (pesos[k] ?? 0) >= 2).map((k) => MOTIVOS[k]);
    melhor = { provedor, pontos, motivo: fortes.length ? fortes.join(" e ") : "a que está conectada" };
  }
  return melhor;
}

/** Etapa 29: os modos da tarefa, como a tela e as mensagens chamam. */
export const MODOS_DA_TAREFA: Record<ModoDaTarefa, { nome: string; descricao: string }> = {
  automatico: {
    nome: "Automático",
    descricao:
      "O hub escolhe a IA de cada etapa e troca sozinho quando uma falha. Só pede permissão quando a troca tira os dados do computador ou passa a cobrar.",
  },
  assistido: {
    nome: "Assistido",
    descricao: "Antes de começar, mostra quem faz o quê e com qual IA, e espera o seu \"Começar\". Toda troca de IA no meio espera você.",
  },
  manual: {
    nome: "Manual",
    descricao: "Cada etapa vai com a IA que você escolheu. O hub não escolhe nem troca sozinho: se a IA faltar ou falhar, a etapa espera você.",
  },
};

/**
 * Por que a troca de IA espera a pessoa:
 * - dados: sai do computador (do Ollama para a nuvem);
 * - custo: passa a cobrar por uso (a API do Claude ou da OpenAI);
 * - modo (Etapa 29): nos modos Assistido e Manual da tarefa, toda troca espera.
 */
export type PermissaoDeTroca = "dados" | "custo" | "modo";

/**
 * Etapa 27: o que muda quando uma etapa passa de uma IA para outra e precisa da pessoa antes
 * ("dados" ou "custo"). Trocar entre as grátis e as de assinatura não pede nada: a conversa só
 * registra.
 */
export function permissaoParaTrocar(de: Provedor | undefined, para: Provedor): PermissaoDeTroca | undefined {
  const plano = (p: Provedor) => PROVEDORES[p].plano;
  if (de && plano(de) === "local" && plano(para) !== "local") return "dados";
  if (plano(para) === "pago" && (!de || plano(de) !== "pago")) return "custo";
  return undefined;
}

export interface EscolhaDeIa extends SugestaoDeIa {
  /** Esta precisa da permissão da pessoa antes de começar (Etapa 27). */
  permissao?: PermissaoDeTroca;
}

/** Quanto a IA preferida (a da equipe) vale a mais: outra só ganha quando combina claramente mais. */
const BONUS_DA_PREFERIDA = 2;

/**
 * Etapa 27: a IA de uma etapa quando quem escolhe é o hub. Entre as conectadas (fora `evitar`), a
 * que mais combina com a etapa; a `preferida` sai na frente. `de`: a IA que a etapa teria (para
 * saber se a troca muda dados ou custo). Prefere as que não pedem permissão; se só sobram as
 * outras, devolve a melhor delas com `permissao`.
 */
export function escolherIa(
  nec: NecessidadesDaEtapa,
  conectadas: readonly Provedor[],
  opcoes: { preferida?: Provedor | undefined; de?: Provedor | undefined; evitar?: readonly Provedor[] } = {},
): EscolhaDeIa | undefined {
  const { preferida, de, evitar = [] } = opcoes;
  // A preferida primeiro: no empate, fica ela.
  const candidatas = [...conectadas]
    .filter((p) => !evitar.includes(p))
    .sort((a, b) => Number(b === preferida) - Number(a === preferida));
  const melhor = (lista: readonly Provedor[]): SugestaoDeIa | undefined => {
    let achada: SugestaoDeIa | undefined;
    for (const p of lista) {
      const s = sugerirIa(nec, [p], [], p === preferida);
      if (!s) continue;
      const pontos = s.pontos + (p === preferida ? BONUS_DA_PREFERIDA : 0);
      if (!achada || pontos > achada.pontos) achada = { ...s, pontos, motivo: p === preferida && s.motivo === "a que está conectada" ? "a IA da equipe" : s.motivo };
    }
    return achada;
  };
  const livre = melhor(candidatas.filter((p) => !permissaoParaTrocar(de, p)));
  if (livre) return livre;
  const outra = melhor(candidatas);
  const permissao = outra ? permissaoParaTrocar(de, outra.provedor) : undefined;
  return outra ? { ...outra, ...(permissao ? { permissao } : {}) } : undefined;
}

/** "Codex", "Claude Code": o nome curto da IA para a conversa. */
export const nomeDaIa = (p: string) => (p in PROVEDORES ? PROVEDORES[p as Provedor].nome.replace(/\s*\(.*\)$/, "") : p);
