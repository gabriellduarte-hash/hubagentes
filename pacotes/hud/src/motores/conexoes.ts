/**
 * As IAs conectadas e o trabalho que elas estão fazendo (D11, D25).
 *
 * Dois modos, a mesma tela:
 * - **hub** (painel servido por `npm run hub`): a chave vai para o hub, que guarda no cofre do
 *   sistema e faz as etapas sozinho, mesmo com o painel fechado. Aqui só chega QUAIS IAs estão
 *   conectadas e o que elas estão fazendo (`/api/ia`), nunca a chave.
 * - **navegador** (painel sozinho): a chave fica neste navegador, só na memória por padrão
 *   ("lembrar" grava no localStorage, com aviso), e o próprio painel faz as etapas.
 *
 * Em qualquer modo, quem conecta a primeira IA já a vê virar a IA da equipe.
 */
import {
  type Afazer,
  type Ajuda,
  type ContextoOcupado,
  type ConversaSolta,
  desafioS256,
  enderecoDeConexao,
  ErroMotor,
  listarModelos,
  type ModeloIa,
  nomeCurto,
  novoVerificador,
  montarRoteiro,
  motorEfetivo,
  type PermissaoDeTroca,
  type Roteiro,
  type Provedor,
  PROVEDORES,
  type ResultadoTeste,
  testarIa,
  type TipoErroMotor,
  trocarCodigo,
  chaveDaEtapa,
  distribuir,
  politicaDe,
  PORTA_DE_ENTRADA,
  type HistoricoDasIas,
} from "@hubagentes/nucleo";
import { create } from "zustand";
import type { Anexo } from "../arquivos/ler";
import { type BlocoExecucao, fraseDoMomento } from "../estado/atividade";
import { catalogo } from "../dados/catalogo";
import { armazenamento } from "../estado/armazenamento";
import { useLoja } from "../estado/loja";
import { modoDeExecucao } from "../estado/modo";

export interface Conexao {
  desde: string;
  /** Onde a chave está: no cofre do sistema ou num arquivo protegido (hub), ou neste navegador. */
  onde: "sistema" | "arquivo" | "navegador";
  /** Só no modo navegador. */
  chave?: string;
  lembrar?: boolean;
}

/** Etapa 46: a resposta da conversa chegando (por tarefa, ou "conversa:<id>" no início). */
export interface RespostaAoVivo {
  chave: string;
  pergunta: string;
  provedor: Provedor;
  modelo: string;
  via: string;
  inicio: string;
  parcial?: string | undefined;
}

/** Uma conversa do início na lista (sem as mensagens). */
export interface ResumoDaConversa {
  id: string;
  titulo: string;
  criada_em: string;
  atualizada_em: string;
  /** Etapa 48: a conversa da página deste projeto. */
  projeto?: string | undefined;
  mensagens: number;
}

/** Uma etapa que uma IA está fazendo agora. */
export interface Trabalho {
  noId: string;
  tentativa: number;
  provedor: Provedor;
  modelo: string;
  inicio: string;
  /** Tentativa automática (2 = tentando de novo sozinho). */
  vez?: number;
  /** Só no modo navegador: para cancelar. */
  controle?: AbortController;
  /**
   * Com o hub (etapa 3): pensando, usando uma ferramenta, esperando você permitir, com a ajuda de um
   * colega, ou o hub conferindo a entrega (Etapa 39: rodando os testes).
   */
  fase?: "pensando" | "ferramenta" | "permissao" | "delegando" | "conferindo";
  ferramenta?: string;
  alvo?: string;
  /** O texto chegando ao vivo (streaming), com o hub: os últimos 4000 caracteres. */
  parcial?: string;
  /** Etapa 27: por que esta IA, quando foi o hub que escolheu ("escolhida para esta etapa: código"). */
  escolha?: string;
  /** Etapa 23: a sessão do motor (Codex, Claude Code) e se ela continuou a de uma tentativa anterior. */
  sessao?: { id: string; retomada: boolean };
  /** Etapa 45: a lista de afazeres da IA (Codex, Claude Code). */
  afazeres?: readonly Afazer[];
  /** Etapa 45: o contexto ocupado (o rodapé do terminal). */
  contexto?: ContextoOcupado;
}

