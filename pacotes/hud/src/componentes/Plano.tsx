/**
 * D114: o plano que a IA da conversa propõe (o protótipo Plano). Uma etapa: o cartão simples, com a
 * IA e o modelo, "Ajustar" e "Começar". Mais etapas (ou com horário): os cartões numerados, cada
 * um com a sua IA e o seu modelo, ou o canvas; "Mudar o plano" e "Começar"/"Agendar".
 */
import { etapasEmParalelo, iasDoPlano, type PlanoDaSessao, quandoEmPalavras } from "@hubagentes/nucleo";
import { useState } from "react";
import { iaEModelo } from "../ias";
import { useLoja } from "../loja";
import { SeletoresDeIa, useBaseDasIas } from "./Seletor";

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Toda segunda às 08:00", ou o que a pessoa disse quando o hub não entendeu. */
export function quandoDoPlano(plano: Pick<PlanoDaSessao, "agendamento" | "quando">): string | undefined {
  if (plano.agendamento && plano.agendamento.tipo !== "manual") return maiuscula(quandoEmPalavras(plano.agendamento));
  return plano.quando ? maiuscula(plano.quando) : undefined;
}

/** O nível de cada etapa (as do mesmo nível rodam juntas): as colunas do canvas. */
export function colunasDoPlano<T extends { id: string; depois_de: readonly string[] }>(plano: { etapas: readonly T[] }): T[][] {
  const nivel = new Map<string, number>();
  for (const e of plano.etapas) nivel.set(e.id, e.depois_de.length ? Math.max(...e.depois_de.map((d) => nivel.get(d) ?? 0)) + 1 : 0);
  const colunas: T[][] = [];
  for (const e of plano.etapas) (colunas[nivel.get(e.id) ?? 0] ??= []).push(e);
  return colunas.filter(Boolean);
}

