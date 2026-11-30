/**
 * A IA de um personagem (D25): a da equipe (padrão), outra só para ele, ou manual (nunca
 * usa IA sozinho: a etapa espera a pessoa ou a IA conectada por MCP).
 */
import { type Agente, motorEfetivo } from "@hubagentes/nucleo";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useLoja } from "../estado/loja";
import { useMotores } from "../motores/conexoes";
import { type ModeloIa, nomeCurto, ORDEM_PROVEDORES, type Provedor, PROVEDORES } from "../motores/provedores";
import { Segmentado } from "./campos";
import { rotuloModelo } from "./PaginaMotores";

type Opcao = "equipe" | "outra" | "manual";

export function SeletorMotor({ agente }: { agente: Agente }) {
  const acoes = useLoja.getState;
  const caderno = useLoja((s) => s.caderno);
  const conexoes = useMotores((s) => s.conexoes);
  // "Outra IA" escolhida antes de existir um modelo: fica marcada aqui até o modelo chegar.
  const [escolhaLocal, setEscolhaLocal] = useState<Opcao | null>(null);
  const opcao: Opcao = escolhaLocal ?? (agente.motor === "manual" ? "manual" : agente.motor ? "outra" : "equipe");
  const proprio = agente.motor && agente.motor !== "manual" ? agente.motor : undefined;
  const conectadas = ORDEM_PROVEDORES.filter((p) => conexoes[p]);
  const [provedor, setProvedor] = useState<Provedor | undefined>(proprio?.provedor ?? conectadas[0]);
  const [modelos, setModelos] = useState<ModeloIa[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const daEquipe = motorEfetivo({}, caderno);

  const mudar = (motor: Agente["motor"]) => acoes().atualizarAgente(agente.id, { motor });

  useEffect(() => {
    setModelos(null);
    setErro(null);
    if (opcao !== "outra" || !provedor || !conexoes[provedor]) return;
    let vivo = true;
    useMotores
      .getState()
      .modelos(provedor)
      .then((lista) => {
        if (!vivo) return;
        setModelos(lista);
        // Trocou de IA: já fica com o recomendado.
        if (proprio?.provedor !== provedor && lista[0]) mudar({ provedor, modelo: lista[0].id });
      })
      .catch((e: unknown) => vivo && setErro(e instanceof Error ? e.message : "Não deu para carregar os modelos."));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opcao, provedor, !!(provedor && conexoes[provedor])]);

  function escolher(nova: Opcao) {
    setEscolhaLocal(nova);
    if (nova === "equipe") mudar(undefined);
    else if (nova === "manual") mudar("manual");
    else if (!provedor && conectadas[0]) setProvedor(conectadas[0]); // o efeito escolhe o modelo recomendado
  }

  const irParaIa = (
    <button type="button" className="link" onClick={() => acoes().navegar({ pagina: "motores" })}>
      Conectar uma IA <ArrowRight size={11} />
    </button>
  );

  return (
    <div className="seletor-motor">
      <Segmentado
        rotulo="IA"
        opcoes={[
          { valor: "equipe", rotulo: "A da equipe" },
          { valor: "outra", rotulo: "Outra IA" },
          { valor: "manual", rotulo: "Manual" },
        ]}
        valor={opcao}
        aoMudar={escolher}
        pequeno
      />
      {opcao === "equipe" &&
        (daEquipe && conexoes[daEquipe.provedor] ? (
          <p className="dica">
            {agente.nome} trabalha com a IA da equipe: {nomeCurto(daEquipe.provedor)} · {daEquipe.modelo}.
          </p>
        ) : (
          <p className="dica dica-aviso">A equipe ainda não tem IA: as etapas de {agente.nome} esperam você. {irParaIa}</p>
        ))}
      {opcao === "manual" && (
        <p className="dica">
          {agente.nome} nunca usa IA sozinho: a etapa espera você (copiar as instruções e colar a resposta) ou a IA conectada
          por MCP.
        </p>
      )}
      {opcao === "outra" && (
        <>
          {conectadas.length === 0 ? (
            <p className="dica dica-aviso">Nenhuma IA conectada ainda. {irParaIa}</p>
          ) : (
            <label className="campo">
              <span className="rotulo">Qual IA</span>
              <select value={provedor} onChange={(e) => setProvedor(e.target.value as Provedor)}>
                {conectadas.map((p) => (
                  <option key={p} value={p}>
                    {PROVEDORES[p].nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {proprio && !conexoes[proprio.provedor] && (
            <p className="dica dica-aviso">
              {PROVEDORES[proprio.provedor].nome} não está conectada. {irParaIa}
            </p>
          )}
          {modelos && (
            <label className="campo">
              <span className="rotulo">Modelo</span>
              <select value={proprio?.modelo ?? ""} onChange={(e) => provedor && e.target.value && mudar({ provedor, modelo: e.target.value })}>
                {!modelos.some((m) => m.id === proprio?.modelo) && <option value={proprio?.modelo ?? ""}>{proprio?.modelo || "Escolha o modelo"}</option>}
                {modelos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {rotuloModelo(m)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {erro && <p className="dica dica-aviso">{erro}</p>}
        </>
      )}
    </div>
  );
}
