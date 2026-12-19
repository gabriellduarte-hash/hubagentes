/** A barra da esquerda: nova conversa, as conversas (as que rodam, as agendadas) e Conectar. */
import { quandoEmPalavras, type Sessao } from "@hubagentes/nucleo";
import { useLoja } from "../loja";
import type { AoVivo } from "../tipos";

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

export function Lateral() {
  const sessoes = useLoja((s) => s.sessoes);
  const aoVivo = useLoja((s) => s.aoVivo);
  const rota = useLoja((s) => s.rota);
  const versao = useLoja((s) => s.versao);
  const conectadas = useLoja((s) => s.ias.conexoes.length);
  const irPara = useLoja((s) => s.irPara);
  const ordenadas = [...sessoes].sort((a, b) => b.atualizada_em.localeCompare(a.atualizada_em));
  const agendadas = ordenadas.filter((s) => s.agendamento);
  const outras = ordenadas.filter((s) => !s.agendamento);

  const item = (s: Sessao) => {
    const e = estadoNaLista(s, aoVivo[s.id]);
    const atual = rota.tela === "conversa" && rota.id === s.id;
    return (
      <li key={s.id}>
        <button type="button" className="item" aria-current={atual ? "page" : undefined} onClick={() => irPara({ tela: "conversa", id: s.id })}>
          <span className="item-titulo">{s.titulo}</span>
          <span className="item-estado">
            {e.ponto ? <span className={`ponto${e.ponto === "espera" ? " espera" : " agora"}`} /> : null}
            {e.texto}
          </span>
        </button>
      </li>
    );
  };

  return (
    <nav className="lateral" aria-label="Conversas">
      <div className="marca">
        HUD de Criação {versao ? <small>{versao}</small> : null}
      </div>
      <button type="button" className="botao-p" onClick={() => irPara({ tela: "nova" })}>
        Nova conversa
      </button>
      {agendadas.length ? (
        <>
          <div className="grupo-rotulo">Agendadas</div>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{agendadas.map(item)}</ul>
        </>
      ) : null}
      <div className="grupo-rotulo">Conversas</div>
      {outras.length ? <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{outras.map(item)}</ul> : <div className="vazio-lateral">Nenhuma conversa ainda.</div>}
      <div className="lateral-fim">
        <button type="button" className="item" aria-current={rota.tela === "conectar" ? "page" : undefined} onClick={() => irPara({ tela: "conectar" })}>
          <span className="item-titulo">Conectar</span>
          <span className="item-estado">{conectadas ? (conectadas === 1 ? "1 IA conectada" : `${conectadas} IAs conectadas`) : "nenhuma IA ainda"}</span>
        </button>
      </div>
    </nav>
  );
}
