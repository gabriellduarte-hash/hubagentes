/** D117: as páginas do menu que listam conversas: todas, por projeto (a pasta) e as agendadas. */
import { descreverGatilhoDaSessao, formatarQuando, type Gatilho, type LinhaDoResumo, proximosDisparos, quandoEmPalavras, type Sessao } from "@hubagentes/nucleo";
import { type ReactNode, useEffect, useState } from "react";
import { pedir } from "../api";
import { useLoja } from "../loja";
import { estadoNaLista } from "./Lateral";
import { EscolherPasta, nomeDaPasta } from "./Pastas";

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
function LinhaDaConversa(props: { sessao: Sessao; projeto?: boolean }) {
  const s = props.sessao;
  const vivo = useLoja((l) => l.aoVivo[s.id]);
  const e = estadoNaLista(s, vivo);
  return (
    <li>
      <button type="button" className="linha-conversa" onClick={() => useLoja.getState().irPara({ tela: "conversa", id: s.id })}>
        <span className="linha-nome">{s.titulo}</span>
        {props.projeto && s.pasta ? <span className="fraco">{nomeDaPasta(s.pasta)}</span> : null}
        <span className={e.ponto === "espera" ? "ambar" : e.ponto === "rodando" ? "vivo" : "fraco"}>{e.texto}</span>
      </button>
    </li>
  );
}

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** As conversas cujo nome (ou pasta) tem todas as palavras da busca. */
export function buscarConversas(sessoes: readonly Sessao[], busca: string): Sessao[] {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  return sessoes.filter((s) => palavras.every((p) => semAcento(`${s.titulo} ${s.pasta ? nomeDaPasta(s.pasta) : ""}`).includes(p))).sort(porData);
}

