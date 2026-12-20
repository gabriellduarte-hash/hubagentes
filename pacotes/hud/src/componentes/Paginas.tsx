/**
 * As páginas do menu que listam conversas: todas e as agendadas (os projetos ficam em Projetos.tsx). A de
 * agendadas começa pelo que rodou sozinho desde a última visita (D118).
 */
import { descreverGatilhoDaSessao, formatarQuando, type Gatilho, type LinhaDoResumo, type Projeto, proximosDisparos, quandoEmPalavras, type Sessao } from "@hubagentes/nucleo";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { pedir } from "../api";
import { useLoja } from "../loja";
import { nomeDoProjeto } from "../projetos";
import { estadoNaLista } from "./Lateral";

export function Pagina(props: { titulo: string; texto: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <div className="rolo">
      <div className="pagina">
        <div className="pagina-cab">
          <h1>{props.titulo}</h1>
          {props.acao}
        </div>
        <p className="prosa">{props.texto}</p>
        {props.children}
      </div>
    </div>
  );
}

export function Grupo(props: { nome: string; children: ReactNode }) {
  return (
    <section className="grupo" aria-label={props.nome}>
      <h2>{props.nome}</h2>
      <ul className="linhas">{props.children}</ul>
    </section>
  );
}

const porData = (a: Sessao, b: Sessao) => b.atualizada_em.localeCompare(a.atualizada_em);

/** Uma conversa na lista: a linha inteira abre. */
export function LinhaDaConversa(props: { sessao: Sessao; projeto?: boolean }) {
  const s = props.sessao;
  const projetos = useLoja((l) => l.projetos);
  const vivo = useLoja((l) => l.aoVivo[s.id]);
  const e = estadoNaLista(s, vivo);
  return (
    <li>
      <button type="button" className="linha-conversa" onClick={() => useLoja.getState().irPara({ tela: "conversa", id: s.id })}>
        <span className="linha-nome">{s.titulo}</span>
        {props.projeto && s.pasta ? <span className="fraco">{nomeDoProjeto(projetos, s.pasta)}</span> : null}
        <span className={e.ponto === "rodando" ? "vivo" : e.ponto ? "forte" : "fraco"}>{e.texto}</span>
      </button>
    </li>
  );
}

export const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** As conversas cujo nome (ou o do projeto) tem todas as palavras da busca. */
export function buscarConversas(sessoes: readonly Sessao[], busca: string, projetos: readonly Projeto[] = []): Sessao[] {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  return sessoes.filter((s) => palavras.every((p) => semAcento(`${s.titulo} ${s.pasta ? nomeDoProjeto(projetos, s.pasta) : ""}`).includes(p))).sort(porData);
}

export function Conversas() {
  const sessoes = useLoja((s) => s.sessoes);
  const projetos = useLoja((s) => s.projetos);
  const [busca, setBusca] = useState("");
  const achadas = buscarConversas(sessoes, busca, projetos);
  return (
    <Pagina titulo="Conversas" texto="Tudo o que você pediu, do mais novo para o mais antigo.">
      <input className="busca" type="search" aria-label="Buscar conversas" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {achadas.length ? (
        <ul className="linhas">
          {achadas.map((s) => (
            <LinhaDaConversa key={s.id} sessao={s} projeto />
          ))}
        </ul>
      ) : (
        <p className="vazio">{busca ? `Nenhuma conversa com "${busca}".` : "Nenhuma conversa ainda."}</p>
      )}
    </Pagina>
  );
}

/** "1 pronta e 2 precisam de você": quantas de cada, só as que existem. */
export function contaDoResumo(linhas: readonly LinhaDoResumo[]): string[] {
  const n = (...s: LinhaDoResumo["situacao"][]) => linhas.filter((l) => s.includes(l.situacao)).length;
  const [prontas, precisam, rodando, paradas] = [n("feita"), n("espera", "falhou"), n("rodando"), n("parada")];
  return [
    ...(prontas ? [prontas === 1 ? "1 pronta" : `${prontas} prontas`] : []),
    ...(precisam ? [precisam === 1 ? "1 precisa de você" : `${precisam} precisam de você`] : []),
    ...(rodando ? [`${rodando} rodando agora`] : []),
    ...(paradas ? [paradas === 1 ? "1 parada" : `${paradas} paradas`] : []),
  ];
}

const SITUACAO: Record<LinhaDoResumo["situacao"], { texto: string; acao: string; tom: string }> = {
  espera: { texto: "espera a sua resposta", acao: "Responder", tom: "forte" },
  falhou: { texto: "não terminou", acao: "Ver", tom: "erro" },
  rodando: { texto: "rodando agora", acao: "Acompanhar", tom: "vivo" },
  feita: { texto: "pronta", acao: "Abrir", tom: "fraco" },
  parada: { texto: "parada", acao: "Ver", tom: "fraco" },
};

