/**
 * O menu da esquerda (D117). Recolhido, só os ícones; com o mouse em cima (ou o teclado dentro), os
 * nomes e as conversas recentes. "fixar" deixa aberto.
 */
import { type LinhaDoResumo, NOME_DO_APP, quandoEmPalavras, type Sessao } from "@hubagentes/nucleo";
import { type FocusEvent, useEffect, useRef, useState } from "react";
import { type Rota, useLoja } from "../loja";
import type { AoVivo } from "../tipos";
import { Desenho, type NomeDoDesenho, Simbolo } from "./icones";

/** A segunda linha de uma conversa na lista: o que está acontecendo nela. */
export function estadoNaLista(s: Sessao, vivo: AoVivo | undefined): { texto: string; ponto?: "rodando" | "espera" } {
  if (vivo?.pedidos.length) return { texto: "esperando você", ponto: "espera" };
  const n = Object.keys(vivo?.trabalhos ?? {}).length;
  if (n) return { texto: n > 1 ? `${n} etapas trabalhando` : "trabalhando", ponto: "rodando" };
  if (vivo?.resposta) return { texto: "respondendo", ponto: "rodando" };
  if (s.agendamento) return { texto: `${s.ativa ? "" : "pausada · "}${quandoEmPalavras(s.agendamento).replace(/^./, (c) => c.toLowerCase())}` };
  const d = new Date(s.atualizada_em);
  const hoje = new Date();
  return { texto: d.toDateString() === hoje.toDateString() ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) };
}

/** O ponto de um item do menu: alguma conversa espera a pessoa, ou alguma trabalha. */
function pontoDe(sessoes: readonly Sessao[], aoVivo: Record<string, AoVivo>): "espera" | "rodando" | undefined {
  const pontos = sessoes.map((s) => estadoNaLista(s, aoVivo[s.id]).ponto);
  return pontos.includes("espera") ? "espera" : pontos.includes("rodando") ? "rodando" : undefined;
}

const RECENTES = 12;
const SEM_LINHAS: LinhaDoResumo[] = [];

export function Lateral() {
  const sessoes = useLoja((s) => s.sessoes);
  const aoVivo = useLoja((s) => s.aoVivo);
  const rota = useLoja((s) => s.rota);
  const versao = useLoja((s) => s.versao);
  const conectadas = useLoja((s) => s.ias.conexoes.length);
  const novas = useLoja((s) => s.resumo?.linhas ?? SEM_LINHAS);
  const tema = useLoja((s) => s.tema);
  const fixo = useLoja((s) => s.fixo);
  const loja = useLoja.getState;
  const [emCima, setEmCima] = useState(false);
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(espera.current), []);

  const abrirEm = (ms: number, aberto: boolean) => {
    clearTimeout(espera.current);
    espera.current = setTimeout(() => setEmCima(aberto), ms);
  };
  const aberto = fixo || emCima;
  const ir = (r: Rota) => {
    loja().irPara(r);
    if (!fixo) abrirEm(0, false);
  };
  const item = (tela: Exclude<Rota["tela"], "conversa" | "projeto" | "ferramenta">, nome: string, extra: { conta?: string | undefined; ponto?: "espera" | "rodando" | undefined } = {}) => (
    <button type="button" className="nav" aria-current={rota.tela === tela || (rota.tela === "projeto" && tela === "projetos") || (rota.tela === "ferramenta" && tela === "ferramentas") ? "page" : undefined} aria-label={extra.ponto === "espera" ? `${nome}: esperando você` : nome} onClick={() => ir({ tela })}>
      <span className="nav-icone">
        <Desenho nome={tela as NomeDoDesenho} />
        {extra.ponto ? <span className={`ponto ${extra.ponto}`} /> : null}
      </span>
      <span className="nav-nome">{nome}</span>
      {extra.conta ? <span className="nav-nota">{extra.conta}</span> : null}
    </button>
  );
  const recentes = [...sessoes].sort((a, b) => b.atualizada_em.localeCompare(a.atualizada_em)).slice(0, RECENTES);

  return (
    <nav
      className={`lateral${aberto ? " aberta" : ""}`}
      aria-label="Menu"
      onMouseEnter={() => abrirEm(110, true)}
      onMouseLeave={() => abrirEm(220, false)}
      onFocus={(e: FocusEvent) => (e.target as HTMLElement).matches(":focus-visible") && abrirEm(0, true)}
      onBlur={(e: FocusEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && abrirEm(120, false)}
    >
      <div className="marca">
        <button type="button" className="nav" aria-label={`${NOME_DO_APP}: início`} onClick={() => ir({ tela: "nova" })}>
          <span className="nav-icone">
            <Simbolo />
          </span>
          <span className="nav-nome">{NOME_DO_APP}</span>
        </button>
        {aberto ? (
          <button type="button" className="texto-botao" aria-pressed={fixo} onClick={() => loja().fixarMenu()}>
            {fixo ? "soltar" : "fixar"}
          </button>
        ) : null}
      </div>
      {item("nova", "Nova conversa")}
      {item("conversas", "Conversas", { ponto: pontoDe(sessoes.filter((s) => !s.agendamento), aoVivo) })}
      {item("projetos", "Projetos")}
      {item("agendado", "Agendado", {
        ponto: novas.some((l) => l.situacao === "espera" || l.situacao === "falhou") ? "espera" : pontoDe(sessoes.filter((s) => s.agendamento), aoVivo),
        conta: novas.length ? (novas.length === 1 ? "1 nova" : `${novas.length} novas`) : undefined,
      })}

      <div className="recentes">
        {aberto && recentes.length ? (
          <>
            <div className="recentes-rotulo">Recentes</div>
            <ul>
              {recentes.map((s) => {
                const e = estadoNaLista(s, aoVivo[s.id]);
                return (
                  <li key={s.id}>
                    <button type="button" className="recente" aria-current={rota.tela === "conversa" && rota.id === s.id ? "page" : undefined} onClick={() => ir({ tela: "conversa", id: s.id })}>
                      <span className="recente-titulo">{s.titulo}</span>
                      <span className={`recente-estado ${e.ponto ?? ""}`}>{e.texto}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
      </div>

      {item("ias", "IAs", { conta: conectadas ? String(conectadas) : "nenhuma" })}
      {item("ferramentas", "Ferramentas")}
      {item("skills", "Skills")}
      <button type="button" className="nav" aria-label={tema === "escuro" ? "Usar o tema claro" : "Usar o tema escuro"} onClick={() => loja().mudarTema()}>
        <span className="nav-icone">
          <Desenho nome="tema" />
        </span>
        <span className="nav-nome">{tema === "escuro" ? "Tema claro" : "Tema escuro"}</span>
        <span className="nav-nota">{versao}</span>
      </button>
    </nav>
  );
}