/** Uma ferramenta esperando você permitir (a etapa está parada nisso). */
export interface PedidoPermissao {
  id: string;
  /** De qual tarefa (D38: os mapas são por etapa, `chaveDaEtapa(tarefa, bloco)`). */
  tarefaId?: string;
  noId: string;
  /** O título da parte que pediu (D82). */
  parte: string;
  ferramenta: string;
  acao: "ler" | "listar" | "escrever" | "editar" | "executar" | "enviar";
  caminho: string;
  motivo: string;
  /** O comando, ou o diff do commit (etapa 7). */
  detalhe?: string;
  /** O que merece atenção antes de permitir (D36): um destinatário que não está no pedido. */
  alerta?: string;
  /** D64: o que a IA quer, em palavras ("enviar pelo Gmail para"). */
  verbo?: string;
  /** D64: o rótulo do "sempre"; null = sem o botão; sem nada = "Sempre nesta pasta". */
  sempre?: string | null;
  /** Etapa 33: os rótulos dos botões, quando "Permitir" e "Negar" não dizem o que acontece. */
  rotulos?: { sim: string; nao: string };
  desde: string;
}

/** A etapa parou: a IA falhou e espera a pessoa decidir (tentar de novo, trocar, manual). */
export interface Falha {
  noId: string;
  tentativa: number;
  provedor: Provedor;
  modelo?: string;
  tipo: TipoErroMotor;
  mensagem: string;
  ajuda?: Ajuda | undefined;
  /**
   * Etapa 27: a IA que pode fazer a etapa, mas muda os dados de lugar (sai do computador) ou o
   * custo (cobra por uso). Espera a pessoa permitir.
   */
  alternativa?: { provedor: Provedor; permissao: PermissaoDeTroca; motivo: string };
}

/**
 * Etapa 27: o hub faz esta etapa sozinho? Com o hub, sim, desde que haja uma IA conectada (se a da
 * parte não estiver, ele escolhe outra) e a parte não esteja no modo manual. Só no navegador,
 * quando a IA da etapa está conectada aqui.
 */
export function iaFazSozinha(
  estado: { modo: "navegador" | "hub"; conexoes: Partial<Record<Provedor, unknown>> },
  parte: { motor?: unknown } | undefined,
  motorDaEtapa: { provedor: Provedor } | undefined,
): boolean {
  if (parte?.motor === "manual") return false;
  if (estado.modo === "hub") return Object.keys(estado.conexoes).length > 0;
  return !!motorDaEtapa && !!estado.conexoes[motorDaEtapa.provedor];
}

export interface ResultadoConexao {
  teste: ResultadoTeste;
  /** Virou a IA principal. */
  daEquipe: boolean;
}

interface EstadoMotores {
  modo: "navegador" | "hub";
  /** Já se sabe se há hub e quais IAs estão conectadas (evita mostrar a introdução à toa). */
  pronto: boolean;
  conexoes: Partial<Record<Provedor, Conexao>>;
  /** Por etapa (D38): a chave é chaveDaEtapa(tarefa, bloco); daTarefa() junta os de uma tarefa. */
  trabalhos: Record<string, Trabalho>;
  falhas: Record<string, Falha>;
  /** A ferramenta esperando você permitir (só com o hub), por etapa. */
  pedidos: Record<string, PedidoPermissao>;
  /** Etapa 26: o histórico de cada IA que o hub usa na escolha automática (só com o hub). */
  historico: HistoricoDasIas;
  /** Etapa 46: as respostas da conversa chegando (só com o hub). */
  respostas: Record<string, RespostaAoVivo>;
  responderPermissao(tarefaId: string, id: string, permitir: boolean, lembrar?: boolean): Promise<void>;
  /**
   * O roteiro do pedido (D37), já com quem faz cada etapa (D38). `cargo`: quem a pessoa escolheu;
   * sem ele, o automático, e o que ficar sem dono vai para `sugerido`. Lança ErroMotor (aí vale o simples).
   */
  roteiro(pedido: string, anexos: readonly string[], receita?: string, sugerido?: string): Promise<Roteiro>;
  /**
   * Conecta, testa de verdade e, se for a primeira, vira a IA da equipe. `modelo`: testa este
   * (o do Ollama escolhido); sem ele, o recomendado. Lança ErroMotor.
   */
  conectar(provedor: Provedor, chave: string, lembrar?: boolean, modelo?: string): Promise<ResultadoConexao>;
  desconectar(provedor: Provedor): Promise<void>;
  testar(provedor: Provedor, modelo?: string): Promise<ResultadoTeste>;
  modelos(provedor: Provedor): Promise<ModeloIa[]>;
  tentarDeNovo(tarefaId: string): void;
  /** Etapa 27: "Fazer com <IA> nesta etapa" (só com o hub). */
  trocarIa(tarefaId: string, noId: string, provedor: Provedor): Promise<void>;
  /** Etapa 31: o "Parar" do cartão da operação: interrompe só esta etapa. */
  interromper(tarefaId: string, noId: string): Promise<void>;
  // Usadas pelo executor do navegador. `chave`: chaveDaEtapa(tarefa, bloco).
  iniciar(chave: string, trabalho: Trabalho): void;
  terminar(chave: string, controle: AbortController): void;
  falhar(chave: string, falha: Falha): void;
}

