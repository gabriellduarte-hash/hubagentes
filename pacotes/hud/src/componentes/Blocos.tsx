/**
 * Os quatro tipos de bloco do canvas. Cada um tem uma etiqueta presa na borda de cima
 * (ENTRADA, AGENTE...) e, quando há problema, um selo com a contagem no canto direito.
 */
import { type Problema, verificarAgente, nomeDaIa } from "@hubagentes/nucleo";
import { Handle, type NodeProps, Position } from "@xyflow/react";
import { CircleX, TriangleExclamationPoint } from "lucide-react";
import type { ReactNode } from "react";
import { useDiagnostico } from "../estado/contexto";
import { problemasDoBloco } from "../estado/diagnostico";
import { tarefaAtual, useLoja } from "../estado/loja";
import type { NoCanvasDe } from "../estado/tipos";
import { Personagem } from "./Personagem";
import { cargoDe, corDoCargo, cx, FORMATOS, plural } from "./util";

function Selo({ problemas }: { problemas: Problema[] }) {
  if (!problemas.length) return null;
  const erros = problemas.filter((p) => p.nivel === "erro").length;
  return (
    <span
      className={cx("selo", erros ? "selo-erro" : "selo-aviso")}
      title={problemas.map((p) => `• ${p.mensagem}`).join("\n")}
    >
      {erros ? <CircleX size={11} /> : <TriangleExclamationPoint size={11} />}
      {erros || problemas.length}
    </span>
  );
}

function Moldura(props: {
  tipo: string;
  etiqueta: ReactNode;
  selecionado: boolean;
  problemas: Problema[];
  entrada?: boolean;
  saida?: boolean;
  estilo?: React.CSSProperties;
  children: ReactNode;
}) {
  const erros = props.problemas.some((p) => p.nivel === "erro");
  return (
    <div
      className={cx(
        "bloco",
        `bloco-${props.tipo}`,
        props.selecionado && "selecionado",
        erros ? "tem-erro" : props.problemas.length > 0 && "tem-aviso",
      )}
      style={props.estilo}
    >
      {props.entrada && <Handle type="target" position={Position.Left} />}
      <span className="etiqueta">{props.etiqueta}</span>
      <Selo problemas={props.problemas} />
      {props.children}
      {props.saida && <Handle type="source" position={Position.Right} />}
    </div>
  );
}

export function BlocoAgente({ id, data, selected }: NodeProps<NoCanvasDe<"agente">>) {
  const agente = useLoja((s) => s.agentes.find((a) => a.id === data.agente_id));
  const problemas = problemasDoBloco(useDiagnostico(), id, data.agente_id);
  const cargo = cargoDe(agente);
  const faltam = cargo && agente ? verificarAgente(cargo, agente).length : 0;
  // Enquanto a etapa deste bloco está em andamento, o personagem trabalha (gesto em loop).
  const trabalhando = useLoja((s) => {
    const t = tarefaAtual(s);
    const execucao = t ? s.vidas[t.id]?.execucao : undefined;
    return execucao?.estado === "em_andamento" && execucao.passos[id]?.status === "em_andamento";
  });
  return (
    <Moldura
      tipo="agente"
      etiqueta="Agente"
      selecionado={selected}
      problemas={problemas}
      entrada
      saida
      estilo={corDoCargo(cargo?.id)}
    >
      <div className="bloco-agente-id">
        <span className="avatar">
          <Personagem cargo={cargo?.id} tamanho={30} estado={trabalhando ? "trabalhando" : "parado"} />
        </span>
        <div>
          <strong>{agente?.nome || "Sem nome"}</strong>
          <small>{cargo?.nome ?? "Cargo desconhecido"}</small>
        </div>
      </div>
      {data.motor && (
        <span className="bloco-ia" title="A IA desta etapa (escolhida no bloco)">
          {nomeDaIa(data.motor.provedor)} · {data.motor.modelo}
        </span>
      )}
      {data.tarefa.trim() ? (
        <p className="bloco-tarefa">{data.tarefa}</p>
      ) : (
        <p className="bloco-tarefa bloco-padrao">
          <span>Trabalho de sempre</span> {cargo?.tarefa_padrao}
        </p>
      )}
      {faltam > 0 ? (
        <span className="pilula pilula-aviso">Faltam {plural(faltam, "resposta", "respostas")}</span>
      ) : (
        <span className="pilula pilula-ok">Pronto</span>
      )}
    </Moldura>
  );
}

export function BlocoEntrada({ id, data, selected }: NodeProps<NoCanvasDe<"entrada">>) {
  const problemas = problemasDoBloco(useDiagnostico(), id);
  return (
    <Moldura
      tipo="entrada"
      etiqueta="Entrada"
      selecionado={selected}
      problemas={problemas}
      saida
    >
      <strong className="bloco-titulo">{data.rotulo || "Sem nome"}</strong>
      <p className="bloco-desc">{data.descricao || "Você entrega este material ao executar."}</p>
    </Moldura>
  );
}

export function BlocoAprovacao({ id, data, selected }: NodeProps<NoCanvasDe<"aprovacao">>) {
  const problemas = problemasDoBloco(useDiagnostico(), id);
  return (
    <Moldura
      tipo="aprovacao"
      etiqueta="Aprovação"
      selecionado={selected}
      problemas={problemas}
      entrada
      saida
    >
      <strong className="bloco-titulo">{data.rotulo || "Sem nome"}</strong>
      <p className="bloco-desc">Para aqui até você aprovar ou pedir ajuste.</p>
    </Moldura>
  );
}

export function BlocoSaida({ id, data, selected }: NodeProps<NoCanvasDe<"saida">>) {
  const problemas = problemasDoBloco(useDiagnostico(), id);
  const formato = FORMATOS[data.formato];
  const Icone = formato.icone;
  return (
    <Moldura tipo="saida" etiqueta="Saída" selecionado={selected} problemas={problemas} entrada>
      <strong className="bloco-titulo">{data.rotulo || "Sem nome"}</strong>
      <span className="pilula">
        <Icone size={11} /> {formato.rotulo}
      </span>
    </Moldura>
  );
}

/** Mapa tipo → componente, no formato que o React Flow espera. Fica fora de componente de propósito. */
export const tiposDeBloco = {
  entrada: BlocoEntrada,
  agente: BlocoAgente,
  aprovacao: BlocoAprovacao,
  saida: BlocoSaida,
};