export function Conversas() {
  const sessoes = useLoja((s) => s.sessoes);
  const [busca, setBusca] = useState("");
  const achadas = buscarConversas(sessoes, busca);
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

/** Os projetos: cada pasta escolhida numa conversa, com as conversas dela. O mais usado recentemente vem primeiro. */
export function projetosDe(sessoes: readonly Sessao[]): { pasta: string; conversas: Sessao[] }[] {
  const porPasta = new Map<string, Sessao[]>();
  for (const s of [...sessoes].sort(porData)) {
    if (!s.pasta) continue;
    const pasta = s.pasta.replace(/[\\/]+$/, "") || s.pasta;
    porPasta.set(pasta, [...(porPasta.get(pasta) ?? []), s]);
  }
  return [...porPasta].map(([pasta, conversas]) => ({ pasta, conversas }));
}

export function Projetos() {
  const sessoes = useLoja((s) => s.sessoes);
  const [escolher, setEscolher] = useState(false);
  const projetos = projetosDe(sessoes);
  const novaEm = (pasta: string) => {
    useLoja.setState({ rascunho: { ...useLoja.getState().rascunho, pasta } });
    useLoja.getState().irPara({ tela: "nova" });
  };
  return (
    <Pagina
      titulo="Projetos"
      texto="Um projeto é uma pasta do computador com as conversas dela. Escolher uma pasta numa conversa já cria o projeto."
      acao={
        <button type="button" className="botao" onClick={() => setEscolher(true)}>
          Escolher uma pasta
        </button>
      }
    >
      {projetos.map((p) => (
        <section key={p.pasta} className="grupo projeto" aria-label={nomeDaPasta(p.pasta)}>
          <div className="projeto-cab">
            <h2>{nomeDaPasta(p.pasta)}</h2>
            <span className="fraco" title={p.pasta}>
              {p.pasta}
            </span>
            <button type="button" className="botao" onClick={() => novaEm(p.pasta)}>
              Nova conversa aqui
            </button>
          </div>
          <ul className="linhas">
            {p.conversas.map((s) => (
              <LinhaDaConversa key={s.id} sessao={s} />
            ))}
          </ul>
        </section>
      ))}
      {projetos.length ? null : <p className="vazio">Nenhum projeto ainda.</p>}
      {escolher ? (
        <EscolherPasta
          aoFechar={() => setEscolher(false)}
          aoEscolher={(pasta) => {
            setEscolher(false);
            if (pasta) novaEm(pasta);
          }}
        />
      ) : null}
    </Pagina>
  );
}

export function Agendado() {
  const sessoes = useLoja((s) => s.sessoes);
  const rev = useLoja((s) => s.rev);
  const [gatilhos, setGatilhos] = useState<Gatilho[]>([]);
  const [resumo, setResumo] = useState<Map<string, LinhaDoResumo>>(new Map());
  // biome-ignore lint/correctness/useExhaustiveDependencies: busca de novo quando algo muda no hub
  useEffect(() => {
    let vale = true;
    void Promise.all([pedir<{ gatilhos: Gatilho[] }>("/api/gatilhos"), pedir<{ linhas: LinhaDoResumo[] }>("/api/resumo")])
      .then(([g, r]) => {
        if (!vale) return;
        setGatilhos(g.gatilhos);
        setResumo(new Map(r.linhas.map((l) => [l.sessao, l])));
      })
      .catch(() => undefined);
    return () => {
      vale = false;
    };
  }, [rev]);

  const nome = (id: string) => sessoes.find((x) => x.id === id)?.titulo ?? id;
  const tarefas = sessoes.filter((s) => s.agendamento || gatilhos.some((g) => g.sessao === s.id)).sort(porData);
  const precisa = (s: Sessao) => ["espera", "falhou"].includes(resumo.get(s.id)?.situacao ?? "");
  const agora = new Date();

  const linha = (s: Sessao) => {
    const l = resumo.get(s.id);
    const proxima = s.ativa && s.agendamento ? proximosDisparos(s.agendamento, agora, 1, s.fuso)[0] : undefined;
    const quando = [
      ...(s.agendamento ? [quandoEmPalavras(s.agendamento).replace(/^./, (c) => c.toLowerCase())] : []),
      ...gatilhos.filter((g) => g.sessao === s.id && g.ativo).map((g) => descreverGatilhoDaSessao(g.gatilho, nome).replace(/^./, (c) => c.toLowerCase())),
    ].join(", ou ");
    const como = !s.ativa
      ? "pausada"
      : l?.situacao === "espera"
        ? "espera a sua resposta"
        : l?.situacao === "falhou"
          ? `não terminou, ${formatarQuando(new Date(l.em), agora).replace(" às ", ", ")}`
          : l?.situacao === "rodando"
            ? "rodando agora"
            : proxima
              ? `próxima: ${formatarQuando(proxima, agora)}`
              : l
                ? `última: ${formatarQuando(new Date(l.em), agora).replace(" às ", ", ")}`
                : "ainda não rodou";
    const tom = !s.ativa ? "fraco" : l?.situacao === "espera" ? "ambar" : l?.situacao === "falhou" ? "erro" : l?.situacao === "rodando" ? "vivo" : "fraco";
    return (
      <li key={s.id} className="linha-lista">
        <div className="linha-nome">
          {s.titulo}
          <div className="linha-sub">
            {quando || "sem horário"} <span className={tom}>{como}</span>
          </div>
        </div>
        <button type="button" className="botao" aria-label={`Abrir ${s.titulo}`} onClick={() => useLoja.getState().irPara({ tela: "conversa", id: s.id })}>
          {l?.situacao === "espera" ? "Responder" : "Abrir"}
        </button>
        <button type="button" role="switch" className="chave" aria-checked={s.ativa} aria-label={`Ligada: ${s.titulo}`} onClick={() => void useLoja.getState().mudarSessao(s.id, { ativa: !s.ativa })}>
          <span />
        </button>
      </li>
    );
  };

  const comProblema = tarefas.filter(precisa);
  const emDia = tarefas.filter((s) => !precisa(s));
  return (
    <Pagina titulo="Agendado" texto="O que começa sozinho, no horário ou quando algo acontece. Desligar não apaga nada.">
      {comProblema.length ? <Grupo nome="Precisa de você">{comProblema.map(linha)}</Grupo> : null}
      {emDia.length ? <Grupo nome={comProblema.length ? "Em dia" : "Tarefas"}>{emDia.map(linha)}</Grupo> : null}
      {tarefas.length ? null : <p className="vazio">Nada agendado. Numa conversa, peça com o horário, como "toda segunda às 8h, compare as vendas com as da semana passada".</p>}
    </Pagina>
  );
}
