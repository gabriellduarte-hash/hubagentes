/**
 * Tipos do HUD. O fluxo de cada tarefa fica no formato do React Flow (nós com posição,
 * ligações com id), porque é o que o canvas edita. Para validar, executar ou exportar,
 * convertemos para os formatos do núcleo (ver conversao.ts).
 */
import type { Agendamento, Autonomia, Caderno, ModoDaTarefa, ModosDosServicos, No, Roteiro, Vida } from "@hubagentes/nucleo";
import type { Edge, Node } from "@xyflow/react";

type SemIdPosicao<T> = T extends unknown ? Omit<T, "id" | "posicao"> : never;

/** Os dados de um bloco, sem id e posição (que ficam no nó do React Flow). */
export type DadosNo = SemIdPosicao<No>;
export type TipoNo = No["tipo"];
export type DadosDe<T extends TipoNo> = Extract<DadosNo, { tipo: T }>;
export type NoCanvasDe<T extends TipoNo> = Node<DadosDe<T>, T>;
export type NoCanvas = { [T in TipoNo]: NoCanvasDe<T> }[TipoNo];
export type LigacaoCanvas = Edge;

/** O que o validador e o montador precisam para olhar uma tarefa. Pode ter campos vazios. */
export interface Rascunho {
  nome: string;
  caderno: Caderno;
  nos: NoCanvas[];
  ligacoes: LigacaoCanvas[];
}

/** Uma tarefa como o HUD edita. */
export interface TarefaHud {
  id: string;
  nome: string;
  descricao: string;
  modelo?: string | undefined;
  agendamento: Agendamento;
  fuso: string;
  ativa: boolean;
  criada_em: string;
  /** D53: os endereços aprovados ao agendar (o envio no horário não pergunta de novo). */
  envio_aprovado?: { para: string[]; em: string } | undefined;
  /** Etapa 15: o projeto da tarefa. */
  projeto?: string | undefined;
  /** Etapa 16: o peso da tarefa no progresso do projeto (sem nada: 1). */
  peso?: number | undefined;
  /** Etapa 29: Automático (sem nada), Assistido ou Manual. */
  modo?: ModoDaTarefa | undefined;
  /** Etapa 30: o modo de cada serviço nesta tarefa (sem nada: segue o padrão geral). */
  servicos?: ModosDosServicos | undefined;
  /** D82: o quanto as IAs desta tarefa fazem sozinhas (sem nada: o da receita, ou assistido). */
  autonomia?: Autonomia | undefined;
  /** Etapa 38: o horário perdido (sem nada: rodar uma vez) e a vez ocupada (sem nada: pular). */
  ao_perder?: "rodar" | "pular" | "perguntar" | undefined;
  se_ocupada?: "esperar" | "pular" | undefined;
  /** Etapa 38: o plano aprovado, o modelo das execuções que começam sozinhas. */
  plano?: Roteiro | undefined;
  nos: NoCanvas[];
  ligacoes: LigacaoCanvas[];
}

/** A vida de uma tarefa (conversa, execuções, coleta): o formato é o do núcleo. */
export type VidaTarefa = Vida;

export type Aba = "conversa" | "fluxo" | "agenda" | "registro";

export type Rota =
  | { pagina: "inicio" }
  | { pagina: "tarefa"; id: string; aba: Aba }
  | { pagina: "caderno" }
  | { pagina: "motores" }
  | { pagina: "ferramentas" }
  | { pagina: "desempenho" }
  | { pagina: "projetos" }
  | { pagina: "operacoes" }
  | { pagina: "conexoes" }
  | { pagina: "agenda" }
  | { pagina: "extensoes" }
  | { pagina: "projeto"; id: string };

/** O que o painel da direita (inspetor) está mostrando. "nada" = fechado. */
export type Selecao =
  | { tipo: "nada" }
  | { tipo: "geral" }
  | { tipo: "no"; id: string };
