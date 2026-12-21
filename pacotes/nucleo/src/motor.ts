/**
 * Etapa 23 (D73): o contrato da v0.4 (arquitetura v0.4, §7) nos quatro adaptadores de IA.
 *
 * - **Os eventos numa lista única.** Cada adaptador traduz o que a IA dele manda para os mesmos
 *   eventos: a sessão, pensando, o texto chegando, a ferramenta pedida e a feita, a aprovação que o
 *   próprio motor pede, o uso, o erro e o fim. O hub lê todos num lugar só.
 * - **As capacidades declaradas.** Cada adaptador diz o que faz (e o que não faz), sem fingir: o hub
 *   usa isso para escolher a IA de uma etapa ou recusar o que ela não cumpre (um pedido de ajuda a
 *   quem não atende colegas, por exemplo).
 * - **A sessão.** Toda etapa ganha uma sessão. Os motores que guardam a conversa (Codex e Claude
 *   Code) dão o id dela, e numa nova tentativa da mesma etapa, na mesma execução, o hub pede para
 *   continuar: o motor lembra o que já leu e fez.
 */
import { nomeCurto, type Provedor } from "./ia";

/** Os quatro jeitos de falar com uma IA (o contrato dos adaptadores, D61). */
export type AdaptadorDeIa = "chat" | "claude" | "codex" | "claude_code" | "antigravity" | "acp";

export const NOMES_DOS_ADAPTADORES: Record<AdaptadorDeIa, string> = {
  chat: "IAs pela API (compatíveis com a OpenAI)",
  claude: "Claude pela API",
  codex: "Codex (plano do ChatGPT)",
  claude_code: "Claude Code (plano do Claude)",
  antigravity: "Antigravity (agy, do Google, experimental)",
  acp: "Um agente pelo ACP (experimental)",
};

export function adaptadorDaIa(provedor: Provedor): AdaptadorDeIa {
  // D133: o Grok Build fala o ACP (o hub dá o comando, a pessoa entra pelo navegador).
  if (provedor === "grok") return "acp";
  return provedor === "claude" || provedor === "codex" || provedor === "claude_code" || provedor === "antigravity" || provedor === "acp" ? provedor : "chat";
}

// ─────────────────────────────── Os eventos ───────────────────────────────

/**
 * Etapa 45: um item da lista de afazeres que a própria IA monta enquanto trabalha (o plano do
 * Codex, o TodoWrite do Claude Code). A visão de terminal mostra como ☒ feito, ▣ fazendo, ☐ falta.
 */
export interface Afazer {
  texto: string;
  estado: "falta" | "fazendo" | "feito";
}

/** Etapa 45: quanto da janela de contexto a conversa da etapa já ocupa (o rodapé do terminal). */
export interface ContextoOcupado {
  usados: number;
  /** A janela do modelo, quando a IA diz (o Codex e o Claude Code dizem). */
  janela?: number | undefined;
}

/** O estado de um afazer em qualquer formato que as IAs usam ("in_progress", "inProgress", "completed"...). */
export function estadoDoAfazer(bruto: unknown): Afazer["estado"] {
  const s = String(bruto ?? "").toLowerCase().replace(/[_\s-]/g, "");
  if (s === "completed" || s === "done" || s === "complete") return "feito";
  if (s === "inprogress" || s === "active" || s === "doing") return "fazendo";
  return "falta";
}

/** Um evento de qualquer motor, já no formato do hub (arquitetura v0.4, §7.1). */
export type EventoDoMotor =
  /** A conversa do motor começou (ou continuou, quando `retomada`). `id`: o id que o motor deu a ela. */
  | { tipo: "sessao"; id: string; retomada: boolean }
  /** Esperando o modelo (o texto parcial recomeça). */
  | { tipo: "pensando" }
  /** Um pedaço do texto que o modelo está escrevendo. */
  | { tipo: "texto"; pedaco: string }
  /** O modelo pediu uma ferramenta do hub (a permissão vem depois, no hub). */
  | { tipo: "ferramenta_pedida"; ferramenta: string; argumentos: Record<string, unknown> }
  | { tipo: "ferramenta_feita"; ferramenta: string; ok: boolean }
  /** Etapa 34: a IA usou uma ferramenta dela mesma (editar, rodar um comando): o hub registra na conversa. */
  | { tipo: "ferramenta_propria"; ferramenta: string; argumentos: Record<string, unknown>; ok: boolean; resultado?: string | undefined }
  /** O próprio motor pede aprovação para um comando ou para mudar arquivos (o Codex): vai para a caixa do hub. */
  | { tipo: "aprovacao"; acao: "comando" | "arquivos" | "acesso"; motivo: string }
  /** Etapa 45: a IA atualizou a lista de afazeres dela (a lista inteira, a cada vez). */
  | { tipo: "afazeres"; itens: readonly Afazer[] }
  /** Etapa 45: quanto do contexto a etapa já ocupa. */
  | { tipo: "contexto"; usados: number; janela?: number | undefined }
  | { tipo: "uso"; modelo: string; entrada: number; saida: number }
  | { tipo: "erro"; mensagem: string }
  | { tipo: "fim"; texto: string };

