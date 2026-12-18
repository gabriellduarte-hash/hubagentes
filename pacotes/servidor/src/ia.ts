/**
 * As IAs no hub (D25; D82): o hub faz sozinho as partes das tarefas, mesmo com o painel
 * fechado, e guarda as chaves no cofre do sistema.
 *
 * - Quem faz: a IA da parte, ou a IA principal (caderno.motor_padrao), ou a que o hub escolher.
 * - Execução começada por uma IA conectada por MCP (Claude Code, por exemplo) fica com ela:
 *   o hub não disputa a etapa.
 * - Material de entrada e aprovações continuam com a pessoa.
 * - Falhou: tenta de novo sozinho quando faz sentido (modelo fora do ar, erro do provedor,
 *   limite por minuto); senão a etapa para com o motivo e o que fazer, e espera a pessoa.
 * - Antes de entregar, confere se a etapa ainda é a mesma: se alguém entregou ou cancelou no
 *   meio, a resposta é descartada.
 * - Ferramentas (etapa 3): a IA da parte usa as da receita (ler, listar, salvar...). Cada
 *   uso passa pelo motor de permissões; quando precisa perguntar, a etapa para até a pessoa
 *   responder no painel. Cada uso vira uma linha na conversa.
 */
import Anthropic from "@anthropic-ai/sdk";
import {
  anexosDaExecucao,
  corrigiu,
  type HistoricoDasIas,
  type Ferramenta,
  MODELOS_CLAUDE,
  MODELOS_CLAUDE_CODE,
  dizQueEnviouEmail,
  etapasNaoFeitas,
  numerosParaGuardar,
  montarRoteiro,
  type Roteiro,
  emailsDoPedido,
  type Ajuda,
  type Buscar,
  type Catalogo,
  ErroMotor,
  chaveDaEtapa,
  distribuir,
  nomeCurto,
  registrarNaTarefa,
  registrarRecado,
  ErroHub,
  recadosDaExecucao,
  notaDosRecados,
  entregarEtapa,
  paraOModelo,
  partesDoNo,
  PORTA_DE_ENTRADA,
  type Etapa,
  etapasAtuais,
  politicaDe,
  type Politica,
  simultaneasDo,
  type Tarefa,
  ferramentasDoCargo,
  listarModelos,
  type ModeloIa,
  modeloDoPerfil,
  modeloReserva,
  montarInstrucoes,
  motorDoRoteiro,
  motorEfetivo,
  ATUALIZAR_PROJETO,
  emailsNoTexto,
  ORDEM_PROVEDORES,
  REVISOR,
  necessidadesDaEtapa,
  nomeDaIa,
  sugerirIa,
  aprovacoesDaTarefa,
  aprovadoAntes,
  autonomiaDe,
  type PermissaoRegistrada,
  estimarTokens,
  janelaDoModelo,
  montarPacote,
  orcamentoDe,
  pecasDaEtapa,
  BUSCAR_NO_PROJETO,
  USAR_SKILL,
  skillsDaReceita,
  textoDaSkill,
  checkpointDaEtapa,
  notaDeRetomada,
  notaDaTarefa,
  nomeDoNo,
  separarRegistro,
  PEDIR_AJUDA,
  type PlanoDaEquipe,
  planejar,
  type Provedor,
  PROVEDORES,
  registrarFerramenta,
  type ResultadoTeste,
  testarIa,
  type TipoErroMotor,
  type Vida,
  viaDoMotor,
  vidaNova,
  type EscolhaDeIa,
  escolherIa,
  type Motor,
  MODOS_DA_TAREFA,
  type ModoDaTarefa,
  type PermissaoDeTroca,
  ferramentasDaEtapa,
  type ModosEfetivos,
  modosDosServicos,
  nomeDeArquivo,
  type Servico,
  motivoDeFora,
  servicoDaFerramenta,
  SERVICOS,
  adaptadorDaIa,
  capacidadesDaIa,
  type EventoDoMotor,
  mudancaNoTrabalho,
  type SessaoDoMotor,
  type Afazer,
  type ContextoOcupado,
  textoDaRetomada,
  DO_HUB_POR_PROPRIA,
  FERRAMENTAS_DO_ACP,
  FERRAMENTAS_DO_CLAUDE_CODE,
  pedidoDaPropria,
  usoDaPropria,
  type RegistroDaEtapa,
  type UsoDeFerramenta,
} from "@hubagentes/nucleo";
import { z } from "zod";
import { comandoDoAcp, testarAcp } from "./acp";
import { caminhoDoAnexo } from "./anexos";
import { criarBaixador, detectarOllama, type EstadoOllama } from "./ollama";
import type { Armazem } from "./armazem";
import { curto, executarFerramenta, type PedidoDePermissao, perguntaDaDuvida } from "./caixa";
import type { Cofre, ConexaoIa } from "./cofre";
import { type ContaEmail, type enviarEmail, lerConfig } from "./integracoes";
import type { CodexDoHub, ContaCodex } from "./codex";
import type { ClaudeCodeDoHub, ContaClaudeCode } from "./claude-code";
import type { ClisDoHub, EstadoDoCli } from "./clis";
import type { DecisaoDoHub, Gateway, PedidoDoMotor } from "./gateway";
import { conversarComClaude, type CriarClaude, type MotorDeExecucao, motorAcp, motorAntigravity, motorClaude, motorClaudeCode, motorCodex, motorDeChat } from "./motores";
import { type Conversas, criarConversas, type RespostaIa } from "./conversa";
import type { AntigravityDoHub, DeteccaoAntigravity } from "./antigravity";
import { lerLimites, limiteAtingido } from "./limites";
import type { CodigoDasExtensoes } from "@hubagentes/sdk";
import type { ClientesMcp } from "./mcp-cliente";
import { type GoogleMcp, type ResponderAoGoogle, SERVICOS_GOOGLE, servicosDoCargo } from "./google-mcp";
import type { Acao, Permissoes } from "./permissoes";
import { atualizarProjeto, contextoDaConversaNoProjeto, type ProjetoDaEtapa, projetoDaEtapa } from "./projetos";
import { achadosParaOModelo, buscarNoHistorico } from "./historico";
import { mkdirSync } from "node:fs";
import { basename, dirname, isAbsolute, join, sep } from "node:path";
import { salvarConclusoes } from "./saidas";
import { type Comparacoes, criarComparacoes } from "./comparacao";
import { arquivos as nArquivos, type CopiaDaPasta, type Copias, criarCopias, type FotoDaPasta } from "./copias";
import { enviarComCuidado, frasesDoNaoEnvio } from "./envios";
import { type ArquivoSalvo, conferirCriterios, type ResultadoDoComando, type ResultadoDosCriterios } from "./criterios";
import { rodarTestesDoHub } from "./codigo";

/** Etapa 39: as ferramentas cujo resultado é dado (leem, consultam, desenham, buscam). */
const FERRAMENTAS_DE_DADOS = new Set(["ler_arquivo", "consultar_dados", "fazer_grafico", "buscar_web", "ler_pagina", "ler_codigo", "terminal"]);

/** Os números do resultado de uma ferramenta de dados, para a conferência (vazio: nada a guardar). */
function numerosDoUso(ferramenta: string, resultado: string): { numeros?: number[] } {
  if (!FERRAMENTAS_DE_DADOS.has(ferramenta) || !resultado) return {};
  const numeros = numerosParaGuardar(resultado.slice(0, 200_000));
  return numeros.length ? { numeros } : {};
}

/**
 * D53: sobre o que a ferramenta da vez trabalha, para o HUD mostrar como num chat ("Pesquisando
 * na web: …", "Lendo planilha.xlsx"): o arquivo, a busca, a página ou o destino do e-mail.
 */
/**
 * Etapa 31: os parâmetros de um uso, para os detalhes do cartão. O texto longo (o conteúdo salvo, o
 * corpo do e-mail) vai cortado: o cartão mostra o começo, e o arquivo continua no visualizador.
 */
export function parametrosDoUso(argumentos: Record<string, unknown>): string {
  const curtos = Object.fromEntries(
    Object.entries(argumentos).map(([k, v]) => [k, typeof v === "string" && v.length > 300 ? `${v.slice(0, 300)}… (${v.length.toLocaleString("pt-BR")} caracteres)` : v]),
  );
  return JSON.stringify(curtos, null, 2).slice(0, 2000);
}

export function alvoDoUso(argumentos: Record<string, unknown>): string | undefined {
  for (const chave of ["caminho", "consulta", "url", "para", "repositorio"]) {
    const v = argumentos[chave];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 200);
  }
  return undefined;
}

export interface TrabalhoIa {
  tarefaId: string;
  noId: string;
  tentativa: number;
  provedor: Provedor;
  modelo: string;
  inicio: string;
  /** Tentativa automática (1 = primeira). */
  vez: number;
  /**
   * pensando = esperando o modelo; ferramenta = usando uma; permissao = esperando a pessoa;
   * delegando = um colega está ajudando; conferindo = o hub confere a entrega (Etapa 39: os testes).
   */
  fase: "pensando" | "ferramenta" | "permissao" | "delegando" | "conferindo";
  ferramenta?: string | undefined;
  /** O arquivo ou pasta da ferramenta em uso ("~/Documentos/relatorio.xlsx"). */
  alvo?: string | undefined;
  /** O texto que o modelo está escrevendo agora (streaming), o final dele. */
  parcial?: string | undefined;
  /** Etapa 27: por que esta IA, quando foi o hub que escolheu ("escolhida para esta etapa: código"). */
  escolha?: string | undefined;
  /** Etapa 23: a sessão do motor (Codex, Claude Code) e se ela continuou a de uma tentativa anterior. */
  sessao?: SessaoDoMotor | undefined;
  /** Etapa 45: a lista de afazeres que a IA mantém (Codex, Claude Code). */
  afazeres?: readonly Afazer[] | undefined;
  /** Etapa 45: o contexto ocupado pela etapa (a IA diz, ou o hub conta o que mandou). */
  contexto?: ContextoOcupado | undefined;
}

/** Uma ferramenta esperando a pessoa permitir (a etapa está parada nisso). */
export interface PedidoIa extends Omit<PedidoDePermissao, "caminho"> {
  id: string;
  tarefaId: string;
  noId: string;
  /** A parte que pediu (o título dela). */
  parte: string;
  /** Caminho curto ("~/...") para a tela. */
  caminho: string;
  caminhoCompleto: string;
  desde: string;
}

/**
 * Etapa 27: a IA que pode fazer a etapa, mas muda os dados de lugar ou o custo: espera a pessoa
 * permitir (o botão "Fazer com ..." na falha).
 */
export interface AlternativaIa {
  provedor: Provedor;
  permissao: PermissaoDeTroca;
  /** No que ela combina com a etapa ("código e usa ferramentas"). */
  motivo: string;
}

export interface FalhaIa {
  tarefaId: string;
  noId: string;
  tentativa: number;
  provedor: Provedor;
  modelo: string;
  tipo: TipoErroMotor;
  mensagem: string;
  ajuda?: Ajuda | undefined;
  alternativa?: AlternativaIa | undefined;
}

/** Etapa 27: até quantas vezes uma etapa troca de IA sozinha quando a dela falha. */
export const MAXIMO_DE_TROCAS = 2;

/** Por etapa (D38): a chave é `chaveDaEtapa(tarefa, bloco)`, porque uma tarefa pode ter várias rodando. */
export interface EstadoIa {
  conexoes: ConexaoIa[];
  /** Etapa 26: o que o hub já viu de cada IA (o Desempenho de 30 dias e a última comparação). */
  historico: HistoricoDasIas;
  trabalhos: Record<string, TrabalhoIa>;
  falhas: Record<string, FalhaIa>;
  /** A ferramenta esperando permissão, por etapa. */
  pedidos: Record<string, PedidoIa>;
  /** Etapa 46: as respostas da conversa chegando, pela tarefa (ou "conversa:<id>", no início). */
  respostas: Record<string, RespostaIa>;
}

export interface ResultadoConexao {
  conexao: ConexaoIa;
  teste: ResultadoTeste;
  /** Virou a IA principal (não havia outra). */
  daEquipe: boolean;
}

export interface OpcoesIa {
  /** O comando do Ollama (para saber se está instalado); os testes trocam. */
  comandoOllama?: string[];
  armazem: Armazem;
  catalogo: Catalogo;
  cofre: Cofre;
  permissoes: Permissoes;
  pastaSaidas: string;
  buscar?: Buscar;
  agora?: () => Date;
  novoId?: () => string;
  /** Chamado quando trabalhos, falhas ou conexões mudam (o hub avisa o painel). */
  aoMudar?: () => void;
  /** Esperas entre as tentativas automáticas, em ms (os testes usam zero). */
  esperas?: readonly number[];
  /** Tempo máximo de uma etapa, em ms. */
  limite?: number;
  /** DNS simulado nos testes (ler_pagina confere os endereços). */
  resolver?: (host: string) => Promise<{ address: string }[]>;
  /** Servidores MCP de fora, cujas ferramentas as IAs podem usar (etapa 8). */
  mcp?: ClientesMcp;
  /** Etapa 13: o código das tools e integrações instaladas (isolado.ts), pelo cargo. */
  extensoes?: CodigoDasExtensoes;
  /** D64: o Google da pessoa pelos servidores MCP oficiais (Gmail, Agenda, Drive). */
  google?: GoogleMcp;
  /** Envio de e-mail simulado nos testes. */
  criarTransporte?: Parameters<typeof enviarEmail>[3];
  /** D53: imprimir HTML em PDF (o app desktop dá; fora dele, salvar .pdf avisa). */
  gerarPdf?: ((html: string) => Promise<Uint8Array>) | undefined;
  /** Etapa 33: a cópia das pastas antes de cada parte que escreve (o "Desfazer"). */
  copias?: Copias;
  /** Etapa 39: como o hub roda os testes de um projeto para conferir a parte (os testes trocam). */
  testar?: (pasta: string, comando: string, sinal?: AbortSignal) => Promise<ResultadoDoComando>;
  /** O Codex instalado pela pessoa (o plano do ChatGPT), rodando como motor. */
  codex?: CodexDoHub;
  /** O Claude Code instalado e logado pela pessoa (o plano do Claude), rodando como motor (D39). */
  claudeCode?: ClaudeCodeDoHub;
  /** Etapa 42: as IAs de terminal achadas, instaladas e logadas pelo hub (Codex, Claude Code, agy). */
  clis?: ClisDoHub;
  /** O Tool Gateway (D39): as ferramentas do hub por MCP para motores com laço próprio. */
  gateway?: Gateway;
  /** Etapa 43: o Antigravity (experimental), pelo agy, com a conta Google da pessoa. */
  antigravity?: AntigravityDoHub;
  /** Como criar o cliente do SDK da Anthropic (os testes trocam o fetch). */
  criarClaude?: CriarClaude;
}

export interface Deteccao {
  codex: { instalado: boolean; versao?: string | undefined; conta?: ContaCodex | undefined };
  /** D39: o Claude Code instalado, e se a pessoa já entrou nele. */
  claudeCode: { instalado: boolean; versao?: string | undefined; conta?: ContaClaudeCode | undefined };
  ollama: EstadoOllama;
  /** Etapa 43: o agy instalado, e se a pessoa já entrou nele. */
  antigravity?: DeteccaoAntigravity | undefined;
  /** Etapa 42: as IAs de terminal (onde estão, as outras cópias, se a pessoa já entrou). */
  clis?: (EstadoDoCli & { logado?: boolean | undefined })[] | undefined;
}

export interface IaDoHub {
  estado(): EstadoIa;
  /** Começa o que der. Idempotente: pode chamar a cada mudança. Devolve as promessas iniciadas. */
  rodar(): Promise<void>[];
  /** `modelo`: testa este (o Ollama escolhido pela pessoa); sem ele, o recomendado. */
  conectar(provedor: Provedor, chave: string, modelo?: string): Promise<ResultadoConexao>;
  desconectar(provedor: Provedor): void;
  testar(provedor: Provedor, modelo?: string): Promise<ResultadoTeste>;
  modelos(provedor: Provedor): Promise<ModeloIa[]>;
  tentarDeNovo(tarefaId: string): void;
  /**
   * Etapa 27: a pessoa permite que a etapa vá com esta IA (a que muda os dados de lugar ou o
   * custo), ou escolhe outra. Lança ErroMotor se a etapa não espera mais ou a IA não está conectada.
   */
  trocarIa(tarefaId: string, noId: string, provedor: Provedor): void;
  /** A pessoa respondeu a um pedido de permissão. `lembrar` autoriza a pasta de vez. */
  responder(tarefaId: string, pedidoId: string, permitir: boolean, lembrar?: boolean): void;
  /**
   * Etapa 31: a pessoa parou uma etapa no meio (o "Parar" do cartão da operação). A IA é
   * interrompida, a conversa registra, e a etapa espera um "Tentar de novo". false: não rodava.
   */
  interromper(tarefaId: string, noId: string): boolean;
  /**
   * Etapa 46 (D106): o recado da pessoa durante a execução. Fica na execução; a etapa que roda
   * para sem contar como falha e recomeça já com ele (na mesma sessão, no Codex e no Claude Code).
   * As próximas etapas também recebem. Lança sem execução aberta.
   */
  recado(tarefaId: string, texto: string): { recomecadas: number };
  /** Os limites mudaram: etapas paradas por limite tentam de novo. */
  limitesMudaram(): void;
  /** A IA principal monta o plano de um pedido (etapa 5). */
  planejar(pedido: string): Promise<PlanoDaEquipe>;
  /**
   * O roteiro de um pedido (D37), já com quem faz cada etapa (D38). `cargo`: quem a pessoa escolheu
   * (a IA dele monta). Sem ele, o automático: a IA do Dot monta e distribui pela equipe; o que ficar
   * sem dono vai para `sugerido`.
   */
  roteiro(pedido: string, anexos: readonly string[], receita?: string, sugerido?: string): Promise<Roteiro>;
  /** O que já existe no computador: Codex (e se está logado) e Ollama (e os modelos). */
  detectar(): Promise<Deteccao>;
  /** Começa o login do ChatGPT pelo Codex; devolve o endereço para abrir no navegador. */
  entrarNoCodex(): Promise<{ authUrl: string }>;
  /** Baixa um modelo no Ollama do computador (D35); o progresso vem em `ollama.progresso()`. */
  ollama: ReturnType<typeof criarBaixador>;
  /** Etapa 25: a mesma tarefa do Patch em cada IA escolhida, com o relatório. */
  comparacoes: Comparacoes;
  /** Etapa 46 (D106): a conversa, pela mesma IA das etapas, sem nada que mude algo. */
  conversas: Conversas;
  parar(): void;
}

