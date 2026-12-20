/**
 * D117: a entrada. O campo do pedido e, embaixo, o que as tarefas fizeram sozinhas enquanto a pessoa
 * esteve fora. Sem nada para contar, o resumo não aparece.
 */
import { formatarQuando, type LinhaDoResumo, proximosDisparos, type Sessao } from "@hubagentes/nucleo";
import { Fragment, useState } from "react";
import { useLoja } from "../loja";
import { Entrada } from "./Entrada";

/** "1 pronta e 2 precisam de você": quantas de cada, só as que existem. */
export function contaDoResumo(linhas: readonly LinhaDoResumo[]): { texto: string; tom: "vivo" | "ambar" | "" }[] {
  const n = (...s: LinhaDoResumo["situacao"][]) => linhas.filter((l) => s.includes(l.situacao)).length;
  const [prontas, precisam, rodando, paradas] = [n("feita"), n("espera", "falhou"), n("rodando"), n("parada")];
  return [
    ...(prontas ? [{ texto: prontas === 1 ? "1 pronta" : `${prontas} prontas`, tom: "vivo" as const }] : []),
    ...(precisam ? [{ texto: precisam === 1 ? "1 precisa de você" : `${precisam} precisam de você`, tom: "ambar" as const }] : []),
    ...(rodando ? [{ texto: `${rodando} rodando agora`, tom: "" as const }] : []),
    ...(paradas ? [{ texto: paradas === 1 ? "1 parada" : `${paradas} paradas`, tom: "" as const }] : []),
  ];
}

/** A próxima tarefa que vai começar sozinha. */
export function proximaTarefa(sessoes: readonly Sessao[], agora = new Date()): { sessao: Sessao; quando: Date } | undefined {
  return sessoes
    .flatMap((sessao) => {
      const quando = sessao.ativa && sessao.agendamento ? proximosDisparos(sessao.agendamento, agora, 1, sessao.fuso)[0] : undefined;
      return quando ? [{ sessao, quando }] : [];
    })
    .sort((a, b) => a.quando.getTime() - b.quando.getTime())[0];
}

const SITUACAO: Record<LinhaDoResumo["situacao"], { texto: string; acao: string; tom: string }> = {
  espera: { texto: "espera a sua resposta", acao: "Responder", tom: "ambar" },
  falhou: { texto: "não terminou", acao: "Ver", tom: "erro" },
  rodando: { texto: "rodando agora", acao: "Acompanhar", tom: "vivo" },
  feita: { texto: "", acao: "Abrir", tom: "" },
  parada: { texto: "parada", acao: "Ver", tom: "" },
};

const EXEMPLOS = ["Resuma o contrato anexado e liste os prazos.", "Toda segunda às 8h, leia a planilha de vendas, compare com a semana anterior e monte um PDF.", "Crie uma planilha de controle de estoque com dados de exemplo."];

export function Inicio() {
  const semIa = useLoja((s) => s.ias.conexoes.length === 0);
  const sessoes = useLoja((s) => s.sessoes);
  const resumo = useLoja((s) => s.resumo);
  const irPara = useLoja((s) => s.irPara);
  const [exemplo, setExemplo] = useState<string | undefined>();
  const linhas = resumo?.linhas ?? [];
  const proxima = proximaTarefa(sessoes);
  const agora = new Date();

  return (
    <div className="rolo">
      <div className="inicio">
        <h1>O que faremos hoje?</h1>
        {semIa ? (
          <p className="faixa-aviso">
            <span>Nenhuma IA conectada ainda.</span>
            <button type="button" className="botao-p" onClick={() => irPara({ tela: "ias" })}>
              Conectar uma IA
            </button>
          </p>
        ) : null}
        <Entrada variante="cartao" autoFocus inicial={exemplo} />

        {!sessoes.length ? (
          <ul className="exemplos" aria-label="Exemplos">
            {EXEMPLOS.map((t) => (
              <li key={t}>
                <button type="button" onClick={() => setExemplo(t)}>
                  {t}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {resumo && linhas.length ? (
          <section className="resumo" aria-label="Resumo do que rodou">
            <div className="resumo-cab">
              <h2>Resumo</h2>
              <span>{resumo.visto ? `desde ${formatarQuando(new Date(resumo.desde), agora).replace(" às ", ", ")}` : "dos últimos 7 dias"}</span>
              {linhas.some((l) => l.situacao === "feita" || l.situacao === "parada") ? (
                <button type="button" className="texto-botao" onClick={() => useLoja.getState().dispensarResumo()}>
                  dispensar
                </button>
              ) : null}
            </div>
            <p className="prosa">
              {linhas.length === 1 ? "1 tarefa rodou" : `${linhas.length} tarefas rodaram`} sem você:{" "}
              {contaDoResumo(linhas).map((c, i, todas) => (
                <Fragment key={c.texto}>
                  {i ? (i === todas.length - 1 ? " e " : ", ") : ""}
                  <span className={`marca-texto ${c.tom}`}>{c.texto}</span>
                </Fragment>
              ))}
            </p>
            <ul className="linhas">
              {linhas.map((l) => {
                const s = SITUACAO[l.situacao];
                const quando = formatarQuando(new Date(l.em), agora).replace(" às ", ", ");
                return (
                  <li key={l.sessao} className="linha-lista">
                    <span className="linha-nome">
                      {l.titulo}
                      {l.vezes > 1 ? <span className="fraco"> rodou {l.vezes} vezes</span> : null}
                    </span>
                    <span className={s.tom || "fraco"}>{s.texto ? `${s.texto}${l.situacao === "falhou" ? `, ${quando}` : ""}` : quando}</span>
                    <button type="button" className="botao" aria-label={`${s.acao}: ${l.titulo}`} onClick={() => irPara({ tela: "conversa", id: l.sessao })}>
                      {s.acao}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {proxima ? (
          <p className="proxima">
            <span>
              Próxima: {proxima.sessao.titulo}, {formatarQuando(proxima.quando, agora)}
            </span>
            <button type="button" className="texto-botao" onClick={() => irPara({ tela: "agendado" })}>
              ver agendado
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
