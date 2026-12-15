/**
 * Os gatilhos das tarefas (as operações do hub, Etapa 19; Etapa 38, D96: para a pessoa, o gatilho
 * mora na tarefa). Os dados vêm do hub (`/api/operacoes`): sem o hub, não há gatilhos.
 */
import type { EventoDaOperacao, GatilhoDaOperacao, Operacao, Rodada } from "@hubagentes/nucleo";
import { useCallback, useEffect, useState } from "react";
import { useLoja } from "./loja";

export interface GatilhoNaTela extends Operacao {
  gatilho_texto: string;
  acao_texto: string;
  /** O gatilho dito do ponto de vista da tarefa ("Começa quando…"). */
  texto_na_tarefa: string;
  tarefa_id: string | null;
  eventos: EventoDaOperacao[];
  gasto: { chamadas: number; tokens: number };
}

export interface TarefaQueComecaNaTela {
  tarefa_id: string;
  nome: string;
  ativa: boolean;
  /** O horário em palavras; null: só gatilhos. */
  quando: string | null;
  gatilhos: string[];
  ultimas: Rodada[];
  gasto: { chamadas: number; tokens: number };
  aprovadas: number;
}

export interface DadosDosGatilhos {
  operacoes: GatilhoNaTela[];
  tarefas: TarefaQueComecaNaTela[];
  soltos: string[];
}

export async function pedirAoHub<T>(caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(caminho, {
    method: corpo === undefined ? "GET" : "POST",
    ...(corpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const d = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (!r.ok) throw new Error(d.erro ?? "O hub não respondeu.");
  return d;
}

export const pedirOperacoes = <T>(caminho: string, corpo?: unknown) => pedirAoHub<T>(`/api/operacoes${caminho}`, corpo);

/** Pausar, retomar, remover ou verificar agora um gatilho. */
export const mexerNoGatilho = (id: string, acao: "pausar" | "ativar" | "remover" | "verificar") => pedirOperacoes(`/${encodeURIComponent(id)}/${acao}`, {});

/** Cria o gatilho que começa a tarefa. A pasta (arquivo ou commit) ganha leitura, se ainda não tem. */
export async function criarGatilho(tarefaId: string, gatilho: GatilhoDaOperacao, janelaSegundos = 0): Promise<Operacao> {
  const pasta = gatilho.tipo === "arquivo" ? gatilho.pasta : gatilho.tipo === "commit" ? gatilho.repositorio : undefined;
  if (pasta) await pedirAoHub("/api/permissoes/pastas", { caminho: pasta, se_faltar: true });
  const r = await pedirOperacoes<{ operacao: Operacao }>("", { gatilho, acao: { tipo: "tarefa", tarefa: tarefaId }, janela_segundos: janelaSegundos });
  return r.operacao;
}

/** Lê do hub ao abrir e a cada poucos segundos (só com o hub ligado). */
export function useGatilhos(intervalo = 8_000) {
  const conexao = useLoja((s) => s.conexao);
  const [dados, setDados] = useState<DadosDosGatilhos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const ler = useCallback(async () => {
    try {
      setDados(await pedirOperacoes<DadosDosGatilhos>(""));
      setErro(null);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha));
    }
  }, []);
  useEffect(() => {
    if (conexao === "local") return;
    void ler();
    const relogio = setInterval(() => void ler(), intervalo);
    return () => clearInterval(relogio);
  }, [ler, conexao, intervalo]);
  return { conectado: conexao !== "local", dados, erro, ler };
}
