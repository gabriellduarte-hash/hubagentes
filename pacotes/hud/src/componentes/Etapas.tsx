/**
 * D119: a outra forma de ver a tarefa: as etapas em cards, uma embaixo da outra, só com o essencial
 * (o sinal, o que faz agora ou o que entregou, a IA e o tempo). Mostra o plano proposto, com os botões
 * dele, ou a última execução. Clicar num card leva ao que a etapa fez, no terminal.
 */
import { type EstadoDaEtapa, type EstadoDaExecucao, iasDoPlano, type PlanoDaSessao } from "@hubagentes/nucleo";
import { useLoja } from "../loja";
import type { AoVivo } from "../tipos";
import { duracao, juntoCom, primeiraFrase } from "../transcricao";
import { AcoesDaFalha, fazendo, Sinal, type Situacao, tempoDaEtapa, useAgora } from "./Execucao";
import { BotoesDoPlano, quandoDoPlano } from "./Plano";
import { NomeDaIa, SeletorDeIa, useBaseDasIas } from "./Seletor";

export function Etapas(props: { plano?: PlanoDaSessao | undefined; /** O plano espera a pessoa: mostra os botões dele. */ proposto?: boolean | undefined; execucao?: EstadoDaExecucao | undefined; vivo: AoVivo | null; /** Abre a etapa no terminal. */ aoVer: (etapa: string) => void }) {
  const { execucao: x, vivo } = props;
  const plano = props.plano ?? x?.plano;
  const trabalhos = Object.values(vivo?.trabalhos ?? {}).filter((t) => t.execucao === x?.id);
  const agora = useAgora(trabalhos.length > 0);
  const ias = useBaseDasIas();
  const vao = plano && ias && !x?.fim ? iasDoPlano(plano, ias.base, ias.conectadas) : undefined;
  const loja = useLoja.getState;
  // Uma execução sem o plano (de antes) ainda mostra as etapas.
  const etapas = plano?.etapas ?? (x?.etapas ?? []).map((e) => ({ id: e.id, titulo: e.titulo, descricao: "", ia: e.provedor ?? ("auto" as const), modelo: e.modelo ?? "" }));
  const feitas = x?.etapas.filter((e) => e.estado === "feita").length ?? 0;
  const tempo = x?.fim ? duracao(x.fim.ms) : x && trabalhos.length ? duracao(agora - Date.parse(x.inicio)) : undefined;
  // O horário de um plano já aprovado está no cabeçalho da conversa.
  const cab = x ? [`${feitas} de ${etapas.length}`, tempo].filter(Boolean).join(" · ") : props.proposto && props.plano ? quandoDoPlano(props.plano) : undefined;

  return (
    <div className="rolo">
      <div className="conversa passos">
        {cab ? <p className="fraco">{cab}</p> : null}
        <ol aria-label="Etapas">
          {etapas.map((p, i) => {
            const n = i + 1;
            const e: EstadoDaEtapa | undefined = x?.etapas.find((s) => s.id === p.id);
            const trabalho = trabalhos.find((t) => t.etapa === p.id);
            const situacao: Situacao = !e ? "na_fila" : e.estado === "trabalhando" && trabalho?.fase === "permissao" ? "espera" : e.estado;
            const muda = !!plano && !x?.fim && situacao === "na_fila";
            const junto = plano && !x?.fim && situacao !== "feita" ? juntoCom(plano.etapas, p.id) : "";
            const texto = trabalho
              ? trabalho.fase === "ferramenta" && trabalho.ferramenta
                ? `${trabalho.ferramenta}${trabalho.alvo ? ` ${trabalho.alvo}` : ""}…`
                : fazendo(trabalho)
              : e?.estado === "falhou"
                ? (e.falha ?? p.descricao)
                : e?.entrega
                  ? primeiraFrase(e.entrega, 160)
                  : p.descricao;
            return (
              <li key={p.id} className={`passo ${situacao}`}>
                {x ? <Sinal situacao={situacao} /> : <span className="sinal fraco">{n}</span>}
                <div className="passo-corpo">
                  <div className="passo-topo">
                    <button type="button" className="passo-abrir" onClick={() => props.aoVer(p.id)}>
                      <strong>
                        {x ? `Etapa ${n}: ` : ""}
                        {p.titulo}
                      </strong>
                      {junto ? <span className="junto">{junto}</span> : null}
                    </button>
                    {muda ? (
                      <SeletorDeIa provedor={p.ia} modelo={p.modelo} aoMudar={(ia, modelo) => void loja().ajustar(plano.id, p.id, ia, modelo)} rotulo={`da etapa ${n}`} vai={vao?.get(p.id)?.provedor} vaiModelo={vao?.get(p.id)?.modelo} />
                    ) : (
                      <NomeDaIa provedor={e?.provedor ?? vao?.get(p.id)?.provedor ?? p.ia} modelo={e?.provedor ? e.modelo : p.modelo} />
                    )}
                    {e && x ? <span className={`t-tempo${situacao === "falhou" ? " erro" : ""}`}>{tempoDaEtapa(e, situacao, x, trabalho, agora)}</span> : null}
                  </div>
                  {texto ? <p className={`passo-texto${situacao === "falhou" ? " erro" : ""}`}>{texto}</p> : null}
                  {e?.estado === "falhou" && !x?.fim ? <AcoesDaFalha etapa={e} n={n} /> : null}
                </div>
              </li>
            );
          })}
        </ol>
        {props.plano && props.proposto ? <BotoesDoPlano plano={props.plano} /> : null}
      </div>
    </div>
  );
}