/** Erros que costumam passar sozinhos: vale tentar de novo antes de chamar a pessoa. */
function passageiro(erro: unknown): boolean {
  if (!(erro instanceof ErroMotor)) return false;
  if (erro.tipo === "resposta" || erro.tipo === "modelo") return true;
  return erro.tipo === "cota" && erro.status === 429;
}

/** Etapa 25: o cargo que faz a tarefa da comparação (o Patch). */
const COMPARADO = "desenvolvedor";

const dormir = (ms: number, sinal: AbortSignal) =>
  new Promise<void>((pronto, falha) => {
    if (sinal.aborted) return falha(sinal.reason);
    const t = setTimeout(pronto, ms);
    sinal.addEventListener("abort", () => (clearTimeout(t), falha(sinal.reason)), { once: true });
  });

/** Etapa 33: as ferramentas do hub que escrevem nas pastas da pessoa (a parte que tem uma ganha a cópia). */
const FERRAMENTAS_QUE_ESCREVEM = ["salvar_arquivo", "editar_codigo", "terminal", "git"];

/**
 * §5.4: a nota de uma tarefa sem projeto. O pedido desta execução e a última entrega de cada outra
 * parte (no trabalho dividido); sem entrega de outra parte, nada (o pedido já é o material).
 */
function notaDaTarefaSemProjeto(nome: string, vida: Vida, execucaoId: string, noId: string, catalogo: Catalogo): string | undefined {
  const daExecucao = (vida.eventos ?? []).filter((e) => e.execucao_id === execucaoId);
  const nos = vida.execucao?.id === execucaoId ? vida.execucao.planta.fluxo.nos : [];
  const ultimas = new Map<string, string>();
  for (const e of daExecucao) if (e.tipo === "entrega" && e.no_id && e.no_id !== noId && nos.some((n) => n.id === e.no_id && n.tipo === "parte")) ultimas.set(e.no_id, e.texto);
  const entregas = [...ultimas].map(([id, texto]) => {
    const no = nos.find((n) => n.id === id);
    return { parte: no ? nomeDoNo(no, catalogo) : id, texto };
  });
  const pedido = daExecucao
    .filter((e) => e.tipo === "entrada")
    .map((e) => e.texto)
    .join("\n\n");
  return notaDaTarefa({ nome, pedido, entregas });
}

