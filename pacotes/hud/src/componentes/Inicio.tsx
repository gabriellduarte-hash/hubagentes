/**
 * D118: a página inicial. O símbolo e a pergunta no meio, à esquerda; embaixo, umas poucas pílulas do
 * que está em andamento (o que espera a pessoa, as últimas conversas, o que vai começar sozinho e os
 * projetos que mudaram). O campo fica na base, como nas conversas.
 */
import { formatarQuando, type LinhaDoResumo, type Projeto, proximosDisparos, type Sessao } from "@hubagentes/nucleo";
import { useState } from "react";
import { useLoja } from "../loja";
import { projetosDe } from "../projetos";
import type { AoVivo } from "../tipos";
import { Entrada } from "./Entrada";
import { Desenho, Simbolo } from "./icones";
import { estadoNaLista } from "./Lateral";

export interface Pilula {
  tipo: "conversa" | "agendado" | "projeto";
  /** A conversa, ou a pasta do projeto. */
  id: string;
  nome: string;
  detalhe: string;
  /** Espera a pessoa, ou está trabalhando. */
  ponto?: "espera" | "rodando" | undefined;
}

const PILULAS = 6;
const SEMANA = 7 * 24 * 60 * 60_000;

/** Poucas pílulas, sem repetir: o que espera a pessoa, as últimas conversas, as próximas tarefas e os projetos com mudança na semana. */
export function pilulasDoInicio(p: { sessoes: readonly Sessao[]; projetos?: readonly Projeto[]; aoVivo: Record<string, AoVivo>; resumo: readonly LinhaDoResumo[]; agora?: Date }): Pilula[] {
  const agora = p.agora ?? new Date();
  const usadas = new Set<string>();
  const pegar = (lista: readonly Pilula[], quantas: number) =>
    lista.filter((x) => !usadas.has(x.id)).slice(0, Math.max(0, quantas)).map((x) => {
      usadas.add(x.id);
      return x;
    });
  const tipo = (s: Sessao) => (s.agendamento ? ("agendado" as const) : ("conversa" as const));
  const situacao = new Map(p.resumo.map((l) => [l.sessao, l.situacao]));
  const ordem = [...p.sessoes].sort((a, b) => b.atualizada_em.localeCompare(a.atualizada_em));

  const esperam = pegar(
    ordem.flatMap((s) => {
      const texto = p.aoVivo[s.id]?.pedidos.length || situacao.get(s.id) === "espera" ? "espera você" : situacao.get(s.id) === "falhou" ? "não terminou" : undefined;
      return texto ? [{ tipo: tipo(s), id: s.id, nome: s.titulo, detalhe: texto, ponto: "espera" as const }] : [];
    }),
    3,
  );
  const tarefas = pegar(
    ordem
      .flatMap((s) => {
        const quando = s.ativa && s.agendamento ? proximosDisparos(s.agendamento, agora, 1, s.fuso)[0] : undefined;
        return quando ? [{ s, quando }] : [];
      })
      .sort((a, b) => a.quando.getTime() - b.quando.getTime())
      .map(({ s, quando }) => ({ tipo: "agendado" as const, id: s.id, nome: s.titulo, detalhe: formatarQuando(quando, agora) })),
    2,
  );
  // Um projeto com uma conversa só é a própria conversa.
  const projetos = pegar(
    projetosDe(p.sessoes, p.projetos)
      .filter((x) => x.conversas.length > 1 && agora.getTime() - Date.parse(x.conversas[0]!.atualizada_em) < SEMANA)
      .map((x) => ({ tipo: "projeto" as const, id: x.pasta, nome: x.nome, detalhe: `${x.conversas.length} conversas` })),
    1,
  );
  const conversas = pegar(
    ordem.filter((s) => !s.agendamento).map((s) => {
      const e = estadoNaLista(s, p.aoVivo[s.id]);
      return { tipo: "conversa" as const, id: s.id, nome: s.titulo, detalhe: e.texto, ...(e.ponto ? { ponto: e.ponto } : {}) };
    }),
    PILULAS - esperam.length - tarefas.length - projetos.length,
  );
  return [...esperam, ...conversas, ...tarefas, ...projetos].slice(0, PILULAS);
}

const EXEMPLOS = [
  { nome: "Resumir um contrato", pedido: "Resuma o contrato anexado e liste os prazos." },
  { nome: "Relatório toda segunda", pedido: "Toda segunda às 8h, leia a planilha de vendas, compare com a semana anterior e monte um PDF." },
  { nome: "Planilha de estoque", pedido: "Crie uma planilha de controle de estoque com dados de exemplo." },
];

const DESENHO = { conversa: "conversa", agendado: "agendado", projeto: "projetos" } as const;

export function Inicio() {
  const semIa = useLoja((s) => s.ias.conexoes.length === 0);
  const sessoes = useLoja((s) => s.sessoes);
  const projetos = useLoja((s) => s.projetos);
  const aoVivo = useLoja((s) => s.aoVivo);
  const resumo = useLoja((s) => s.resumo);
  const irPara = useLoja((s) => s.irPara);
  // D131: o "Experimente" de uma ferramenta chega aqui já escrito (e sai do rascunho).
  const [exemplo, setExemplo] = useState<string | undefined>(() => {
    const { rascunho } = useLoja.getState();
    if (!rascunho.texto) return undefined;
    useLoja.setState({ rascunho: { ...rascunho, texto: undefined } });
    return rascunho.texto;
  });
  const pilulas = pilulasDoInicio({ sessoes, projetos, aoVivo, resumo: resumo?.linhas ?? [] });

  const abrir = (p: Pilula) => irPara(p.tipo === "projeto" ? { tela: "projeto", pasta: p.id } : { tela: "conversa", id: p.id });

  return (
    <>
      <div className="rolo">
        <div className="inicio">
          <Simbolo tam={44} />
          <h1>O que faremos hoje?</h1>
          {semIa ? (
            <p className="faixa-aviso">
              <span>Nenhuma IA conectada ainda.</span>
              <button type="button" className="botao-p" onClick={() => irPara({ tela: "ias" })}>
                Conectar uma IA
              </button>
            </p>
          ) : null}
          {pilulas.length ? (
            <ul className="inicio-pilulas" aria-label="Em andamento">
              {pilulas.map((p) => (
                <li key={p.id}>
                  <button type="button" className="pilula" onClick={() => abrir(p)}>
                    <Desenho nome={DESENHO[p.tipo]} tam={16} />
                    <span className="pilula-nome">{p.nome}</span>
                    <span className={`pilula-detalhe ${p.ponto ?? ""}`}>{p.detalhe}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="inicio-pilulas" aria-label="Exemplos">
              {EXEMPLOS.map((e) => (
                <li key={e.nome}>
                  <button type="button" className="pilula" title={e.pedido} onClick={() => setExemplo(e.pedido)}>
                    <span className="pilula-nome">{e.nome}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="base">
        <div className="base-dentro">
          <Entrada autoFocus inicial={exemplo} />
        </div>
      </div>
    </>
  );
}
