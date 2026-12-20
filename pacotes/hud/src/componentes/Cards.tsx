/**
 * D118: a outra forma de ver a tarefa, em cards ligados: cada coluna é um passo, e os cards da mesma
 * coluna rodam ao mesmo tempo. Mostra o plano proposto (com os botões dele) ou a última execução.
 * Clicar num card leva ao que a etapa fez, no terminal.
 */
import { type EstadoDaEtapa, type EstadoDaExecucao, iasDoPlano, type PlanoDaSessao } from "@hubagentes/nucleo";
import { useLoja } from "../loja";
import type { AoVivo } from "../tipos";
import { colunasDasEtapas, primeiraFrase } from "../transcricao";
import { AcoesDaFalha, fazendo, Sinal, type Situacao, tempoDaEtapa, useAgora } from "./Execucao";
import { BotoesDoPlano, quandoDoPlano } from "./Plano";
import { NomeDaIa, SeletorDeIa, useBaseDasIas } from "./Seletor";

export function Cards(props: { plano?: PlanoDaSessao | undefined; /** O plano espera a pessoa: mostra os botões dele. */ proposto?: boolean | undefined; execucao?: EstadoDaExecucao | undefined; vivo: AoVivo | null; /** Abre a etapa no terminal. */ aoVer: (etapa: string) => void }) {
  const { execucao: x, vivo } = props;
  const plano = props.plano ?? x?.plano;
  const trabalhos = Object.values(vivo?.trabalhos ?? {}).filter((t) => t.execucao === x?.id);
  const agora = useAgora(trabalhos.length > 0);
  const ias = useBaseDasIas();
  const vao = plano && ias && !x?.fim ? iasDoPlano(plano, ias.base, ias.conectadas) : undefined;
  const loja = useLoja.getState;
  // Uma execução sem o plano (de antes) ainda mostra as etapas, uma depois da outra.
  const etapas = plano?.etapas ?? (x?.etapas ?? []).map((e, i, todas) => ({ id: e.id, titulo: e.titulo, descricao: "", ia: e.provedor ?? ("auto" as const), modelo: e.modelo ?? "", depois_de: i ? [todas[i - 1]!.id] : [] }));
  // O horário de um plano já aprovado está no cabeçalho da conversa.
  const quando = props.proposto && props.plano ? quandoDoPlano(props.plano) : undefined;

  return (
    <div className="cards">
      {quando ? <p className="fraco">{quando}</p> : null}
      <div className="cards-fluxo">
        {colunasDasEtapas(etapas).map((coluna) => (
          <div key={coluna[0]!.id} className="cards-coluna">
            {coluna.map((p) => {
              const n = etapas.findIndex((e) => e.id === p.id) + 1;
              const e: EstadoDaEtapa | undefined = x?.etapas.find((s) => s.id === p.id);
              const trabalho = trabalhos.find((t) => t.etapa === p.id);
              const situacao: Situacao = !e ? "na_fila" : e.estado === "trabalhando" && trabalho?.fase === "permissao" ? "espera" : e.estado;
              const muda = !!plano && !x?.fim && situacao === "na_fila";
              const texto = trabalho
                ? trabalho.fase === "ferramenta" && trabalho.ferramenta
                  ? `${trabalho.ferramenta}${trabalho.alvo ? ` ${trabalho.alvo}` : ""}…`
                  : fazendo(trabalho)
                : e?.estado === "falhou"
                  ? (e.falha ?? p.descricao)
                  : e?.entrega
                    ? primeiraFrase(e.entrega, 120)
                    : p.descricao;
              return (
                <div key={p.id} className={`card ${situacao}`}>
                  <button type="button" className="card-abrir" onClick={() => props.aoVer(p.id)}>
                    <span className="card-topo">
                      {x ? <Sinal situacao={situacao} /> : null}
                      <span>Etapa {n}</span>
                      <span className="mola" />
                      {e && x ? <span>{tempoDaEtapa(e, situacao, x, trabalho, agora)}</span> : null}
                    </span>
                    <strong>{p.titulo}</strong>
                    {texto ? <span className={`card-texto${situacao === "falhou" ? " erro" : ""}`}>{texto}</span> : null}
                  </button>
                  <div className="card-ia">
                    {muda ? (
                      <SeletorDeIa provedor={p.ia} modelo={p.modelo} aoMudar={(ia, modelo) => void loja().ajustar(plano.id, p.id, ia, modelo)} rotulo={`da etapa ${n}`} vai={vao?.get(p.id)?.provedor} />
                    ) : (
                      <NomeDaIa provedor={e?.provedor ?? vao?.get(p.id)?.provedor ?? p.ia} modelo={e?.provedor ? e.modelo : p.modelo} />
                    )}
                  </div>
                  {e?.estado === "falhou" && !x?.fim ? <AcoesDaFalha etapa={e} n={n} /> : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {props.plano && props.proposto ? <BotoesDoPlano plano={props.plano} /> : null}
    </div>
  );
}
