/**
 * O que o hub devolve ao painel (as formas das respostas da API). O painel não importa o servidor:
 * os tipos das conversas vêm do núcleo; os das conexões ficam aqui.
 */
import type { Afazer, Gatilho, ModeloIa, Projeto, Provedor, Sessao } from "@hubagentes/nucleo";

export interface TrabalhoAoVivo {
  fase: "pensando" | "ferramenta" | "permissao" | "delegando";
  ferramenta?: string | undefined;
  parcial?: string | undefined;
  afazeres?: readonly Afazer[] | undefined;
  contexto?: { usados: number; janela?: number | undefined } | undefined;
  execucao: string;
  etapa: string;
  provedor: Provedor;
  modelo: string;
  via: string;
  inicio: string;
  alvo?: string | undefined;
  vez: number;
}

export interface RespostaAoVivo {
  provedor: Provedor;
  modelo: string;
  via: string;
  inicio: string;
  parcial?: string | undefined;
  /** A IA está escrevendo um plano (o texto dele vira a lista de etapas no fim). */
  planejando?: boolean | undefined;
  fase: TrabalhoAoVivo["fase"];
  ferramenta?: string | undefined;
}

export interface AoVivo {
  resposta?: RespostaAoVivo | undefined;
  /** Por etapa (o id da etapa). */
  trabalhos: Record<string, TrabalhoAoVivo>;
  /** Os pedidos de confirmação esperando a pessoa. */
  pedidos: string[];
}

export interface ListaDeSessoes {
  sessoes: Sessao[];
  projetos: Projeto[];
  aoVivo: Record<string, AoVivo>;
  rev: number;
}

export interface ConversaAberta {
  sessao: Sessao;
  eventos: import("@hubagentes/nucleo").EventoDaSessao[];
  /** Na busca com ?desde=: os eventos que o hub trocou (o plano ajustado ou aprovado). */
  trocados?: import("@hubagentes/nucleo").EventoDaSessao[] | undefined;
  /** A resposta trouxe a conversa inteira (não só o que mudou). */
  completo?: boolean | undefined;
  /** A revisão do hub quando leu (vai de volta na próxima busca). */
  rev?: number | undefined;
  aoVivo: AoVivo | null;
  pasta: string;
  gatilhos: Gatilho[];
}

export interface ConexaoIa {
  provedor: Provedor;
  desde: string;
  onde: string;
}

export interface EstadoDasIas {
  /** As conexões, na ordem em que as IAs assumem (D131). */
  conexoes: ConexaoIa[];
  principal?: { provedor: Provedor; modelo: string } | undefined;
  /** D131: as conectadas, na ordem em que assumem (a primeira é a principal), cada uma com o seu modelo. */
  ordem?: { provedor: Provedor; modelo: string }[] | undefined;
  /** D131: o modelo que cada IA usou de verdade, por "<ia>:<o que foi pedido>" ("claude_code:padrão"). */
  reais?: Record<string, string> | undefined;
}

export type Cli = "codex" | "claude_code" | "antigravity" | "grok";

export interface CopiaDoCli {
  caminho: string;
  origem: "oficial" | "npm" | "homebrew" | "winget" | "app" | "caminho" | "ambiente";
  versao?: string | undefined;
  funciona: boolean;
}

export interface EstadoDoCli {
  cli: Cli;
  nome: string;
  caminho?: string | undefined;
  versao?: string | undefined;
  escolha?: "hub" | "pessoa" | undefined;
  doHub: boolean;
  pasta: string;
  pastaFixa: boolean;
  copias: CopiaDoCli[];
  doAmbiente: boolean;
  instalacao?: { fase: "baixando" | "instalando" | "conferindo" | "pronto" | "erro"; linhas: string[]; erro?: string | undefined; jaEstava?: boolean | undefined; inicio: string } | undefined;
  login?:
    | {
        fase: "abrindo" | "esperando" | "pronto" | "erro";
        url?: string | undefined;
        abreSozinho: boolean;
        pedeCodigo: boolean;
        codigoEnviado?: boolean | undefined;
        noTerminal?: boolean | undefined;
        erro?: string | undefined;
      }
    | undefined;
  logado?: boolean | undefined;
}

export interface EstadoOllama {
  instalado: boolean;
  rodando: boolean;
  versao?: string | undefined;
  modelos: { id: string; tamanhoGb: number }[];
  recomendado: { id: string; tamanhoGb: number; motivo: string };
}

export interface Deteccao {
  codex: { instalado: boolean; versao?: string | undefined; conta?: { tipo: string | null; email?: string | null; plano?: string | null } | undefined };
  claudeCode: { instalado: boolean; versao?: string | undefined; conta?: { logado: boolean; metodo?: string | undefined } | undefined };
  ollama: EstadoOllama;
  antigravity?: { instalado: boolean; logado?: boolean | undefined; versao?: string | undefined } | undefined;
  clis?: EstadoDoCli[] | undefined;
}

export interface ProgressoOllama {
  modelo: string;
  status: string;
  total: number;
  feito: number;
  pronto: boolean;
  erro?: string | undefined;
}

export interface Conexoes {
  email: { conectada: boolean; conta: { tipo?: string; usuario?: string; host?: string } | null; google: { configurado: boolean; embutido: boolean } };
  github: { conectado: boolean; login: string | null };
  google: { conectado: boolean; conta: { email: string } | null; cliente_configurado: boolean; configuracao_rapida: string };
  busca: { conectada: boolean };
  mcp: { nome: string; tipo: "http" | "stdio"; confiavel: boolean; precisa_entrar: boolean }[];
}

export interface PastasDoHub {
  caminho: string;
  curto: string;
  pai: string | null;
  pastas: { nome: string; caminho: string }[];
  atalhos: { nome: string; caminho: string }[];
  separador: string;
}

export type { ModeloIa };
