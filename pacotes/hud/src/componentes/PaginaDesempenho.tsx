/**
 * Desempenho (D40): como a equipe está indo, nos últimos 7 ou 30 dias, e o que ajustar.
 *
 * - Sugestões: as regras simples do núcleo (IA que falha muito, Ollama lento, retrabalho, avisos
 *   do hub, revisões do Hex). Cada uma diz o número que a disparou e onde resolver.
 * - Números: execuções, chamadas de IA, quantas deram certo, tempo médio e tokens.
 * - Por agente e por IA: as mesmas contas, separadas.
 * - Comparar as IAs (Etapa 25): a mesma tarefa do Patch em cada IA conectada, com o relatório.
 *
 * Os números vêm do hub (o consumo de cada chamada e a conversa das tarefas). Sem o hub, não há
 * o que mostrar: o painel avisa.
 */
import { type Desempenho, nomeCurto, PROVEDORES, politicaDe, type Provedor, type Sugestao, sugestoesDeDesempenho } from "@hubagentes/nucleo";
import { ArrowRight, Lightbulb, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { cargos } from "../dados/catalogo";
import { CompararIas } from "./CompararIas";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { Personagem } from "./Personagem";
import { corDoCargo, cx } from "./util";

const numero = (n: number) => n.toLocaleString("pt-BR");
const porcento = (parte: number, todo: number) => `${Math.round((100 * parte) / Math.max(1, todo))}%`;
const tempo = (ms: number) => (!ms ? "—" : ms >= 60_000 ? `${(ms / 60_000).toFixed(1).replace(".", ",")} min` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0).replace(".", ",")} s`);
const nomeDaIa = (p: string) => (p in PROVEDORES ? nomeCurto(p as Provedor) : p);

const ONDE: Record<NonNullable<Sugestao["onde"]>, { rotulo: string; pagina: "motores" | "equipe" | "ferramentas" | "caderno" }> = {
  motores: { rotulo: "Abrir IA da equipe", pagina: "motores" },
  equipe: { rotulo: "Abrir Equipe", pagina: "equipe" },
  ferramentas: { rotulo: "Abrir Ferramentas", pagina: "ferramentas" },
  caderno: { rotulo: "Abrir Caderno", pagina: "caderno" },
};

/** Uma taxa de falha com o estado em texto e ícone (nunca só a cor). */
function Falhas({ falhas, total }: { falhas: number; total: number }) {
  const alta = total >= 4 && falhas / Math.max(1, total) >= 0.3;
  if (!falhas) return <span className="desempenho-ok">nenhuma</span>;
  return (
    <span className={cx(alta && "desempenho-alerta")}>
      {alta && <TriangleAlert size={12} aria-hidden="true" />} {numero(falhas)} ({porcento(falhas, total)}){alta ? " · alta" : ""}
    </span>
  );
}

/** Etapa 17: o contexto médio que entrou, contra a janela da IA, e as etapas que precisaram de corte. */
function UsoDoContexto({ ia }: { ia: { contexto_medio?: number; janela?: number; com_corte?: number } }) {
  if (!ia.contexto_medio || !ia.janela) return <span className="desempenho-ok">—</span>;
  const pct = Math.round((100 * ia.contexto_medio) / ia.janela);
  return (
    <span className={cx((ia.com_corte ?? 0) > 0 && "desempenho-alerta")} title={`Em média ${numero(ia.contexto_medio)} de ${numero(ia.janela)} tokens da janela`}>
      {pct < 1 ? "<1" : pct}% da janela
      {(ia.com_corte ?? 0) > 0 ? ` · ${numero(ia.com_corte ?? 0)} com corte` : ""}
    </span>
  );
}

export function PaginaDesempenho() {
  const modo = useMotores((s) => s.modo);
  const trabalhando = useMotores((s) => Object.keys(s.trabalhos).length);
  const agentes = useLoja((s) => s.agentes);
  const caderno = useLoja((s) => s.caderno);
  const [dias, setDias] = useState(7);
  const [dados, setDados] = useState<Desempenho | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = async () => {
    try {
      const r = await fetch(`/api/desempenho?dias=${dias}`);
      if (!r.ok) throw new Error(r.status === 404 ? "Este hub é de uma versão anterior: reinicie o hub." : "O hub não respondeu.");
      setDados((await r.json()) as Desempenho);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  };

  // Recarrega ao trocar o período e quando uma etapa termina.
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarregar nesses momentos é o objetivo
  useEffect(() => {
    if (modo === "hub") void carregar();
  }, [modo, dias, trabalhando]);

  const agente = (id: string) => agentes.find((a) => a.id === id);
  const nomeDoAgente = (id: string) => agente(id)?.nome ?? id;
  const sugestoes = dados ? sugestoesDeDesempenho(dados, { nomes: nomeDoAgente, ias: nomeDaIa, politica: politicaDe(caderno) }) : [];
  const ids = dados ? [...new Set([...dados.por_agente.map((a) => a.agente_id), ...Object.keys(dados.conversa.por_agente)])] : [];

  return (
    <div className="pagina pagina-desempenho">
      <header className="pagina-topo">
        <div>
          <h1>Desempenho</h1>
          <p className="dica">Como a equipe está indo, e o que ajustar. Os números vêm do hub: cada chamada de IA e a conversa das tarefas.</p>
        </div>
        {modo === "hub" && (
          <div className="desempenho-periodo" role="group" aria-label="Período">
            {[7, 30].map((d) => (
              <button key={d} type="button" className={cx("botao botao-p", dias === d && "botao-primario")} aria-pressed={dias === d} onClick={() => setDias(d)}>
                {d} dias
              </button>
            ))}
            <button type="button" className="botao botao-icone botao-fantasma botao-p" onClick={() => void carregar()} aria-label="Atualizar" title="Atualizar">
              <RefreshCw size={14} />
            </button>
          </div>
        )}
      </header>

      {modo !== "hub" ? (
        <p className="dica dica-aviso">Os números ficam no hub. No terminal: npm run hub, e abra o painel no endereço que ele mostrar.</p>
      ) : erro ? (
        <p className="dica dica-aviso">{erro}</p>
      ) : !dados ? (
        <p className="dica">Carregando…</p>
      ) : (
        <>
          <section className="cartao desempenho-sugestoes" aria-label="Sugestões">
            <h2 className="secao-titulo">O que ajustar</h2>
            <ul>
              {sugestoes.map((s) => (
                <li key={s.texto} className={cx("desempenho-sugestao", s.nivel === "atencao" && "atencao")}>
                  {s.nivel === "atencao" ? <TriangleAlert size={15} aria-label="Atenção" /> : <Lightbulb size={15} aria-label="Dica" />}
                  <span>{s.texto}</span>
                  {s.onde && (
                    <button type="button" className="link" onClick={() => useLoja.getState().navegar({ pagina: ONDE[s.onde!].pagina })}>
                      {ONDE[s.onde].rotulo} <ArrowRight size={12} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="desempenho-numeros" aria-label={`Números dos últimos ${dados.dias} dias`}>
            <div className="desempenho-numero">
              <span className="rotulo-mono">Execuções</span>
              <strong>{numero(dados.conversa.execucoes)}</strong>
              <small>começaram no período</small>
            </div>
            <div className="desempenho-numero">
              <span className="rotulo-mono">Chamadas de IA</span>
              <strong>{numero(dados.total.etapas)}</strong>
              <small>{numero(dados.total.ferramentas)} usos de ferramenta</small>
            </div>
            <div className="desempenho-numero">
              <span className="rotulo-mono">Deram certo</span>
              <strong>{dados.total.etapas ? porcento(dados.total.etapas - dados.total.falhas, dados.total.etapas) : "—"}</strong>
              <small>{dados.total.falhas ? `${numero(dados.total.falhas)} com falha` : "nenhuma falha"}</small>
            </div>
            <div className="desempenho-numero">
              <span className="rotulo-mono">Tempo médio</span>
              <strong>{tempo(dados.total.ms_medio)}</strong>
              <small>por chamada</small>
            </div>
            <div className="desempenho-numero">
              <span className="rotulo-mono">Tokens</span>
              <strong>{numero(dados.total.tokens)}</strong>
              <small>entrada e saída</small>
            </div>
          </section>

          <section className="cartao" aria-label="Por agente">
            <h2 className="secao-titulo">Por agente</h2>
            {ids.length ? (
              <div className="tabela-rolavel">
                <table className="desempenho-tabela">
                  <thead>
                    <tr>
                      <th scope="col">Agente</th>
                      <th scope="col">Chamadas</th>
                      <th scope="col">Falhas</th>
                      <th scope="col">Tempo médio</th>
                      <th scope="col">Tokens</th>
                      <th scope="col">Entregas</th>
                      <th scope="col">Refeitas</th>
                      <th scope="col">Com aviso</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ids.map((id) => {
                      const uso = dados.por_agente.find((a) => a.agente_id === id);
                      const conversa = dados.conversa.por_agente[id];
                      const a = agente(id);
                      const cargo = cargos.find((c) => c.id === a?.arquetipo);
                      return (
                        <tr key={id}>
                          <th scope="row">
                            <span className="desempenho-quem">
                              {cargo && (
                                <span className="quem-faz-avatar" style={corDoCargo(cargo.id)}>
                                  <Personagem cargo={cargo.id} tamanho={14} />
                                </span>
                              )}
                              {nomeDoAgente(id)}
                              {cargo && <small>{cargo.nome}</small>}
                            </span>
                          </th>
                          <td>{numero(uso?.etapas ?? 0)}</td>
                          <td>
                            <Falhas falhas={uso?.falhas ?? 0} total={uso?.etapas ?? 0} />
                          </td>
                          <td>{tempo(uso?.ms_medio ?? 0)}</td>
                          <td>{numero(uso?.tokens ?? 0)}</td>
                          <td>{numero(conversa?.entregas ?? 0)}</td>
                          <td>{conversa?.refeitas ? `${numero(conversa.refeitas)} (${porcento(conversa.refeitas, conversa.entregas)})` : "0"}</td>
                          <td>{numero(conversa?.avisos ?? 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="dica">Nenhum agente trabalhou neste período.</p>
            )}
          </section>

          <section className="cartao" aria-label="Por IA">
            <h2 className="secao-titulo">Por IA</h2>
            {dados.por_ia.length ? (
              <div className="tabela-rolavel">
                <table className="desempenho-tabela">
                  <thead>
                    <tr>
                      <th scope="col">IA · modelo</th>
                      <th scope="col">Chamadas</th>
                      <th scope="col">Falhas</th>
                      <th scope="col">Tempo médio</th>
                      <th scope="col">Tokens</th>
                      <th scope="col" title="O pacote de contexto que entrou em cada etapa, em média, e quantas etapas o hub precisou cortar para caber.">
                        Contexto
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.por_ia.map((ia) => (
                      <tr key={`${ia.provedor}-${ia.modelo}`}>
                        <th scope="row">
                          {nomeDaIa(ia.provedor)} <small>{ia.modelo}</small>
                        </th>
                        <td>{numero(ia.etapas)}</td>
                        <td>
                          <Falhas falhas={ia.falhas} total={ia.etapas} />
                        </td>
                        <td>{tempo(ia.ms_medio)}</td>
                        <td>{numero(ia.tokens)}</td>
                        <td>
                          <UsoDoContexto ia={ia} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="dica">Nenhuma chamada de IA neste período.</p>
            )}
            {dados.conversa.revisoes.total > 0 && (
              <p className="dica">
                Revisões do Hex antes de sair: {numero(dados.conversa.revisoes.total)}, {numero(dados.conversa.revisoes.com_ajuste)} pediram ajuste.
              </p>
            )}
          </section>
        </>
      )}
      {modo === "hub" && <CompararIas />}
    </div>
  );
}