export type TipoDeEventoDoMotor = EventoDoMotor["tipo"];

/** O que a tela mostra de uma etapa rodando (o `TrabalhoIa` do servidor tem estes campos). */
export interface FaseDoTrabalho {
  fase: "pensando" | "ferramenta" | "permissao" | "delegando";
  ferramenta?: string | undefined;
  parcial?: string | undefined;
  /** Etapa 45: a lista de afazeres da IA (a última que ela mandou). */
  afazeres?: readonly Afazer[] | undefined;
  /** Etapa 45: o contexto ocupado. */
  contexto?: ContextoOcupado | undefined;
}

/** O fim do texto parcial que a tela guarda. */
const PARCIAL_MAXIMO = 4000;

/**
 * O que um evento muda na etapa rodando. `undefined`: nada para a tela (a sessão, o uso e o fim
 * ficam com quem roda a etapa). O resto é igual para as quatro IAs.
 */
export function mudancaNoTrabalho(evento: EventoDoMotor, atual: Pick<FaseDoTrabalho, "parcial" | "contexto">): Partial<FaseDoTrabalho> | undefined {
  switch (evento.tipo) {
    case "pensando":
      return { fase: "pensando", ferramenta: undefined, parcial: undefined };
    case "texto":
      return { parcial: `${atual.parcial ?? ""}${evento.pedaco}`.slice(-PARCIAL_MAXIMO) };
    case "ferramenta_pedida":
      return { fase: "ferramenta", ferramenta: evento.ferramenta };
    case "ferramenta_feita":
      return { fase: "pensando", ferramenta: undefined };
    case "afazeres":
      return { afazeres: evento.itens.filter((a) => a.texto.trim()).slice(0, 30) };
    case "contexto": {
      // A janela fica a que já se sabia quando o motor não diz (o Claude Code só diz no fim).
      const janela = evento.janela ?? atual.contexto?.janela;
      return evento.usados > 0 ? { contexto: { usados: evento.usados, ...(janela ? { janela } : {}) } } : undefined;
    }
    default:
      return undefined;
  }
}

// ─────────────────────────────── As capacidades ───────────────────────────────

/** O que um motor faz no hub (arquitetura v0.4, §7.2). Declarado, nunca simulado. */
export interface CapacidadesDoMotor {
  /** O texto chega aos pedaços, enquanto a IA escreve. */
  streaming: boolean;
  /** Usa as ferramentas do hub (sempre com a permissão do hub). */
  ferramentas: boolean;
  /** "Parar" interrompe no meio. */
  interromper: boolean;
  /** Numa nova tentativa da mesma etapa, continua a conversa de antes (o motor lembra o que fez). */
  retomar: boolean;
  /** Traz o próprio laço de agente: planeja e chama as ferramentas sozinho, numa vez só. */
  lacoProprio: boolean;
  /** Atende os pedidos de ajuda de um colega (`pedir_ajuda`). */
  ajudaColegas: boolean;
  /** Recebe as ferramentas dos servidores MCP cadastrados (etapa 8). */
  mcpDeFora: boolean;
  /** Pede aprovação para os comandos e arquivos dele; os pedidos caem na caixa do hub. */
  aprovacoesProprias: boolean;
  /** O modelo entende imagens. O hub manda o material como texto; isto só pesa na escolha. */
  imagem: boolean;
  /** A janela de contexto do modelo, em tokens. */
  contexto: number;
  /** Etapa 49: a janela é a do agente (o ACP diz no meio do trabalho); `contexto` fica uma estimativa baixa. */
  janelaDoAgente?: true;
  /** Etapa 34 (§5.2): as ferramentas que a IA traz (arquivos, comandos, web). As do hub cobrem o resto. */
  proprias: readonly FerramentaPropria[];
}

/** Etapa 34: o que uma IA faz com as ferramentas dela mesma, sem as do hub. */
export type FerramentaPropria = "arquivos" | "terminal" | "web";