const LEMBRADAS = "hubagentes:motores";

function lerLembradas(): Partial<Record<Provedor, Conexao>> {
  try {
    const salvo = JSON.parse(armazenamento.ler(LEMBRADAS) ?? "{}") as Record<string, Conexao>;
    return Object.fromEntries(
      Object.entries(salvo)
        .filter(([p, c]) => p in PROVEDORES && typeof c?.chave === "string")
        .map(([p, c]) => [p, { ...c, onde: "navegador" as const, lembrar: true }]),
    );
  } catch {
    return {};
  }
}

function gravarLembradas(conexoes: Partial<Record<Provedor, Conexao>>) {
  const lembradas = Object.fromEntries(Object.entries(conexoes).filter(([, c]) => c?.lembrar && c.chave));
  if (Object.keys(lembradas).length) armazenamento.gravar(LEMBRADAS, JSON.stringify(lembradas));
  else armazenamento.apagar(LEMBRADAS);
}

/** Pedido ao hub; erro de IA volta como ErroMotor, com o tipo e a ajuda. */
async function hub<T>(caminho: string, corpo?: unknown): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`/api/ia${caminho}`, {
      method: corpo === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
  } catch {
    throw new ErroMotor("rede", "O hub não respondeu.", undefined, { texto: "Confira se o hub está ligado (npm run hub)." });
  }
  const dados = (await resposta.json().catch(() => ({}))) as {
    erro?: string;
    tipo?: TipoErroMotor;
    ajuda?: Ajuda;
  };
  if (!resposta.ok) {
    if (resposta.status === 404 && !dados.tipo) {
      throw new ErroMotor("resposta", "Este hub é de uma versão anterior.", 404, {
        texto: "Reinicie o hub: Ctrl+C no terminal e npm run hub.",
      });
    }
    throw new ErroMotor(dados.tipo ?? "resposta", dados.erro ?? `O hub respondeu ${resposta.status}.`, resposta.status, dados.ajuda);
  }
  return dados as T;
}

// ───────────── Etapa 46 (D106): a conversa (só com o hub) ─────────────

/** O que vai para a IA numa pergunta: na tarefa (`tarefa_id`) ou numa conversa do início. */
export interface PerguntaParaIa {
  tarefa_id?: string | undefined;
  conversa_id?: string | undefined;
  /** Etapa 48: a conversa nova começa na página deste projeto (a IA recebe o contexto dele). */
  projeto_id?: string | undefined;
  /** O que a pessoa escreveu (fica guardado). */
  mensagem: string;
  /** Com arquivos: a mensagem com o texto deles (vai para a IA). */
  material?: string | undefined;
  anexos?: readonly string[] | undefined;
  /** Etapa 48: os arquivos (o texto e o original no hub), guardados com a pergunta. */
  arquivos?: readonly Anexo[] | undefined;
}

/** Manda a pergunta; a resposta chega em `respostas` e fica gravada onde a pergunta está. Lança ErroMotor. */
export async function conversar(p: PerguntaParaIa): Promise<{ chave: string; conversaId?: string; perguntaId: string }> {
  const r = await hub<{ chave: string; conversaId?: string; perguntaId: string }>("/conversar", p);
  await atualizarIaDoHub();
  return r;
}

/** Etapa 46: o recado para a IA durante a execução (a etapa que roda recomeça já com ele). Lança ErroMotor. */
export async function mandarRecado(tarefaId: string, texto: string): Promise<{ recomecadas: number }> {
  const r = await hub<{ recomecadas: number }>("/recado", { tarefa_id: tarefaId, texto });
  await atualizarIaDoHub();
  return r;
}

export async function pararConversa(chave: string): Promise<void> {
  await hub("/conversar/parar", { chave });
  await atualizarIaDoHub();
}

/** As conversas do início, ou (Etapa 48) as da página de um projeto. */
export async function listarConversas(projeto?: string): Promise<ResumoDaConversa[]> {
  return (await hub<{ conversas: ResumoDaConversa[] }>(projeto ? `/conversas?projeto=${encodeURIComponent(projeto)}` : "/conversas")).conversas;
}

