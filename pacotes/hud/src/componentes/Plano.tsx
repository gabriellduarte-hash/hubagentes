/**
 * O plano que a IA da conversa propõe, numa lista de etapas: o que cada uma faz e a IA que vai fazer
 * (a pessoa troca ali mesmo). Depois do "Começar", o terminal da execução entra no lugar. A vista
 * Etapas (Etapas.tsx) mostra o mesmo plano e usa os mesmos botões.
 */
import { descreverGatilhoDaSessao, type EntregaDoPlano, iasDoPlano, type PlanoDaSessao, quandoEmPalavras } from "@hubagentes/nucleo";
import { useEffect, useState } from "react";
import { pedir } from "../api";
import { useLoja } from "../loja";
import { juntoCom } from "../transcricao";
import { SeletorDeIa, useBaseDasIas } from "./Seletor";

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Toda segunda às 08:00", o gatilho (D120), ou o que a pessoa disse quando o hub não entendeu. */
export function quandoDoPlano(plano: Pick<PlanoDaSessao, "agendamento" | "quando" | "gatilho">): string | undefined {
  if (plano.agendamento && plano.agendamento.tipo !== "manual") return maiuscula(quandoEmPalavras(plano.agendamento));
  if (plano.gatilho) return maiuscula(descreverGatilhoDaSessao(plano.gatilho));
  return plano.quando ? maiuscula(plano.quando) : undefined;
}

const etapas = (n: number) => (n === 1 ? "1 etapa" : `${n} etapas`);

export function ListaDoPlano(props: { plano: PlanoDaSessao }) {
  const { plano } = props;
  const loja = useLoja.getState;
  const quando = quandoDoPlano(plano);
  const ias = useBaseDasIas();
  const vao = ias ? iasDoPlano(plano, ias.base, ias.conectadas) : undefined;

  return (
    <section className="lista sobe" aria-label={`Plano: ${plano.titulo}`}>
      <div className="lista-cab">
        <h2>{plano.titulo}</h2>
        <span>{quando ?? etapas(plano.etapas.length)}</span>
      </div>
      <ol>
        {plano.etapas.map((e, i) => {
          const junto = juntoCom(plano.etapas, e.id);
          return (
            <li key={e.id} className="etapa">
              <span className="sinal fraco">{i + 1}</span>
              <div className="etapa-topo">
                <div className="etapa-titulo">
                  {e.titulo} {junto ? <span className="junto">{junto}</span> : null}
                  {e.descricao ? <div className="prosa">{e.descricao}</div> : null}
                </div>
                <SeletorDeIa provedor={e.ia} modelo={e.modelo} aoMudar={(ia, modelo) => void loja().ajustar(plano.id, e.id, ia, modelo)} rotulo={`da etapa ${i + 1}`} vai={vao?.get(e.id)?.provedor} vaiModelo={vao?.get(e.id)?.modelo} />
              </div>
            </li>
          );
        })}
      </ol>
      <BotoesDoPlano plano={plano} />
    </section>
  );
}

/** "Mudar o plano" e "Começar" (ou "Agendar", quando o pedido tem horário ou gatilho). */
export function BotoesDoPlano(props: { plano: PlanoDaSessao }) {
  const { plano } = props;
  const loja = useLoja.getState;
  const [ocupado, setOcupado] = useState(false);
  const agendavel = !!plano.gatilho || (!!plano.agendamento && plano.agendamento.tipo !== "manual");
  const fazer = async (acao: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true);
    await acao();
    setOcupado(false);
  };
  return (
    <div className="lista-pe">
      <LinhaDaEntrega plano={plano} />
      {quandoDoPlano(plano) && !agendavel ? <span className="fraco">Não entendi o horário. Diga de novo, como "toda segunda às 8h".</span> : null}
      <span className="mola" />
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
  );
}