type DoAdaptador = Omit<CapacidadesDoMotor, "imagem" | "contexto" | "proprias" | "janelaDoAgente">;

/** As capacidades de cada adaptador (as que não dependem do modelo). */
export const CAPACIDADES_DOS_ADAPTADORES: Readonly<Record<AdaptadorDeIa, DoAdaptador>> = {
  chat: { streaming: true, ferramentas: true, interromper: true, retomar: false, lacoProprio: false, ajudaColegas: true, mcpDeFora: true, aprovacoesProprias: false },
  claude: { streaming: true, ferramentas: true, interromper: true, retomar: false, lacoProprio: false, ajudaColegas: true, mcpDeFora: true, aprovacoesProprias: false },
  // Codex: continua o thread enquanto o Codex do hub está aberto (o thread não fica gravado).
  codex: { streaming: true, ferramentas: true, interromper: true, retomar: true, lacoProprio: true, ajudaColegas: false, mcpDeFora: false, aprovacoesProprias: true },
  // Claude Code: a conversa fica no histórico do próprio Claude Code (`--session-id`, `--resume`).
  // Etapa 34: os pedidos de permissão dele vão para a caixa do hub (`--permission-prompt-tool`).
  claude_code: { streaming: true, ferramentas: true, interromper: true, retomar: true, lacoProprio: true, ajudaColegas: false, mcpDeFora: false, aprovacoesProprias: true },
  // Antigravity (Etapa 43): o agy, com a conta Google; a conversa fica no próprio agy (`--conversation`).
  // Os pedidos de permissão dele não chegam ao hub: as próprias ficam na pasta do hub e sem comandos.
  antigravity: { streaming: true, ferramentas: true, interromper: true, retomar: true, lacoProprio: true, ajudaColegas: false, mcpDeFora: false, aprovacoesProprias: false },
  // Etapa 49: um agente ACP (o comando que a pessoa deu). Os pedidos de permissão dele vão para a
  // caixa do hub; a conversa continua com `session/load`, quando o agente sabe carregar.
  acp: { streaming: true, ferramentas: true, interromper: true, retomar: true, lacoProprio: true, ajudaColegas: false, mcpDeFora: false, aprovacoesProprias: true },
};

/**
 * Etapa 34, a tabela do §5.2: as ferramentas próprias de cada adaptador.
 * - Codex: arquivos e comandos, no sandbox da pasta da parte (fora dela, pede ao hub);
 * - Claude Code: arquivos, comandos e web, em todas as pastas liberadas, com cada permissão no hub;
 * - Antigravity (agy): continua com as do hub; as dele (arquivos) só na pasta de trabalho do hub;
 * - o resto (APIs e Ollama): nenhuma, usam as do hub.
 */
export const FERRAMENTAS_PROPRIAS: Readonly<Record<AdaptadorDeIa, readonly FerramentaPropria[]>> = {
  chat: [],
  claude: [],
  codex: ["arquivos", "terminal"],
  claude_code: ["arquivos", "terminal", "web"],
  antigravity: [],
  acp: ["arquivos", "terminal", "web"],
};

/** "arquivos, comandos e web". */
export const NOMES_DAS_PROPRIAS: Readonly<Record<FerramentaPropria, string>> = { arquivos: "arquivos", terminal: "comandos", web: "web" };

/** As IAs cujos modelos entendem imagens. Nas outras, depende do modelo: o hub não conta com isso. */
const COM_IMAGEM: ReadonlySet<Provedor> = new Set<Provedor>(["claude", "claude_code", "codex", "openai", "gemini", "antigravity"]);

/** As capacidades de uma IA no hub: as do adaptador, mais o que vem do modelo. */
export function capacidadesDaIa(provedor: Provedor): CapacidadesDoMotor {
  const adaptador = adaptadorDaIa(provedor);
  return {
    ...CAPACIDADES_DOS_ADAPTADORES[adaptador],
    imagem: COM_IMAGEM.has(provedor),
    contexto: janelaDoModelo(provedor),
    proprias: FERRAMENTAS_PROPRIAS[adaptador],
    ...(adaptador === "acp" ? { janelaDoAgente: true as const } : {}),
  };
}

/** Os nomes das capacidades, como a tela e as recusas dizem. */
export const NOMES_DAS_CAPACIDADES: Record<keyof DoAdaptador | "imagem", string> = {
  streaming: "texto ao vivo",
  ferramentas: "ferramentas do hub",
  interromper: "pode ser parada no meio",
  retomar: "continua a conversa ao refazer a etapa",
  lacoProprio: "trabalha sozinho, com as próprias ferramentas",
  ajudaColegas: "atende pedidos de ajuda dos colegas",
  mcpDeFora: "servidores MCP cadastrados",
  aprovacoesProprias: "pede aprovação dos comandos dela",
  imagem: "entende imagens",
};

