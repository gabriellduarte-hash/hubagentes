/**
 * Etapa 25 (v0.4 §15): comparar as IAs, no Desempenho. A mesma tarefa do Patch (corrigir o erro de
 * um projeto de demonstração) em cada IA conectada que usa as ferramentas do hub, uma depois da
 * outra. O hub roda os testes originais e mede a mudança; o relatório fica nas saídas.
 *
 * O estado de cada IA aparece em texto e ícone (nunca só a cor). Começar pede uma confirmação: as
 * IAs na nuvem recebem o projeto de demonstração e gastam tokens.
 */
import {
  type Comparacao,
  corrigiu,
  type IaNaComparacao,
  iasParaComparar,
  nomeNaComparacao,
  ORDEM_PROVEDORES,
  PROVEDORES,
  type Provedor,
  resultadoDaIa,
  tempoDaComparacao,
  textoDasFerramentas,
  textoDosTestes,
} from "@hubagentes/nucleo";
import { CircleCheck, CircleX, Clock, FileText, LoaderCircle, Play, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useMotores } from "../motores/conexoes";
import { abrirArquivoSalvo } from "../visualizador/Visualizador";
import { cx } from "./util";

const numero = (n: number) => n.toLocaleString("pt-BR");

async function api(caminho: string, corpo?: unknown): Promise<{ comparacao?: Comparacao | null }> {
  const r = await fetch(`/api/ia/${caminho}`, {
    method: corpo === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  });
  const d = (await r.json().catch(() => ({}))) as { comparacao?: Comparacao | null; erro?: string; mensagem?: string };
  if (!r.ok) throw new Error(d.erro ?? d.mensagem ?? (r.status === 404 ? "Este hub é de uma versão anterior: reinicie o hub." : "O hub não respondeu."));
  return d;
}

/** Onde a IA roda e o que gasta, para a pessoa decidir antes de começar. */
const ondeRoda = (p: Provedor) =>
  PROVEDORES[p].plano === "local" ? "no seu computador" : PROVEDORES[p].plano === "assinatura" ? "usa o seu plano" : PROVEDORES[p].plano === "pago" ? "cobra da sua chave" : "gasta da sua cota grátis";

function Estado({ ia }: { ia: IaNaComparacao }) {
  if (ia.estado === "esperando") return <span className="comparar-estado"><Clock size={13} aria-hidden="true" /> esperando</span>;
  if (ia.estado === "rodando") {
    const usos = Object.values(ia.ferramentas).reduce((t, n) => t + n, 0);
    return (
      <span className="comparar-estado">
        <LoaderCircle size={13} className="girando" aria-hidden="true" /> fazendo{usos ? ` · ${usos} ${usos === 1 ? "ferramenta" : "ferramentas"}` : ""}
      </span>
    );
  }
  const ok = corrigiu(ia);
  return (
    <span className={cx("comparar-estado", ok ? "comparar-ok" : "comparar-falha")}>
      {ok ? <CircleCheck size={13} aria-hidden="true" /> : <CircleX size={13} aria-hidden="true" />} {resultadoDaIa(ia)}
    </span>
  );
}