export function criarIa(op: OpcoesIa): IaDoHub {
  const buscar = op.buscar ?? fetch;
  const agora = op.agora ?? (() => new Date());
  const novoId = op.novoId ?? (() => crypto.randomUUID());
  const esperas = op.esperas ?? [5_000, 20_000];
  /** Por etapa: `chaveDaEtapa(tarefa, bloco)` (D38). */
  /** `recado`: parou pelo recado da pessoa (Etapa 46): recomeça sozinha, sem falha. */
  const trabalhos = new Map<string, TrabalhoIa & { controle: AbortController; interrompida?: boolean; recado?: boolean }>();
  /**
   * Etapa 27 (antes D40, a reserva): por etapa, a IA que assumiu nesta tentativa, porque a de antes
   * falhou ou porque a pessoa permitiu a troca. `tentadas`: as que já falharam (não voltam).
   */
  const trocas = new Map<string, { tentativa: number; para: Motor; tentadas: Provedor[]; motivo: string }>();
  /** As notas de troca já escritas (uma por etapa, tentativa e IA), para não repetir a cada volta. */
  const avisadas = new Set<string>();
  /** Etapa 33: a cópia das pastas antes de cada parte que escreve. */
  const copias = op.copias ?? criarCopias({ dados: op.armazem.pasta });
  /**
   * Etapa 27: as IAs que a pessoa permitiu numa execução (a que muda dados ou custo). As outras
   * etapas da mesma execução usam sem perguntar de novo.
   */
  const permitidas = new Map<string, Set<Provedor>>();
  const permitida = (execucaoId: string | undefined, p: Provedor) => !!execucaoId && !!permitidas.get(execucaoId)?.has(p);
  /**
   * Etapa 23: a sessão do motor de cada etapa, por execução e bloco. Numa nova tentativa do mesmo
   * bloco (Tentar de novo, a volta da revisão, um ajuste), a mesma IA continua a conversa dela.
   */
  const sessoesDoMotor = new Map<string, { provedor: Provedor; id: string }>();
  const SESSOES_GUARDADAS = 300;
  const lembrarSessao = (chave: string, provedor: Provedor, id: string) => {
    sessoesDoMotor.delete(chave);
    sessoesDoMotor.set(chave, { provedor, id });
    if (sessoesDoMotor.size > SESSOES_GUARDADAS) sessoesDoMotor.delete(sessoesDoMotor.keys().next().value!);
  };
  let parado = false;
  const falhas = new Map<string, FalhaIa>();
  const pedidos = new Map<string, PedidoIa & { resolver: (ok: boolean) => void }>();
  /** Listas de modelos por IA, guardadas por uma hora (para perfis e trocas de modelo). */
  const listas = new Map<Provedor, { quando: number; modelos: Promise<ModeloIa[]> }>();
  const modelosDe = (provedor: Provedor): Promise<ModeloIa[]> => {
    const guardada = listas.get(provedor);
    if (guardada && Date.now() - guardada.quando < 60 * 60_000) return guardada.modelos;
    const modelos = listarModelos(provedor, chaveDe(provedor), buscar);
    modelos.catch(() => listas.delete(provedor));
    listas.set(provedor, { quando: Date.now(), modelos });
    return modelos;
  };
  const avisar = () => op.aoMudar?.();
  // Download de modelo do Ollama (D35): ao terminar, o painel atualiza a lista e conecta.
  const baixador = criarBaixador({ buscar, aoMudar: () => avisar() });

  const chaveDe = (provedor: Provedor) => op.cofre.chave(provedor);
  /** A chave que o motor usa: a dele, ou a do Gemini no Antigravity (Etapa 24). */
  const chaveDoMotor = (_provedor: Provedor, chave: string) => chave;

  /** A execução foi começada por uma IA conectada por MCP: as etapas são dela. */
  const daIaConectada = (vida: Vida) => {
    const id = vida.execucao?.id;
    const inicio = vida.eventos.find((e) => e.tipo === "execucao_iniciada" && e.execucao_id === id);
    return typeof inicio?.dados?.via === "string" && inicio.dados.via !== "";
  };

  function rodar(): Promise<void>[] {
    if (parado) return [];
    const r = op.armazem.retrato();
    const promessas: Promise<void>[] = [];
    const politica = politicaDe(r.espaco.caderno);

    // Trabalho de etapa que não existe mais (entregue, cancelada, concluída): para.
    for (const t of trabalhos.values()) {
      const etapa = etapasAtuais(r.vidas[t.tarefaId] ?? vidaNova(), op.catalogo).find((e) => e.no_id === t.noId);
      if (etapa?.tentativa !== t.tentativa) t.controle.abort();
    }

    // D38: cada etapa em andamento (pode haver várias por tarefa, em ramos paralelos).
    for (const tarefa of r.espaco.tarefas) {
      const vida = r.vidas[tarefa.id];
      if (!vida?.execucao || daIaConectada(vida)) continue;
      for (const etapa of etapasAtuais(vida, op.catalogo)) {
        const feita = comecarEtapa(r, tarefa, vida, etapa, politica);
        if (feita) promessas.push(feita);
      }
    }
    return promessas;
  }

  /** O orçamento de tokens por execução (D38): passou, as próximas etapas param com o motivo. */
  /** Etapa 21: as IAs que já trabalharam nesta execução (fora o bloco `fora`), pela tabela de uso. */
  function provedoresDaExecucao(execucaoId: string, fora?: string): Provedor[] {
    return (
      op.armazem.db.prepare("SELECT DISTINCT provedor FROM uso WHERE execucao_id = ? AND (no_id IS NULL OR no_id != ?)").all(execucaoId, fora ?? "") as { provedor: Provedor }[]
    ).map((l) => l.provedor);
  }

  /** Etapa 21: a IA que fez cada parte que vem antes desta (atravessando aprovações e entradas). */
  function iasAntes(execucao: NonNullable<Vida["execucao"]>, noId: string): { no: string; provedor: Provedor }[] {
    const { nos, ligacoes } = execucao.planta.fluxo;
    const vistos = new Set<string>();
    const partes: string[] = [];
    const fila = ligacoes.filter((l) => l.para === noId).map((l) => l.de);
    while (fila.length) {
      const id = fila.shift()!;
      if (vistos.has(id)) continue;
      vistos.add(id);
      const no = nos.find((n) => n.id === id);
      if (no?.tipo === "parte") partes.push(id);
      else fila.push(...ligacoes.filter((l) => l.para === id).map((l) => l.de));
    }
    if (!partes.length) return [];
    return (
      op.armazem.db
        .prepare(`SELECT no_id AS no, provedor FROM uso WHERE execucao_id = ? AND no_id IN (${partes.map(() => "?").join(",")}) GROUP BY no_id`)
        .all(execucao.id, ...partes) as { no: string; provedor: Provedor }[]
    );
  }

  /** O modelo de uma IA quando o hub escolhe por ela (o resto escolhe o recomendado ao rodar). */
  function modeloPadraoDe(p: Provedor): string {
    if (p === "claude") return MODELOS_CLAUDE[0]!.id;
    return PROVEDORES[p].modeloExtra?.id ?? "";
  }

  /** Etapa 27: o motor de uma IA que o hub escolheu (a da equipe vai com o modelo dela). */
  function motorDaIa(p: Provedor, daEquipe: Motor | undefined): Motor {
    return daEquipe?.provedor === p ? daEquipe : { provedor: p, modelo: modeloPadraoDe(p) };
  }

  const alternativaDe = (e: EscolhaDeIa): AlternativaIa => ({ provedor: e.provedor, permissao: e.permissao ?? "custo", motivo: e.motivo });

  /**
   * Etapa 29: a permissão que a troca precisa. A da Etapa 27 (dados ou custo) vale sempre; nos
   * modos Assistido e Manual, toda troca espera a pessoa ("modo").
   */
  const permissaoNoModo = (e: EscolhaDeIa, modo: ModoDaTarefa): EscolhaDeIa["permissao"] => e.permissao ?? (modo === "automatico" ? undefined : "modo");

  /**
   * Etapa 27: uma nota na conversa quando a etapa troca de IA. `marca`: o que não se repete (por
   * padrão, a etapa, a tentativa e a IA).
   */
  function avisarUmaVez(tarefaId: string, etapa: Etapa, provedor: Provedor, texto: string, marca = `${chaveDaEtapa(tarefaId, etapa.no_id)}#${etapa.tentativa}#${provedor}`) {
    if (avisadas.has(marca)) return;
    avisadas.add(marca);
    op.armazem.transacao((atual) => {
      const t = atual.espaco.tarefas.find((x) => x.id === tarefaId);
      const v = atual.vidas[tarefaId];
      if (!t || !v?.execucao) return { resultado: undefined };
      const ctx = { agora: agora(), novoId, catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
      return {
        vidas: { [t.id]: registrarNaTarefa(v, ctx, "nota", texto, { execucao_id: v.execucao.id, no_id: etapa.no_id, dados: { troca_de_ia: provedor } }) },
        resultado: undefined,
      };
    });
  }

  /**
   * Etapa 27: a única IA que pode fazer a etapa muda os dados de lugar ou o custo. A etapa para
   * com o botão para a pessoa permitir (a permissão de vez em quando).
   */
  function pedirTroca(tarefaId: string, etapa: Etapa, motor: Motor | undefined, outra: EscolhaDeIa, modo: ModoDaTarefa = "automatico") {
    const chaveEtapa = chaveDaEtapa(tarefaId, etapa.no_id);
    if (falhas.get(chaveEtapa)?.tentativa === etapa.tentativa) return;
    const nome = nomeCurto(outra.provedor);
    const antes = motor ? `${nomeCurto(motor.provedor)} não está conectada.` : "Nenhuma IA principal conectada para esta etapa.";
    falhas.set(chaveEtapa, {
      tarefaId,
      noId: etapa.no_id,
      tentativa: etapa.tentativa,
      provedor: motor?.provedor ?? outra.provedor,
      modelo: motor?.modelo ?? "",
      tipo: "config",
      mensagem:
        outra.permissao === "dados"
          ? `${antes} ${nome} pode fazer a etapa, mas roda na nuvem: o material sai do computador.`
          : outra.permissao === "modo"
            ? `${antes} ${nome} pode fazer a etapa. No modo ${MODOS_DA_TAREFA[modo].nome} desta tarefa, a troca de IA espera você.`
            : `${antes} ${nome} pode fazer a etapa, mas cobra por uso, na sua conta.`,
      alternativa: alternativaDe(outra),
    });
    avisar();
  }

  /** Etapa 18: a execução passou do tempo da política (0 = sem limite). */
  function tempoEstourado(iniciadaEm: string, politica: Politica): string | undefined {
    if (!politica.tempo_execucao) return undefined;
    const minutos = (agora().getTime() - Date.parse(iniciadaEm)) / 60_000;
    return minutos > politica.tempo_execucao
      ? `A execução passou de ${politica.tempo_execucao} minutos, o tempo por execução da política: as próximas etapas param aqui.`
      : undefined;
  }

  function orcamentoEstourado(execucaoId: string, politica: Politica): string | undefined {
    if (!politica.orcamento_tokens) return undefined;
    const gastos = op.armazem.consumo("", { execucao_id: execucaoId }).reduce((t, l) => t + (l.entrada ?? 0) + (l.saida ?? 0), 0);
    if (gastos < politica.orcamento_tokens) return undefined;
    return `Chegou o limite de ${politica.orcamento_tokens.toLocaleString("pt-BR")} tokens por execução que você definiu (esta já usou ${gastos.toLocaleString("pt-BR")}).`;
  }

  /**
   * O adaptador da IA (D39; Etapa 23, os quatro no mesmo contrato): o Claude pela API (SDK
   * oficial), as IAs de chat, o Codex e o Claude Code da pessoa.
   */
  function adaptadorDe(provedor: Provedor): MotorDeExecucao {
    switch (adaptadorDaIa(provedor)) {
      case "claude":
        return motorClaude(op.criarClaude);
      case "codex":
        return motorCodex(op.codex);
      case "claude_code":
        return motorClaudeCode(op.claudeCode, op.gateway);
      case "antigravity":
        return motorAntigravity(op.antigravity, op.gateway);
      case "acp":
        return motorAcp(op.gateway, pastaDoCodex);
      default:
        return motorDeChat;
    }
  }

  /** Etapa 23: quem atende um pedido de ajuda, pelo que o adaptador declara (Codex e Claude Code fazem etapas inteiras). */
  function adaptadorParaAjuda(provedor: Provedor, quem: string): MotorDeExecucao {
    if (!capacidadesDaIa(provedor).ajudaColegas) {
      throw new Error(`A ajuda (${quem}) usaria ${PROVEDORES[provedor].nome}, que faz etapas inteiras mas não atende pedidos de ajuda. Termine com o que tem.`);
    }
    return adaptadorDe(provedor);
  }

  /** O teste de conexão do Claude pela API: uma resposta curta, com uma ferramenta e em streaming. */
  async function testarClaude(chave: string, modelo = MODELOS_CLAUDE[0]!.id): Promise<ResultadoTeste> {
    const inicio = Date.now();
    let pedacos = 0;
    let usou = false;
    const eco: Ferramenta = { id: "eco", nome: "Eco", descricao: "Devolve o texto recebido (teste de conexão).", acesso: "ler", entrada: z.object({ texto: z.string() }) };
    const r = await motorClaude(op.criarClaude).rodar({
      provedor: "claude",
      chave,
      modelo,
      instrucoes: "Você testa uma conexão. Chame a ferramenta eco uma vez com o texto \"ok\"; depois responda apenas com a palavra: pronto",
      pedido: "Responda apenas com a palavra: pronto",
      ferramentas: [eco],
      executar: async () => {
        usou = true;
        return "ok";
      },
      sinal: AbortSignal.timeout(90_000),
      aoEvento: (ev) => {
        if (ev.tipo === "texto") pedacos++;
      },
    });
    return { modelo, respondeu: r.modelo, ms: Date.now() - inicio, totalModelos: MODELOS_CLAUDE.length, ferramentas: usou, streaming: pedacos > 0 };
  }

  /** O teste do Claude Code: instalado, logado e respondendo (uma etapa curtinha, sem ferramentas). */
  async function testarClaudeCode(modelo?: string): Promise<ResultadoTeste> {
    if (!op.claudeCode) throw new ErroMotor("config", "O Claude Code não está disponível neste hub.");
    const ajuda = { texto: "No terminal: claude auth login. Depois clique em Verificar.", link: PROVEDORES.claude_code.criarChave, rotulo: PROVEDORES.claude_code.rotuloCriar };
    const { instalado } = await op.claudeCode.detectar();
    if (!instalado) throw new ErroMotor("config", "O Claude Code não está instalado neste computador.", undefined, ajuda);
    const conta = await op.claudeCode.conta();
    if (!conta.logado) throw new ErroMotor("chave", "O Claude Code está instalado, mas ninguém entrou nele.", undefined, ajuda);
    let pedacos = 0;
    const r = await op.claudeCode.rodar({
      instrucoes: "Você testa uma conexão.",
      pedido: "Responda apenas com a palavra: pronto",
      cwd: pastaDoCodex(),
      modelo,
      sinal: AbortSignal.timeout(120_000),
      aoTexto: () => pedacos++,
      semSessao: true,
    });
    return { modelo: modelo ?? "padrão", respondeu: r.modelo ?? "Claude Code", ms: r.ms, totalModelos: MODELOS_CLAUDE_CODE.length, ferramentas: !!op.gateway, streaming: pedacos > 0 };
  }

  /** Etapa 43: o teste do Antigravity: o agy instalado, a conta Google e uma resposta curta (sem ferramentas). */
  async function testarAntigravity(modelo?: string): Promise<ResultadoTeste> {
    if (!op.antigravity) throw new ErroMotor("config", "O Antigravity não está disponível neste hub.");
    const d = await op.antigravity.detectar();
    if (!d.instalado) throw new ErroMotor("config", "O Antigravity (agy) não está instalado neste computador.", undefined, { texto: "Na página IAs, no Antigravity, clique em Instalar." });
    if (!d.logado) throw new ErroMotor("chave", "O Antigravity está instalado, mas ninguém entrou nele.", undefined, { texto: "Na página IAs, no Antigravity, clique em Entrar." });
    let pedacos = 0;
    const r = await op.antigravity.rodar({
      instrucoes: "Você testa uma conexão.",
      pedido: "Responda apenas com a palavra: pronto",
      modelo,
      sinal: AbortSignal.timeout(120_000),
      aoTexto: () => pedacos++,
    });
    return { modelo: modelo ?? "padrão", respondeu: r.modelo, ms: r.ms, totalModelos: 1, ferramentas: !!op.gateway, streaming: pedacos > 0 };
  }

  /**
   * Etapa 49: o teste de um agente ACP: abre o agente pelo comando, confere a versão do protocolo e
   * abre uma sessão (sem mandar pedido, para não gastar a conta da pessoa).
   */
  async function testarAgenteAcp(chave: string): Promise<ResultadoTeste> {
    const comando = comandoDoAcp(chave);
    if (!comando.length) throw new ErroMotor("chave", "Escreva o comando que abre o agente no modo ACP.");
    const inicio = Date.now();
    const t = await testarAcp(comando, pastaDoCodex());
    return { modelo: "padrão", respondeu: t.agente, ms: Date.now() - inicio, totalModelos: 1, ferramentas: t.ferramentasDoHub && !!op.gateway, streaming: true };
  }

  /** O roteiro e o plano esperam uma conversa sem ferramentas: o Claude pela API também serve. */
  const conversaDe = (provedor: Provedor, chave: string, sinal?: AbortSignal) =>
    provedor === "claude"
      ? (modelo: string, mensagens: readonly { role: "system" | "user" | "assistant"; content: string }[]) =>
          conversarComClaude(op.criarClaude ?? ((k) => new Anthropic({ apiKey: k, maxRetries: 1 })), chave, modelo, mensagens, sinal)
      : undefined;

  /** Quantas etapas desta IA estão rodando agora, no hub inteiro. */
  const rodandoNa = (provedor: Provedor) => [...trabalhos.values()].filter((t) => t.provedor === provedor && !t.controle.signal.aborted).length;

  /** Começa uma etapa, se der (IA conectada, vaga livre, sem falha esperando a pessoa). */
  /**
   * Etapa 17, a camada da busca: nas tarefas de projeto, os trechos do histórico que combinam com
   * o pedido desta etapa (fora a própria execução). É só ajuda: some primeiro se não couber.
   */
  function buscaDaEtapa(projeto: { id: string; nome: string }, etapa: Etapa, execucaoId: string): string | undefined {
    try {
      const material = etapa.pedido.secoes.filter((s) => s.titulo === "Sua tarefa agora" || s.titulo === "Material recebido").flatMap((s) => s.linhas).join(" ");
      const achados = buscarNoHistorico(op.armazem, material.slice(0, 1500), { projeto: projeto.id, limite: 5, qualquer: true, excluirRef: execucaoId });
      if (!achados.length) return undefined;
      return [
        "## Do histórico do projeto (trechos que podem ajudar)",
        ...achados.map((a) => `- [${a.tipo}] ${a.titulo}, ${a.em.slice(0, 10)}: ${a.trecho.replace(/[«»]/g, "").replace(/\s+/g, " ")}`),
        "Para ver mais, use buscar_no_projeto.",
      ].join("\n");
    } catch {
      return undefined;
    }
  }

  function comecarEtapa(
    r: ReturnType<Armazem["retrato"]>,
    tarefa: Tarefa,
    vida: Vida,
    etapa: Etapa,
    politica: Politica,
  ): Promise<void> | undefined {
    const chaveEtapa = chaveDaEtapa(tarefa.id, etapa.no_id);
    // Etapa 29: no Automático, o hub escolhe e troca sozinho; no Assistido, toda troca espera a
    // pessoa; no Manual, nem a escolha automática vale (cada etapa vai com a IA que ela escolheu).
    const modo: ModoDaTarefa = tarefa.modo ?? "automatico";
    {
      // D82: a parte (o bloco do fluxo) e a receita dela.
      const doNo = vida.execucao?.planta.fluxo.nos.find((n) => n.id === etapa.no_id);
      const parte = doNo?.tipo === "parte" ? doNo : undefined;
      const receita = op.catalogo.get(etapa.parte.receita);
      // Etapa 21: a IA da parte (escolhida no roteiro ou no fluxo) vale antes da principal.
      // Etapa 37: num pedido de uma parte só, "use o Claude" vem no roteiro confirmado.
      const doRoteiro = parte?.motor ? undefined : motorDoRoteiro(vida.execucao?.roteiro);
      const proprio = parte?.motor ?? doRoteiro;
      let motor = doRoteiro ?? motorEfetivo(parte, r.espaco.caderno);
      const daEquipe = r.espaco.caderno.motor_padrao;
      // Etapa 27: o que a etapa precisa, para o hub escolher a IA quando é ele quem escolhe.
      const necessidades = necessidadesDaEtapa(receita, { tokens: estimarTokens(etapa.pedido.texto) });
      const conectadas = ORDEM_PROVEDORES.filter((p) => chaveDe(p) !== undefined);
      /** Por que a etapa vai com esta IA, quando foi o hub que escolheu (aparece na conversa). */
      let escolha: string | undefined;
      /** A nota da troca, escrita quando a etapa começa de fato (não a cada volta da fila). */
      let notaDaTroca: { texto: string; marca: string } | undefined;
      // A troca desta tentativa (Etapa 27): a IA de antes falhou e outra assumiu, ou a pessoa
      // permitiu. Vale antes de tudo (se a IA da troca ainda estiver conectada).
      const troca = trocas.get(chaveEtapa);
      const trocada = troca?.tentativa === etapa.tentativa && chaveDe(troca.para.provedor) !== undefined ? troca : undefined;
      if (trocada) {
        motor = trocada.para;
        escolha = trocada.motivo;
      }
      // Etapa 27, a escolha automática: sem IA própria, a etapa vai para outra IA conectada quando
      // ela combina claramente mais (a da equipe sai na frente). Só entre as que não pedem permissão.
      if (!trocada && !proprio && motor && modo !== "manual" && politica.escolha_ia === "automatica" && chaveDe(motor.provedor) !== undefined) {
        const melhor = escolherIa(necessidades, conectadas, { preferida: motor.provedor, de: motor.provedor, historico: historicoDasIas() });
        if (melhor && !melhor.permissao && melhor.provedor !== motor.provedor) {
          motor = motorDaIa(melhor.provedor, daEquipe);
          escolha = `escolhida para esta etapa: ${melhor.motivo}`;
        }
      }
      // Etapa 21, a revisão independente: a revisão vai com uma IA diferente das que fizeram o trabalho.
      let revisaoIndependente: string | undefined;
      // Etapa 26: a parte que escolhe entre as versões é um juiz de fora: vai com uma IA que não fez
      // nenhuma delas, sempre que houver uma conectada (mesmo sem a revisão independente).
      const escolheEntreVersoes = parte?.escolhe === true;
      // Etapa 39 (§5.5): a revisão que o plano pôs por o pedido pedir, ou por ser um texto importante,
      // vai com outra IA mesmo sem a revisão independente ligada.
      const roteiroDaExecucao = vida.execucao?.roteiro;
      const outraIa =
        etapa.parte.receita === REVISOR &&
        !!roteiroDaExecucao &&
        (partesDoNo(roteiroDaExecucao, etapa.no_id) ?? roteiroDaExecucao.etapas.map((_, i) => i + 1)).some((n) => roteiroDaExecucao.etapas[n - 1]?.outra_ia === true);
      if (!trocada && (((politica.revisao_independente || outraIa) && etapa.parte.receita === REVISOR) || escolheEntreVersoes) && motor && vida.execucao) {
        const feitoPor = escolheEntreVersoes
          ? iasAntes(vida.execucao, etapa.no_id).map((x) => x.provedor)
          : provedoresDaExecucao(vida.execucao.id, etapa.no_id);
        if (feitoPor.includes(motor.provedor)) {
          const outra =
            daEquipe && !feitoPor.includes(daEquipe.provedor) && chaveDe(daEquipe.provedor) !== undefined
              ? daEquipe
              : (() => {
                  const p = sugerirIa(necessidadesDaEtapa(op.catalogo.get(REVISOR)), conectadas, feitoPor, false, historicoDasIas())?.provedor;
                  return p ? { provedor: p, modelo: modeloPadraoDe(p) } : undefined;
                })();
          if (outra) {
            revisaoIndependente = escolheEntreVersoes
              ? `Escolha de fora: ${nomeDaIa(motor.provedor)} fez uma das versões; quem escolhe vai com ${nomeDaIa(outra.provedor)}`
              : `${outraIa ? "Revisão por outra IA" : "Revisão independente"}: ${nomeDaIa(motor.provedor)} fez o trabalho; a revisão vai com ${nomeDaIa(outra.provedor)}`;
            motor = outra;
          } else if (outraIa && !escolheEntreVersoes) {
            // Só uma IA conectada: ela mesma revisa, e a conversa diz.
            revisaoIndependente = `Revisão por outra IA: só ${nomeDaIa(motor.provedor)} está conectada, então ela mesma revisa`;
          }
        }
      }
      // Etapa 27: nenhuma etapa espera colar. Sem IA, ou com a IA da etapa desconectada, vai a
      // conectada que mais combina; se ela muda os dados de lugar ou o custo, a pessoa decide antes.
      if (!trocada && (!motor || chaveDe(motor.provedor) === undefined)) {
        const ligada = daEquipe && chaveDe(daEquipe.provedor) !== undefined ? daEquipe.provedor : undefined;
        const achada = escolherIa(necessidades, conectadas, { preferida: ligada, de: motor?.provedor, historico: historicoDasIas() });
        if (!achada) return undefined; // nenhuma IA conectada: a tela mostra "Conectar uma IA"
        const outra = { ...achada, permissao: permissaoNoModo(achada, modo) };
        if (outra.permissao && !permitida(vida.execucao?.id, outra.provedor)) {
          pedirTroca(tarefa.id, etapa, motor, outra, modo);
          return undefined;
        }
        const antes = motor;
        motor = motorDaIa(outra.provedor, daEquipe);
        escolha = antes ? `${nomeCurto(antes.provedor)} não está conectada` : "nenhuma IA principal escolhida";
        // Uma vez por execução para cada troca: as outras etapas na mesma situação seguem sem repetir.
        notaDaTroca = {
          texto: `${antes ? `${nomeCurto(antes.provedor)} não está conectada` : "Nenhuma IA principal escolhida"}: "${etapa.parte.titulo}" vai com ${nomeCurto(motor.provedor)} (${outra.motivo}).`,
          marca: `${vida.execucao?.id}#sem-ia#${antes?.provedor ?? "-"}#${motor.provedor}`,
        };
      }
      if (!motor) return undefined;
      const chave = chaveDe(motor.provedor);
      if (chave === undefined) return undefined; // a tela avisa que a IA não está conectada
      const emCurso = trabalhos.get(chaveEtapa);
      // Etapa 46: a que parou pelo recado só recomeça depois de terminar de parar (a sessão é a mesma).
      if (emCurso && (!emCurso.controle.signal.aborted || emCurso.recado) && emCurso.tentativa === etapa.tentativa) return undefined;
      const falha = falhas.get(chaveEtapa);
      if (falha && falha.tentativa === etapa.tentativa) return undefined;
      falhas.delete(chaveEtapa);
      // D38: cada IA tem um limite de etapas ao mesmo tempo (no hub inteiro). Cheia: a etapa espera a vez.
      if (rodandoNa(motor.provedor) >= simultaneasDo(motor.provedor, politica)) return undefined;

      // Limite de consumo que a pessoa definiu (etapa 4): passou, a etapa para com o motivo.
      // D38: e o orçamento de tokens por execução, da política.
      const estouro =
        limiteAtingido(op.armazem, lerLimites(op.armazem.pasta), agora()) ?? orcamentoEstourado(vida.execucao!.id, politica) ?? tempoEstourado(vida.execucao!.iniciada_em, politica);
      if (estouro) {
        falhas.set(chaveEtapa, {
          tarefaId: tarefa.id,
          noId: etapa.no_id,
          tentativa: etapa.tentativa,
          provedor: motor.provedor,
          modelo: motor.modelo,
          tipo: "cota",
          mensagem: estouro,
          ajuda: {
            texto: estouro.includes("minutos")
              ? "Aumente o tempo por execução na página IAs, em Avançado, e clique em Tentar de novo."
              : estouro.includes("por execução")
                ? "Aumente o orçamento por execução na página IAs, em Avançado, e clique em Tentar de novo."
                : "Aumente o limite na página IAs, no Consumo, ou espere virar o dia (ou o mês).",
          },
        });
        avisar();
        return undefined;
      }
      const execucaoId = vida.execucao!.id;
      // Perfil (etapa 4): na IA principal com "pelo trabalho de cada parte", o modelo vem do perfil da receita.
      const perfil = !proprio && (r.espaco.caderno.motor_padrao?.por_perfil || (escolha && motor.provedor !== daEquipe?.provedor))
        ? (receita?.perfil_modelo ?? "equilibrado")
        : undefined;

      const controle = new AbortController();
      const trabalho = {
        tarefaId: tarefa.id,
        noId: etapa.no_id,
        tentativa: etapa.tentativa,
        provedor: motor.provedor,
        modelo: motor.modelo,
        inicio: agora().toISOString(),
        vez: 1,
        fase: "pensando" as TrabalhoIa["fase"],
        ferramenta: undefined as string | undefined,
        alvo: undefined as string | undefined,
        parcial: undefined as string | undefined,
        escolha,
        sessao: undefined as SessaoDoMotor | undefined,
        // Etapa 45: a lista de afazeres da IA e o contexto ocupado (a visão de terminal).
        afazeres: undefined as readonly Afazer[] | undefined,
        contexto: undefined as ContextoOcupado | undefined,
        controle,
      };
      trabalhos.set(chaveEtapa, trabalho);
      avisar();
      if (notaDaTroca) avisarUmaVez(tarefa.id, etapa, motor.provedor, notaDaTroca.texto, notaDaTroca.marca);

      // Etapa 30: o que cada serviço permite nesta etapa (o mais restrito entre o padrão geral e a
      // tarefa) e as ferramentas que a parte desligou. Só tiram: nada além do que a receita dá.
      const modos = modosDosServicos({ caderno: r.espaco.caderno, tarefa });
      const fora = parte?.ferramentas_fora;
      const doCargo = ferramentasDaEtapa(ferramentasDoCargo(receita?.ferramentas ?? []), modos, fora);
      // Etapa 15: na tarefa de um projeto, a pasta de conhecimento vai nas instruções (lida do
      // disco agora) e a parte ganha o atualizar_projeto.
      let noProjeto: ProjetoDaEtapa | undefined;
      try {
        noProjeto = projetoDaEtapa(r, tarefa, true, op.permissoes.casa);
      } catch {
        noProjeto = undefined;
      }
      // Toda parte pode pedir ajuda a outra IA por capacidade (etapa 5); quem ajuda, não.
      // D38: sem profundidade de ajuda na política, ninguém pede ajuda.
      // Etapa 18: a autonomia da tarefa (ou a da receita: assistido). A reativa não pede ajuda.
      const autonomia = autonomiaDe(tarefa, receita);
      // D64: as ferramentas do Google da pessoa, pelo que a receita faz (Gmail e Agenda para quem cuida
      // de e-mail, Drive para quem lê arquivos). Já lidas: a etapa não espera o Google.
      const servicosGoogle = servicosDoCargo(receita);
      const doGoogle = op.google?.ferramentas().filter((f) => servicosGoogle.includes(f.servico)) ?? [];
      const minhasSkills = skillsDaReceita(op.catalogo, etapa.parte.receita);
      // Com o Gmail pelo MCP e sem a conta de e-mail de antes (SMTP ou o login da D45), o enviar_email
      // falharia: some, e a parte envia pelo Gmail (send_message), com a mesma aprovação.
      const semContaDeEmail = !lerConfig<{ email?: ContaEmail }>(op.armazem.pasta).email || op.cofre.chave("email") === undefined;
      const usaGmailMcp = doGoogle.some((f) => f.nomeOriginal === "send_message") && semContaDeEmail;
      const ferramentas = ferramentasDaEtapa(
        [
          ...(usaGmailMcp ? doCargo.filter((f) => f.id !== "enviar_email") : doCargo),
          ...doGoogle,
          ...(noProjeto ? [ATUALIZAR_PROJETO, BUSCAR_NO_PROJETO] : []),
          // Etapa 11: quem tem skills carrega o passo a passo quando a etapa pede.
          ...(minhasSkills.length ? [USAR_SKILL] : []),
          ...(politica.profundidade > 0 && politica.ajudas > 0 && autonomia !== "reativo" ? [PEDIR_AJUDA] : []),
        ],
        modos,
        fora,
      );
      /** Etapa 30: o serviço da ferramenta está em manual (toda vez pergunta, sem aprovação prévia)? */
      const emManual = (id: string) => {
        const servico = servicoDaFerramenta(id);
        return !!servico && modos[servico].modo === "manual";
      };
      // Etapa 34 (§5.2): o Claude Code usa as ferramentas dele para arquivos, comandos e web, e o hub
      // entrega só o que ele não tem (o e-mail, o Google, o projeto, as extensões...).
      const proprias = propriasDaEtapa(motor.provedor, ferramentas.map((f) => f.id), modos);
      const ferramentasDoMotor = proprias ? ferramentas.filter((f) => !proprias.doHub.has(f.id)) : ferramentas;
      // Os anexos do pedido (D35): o texto está no material; o original, guardado pelo hub.
      const anexos = anexosDaExecucao(vida, execucaoId).flatMap((a) => {
        const caminho = caminhoDoAnexo(op.armazem.pasta, a.id, a.nome);
        return caminho ? [{ nome: a.nome, caminho }] : [];
      });
      // Os endereços que a pessoa escreveu no pedido (D36): o enviar_email confere o destinatário.
      const pedidoDaPessoa = emailsDoPedido(
        (vida.eventos ?? [])
          .filter((e) => e.tipo === "entrada" && e.execucao_id === execucaoId)
          .map((e) => e.texto)
          .join("\n\n"),
      );
      // D53: numa execução do agendamento, os endereços aprovados ao agendar saem sem perguntar.
      const doAgendamento = (vida.eventos ?? []).some((e) => e.tipo === "disparo" && e.execucao_id === execucaoId);
      // Etapa 18 (D55): o que a pessoa já aprovou nesta tarefa segue sem perguntar quando a autonomia
      // deixa (assistido: só no agendamento; coordenado: sempre). O envio da D53 é um caso disso.
      const aprovacoes = aprovacoesDaTarefa(tarefa, vida);
      const usaAprovacoes = autonomia === "coordenado" || (autonomia === "assistido" && doAgendamento);
      const enviosAprovados =
        usaAprovacoes && modos.email.modo === "automatico" ? aprovacoes.filter((a) => a.ferramenta === "enviar_email").map((a) => a.alvo) : [];
      let enviouEmail = false;
      // Etapa 16, o checkpoint: a etapa já tinha feito algo antes de parar (o app fechou, a IA
      // falhou)? A IA recebe a lista e continua de onde parou, sem repetir um envio.
      const retomada = checkpointDaEtapa(vida, execucaoId, etapa.no_id);
      if (retomada) {
        op.armazem.transacao((atual) => {
          const t = atual.espaco.tarefas.find((x) => x.id === tarefa.id);
          const v = atual.vidas[tarefa.id];
          if (!t || !v) return { resultado: undefined };
          const ctx = { agora: agora(), novoId, catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
          const n = retomada.acoes.length;
          const texto = `Retomando "${etapa.parte.titulo}" de onde parou (${n === 1 ? "1 ação já feita" : `${n} ações já feitas`}).`;
          return { vidas: { [t.id]: registrarNaTarefa(v, ctx, "nota", texto, { execucao_id: execucaoId, no_id: etapa.no_id, dados: { retomada: n } }) }, resultado: undefined };
        });
      }
      // Etapa 17, o contexto sob medida: as mesmas camadas para qualquer IA (instruções, projeto,
      // material, busca, checkpoint), cortadas de propósito quando não cabem na janela dela.
      const janela = janelaDoModelo(motor.provedor, motor.modelo, politica.contexto_ollama);
      const pacote = montarPacote(
        pecasDaEtapa(etapa, {
          projeto: noProjeto?.nota ?? notaDaTarefaSemProjeto(tarefa.nome, vida, execucaoId, etapa.no_id, op.catalogo),
          retomada: retomada ? notaDeRetomada(retomada) : undefined,
          notas: [
            notaDeAnexos(anexosDaExecucao(vida, execucaoId).map((a) => a.nome), doCargo.map((f) => f.id)),
            notaDeFerramentas(doCargo.length > 0, etapa.parte.receita, ferramentas.includes(PEDIR_AJUDA)),
          ],
          busca: noProjeto ? buscaDaEtapa(noProjeto.projeto, etapa, execucaoId) : undefined,
          recados: notaDosRecados(recadosDaExecucao(vida, execucaoId)),
        }),
        janela,
        orcamentoDe(janela, estimarTokens(JSON.stringify(ferramentas.map(paraOModelo)))),
      );
      const instrucoes = proprias ? `${pacote.sistema}\n\n${notaDasProprias(proprias)}` : pacote.sistema;
      // Etapa 45: o contexto que o hub montou (os motores de laço próprio mandam o deles depois).
      if (pacote.uso.tokens > 0) trabalho.contexto = { usados: pacote.uso.tokens, janela: pacote.uso.janela };
      const pedidoDaEtapa = pacote.pedido;
      // Etapa 21: a passagem entre IAs, sempre pelo hub. Quando a etapa anterior foi feita por outra
      // IA, a conversa registra o que passou (o pedido, as entregas e o contexto).
      const antes = vida.execucao ? iasAntes(vida.execucao, etapa.no_id) : [];
      const outras = [...new Set(antes.map((a) => a.provedor))].filter((p) => p !== motor.provedor);
      if (outras.length || revisaoIndependente) {
        const texto = revisaoIndependente
          ? `${revisaoIndependente}. O hub passou o trabalho e o contexto (${pacote.uso.tokens.toLocaleString("pt-BR")} tokens).`
          : `Passagem pelo hub: o trabalho feito com ${outras.map(nomeDaIa).join(" e ")} segue para "${etapa.parte.titulo}", com ${nomeDaIa(motor.provedor)}. Foram o pedido, as entregas e o contexto (${pacote.uso.tokens.toLocaleString("pt-BR")} tokens).`;
        op.armazem.transacao((atual) => {
          const t = atual.espaco.tarefas.find((x) => x.id === tarefa.id);
          const v = atual.vidas[tarefa.id];
          if (!t || !v) return { resultado: undefined };
          const ctx = { agora: agora(), novoId, catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
          return {
            vidas: { [t.id]: registrarNaTarefa(v, ctx, "nota", texto, { execucao_id: execucaoId, no_id: etapa.no_id, dados: { passagem: { de: outras, para: motor.provedor, contexto: pacote.uso.tokens } } }) },
            resultado: undefined,
          };
        });
      }
      // Modelo local (Ollama) roda no processador da pessoa: mais lento, então mais tempo por etapa.
      const sinal = AbortSignal.any([controle.signal, AbortSignal.timeout(op.limite ?? (motor.provedor === "ollama" ? 15 : 5) * 60_000)]);
      let usouFerramenta = false;
      // Etapa 39: os arquivos que a parte gravou pelas ferramentas do hub (a conferência confere).
      const salvos: ArquivoSalvo[] = [];
      // D38: quantas vezes tentar de novo sozinho vem da política (padrão: 1).
      const esperasDaEtapa = Array.from({ length: politica.tentativas }, (_, i) => esperas[Math.min(i, esperas.length - 1)] ?? 5_000);

      /** Grava o uso da ferramenta na conversa, se a etapa ainda for a mesma. */
      const registrarUso = (texto: string, dados: Record<string, unknown>) => {
        op.armazem.transacao((atual) => {
          const t = atual.espaco.tarefas.find((x) => x.id === tarefa.id);
          const v = atual.vidas[tarefa.id];
          const agoraEtapa = v && etapasAtuais(v, op.catalogo).find((e) => e.no_id === etapa.no_id);
          if (!t || !v || agoraEtapa?.tentativa !== etapa.tentativa) return { resultado: undefined };
          const ctx = { agora: agora(), novoId, catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
          return {
            vidas: { [t.id]: registrarFerramenta(v, ctx, { no_id: etapa.no_id, autor: etapa.parte.receita, texto, dados }) },
            resultado: undefined,
          };
        });
      };

      const perguntar = (pedido: PedidoDePermissao, desistiu?: AbortSignal) =>
        new Promise<boolean>((resolver) => {
          if (controle.signal.aborted || desistiu?.aborted) return resolver(false);
          const id = novoId();
          const pendente = {
            ...pedido,
            id,
            tarefaId: tarefa.id,
            noId: etapa.no_id,
            parte: etapa.parte.titulo,
            caminho: curto(pedido.caminho, op.permissoes.casa),
            caminhoCompleto: pedido.caminho,
            desde: agora().toISOString(),
            resolver: (ok: boolean) => {
              pedidos.delete(chaveEtapa);
              trabalho.fase = "ferramenta";
              avisar();
              resolver(ok);
            },
          };
          pedidos.set(chaveEtapa, pendente);
          trabalho.fase = "permissao";
          avisar();
          controle.signal.addEventListener("abort", () => pedidos.get(chaveEtapa)?.id === id && pendente.resolver(false), { once: true });
          // Quem pediu desistiu (o Codex resolveu sozinho ou o turno acabou): o pedido some da caixa.
          desistiu?.addEventListener("abort", () => pedidos.get(chaveEtapa)?.id === id && pendente.resolver(false), { once: true });
        });

      /**
       * Etapa 18: pergunta à pessoa, a não ser que o pedido já tenha sido aprovado antes (e a
       * autonomia deixe). A resposta vai para `registro`, e de lá para o evento da ferramenta: é
       * com ela que o hub aprende (ou desfaz) as aprovações no fim da execução (D55).
       */
      const perguntarRegistrando =
        (registro: { permissao?: PermissaoRegistrada }) =>
        async (pedido: PedidoDePermissao, desistiu?: AbortSignal): Promise<boolean> => {
          const base = {
            ferramenta: pedido.ferramenta,
            acao: pedido.acao,
            caminho: pedido.caminho,
            ...(pedido.ferramenta === "terminal" && pedido.detalhe ? { detalhe: pedido.detalhe } : {}),
            ...(pedido.alerta ? { alerta: pedido.alerta } : {}),
          };
          const manual = emManual(pedido.ferramenta);
          if (!manual && aprovadoAntes(aprovacoes, { ...pedido }, autonomia, doAgendamento)) {
            registro.permissao = { ...base, resposta: "antes" };
            return true;
          }
          const ok = await perguntar(manual ? { ...pedido, sempre: null } : pedido, desistiu);
          registro.permissao = { ...base, resposta: ok };
          return ok;
        };

      /**
       * Delegação (etapa 5; D38): acha a receita que oferece a capacidade e roda o pedido com ela,
       * na IA principal. Pela política, cada parte pede ajuda até `ajudas` vezes, e a ajuda vai até
       * `profundidade` níveis (quem ajuda também pode pedir). Nenhuma receita da cadeia volta.
       */
      const pedirAjudaPor = (quem: { receita: string; nome: string }, nivel: number, cadeia: readonly string[]) => {
        let pedidosFeitos = 0;
        return async (args: { capacidade: string; pedido: string }): Promise<string> => {
          if (++pedidosFeitos > politica.ajudas) {
            throw new Error(`Você já pediu ajuda ${politica.ajudas === 1 ? "uma vez" : `${politica.ajudas} vezes`} nesta etapa: termine com o que tem.`);
          }
          const atual = op.armazem.retrato();
          const cargos = [...op.catalogo.values()];
          const area = args.capacidade.split(".")[0];
          const cargo =
            cargos.find((c) => c.capacidades.includes(args.capacidade)) ?? cargos.find((c) => c.capacidades.some((x) => x.startsWith(`${area}.`)));
          if (!cargo) {
            throw new Error(`Nenhuma IA do hub oferece "${args.capacidade}". Capacidades: ${cargos.flatMap((c) => c.capacidades).join(", ")}.`);
          }
          if (cargo.id === quem.receita) throw new Error("Essa capacidade é sua: faça você mesmo.");
          if (cadeia.includes(cargo.id)) throw new Error(`A ajuda de ${cargo.nome} já está nesta etapa: termine com o que tem.`);
          // A ajuda vai com a IA principal (ou a da própria parte, sem principal).
          const ajudante = cargo.nome;
          const motorAjuda = motorEfetivo(undefined, atual.espaco.caderno) ?? motor;
          const chaveAjuda = chaveDe(motorAjuda.provedor);
          if (chaveAjuda === undefined) throw new Error(`A ajuda (${ajudante}) usaria ${PROVEDORES[motorAjuda.provedor].nome}, que não está conectada.`);
          trabalho.fase = "delegando";
          trabalho.ferramenta = "pedir_ajuda";
          trabalho.alvo = ajudante;
          avisar();
          const resumo = args.pedido.length > 90 ? `${args.pedido.slice(0, 90)}…` : args.pedido;
          registrarUso(`${nivel > 1 ? `A ajuda (${quem.nome}) pediu` : "Pediu"} ajuda (${ajudante}, ${args.capacidade}): ${resumo}`, {
            ferramenta: "pedir_ajuda",
            ajudante: cargo.id,
            capacidade: args.capacidade,
            nivel,
            ok: true,
          });
          // Mais um nível de ajuda, se a política deixar.
          const podePedir = nivel < politica.profundidade;
          const pedirDele = podePedir ? pedirAjudaPor({ receita: cargo.id, nome: ajudante }, nivel + 1, [...cadeia, cargo.id]) : undefined;
          // Etapa 30: quem ajuda segue o que o padrão geral e a tarefa permitem de cada serviço.
          const modosAjuda = modosDosServicos({ caderno: atual.espaco.caderno, tarefa });
          const ferramentasAjuda = ferramentasDaEtapa([...ferramentasDoCargo(cargo.ferramentas), ...(pedirDele ? [PEDIR_AJUDA] : [])], modosAjuda);
          const base = `${montarInstrucoes(cargo, atual.espaco.caderno).texto}\n\nVocê está ajudando numa etapa da tarefa "${tarefa.nome}" ("${quem.nome}"). Entregue só o que foi pedido, direto, para a etapa continuar.`;
          const inicioAjuda = Date.now();
          try {
            const r = await adaptadorParaAjuda(motorAjuda.provedor, ajudante).rodar({
              provedor: motorAjuda.provedor,
              chave: chaveAjuda,
              modelo: motorAjuda.modelo,
              instrucoes: ferramentasAjuda.length ? `${base}\n\n${notaDeFerramentas(ferramentasDoCargo(cargo.ferramentas).length > 0, cargo.id, !!pedirDele)}` : base,
              pedido: args.pedido,
              ferramentas: ferramentasAjuda,
              executar: (id, a) => (id === "pedir_ajuda" && pedirDele ? pedirDele(a as { capacidade: string; pedido: string }) : arquivo(id, a)),
              sinal,
              buscar,
            });
            usar(r.modelo, r.tokens.entrada, r.tokens.saida, r.ms, r.usos.length, true, false, motorAjuda.provedor);
            registrarUso(`A ajuda (${ajudante}) respondeu (${r.texto.length.toLocaleString("pt-BR")} caracteres)`, {
              ferramenta: "pedir_ajuda",
              ajudante: cargo.id,
              nivel,
              ok: true,
              via: viaDoMotor(motorAjuda.provedor, r.modelo),
            });
            return `Resposta da ajuda (${ajudante}):\n\n${r.texto}`;
          } catch (erro) {
            usar(motorAjuda.modelo, 0, 0, Date.now() - inicioAjuda, 0, false, false, motorAjuda.provedor);
            throw new Error(`A ajuda (${ajudante}) não deu certo: ${erro instanceof Error ? erro.message : String(erro)}`);
          } finally {
            trabalho.fase = "pensando";
            trabalho.alvo = undefined;
            avisar();
          }
        };
      };
      const delegar = pedirAjudaPor({ receita: etapa.parte.receita, nome: etapa.parte.titulo }, 1, [etapa.parte.receita]);

      /** Etapa 11: o passo a passo de uma skill da parte (ou um arquivo de apoio), para a IA seguir. */
      const usarSkill = (argumentos: Record<string, unknown>): string => {
        const nome = String(argumentos.nome ?? "").trim();
        const arquivoDaSkill = typeof argumentos.arquivo === "string" ? argumentos.arquivo : undefined;
        const skill = minhasSkills.find((s) => s.nome === nome);
        if (!skill) {
          registrarUso(`Pediu a skill "${nome}", que não é desta parte`, { ferramenta: "usar_skill", ok: false, parametros: parametrosDoUso(argumentos) });
          throw new Error(`"${nome}" não é uma das suas skills. As suas: ${minhasSkills.map((s) => s.nome).join(", ")}.`);
        }
        registrarUso(`Usou a skill ${skill.titulo}${arquivoDaSkill ? ` (${arquivoDaSkill})` : ""}`, {
          ferramenta: "usar_skill",
          ok: true,
          skill: skill.nome,
          via: viaDoMotor(motor.provedor, motor.modelo),
          parametros: parametrosDoUso(argumentos),
        });
        return textoDaSkill(skill, arquivoDaSkill);
      };

      /** Ferramenta de outro servidor MCP (etapa 8): pergunta, a não ser que o servidor seja confiável. */
      const usarMcp = async (id: string, argumentos: Record<string, unknown>) => {
        const alvo = (await op.mcp?.ferramentas())?.find((f) => f.ferramenta.id === id);
        if (!alvo) throw new Error(`A ferramenta ${id} não está disponível agora.`);
        const registro: { permissao?: PermissaoRegistrada } = {};
        if (!alvo.servidor.confiavel || emManual(id)) {
          const ok = await perguntarRegistrando(registro)({
            ferramenta: id,
            acao: "executar",
            caminho: `servidor MCP ${alvo.servidor.nome}`,
            motivo: `usar "${alvo.nomeOriginal}" de outro servidor MCP`,
            detalhe: JSON.stringify(argumentos, null, 2),
          });
          if (!ok) {
            registrarUso(`A pessoa não permitiu usar ${alvo.nomeOriginal} (servidor MCP ${alvo.servidor.nome})`, { ferramenta: id, ok: false, permissao: registro.permissao });
            throw new Error("A pessoa não permitiu usar essa ferramenta.");
          }
        }
        const comPermissao = registro.permissao ? { permissao: registro.permissao } : {};
        try {
          const texto = await op.mcp!.chamar(id, argumentos);
          registrarUso(`Usou ${alvo.nomeOriginal} (servidor MCP ${alvo.servidor.nome})`, { ferramenta: id, ok: true, ...comPermissao });
          return texto;
        } catch (erro) {
          registrarUso(`${alvo.nomeOriginal} (MCP ${alvo.servidor.nome}) falhou: ${erro instanceof Error ? erro.message : String(erro)}`, { ferramenta: id, ok: false, ...comPermissao });
          throw erro;
        }
      };

      /**
       * Etapa 13: uma ferramenta de extensão com código (roda isolada). Ler roda sozinho; escrever
       * e enviar perguntam antes (com o que vai sair), como toda ferramenta no modo manual.
       */
      const usarExtensao = async (id: string, argumentos: Record<string, unknown>) => {
        const f = op.extensoes?.ferramenta(id);
        if (!f || !op.extensoes) throw new Error(`A ferramenta ${id} não está disponível agora.`);
        const registro: { permissao?: PermissaoRegistrada } = {};
        if (f.acesso !== "ler" || emManual(id)) {
          const ok = await perguntarRegistrando(registro)({
            ferramenta: id,
            acao: f.acesso === "enviar" ? "enviar" : f.acesso === "escrever" ? "escrever" : "ler",
            caminho: `extensão ${f.pacote.nome}`,
            motivo: f.acesso === "enviar" ? `${f.titulo}: manda algo para fora do hub` : f.acesso === "escrever" ? `${f.titulo}: muda algo fora do hub` : `${f.titulo} (o serviço está em manual)`,
            verbo: `usar "${f.titulo}":`,
            sempre: null,
            detalhe: JSON.stringify(argumentos, null, 2).slice(0, 4000),
          });
          if (!ok) {
            registrarUso(`A pessoa não permitiu usar ${f.titulo} (extensão ${f.pacote.nome})`, { ferramenta: id, ok: false, permissao: registro.permissao });
            throw new Error("A pessoa não permitiu usar essa ferramenta. Siga sem ela.");
          }
        }
        const comPermissao = registro.permissao ? { permissao: registro.permissao } : {};
        try {
          const texto = await op.extensoes.chamar(id, argumentos, controle.signal);
          registrarUso(`Usou ${f.titulo} (extensão ${f.pacote.nome})`, { ferramenta: id, ok: true, extensao: f.pacote.id, parametros: parametrosDoUso(argumentos), ...comPermissao });
          return texto;
        } catch (erro) {
          if (!controle.signal.aborted) {
            registrarUso(`${f.titulo} (extensão ${f.pacote.nome}) falhou: ${erro instanceof Error ? erro.message : String(erro)}`.slice(0, 400), {
              ferramenta: id,
              ok: false,
              extensao: f.pacote.id,
              ...comPermissao,
            });
          }
          throw erro;
        }
      };

      /**
       * D64: uma ferramenta do Google. Enviar pergunta antes no hub (como o enviar_email); o que o
       * Google pedir de aprovação (input_required) aparece na mesma caixa. Se a pessoa já aprovou o
       * envio no hub, o hub responde "permitir uma vez" ao Google por ela.
       */
      const usarGoogle = async (id: string, argumentos: Record<string, unknown>) => {
        const f = op.google?.ferramenta(id);
        if (!f || !op.google) throw new Error(`A ferramenta ${id} do Google não está disponível agora: confira em Conexões.`);
        const registro: { permissao?: PermissaoRegistrada } = {};
        const pergunta = perguntarRegistrando(registro);
        const servico = SERVICOS_GOOGLE[f.servico].nome;
        const lista = (x: unknown) => (Array.isArray(x) ? x : typeof x === "string" ? [x] : []).filter((v): v is string => typeof v === "string");
        const para = [...lista(argumentos.to), ...lista(argumentos.cc), ...lista(argumentos.bcc)].join(", ");
        let aprovadoNoHub = false;
        const detalheDoEnvio = [typeof argumentos.subject === "string" ? `Assunto: ${argumentos.subject}` : "", typeof argumentos.body === "string" ? argumentos.body : JSON.stringify(argumentos, null, 2)]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 4000);
        const aprovar = async () => {
          const estranhos = emailsNoTexto(para).filter((d) => !pedidoDaPessoa.includes(d) && !enviosAprovados.includes(d));
          const ok = await pergunta({
            ferramenta: id,
            acao: f.categoria === "envio" ? "enviar" : "editar",
            caminho: para || servico,
            motivo: f.categoria === "envio" ? `uma mensagem sai em seu nome pelo ${servico}` : `muda algo no seu ${servico}`,
            verbo: f.categoria === "envio" ? `enviar pelo ${servico} para` : `mudar no ${servico}`,
            sempre: null,
            detalhe: detalheDoEnvio,
            ...(estranhos.length ? { alerta: `${estranhos.join(", ")} não aparece no pedido. Confira o destinatário antes de permitir.` } : {}),
          });
          if (!ok) registrarUso(`A pessoa não aprovou: ${f.nome}${para ? ` para ${para}` : ""}`, { ferramenta: id, ok: false, ...(registro.permissao ? { permissao: registro.permissao } : {}) });
          aprovadoNoHub = ok;
          return ok;
        };
        const naoAprovou = () => new Error("A pessoa não aprovou. Entregue o texto no resultado (ou como rascunho, com create_draft).");
        let negou = false;
        if (f.categoria === "destrutiva" && !(await aprovar())) throw naoAprovou();
        const responder: ResponderAoGoogle = async (pedido) => {
          const umaVez = pedido.opcoes.find((o) => o.valor === "ALLOW_ONCE");
          const sempre = pedido.opcoes.find((o) => o.valor.startsWith("ALLOW_") && o.valor !== "ALLOW_ONCE");
          if (aprovadoNoHub) return (umaVez ?? sempre)?.valor;
          let lembrou = false;
          const ok = await pergunta({
            ferramenta: id,
            acao: f.categoria === "leitura" ? "ler" : f.categoria === "envio" ? "enviar" : "escrever",
            caminho: servico,
            motivo: `o Google pede a sua aprovação: ${pedido.mensagem}`,
            verbo: `usar o ${servico}:`,
            sempre: sempre ? "Permitir sempre (o Google lembra)" : null,
            aoLembrar: () => {
              lembrou = true;
            },
          });
          if (!ok) return pedido.opcoes.find((o) => o.valor === "DENY_ONCE")?.valor;
          return (lembrou && sempre ? sempre : (umaVez ?? sempre))?.valor;
        };
        const chamar = async () => {
          const r = await op.google!.chamar(id, argumentos, responder);
          if (r.erro) throw new Error(r.texto.slice(0, 600) || "O Google recusou.");
          return r;
        };
        try {
          let r: Awaited<ReturnType<typeof chamar>>;
          if (f.categoria === "envio") {
            // Etapa 33: o envio pelo Gmail também sai uma vez só (a chave é a mesma do enviar_email).
            const assunto =
              typeof argumentos.subject === "string"
                ? argumentos.subject
                : `${f.nomeOriginal} ${String(argumentos.messageId ?? argumentos.message_id ?? argumentos.threadId ?? argumentos.thread_id ?? JSON.stringify(argumentos).slice(0, 200))}`;
            const oQue = `a mensagem${typeof argumentos.subject === "string" ? ` "${argumentos.subject}"` : ""} para ${para || servico}`;
            const fim = await enviarComCuidado(
              op.armazem,
              {
                tarefa_id: tarefa.id,
                execucao_id: execucaoId,
                no_id: etapa.no_id,
                tipo: f.nomeOriginal === "send_message" ? "email" : `${f.servico}:${f.nomeOriginal}`,
                destinos: emailsNoTexto(para).length ? emailsNoTexto(para) : [para || servico],
                assunto,
                resumo: oQue,
              },
              chamar,
              { aprovar, naDuvida: (envio) => pergunta(perguntaDaDuvida(id, para || servico, envio, detalheDoEnvio)).then((ok) => ((aprovadoNoHub = ok), ok)) },
            );
            if (fim.situacao === "negado") {
              negou = true;
              throw naoAprovou();
            }
            if (fim.situacao !== "enviado") {
              const frases = frasesDoNaoEnvio(fim, oQue);
              enviouEmail = true; // saiu antes, nesta execução: dizer "enviei" não é inventar
              registrarUso(frases.resumo, { ferramenta: id, ok: true, ...(registro.permissao ? { permissao: registro.permissao } : {}) });
              return frases.paraModelo;
            }
            r = fim.resultado;
          } else {
            r = await chamar();
          }
          registrarUso(f.categoria === "envio" ? `Enviou pelo ${servico} para ${para || "?"}` : `Usou o ${servico}: ${f.nomeOriginal}`, {
            ferramenta: id,
            ok: true,
            via: viaDoMotor(motor.provedor, motor.modelo),
            ...(registro.permissao ? { permissao: registro.permissao } : {}),
          });
          if (f.categoria === "envio") enviouEmail = true;
          return r.texto;
        } catch (erro) {
          if (!controle.signal.aborted && !negou) {
            registrarUso(`${servico} (${f.nomeOriginal}) falhou: ${erro instanceof Error ? erro.message : String(erro)}`.slice(0, 400), {
              ferramenta: id,
              ok: false,
              ...(registro.permissao ? { permissao: registro.permissao } : {}),
            });
          }
          throw erro;
        }
      };

      /**
       * Etapa 30, o serviço em manual: as ferramentas que não perguntam sozinhas (a busca na web, a
       * leitura do GitHub, a ajuda de um colega...) esperam a pessoa antes de rodar. As de arquivo,
       * terminal e Git perguntam pela permissão da pasta (sempre "pedir" no manual); o envio de
       * e-mail e o que sai pelo Google já perguntam sempre.
       */
      const perguntaAntesNoManual = (id: string, argumentos: Record<string, unknown>): { acao: Acao; verbo: string } | undefined => {
        if (id === "buscar_web") return { acao: "ler", verbo: "pesquisar na web:" };
        if (id === "ler_pagina") return { acao: "ler", verbo: "abrir a página" };
        if (id === "buscar_no_projeto") return { acao: "ler", verbo: "buscar no histórico do projeto:" };
        if (id === "atualizar_projeto") return { acao: "escrever", verbo: "registrar no projeto:" };
        if (id === "pedir_ajuda") return { acao: "executar", verbo: "pedir ajuda a um colega:" };
        if (id === "github" && !["criar_issue", "comentar", "criar_pr"].includes(String(argumentos.acao))) return { acao: "ler", verbo: "consultar o GitHub:" };
        if (id.startsWith("google__")) {
          const f = op.google?.ferramenta(id);
          if (f && f.categoria !== "envio" && f.categoria !== "destrutiva") {
            const servico = SERVICOS_GOOGLE[f.servico].nome;
            return { acao: f.categoria === "leitura" ? "ler" : "escrever", verbo: `usar o ${servico} (${f.nomeOriginal}):` };
          }
        }
        return undefined;
      };

      const executar = async (id: string, argumentos: Record<string, unknown>) => {
        usouFerramenta = true;
        // Etapa 30: o hub confere de novo (uma IA pode pedir o que não recebeu).
        const recusa = motivoDeFora(id, modos, fora);
        if (recusa) {
          registrarUso(`${recusa}: o hub não deixou usar ${id}.`, { ferramenta: id, ok: false, bloqueada: true });
          throw new Error(`${recusa}: faça a etapa sem essa ferramenta.`);
        }
        const servico = servicoDaFerramenta(id);
        const antes = servico && modos[servico].modo === "manual" ? perguntaAntesNoManual(id, argumentos) : undefined;
        if (servico && antes) {
          const registro: { permissao?: PermissaoRegistrada } = {};
          const ok = await perguntarRegistrando(registro)({
            ferramenta: id,
            acao: antes.acao,
            caminho: alvoDoUso(argumentos) ?? (typeof argumentos.pedido === "string" ? argumentos.pedido.slice(0, 200) : SERVICOS[servico].nome),
            motivo: `${SERVICOS[servico].nome} está em manual nesta tarefa: cada uso espera você.`,
            verbo: antes.verbo,
            sempre: null,
            detalhe: JSON.stringify(argumentos, null, 2).slice(0, 4000),
          });
          if (!ok) {
            registrarUso(`A pessoa não permitiu: ${antes.verbo.replace(/:$/, "")}`, { ferramenta: id, ok: false, ...(registro.permissao ? { permissao: registro.permissao } : {}) });
            throw new Error("A pessoa não permitiu usar essa ferramenta agora. Siga sem ela.");
          }
        }
        if (id === "pedir_ajuda") return delegar(argumentos as { capacidade: string; pedido: string });
        if (id === "usar_skill") return usarSkill(argumentos);
        if (id.startsWith("google__")) return usarGoogle(id, argumentos);
        if (id.startsWith("mcp__")) return usarMcp(id, argumentos);
        if (id.startsWith("ext__")) return usarExtensao(id, argumentos);
        return arquivo(id, argumentos);
      };

      /**
       * Etapa 30: no serviço em manual, a pasta liberada não basta: o que seria "pode" vira
       * "pergunta". O que já pergunta ou é proibido continua igual.
       */
      const permissoesNoModo = (id: string): Permissoes => {
        const servico = servicoDaFerramenta(id);
        if (!servico || modos[servico].modo !== "manual") return op.permissoes;
        const p = op.permissoes;
        const motivo = `${SERVICOS[servico].nome} está em manual nesta tarefa: cada uso espera você`;
        return {
          casa: p.casa,
          pastas: () => p.pastas(),
          autorizar: (caminho, escrita, codigo) => p.autorizar(caminho, escrita, codigo),
          remover: (caminho) => p.remover(caminho),
          resolver: (caminho) => p.resolver(caminho),
          decidir: (acao, caminho) => {
            const d = p.decidir(acao, caminho);
            return d.tipo === "permitir" ? { tipo: "pedir", motivo } : d;
          },
        };
      };

      /**
       * Etapa 35: um arquivo do Google Drive como texto, para o consultar_dados e o fazer_grafico com
       * o link de uma planilha. Passa pelo executar: o modo do Drive na tarefa, a aprovação do Google
       * e o cartão na conversa valem como no uso direto.
       */
      const lerDoDrive = async (idDoArquivo: string): Promise<string> => {
        const f = op.google?.ferramentas().find((x) => x.servico === "drive" && x.nomeOriginal === "read_file_content");
        if (!f) throw new Error("O Google Drive não está conectado: conecte o Google em Conexões (ou baixe a planilha para uma pasta liberada).");
        const campos = Object.keys((f.esquema?.properties ?? {}) as Record<string, unknown>);
        const campo = campos.find((c) => /^file_?id$/i.test(c)) ?? campos.find((c) => /id$/i.test(c)) ?? "fileId";
        return String(await executar(f.id, { [campo]: idDoArquivo }));
      };

      /** As ferramentas de arquivo (as do cargo), com permissão e registro. */
      const arquivo = async (id: string, argumentos: Record<string, unknown>) => {
        usouFerramenta = true;
        const registro: { permissao?: PermissaoRegistrada } = {};
        try {
          const feito = await executarFerramenta(id, argumentos, {
            permissoes: permissoesNoModo(id),
            anexos,
            emailsDoPedido: [...new Set([...pedidoDaPessoa, ...enviosAprovados])],
            enviosAprovados,
            perguntar: perguntarRegistrando(registro),
            envios: { registro: op.armazem, tarefa_id: tarefa.id, execucao_id: execucaoId, no_id: etapa.no_id },
            web: { chaveBusca: () => op.cofre.chave("tavily"), buscar, ...(op.resolver ? { resolver: op.resolver } : {}) },
            ...(op.gerarPdf ? { gerarPdf: op.gerarPdf } : {}),
            // Etapa 35: a pasta Resultados da tarefa (a mesma das conclusões) e as planilhas do Drive.
            resultados: { pasta: join(op.pastaSaidas, nomeDeArquivo(tarefa.nome)) },
            ...(op.google ? { drive: { ler: lerDoDrive } } : {}),
            projeto: noProjeto && {
              atualizar: (args) => {
                const feito = atualizarProjeto(op.armazem, { projeto: noProjeto.projeto, foto: noProjeto.foto, tarefaId: tarefa.id, autor: etapa.parte.receita }, args);
                // A proposta abre na página do projeto; o estado gravado (ou a cópia de conflito), no visualizador.
                return { paraModelo: feito.paraModelo, resumo: feito.resumo, caminho: feito.caminho, ...(feito.proposta ? {} : { arquivo: feito.caminho }) };
              },
              buscar: (consulta) => {
                const achados = buscarNoHistorico(op.armazem, consulta, { projeto: noProjeto.projeto.id, limite: 8 });
                return {
                  paraModelo: achadosParaOModelo(consulta, achados, noProjeto.projeto.nome),
                  resumo: `Buscou "${consulta}" no projeto (${achados.length === 1 ? "1 achado" : `${achados.length} achados`})`,
                  caminho: noProjeto.projeto.pasta,
                };
              },
            },
            integracoes: {
              contaEmail: () => {
                const conta = lerConfig<{ email?: ContaEmail }>(op.armazem.pasta).email;
                const senha = op.cofre.chave("email");
                return conta && senha ? { conta, senha } : undefined;
              },
              tokenGithub: () => op.cofre.chave("github_api"),
              buscar,
              ...(op.criarTransporte ? { criarTransporte: op.criarTransporte } : {}),
            },
          });
          if (id === "salvar_arquivo" || id === "editar_codigo") salvos.push({ caminho: feito.caminho, ferramenta: id, pdf: feito.pdf });
          registrarUso(feito.resumo, {
            ferramenta: id,
            caminho: curto(feito.caminho, op.permissoes.casa),
            // D53: o arquivo salvo abre no visualizador pelo caminho completo.
            ...(feito.arquivo ? { arquivo: feito.arquivo } : id === "salvar_arquivo" ? { arquivo: feito.caminho } : {}),
            ...(id === "atualizar_projeto" && noProjeto ? { projeto: noProjeto.projeto.id } : {}),
            ...(registro.permissao ? { permissao: registro.permissao } : {}),
            ok: true,
            via: viaDoMotor(motor.provedor, motor.modelo),
            // Etapa 31: o cartão da operação mostra os parâmetros e, no terminal e no git, a saída.
            parametros: parametrosDoUso(argumentos),
            ...(id === "terminal" || id === "git" ? { saida: feito.paraModelo.slice(0, 3000) } : {}),
            ...(feito.pdf ? { pdf: feito.pdf } : {}),
            // Etapa 39: os números que a ferramenta devolveu (os dados da conferência).
            ...numerosDoUso(id, feito.paraModelo),
          });
          if (id === "enviar_email") enviouEmail = true;
          return feito.paraModelo;
        } catch (erro) {
          if (!controle.signal.aborted) {
            const motivo = erro instanceof Error ? erro.message : String(erro);
            registrarUso(motivo, {
              ferramenta: id,
              caminho: typeof argumentos.caminho === "string" ? argumentos.caminho : undefined,
              ok: false,
              parametros: parametrosDoUso(argumentos),
              ...(registro.permissao ? { permissao: registro.permissao } : {}),
            });
          }
          throw erro;
        }
      };

      /**
       * Etapa 34: um pedido de permissão do Claude Code (as ferramentas dele). O hub decide pelas
       * mesmas regras das ferramentas dele: o modo do serviço na tarefa (bloqueado nega, manual
       * pergunta), o motor de permissões da pasta (pode, pergunta ou nega) e os comandos que sempre
       * perguntam (commit, push, apagar tudo). Quando pergunta, o pedido aparece no cartão.
       */
      const decisoesProprias = new Map<string, PermissaoRegistrada>();
      const chaveDaPropria = (nome: string, entrada: Record<string, unknown>) => JSON.stringify([nome, entrada]);
      const decidirPropria = async ({ ferramenta: nome, entrada }: PedidoDoMotor): Promise<DecisaoDoHub> => {
        const p = pedidoDaPropria(nome, entrada);
        if (!p || !proprias?.ferramentas.includes(nome)) return { ok: false, motivo: `O HUD de Criação não liberou ${nome} nesta etapa.` };
        const servico = p.servico;
        const modo = modos[servico].modo;
        if (modo === "bloqueado") {
          registrarUso(`${SERVICOS[servico].nome} está bloqueado nesta tarefa: o hub negou ${nome}.`, { ferramenta: p.equivalente, ok: false, bloqueada: true });
          return { ok: false, motivo: `${SERVICOS[servico].nome} está bloqueado nesta tarefa. Siga sem isso.` };
        }
        const registro: { permissao?: PermissaoRegistrada } = {};
        const perguntarAqui = (acao: PedidoDePermissao["acao"], caminho: string, motivo: string) =>
          perguntarRegistrando(registro)({
            ferramenta: p.equivalente,
            acao,
            caminho,
            motivo,
            verbo: p.verbo,
            ...(p.detalhe ? { detalhe: p.detalhe } : {}),
            // Comando e Git: só "Permitir" e "Negar" (cada comando é um).
            ...(servico === "terminal" || servico === "git" ? { sempre: null } : {}),
          });
        let ok: boolean;
        if (servico === "web") {
          const alvo = p.alvo ?? "";
          ok = modo === "manual" ? await perguntarAqui("ler", alvo, `${SERVICOS.web.nome} está em manual nesta tarefa: cada uso espera você`) : true;
        } else {
          const cwd = pastaDoCodex();
          const caminho = op.permissoes.resolver(p.alvo ? (isAbsolute(p.alvo) ? p.alvo : join(cwd, p.alvo)) : cwd);
          const d = p.semprePergunta ? { tipo: "pedir" as const, motivo: `o comando ${p.semprePergunta}` } : permissoesNoModo(p.equivalente).decidir(p.acao, caminho);
          if (d.tipo === "negar") return { ok: false, motivo: `Não é permitido usar ${curto(caminho, op.permissoes.casa)}: ${d.motivo}.` };
          ok = d.tipo === "permitir" || (await perguntarAqui(p.acao, caminho, d.motivo));
        }
        if (registro.permissao) decisoesProprias.set(chaveDaPropria(nome, entrada), registro.permissao);
        return ok ? { ok: true } : { ok: false, motivo: "A pessoa não permitiu. Siga sem isso e diga o que faltou." };
      };

      // Etapa 23: tudo o que a IA faz chega numa lista única de eventos, igual para as quatro.
      // O texto chegando vai para a tela com avisos espaçados (não um por pedaço).
      let ultimoAviso = 0;
      const aoEvento = (ev: EventoDoMotor) => {
        if (ev.tipo === "ferramenta_propria") {
          // Etapa 34: o que o Claude Code fez com as ferramentas dele vira um cartão, como as do hub.
          usouFerramenta = true;
          const u = usoDaPropria(ev.ferramenta, ev.argumentos, { ok: ev.ok, resultado: ev.resultado });
          const permissao = decisoesProprias.get(chaveDaPropria(ev.ferramenta, ev.argumentos));
          if (u) {
            registrarUso(u.resumo, {
              ferramenta: u.equivalente,
              propria: ev.ferramenta,
              ok: ev.ok,
              via: viaDoMotor(motor.provedor, motor.modelo),
              ...(u.alvo ? { caminho: curto(u.alvo, op.permissoes.casa) } : {}),
              ...(u.saida ? { saida: u.saida } : {}),
              // Etapa 45: as linhas que a edição mudou (o "+12 −3" do terminal).
              ...(u.mais !== undefined ? { mais: u.mais, menos: u.menos ?? 0 } : {}),
              ...(permissao ? { permissao } : {}),
              // Etapa 39: o que a IA leu com as ferramentas dela também é dado para a conferência.
              ...(ev.ok && typeof ev.resultado === "string" ? numerosDoUso(u.equivalente, ev.resultado) : {}),
            });
          }
          return;
        }
        if (ev.tipo === "sessao") {
          trabalho.sessao = { id: ev.id, retomada: ev.retomada };
          lembrarSessao(chaveDaSessao, motor.provedor, ev.id);
        }
        const mudanca = mudancaNoTrabalho(ev, trabalho);
        if (!mudanca && ev.tipo !== "sessao") return;
        if (mudanca) Object.assign(trabalho, mudanca);
        if (ev.tipo === "ferramenta_pedida") trabalho.alvo = alvoDoUso(ev.argumentos);
        else if (ev.tipo === "ferramenta_feita" || ev.tipo === "pensando") trabalho.alvo = undefined;
        if (ev.tipo === "texto" && Date.now() - ultimoAviso <= 150) return;
        ultimoAviso = Date.now();
        avisar();
      };
      // Etapa 23: a sessão de uma tentativa anterior deste bloco, na mesma execução e na mesma IA.
      const chaveDaSessao = `${execucaoId}:${etapa.no_id}`;
      const sessaoAnterior = sessoesDoMotor.get(chaveDaSessao);
      const retomar = sessaoAnterior?.provedor === motor.provedor && capacidadesDaIa(motor.provedor).retomar ? sessaoAnterior.id : undefined;

      const fazer = async () => {
        const adaptador = adaptadorDe(motor.provedor);
        // Etapa 13: as ferramentas das extensões com código que a pessoa deu a esta receita (liga os
        // processos que faltam). Um pacote que não liga fica de fora, marcado na página Extensões.
        const daExtensao = op.extensoes ? await op.extensoes.ferramentas(etapa.parte.receita).catch(() => []) : [];
        const comExtensoes = daExtensao.length ? [...ferramentasDoMotor, ...ferramentasDaEtapa(daExtensao.map((f) => f.ferramenta), modos, fora)] : ferramentasDoMotor;
        // Codex e Claude Code (laço próprio): a etapa inteira numa vez, na pasta de trabalho.
        if (adaptador.capacidades.lacoProprio) {
          return adaptador.rodar({
            provedor: motor.provedor,
            chave: chaveDoMotor(motor.provedor, chave),
            modelo: motor.modelo,
            instrucoes,
            pedido: pedidoDaEtapa,
            ferramentas: comExtensoes,
            executar,
            sinal,
            aoEvento,
            retomar,
            cwd: pastaDoCodex(),
            ...(proprias ? { proprias: { ferramentas: proprias.ferramentas, pastas: proprias.pastas }, decidirPropria } : {}),
            // Etapa 30: com o terminal fora do automático, todo comando do Codex pergunta; com os
            // arquivos bloqueados, ele só lê.
            cautela: {
              aprovacao: modos.terminal.modo === "automatico" && modos.arquivos.modo === "automatico" ? "on-request" : "untrusted",
              sandbox: modos.arquivos.modo === "bloqueado" ? "read-only" : "workspace-write",
            },
            perguntar: async (p, desistiu) => {
              const servico = p.tipo === "comando" ? "terminal" : "arquivos";
              if (modos[servico].modo === "bloqueado") {
                registrarUso(`${SERVICOS[servico].nome} está bloqueado nesta tarefa: o hub negou ${p.tipo === "comando" ? "o comando" : "a mudança"} do Codex.`, {
                  ferramenta: "codex",
                  ok: false,
                  bloqueada: true,
                });
                return false;
              }
              return perguntar(
                {
                  ferramenta: "codex",
                  acao: p.tipo === "comando" ? "executar" : "editar",
                  caminho: p.cwd,
                  motivo: modos[servico].modo === "manual" ? `${p.motivo} (${SERVICOS[servico].nome} está em manual nesta tarefa)` : p.motivo,
                  detalhe: p.detalhe,
                },
                desistiu,
              );
            },
          });
        }
        // D39: um contrato só; o adaptador fala com a IA do jeito dela.
        let modelo = motor.modelo;
        // Etapa 21: a IA escolhida pelo hub (a revisão independente) ainda sem modelo: o recomendado dela.
        if (!modelo) {
          modelo = (await modelosDe(motor.provedor).catch(() => []))[0]?.id ?? motor.modelo;
          trabalho.modelo = modelo;
        }
        if (perfil) {
          try {
            modelo = modeloDoPerfil(motor.provedor, perfil, await modelosDe(motor.provedor), motor.modelo);
          } catch {
            modelo = motor.modelo;
          }
          trabalho.modelo = modelo;
          avisar();
        }
        const tentados = [modelo];
        // Ferramentas de servidores MCP cadastrados (etapa 8), além das do cargo.
        const deFora = op.mcp && adaptador.capacidades.mcpDeFora ? ferramentasDaEtapa((await op.mcp.ferramentas().catch(() => [])).map((f) => f.ferramenta), modos, fora) : [];
        const oferecidas = deFora.length ? [...comExtensoes, ...deFora] : comExtensoes;
        for (let vez = 1; ; vez++) {
          trabalho.vez = vez;
          try {
            return await adaptador.rodar({
              provedor: motor.provedor,
              chave,
              modelo,
              instrucoes,
              pedido: pedidoDaEtapa,
              ferramentas: oferecidas,
              executar,
              sinal,
              buscar,
              aoEvento,
              voltas: politica.turnos_etapa,
            });
          } catch (erro) {
            // Depois de usar ferramenta, não repete sozinho: poderia salvar duas vezes.
            if (controle.signal.aborted || usouFerramenta) throw erro;
            // Modelo fora do ar ou cota por minuto: tenta outro modelo da mesma IA (compatível).
            const trocavel = erro instanceof ErroMotor && (erro.tipo === "modelo" || (erro.tipo === "cota" && erro.status === 429));
            if (trocavel && tentados.length < 3) {
              const outro = modeloReserva(motor.provedor, await modelosDe(motor.provedor).catch(() => []), tentados);
              if (outro) {
                tentados.push(outro);
                modelo = outro;
                trabalho.modelo = outro;
                avisar();
                continue;
              }
            }
            if (vez > esperasDaEtapa.length || !passageiro(erro)) throw erro;
            avisar();
            await dormir(esperasDaEtapa[vez - 1]!, sinal);
          }
        }
      };

      /** Guarda o consumo da etapa (etapa 4): tokens, tempo e ferramentas usadas. */
      const usar = (
        modeloUsado: string,
        entrada: number,
        saida: number,
        ms: number,
        nFerramentas: number,
        ok: boolean,
        daParte = true,
        provedor: Provedor = motor.provedor,
      ) => {
        // Etapa 17: o uso do contexto vale para a chamada da própria parte (não para a de quem ajudou).
        const doAgente = daParte && provedor === motor.provedor;
        try {
          op.armazem.registrarUso({
            em: agora().toISOString(),
            tarefa_id: tarefa.id,
            execucao_id: execucaoId,
            no_id: etapa.no_id,
            provedor,
            modelo: modeloUsado,
            tokens_entrada: entrada,
            tokens_saida: saida,
            ms,
            ferramentas: nFerramentas,
            ok,
            ...(doAgente ? { contexto: pacote.uso.tokens, janela: pacote.uso.janela, cortes: pacote.uso.cortes } : {}),
          });
          historico = undefined; // Etapa 26: a próxima escolha já conta esta etapa
        } catch (e) {
          console.error("Consumo:", e instanceof Error ? e.message : e);
        }
      };

      /** Etapa 31: a pessoa parou esta etapa. Fica parada, com "Tentar de novo", e a conversa diz. */
      const paradaPelaPessoa = () => {
        // Etapa 46: parou pelo recado: sem falha; o "finally" chama a fila e ela recomeça com ele.
        if (trabalhos.get(chaveEtapa)?.recado) return;
        if (!trabalhos.get(chaveEtapa)?.interrompida) return;
        falhas.set(chaveEtapa, {
          tarefaId: tarefa.id,
          noId: etapa.no_id,
          tentativa: etapa.tentativa,
          provedor: motor.provedor,
          modelo: trabalho.modelo,
          tipo: "resposta",
          mensagem: "Você parou esta etapa.",
          ajuda: { texto: "Clique em Tentar de novo para refazer, com o que ela já fez." },
        });
        op.armazem.transacao((atual) => {
          const t = atual.espaco.tarefas.find((x) => x.id === tarefa.id);
          const v = atual.vidas[tarefa.id];
          if (!t || !v) return { resultado: undefined };
          const ctx = { agora: agora(), novoId, catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
          return {
            vidas: { [t.id]: registrarNaTarefa(v, ctx, "nota", `Você parou "${etapa.parte.titulo}".`, { execucao_id: execucaoId, no_id: etapa.no_id, dados: { interrompida: true } }) },
            resultado: undefined,
          };
        });
      };

      // Etapa 33: antes de a parte começar, a cópia das pastas em que ela pode escrever; no fim (com
      // qualquer resultado), o que mudou vai para a conversa, com o "Desfazer".
      const pastasDaParte = pastasQueAParteMexe(ferramentas.map((f) => f.id), motor.provedor, modos.arquivos.modo);
      const fotos = fotografarAntes(tarefa.id, execucaoId, etapa, pastasDaParte);
      // A foto de depois sai uma vez só: a conferência (Etapa 39) e a nota do "Desfazer" usam a mesma.
      let depois: Promise<CopiaDaPasta[]> | undefined;
      const compararUmaVez = () => (depois ??= compararDepois(etapa, fotos));
      /** Etapa 39: os critérios de pronto que o hub mede (o arquivo abre, os testes passam…). Nunca falha. */
      const conferirAParte = async (resposta: { usos: readonly UsoDeFerramenta[] }, registro: RegistroDaEtapa | undefined): Promise<ResultadoDosCriterios | undefined> => {
        try {
          const fotografadas = (await fotos.catch(() => [] as FotoDaPasta[])).map((f) => f.pasta);
          const mudancas = await compararUmaVez();
          const lidos = resposta.usos.flatMap((u) => (["ler_arquivo", "consultar_dados", "ler_codigo"].includes(u.ferramenta) && typeof u.argumentos.caminho === "string" ? [u.argumentos.caminho] : []));
          const roteiro = op.armazem.retrato().vidas[tarefa.id]?.execucao?.roteiro;
          // A parte que faz o pedido inteiro fica com o roteiro todo (D38).
          const numeros = roteiro ? (partesDoNo(roteiro, etapa.no_id) ?? roteiro.etapas.map((_, i) => i + 1)) : [];
          const doRoteiro = numeros.map((n) => roteiro?.etapas[n - 1]?.descricao ?? "");
          const pede = [...(etapa.padrao ? [] : [etapa.tarefa]), ...doRoteiro].join("\n");
          const testar = op.testar ?? rodarTestesDoHub;
          return await conferirCriterios({
            salvos,
            registro,
            mudancas,
            fotografadas,
            ondeProcurar: [...pastasDaParte, join(op.pastaSaidas, nomeDeArquivo(tarefa.nome))],
            ignorar: [...anexos.map((a) => a.nome), ...lidos],
            pastasDeCodigo: op.permissoes.pastas().filter((p) => p.codigo).map((p) => p.caminho),
            retestar: testesQueFalharam(tarefa.id, execucaoId, etapa.no_id),
            pedeGrafico: /(?<!sem\s)gr[aá]fic/i.test(pede),
            // Com o terminal bloqueado na tarefa, o hub também não roda comandos.
            ...(modos.terminal.modo !== "bloqueado" ? { testar: (pasta: string, comando: string) => testar(pasta, comando, controle.signal) } : {}),
            aoTestar: (comando) => {
              trabalho.fase = "conferindo";
              trabalho.alvo = comando;
              trabalho.ferramenta = undefined;
              avisar();
            },
          });
        } catch (erro) {
          console.error("Conferência:", erro instanceof Error ? erro.message : erro);
          return undefined;
        }
      };
      return (
        fotos
          .then(() => {
            // Parou (ou o hub desligou) enquanto a cópia era feita: a IA nem começa.
            if (controle.signal.aborted) throw new DOMException("parou", "AbortError");
            return fazer();
          })
          .then(async (resposta) => {
            usar(resposta.modelo, resposta.tokens.entrada, resposta.tokens.saida, resposta.ms, resposta.usos.length, true);
            if (controle.signal.aborted) return paradaPelaPessoa();
            // Etapa 16: o "Registro da etapa" sai do resultado e fica no evento, para o histórico.
            const { entrega, registro } = separarRegistro(resposta.texto);
            const criterios = await conferirAParte(resposta, registro);
            if (controle.signal.aborted) return paradaPelaPessoa();
            op.armazem.transacao((atual) => {
              const t = atual.espaco.tarefas.find((x) => x.id === tarefa.id);
              const v = atual.vidas[tarefa.id];
              const agoraEtapa = v && etapasAtuais(v, op.catalogo).find((e) => e.no_id === etapa.no_id);
              if (!t || !v || agoraEtapa?.tentativa !== etapa.tentativa) {
                return { resultado: undefined };
              }
              // D37: com roteiro confirmado, confere as etapas de envio (mais preciso que a frase).
              // D38: num fluxo com várias partes, só as etapas desta.
              const roteiro = v.execucao?.roteiro;
              const partes = roteiro ? partesDoNo(roteiro, etapa.no_id) : undefined;
              // D44: quem não envia sozinho (sem a ferramenta) deixa o envio com o hub (desde a D50, o
              // Codex também usa as ferramentas do hub): o
              // resultado pede a confirmação da pessoa, então não é "etapa não feita".
              const envia = (receita?.ferramentas ?? []).includes("enviar_email");
              const faltando = roteiro && envia ? etapasNaoFeitas(roteiro, resposta.usos, partes) : [];
              // D36: a IA diz que mandou um e-mail, mas nenhum saiu pelo hub? A conversa avisa
              // (num fluxo com várias partes, só na que tem envio: as outras nem deveriam enviar).
              const enviaAqui = !partes || partes.some((n) => roteiro?.etapas[n - 1]?.tipo === "enviar_email");
              const inventouEnvio = enviaAqui && !enviouEmail && dizQueEnviouEmail(resposta.texto);
              const avisoDoEnvio = faltando.length
                ? `${faltando.map((f) => `A etapa ${f.numero} do roteiro não foi feita: ${f.etapa.descricao}.`).join(" ")} Para enviar, use "Enviar por e-mail" no resultado: o endereço já vem preenchido.`
                : inventouEnvio
                  ? `${nomeCurto(motor.provedor)} escreveu que enviou um e-mail, mas nenhum e-mail saiu pelo hub. Para enviar, use "Enviar por e-mail" no resultado.`
                  : undefined;
              // Etapa 39: o que o hub não conseguiu medir (um teste que passou do tempo) vai junto no aviso.
              const aviso = [avisoDoEnvio, ...(criterios?.avisos ?? [])].filter(Boolean).join(" ") || undefined;
              const nova = entregarEtapa(
                v,
                {
                  agora: agora(),
                  novoId,
                  catalogo: op.catalogo,
                  tarefa: t,
                  caderno: atual.espaco.caderno,
                  via: viaDoMotor(motor.provedor, resposta.modelo),
                },
                entrega,
                {
                  ...(aviso ? { aviso } : {}),
                  ...(registro ? { registro } : {}),
                  ...(escolha ? { escolha } : {}),
                  // Etapa 23: a IA continuou a conversa de uma tentativa anterior desta etapa.
                  ...(trabalho.sessao?.retomada ? { retomada: textoDaRetomada(motor.provedor) } : {}),
                  // Etapa 45: os afazeres e o contexto, para a visão de terminal da etapa feita.
                  ...(trabalho.afazeres?.length ? { afazeres: trabalho.afazeres } : {}),
                  ...(trabalho.contexto ? { contexto: trabalho.contexto } : {}),
                  // Etapa 39: os critérios de pronto que o hub mediu (o núcleo junta com os números).
                  ...(criterios
                    ? { criterios: { problemas: criterios.problemas, conferidos: criterios.conferidos, testes_falhando: criterios.testesFalhando } }
                    : {}),
                },
                etapa.no_id,
              );
              return { vidas: { [t.id]: salvarConclusoes(nova, t, op.pastaSaidas) }, resultado: undefined };
            });
          })
          .catch((erro: unknown) => {
            if (controle.signal.aborted) return paradaPelaPessoa();
            usar(trabalho.modelo, 0, 0, Date.now() - Date.parse(trabalho.inicio), 0, false);
            const e =
              erro instanceof ErroMotor
                ? erro
                : (erro as { name?: string }).name === "TimeoutError"
                  ? new ErroMotor("rede", "A IA demorou mais de 5 minutos nesta etapa.", undefined, {
                      texto: "Tente de novo, ou escolha um modelo mais rápido.",
                    })
                  : new ErroMotor("resposta", erro instanceof Error ? erro.message : String(erro));
            // Etapa 27, a troca em cadeia (antes D40, só para a IA principal): a IA da etapa falhou antes
            // de usar uma ferramenta? A próxima conectada assume, até duas trocas, e a conversa diz.
            // Se a próxima muda os dados de lugar ou o custo, a pessoa decide (o botão na falha).
            const anterior = trocas.get(chaveEtapa);
            const tentadas = [...(anterior?.tentativa === etapa.tentativa ? anterior.tentadas : []), motor.provedor];
            const equipe = op.armazem.retrato().espaco.caderno.motor_padrao;
            // Etapa 29: no Assistido e no Manual, a próxima IA vira um botão (nada de troca sozinha).
            const achada =
              (modo !== "automatico" || politica.reserva) && !usouFerramenta && tentadas.length <= MAXIMO_DE_TROCAS
                ? escolherIa(necessidades, ORDEM_PROVEDORES.filter((p) => chaveDe(p) !== undefined), {
                    preferida: equipe?.provedor,
                    de: motor.provedor,
                    evitar: tentadas,
                    historico: historicoDasIas(),
                  })
                : undefined;
            const proxima = achada && { ...achada, permissao: permissaoNoModo(achada, modo) };
            if (proxima && (!proxima.permissao || permitida(execucaoId, proxima.provedor))) {
              const para = motorDaIa(proxima.provedor, equipe);
              const quem = proxima.provedor === equipe?.provedor ? `A IA principal, ${nomeCurto(para.provedor)},` : nomeCurto(para.provedor);
              trocas.set(chaveEtapa, { tentativa: etapa.tentativa, para, tentadas, motivo: `${nomeCurto(motor.provedor)} falhou` });
              avisarUmaVez(
                tarefa.id,
                etapa,
                para.provedor,
                `${nomeCurto(motor.provedor)} não conseguiu fazer "${etapa.parte.titulo}" (${e.message.replace(/\.$/, "")}). ${quem} assumiu esta etapa.`,
              );
              return;
            }
            falhas.set(chaveEtapa, {
              tarefaId: tarefa.id,
              noId: etapa.no_id,
              tentativa: etapa.tentativa,
              provedor: motor.provedor,
              modelo: motor.modelo,
              tipo: e.tipo,
              mensagem: e.message,
              ajuda: e.ajuda,
              ...(proxima?.permissao && !permitida(execucaoId, proxima.provedor) ? { alternativa: alternativaDe(proxima) } : {}),
            });
          })
          .finally(() => {
            if (trabalhos.get(chaveEtapa)?.controle === controle) trabalhos.delete(chaveEtapa);
            void registrarMudancas(tarefa.id, execucaoId, etapa, compararUmaVez());
            avisar();
            // Abriu uma vaga nesta IA: a próxima etapa da fila pode começar (D38).
            setTimeout(() => {
              try {
                rodar();
              } catch (erro) {
                console.error("IA:", erro instanceof Error ? erro.message : erro);
              }
            }, 0);
          })
      );
    }
  }

  /**
   * Etapa 33: as pastas em que a parte pode escrever. Pelas ferramentas do hub, as pastas
   * autorizadas com escrita (ou de código); o Codex escreve sozinho na pasta de trabalho dele. Com
   * os arquivos bloqueados na tarefa, nenhuma. Uma pasta dentro de outra da lista fica com a de fora.
   */
  function pastasQueAParteMexe(ferramentas: readonly string[], provedor: Provedor, arquivos: string): string[] {
    if (arquivos === "bloqueado") return [];
    const autorizadas = op.permissoes.pastas();
    const escreve = ferramentas.some((f) => FERRAMENTAS_QUE_ESCREVEM.includes(f));
    const todas = [
      ...new Set([
        ...(escreve ? autorizadas.filter((p) => p.escrita || p.codigo).map((p) => p.caminho) : []),
        // O Codex e um agente ACP (D113) podem mexer na pasta de trabalho sem pedir: ela sempre entra.
        ...(["codex", "acp"].includes(adaptadorDaIa(provedor)) && autorizadas.length ? [pastaDoCodex()] : []),
      ]),
    ];
    const igual = (a: string, b: string) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
    const dentro = (p: string, de: string) => (process.platform === "win32" ? p.toLowerCase() : p).startsWith((process.platform === "win32" ? de.toLowerCase() : de) + sep);
    return todas.filter((p) => !todas.some((q) => !igual(p, q) && dentro(p, q)));
  }

  /** Etapa 33: a foto de cada pasta, antes da parte. Sem cópia (pasta grande, sem leitura), a conversa diz uma vez. */
  async function fotografarAntes(tarefaId: string, execucaoId: string, etapa: Etapa, pastas: readonly string[]): Promise<FotoDaPasta[]> {
    const fotos: FotoDaPasta[] = [];
    for (const pasta of pastas) {
      try {
        fotos.push(await copias.fotografar(pasta, `antes de "${etapa.parte.titulo}"`));
      } catch (erro) {
        const motivo = erro instanceof Error ? erro.message : String(erro);
        const marca = `copia#${execucaoId}#${pasta}#${motivo}`;
        if (avisadas.has(marca)) continue;
        avisadas.add(marca);
        notaDaEtapa(tarefaId, execucaoId, etapa.no_id, `Sem cópia de ${basename(pasta) || pasta} antes de "${etapa.parte.titulo}": ${motivo}. O que esta parte mudar ali não terá o "Desfazer".`, {
          sem_copia: motivo,
        });
      }
    }
    return fotos;
  }

  /** Etapa 33: depois da parte, a foto de cada pasta comparada com a de antes (todas, mudadas ou não). */
  async function compararDepois(etapa: Etapa, fotos: Promise<FotoDaPasta[]>): Promise<CopiaDaPasta[]> {
    const antes = await fotos.catch(() => [] as FotoDaPasta[]);
    const comparadas: CopiaDaPasta[] = [];
    for (const foto of antes) {
      try {
        comparadas.push(await copias.comparar(foto, `depois de "${etapa.parte.titulo}"`));
      } catch (erro) {
        console.error("Cópia:", erro instanceof Error ? erro.message : erro);
      }
    }
    return comparadas;
  }

  /** Etapa 39: as pastas cujos testes falharam na última volta da conferência desta parte. */
  function testesQueFalharam(tarefaId: string, execucaoId: string, noId: string): string[] {
    const ultima = op.armazem
      .retrato()
      .vidas[tarefaId]?.eventos.findLast((e) => e.tipo === "ajuste" && e.execucao_id === execucaoId && e.no_id === noId && e.autor === "sistema");
    const testes = (ultima?.dados?.conferencia as { testes?: unknown } | undefined)?.testes;
    return Array.isArray(testes) ? testes.filter((t): t is string => typeof t === "string") : [];
  }

  /** Etapa 33: depois da parte, se algo mudou, a conversa mostra (com o "Desfazer"). */
  async function registrarMudancas(tarefaId: string, execucaoId: string, etapa: Etapa, comparadas: Promise<CopiaDaPasta[]>) {
    const mudadas = (await comparadas.catch(() => [] as CopiaDaPasta[])).filter((c) => c.total);
    if (!mudadas.length) return;
    const total = mudadas.reduce((n, c) => n + c.total, 0);
    const onde = mudadas.length === 1 ? ` em ${basename(mudadas[0]!.pasta) || mudadas[0]!.pasta}` : ` em ${mudadas.length} pastas`;
    notaDaEtapa(tarefaId, execucaoId, etapa.no_id, `"${etapa.parte.titulo}" mudou ${nArquivos(total)}${onde}. Dá para desfazer.`, {
      copia: { id: novoId(), total, pastas: mudadas },
    });
  }

  /** Uma nota na linha da parte, na execução dela (mesmo se a execução já terminou). */
  function notaDaEtapa(tarefaId: string, execucaoId: string, noId: string, texto: string, dados: Record<string, unknown>) {
    try {
      op.armazem.transacao((atual) => {
        const t = atual.espaco.tarefas.find((x) => x.id === tarefaId);
        const v = atual.vidas[tarefaId];
        if (!t || !v) return { resultado: undefined };
        const ctx = { agora: agora(), novoId, catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
        return { vidas: { [t.id]: registrarNaTarefa(v, ctx, "nota", texto, { execucao_id: execucaoId, no_id: noId, dados }) }, resultado: undefined };
      });
    } catch (erro) {
      console.error("Nota:", erro instanceof Error ? erro.message : erro);
    }
  }

  /** Onde o Codex trabalha: o projeto de código autorizado, outra pasta autorizada, ou uma pasta do hub. */
  /**
   * Etapa 34: as ferramentas próprias do Claude Code nesta parte, pelas do hub que ela teria (as
   * mesmas regras: a receita, os modos da tarefa e as ferramentas desligadas na parte). Arquivos e
   * comandos só com pasta liberada; só leitura quando a parte não salva nem edita. `doHub`: as do
   * hub que ficam de fora (o Claude Code faz o mesmo com as dele).
   */
  function propriasDaEtapa(
    provedor: Provedor,
    ids: readonly string[],
    modos: ModosEfetivos,
  ): { ferramentas: string[]; pastas: string[]; cwd: string; doHub: Set<string> } | undefined {
    // Etapa 49: um agente ACP pede permissão do mesmo jeito (com os nomes dele: acp.read, acp.edit...).
    const adaptador = adaptadorDaIa(provedor);
    if (adaptador !== "claude_code" && adaptador !== "acp") return undefined;
    const nomes = adaptador === "acp" ? FERRAMENTAS_DO_ACP : FERRAMENTAS_DO_CLAUDE_CODE;
    const tem = new Set(ids);
    const pastas = op.permissoes.pastas();
    const ferramentas: string[] = [];
    const doHub = new Set<string>();
    // Um serviço em manual fica com as ferramentas do hub: lá cada uso espera a pessoa, sem depender
    // de o Claude Code mandar todo pedido ao hub (o "ask" de claude-code.ts).
    const manual = (s: Servico) => modos[s].modo === "manual";
    if (pastas.length && !manual("arquivos") && DO_HUB_POR_PROPRIA.arquivos.some((id) => tem.has(id))) {
      const escreve = tem.has("salvar_arquivo") || tem.has("editar_codigo");
      ferramentas.push(...(escreve ? nomes.arquivos : adaptador === "acp" ? ["acp.read", "acp.search"] : ["Read", "Glob", "Grep"]));
      for (const id of DO_HUB_POR_PROPRIA.arquivos) doHub.add(id);
    }
    if (pastas.length && !manual("terminal") && !manual("git") && tem.has("terminal")) {
      ferramentas.push(...nomes.terminal);
      for (const id of DO_HUB_POR_PROPRIA.terminal) doHub.add(id);
    }
    if (!manual("web") && DO_HUB_POR_PROPRIA.web.some((id) => tem.has(id))) {
      ferramentas.push(...nomes.web);
      for (const id of DO_HUB_POR_PROPRIA.web) doHub.add(id);
    }
    if (!ferramentas.length) return undefined;
    const cwd = pastaDoCodex();
    return { ferramentas, pastas: pastas.map((p) => p.caminho).filter((c) => c !== cwd), cwd, doHub };
  }

  /** Etapa 34: o que a IA lê nas instruções sobre as ferramentas dela e as do hub. */
  function notaDasProprias(p: { ferramentas: readonly string[]; pastas: readonly string[]; cwd: string }): string {
    const casa = op.permissoes.casa;
    const temArquivos = p.ferramentas.includes("Read");
    const lista = [temArquivos && "arquivos", p.ferramentas.includes("Bash") && "comandos", p.ferramentas.includes("WebSearch") && "web"].filter(Boolean) as string[];
    const oQue = lista.length > 1 ? `${lista.slice(0, -1).join(", ")} e ${lista.at(-1)}` : lista[0];
    return [
      "## Ferramentas nesta etapa",
      `Para ${oQue}, use as suas próprias ferramentas (${p.ferramentas.join(", ")}).`,
      ...(temArquivos || p.ferramentas.includes("Bash")
        ? [`Você trabalha em ${curto(p.cwd, casa)}${p.pastas.length ? `; também pode usar ${p.pastas.map((x) => curto(x, casa)).join(", ")}` : ""}.`]
        : []),
      "Cada pedido de permissão vai para o HUD de Criação, que decide pelas regras da pessoa ou pergunta a ela. Se negar, siga sem isso e diga o que faltou.",
      "As ferramentas do hub (mcp__hubagentes__...) são para o que você não tem: e-mail, Google, o projeto, as extensões. Não use a ferramenta mcp__hubagentes__permissao.",
    ].join("\n");
  }

  function pastaDoCodex(): string {
    const pastas = op.permissoes.pastas();
    const escolhida = pastas.find((p) => p.codigo) ?? pastas[0];
    if (escolhida) return escolhida.caminho;
    const propria = join(op.armazem.pasta, "codex-trabalho");
    mkdirSync(propria, { recursive: true });
    return propria;
  }

  /**
   * Os arquivos anexados ao pedido (D35): o texto já está no material. Sem esta nota, modelos
   * menores tentam abrir o arquivo pelo nome nas pastas da pessoa e não acham.
   */
  function notaDeAnexos(nomes: readonly string[], ferramentasDele: readonly string[]): string {
    if (!nomes.length) return "";
    const lista = nomes.map((n) => `"${n}"`).join(", ");
    const linhas = [
      "## Arquivos anexados ao pedido",
      `A pessoa anexou ${lista}. O texto completo de cada um já está no material abaixo, na seção "Arquivo anexado: <nome>". Trabalhe com esse texto: não procure esses arquivos nas pastas.`,
    ];
    if (ferramentasDele.includes("enviar_email")) linhas.push("Para mandar o arquivo original por e-mail, ponha o nome exato dele em anexos do enviar_email.");
    if (ferramentasDele.includes("consultar_dados")) linhas.push("Para consultar uma planilha anexada com SQL, use o nome dela em consultar_dados.");
    return linhas.join("\n");
  }

  /** O que a IA precisa saber para usar as ferramentas: as pastas e a quem pedir ajuda. */
  function notaDeFerramentas(arquivos: boolean, receitaDela?: string, ajuda = true): string {
    const pastas = op.permissoes.pastas();
    const colegas = [...op.catalogo.values()]
      .filter((c) => c.id !== receitaDela && c.capacidades.length)
      .map((c) => `${c.capacidades.join(", ")} (${c.nome})`)
      .join("; ");
    const linhas = ["## Ferramentas"];
    if (ajuda) {
      linhas.push(
        `Se uma parte do trabalho é de outro especialista, use pedir_ajuda com a capacidade: ${colegas}. Peça só quando precisar de verdade.`,
      );
    }
    if (!arquivos) return linhas.join("\n");
    linhas.push(
      "Você pode ler, listar e salvar arquivos no computador da pessoa com as ferramentas. Use quando o pedido falar de arquivos ou pastas; senão, responda direto.",
      pastas.length
        ? `Pastas autorizadas: ${pastas.map((p) => `${curto(p.caminho, op.permissoes.casa)} (${p.escrita ? "ler e salvar" : "só ler"})`).join("; ")}. Caminhos relativos começam em ${curto(pastas[0]!.caminho, op.permissoes.casa)}.`
        : "Nenhuma pasta autorizada ainda: cada leitura ou gravação precisa da permissão da pessoa.",
      "Fora dessas pastas, a pessoa precisa permitir. Nunca tente abrir senhas, chaves ou arquivos de sistema.",
      "Depois de usar as ferramentas, entregue o resultado da etapa como texto, dizendo o que leu e o que salvou.",
    );
    return linhas.join("\n");
  }

  /** Sem IA principal ainda: esta passa a ser (o caminho mais curto para as tarefas rodarem). */
  function virarDaEquipe(provedor: Provedor, modelo: string): boolean {
    const r = op.armazem.retrato();
    const atual = r.espaco.caderno.motor_padrao;
    if (atual && op.cofre.chave(atual.provedor) !== undefined) return false;
    const { recusadas, conflitos } = op.armazem.aplicar([
      { secao: "caderno", base: r.revisoes.caderno ?? 0, valor: { ...r.espaco.caderno, motor_padrao: { provedor, modelo } } },
    ]);
    return !recusadas.length && !conflitos.length;
  }

  /**
   * Etapa 25: comparar as IAs. Cada uma vai com o modelo que uma parte de código usaria nela (o da
   * IA principal, ou o do perfil de código), e o consumo entra na tabela de uso como o de uma etapa.
   */
  const comparacoes = criarComparacoes({
    pastaDados: op.armazem.pasta,
    pastaSaidas: op.pastaSaidas,
    agora,
    novoId,
    motorDe: async (provedor) => {
      const chave = chaveDe(provedor);
      if (chave === undefined) throw new ErroMotor("config", `${nomeCurto(provedor)} não está conectada.`);
      const r = op.armazem.retrato();
      const dele = motorEfetivo(undefined, r.espaco.caderno);
      const base = dele?.provedor === provedor ? dele.modelo : modeloPadraoDe(provedor);
      let modelo = base;
      if (dele?.provedor !== provedor || dele.por_perfil) {
        const lista = await modelosDe(provedor).catch(() => []);
        try {
          modelo = modeloDoPerfil(provedor, op.catalogo.get(COMPARADO)?.perfil_modelo ?? "codigo", lista, base);
        } catch {
          modelo = base || (lista[0]?.id ?? "");
        }
      }
      return { motor: adaptadorDe(provedor), chave: chaveDoMotor(provedor, chave), modelo };
    },
    instrucoes: () => {
      const r = op.armazem.retrato();
      const receita = op.catalogo.get(COMPARADO);
      if (!receita) return "Você conserta o código sem quebrar o resto, com mudanças pequenas, testadas e explicadas.";
      return montarInstrucoes(receita, r.espaco.caderno).texto;
    },
    registrarUso: (u) => {
      op.armazem.registrarUso({
        em: agora().toISOString(),
        tarefa_id: `comparacao:${u.comparacaoId}`,
        execucao_id: u.comparacaoId,
        no_id: u.provedor,
        provedor: u.provedor,
        modelo: u.modelo,
        tokens_entrada: u.entrada,
        tokens_saida: u.saida,
        ms: u.ms,
        ferramentas: u.ferramentas,
        ok: u.ok,
      });
    },
    aoMudar: avisar,
  });

  /**
   * Etapa 46 (D106): a conversa. Responde a IA da etapa que roda na tarefa, a da tarefa, a
   * principal ou a primeira conectada, nessa ordem.
   */
  const conversas = criarConversas({
    armazem: op.armazem,
    catalogo: op.catalogo,
    agora,
    novoId,
    avisar,
    modelosDe,
    buscar,
    iaDaConversa: (tarefa) => {
      const caderno = op.armazem.retrato().espaco.caderno;
      const candidatos: Motor[] = [];
      if (tarefa) {
        for (const t of trabalhos.values()) if (t.tarefaId === tarefa.id && !t.controle.signal.aborted) candidatos.push({ provedor: t.provedor, modelo: t.modelo });
        for (const n of tarefa.fluxo.nos) {
          const m = n.tipo === "parte" ? motorEfetivo(n, caderno) : undefined;
          if (m) candidatos.push(m);
        }
      }
      const principal = motorEfetivo(undefined, caderno);
      if (principal) candidatos.push(principal);
      for (const p of ORDEM_PROVEDORES) candidatos.push(motorDaIa(p, undefined));
      const escolhida = candidatos.find((c) => chaveDe(c.provedor) !== undefined);
      if (!escolhida) return undefined;
      return { provedor: escolhida.provedor, modelo: escolhida.modelo, chave: chaveDoMotor(escolhida.provedor, chaveDe(escolhida.provedor)!), motor: adaptadorDe(escolhida.provedor) };
    },
    contextoDoProjeto: (projetoId) => contextoDaConversaNoProjeto(op.armazem.retrato(), projetoId, op.permissoes.casa)?.contexto,
    agoraNaTarefa: (tarefaId) => {
      const ativos = [...trabalhos.values()].filter((t) => t.tarefaId === tarefaId && !t.controle.signal.aborted);
      if (!ativos.length) return undefined;
      const vida = op.armazem.retrato().vidas[tarefaId];
      const nos = vida?.execucao?.planta.fluxo.nos ?? [];
      const etapas = ativos.map((t) => {
        const no = nos.find((n) => n.id === t.noId);
        const fazendo =
          t.fase === "permissao" ? "esperando a permissão da pessoa" : t.fase === "ferramenta" ? `usando ${t.ferramenta ?? "uma ferramenta"}${t.alvo ? ` em ${t.alvo}` : ""}` : t.fase === "conferindo" ? "o hub confere a entrega" : "pensando";
        return `a etapa "${no ? nomeDoNo(no, op.catalogo) : t.noId}" está rodando em ${viaDoMotor(t.provedor, t.modelo)} (${fazendo})`;
      });
      const acoes = (vida?.eventos ?? [])
        .filter((e) => e.tipo === "ferramenta" && e.execucao_id === vida?.execucao?.id)
        .slice(-6)
        .map((e) => e.texto.split("\n")[0]);
      return `${etapas.join("; ")}.${acoes.length ? ` Últimas ações: ${acoes.join("; ")}.` : ""}`;
    },
    registrarUso: (u) =>
      op.armazem.registrarUso({
        em: agora().toISOString(),
        tarefa_id: u.chave,
        no_id: "conversa",
        provedor: u.provedor,
        modelo: u.modelo,
        tokens_entrada: u.entrada,
        tokens_saida: u.saida,
        ms: u.ms,
        ferramentas: 0,
        ok: u.ok,
      }),
  });

  /**
   * Etapa 26: o histórico de cada IA para a escolha automática. As etapas e falhas dos últimos 30
   * dias (o Desempenho) e a última comparação terminada. Guardado por um minuto: a fila roda a
   * cada mudança.
   */
  let historico: { quando: number; dados: HistoricoDasIas } | undefined;
  function historicoDasIas(): HistoricoDasIas {
    if (historico && Date.now() - historico.quando < 60_000) return historico.dados;
    const dados: HistoricoDasIas = {};
    try {
      const desde = new Date(agora().getTime() - 30 * 86_400_000).toISOString();
      for (const l of op.armazem.desempenho(desde).por_ia) {
        if (!(l.provedor in PROVEDORES)) continue;
        const h = (dados[l.provedor as Provedor] ??= { etapas: 0, falhas: 0 });
        h.etapas += l.etapas;
        h.falhas += l.falhas;
      }
    } catch (e) {
      console.error("Histórico das IAs:", e instanceof Error ? e.message : e);
    }
    const c = comparacoes.atual();
    if (c && c.estado !== "rodando") {
      for (const ia of c.ias) {
        if (ia.estado !== "concluida" && ia.estado !== "falhou") continue;
        (dados[ia.provedor] ??= { etapas: 0, falhas: 0 }).comparacao = corrigiu(ia);
      }
    }
    historico = { quando: Date.now(), dados };
    return dados;
  }

  return {
    comparacoes,
    conversas,
    estado() {
      const sem = <T extends { controle?: unknown }>({ controle: _c, ...resto }: T) => resto;
      return {
        conexoes: op.cofre.conexoes(),
        historico: historicoDasIas(),
        trabalhos: Object.fromEntries([...trabalhos].map(([id, t]) => [id, sem(t)])),
        falhas: Object.fromEntries(falhas),
        pedidos: Object.fromEntries([...pedidos].map(([id, { resolver: _r, aoLembrar: _l, ...p }]) => [id, p])),
        respostas: conversas.estado(),
      };
    },

    rodar,

    async conectar(provedor, chave, modelo) {
      const limpa = chave.trim();
      const conecta = PROVEDORES[provedor].conecta;
      if (!limpa && (conecta === "chave" || conecta === "oauth")) throw new ErroMotor("chave", "Cole a chave antes de conectar.");
      const teste =
        provedor === "claude"
          ? await testarClaude(limpa, modelo)
          : provedor === "claude_code"
            ? await testarClaudeCode(modelo)
            : provedor === "antigravity"
              ? await testarAntigravity(modelo)
              : provedor === "acp"
                ? await testarAgenteAcp(limpa)
                : await testarIa(provedor, limpa, { buscar, completo: true, ...(modelo ? { modelo } : {}) });
      // Etapa 49: do agente ACP, o comando em partes (lido do mesmo jeito em cada etapa).
      const conexao = op.cofre.guardar(provedor, provedor === "acp" ? JSON.stringify(comandoDoAcp(limpa)) : limpa);
      // Conectou de novo: as etapas que pararam por essa IA podem tentar outra vez.
      for (const [id, f] of falhas) if (f.provedor === provedor) falhas.delete(id);
      const daEquipe = virarDaEquipe(provedor, teste.modelo);
      avisar();
      rodar();
      return { conexao, teste, daEquipe };
    },

    desconectar(provedor) {
      for (const t of trabalhos.values()) if (t.provedor === provedor) t.controle.abort();
      op.cofre.apagar(provedor);
      if (provedor === "codex") void op.codex?.sair().catch(() => undefined);
      avisar();
    },

    async testar(provedor, modelo) {
      const chave = chaveDe(provedor);
      if (chave === undefined) throw new ErroMotor("chave", `O ${PROVEDORES[provedor].nome} não está conectado.`);
      if (provedor === "codex") {
        if (!op.codex) throw new ErroMotor("config", "O Codex não está disponível neste hub.");
        const r = await op.codex.rodar({ instrucoes: "Você testa uma conexão.", pedido: "Responda apenas com a palavra: pronto", cwd: pastaDoCodex(), perguntar: async () => false });
        return { modelo: "padrão", respondeu: "Codex", ms: r.ms, totalModelos: 1, ferramentas: true, streaming: true };
      }
      if (provedor === "claude") return testarClaude(chave, modelo);
      if (provedor === "claude_code") return testarClaudeCode(modelo);
      if (provedor === "antigravity") return testarAntigravity(modelo);
      if (provedor === "acp") return testarAgenteAcp(chave);
      return testarIa(provedor, chave, { buscar, completo: true, ...(modelo ? { modelo } : {}) });
    },

    async detectar() {
      // Etapa 42: primeiro, onde cada IA de terminal está (o hub escolhe a cópia que vai rodar).
      const clis = op.clis ? await op.clis.procurarTodos().catch(() => undefined) : undefined;
      const [codex, ollama, claudeCode, antigravity] = await Promise.all([
        op.codex?.detectar().catch(() => ({ instalado: false as const })) ?? Promise.resolve({ instalado: false as const }),
        detectarOllama({ buscar, ...(op.comandoOllama ? { comando: op.comandoOllama } : {}) }),
        op.claudeCode?.detectar().catch(() => ({ instalado: false as const })) ?? Promise.resolve({ instalado: false as const }),
        op.antigravity?.detectar().catch(() => undefined) ?? Promise.resolve(undefined),
      ]);
      const deteccao: Deteccao = { codex, ollama, claudeCode, antigravity };
      // D39: o Claude Code instalado e logado pela pessoa conta como conectado (o login é dele).
      if (claudeCode.instalado && op.claudeCode) {
        const conta = await op.claudeCode.conta().catch(() => undefined);
        deteccao.claudeCode.conta = conta;
        if (conta?.logado && op.cofre.chave("claude_code") === undefined) {
          op.cofre.guardar("claude_code", "");
          virarDaEquipe("claude_code", "padrão");
          avisar();
          rodar();
        }
        // Saiu do Claude Code (claude auth logout): deixa de contar como conectado.
        if (conta && !conta.logado && op.cofre.chave("claude_code") !== undefined) {
          op.cofre.apagar("claude_code");
          avisar();
        }
      }
      if (codex.instalado && op.codex) {
        const conta = await op.codex.conta().catch(() => undefined);
        deteccao.codex.conta = conta;
        // Já logado no Codex (pelo terminal, antes): conta como conectado.
        if (conta?.tipo && op.cofre.chave("codex") === undefined) {
          op.cofre.guardar("codex", "");
          virarDaEquipe("codex", "padrão");
          avisar();
        }
      }
      // Etapa 43: o agy com a conta Google conta como conectado (o login é dele), como o Claude Code.
      if (antigravity?.instalado && antigravity.logado !== undefined) {
        if (antigravity.logado && op.cofre.chave("antigravity") === undefined) {
          op.cofre.guardar("antigravity", "");
          virarDaEquipe("antigravity", "padrão");
          avisar();
          rodar();
        }
        if (!antigravity.logado && op.cofre.chave("antigravity") !== undefined) {
          op.cofre.apagar("antigravity");
          avisar();
        }
      }
      if (clis) {
        deteccao.clis = clis.map((c) => ({
          ...c,
          logado: c.cli === "codex" ? (deteccao.codex.conta ? !!deteccao.codex.conta.tipo : undefined) : c.cli === "claude_code" ? deteccao.claudeCode.conta?.logado : antigravity?.logado,
        }));
      }
      return deteccao;
    },

    ollama: baixador,

    async entrarNoCodex() {
      if (!op.codex) throw new ErroMotor("config", "O Codex não está disponível neste hub.");
      const { instalado } = await op.codex.detectar();
      if (!instalado) {
        throw new ErroMotor("config", "O Codex não está instalado.", undefined, {
          texto: "Na página IAs, clique em Instalar no Codex: o hub baixa o instalador oficial. Depois, clique em Entrar.",
          link: PROVEDORES.codex.criarChave,
          rotulo: PROVEDORES.codex.rotuloCriar,
        });
      }
      return op.codex.entrar((ok) => {
        if (!ok) return avisar();
        op.cofre.guardar("codex", "");
        for (const [id, f] of falhas) if (f.provedor === "codex") falhas.delete(id);
        virarDaEquipe("codex", "padrão");
        avisar();
        rodar();
      });
    },

    async modelos(provedor) {
      // Etapa 44: os do Codex, do próprio Codex (model/list). Sem resposta, só o do plano.
      if (provedor === "codex" && op.codex) {
        const plano = { id: "padrão", nome: "Modelo do seu plano", recomendado: true };
        const lista = await op.codex.modelos().catch(() => []);
        return [plano, ...lista.map((m) => ({ id: m.id, nome: m.nome }))];
      }
      // Etapa 43: os modelos do Antigravity vêm do próprio agy (`agy models`).
      if (provedor === "antigravity" && op.antigravity) {
        // Sem resposta (não entrou, ou o agy mudou a lista), só o padrão: a etapa ainda roda.
        const lista = await op.antigravity.modelos().catch(() => []);
        return [{ id: "padrão", nome: "Modelo padrão do Antigravity", recomendado: true }, ...lista.map((m) => ({ id: m.id, nome: m.nome }))];
      }
      return listarModelos(provedor, chaveDe(provedor), buscar);
    },

    tentarDeNovo(tarefaId) {
      for (const [id, f] of falhas) if (f.tarefaId === tarefaId) falhas.delete(id);
      avisar();
      rodar();
    },

    trocarIa(tarefaId, noId, provedor) {
      const r = op.armazem.retrato();
      const vida = r.vidas[tarefaId];
      const etapa = vida ? etapasAtuais(vida, op.catalogo).find((e) => e.no_id === noId) : undefined;
      if (!etapa) throw new ErroMotor("config", "Esta etapa não está mais esperando.");
      if (chaveDe(provedor) === undefined) throw new ErroMotor("chave", `${nomeCurto(provedor)} não está conectada.`);
      const chaveEtapa = chaveDaEtapa(tarefaId, noId);
      const anterior = trocas.get(chaveEtapa);
      const tentadas = anterior?.tentativa === etapa.tentativa ? anterior.tentadas : [];
      const para = motorDaIa(provedor, r.espaco.caderno.motor_padrao);
      trocas.set(chaveEtapa, { tentativa: etapa.tentativa, para, tentadas, motivo: "você escolheu" });
      if (vida?.execucao) permitidas.set(vida.execucao.id, new Set([...(permitidas.get(vida.execucao.id) ?? []), provedor]));
      falhas.delete(chaveEtapa);
      avisarUmaVez(tarefaId, etapa, provedor, `Você permitiu: "${etapa.parte.titulo}" vai com ${nomeCurto(provedor)}.`);
      avisar();
      rodar();
    },

    interromper(tarefaId, noId) {
      const trabalho = trabalhos.get(chaveDaEtapa(tarefaId, noId));
      if (!trabalho || trabalho.controle.signal.aborted) return false;
      trabalho.interrompida = true;
      trabalho.controle.abort();
      return true;
    },

    recado(tarefaId, texto) {
      const limpo = texto.trim();
      if (!limpo) throw new ErroHub("Escreva o recado antes de enviar.");
      if (limpo.length > 20_000) throw new ErroHub("O recado passa de 20.000 caracteres: anexe como arquivo.");
      const vida = op.armazem.retrato().vidas[tarefaId];
      if (!vida?.execucao) throw new ErroHub("Nenhuma execução aberta nesta tarefa: a mensagem vira um pedido novo.");
      const rodando = [...trabalhos.values()].filter((t) => t.tarefaId === tarefaId && !t.controle.signal.aborted);
      // A nota fica na etapa que roda (ou na primeira que espera), para aparecer na linha dela.
      const noId = rodando[0]?.noId ?? etapasAtuais(vida, op.catalogo)[0]?.no_id;
      op.armazem.transacao((atual) => {
        const t = atual.espaco.tarefas.find((x) => x.id === tarefaId);
        const v = atual.vidas[tarefaId];
        if (!t || !v?.execucao) throw new ErroHub("Nenhuma execução aberta nesta tarefa: a mensagem vira um pedido novo.");
        const ctx = { agora: agora(), novoId, catalogo: op.catalogo, tarefa: t, caderno: atual.espaco.caderno };
        return { vidas: { [tarefaId]: registrarRecado(v, ctx, limpo, noId) }, resultado: undefined };
      });
      for (const t of rodando) {
        t.recado = true;
        t.controle.abort();
      }
      avisar();
      return { recomecadas: rodando.length };
    },

    responder(tarefaId, pedidoId, permitir, lembrar) {
      const pedido = [...pedidos.values()].find((p) => p.tarefaId === tarefaId && p.id === pedidoId);
      if (!pedido) return;
      if (permitir && lembrar && pedido.aoLembrar) {
        // D64: o "sempre" de quem pediu (o Google lembra a escolha do lado dele).
        pedido.aoLembrar();
      } else if (permitir && lembrar) {
        // "Sempre nesta pasta": autoriza a pasta do arquivo (ou a própria pasta, ao listar).
        const pasta = pedido.acao === "listar" ? pedido.caminhoCompleto : dirname(pedido.caminhoCompleto);
        try {
          op.permissoes.autorizar(pasta, pedido.acao === "escrever");
        } catch {
          // pasta protegida ou inválida: vale só desta vez
        }
      }
      pedido.resolver(permitir);
    },

    async roteiro(pedido, anexos, receita, sugerido) {
      const r = op.armazem.retrato();
      const motor = motorEfetivo(undefined, r.espaco.caderno);
      const chave = motor ? chaveDe(motor.provedor) : undefined;
      // O Codex, o Claude Code e o Antigravity (laço próprio, Etapa 23) não conversam pelo formato
      // de chat: o roteiro fica o simples, sem IA.
      if (!motor || chave === undefined || capacidadesDaIa(motor.provedor).lacoProprio) {
        throw new ErroMotor("config", "Sem uma IA de chat conectada: o roteiro fica o simples, pelas palavras do pedido.");
      }
      const perfil = motor.por_perfil ? "economico" : undefined;
      const modelo = perfil ? modeloDoPerfil(motor.provedor, perfil, await listarModelos(motor.provedor, chave, buscar).catch(() => []), motor.modelo) : motor.modelo;
      const montado = await montarRoteiro({
        provedor: motor.provedor,
        chave,
        modelo,
        pedido,
        anexos,
        buscar,
        sinal: AbortSignal.timeout(90_000),
        agora: agora(),
        receitas: receita ? undefined : op.catalogo,
        conversar: conversaDe(motor.provedor, chave, AbortSignal.timeout(90_000)),
      });
      return distribuir(montado, { catalogo: op.catalogo, politica: politicaDe(r.espaco.caderno), escolhido: receita, sugerido, pedido });
    },

    async planejar(pedido) {
      const r = op.armazem.retrato();
      const motor = motorEfetivo(undefined, r.espaco.caderno);
      const chave = motor ? chaveDe(motor.provedor) : undefined;
      if (!motor || chave === undefined) {
        throw new ErroMotor("config", "Conecte uma IA para o hub montar o plano.", undefined, {
          texto: "Abra a página IAs e conecte uma (há opções grátis); ou monte as partes você mesmo.",
        });
      }
      const inicio = Date.now();
      if (capacidadesDaIa(motor.provedor).lacoProprio) {
        throw new ErroMotor("config", `O plano precisa de uma IA de chat; ${PROVEDORES[motor.provedor].nome} faz etapas inteiras.`);
      }
      const plano = await planejar({
        provedor: motor.provedor,
        chave,
        modelo: motor.modelo,
        pedido,
        catalogo: op.catalogo,
        buscar,
        sinal: AbortSignal.timeout(120_000),
        conversar: conversaDe(motor.provedor, chave, AbortSignal.timeout(120_000)),
      });
      try {
        op.armazem.registrarUso({
          em: agora().toISOString(),
          tarefa_id: "(plano)",
          provedor: motor.provedor,
          modelo: motor.modelo,
          tokens_entrada: 0,
          tokens_saida: 0,
          ms: Date.now() - inicio,
          ferramentas: 0,
          ok: true,
        });
      } catch {
        // consumo é registro; não impede o plano
      }
      return plano;
    },

    limitesMudaram() {
      for (const [id, f] of falhas) if (f.mensagem.startsWith("Chegou o limite")) falhas.delete(id);
      avisar();
      rodar();
    },

    parar() {
      parado = true;
      for (const t of trabalhos.values()) t.controle.abort();
      comparacoes.fechar();
      conversas.fechar();
      op.codex?.fechar();
    },
  };
}