export function CartaoDoPlano(props: { plano: PlanoDaSessao; ativo: boolean; /** É o plano que o horário e os gatilhos rodam. */ guardado?: boolean }) {
  const { plano, ativo } = props;
  const loja = useLoja.getState;
  const [vista, setVista] = useState<"cartoes" | "canvas">("cartoes");
  const [ocupado, setOcupado] = useState(false);
  const quando = quandoDoPlano(plano);
  const ias = useBaseDasIas();
  const vai = (etapa: string) => (ias ? iasDoPlano(plano, ias.base, ias.conectadas).get(etapa)?.provedor : undefined);
  const agendavel = !!plano.agendamento && plano.agendamento.tipo !== "manual";

  const fazer = async (acao: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true);
    await acao();
    setOcupado(false);
  };

  if (!ativo) {
    return (
      <div className="plano-fechado coluna linha">
        <span>Plano</span>
        <strong>{plano.titulo}</strong>
        <span>
          · {plano.etapas.length === 1 ? "1 etapa" : `${plano.etapas.length} etapas`}
          {quando ? ` · ${quando}` : ""} · {plano.estado === "trocado" ? "trocado por outro" : props.guardado ? "agendado" : plano.estado === "aprovado" ? "aprovado" : "esperando"}
        </span>
        {props.guardado ? (
          <>
            <span className="mola" />
            <button type="button" className="botao pequeno" disabled={ocupado} onClick={() => void fazer(() => loja().comecar(plano.id))}>
              Rodar agora
            </button>
          </>
        ) : null}
      </div>
    );
  }

  const ajustar = (etapa: string | undefined, ia: Parameters<ReturnType<typeof loja>["ajustar"]>[2], modelo: string) => void loja().ajustar(plano.id, etapa, ia, modelo);

  if (plano.etapas.length === 1 && !quando) {
    const e = plano.etapas[0]!;
    return (
      <section className="cartao-plano coluna cartao-entra" aria-label="O que vou fazer">
        <span className="rotulo">Uma etapa · começa agora</span>
        <h2>{plano.titulo}</h2>
        {plano.resumo || e.descricao ? <p>{plano.resumo || e.descricao}</p> : null}
        <div className="acoes">
          <SeletoresDeIa provedor={e.ia} modelo={e.modelo} aoMudar={(ia, modelo) => ajustar(e.id, ia, modelo)} rotulo="do pedido" vai={vai(e.id)} />
          <span className="mola" />
          <button type="button" className="botao" onClick={() => loja().pedirFoco()}>
            Ajustar
          </button>
          <button type="button" className="botao-p" disabled={ocupado} onClick={() => void fazer(() => loja().comecar(plano.id))}>
            Começar
          </button>
        </div>
      </section>
    );
  }

  const juntas = etapasEmParalelo(plano);
  const todasAuto = plano.etapas.every((e) => e.ia === "auto");
  return (
    <section className="plano-longo coluna" aria-label={`Plano: ${plano.titulo}`}>
      <div className="plano-longo-cab">
        <strong>
          {quando ?? "Começa agora"} · {plano.etapas.length} etapas
        </strong>
        <span>{todasAuto ? "No Automático, o cartão mostra a IA que vai rodar. Mude onde quiser." : "Mude a IA ou o modelo onde quiser."}</span>
        <span className="mola" />
        <div className="alternador pequeno" role="group" aria-label="Como ver o plano">
          <button type="button" aria-pressed={vista === "cartoes"} onClick={() => setVista("cartoes")}>
            Cartões
          </button>
          <button type="button" aria-pressed={vista === "canvas"} onClick={() => setVista("canvas")}>
            Canvas
          </button>
        </div>
      </div>
      {plano.resumo ? <p className="plano-resumo">{plano.resumo}</p> : null}

      {vista === "cartoes" ? (
        <ol className="etapas-cartoes">
          {plano.etapas.map((e, i) => (
            <li key={e.id} className="etapa-cartao cartao-entra" style={{ animationDelay: `${(i * 0.06).toFixed(2)}s` }}>
              <span className="etapa-num">{i + 1}</span>
              <div className="etapa-textos">
                <strong>{e.titulo}</strong>
                {e.descricao ? <span>{e.descricao}</span> : null}
                {juntas.has(e.id) ? <span className="junto">roda ao mesmo tempo que outra etapa</span> : null}
              </div>
              <SeletoresDeIa provedor={e.ia} modelo={e.modelo} aoMudar={(ia, modelo) => ajustar(e.id, ia, modelo)} rotulo={`da etapa ${i + 1}`} vai={vai(e.id)} />
            </li>
          ))}
        </ol>
      ) : (
        <div className="canvas">
          <div className="canvas-fila">
            {colunasDoPlano(plano).map((coluna, c, todas) => (
              <div key={coluna[0]!.id} style={{ display: "flex", alignItems: "center" }}>
                <div className="canvas-coluna">
                  {coluna.map((e) => (
                    <div key={e.id} className="canvas-cartao cartao-entra">
                      <span className="n">Etapa {plano.etapas.indexOf(e) + 1}</span>
                      <strong>{e.titulo}</strong>
                      <span className="chip-mono">{iaEModelo(e.ia, e.modelo, vai(e.id))}</span>
                    </div>
                  ))}
                </div>
                {c < todas.length - 1 ? <span className="ligacao" aria-hidden="true" /> : null}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="plano-botoes">
        {quando && !agendavel ? <span className="dica">Não entendi o horário. Diga de novo, como "toda segunda às 8h".</span> : null}
        <button type="button" className="botao" onClick={() => loja().pedirFoco()}>
          Mudar o plano
        </button>
        {agendavel ? (
          <button type="button" className="botao-p" disabled={ocupado} onClick={() => void fazer(() => loja().agendar(plano.id))}>
            Agendar
          </button>
        ) : (
          <button type="button" className="botao-p" disabled={ocupado} onClick={() => void fazer(() => loja().comecar(plano.id))}>
            Começar
          </button>
        )}
      </div>
    </section>
  );
}