type Canal = EntregaDoPlano["canal"];
const CANAIS: { canal: Canal; nome: string; dica: string }[] = [
  { canal: "email", nome: "e-mail", dica: "nome@empresa.com" },
  { canal: "slack", nome: "Slack", dica: "#canal" },
  { canal: "notion", nome: "Notion", dica: "o nome ou o link da página" },
];

/**
 * D125: "Entregar em": só a pasta (o padrão), um e-mail, um canal do Slack ou uma página do Notion.
 * A escolha vira a última etapa do plano. Os canais sem conexão aparecem, mas pedem Ferramentas.
 */
function LinhaDaEntrega(props: { plano: PlanoDaSessao }) {
  const atual = props.plano.etapas.find((e) => e.entrega)?.entrega;
  const [canal, setCanal] = useState<Canal | "">(atual?.canal ?? "");
  const [para, setPara] = useState(atual?.para ?? "");
  const [prontos, setProntos] = useState<Record<Canal, boolean> | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    void pedir<Record<Canal, boolean>>("/api/entregas")
      .then(setProntos)
      .catch(() => setProntos(null));
  }, []);
  // A IA mandou o plano de novo com outra entrega: a linha acompanha.
  useEffect(() => {
    setCanal(atual?.canal ?? "");
    setPara(atual?.para ?? "");
  }, [atual?.canal, atual?.para]);
  const usar = async (entrega: { canal: Canal; para: string } | null) => {
    setOcupado(true);
    await useLoja.getState().entregar(props.plano.id, entrega);
    setOcupado(false);
  };
  const escolhido = CANAIS.find((c) => c.canal === canal);
  const mudou = canal !== (atual?.canal ?? "") || para.trim() !== (atual?.para ?? "");
  const semConexao = (c: Canal) => !!prontos && !prontos[c] && atual?.canal !== c;
  return (
    <form
      className="entrega"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (escolhido && para.trim() && mudou) void usar({ canal: escolhido.canal, para: para.trim() });
      }}
    >
      <label>
        <span className="fraco">Entregar em</span>
        <select
          value={canal}
          disabled={ocupado}
          onChange={(ev) => {
            const novo = ev.target.value as Canal | "";
            setCanal(novo);
            setPara(novo && novo === atual?.canal ? atual.para : "");
            if (!novo && atual) void usar(null);
          }}
        >
          <option value="">só na pasta</option>
          {CANAIS.map((c) => (
            <option key={c.canal} value={c.canal} disabled={semConexao(c.canal)} title={semConexao(c.canal) ? `Conecte o ${c.nome} em Ferramentas` : undefined}>
              {c.nome}
              {semConexao(c.canal) ? " (sem conexão)" : ""}
            </option>
          ))}
        </select>
      </label>
      {escolhido ? (
        <>
          <input aria-label={`Entregar: ${escolhido.dica}`} value={para} placeholder={escolhido.dica} maxLength={300} onChange={(ev) => setPara(ev.target.value)} />
          <button type="submit" className="botao" disabled={ocupado || !para.trim() || !mudou}>
            {atual ? "Trocar" : "Pôr no plano"}
          </button>
        </>
      ) : null}
    </form>
  );
}

/** O plano que não espera mais: trocado por outro, ou o que o horário e os gatilhos rodam. */
export function LinhaDoPlano(props: { plano: PlanoDaSessao; guardado: boolean; rodando: boolean }) {
  const { plano, guardado } = props;
  const [ocupado, setOcupado] = useState(false);
  return (
    <div className="plano-linha">
      <span>
        Plano: {plano.titulo}, {etapas(plano.etapas.length)}
        {plano.estado === "trocado" ? ". Trocado por outro." : guardado ? `. ${quandoDoPlano(plano) ?? "Agendado"}.` : "."}
      </span>
      {guardado ? (
        <button
          type="button"
          className="botao"
          disabled={ocupado || props.rodando}
          onClick={() => {
            setOcupado(true);
            void useLoja
              .getState()
              .comecar(plano.id)
              .finally(() => setOcupado(false));
          }}
        >
          Rodar agora
        </button>
      ) : null}
    </div>
  );
}