export async function lerConversa(id: string): Promise<ConversaSolta> {
  return (await hub<{ conversa: ConversaSolta }>(`/conversas/${encodeURIComponent(id)}`)).conversa;
}

export async function apagarConversa(id: string): Promise<void> {
  await fetch(`/api/ia/conversas/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Sem IA da equipe (ou a dela saiu): esta passa a ser. No modo hub, quem faz isso é o hub. */
function virarDaEquipe(provedor: Provedor, modelo: string): boolean {
  const { caderno } = useLoja.getState();
  const atual = caderno.motor_padrao;
  if (atual && useMotores.getState().conexoes[atual.provedor]) return false;
  useLoja.getState().atualizarCaderno({ motor_padrao: { provedor, modelo } });
  return true;
}

export const useMotores = create<EstadoMotores>()((set, get) => ({
  modo: "navegador",
  pronto: false,
  conexoes: lerLembradas(),
  trabalhos: {},
  falhas: {},
  pedidos: {},
  historico: {},
  respostas: {},

  async roteiro(pedido, anexos, receita, sugerido) {
    // D38/D82: `receita` é a que a pessoa escolheu; sem ela, o automático (a IA divide as partes).
    if (get().modo === "hub") return (await hub<{ roteiro: Roteiro }>("/roteiro", { pedido, anexos, receita, sugerido })).roteiro;
    const { caderno } = useLoja.getState();
    const motor = motorEfetivo(undefined, caderno);
    const chave = motor ? get().conexoes[motor.provedor]?.chave : undefined;
    if (!motor || chave === undefined) throw new ErroMotor("config", "Sem IA conectada: o roteiro fica o simples.");
    const montado = await montarRoteiro({ provedor: motor.provedor, chave, modelo: motor.modelo, pedido, anexos, receitas: receita ? undefined : catalogo });
    return distribuir(montado, { catalogo, politica: politicaDe(caderno), escolhido: receita, sugerido, pedido });
  },

  async responderPermissao(tarefaId, id, permitir, lembrar = false) {
    set({ pedidos: Object.fromEntries(Object.entries(get().pedidos).filter(([, p]) => p.id !== id)) });
    await hub("/permitir", { tarefa: tarefaId, id, permitir, lembrar });
    await atualizarIaDoHub();
  },

  async conectar(provedor, chave, lembrar = false, modelo) {
    if (get().modo === "hub") {
      const r = await hub<ResultadoConexao>("/conectar", { provedor, chave, ...(modelo ? { modelo } : {}) });
      await atualizarIaDoHub();
      return r;
    }
    if (!PROVEDORES[provedor].navegador) {
      throw new ErroMotor("config", `O ${PROVEDORES[provedor].nome} só funciona com o hub ligado.`, undefined, {
        texto: "Ligue o hub (npm run hub) e abra o painel por ele: http://localhost:4321",
      });
    }
    const teste = await testarIa(provedor, chave.trim(), { completo: true, ...(modelo ? { modelo } : {}) });
    const conexoes = { ...get().conexoes, [provedor]: { chave: chave.trim(), lembrar, desde: new Date().toISOString(), onde: "navegador" as const } };
    gravarLembradas(conexoes);
    // Conectou de novo: as falhas daquela IA podem ser tentadas outra vez.
    const falhas = Object.fromEntries(Object.entries(get().falhas).filter(([, f]) => f.provedor !== provedor));
    set({ conexoes, falhas });
    return { teste, daEquipe: virarDaEquipe(provedor, teste.modelo) };
  },

  async desconectar(provedor) {
    if (get().modo === "hub") {
      await hub("/desconectar", { provedor });
      await atualizarIaDoHub();
      return;
    }
    const { [provedor]: _removida, ...conexoes } = get().conexoes;
    gravarLembradas(conexoes);
    for (const t of Object.values(get().trabalhos)) if (t.provedor === provedor) t.controle?.abort();
    set({ conexoes });
  },

  async testar(provedor, modelo) {
    if (get().modo === "hub") return (await hub<{ teste: ResultadoTeste }>("/testar", { provedor, modelo })).teste;
    const chave = get().conexoes[provedor]?.chave;
    if (chave === undefined) throw new ErroMotor("chave", `O ${PROVEDORES[provedor].nome} não está conectado.`);
    return testarIa(provedor, chave, modelo ? { modelo } : {});
  },

  async modelos(provedor) {
    if (get().modo === "hub") return (await hub<{ modelos: ModeloIa[] }>(`/modelos?provedor=${provedor}`)).modelos;
    return listarModelos(provedor, get().conexoes[provedor]?.chave);
  },

  tentarDeNovo(tarefaId) {
    const prefixo = chaveDaEtapa(tarefaId, "");
    set({ falhas: Object.fromEntries(Object.entries(get().falhas).filter(([chave]) => !chave.startsWith(prefixo))) });
    if (get().modo === "hub") void hub("/tentar", { tarefa: tarefaId }).then(atualizarIaDoHub, () => undefined);
  },

  async trocarIa(tarefaId, noId, provedor) {
    await hub("/trocar", { tarefa: tarefaId, no: noId, provedor });
    await atualizarIaDoHub();
  },

  async interromper(tarefaId, noId) {
    if (get().modo !== "hub") {
      get().trabalhos[chaveDaEtapa(tarefaId, noId)]?.controle?.abort();
      return;
    }
    await hub("/interromper", { tarefa: tarefaId, no: noId });
    await atualizarIaDoHub();
  },

  iniciar(chave, trabalho) {
    set((s) => ({ trabalhos: { ...s.trabalhos, [chave]: trabalho } }));
  },

  terminar(chave, controle) {
    // Só tira o trabalho se ainda for o mesmo (outro pode ter começado no lugar).
    if (get().trabalhos[chave]?.controle !== controle) return;
    const { [chave]: _feito, ...trabalhos } = get().trabalhos;
    set({ trabalhos });
  },

  falhar(chave, falha) {
    set((s) => ({ falhas: { ...s.falhas, [chave]: falha } }));
  },
}));

// ───────────── Modo hub ─────────────

interface EstadoDoHub {
  conexoes: { provedor: Provedor; desde: string; onde: "sistema" | "arquivo" }[];
  trabalhos: Record<string, Trabalho>;
  falhas: Record<string, Falha>;
  pedidos?: Record<string, PedidoPermissao>;
  historico?: HistoricoDasIas;
  respostas?: Record<string, RespostaAoVivo>;
}

/** Traz do hub quais IAs estão conectadas e o que estão fazendo. */
export async function atualizarIaDoHub(): Promise<void> {
  try {
    const resposta = await fetch("/api/ia");
    if (!resposta.ok) return; // hub antigo: o painel avisa em outro lugar
    const e = (await resposta.json()) as EstadoDoHub;
    useMotores.setState({
      conexoes: Object.fromEntries(e.conexoes.map((c) => [c.provedor, { desde: c.desde, onde: c.onde }])),
      trabalhos: e.trabalhos,
      falhas: e.falhas,
      pedidos: e.pedidos ?? {},
      historico: e.historico ?? {},
      respostas: e.respostas ?? {},
    });
  } catch {
    // sem hub agora: a sincronia mostra "reconectando"
  }
}

/**
 * O painel achou o hub: a partir daqui, quem guarda as chaves e faz as etapas é ele. Chaves que
 * estavam neste navegador vão para o cofre do sistema (mais seguro) e saem daqui.
 */
export async function ativarModoHub(): Promise<void> {
  const locais = Object.entries(useMotores.getState().conexoes).filter(([, c]) => c?.chave) as [Provedor, Conexao][];
  for (const t of Object.values(useMotores.getState().trabalhos)) t.controle?.abort();
  useMotores.setState({ modo: "hub", conexoes: {}, trabalhos: {}, falhas: {}, pedidos: {}, respostas: {} });
  modoDeExecucao.hub = true;
  armazenamento.apagar(LEMBRADAS);
  await atualizarIaDoHub();
  const levadas: string[] = [];
  for (const [provedor, c] of locais) {
    if (useMotores.getState().conexoes[provedor]) continue;
    try {
      await hub("/conectar", { provedor, chave: c.chave });
      levadas.push(PROVEDORES[provedor].nome);
    } catch {
      // chave que não passa mais no teste: a pessoa conecta de novo pela tela
    }
  }
  if (levadas.length) {
    await atualizarIaDoHub();
    useLoja.getState().avisar(`${levadas.join(" e ")}: chave levada deste navegador para o cofre do sistema, guardado pelo hub.`);
  }
}

// ───────────── O que já existe no computador (v5, D33) ─────────────

export interface ModeloOllama {
  id: string;
  tamanhoGb: number;
  ferramentas?: boolean;
  pensa?: boolean;
}

export interface EstadoOllama {
  instalado: boolean;
  rodando: boolean;
  versao?: string;
  modelos: ModeloOllama[];
  recomendado: { id: string; tamanhoGb: number; motivo: string };
  memoriaGb: number;
  plataforma: "linux" | "windows" | "mac" | "outro";
}

export interface Deteccao {
  codex: { instalado: boolean; versao?: string; conta?: { tipo: "chatgpt" | "apiKey" | null; email?: string | null; plano?: string | null } };
  ollama: EstadoOllama;
  /** D39: o Claude Code instalado, e se a pessoa já entrou nele (o hub conecta sozinho se sim). */
  claudeCode?: { instalado: boolean; versao?: string; conta?: { logado: boolean; metodo?: string } };
  /** Etapa 43: o agy (Antigravity) instalado, e se a pessoa já entrou nele (o hub conecta sozinho se sim). */
  antigravity?: { instalado: boolean; versao?: string; logado?: boolean };
  /** Etapa 42: as IAs de terminal (onde estão, as outras cópias, se a pessoa já entrou). */
  clis?: (EstadoDoCli & { logado?: boolean })[];
}

// ───────────── Etapa 42: as IAs de terminal (instalar, entrar, a cópia que o hub usa) ─────────────

export type Cli = "codex" | "claude_code" | "antigravity";
/** A ordem na tela: o Codex, o Claude Code e o Antigravity (D103). */
export const CLIS: readonly Cli[] = ["codex", "claude_code", "antigravity"];
/** A IA de cada programa (a conexão que aparece quando a pessoa entra). */
export const PROVEDOR_DO_CLI: Record<Cli, Provedor> = { codex: "codex", claude_code: "claude_code", antigravity: "antigravity" };

export interface CopiaDoCli {
  caminho: string;
  origem: "oficial" | "npm" | "homebrew" | "winget" | "app" | "caminho" | "ambiente";
  versao?: string;
  funciona: boolean;
}

export interface ProgressoDaInstalacao {
  fase: "baixando" | "instalando" | "conferindo" | "pronto" | "erro";
  linhas: string[];
  erro?: string;
  jaEstava?: boolean;
  inicio: string;
}

export interface LoginDoCli {
  fase: "abrindo" | "esperando" | "pronto" | "erro";
  url?: string;
  /** O programa abre o navegador sozinho (o painel só mostra o link, para abrir de novo). */
  abreSozinho: boolean;
  pedeCodigo: boolean;
  codigoEnviado?: boolean;
  noTerminal?: boolean;
  erro?: string;
}

export interface EstadoDoCli {
  cli: Cli;
  nome: string;
  caminho?: string;
  versao?: string;
  escolha?: "hub" | "pessoa";
  doHub: boolean;
  pasta: string;
  pastaFixa: boolean;
  copias: CopiaDoCli[];
  doAmbiente: boolean;
  instalacao?: ProgressoDaInstalacao;
  login?: LoginDoCli;
}

/** Instalar, entrar e escolher a cópia, pelo hub (/api/ia/clis). */
export const programas = {
  estado: async () => (await hub<{ clis: EstadoDoCli[] }>("/clis")).clis,
  instalar: async (cli: Cli, atualizar = false) => (await hub<{ instalacao: ProgressoDaInstalacao }>("/clis/instalar", { cli, atualizar })).instalacao,
  cancelar: async (cli: Cli) => void (await hub("/clis/cancelar", { cli })),
  usar: async (cli: Cli, caminho: string) => (await hub<{ cli: EstadoDoCli }>("/clis/usar", { cli, caminho })).cli,
  entrar: async (cli: Cli) => (await hub<{ login: LoginDoCli }>("/clis/entrar", { cli })).login,
  codigo: async (cli: Cli, codigo: string) => (await hub<{ login: LoginDoCli }>("/clis/codigo", { cli, codigo })).login,
  terminal: async (cli: Cli) => (await hub<{ login: LoginDoCli }>("/clis/terminal", { cli })).login,
};

/** "~/.local/bin/claude" no lugar de "/home/ana/.local/bin/claude" (e o mesmo no Windows e no macOS). */
export const caminhoCurto = (caminho: string) => caminho.replace(/^(\/home\/[^/]+|\/Users\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)(?=[\\/]|$)/, "~");

/** Sem hub não dá para procurar nada no computador. */
const NADA_DETECTADO: Deteccao = {
  codex: { instalado: false },
  claudeCode: { instalado: false },
  ollama: { instalado: false, rodando: false, modelos: [], recomendado: { id: "qwen3:4b", tamanhoGb: 2.5, motivo: "equilibrado" }, memoriaGb: 0, plataforma: "outro" },
};

/**
 * Procura, pelo hub, o Codex (e se já tem conta) e o Ollama neste computador. Se o Codex já
 * estiver logado, o hub conecta sozinho. Sem hub, não dá para procurar: devolve nada achado.
 */
export async function detectarNoComputador(): Promise<Deteccao> {
  if (useMotores.getState().modo !== "hub") return NADA_DETECTADO;
  const d = await hub<Deteccao>("/detectar");
  await atualizarIaDoHub();
  return d;
}

export interface ProgressoOllama {
  modelo: string;
  status: string;
  total: number;
  feito: number;
  pronto: boolean;
  erro?: string;
}

/** Baixar um modelo no Ollama pelo hub (D35): começa, acompanha e cancela. */
export const downloadOllama = {
  comecar: async (modelo: string) => (await hub<{ progresso: ProgressoOllama }>("/ollama/baixar", { modelo })).progresso,
  progresso: async () => (await hub<{ progresso: ProgressoOllama | null }>("/ollama/baixar")).progresso,
  cancelar: async () => void (await hub("/ollama/cancelar", {})),
};

/** Começa o login com o ChatGPT pelo Codex: devolve o endereço para abrir no navegador. */
export async function entrarNoCodex(): Promise<string> {
  return (await hub<{ authUrl: string }>("/codex/entrar", {})).authUrl;
}

// ───────────── Conectar a conta do OpenRouter (volta do login) ─────────────

const PENDENTE = "hubagentes:openrouter-pendente";

/** Leva para o login do OpenRouter. Na volta, concluirConexaoPendente() troca o código pela chave. */
export async function conectarOpenRouter(lembrar = false, volta: "motores" | "inicio" = "motores"): Promise<void> {
  const verificador = novoVerificador();
  // O verificador vai para o sessionStorage (só esta aba), como sugere o OpenRouter.
  sessionStorage.setItem(PENDENTE, JSON.stringify({ verificador, lembrar, volta }));
  // Sem o "#/...": o OpenRouter acrescenta ?code= ao endereço, e ele tem que vir antes do #.
  const retorno = `${location.origin}${location.pathname}`;
  location.assign(enderecoDeConexao(retorno, await desafioS256(verificador)));
}

/**
 * Se a página abriu na volta do login (?code=...), troca o código pela chave, conecta (no hub
 * ou aqui) e limpa o endereço. Devolve o resultado, undefined se não havia nada pendente, e
 * lança ErroMotor se falhou. Chame depois de saber se há hub (o modo decide onde a chave fica).
 */
export async function concluirConexaoPendente(): Promise<(ResultadoConexao & { volta: "motores" | "inicio" }) | undefined> {
  const codigo = new URLSearchParams(location.search).get("code");
  const pendente = sessionStorage.getItem(PENDENTE);
  if (!codigo || !pendente) return undefined;
  sessionStorage.removeItem(PENDENTE);
  const { verificador, lembrar, volta = "motores" } = JSON.parse(pendente) as { verificador: string; lembrar: boolean; volta?: "motores" | "inicio" };
  history.replaceState(null, "", `${location.pathname}#/${volta === "inicio" ? "" : "motores"}`);
  const chave = await trocarCodigo(codigo, verificador);
  return { ...(await useMotores.getState().conectar("openrouter", chave, lembrar)), volta };
}

// ───────────── A frase do momento, sabendo das IAs ─────────────

/**
 * O que está acontecendo agora numa execução aberta, com as IAs: quem está trabalhando em
 * qual IA, ou quem parou e por quê. `parada` = a etapa espera a pessoa decidir.
 */
/** O nome do arquivo de um caminho (Windows ou não). */
const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).filter(Boolean).at(-1) ?? caminho;