/** O que as tarefas fizeram sozinhas desde a última visita. Sem nada para contar, não aparece. */
function ResumoDoQueRodou() {
  const resumo = useLoja((s) => s.resumo);
  const linhas = resumo?.linhas ?? [];
  if (!resumo || !linhas.length) return null;
  const agora = new Date();
  const contas = contaDoResumo(linhas);
  return (
    <section className="resumo" aria-label="O que rodou sozinho">
      <div className="resumo-cab">
        <h2>
          {linhas.length === 1 ? "1 tarefa rodou" : `${linhas.length} tarefas rodaram`} sem você:{" "}
          {contas.map((c, i) => (
            <Fragment key={c}>
              {i ? (i === contas.length - 1 ? " e " : ", ") : ""}
              {c}
            </Fragment>
          ))}
        </h2>
        <span>{resumo.visto ? `desde ${formatarQuando(new Date(resumo.desde), agora).replace(" às ", ", ")}` : "nos últimos 7 dias"}</span>
        {linhas.some((l) => l.situacao === "feita" || l.situacao === "parada") ? (
          <button type="button" className="texto-botao" onClick={() => useLoja.getState().dispensarResumo()}>
            dispensar
          </button>
        ) : null}
      </div>
      <ul>
        {linhas.map((l) => {
          const s = SITUACAO[l.situacao];
          return (
            <li key={l.sessao} className="linha-lista">
              <div className="linha-nome">
                {l.titulo}
                <div className="linha-sub">
                  <span className={s.tom}>{s.texto}</span>, {formatarQuando(new Date(l.em), agora).replace(" às ", ", ")}
                  {l.vezes > 1 ? `, rodou ${l.vezes} vezes` : ""}
                </div>
              </div>
              <button type="button" className="botao" aria-label={`${s.acao}: ${l.titulo}`} onClick={() => useLoja.getState().irPara({ tela: "conversa", id: l.sessao })}>
                {s.acao}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const minuscula = (t: string) => t.replace(/^./, (c) => c.toLowerCase());

/** "toda segunda às 08:00, ou quando chegar ou mudar um arquivo *.csv em ~/Vendas". Vazio: nada começa sozinho. */
export function quandoComeca(s: Sessao, gatilhos: readonly Gatilho[], nome: (id: string) => string): string {
  return [
    ...(s.agendamento ? [minuscula(quandoEmPalavras(s.agendamento))] : []),
    ...gatilhos.filter((g) => g.sessao === s.id && g.ativo).map((g) => minuscula(descreverGatilhoDaSessao(g.gatilho, nome))),
  ].join(", ou ");
}

/** Os gatilhos do hub, buscados de novo quando algo muda. */
export function useGatilhos(): Gatilho[] {
  const rev = useLoja((s) => s.rev);
  const [gatilhos, setGatilhos] = useState<Gatilho[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: busca de novo quando algo muda no hub
  useEffect(() => {
    let vale = true;
    void pedir<{ gatilhos: Gatilho[] }>("/api/gatilhos")
      .then((g) => vale && setGatilhos(g.gatilhos))
      .catch(() => undefined);
    return () => {
      vale = false;
    };
  }, [rev]);
  return gatilhos;
}

/** As conversas que começam sozinhas, pelo horário ou por um gatilho. */
export const tarefasDe = (sessoes: readonly Sessao[], gatilhos: readonly Gatilho[]) => sessoes.filter((s) => s.agendamento || gatilhos.some((g) => g.sessao === s.id)).sort(porData);

/** Uma tarefa que começa sozinha: quando, a próxima vez, e a chave que liga e desliga. */
export function LinhaDaTarefa(props: { sessao: Sessao; gatilhos: readonly Gatilho[] }) {
  const s = props.sessao;
  const sessoes = useLoja((l) => l.sessoes);
  const vivo = useLoja((l) => l.aoVivo[s.id]);
  const agora = new Date();
  const e = estadoNaLista(s, vivo);
  const proxima = s.ativa && s.agendamento ? proximosDisparos(s.agendamento, agora, 1, s.fuso)[0] : undefined;
  const quando = quandoComeca(s, props.gatilhos, (id) => sessoes.find((x) => x.id === id)?.titulo ?? id);
  // D122: o gatilho que não começou (por exemplo, a tarefa que se disparava sozinha) fica à vista.
  const problema = s.ativa ? props.gatilhos.find((g) => g.sessao === s.id && g.ativo && g.ultimo?.erro)?.ultimo?.texto : undefined;
  return (
    <li className="linha-lista">
      <div className="linha-nome">
        {s.titulo}
        <div className="linha-sub">
          {quando || "sem horário"}{" "}
          {e.ponto ? (
            <span className={e.ponto === "rodando" ? "vivo" : "forte"}>{e.texto}</span>
          ) : problema ? (
            <span className="erro">{problema}</span>
          ) : (
            <span className="fraco">{s.ativa ? (proxima ? `próxima: ${formatarQuando(proxima, agora)}` : "") : "pausada"}</span>
          )}
        </div>
      </div>
      <button type="button" className="botao" aria-label={`Abrir ${s.titulo}`} onClick={() => useLoja.getState().irPara({ tela: "conversa", id: s.id })}>
        Abrir
      </button>
      <button type="button" role="switch" className="chave" aria-checked={s.ativa} aria-label={`Ligada: ${s.titulo}`} onClick={() => void useLoja.getState().mudarSessao(s.id, { ativa: !s.ativa })}>
        <span />
      </button>
    </li>
  );
}

export function Agendado() {
  const sessoes = useLoja((s) => s.sessoes);
  const gatilhos = useGatilhos();
  const tarefas = tarefasDe(sessoes, gatilhos);
  return (
    <Pagina titulo="Agendado" texto="O que começa sozinho, no horário ou quando algo acontece. Desligar não apaga nada.">
      <ResumoDoQueRodou />
      {tarefas.length ? (
        <Grupo nome="Tarefas">
          {tarefas.map((s) => (
            <LinhaDaTarefa key={s.id} sessao={s} gatilhos={gatilhos} />
          ))}
        </Grupo>
      ) : (
        <p className="vazio">Nada agendado. Numa conversa, peça com o horário, como "toda segunda às 8h, compare as vendas com as da semana passada".</p>
      )}
    </Pagina>
  );
}