export function CompararIas() {
  const conexoes = useMotores((s) => s.conexoes);
  const disponiveis = iasParaComparar(ORDEM_PROVEDORES.filter((p) => conexoes[p]));
  const [fora, setFora] = useState<Set<Provedor>>(new Set());
  const [comparacao, setComparacao] = useState<Comparacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const escolhidas = disponiveis.filter((p) => !fora.has(p));
  const rodando = comparacao?.estado === "rodando";

  const carregar = async () => {
    try {
      setComparacao((await api("comparacao")).comparacao ?? null);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: carrega ao abrir a página
  useEffect(() => {
    void carregar();
  }, []);

  // Enquanto roda, acompanha (a cada segundo e meio).
  // biome-ignore lint/correctness/useExhaustiveDependencies: o intervalo vive enquanto roda
  useEffect(() => {
    if (!rodando) return;
    const t = setInterval(() => void carregar(), 1500);
    return () => clearInterval(t);
  }, [rodando]);

  const comecar = async () => {
    setConfirmando(false);
    try {
      setComparacao((await api("comparacao", { provedores: escolhidas })).comparacao ?? null);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  };

  const parar = async () => {
    try {
      await api("comparacao/parar", {});
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  };

  const alternar = (p: Provedor) =>
    setFora((atual) => {
      const novo = new Set(atual);
      if (novo.has(p)) novo.delete(p);
      else novo.add(p);
      return novo;
    });

  return (
    <section className="cartao comparar-ias" aria-label="Comparar as IAs">
      <h2 className="secao-titulo">Comparar as IAs</h2>
      <p className="dica">
        A mesma tarefa do Patch em cada IA: achar e corrigir o erro de um projeto de demonstração (uma lojinha com testes falhando), rodar os testes e documentar. Cada IA
        trabalha na própria cópia. O hub roda os testes originais e mede a mudança. Nenhum arquivo seu vai junto.
      </p>

      {!rodando &&
        (disponiveis.length ? (
          <>
            <fieldset className="comparar-escolha">
              <legend className="rotulo-mono">IAs conectadas</legend>
              {disponiveis.map((p) => (
                <label key={p} className="comparar-ia">
                  <input type="checkbox" checked={!fora.has(p)} onChange={() => alternar(p)} />
                  <span>{nomeNaComparacao(p)}</span>
                  <small>{ondeRoda(p)}</small>
                </label>
              ))}
            </fieldset>
            {confirmando ? (
              <div className="comparar-confirmar" role="group" aria-label="Confirmar a comparação">
                <p>
                  A tarefa roda em {escolhidas.length === 1 ? "1 IA" : `${escolhidas.length} IAs`}, uma depois da outra (alguns minutos cada). As IAs na nuvem recebem só o
                  projeto de demonstração e gastam tokens.
                </p>
                <button type="button" className="botao botao-primario" onClick={() => void comecar()}>
                  <Play size={14} /> Começar
                </button>
                <button type="button" className="botao" onClick={() => setConfirmando(false)}>
                  Cancelar
                </button>
              </div>
            ) : (
              <button type="button" className="botao botao-primario" disabled={!escolhidas.length} onClick={() => setConfirmando(true)}>
                <Play size={14} /> Comparar {escolhidas.length === 1 ? "1 IA" : `${escolhidas.length} IAs`}
              </button>
            )}
          </>
        ) : (
          <p className="dica dica-aviso">Conecte ao menos uma IA em IA da equipe para comparar.</p>
        ))}

      {erro && (
        <p className="dica dica-aviso" role="alert">
          {erro}
        </p>
      )}

      {comparacao && (
        <div className="comparar-resultado">
          <p className="dica">
            {rodando ? "Comparando agora" : comparacao.estado === "parada" ? "Comparação parada" : "Última comparação"} ·{" "}
            {new Date(comparacao.criadaEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
            {comparacao.antes ? ` · antes: ${textoDosTestes(comparacao.antes)} testes passavam` : ""}
          </p>
          <div className="tabela-rolavel">
            <table className="desempenho-tabela">
              <thead>
                <tr>
                  <th scope="col">IA · modelo</th>
                  <th scope="col">Resultado</th>
                  <th scope="col">Testes</th>
                  <th scope="col">Tempo</th>
                  <th scope="col">Tokens</th>
                  <th scope="col" title="Quantas vezes usou as ferramentas do hub (o Codex também roda comandos com as ferramentas dele, que o hub não conta).">
                    Ferramentas
                  </th>
                  <th scope="col">Mudança</th>
                  <th scope="col">Documentou</th>
                </tr>
              </thead>
              <tbody>
                {comparacao.ias.map((ia) => (
                  <tr key={ia.provedor}>
                    <th scope="row">
                      {nomeNaComparacao(ia.provedor)} {ia.modelo && <small>{ia.modelo}</small>}
                    </th>
                    <td>
                      <Estado ia={ia} />
                    </td>
                    <td>{ia.estado === "esperando" || ia.estado === "rodando" ? "—" : textoDosTestes(ia.testes)}</td>
                    <td>{tempoDaComparacao(ia.ms)}</td>
                    <td>{ia.tokens ? `${numero(ia.tokens.entrada)} / ${numero(ia.tokens.saida)}` : "—"}</td>
                    <td title={textoDasFerramentas(ia.ferramentas)}>
                      {numero(Object.values(ia.ferramentas).reduce((t, n) => t + n, 0))}
                      {ia.negadas ? ` · ${ia.negadas} negada${ia.negadas === 1 ? "" : "s"}` : ""}
                    </td>
                    <td>
                      {!ia.mudanca
                        ? "—"
                        : ia.mudanca.arquivos.length
                          ? `${ia.mudanca.arquivos.length} arquivo${ia.mudanca.arquivos.length === 1 ? "" : "s"}, +${ia.mudanca.mais} −${ia.mudanca.menos}`
                          : "nenhuma"}
                    </td>
                    <td>{ia.mudanca ? (ia.mudanca.documentou ? "sim" : "não") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {comparacao.ias.some((ia) => ia.mudanca?.mexeuNosTestes) && (
            <p className="dica dica-aviso">
              {comparacao.ias
                .filter((ia) => ia.mudanca?.mexeuNosTestes)
                .map((ia) => nomeNaComparacao(ia.provedor))
                .join(", ")}{" "}
              mudou os testes. O hub mediu com os originais.
            </p>
          )}
          {comparacao.ias
            .filter((ia) => ia.resposta || ia.erro || ia.mudanca?.arquivos.length)
            .map((ia) => (
              <details key={ia.provedor} className="comparar-detalhe">
                <summary>O que {nomeNaComparacao(ia.provedor)} fez</summary>
                {ia.erro && <p className="dica dica-aviso">{ia.erro}</p>}
                {ia.resposta && <p className="comparar-resposta">{ia.resposta}</p>}
                <p className="dica">Ferramentas: {textoDasFerramentas(ia.ferramentas)}.</p>
                {ia.mudanca?.arquivos.some((a) => a.diff) && (
                  <pre className="comparar-diff">
                    {ia.mudanca.arquivos
                      .filter((a) => a.diff)
                      .map((a) => a.diff)
                      .join("\n")}
                  </pre>
                )}
              </details>
            ))}
          <div className="comparar-acoes">
            {rodando ? (
              <button type="button" className="botao" onClick={() => void parar()}>
                <Square size={14} /> Parar a comparação
              </button>
            ) : (
              comparacao.relatorio && (
                <button type="button" className="botao" onClick={() => void abrirArquivoSalvo(comparacao.relatorio!)}>
                  <FileText size={14} /> Abrir o relatório
                </button>
              )
            )}
            {comparacao.pasta && <small className="dica">Os projetos de cada IA e o relatório ficam em {comparacao.pasta}</small>}
          </div>
        </div>
      )}
    </section>
  );
}