/**
 * D53: o que o agente está fazendo agora, numa frase de chat de IA ("Pensando", "Pesquisando na
 * web: …", "Salvando posts.pdf", "Escrevendo"), no lugar da instrução que ele recebeu.
 */
export function fazendoAgora(t: Pick<Trabalho, "fase" | "ferramenta" | "alvo" | "parcial" | "vez">): string {
  const alvo = t.alvo?.trim();
  if (t.fase === "permissao") return "Esperando a sua permissão";
  if (t.fase === "delegando" && alvo) return `Pedindo ajuda ao ${alvo}`;
  if (t.fase === "conferindo") return alvo ? `Conferindo a entrega: rodando ${alvo}` : "Conferindo a entrega";
  if (t.fase === "ferramenta" && t.ferramenta) {
    const arquivo = alvo ? ` ${nomeDoArquivo(alvo)}` : "";
    switch (t.ferramenta) {
      case "buscar_web":
        return alvo ? `Pesquisando na web: "${alvo}"` : "Pesquisando na web";
      case "ler_pagina":
        return alvo ? `Lendo a página ${alvo.replace(/^https?:\/\//, "").slice(0, 60)}` : "Lendo uma página";
      case "ler_arquivo":
      case "ler_codigo":
        return `Lendo${arquivo || " um arquivo"}`;
      case "listar_pasta":
        return "Olhando a pasta";
      case "salvar_arquivo":
        return `Salvando${arquivo || " o arquivo"}`;
      case "editar_codigo":
        return `Editando${arquivo || " o código"}`;
      case "buscar_codigo":
        return "Procurando no código";
      case "consultar_dados":
        return "Consultando os dados";
      case "fazer_grafico":
        return "Desenhando o gráfico";
      case "terminal":
        return "Rodando um comando";
      case "git":
        return "Usando o git";
      case "enviar_email":
        return alvo ? `Preparando o e-mail para ${alvo}` : "Preparando o e-mail";
      case "github":
        return "Usando o GitHub";
      default:
        return `Usando ${t.ferramenta}`;
    }
  }
  if (t.parcial?.trim()) return "Escrevendo";
  return (t.vez ?? 1) > 1 ? "Tentando de novo" : "Pensando";
}