/** "200 mil tokens", "1 milhão de tokens". */
export function textoDaJanela(tokens: number): string {
  if (tokens >= 1_000_000) {
    const milhoes = Math.round(tokens / 100_000) / 10;
    return `${String(milhoes).replace(".", ",")} ${milhoes === 1 ? "milhão" : "milhões"} de tokens`;
  }
  return `${Math.round(tokens / 1000)} mil tokens`;
}

/** As capacidades que a IA tem, em palavras, na ordem da tela (a janela no fim). */
export function descreverCapacidades(c: CapacidadesDoMotor): string[] {
  const ordem: (keyof typeof NOMES_DAS_CAPACIDADES)[] = ["streaming", "ferramentas", "interromper", "retomar", "lacoProprio", "aprovacoesProprias", "ajudaColegas", "mcpDeFora", "imagem"];
  const proprias = c.proprias.length ? [`ferramentas próprias: ${listaEmPalavras(c.proprias.map((p) => NOMES_DAS_PROPRIAS[p]))}`] : [];
  const janela = c.janelaDoAgente ? "a janela do próprio agente" : `janela de ${textoDaJanela(c.contexto)}`;
  return [...ordem.filter((k) => c[k]).map((k) => NOMES_DAS_CAPACIDADES[k]), ...proprias, janela];
}

/** "a", "a e b", "a, b e c". */
const listaEmPalavras = (itens: readonly string[]) => (itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`);

/** O que a IA não cumpre do que foi pedido (vazio: cumpre tudo). */
export function capacidadesQueFaltam(c: CapacidadesDoMotor, pedidas: Partial<Record<keyof DoAdaptador | "imagem", boolean>>): (keyof DoAdaptador | "imagem")[] {
  return (Object.keys(pedidas) as (keyof DoAdaptador | "imagem")[]).filter((k) => pedidas[k] && !c[k]);
}

// ─────────────────────────────── A sessão ───────────────────────────────

/** A sessão de uma etapa: o id do motor e se ela continuou a de uma tentativa anterior. */
export interface SessaoDoMotor {
  id: string;
  retomada: boolean;
}

/** O pedido de uma nova tentativa, quando o motor continua a conversa de antes. */
export function pedidoAoRetomar(pedido: string): string {
  return [
    "Nova tentativa desta etapa. Você já trabalhou nela nesta conversa: aproveite o que já leu e fez,",
    "confira o que ficou pela metade e siga o pedido abaixo, que pode trazer ajustes.",
    "",
    pedido,
  ].join("\n");
}

/** "continuou a conversa de antes no Codex": a nota na linha da etapa (a conversa é a do Codex, não a do ChatGPT). */
export function textoDaRetomada(provedor: Provedor): string {
  return `continuou a conversa de antes no ${nomeCurto(provedor)}`;
}

/**
 * A janela de cada IA, em tokens. Números conservadores: na dúvida, menor (cortar de propósito é
 * melhor que a IA cortar sozinha).
 * - Ollama: pelo endereço compatível com a OpenAI não dá para pedir uma janela maior; vale a do
 *   Ollama da pessoa, que costuma ser 4.096. Quem aumentou (no app do Ollama ou com
 *   OLLAMA_CONTEXT_LENGTH) informa no hub com HUBAGENTES_OLLAMA_CONTEXTO.
 * - GitHub Models: o plano grátis aceita cerca de 8 mil tokens de entrada por chamada.
 */
export function janelaDoModelo(provedor: string, modelo = "", ollama?: number): number {
  const m = modelo.toLowerCase();
  switch (provedor) {
    case "claude":
    case "claude_code":
      return 200_000;
    case "codex":
      return 200_000;
    case "gemini":
    case "antigravity":
      return 1_000_000;
    case "openai":
      return /gpt-4o|gpt-4\.1|o\d/.test(m) || !m ? 128_000 : 128_000;
    case "grok":
      return 128_000;
    case "mistral":
      return /large|medium/.test(m) ? 128_000 : 32_000;
    case "github":
      return 8_000;
    case "openrouter":
      return 32_000;
    case "ollama":
      return ollama && ollama >= 2_048 ? ollama : 4_096;
    default:
      return 32_000;
  }
}