export function fraseViva(
  bloco: BlocoExecucao,
  trabalho: Trabalho | undefined,
  falha: Falha | undefined,
  /** D38: todos os trabalhos da tarefa (ramos em paralelo). Com dois ou mais, a frase cita todos. */
  todos: readonly Trabalho[] = [],
): { texto: string; parada: boolean } {
  const linha = (noId: string) => bloco.atividades.find((a) => a.noId === noId);
  // D82: a parte pelo título, entre aspas ("Separar os e-mails" parou: ...).
  const nomeDe = (noId: string) => `"${linha(noId)!.nome}"`;
  const juntos = todos.filter((t) => linha(t.noId)?.status === "trabalhando" && t.fase !== "permissao");
  if (!falha && juntos.length > 1 && trabalho?.fase !== "permissao") {
    const nomes = juntos.map((t) => nomeDe(t.noId));
    const lista = `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
    const ias = [...new Set(juntos.map((t) => nomeCurto(t.provedor)))].join(" e ");
    return { texto: `Trabalhando ao mesmo tempo em ${lista}, com ${ias}`, parada: false };
  }
  if (falha?.alternativa && linha(falha.noId)?.status === "trabalhando") {
    return { texto: `${nomeDe(falha.noId)} espera você: posso fazer com ${nomeCurto(falha.alternativa.provedor)}?`, parada: true };
  }
  if (falha && linha(falha.noId)?.status === "trabalhando") {
    return { texto: `${nomeDe(falha.noId)} parou: ${falha.mensagem.replace(/\.$/, "")}`, parada: true };
  }
  if (trabalho && linha(trabalho.noId)?.status === "trabalhando" && trabalho.fase === "permissao") {
    return { texto: `${nomeDe(trabalho.noId)}: a IA pediu sua permissão`, parada: true };
  }
  if (trabalho && linha(trabalho.noId)?.status === "trabalhando" && trabalho.fase === "delegando" && trabalho.alvo) {
    return { texto: `${nomeDe(trabalho.noId)}: pedindo ajuda (${trabalho.alvo})`, parada: false };
  }
  if (trabalho && linha(trabalho.noId)?.status === "trabalhando" && trabalho.fase === "ferramenta" && trabalho.ferramenta) {
    const f = fazendoAgora(trabalho);
    return { texto: `${nomeDe(trabalho.noId)}: ${f.charAt(0).toLowerCase()}${f.slice(1)}`, parada: false };
  }
  if (trabalho && linha(trabalho.noId)?.status === "trabalhando") {
    const nome = nomeCurto(trabalho.provedor);
    const de_novo = (trabalho.vez ?? 1) > 1 ? " (tentando de novo)" : "";
    return { texto: `Trabalhando em ${nomeDe(trabalho.noId)} com ${nome}${de_novo}`, parada: false };
  }
  return { texto: fraseDoMomento(bloco), parada: false };
}
